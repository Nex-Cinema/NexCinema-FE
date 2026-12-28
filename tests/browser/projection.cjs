/* Run against /seat-map-3d on a local development or preview server. The
   silent 4x2 calibration source is injected only in this browser context. */
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { chromium } = require('playwright');
const root = new URL(process.env.NEX_TEST_URL || 'http://localhost:5173');
assert(['localhost', '127.0.0.1', '[::1]'].includes(root.hostname));

// Measure the composited stage, not just the movie. Sampling pixels is confined
// to this regression test, never performed by the playback loop.
async function measure(stage) {
  const png = await stage.screenshot();
  return stage.evaluate(async (_, bytes) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + bytes;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const mean = (x, y, w, h) => {
      const pixels = ctx.getImageData(
        x * image.width,
        y * image.height,
        w * image.width,
        h * image.height,
      ).data;
      const rgb = [0, 0, 0];
      for (let i = 0; i < pixels.length; i += 4) {
        for (let j = 0; j < 3; j++) rgb[j] += pixels[i + j];
      }
      return rgb.map(sum => (sum * 4) / pixels.length);
    };
    return {
      wallL: mean(0.25, 0.19, 0.07, 0.2),
      wallR: mean(0.68, 0.19, 0.07, 0.2),
      seatL: mean(0.337, 0.57, 0.047, 0.025),
      seatR: mean(0.617, 0.57, 0.047, 0.025),
      carpet: mean(0.2, 0.737, 0.043, 0.045),
      screen: mean(0.43, 0.2, 0.04, 0.11),
    };
  }, png.toString('base64'));
}

async function check(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', event => {
    if (event.type() === 'error') errors.push(event.text());
  });
  await page.route('**/api/v1/**', route => route.fulfill({ json: { success: true, data: [] } }));
  await page.goto(root.origin + '/seat-map-3d');
  const button = name => page.getByRole('button', { name, exact: true });
  const stage = page.locator('.aud-stage');
  await page.locator('.aud-film video').waitFor({ state: 'attached' });
  await button('Tắt đèn rạp').click();
  await button('Hiện số ghế').click();
  assert.equal(await button('Ánh sáng theo video').getAttribute('aria-pressed'), 'true');
  const source = readFileSync(join(__dirname, '../fixtures/projection.mp4'));
  const video = page.locator('.aud-film video');
  await video.evaluate(async (element, bytes) => {
    element.loop = false;
    element.src = 'data:video/mp4;base64,' + bytes;
    element.load();
    await new Promise((ok, fail) => {
      element.onloadeddata = ok;
      element.onerror = () => fail(new Error(element.error.message));
    });
  }, source.toString('base64'));
  const sample = async t => {
    await video.evaluate(async (element, time) => {
      await new Promise(resolve => {
        element.onseeked = resolve;
        element.currentTime = time;
      });
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    }, t);
    return measure(stage);
  };
  // 1.5 seconds per field. First black, white, red/blue and the reverse.
  const black = await sample(0.68);
  const white = await sample(2.18);
  await button('Bật đèn rạp').click();
  const litBlack = await sample(0.72);
  const lit = await sample(2.26);
  await button('Tắt đèn rạp').click();
  const dimmed = await sample(2.31);
  for (const zone of ['wallL', 'wallR', 'seatL', 'seatR', 'carpet']) {
    const sum = frame => frame[zone].reduce((a, b) => a + b, 0);
    assert(sum(black) < sum(litBlack) * 0.6, 'House lights did not dim in ' + zone);
    assert(Math.abs(sum(dimmed) - sum(white)) < 2, 'Room did not return to dark in ' + zone);
  }
  assert(Math.abs(white.screen[1] - lit.screen[1]) < 2, 'House lights dimmed the film');
  const left = await sample(3.68);
  const right = await sample(5.18);
  const grey = await sample(6.68);
  const dark = await sample(8.18);
  const again = await sample(12.68);
  await button('Ánh sáng theo video').click();
  const off = await sample(2.18);
  for (const zone of ['seatL', 'seatR', 'wallL', 'wallR', 'carpet']) {
    const total = frame => frame[zone].reduce((a, b) => a + b, 0);
    assert(total(white) > total(grey) && total(grey) > total(dark) && total(dark) >= total(black), zone);
    assert(total(white) - total(black) > 45, 'Bright frames must light up ' + zone);
    assert(Math.abs(total(black) - total(again)) < 2, 'Previous light persisted on ' + zone);
    assert(total(white) > total(off) + 3, 'Missing light control for ' + zone);
  }
  for (const pair of ['wall', 'seat']) {
    assert(
      left[pair + 'L'][0] > right[pair + 'L'][0] + 14 && right[pair + 'R'][0] > left[pair + 'R'][0] + 14,
      pair + ' red',
    );
    assert(
      left[pair + 'R'][2] > right[pair + 'R'][2] + 14 && right[pair + 'L'][2] > left[pair + 'L'][2] + 14,
      pair + ' blue',
    );
  }
  assert(off.screen[1] > 200, 'Disabling light spill must preserve the film');
  assert.deepEqual(errors, []);
  console.log('PASS projection direction, brightness, seek, fade to black and independent light control');
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--enable-unsafe-swiftshader'],
  });
  try {
    await check(browser);
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
