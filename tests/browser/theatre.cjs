/* Exercise the same WebGL component as checkout, on the local demo only.
   Run with NEX_TEST_URL=http://localhost:5173 node tests/browser/theatre.cjs */
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const root = new URL(process.env.NEX_TEST_URL || 'http://localhost:5173');
assert(['localhost', '127.0.0.1', '[::1]'].includes(root.hostname));

async function exercise(browser, width, touch) {
  const page = await browser.newPage({
    viewport: { width, height: touch ? 844 : 940 },
    hasTouch: touch,
    isMobile: touch,
    deviceScaleFactor: touch ? 2 : 1,
    reducedMotion: touch ? 'reduce' : 'no-preference',
  });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.setDefaultTimeout(15000);
  const btn = name => page.getByRole('button', { name, exact: true });
  const hall = page.locator('.auditorium');
  const idle = () => page.waitForSelector('.auditorium[data-ready="true"] .aud-stage:not([data-moving])');
  const point = async label => {
    const seat = page.locator(`[data-seat="${label}"]`);
    await seat.waitFor();
    const rect = await seat.boundingBox();
    return [rect.x + rect.width / 2, rect.y + rect.height / 2];
  };
  const tap = async label => {
    const coords = await point(label);
    return touch ? page.touchscreen.tap(...coords) : page.mouse.click(...coords);
  };
  const longPress = async (label, offset = 0) => {
    const [x, y] = await point(label);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x + offset, y }] });
    await hall.locator('.aud-seek strong').waitFor();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
    await idle();
  };
  await page.route('**/api/v1/**', route => route.fulfill({ json: { success: true, data: [] } }));
  await page.goto(root.origin + '/seat-map-3d');
  await idle();
  await page.evaluate(() => {
    window.testStage = document.querySelector('.aud-stage canvas');
    window.testClip = document.querySelector('.aud-film video');
  });
  assert.equal(await btn('Ánh sáng theo video').getAttribute('aria-pressed'), 'true');
  if (touch) {
    // The touch fixture has reduced motion enabled. Wait for a deliberate
    // gesture before downloading media.
    assert(await page.evaluate(() => testClip.paused && !testClip.getAttribute('src')));
    await btn('Phát phim mẫu').click();
  }
  await page.waitForFunction(() => testClip.muted && !testClip.paused && testClip.currentTime > 0);
  await btn('Tạm dừng phim mẫu').click();
  await page.waitForFunction(() => testClip.paused);
  const timeline = page.getByRole('slider', { name: 'Tua video' });
  assert.equal(await timeline.count(), 0);
  if (touch) await btn('Tua video').tap();
  else await page.locator('.aud-stage').hover({ position: { x: 85, y: 110 } });
  await timeline.waitFor();
  if (touch) await timeline.tap();
  else await timeline.click();
  await page.waitForFunction(() => testClip.paused && Math.abs(testClip.currentTime - testClip.duration / 2) < 0.2);
  const track = await timeline.boundingBox();
  const middle = Math.round(track.x + track.width / 2);
  const destination = Math.round(track.x + track.width * .75);
  const y = Math.round(track.y + track.height / 2);
  if (touch) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: middle, y }] });
    // The timeline normally hides after 2.8 seconds, including on a still finger.
    await page.waitForTimeout(3000);
    assert.equal(await timeline.count(), 1);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: destination, y }] });
    assert(await page.evaluate(() => Math.abs(testClip.currentTime - testClip.duration / 2) < 0.2));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  } else {
    await page.mouse.move(middle, y);
    await page.mouse.down();
    await page.mouse.move(destination, y, { steps: 6 });
    assert(await page.evaluate(() => Math.abs(testClip.currentTime - testClip.duration / 2) < 0.2));
    await page.mouse.up();
  }
  await page.waitForFunction(() => testClip.paused && Math.abs(testClip.currentTime - testClip.duration * .75) < 0.2);
  // A non-seekable response must never send the viewer back to the start.
  await page.evaluate(() => Object.defineProperty(testClip, 'seekable', {
    configurable: true, value: { length: 0 },
  }));
  await timeline.press('5');
  await page.getByText('Đoạn này chưa tải. Bạn thử tua lại sau.', { exact: true }).waitFor();
  assert(await page.evaluate(() => Math.abs(testClip.currentTime - testClip.duration * .75) < 0.2));
  await page.evaluate(() => { delete testClip.seekable; });
  await timeline.evaluate(element => element.blur());
  await timeline.waitFor({ state: 'hidden', timeout: 5000 });
  await btn('Tua video').focus();
  await page.keyboard.press('Enter');
  await timeline.press('ArrowRight');
  await page.waitForFunction(() => testClip.currentTime > testClip.duration / 2 + 4.5);
  await timeline.press('5');
  await page.waitForFunction(() => !testClip.seeking && Math.abs(testClip.currentTime - testClip.duration / 2) < 0.2);
  await timeline.press('Escape');
  assert.equal(await timeline.count(), 0);
  assert.equal(await page.locator('.aud-tools .aud-film').count(), 1);
  const pausedAt = await page.evaluate(() => testClip.currentTime);
  const total = () => page.locator('.studio-total').innerText();
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await tap('B3');
  assert.match(await total(), /\n0\s₫$/);
  await tap('C4');
  assert.match(await total(), /\n0\s₫$/);
  await tap('D3');
  assert.match(await total(), /95\.000/);
  assert(await page.evaluate(() => window.testStage === document.querySelector('.aud-stage canvas')));
  await tap('D3');
  if (!touch) {
    // The two sides share a booking ID. Crossing the centre seam should
    // still render a new view, without selecting or reloading the room.
    const [x, y] = await point('E1–E2');
    const preview = page.locator('.aud-peek[data-side]');
    const peek = async (dx, label) => {
      await page.mouse.move(x + dx, y);
      await preview.getByText(label, { exact: true }).waitFor();
      return preview.locator('canvas').evaluate(canvas => canvas.toDataURL());
    };
    const left = await peek(-16, 'Ghế E1 · Đôi');
    const right = await peek(16, 'Ghế E2 · Đôi');
    assert(left !== right, 'Both cushions showed the same preview');
    assert.match(await total(), /\n0\s₫$/);
  }
  await tap('E1–E2');
  assert.match(await total(), /190\.000/);
  assert.match(await page.locator('.studio-picked').innerText(), /2 người/);
  if (touch) {
    await longPress('E1–E2', 12);
    assert.match(await page.locator('.aud-seek strong').innerText(), /E2/);
    assert.match(await total(), /190\.000/);
    await btn('Về sơ đồ ghế').click();
    await idle();
    await btn('Xem từ E2').click();
  } else {
    await btn('Xem từ E1').click();
  }
  await idle();
  if (touch) {
    await btn('Vị trí trước').click();
    await idle();
  }
  assert.match(await page.locator('.aud-seek strong').innerText(), /E1/);
  await btn('Vị trí sau').click();
  await idle();
  assert.match(await page.locator('.aud-seek strong').innerText(), /E2/);
  assert(await page.evaluate(time => testClip === document.querySelector('.aud-film video')
    && testClip.paused && testClip.currentTime === time, pausedAt));
  assert.match(await total(), /190\.000/);
  await btn('Bỏ E1–E2').click();
  assert.equal(await page.locator('.studio-picked button').count(), 0);
  await page.getByLabel('Đổi góc nhìn theo ghế').selectOption('2');
  await idle();
  const frontAngle = parseInt(await page.locator('.aud-angle strong').innerText(), 10);
  await page.getByLabel('Đổi góc nhìn theo ghế').selectOption('20');
  await idle();
  assert(frontAngle > parseInt(await page.locator('.aud-angle strong').innerText(), 10));
  await btn('Mô phỏng khán giả').click();
  await btn('Tắt đèn rạp').click();
  await btn('Chọn D3').click();
  await btn('Về sơ đồ ghế').click();
  await idle();
  assert.equal(await hall.getAttribute('data-view'), 'center');
  if (touch) {
    await longPress('D4');
    assert.equal(await hall.getAttribute('data-view'), 'seat');
    assert.match(await page.locator('.aud-seek strong').innerText(), /D4/);
    assert.match(await total(), /95\.000/);
    await btn('Về sơ đồ ghế').click();
    await idle();
  } else {
    await page.mouse.move(...(await point('C2')));
    await page.locator('.aud-peek[data-side]').waitFor();
    assert.match(await page.locator('.aud-peek').innerText(), /C2/);
    await page.mouse.down();
    await page.mouse.move(435, 400, { steps: 5 });
    await page.mouse.up();
    assert.equal(await hall.getAttribute('data-view'), 'orbit');
    assert.match(await total(), /95\.000/);
    await btn('Toàn màn hình').click();
    await btn('Thoát toàn màn hình').click();
  }
  await btn('Từ trên').click();
  await idle();
  await btn('2D').click();
  assert(await page.evaluate(() => testClip.paused && !testClip.isConnected && !testClip.getAttribute('src')));
  assert.match(await total(), /95\.000/);
  assert.equal(await page.locator('.seat-grid [aria-pressed=true]').count(), 1);
  await btn('3D').click();
  await idle();
  await page.getByLabel('Chọn phòng chiếu').selectOption('1');
  await idle();
  assert.equal(await page.locator('.studio-picked button').count(), 0);
  assert.equal(await page.locator('.aud-marker').count(), 59);
  assert.equal(await page.locator('[data-seat="E1"]').count(), 1);
  await btn('Từ trên').click();
  await idle();
  await page.getByLabel('Nội dung màn chiếu').selectOption('2');
  await tap('H6–H7');
  assert.match(await total(), /190\.000/);
  await page.evaluate(() =>
    document
      .querySelector('.aud-stage canvas')
      .dispatchEvent(new Event('webglcontextlost', { cancelable: true })),
  );
  await page.locator('.seat-grid').waitFor();
  assert(await btn('3D').isDisabled());
  assert.match(await total(), /190\.000/);
  assert.deepEqual(errors, []);
  console.log('PASS', width, 'selection, POV, live canvas, camera gestures, aisles, 2D fallback');
  await page.close();
}

(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--enable-unsafe-swiftshader'],
  });
  try {
    await exercise(browser, 1360, false);
    await exercise(browser, 390, true);
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
