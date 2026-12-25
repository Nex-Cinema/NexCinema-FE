/* Loopback only. Feed existing Vietnamese audio through
   Chromium's fake microphone, AudioWorklet, transcriber and ticket planner.
   No live microphone, customer account or external voice calls are used. */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdtempSync, writeFileSync, rmSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');

const origin = new URL(process.env.NEX_TEST_URL || 'http://localhost:5188');
assert(['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname));
const sample = require('../fixtures/speech/samples.cjs');

async function microphone(folder) {
  const inputs = [];
  for (const key of ['action', 'double']) {
    const file = join(folder, `phrase-${inputs.length}.wav`);
    writeFileSync(file, await sample(key));
    inputs.push('-i', file);
  }
  const wav = join(folder, 'input.wav');
  execFileSync('ffmpeg', ['-v', 'error', ...inputs, '-filter_complex',
    '[0:a]adelay=1200:all=1[first];[1:a]adelay=8150:all=1[second];[first][second]amix=inputs=2:normalize=0,apad=pad_dur=20',
    '-ac', '2', '-ar', '48000', wav]);
  return wav;
}

async function test(browser) {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(22000);
  const unexpected = [];
  page.on('pageerror', err => unexpected.push(err.message));
  page.on('request', req => {
    if (/\/dat-ve\/|\/assistant\/realtime/.test(req.url())) unexpected.push(req.url());
  });
  await page.addInitScript(() => {
    const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    const play = HTMLMediaElement.prototype.play;
    navigator.mediaDevices.getUserMedia = async options => {
      if (window.denyMic) throw new DOMException('Denied', 'NotAllowedError');
      window.mic = await open(options);
      return window.mic;
    };
    HTMLMediaElement.prototype.play = function() { window.player = this; return play.call(this); };
  });
  const click = name => page.getByRole('button', { name, exact: true }).click();
  const plan = () => page.waitForResponse(r => r.url().endsWith('/assistant/plan'))
    .then(r => r.json()).then(json => json.data);
  const listen = () => page.getByText('Nex AI đang nghe', { exact: true }).waitFor();
  const stopped = () => page.waitForFunction(() => window.mic?.getTracks().every(track => track.readyState === 'ended'));
  page.on('response', async response => {
    if (response.url().endsWith('/assistant/listen') && response.ok()) {
      const result = await response.json().catch(() => null);
      console.log('Heard', result?.data?.text);
    }
  });
  await require('./localAssistant.cjs')(page);
  await page.goto(origin.origin);
  const first = plan();
  await click('Nói với Nex');
  await listen();
  const action = await first;
  assert.equal(action.preferences.genre, 'Hành động');
  assert.equal(action.preferences.people, 2);
  assert.equal(action.preferences.after, 19 * 60);
  assert(action.offers.length);
  await page.waitForFunction(() => window.player?.currentTime > 0.1);
  const next = plan();
  assert.equal(await page.getByRole('button', { name: 'Ngắt lời' }).count(), 0);
  await page.waitForFunction(() => window.player.paused && !window.player.ended);
  const couples = await next;
  assert.equal(couples.preferences.seat, 'double');
  assert.equal(couples.preferences.genre, 'Hành động');
  assert.equal(couples.offers[0].seats.length, 1);
  assert.equal(couples.offers[0].seats[0].capacity, 2);
  await page.getByText('Nex AI đang nói', { exact: true }).waitFor();
  await listen();
  await click('Dừng');
  await stopped();
  await click('Quay lại hội thoại');
  await click('Sửa câu vừa nói');
  const editor = page.getByLabel('Nhắn cho Nex');
  assert((await editor.inputValue()).length > 0);
  await editor.fill('Ba người');
  const correction = plan();
  await click('Gửi tin nhắn');
  const revised = await correction;
  assert.equal(revised.preferences.people, 3);
  assert.equal(revised.preferences.genre, 'Hành động');
  assert.equal(revised.preferences.after, 19 * 60);
  assert.equal(revised.preferences.seat, undefined, 'Replace misheard criteria instead of stacking them');
  await page.locator('.ticket-review').waitFor();
  assert.equal(await page.locator('.message.user').count(), 2);
  await page.keyboard.press('Escape');
  console.log('PASS editing the last spoken turn preserves the original request and clears mistaken constraints');
  console.log('PASS two Vietnamese turns, spoken reply, interruption, natural resume and stop');

  await click('Nói với Nex');
  await listen();
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await stopped();
  await page.keyboard.press('Escape');

  await page.evaluate(() => {
    window.resumeAudio = AudioContext.prototype.resume;
    AudioContext.prototype.resume = () => new Promise(() => {});
  });
  await click('Nói với Nex');
  await page.getByText(/Thiết bị âm thanh chưa sẵn sàng/).waitFor();
  await stopped();
  await page.getByLabel('Nhắn cho Nex').fill('Hai người');
  await click('Gửi tin nhắn');
  await page.locator('.ticket-review').waitFor();
  await page.keyboard.press('Escape');
  console.log('PASS stalled audio setup releases the mic and leaves text available');

  await page.evaluate(() => {
    AudioContext.prototype.resume = window.resumeAudio;
    window.denyMic = true;
  });
  await click('Nói với Nex');
  await page.getByText(/chưa cho phép dùng mic/).waitFor();
  await page.getByLabel('Nhắn cho Nex').fill('2 vé Inception');
  await click('Gửi tin nhắn');
  await page.locator('.ticket-review').waitFor();
  await page.keyboard.press('Escape');
  console.log('PASS pagehide cleanup and denied microphone with working text fallback');

  await page.route('**/assistant/capabilities', route => route.fulfill({
    json: { success: true, data: { local: false, realtime: false } },
  }));
  await page.evaluate(() => {
    window.phrases = 0;
    window.SpeechRecognition = class {
      start() {
        ++window.phrases;
        const result = [{ transcript: 'Một vé Inception' }];
        result.isFinal = true;
        this.onresult({ results: [result] });
      }
      abort() {}
    };
    window.speechSynthesis.speak = voice => voice.onend();
  });
  await click('Nói với Nex');
  await page.getByText('Dùng mic một lần').waitFor();
  assert.equal(await page.evaluate(() => window.phrases), 0, 'No native recognition before consent');
  await click('Nhắn tin');
  await click('Bật mic');
  const native = plan();
  await click('Dùng mic một lần');
  assert.equal((await native).preferences.people, 1);
  await page.locator('.ticket-review').waitFor();
  await page.getByRole('button', { name: 'Bật mic' }).waitFor();
  assert.equal(await page.evaluate(() => window.phrases), 1);
  assert.deepEqual(unexpected, []);
  console.log('PASS mocked browser speech only after consent, one phrase, zero holds or cloud calls');
}

(async () => {
  const folder = mkdtempSync(join(tmpdir(), 'nex-voice-'));
  let browser;
  try {
    const wav = await microphone(folder);
    browser = await chromium.launch({ args: [
      '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
      `--use-file-for-fake-audio-capture=${wav}%noloop`,
    ] });
    await test(browser);
  } finally {
    await browser?.close();
    rmSync(folder, { recursive: true, force: true });
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
