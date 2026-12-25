/* Local-only interactive transitions. The microphone is a silent virtual
   device and the planner may read live offers. No account or payment. */
const assert = require('node:assert/strict');
const playwright = require('playwright');
const url = new URL(process.env.NEX_TEST_URL || 'http://localhost:5188');
assert(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname));
const engine = process.env.ENGINE || 'chromium';
const width = Number(process.env.WIDTH || 390);
const height = width > 700 ? 800 : width < 365 ? 568 : 844;
const reduced = process.env.REDUCED === '1';

async function motion(browser) {
  const page = await browser.newPage({
    viewport: { width, height }, reducedMotion: reduced ? 'reduce' : 'no-preference',
  });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => {
    if (/\/dat-ve\/|\/assistant\/(realtime|listen)/.test(r.url())) errors.push(r.url());
  });
  await page.addInitScript(() => {
    const devices = new EventTarget();
    devices.enumerateDevices = async () => [];
    devices.getUserMedia = async () => {
      const context = new AudioContext();
      const sink = context.createMediaStreamDestination();
      window.mic = { context, track: sink.stream.getAudioTracks()[0] };
      await context.resume();
      if (window.holdGrant) await new Promise(resolve => { window.consent = resolve; });
      return sink.stream;
    };
    Object.defineProperty(navigator, 'mediaDevices', { value: devices });
    window.changes = [];
    const original = document.startViewTransition?.bind(document);
    window.snapshotsAvailable = !!original;
    if (!original) return;
    document.startViewTransition = (...args) => {
      const entry = { name: document.documentElement.dataset.nexMotion, start: performance.now(), frames: [] };
      window.changes.push(entry);
      const transition = original(...args);
      transition.ready.then(() => {
        entry.ready = performance.now();
        entry.animations = document.getAnimations().map(a => a.animationName).filter(Boolean);
        const sample = time => {
          if (entry.end) return;
          entry.frames.push(time);
          requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      }, e => { entry.skipped = e.name; });
      transition.finished.then(() => { entry.end = performance.now(); });
      return transition;
    };
  });
  const btn = name => page.getByRole('button', { name, exact: true });
  const settle = () => page.waitForFunction(() => !document.documentElement.dataset.nexMotion);
  const inspect = async () => page.evaluate(() => ['.call-visual .nex-orbit', '.call-contact', '.call-end'].map(selector => {
    const { x, y, width, height } = document.querySelector(selector).getBoundingClientRect();
    return [x + width / 2, y + height / 2, width].map(Math.round);
  }));
  await require('./localAssistant.cjs')(page);
  await page.goto(url.origin);
  await page.locator('.marquee h1').waitFor();
  await page.evaluate(() => document.fonts.ready);
  const top = await page.locator('.ticket-dock').evaluate(e => e.offsetTop);
  for (let i = 0; i < 6; i++) {
    await btn('Phim tiếp theo').click();
    assert.equal(await page.locator('.ticket-dock').evaluate(e => e.offsetTop), top, 'movie change moved controls');
  }
  await btn('Đặt vé nhanh').click();
  await page.locator('.manual-ticket select').first().waitFor();
  await btn('Trợ lý Nex AI').click();
  await page.locator('.ask-ticket').waitFor();
  await page.evaluate(() => {
    window.holdGrant = true;
    window.chatFlicker = false;
    const audit = new MutationObserver(() => {
      if (document.querySelector('dialog.concierge[open] .conversation-form')) window.chatFlicker = true;
    });
    audit.observe(document.body, { childList: true, subtree: true });
    window.audit = audit;
  });
  await btn('Nói với Nex').click();
  await page.waitForFunction(() => window.consent && document.querySelector('.call-screen'));
  await page.evaluate(async () => {
    await Promise.all(document.getAnimations().filter(a => a.animationName === 'panel-in').map(a => a.finished));
    window.audit.disconnect();
  });
  assert.equal(await page.evaluate(() => window.chatFlicker), false);
  const before = await inspect();
  await page.evaluate(() => window.consent());
  await page.getByText('Nex AI đang nghe', { exact: true }).waitFor();
  const after = await inspect();
  assert.deepEqual(after, before, 'granting microphone consent changed control geometry');

  await btn('Thu nhỏ cuộc gọi').click();
  await settle();
  assert(await btn('Mở màn hình cuộc gọi').evaluate(e => e === document.activeElement));
  await btn('Mở màn hình cuộc gọi').click();
  await settle();
  await btn('Chọn mic').click();
  await page.locator('dialog.mic-picker').waitFor();
  await page.keyboard.press('Escape');
  await settle();
  assert(await page.evaluate(() => window.mic.track.readyState === 'live'));
  assert(await page.evaluate(() => {
    document.querySelector('.call-end').click();
    return window.mic.track.readyState === 'ended';
  }), 'waiting for an exit animation delayed microphone release');
  await settle();
  await page.evaluate(() => { window.holdGrant = false; return window.mic.context.close(); });
  await page.locator('dialog .start-call').click();
  await settle();
  await page.getByText('Nex AI đang nghe', { exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await settle();
  assert(await page.evaluate(() => window.mic.track.readyState === 'ended'));
  const { changes, available } = await page.evaluate(async () => {
    await window.mic.context.close();
    return { changes: window.changes, available: window.snapshotsAvailable };
  });
  if (reduced || !available) assert.equal(changes.length, 0);
  else {
    assert.deepEqual(changes.map(e => e.name), ['minimize', 'expand', 'mic-close', 'hangup', 'dial', 'dismiss']);
    for (const entry of changes) {
      assert(!entry.skipped, entry.name + ' skipped ' + entry.skipped);
      assert(entry.animations.length && entry.end, entry.name + ' missed animation');
      const gaps = entry.frames.slice(1).map((time,i) => time - entry.frames[i]).sort((a,b) => a-b);
      console.log(entry.name, 'setup', Math.round(entry.ready - entry.start), 'ms, frames', entry.frames.length,
        'median gap', Math.round(gaps[Math.floor(gaps.length / 2)] || 0), 'ms');
    }
  }
  assert.deepEqual(errors, []);
  console.log('PASS stable hero, no white flash, mic layout, animation and immediate hangup', engine, width, reduced);
}

(async () => {
  const browser = await playwright[engine].launch({ executablePath: process.env.TEST_BROWSER_PATH || undefined });
  try { await motion(browser); } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
