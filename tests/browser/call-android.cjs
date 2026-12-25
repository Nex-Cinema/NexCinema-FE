/* Android-size regression for captions, AEC negotiation and lost tracks.
 * Uses the existing loopback devices, no customer data or paid call. */
const assert = require('node:assert/strict');
const { join } = require('node:path');
const playwright = require('playwright');
const { installDevices } = require('./call.cjs');
const accessibility = require('./accessibility.cjs');
const origin = new URL(process.env.NEX_TEST_URL || 'http://localhost:5188');
assert(['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname));
const engine = process.env.ENGINE || 'chromium';
assert(['chromium', 'firefox', 'webkit'].includes(engine));

async function test(browser) {
  const context = await browser.newContext({
    ...(engine === 'chromium' ? playwright.devices['Pixel 7'] : {}),
    viewport: { width: 360, height: 720 }, locale: 'vi-VN', deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  const errors = [], stats = [];
  let connections = 0;
  page.on('pageerror', err => errors.push(err.message));
  page.on('request', req => {
    if (/\/dat-ve\/|\/assistant\/(listen|chat|plan|preview-chat)/.test(req.url())) errors.push('Unexpected second API turn');
  });
  await page.addInitScript(installDevices);
  await page.addInitScript(() => {
    const open = navigator.mediaDevices.getUserMedia;
    navigator.mediaDevices.getUserMedia = async options => {
      const stream = await open(options);
      const mic = stream.getAudioTracks()[0];
      hardware.echoRequested = options.audio.echoCancellation;
      Object.defineProperty(mic, 'getSettings', { value: () => ({ echoCancellation: true }) });
      return stream;
    };
  });
  await page.route('**/assistant/capabilities', r => r.fulfill({ json: { success: true, data: { realtime: true, privateVoice: true } } }));
  await page.route('**/assistant/preview-call', r => {
    connections++;
    return r.fulfill({ json: { success: true, data: { sdp: 'v=0 test', health: { key: 'b'.repeat(48), code: 'B1010101' } } } });
  });
  await page.route('**/assistant/call-health', r => {
    stats.push(r.request().postDataJSON());
    return r.fulfill({ json: { success: true } });
  });
  const button = name => page.getByRole('button', { name, exact: true });
  const click = name => button(name).click();
  const say = row => page.evaluate(row => hardware.send(row), row);
  const snap = async name => {
    if (!process.env.CAPTURES) return;
    await page.waitForTimeout(330);
    await page.screenshot({ path: join(process.env.CAPTURES, engine + '-android-' + name + '.png') });
  };
  const caption = page.locator('.call-caption');
  const start = item_id => say({ type: 'input_audio_buffer.speech_started', item_id });
  const stop = item_id => say({ type: 'input_audio_buffer.speech_stopped', item_id });
  const recognized = (item_id, transcript) => say({ type: 'conversation.item.input_audio_transcription.completed', item_id, transcript });
  const play = async (id, transcript) => {
    await say({ type: 'response.created', response: { id } });
    await say({ type: 'output_audio_buffer.started', response_id: id });
    if (transcript) await say({ type: 'response.output_audio_transcript.done', response_id: id, transcript });
    await say({ type: 'response.done', response: { id, status: 'completed', output: [] } });
  };
  const finish = response_id => say({ type: 'output_audio_buffer.stopped', response_id });

  await page.goto(origin.origin + '/?nex=voice');
  await click('Gọi Nex AI');
  await page.getByText('Nex AI đang nghe', { exact: true }).waitFor();
  await page.evaluate(() => { hardware.peer.connectionState = 'connected'; });
  assert(await page.evaluate(() => hardware.echoRequested && hardware.outgoing === hardware.input.track &&
    hardware.outgoing !== hardware.remote.track && hardware.outgoing.enabled));
  await play('old', 'Phim tâm lý nhé.');
  await caption.getByText('Phim tâm lý nhé.', { exact: true }).waitFor();
  await finish('old');
  await start('speech');
  await page.getByText('Đang nghe bạn nói', { exact: true }).waitFor();
  assert.doesNotMatch(await caption.innerText(), /tâm lý/);
  await snap('hearing');
  await stop('speech');
  await play('answer');
  await page.getByText('Nex AI đang nói', { exact: true }).waitFor();
  assert.doesNotMatch(await caption.innerText(), /tâm lý/);
  await say({ type: 'response.output_audio_transcript.done', response_id: 'answer', transcript: 'Bạn thích hoạt hình nào?' });
  await page.getByText('Bạn thích hoạt hình nào?', { exact: true }).waitFor();
  // A remote-only signal must not animate the independent microphone.
  await page.evaluate(() => { hardware.remote.gain.gain.value = .19; });
  await page.waitForFunction(() => Number(document.querySelector('.call-visual canvas').dataset.level) > .2 &&
    document.querySelector('.mic-activity')?.dataset.active === 'false');
  await snap('speaking');
  await page.evaluate(() => { hardware.input.gain.gain.value = .13; });
  await page.waitForFunction(() => document.querySelector('.mic-activity')?.dataset.active === 'true');
  await snap('both');
  await page.evaluate(() => { hardware.input.gain.gain.value = 0; hardware.remote.gain.gain.value = 0; });
  await finish('answer');
  await recognized('speech', 'Phim hòa hình.');
  await recognized('speech', 'Phim, suất chiếu, ghế đôi, không hiển thị lại.');
  assert.equal(await caption.innerText(), 'Bạn thích hoạt hình nào?');
  await click('Hội thoại');
  await button('Sửa câu vừa nói').waitFor();
  const chat = page.locator('.conversation-log .message p');
  assert.deepEqual(await chat.allTextContents(), ['Phim tâm lý nhé.', 'Phim hòa hình.', 'Bạn thích hoạt hình nào?']);
  await snap('history');
  await click('Sửa câu vừa nói');
  const field = page.getByLabel('Nhắn cho Nex', { exact: true });
  assert.equal(await field.inputValue(), 'Phim hòa hình.');
  await field.fill('Phim hoạt hình cho gia đình.');
  await click('Gửi tin nhắn');
  assert(await page.evaluate(() => hardware.sent.some(r => r.item?.content?.[0]?.text?.includes('Ý mình là Phim hoạt hình'))));
  assert(!await page.getByText('Phim hòa hình.', { exact: true }).count());
  await click('Mở màn hình cuộc gọi');
  await play('new', 'Ừ, phim hoạt hình.');
  await finish('new');
  await start('noise');
  await stop('noise');
  await recognized('noise', 'Phim, suất chiếu, ghế đôi, sáng mai, chiều mai, tối nay, tối mai, sơ đồ ghế, hàng A, B, C, D, E, ghế giữa, ghế đôi, giữ chỗ, xem lại vé.');
  await say({ type: 'response.done', response: { id: 'silent', status: 'completed',
    output: [{ type: 'function_call', name: 'wait_for_user', call_id: 'wait', arguments: '{}' }] } });
  assert.equal(await page.getByText(/sơ đồ ghế, hàng A/).count(), 0);
  await page.evaluate(() => {
    hardware.hide(true);
    hardware.hide(false);
    hardware.outgoing.stop();
    hardware.outgoing.dispatchEvent(new Event('ended'));
  });
  await page.getByText('Mic bị gián đoạn', { exact: true }).waitFor();
  await snap('mic-lost');
  await click('Chọn mic');
  await page.getByText('Đã bật khử tiếng vọng').waitFor();
  await snap('picker');
  await accessibility(page, 'android-reopen');
  await click('Mở lại mic');
  await page.locator('.mic-picker').waitFor({ state: 'hidden' });
  await page.getByText('Nex AI đang nghe', { exact: true }).waitFor();
  assert(await page.evaluate(() => hardware.outgoing.enabled && hardware.outgoing === hardware.input.track &&
    hardware.outgoing.readyState === 'live' && hardware.switches === 1 && !hardware.closed));
  await start('after');
  await stop('after');
  await recognized('after', 'Giờ nghe rõ chưa?');
  await caption.getByText('Giờ nghe rõ chưa?', { exact: true }).waitFor();
  await snap('recognized');
  await play('recovered', 'Mình nghe rõ rồi.');
  await finish('recovered');
  await click('Dừng');
  await page.getByText(/Chi tiết cuộc gọi/).click();
  await snap('report');
  await accessibility(page, 'android-report');
  assert.equal(connections, 1);
  assert.deepEqual(errors, []);
  assert.deepEqual(stats.filter(r => ['connected','user'].includes(r.state)).map(r => r.state), ['connected','user']);
  assert.equal(stats.at(-1).metrics.corrections, 1);
  assert.equal(stats.at(-1).metrics.starts, 3);
  assert.equal(stats.at(-1).metrics.stops, 3);
  assert.equal(stats.at(-1).metrics.blocked, 1);
  assert.equal(stats.at(-1).metrics.reopened, 1);
  assert.equal(stats.at(-1).echo, 'on');
  if (engine === 'chromium') assert.equal(stats.at(-1).device, 'android');
  assert.doesNotMatch(JSON.stringify(stats), /Phim|Nex|B1010101|âm thanh|hoạt hình|transcript|deviceId/);
  assert(await page.evaluate(() => hardware.closed && hardware.tracks.every(t => t.track.readyState === 'ended')));
  await context.close();
  console.log('PASS', engine, 'Android-sized call, separate mic/speaker, late ASR, correction, one-peer mic recovery, private counters');
}

(async () => {
  const browser = await playwright[engine].launch({ executablePath: process.env.TEST_BROWSER_PATH || undefined });
  try { await test(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
