/* Local voice controls. A seat preview, including for a guest, stays in the current call. */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const origin = new URL(process.env.NEX_TEST_URL || 'http://localhost:5188');
assert(['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname));
const sample = require('../fixtures/speech/samples.cjs');

async function run(folder, key, review) {
  const wav = join(folder, 'command.wav');
  execFileSync('ffmpeg', ['-loglevel','error','-y','-i','pipe:0','-af','adelay=1100:all=1,apad=pad_dur=8',
    '-ac','2','-ar','48000', wav], { input: await sample(key === 'mute' ? 'map' : key) });
  const browser = await chromium.launch({ args: [
    '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${wav}%noloop`,
  ] });
  try {
    const p = await browser.newPage({ viewport: { width: 375, height: 812 }, reducedMotion: 'reduce' });
    p.setDefaultTimeout(15000);
    const errors = [];
    p.on('pageerror', error => errors.push(error.message));
    await p.addInitScript(() => {
      const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async opt => {
        window.mic = await open(opt);
        return window.mic;
      };
    });
    await require('./localAssistant.cjs')(p);
    await p.goto(origin.origin);
    await p.getByLabel('Nhập yêu cầu cho Nex AI').fill('Hai vé');
    const plan = p.waitForResponse(r => r.url().endsWith('/assistant/plan'));
    await p.getByLabel('Gửi yêu cầu cho Nex AI').click();
    const { offers } = (await (await plan).json()).data;
    await p.locator('.proposal-switch button').nth(1).click();
    p.on('request', r => {
      if (/dat-ve|assistant\/(plan|realtime)/.test(r.url())) errors.push(r.url());
    });
    // This branch exercises the local mic state with a controlled transcript.
    if (key === 'mute') await p.route('**/assistant/listen', route => route.fulfill({
      json: { success: true, data: { text: 'Tắt mic giúp mình.' } },
    }));
    const heard = p.waitForResponse(r => r.url().endsWith('/assistant/listen'));
    await p.getByRole('button', { name: 'Bật mic' }).click();
    console.log('Heard', (await (await heard).json()).data.text);
    if (key === 'mute') {
      await p.getByText('Đã tắt mic', { exact: true }).waitFor();
      assert(await p.evaluate(() => !window.mic.getAudioTracks()[0].enabled && window.mic.getAudioTracks()[0].readyState === 'live'));
      await p.getByRole('button', { name: 'Bật mic', exact: true }).click();
      await p.getByText('Nex AI đang nghe', { exact: true }).waitFor();
      assert(await p.evaluate(() => window.mic.getAudioTracks()[0].enabled));
      await p.getByRole('button', { name: 'Dừng' }).click();
    } else if (key === 'prepare') {
      await p.getByRole('heading', { name: 'Xem lại vé' }).waitFor();
      assert.equal(await p.locator('.ticket-movie h3').innerText(), offers[1].movie.title);
      assert.equal(await p.locator('.ticket-seats strong').innerText(), offers[1].seats.map(s => s.label).join(', '));
      assert(await p.evaluate(() => window.mic.getAudioTracks()[0].readyState === 'live'));
      await p.getByRole('button', { name: 'Dừng' }).click();
      await p.locator('.call-finished').waitFor();
    } else if (review) {
      await p.locator('.call-seating .seat-grid').waitFor();
      assert.equal(await p.locator('.room-times button').nth(1).getAttribute('aria-pressed'), 'true');
      assert.equal(await p.locator('.room-heading h2').innerText(), offers[1].movie.title);
      assert.deepEqual(await p.locator('.seat-grid [aria-pressed=true]').allTextContents(), offers[1].seats.map(seat => seat.label));
      assert(await p.evaluate(() => window.mic.getAudioTracks()[0].readyState === 'live'));
      assert.equal(new URL(p.url()).pathname, '/');
      await p.getByRole('button', { name: 'Dừng' }).click();
      await p.locator('.call-finished').waitFor();
    } else {
      await p.getByRole('button', { name: 'Bật mic' }).waitFor();
      assert.equal(await p.locator('.proposal-switch button').nth(1).getAttribute('aria-pressed'), 'true');
      assert.equal(await p.locator('.voice-error').count(), 0);
    }
    assert(await p.evaluate(() => window.mic.getTracks().every(track => track.readyState === 'ended')));
    assert.deepEqual(errors, []);
    console.log('PASS', key === 'mute' ? 'local mute and manual resume' : key === 'prepare' ? 'spoken local review stays on the call' : review ? 'spoken map request shows the second offer without leaving the call' : 'spoken stop preserves the selected offer', 'with no additional plan or hold');
  } finally { await browser.close(); }
}

(async () => {
  const folder = mkdtempSync(join(tmpdir(), 'nex-commands-'));
  try {
    await run(folder, 'map', true);
    await run(folder, 'stop', false);
    await run(folder, 'mute', false);
    if (process.env.NEX_DYNAMIC_TEST_VOICE === '1') await run(folder, 'prepare', false);
  } finally { rmSync(folder, { recursive: true, force: true }); }
})().catch(error => { console.error(error); process.exitCode = 1; });
