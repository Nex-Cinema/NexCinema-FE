/* Loopback only. Real audio graphs, deterministic test devices and a local
   signaling stub. No live mic, registration, paid sessions, holds or payments. */
const assert = require('node:assert/strict');
const { join } = require('node:path');
const playwright = require('playwright');
const accessibility = require('./accessibility.cjs');

const origin = new URL(process.env.NEX_TEST_URL || 'http://localhost:5188');
assert(['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname));
const engine = process.env.ENGINE || 'chromium';
assert(['chromium', 'firefox', 'webkit'].includes(engine));

function installDevices() {
  const devices = new EventTarget();
  const hardware = window.hardware = { calls: [], tracks: [], switches: 0, rejectSwitch: false, count: 2 };
  hardware.hide = hidden => {
    Object.defineProperty(document, 'hidden', { value: hidden, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  };
  const inputs = ['Mic trong máy', 'Tai nghe Bluetooth', 'Mic USB'];
  devices.enumerateDevices = async () => hardware.calls.length ?
    inputs.slice(0, hardware.count).map((label, i) => ({ deviceId: String(i + 1), kind: 'audioinput', label }))
      .concat({ deviceId: '4', kind: 'audiooutput', label: 'Loa' }) : [];
  const generate = async (label) => {
    const context = new AudioContext();
    const tone = context.createOscillator();
    const gain = context.createGain();
    const output = context.createMediaStreamDestination();
    gain.gain.value = 0;
    tone.frequency.value = 314;
    tone.connect(gain).connect(output);
    tone.start();
    await context.resume();
    const track = output.stream.getAudioTracks()[0];
    Object.defineProperty(track, 'label', { value: label });
    hardware.tracks.push({ track, context });
    return { track, gain, stream: output.stream };
  };
  devices.getUserMedia = async options => {
    const id = options.audio.deviceId?.exact || '';
    hardware.calls.push(id);
    if (hardware.denied) throw new DOMException('Denied', 'NotAllowedError');
    const device = await generate(inputs[Number(id || 1) - 1]);
    if (hardware.permissionCover) {
      hardware.permissionCover = false;
      hardware.hide(true);
    }
    hardware.input = device;
    return device.stream;
  };
  Object.defineProperty(navigator, 'mediaDevices', { value: devices });
  window.RTCPeerConnection = class {
    constructor() { hardware.peer = this; hardware.closed = false; }
    createDataChannel() {
      hardware.sent = [];
      this.channel = { readyState: 'open', close() {}, send(value) { hardware.sent.push(JSON.parse(value)); } };
      hardware.send = data => this.channel.onmessage({ data: JSON.stringify(data) });
      return this.channel;
    }
    addTrack(track) {
      hardware.outgoing = track;
      return {
        async replaceTrack(next) {
          if (hardware.rejectSwitch) throw new Error('Thiết bị không tương thích.');
          hardware.switches++;
          hardware.outgoing = next;
        },
      };
    }
    async createOffer() { return { sdp: 'v=0 test' }; }
    async setLocalDescription() {}
    async setRemoteDescription() {
      const remote = hardware.remote = await generate('Nex AI');
      this.ontrack({ streams: [remote.stream], track: remote.track });
      this.channel.onopen();
    }
    close() {
      hardware.remote?.track.stop();
      hardware.closed = true;
    }
  };
}

async function test(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'vi-VN' });
  const page = await context.newPage();
  page.setDefaultTimeout(11000);
  const errors = [];
  let connections = 0;
  page.on('pageerror', err => errors.push(err.message));
  page.on('request', r => { if (/\/dat-ve\/|\/assistant\/listen/.test(r.url())) errors.push(r.url()); });
  await page.addInitScript(installDevices);
  await page.route('**/assistant/capabilities', r => r.fulfill({ json: { success: true, data: { local: true, realtime: true } } }));
  await page.route('**/assistant/realtime', r => {
    connections++;
    return r.fulfill({ json: { success: true, data: { sdp: 'v=0 test' } } });
  });
  const btn = name => page.getByRole('button', { name, exact: true });
  const click = name => btn(name).click();
  const level = (source, active) => page.waitForFunction(([source, active]) => {
    const wave = document.querySelector('.call-visual .sound-wave,.mini-resume .sound-wave');
    return wave?.dataset.source === source && (active ? Number(wave.dataset.level) > .2 : wave.dataset.level === '0.000');
  }, [source, active]);
  // Input is sampled immediately, while the rays ease into the new height.
  // Verify the rendered area crosses its target and settles after mute.
  const pixels = (min = 0, max = 1_000_000) => page.waitForFunction(([min, max]) => {
    const canvas = document.querySelector('.call-visual canvas');
    if (!canvas) return false;
    const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    let lit = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 64) lit++;
    return lit > min && lit < max ? lit : false;
  }, [min, max], { timeout: 1200 }).then(result => result.jsonValue());
  const checkLayout = async name => {
    await page.evaluate(() => document.fonts.ready);
    const issues = await page.evaluate(() => {
      const screen = document.querySelector('.call-screen');
      if (!screen) return [];
      return [screen, ...screen.querySelectorAll('button,canvas,.call-footer')].flatMap(el => {
        const rect = el.getBoundingClientRect();
        return rect.left < -1 || rect.right > innerWidth + 1 || rect.top < -1 || rect.bottom > innerHeight + 1 ||
          (el === screen && (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1))
          ? [[el.className, el.scrollWidth, el.clientWidth, el.scrollHeight, el.clientHeight, rect.top, rect.bottom]] : [];
      });
    });
    assert.deepEqual(issues, [], name);
    if (process.env.CAPTURES) await page.screenshot({ path: join(process.env.CAPTURES, engine + '-phone-' + name + '.png') });
  };
  await page.goto(origin.origin);
  await page.locator('.marquee').waitFor();
  await page.evaluate(() => {
    localStorage.setItem('accessToken', 'loopback-stub');
    localStorage.setItem('userRole', 'CUSTOMER');
  });
  await page.getByLabel('Mở trợ lý Nex AI').first().click();
  await btn('Gọi Nex AI').waitFor();
  await click('Chọn mic');
  assert.equal(await page.evaluate(() => hardware.calls.length), 0);
  await click('Cho phép và thử mic');
  await btn('Tai nghe Bluetooth').waitFor();
  assert.equal(await btn('Loa').count(), 0);
  await click('Tai nghe Bluetooth');
  await page.waitForFunction(() => hardware.calls.length === 2 && hardware.input.track.label === 'Tai nghe Bluetooth');
  await page.evaluate(() => { hardware.input.gain.gain.value = .15; });
  await page.waitForFunction(() => Number(document.querySelector('.mic-picker canvas')?.dataset.level) > .2);
  await page.evaluate(() => { hardware.count = 3; navigator.mediaDevices.dispatchEvent(new Event('devicechange')); });
  await btn('Mic USB').waitFor();
  await checkLayout('picker');
  await accessibility(page, 'mic');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => hardware.tracks.every(t => t.track.readyState === 'ended'));
  assert.equal(connections, 0);
  // Android can briefly obscure the document while the system grants mic access.
  await page.evaluate(() => { hardware.permissionCover = true; });
  await click('Gọi Nex AI');
  await page.waitForFunction(() => hardware.calls.length === 3 && document.hidden);
  assert.equal(connections, 0);
  assert(await page.evaluate(() => hardware.input.track.readyState === 'live' && !hardware.input.track.enabled),
    'Granting permission while covered must preserve the request with the microphone muted');
  await page.evaluate(() => hardware.hide(false));
  await level('mic', false);
  await page.getByText('Nex AI đang nghe', { exact: true }).waitFor();
  assert.deepEqual(await page.evaluate(() => hardware.calls), ['', '2', '2']);
  assert(await page.evaluate(() => hardware.outgoing.enabled));
  await page.evaluate(() => hardware.hide(true));
  assert(await page.evaluate(() => !hardware.outgoing.enabled && !hardware.closed));
  await page.evaluate(() => hardware.hide(false));
  assert(await page.evaluate(() => hardware.outgoing.enabled && !hardware.closed));
  // Breathing or a request for time must not trigger a second response.
  await page.evaluate(async () => {
    await hardware.send({ type: 'response.done', response: { status: 'completed', output: [
      { type: 'function_call', name: 'wait_for_user', arguments: '{}', call_id: 'wait' },
    ] } });
    await hardware.send({ type: 'error', error: { code: 'conversation_already_has_active_response' } });
    hardware.peer.connectionState = 'disconnected';
    hardware.peer.onconnectionstatechange();
  });
  await page.getByText('Đang kết nối lại…', { exact: true }).waitFor();
  await page.evaluate(() => { hardware.peer.connectionState = 'connected'; hardware.peer.onconnectionstatechange(); });
  await page.getByText('Nex AI đang nghe', { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => hardware.sent.filter(e => e.item?.call_id === 'wait').length), 1);
  assert.equal(await page.locator('.ticket-paper').count(), 0);
  const resting = await pixels();
  assert(resting > 0);
  await checkLayout('idle');
  await page.evaluate(() => { hardware.input.gain.gain.value = .12; });
  await level('mic', true);
  await pixels(resting * 2);
  await checkLayout('listening');
  await accessibility(page, 'voice');
  await click('Tắt mic');
  await level('idle', false);
  await page.evaluate(() => { hardware.hide(true); hardware.hide(false); });
  assert.equal(await page.evaluate(() => hardware.outgoing.enabled), false, 'manual mute survives a tab switch');
  await pixels(0, resting * 1.15);
  await click('Chọn mic');
  await page.evaluate(() => { hardware.rejectSwitch = true; });
  await click('Mic USB');
  await page.getByText('Thiết bị không tương thích.', { exact: true }).waitFor();
  assert(await page.evaluate(() => hardware.input.track.readyState === 'ended' && hardware.outgoing.readyState === 'live'));
  await page.evaluate(() => { hardware.rejectSwitch = false; });
  await click('Mic trong máy');
  // The underlying call has shown "muted" since before the picker was
  // opened. Wait for the replacement to finish and the picker to close.
  await page.locator('.mic-picker').waitFor({ state: 'hidden' });
  await page.getByText('Đã tắt mic', { exact: true }).first().waitFor();
  assert(await page.evaluate(() => hardware.switches === 1 && !hardware.outgoing.enabled && hardware.outgoing.label === 'Mic trong máy'));
  await click('Bật mic');
  await page.evaluate(() => { hardware.input.gain.gain.value = .09; });
  await level('mic', true);
  await click('Thu nhỏ cuộc gọi');
  await level('mic', true);
  await page.getByLabel('Nhắn cho Nex', { exact: true }).fill('Nói tiếp về chi tiết đó đi');
  await click('Gửi tin nhắn');
  assert(await page.evaluate(() => hardware.sent.some(event => event.item?.content?.[0]?.text === 'Nói tiếp về chi tiết đó đi')
    && hardware.outgoing.readyState === 'live' && !hardware.closed));
  assert.equal(connections, 1);
  await page.evaluate(async () => {
    await hardware.send({ type: 'response.created', response: { id: 'first' } });
    await hardware.send({ type: 'output_audio_buffer.started', response_id: 'first' });
    await hardware.send({ type: 'response.output_audio_transcript.done', response_id: 'first', transcript: 'Chưa phát hết' });
    await hardware.send({ type: 'input_audio_buffer.speech_started', item_id: 'speaker' });
    await hardware.send({ type: 'output_audio_buffer.cleared', response_id: 'first' });
    await hardware.send({ type: 'response.done', response: { id: 'first', status: 'cancelled' } });
    await hardware.send({ type: 'output_audio_buffer.stopped', response_id: 'first' });
  });
  assert.equal(await page.getByText('Chưa phát hết').count(), 0);
  assert(await page.evaluate(() => hardware.outgoing.enabled && !hardware.closed));
  await checkLayout('mini');
  await click('Mở màn hình cuộc gọi');
  await page.evaluate(() => {
    hardware.input.gain.gain.value = 0;
    hardware.send({ type: 'input_audio_buffer.speech_stopped' });
    hardware.send({ type: 'conversation.item.input_audio_transcription.completed', transcript: 'Hai vé ngày mai' });
  });
  await level('mic', false);
  await page.evaluate(async () => {
    await hardware.send({ type: 'response.created', response: { id: 'lookup' } });
    await hardware.send({ type: 'response.output_item.added', response_id: 'lookup',
      item: { type: 'message', id: 'ack', phase: 'commentary' } });
    await hardware.send({ type: 'output_audio_buffer.started', response_id: 'lookup' });
    await hardware.send({ type: 'response.output_audio_transcript.done', response_id: 'lookup', item_id: 'ack', transcript: 'Mình xem nhé.' });
  });
  await page.getByText('Mình xem nhé.', { exact: true }).waitFor();
  // The cinema may already have finished its last show today.
  await page.evaluate(() => hardware.send({ type: 'response.done', response: { id: 'lookup', status: 'completed', output: [
    { type: 'message', id: 'ack', phase: 'commentary' },
    { type: 'function_call', name: 'find_tickets', call_id: 'test', arguments: JSON.stringify({ message: 'Hai vé ngày mai' }) },
  ] } }));
  await page.locator('.call-seating .seat-grid').waitFor();
  await accessibility(page, 'seat-companion');
  await click('Quay lại cuộc gọi');
  await page.locator('.call-ticket').waitFor();
  await page.evaluate(async () => {
    await hardware.send({ type: 'response.created', response: { id: 'result' } });
    await hardware.send({ type: 'output_audio_buffer.started', response_id: 'result' });
    await hardware.send({ type: 'output_audio_buffer.stopped', response_id: 'lookup' });
  });
  await level('speaker', false);
  await page.evaluate(() => { hardware.remote.gain.gain.value = .17; });
  await level('speaker', true);
  assert(await page.evaluate(() => hardware.outgoing.enabled && hardware.outgoing.readyState === 'live'));
  assert.equal(await btn('Ngắt lời').count(), 0);
  await pixels(resting * 2);
  await click('Tắt tiếng Nex AI');
  await level('idle', false);
  await click('Bật tiếng Nex AI');
  await level('speaker', true);
  await accessibility(page, 'spoken-offer');

  for (const [width, height] of [[320, 568], [375, 667], [390, 844], [430, 932], [568, 320], [844, 390],
    [760, 640], [768, 1024], [900, 585], [1280, 720], [1366, 900]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await checkLayout(width + 'x' + height);
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => { hardware.remote.gain.gain.value = 0; });
  await level('speaker', false);
  await page.evaluate(() => { hardware.remote.gain.gain.value = .09; });
  await level('speaker', true);
  await pixels(resting * 1.5);
  await page.evaluate(() => hardware.send({ type: 'output_audio_buffer.stopped' }));
  await level('mic', false);
  await page.locator('.call-ticket').click();
  await page.locator('.call-seating .seat-grid').waitFor();
  await click('Quay lại cuộc gọi');
  await click('Thu nhỏ cuộc gọi');
  await page.locator('.ticket-review').waitFor();
  await btn('Mở màn hình cuộc gọi').waitFor();
  await click('Dừng');
  assert.equal(connections, 1);
  assert(await page.evaluate(() => hardware.closed && hardware.tracks.every(t => t.track.readyState === 'ended')));
  // Leaving while permission is still covered releases the track instead of
  // placing a delayed call on the next visibility change.
  await page.evaluate(() => { hardware.permissionCover = true; });
  await click('Gọi Nex AI');
  await page.waitForFunction(() => document.hidden && hardware.input.track.readyState === 'live' && !hardware.input.track.enabled);
  await page.evaluate(() => {
    window.dispatchEvent(new Event('pagehide'));
    hardware.hide(false);
  });
  await btn('Gọi Nex AI').waitFor();
  assert.equal(connections, 1);
  assert(await page.evaluate(() => hardware.tracks.every(t => t.track.readyState === 'ended')));
  console.log('PASS mic permission, switching, mute, call recovery, speech interruption, waveform, ticket and cleanup', engine);
  // Explicitly test the fallback as a visitor on a deployment without live calls.
  await page.keyboard.press('Escape');
  await page.locator('dialog.concierge').waitFor({ state: 'hidden' });
  await require('./localAssistant.cjs')(page);
  await page.evaluate(() => { localStorage.removeItem('accessToken'); localStorage.removeItem('userRole'); });
  await click('Nói với Nex');
  await level('mic', false);
  await click('Chọn mic');
  await click('Mic USB');
  await page.waitForFunction(() => hardware.input.track.label === 'Mic USB');
  await page.evaluate(() => { hardware.input.gain.gain.value = .1; });
  await level('mic', true);
  await click('Tắt mic');
  await level('idle', false);
  await page.evaluate(() => hardware.input.track.dispatchEvent(new Event('ended')));
  await page.getByText(/Mic đã ngắt kết nối/).waitFor();
  assert(await page.evaluate(() => hardware.tracks.every(t => t.track.readyState === 'ended')));
  assert.equal(connections, 1);
  assert.deepEqual(errors, []);
  await page.evaluate(() => Promise.all(hardware.tracks.map(t => t.context.close())));
  console.log('PASS local microphone switch, disconnected device, no speech upload or booking', engine);
}

module.exports = { installDevices };
if (require.main === module) (async () => {
  const browser = await playwright[engine].launch({ executablePath: process.env.TEST_BROWSER_PATH || undefined });
  try { await test(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
