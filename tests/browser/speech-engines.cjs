/* Inject a synthetic Web Audio stream, including the browser's native sample
   rate conversion. No microphone permission or physical input is required.
   Each engine needs an audio output device. A null output works on CI. */
const assert = require('node:assert/strict');
const { join } = require('node:path');
const playwright = require('playwright');
const sample = require('../fixtures/speech/samples.cjs');

const origin = new URL(process.env.NEX_TEST_URL || 'http://localhost:5188');
assert(['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname));
const engine = process.env.ENGINE || 'chromium';
assert(['chromium', 'firefox', 'webkit'].includes(engine));

async function test(browser) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(18000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => {
    if (/\/dat-ve\/|\/assistant\/realtime/.test(r.url())) errors.push(r.url());
  });
  await page.addInitScript(clip => {
    const levels = window.levels = { mic: [], speaker: [] };
    new MutationObserver(changes => {
      for (const { target } of changes) {
        const { source, level } = target.dataset;
        if (levels[source] && Number(level) > .02) levels[source].push(Number(level));
      }
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-level'] });
    const getUserMedia = async () => {
      const context = new AudioContext();
      const output = context.createMediaStreamDestination();
      const source = context.createBufferSource();
      source.buffer = await context.decodeAudioData(Uint8Array.from(atob(clip), c => c.charCodeAt(0)).buffer);
      await context.resume();
      source.connect(output);
      source.start(context.currentTime + 1.2);
      window.input = { context, output, source };
      return output.stream;
    };
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia } });
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function() {
      window.output = this;
      return play.call(this);
    };
  }, (await sample('action')).toString('base64'));

  await require('./localAssistant.cjs')(page);
  await page.goto(origin.origin);
  const answer = page.waitForResponse(r => r.url().endsWith('/assistant/plan'));
  await page.getByRole('button', { name: 'Nói với Nex', exact: true }).click();
  await page.waitForFunction(() => window.levels.mic.length > 3);
  if (process.env.CAPTURES) await page.screenshot({ path: join(process.env.CAPTURES, engine + '-mic.png') });
  const { data } = await (await answer).json();
  assert.equal(data.preferences.genre, 'Hành động');
  assert.equal(data.preferences.people, 2);
  assert.equal(data.preferences.after, 19 * 60);
  assert(data.offers.length > 0 && data.audio);
  await page.waitForFunction(() => window.output?.currentTime > 0.1 && window.levels.speaker.length > 3);
  if (process.env.CAPTURES) await page.screenshot({ path: join(process.env.CAPTURES, engine + '-speaker.png') });
  const levels = await page.evaluate(() => window.levels);
  assert(new Set(levels.mic).size >= 3 && new Set(levels.speaker).size >= 3);
  console.log('Waveform peak levels', Math.max(...levels.mic), Math.max(...levels.speaker));
  await page.getByRole('button', { name: 'Dừng', exact: true }).click();
  await page.waitForFunction(() => window.input.output.stream.getTracks().every(t => t.readyState === 'ended'));
  assert(await page.evaluate(() => window.output.paused));
  const rate = await page.evaluate(async () => {
    const context = window.input.context;
    await context.close();
    return context.sampleRate;
  });
  assert.deepEqual(errors, []);
  console.log('PASS synthetic speech, real ASR and playback, stop and release', engine, rate, 'Hz');
}

(async () => {
  const browser = await playwright[engine].launch({ executablePath: process.env.TEST_BROWSER_PATH || undefined });
  try { await test(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
