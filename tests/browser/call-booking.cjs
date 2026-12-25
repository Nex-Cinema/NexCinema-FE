/* Loopback only. Read live proposals. Stub the call, auth and every mutation
   unless explicitly running the separate, seeded local hold-and-release check. */
const assert = require('node:assert/strict');
const { join } = require('node:path');
const playwright = require('playwright');
const accessibility = require('./accessibility.cjs');
const { installDevices } = require('./call.cjs');

const origin = new URL(process.env.NEX_TEST_URL || 'http://localhost:5188');
assert(['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname));
const engine = process.env.ENGINE || 'chromium';
assert(['chromium', 'webkit', 'firefox'].includes(engine));
const live = process.env.NEX_TEST_DEMO_HOLD === '1';
if (live) assert(process.env.NEX_TEST_DEMO_PASSWORD && origin.origin === 'http://localhost:5188');

async function test(browser) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, serviceWorkers: 'block', locale: 'vi-VN', timezoneId: 'Europe/London',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  await page.addInitScript(installDevices);
  let connects = 0;
  let maps = 0;
  let scenario = '';
  let offers;
  let lastWrite;
  let token;
  let expireSeconds = 600;
  const writes = [];
  const errors = [];
  const button = name => page.getByRole('button', { name, exact: true });
  const click = name => button(name).click();
  const title = name => page.getByRole('heading', { name, exact: true }).waitFor();
  const check = async (name, audit = true) => {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => document.querySelector('.call-slip')?.getAnimations({ subtree: true })
      .every(a => !Number.isFinite(a.effect?.getComputedTiming()?.endTime) || a.playState === 'finished'));
    const dimensions = await page.locator('.call-slip').evaluate(element => ({
      actual: element.scrollWidth, available: element.clientWidth,
      bottom: element.getBoundingClientRect().bottom, height: innerHeight,
    }));
    assert(dimensions.actual <= dimensions.available + 1 && dimensions.bottom <= dimensions.height + 1, JSON.stringify(dimensions));
    if (process.env.CAPTURES) await page.screenshot({ path: join(process.env.CAPTURES, engine + '-booking-' + name + '.png') });
    if (audit) await accessibility(page, 'call-booking-' + name);
  };
  let seq = 0;
  const call = (name, args, extra = []) => page.evaluate(async ({ id, name, args, extra }) => {
    await hardware.send({ type: 'response.created', response: { id } });
    await hardware.send({ type: 'response.done', response: { id, status: 'completed', output: [
      { type: 'function_call', call_id: id, name, arguments: JSON.stringify(args) }, ...extra,
    ] } });
    const reply = JSON.parse(hardware.sent.find(event => event.item?.call_id === id)?.item.output || 'null');
    if (!reply?.waiting) {
      await hardware.send({ type: 'response.created', response: { id: id + '-reply' } });
      await hardware.send({ type: 'response.done', response: { id: id + '-reply', status: 'completed', output: [] } });
    }
    return reply;
  }, { id: 'event-' + ++seq, name, args, extra });
  const prepare = (choice = 'selected') => call('prepare_booking', { choice });
  const find = async () => {
    const result = await call('find_tickets', { message: 'Hai vé ngày mai', period: 'unspecified' });
    await page.locator('.call-seating .seat-grid').waitFor();
    // Wait for the new offer to be selectable before injecting a later
    // price/availability change. WebKit may still be painting the old grid.
    await page.locator('.call-seating .room-stub button:enabled').waitFor();
    return result;
  };
  const connected = async () => {
    assert.equal(connects, 1);
    assert(await page.evaluate(() => !hardware.closed && hardware.outgoing.readyState === 'live'));
  };
  page.on('pageerror', err => errors.push(err.message));
  await context.route('**/*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== origin.origin && url.protocol.startsWith('http')) return route.abort();
    const path = url.pathname.replace(/^\/api\/v1/, '');
    const ok = data => route.fulfill({ json: { success: true, data } });
    const fail = status => route.fulfill({ status, json: { success: false, message: 'test' } });
    if (path === '/assistant/capabilities') return ok({ local: true, realtime: true, privateVoice: true });
    if (path === '/assistant/preview-call') { connects++; return ok({ sdp: 'v=0 test' }); }
    if (path === '/assistant/plan') {
      const response = await route.fetch();
      const json = await response.json();
      offers = json.data.offers;
      return route.fulfill({ response, json });
    }
    if (path === '/auth/login') {
      if (live) return route.continue();
      if (scenario === 'bad-login') return fail(401);
      return ok({ taiKhoan: { VaiTro: scenario === 'wrong-role' ? 'ADMIN' : 'CUSTOMER', TenDangNhap: 'loopback-user', HoTen: 'Test' },
        tokens: { accessToken: 'loopback-token', refreshToken: 'loopback-refresh' } });
    }
    if (path === '/auth/refresh-token') return fail(401);
    if (/^\/suat-chieu\/[^/]+\/ghe$/.test(path)) {
      if (url.searchParams.has('after')) return route.continue();
      maps++;
      if (scenario === 'offline') return fail(503);
      const response = await route.fetch();
      const json = await response.json();
      for (const seat of json.data.Ghe) {
        if (scenario === 'new-price') seat.GiaVeTinhToan += 5000;
        if (scenario === 'sold') seat.TrangThai = 'DA_DAT';
      }
      return route.fulfill({ response, json });
    }
    if (path === '/dat-ve/giu-ghe' || path === '/dat-ve/huy-giu-ghe') {
      const payload = req.postDataJSON();
      const holding = path.endsWith('/giu-ghe');
      writes.push({ path, payload });
      if (live) {
        const response = await route.fetch();
        if (response.ok()) lastWrite = holding ? payload : null;
        return route.fulfill({ response });
      }
      if (scenario === 'conflict') return fail(409);
      if (scenario === 'expired-auth') return fail(401);
      if (scenario === 'failed-release') return fail(503);
      return ok({
        MaSuatChieu: payload.MaSuatChieu, ThoiGianHetHan: new Date(Date.now() + 1000 * expireSeconds).toISOString(),
        DanhSachGhe: payload.DanhSachMaGheSuatChieu.map(MaGheSuatChieu =>
          ({ MaGheSuatChieu, TrangThai: holding ? 'DANG_GIU' : 'TRONG' })),
      });
    }
    if (path === '/payment/gateways') return ok([]);
    if (req.method() !== 'GET' && req.method() !== 'HEAD') {
      errors.push(path);
      return route.abort();
    }
    return route.continue();
  });

  const stock = async state => {
    const first = writes.findLast(write => write.path === '/dat-ve/giu-ghe').payload;
    const response = await context.request.get(origin.origin + '/api/v1/suat-chieu/' + first.MaSuatChieu + '/ghe');
    const seats = (await response.json()).data.Ghe;
    for (const id of first.DanhSachMaGheSuatChieu) {
      assert.equal(seats.find(s => s.MaGheSuatChieu === id).TrangThai, state);
    }
  };
  const login = async () => {
    await page.locator('.call-login [name=username]').fill(live ? 'khachhang01' : 'loopback-user');
    await page.locator('.call-login [name=password]').fill(live ? process.env.NEX_TEST_DEMO_PASSWORD : 'test-only-input');
    await click('Đăng nhập');
  };
  try {
    await page.goto(origin.origin + '/?nex=voice');
    await click('Gọi Nex AI');
    await page.getByText('Nex AI đang nghe', { exact: true }).waitFor();
    assert.equal((await prepare()).status, 'missing');
    const result = await find();
    assert(result.offers.length >= 2);
    await page.locator('.call-seating .seat-grid').waitFor();
    await button('Chốt suất này').waitFor();
    const wait = [{ name: 'wait_for_user', call_id: 'pause', type: 'function_call', arguments: '{}' }];
    assert((await call('prepare_booking', { choice: 'first' }, wait)).waiting);
    assert.equal((await call('prepare_booking', { choice: 'first', total: 1 })).status, 'missing');
    assert.equal(await page.locator('.call-slip').count(), 0);
    const second = await prepare('second');
    assert.equal(second.status, 'review');
    assert.equal(second.signInRequired, true);
    assert.equal(second.offer.time, offers[1].time);
    await title('Xem lại vé');
    assert.equal(await page.locator('.ticket-movie h3').innerText(), offers[1].movie.title);
    assert.equal(await page.locator('.ticket-seats strong').innerText(), offers[1].seats.map(s => s.label).join(', '));
    await connected();
    await check('review');
    assert.equal(maps, 1, 'The first proposal automatically opens the live seat map');
    assert.equal(writes.length, 0);
    await page.keyboard.press('Escape');
    await button('Chốt suất này').waitFor();
    await click('Chốt suất này');
    await click('Đăng nhập để giữ ghế');
    await page.locator('.call-login').waitFor();
    await page.evaluate(() => { hardware.hide(true); hardware.hide(false); });
    assert(await page.evaluate(() => !hardware.outgoing.enabled));
    assert.equal(await button('Bật mic').count(), 0);
    await check('login');
    if (!live) {
      for (scenario of ['bad-login', 'wrong-role']) {
        await login();
        await page.locator('.call-login [role=alert]').waitFor();
        assert(!await page.evaluate(() => localStorage.getItem('accessToken')));
        await connected();
      }
      scenario = '';
      await page.keyboard.press('Escape');
      assert(await page.evaluate(() => hardware.outgoing.enabled));
      await click('Tắt mic');
      await click('Đăng nhập để giữ ghế');
    }
    await login();
    await button('Xác nhận giữ ghế').waitFor();
    assert.equal(await page.evaluate(() => hardware.outgoing.enabled), live);
    if (!live) await click('Bật mic');
    assert(await page.evaluate(() => hardware.outgoing.enabled));
    token = await page.evaluate(() => localStorage.getItem('accessToken'));
    assert(token);
    assert(!await page.evaluate(() => /loopback-user|test-only-input|khachhang01|accessToken|password|MaGhe|showtimeId/.test(JSON.stringify(hardware.sent))));
    assert.equal(writes.length, 0);
    assert.equal(maps, 1, 'Login alone cannot request a hold');
    if (!live) {
      await page.setViewportSize({ width: 1280, height: 800 });
      await check('desktop');
      await page.setViewportSize({ width: 320, height: 568 });
      await check('small', false);
      await page.setViewportSize({ width: 844, height: 390 });
      await check('landscape', false);
      await page.setViewportSize({ width: 375, height: 667 });
      await check('compact', false);
      await find();
      assert.equal(await page.locator('.call-slip').count(), 0);
      for (scenario of ['new-price', 'sold']) {
        assert.equal((await prepare()).status, 'review', 'The quote must be visible before the hold check');
        await click('Xác nhận giữ ghế');
        await title('Cần chọn lại');
        assert.equal(await button('Xác nhận giữ ghế').count(), 0);
        await click('Quay lại cuộc gọi');
        await connected();
      }
      assert.equal(writes.length, 0);
      scenario = 'offline';
      await prepare();
      await click('Xác nhận giữ ghế');
      await page.locator('.call-slip [role=alert]').waitFor();
      assert.equal(writes.length, 0);
      scenario = '';
    }
    const chosen = live ? offers[1] : offers[0];
    await button('Xác nhận giữ ghế').evaluate(el => { el.click(); el.click(); });
    await title('Đã giữ ghế');
    assert.equal(writes.length, 1);
    assert.deepEqual(writes[0].payload, {
      MaSuatChieu: chosen.showtimeId, DanhSachMaGheSuatChieu: chosen.seats.map(s => s.id), TongTienDuKien: chosen.total,
    });
    if (live) await stock('DANG_GIU');
    const acknowledgements = () => page.evaluate(() => hardware.sent.filter(e =>
      e.type === 'response.create' && e.response?.instructions?.includes('xác nhận giữ ghế')).length);
    assert.equal(await acknowledgements(), 1);
    const timer = page.getByRole('timer', { name: 'Thời gian giữ ghế còn lại' });
    const start = await timer.innerText();
    assert.match(start, /^\d{2}:\d{2}$/);
    await check('held');
    await connected();
    assert.equal((await prepare('second')).status, 'held');
    assert.equal(writes.length, 1);
    await page.waitForFunction(value => document.querySelector('.hold-time strong')?.innerText !== value, start);
    await page.keyboard.press('Escape');
    await title('Trả lại ghế?');
    await click('Tiếp tục giữ ghế');
    assert.equal(writes.length, 1);
    await click('Dừng');
    await page.locator('.call-finished').waitFor();
    assert(await page.evaluate(() => hardware.closed && hardware.outgoing.readyState === 'ended'));
    await title('Đã giữ ghế');
    if (!live) {
      await click('Gọi lại Nex AI');
      await page.getByText('Nex AI đang nghe', { exact: true }).waitFor();
      await page.waitForFunction(() => hardware.sent.some(e => e.item?.content?.[0]?.text.includes('Rạp đã giữ tạm ghế')));
      assert.equal(connects, 2);
      assert.equal(await acknowledgements(), 0, 'redial restores the hold without announcing another reservation');
      assert.equal(writes.length, 1);
      await click('Dừng');
      await page.locator('.call-finished').waitFor();
      scenario = 'failed-release';
      await click('Trả ghế');
      await click('Xác nhận trả ghế');
      await page.locator('.call-slip [role=alert]').waitFor();
      await title('Đã giữ ghế');
      await button('Đóng và đợi ghế hết hạn').waitFor();
      scenario = '';
    }
    await click('Trả ghế');
    await click('Xác nhận trả ghế');
    await title('Đã trả ghế');
    assert.equal(writes.at(-1).path, '/dat-ve/huy-giu-ghe');
    assert.deepEqual(writes.at(-1).payload.DanhSachMaGheSuatChieu, chosen.seats.map(s => s.id));
    if (live) await stock('TRONG');
    assert.equal(connects, live ? 1 : 2);
    assert.deepEqual(errors, []);
    console.log('PASS', engine, live ? 'seeded local hold & release' : 'simulated writes',
      'review, guest auth, mic privacy, stale inventory, single confirmation, active timer and release');
    if (live) {
      // The media events are controlled locally. The two inventory mutations,
      // the QR status page, and the independent stock reads use the sample API.
      await click('Chọn lại ghế');
      await page.locator('.call-seating .seat-grid').waitFor();
      await click('Gọi lại Nex AI');
      await page.getByText('Nex AI đang nghe', { exact: true }).waitFor();
      await page.waitForFunction(() => hardware.sent.some(e => e.item?.content?.[0]?.text.includes('Sơ đồ ghế')));
      const selected = await page.locator('.seat-grid [aria-pressed=true]').allTextContents();
      assert.deepEqual(selected, chosen.seats.map(s => s.label));
      await page.evaluate(async () => {
        const item_id = 'current-voice-request';
        await hardware.send({ type: 'input_audio_buffer.speech_started', item_id });
        await hardware.send({ type: 'input_audio_buffer.speech_stopped', item_id });
        await hardware.send({ type: 'conversation.item.input_audio_transcription.completed', item_id,
          transcript: 'Okay, ghế này ổn đó, đặt đi.' });
      });
      const hold = await call('prepare_booking', { choice: 'selected', intent: 'hold' });
      assert.equal(hold.status, 'held');
      assert.equal(hold.paid, false);
      assert.equal(hold.qr, 'hold');
      assert.deepEqual(hold.offer.seats, selected);
      assert.equal(writes.length, 3);
      assert.deepEqual(writes[2].payload, writes[0].payload);
      await title('Đã giữ ghế');
      await stock('DANG_GIU');
      const link = await page.locator('.hold-scan a').getAttribute('href');
      assert.equal(new URL(link).origin, origin.origin);
      const reader = await context.newPage();
      await reader.goto(link);
      await reader.getByText(selected.join(', '), { exact: true }).waitFor();
      await page.bringToFront();
      assert(await page.evaluate(() => !hardware.closed && hardware.outgoing.readyState === 'live'));
      await click('Trả ghế');
      await click('Xác nhận trả ghế');
      await title('Đã trả ghế');
      await reader.getByText('Đã hết giữ chỗ').waitFor({ timeout: 22000 });
      await reader.close();
      await stock('TRONG');
      assert.equal(writes.length, 4);
      await click('Dừng');
      assert.deepEqual(errors, []);
      console.log('PASS controlled speech transcript, actual demo hold, independent inventory and QR, release');
      return;
    }
    await click('Quay lại hội thoại');
    await click('Gọi Nex AI');
    await page.getByText('Nex AI đang nghe', { exact: true }).waitFor();
    await find();
    await button('Chốt suất này').waitFor({ state: 'visible' });
    await page.locator('.call-seating .seat-grid').waitFor();
    await prepare();
    scenario = 'conflict';
    await click('Xác nhận giữ ghế');
    await title('Cần chọn lại');
    await click('Quay lại cuộc gọi');
    scenario = 'expired-auth';
    await prepare();
    await click('Xác nhận giữ ghế');
    await button('Đăng nhập để giữ ghế').waitFor();
    assert.equal(new URL(page.url()).pathname, '/');
    await click('Đăng nhập để giữ ghế');
    scenario = '';
    await login();
    expireSeconds = 2;
    await click('Tắt mic');
    await click('Xác nhận giữ ghế');
    await title('Đã giữ ghế');
    assert.equal(await acknowledgements(), 0, 'stay silent when muted');
    await click('Bật mic');
    await title('Đã hết giờ');
    assert.equal(await button('Trả ghế').count(), 0);
    await click('Quay lại cuộc gọi');
    await find();
    await prepare();
    // A person can keep talking while they tap. No delayed acknowledgement
    // should cut into this turn, and this hold must still show its timer.
    await page.evaluate(() => hardware.send({ type: 'input_audio_buffer.speech_started', item_id: 'talking' }));
    await click('Xác nhận giữ ghế');
    await title('Đã giữ ghế');
    assert.equal(await acknowledgements(), 0);
    await page.evaluate(() => hardware.send({ type: 'input_audio_buffer.speech_stopped' }));
    await title('Đã hết giờ');
    await click('Quay lại cuộc gọi');
    await find();
    await prepare();
    expireSeconds = 600;
    await click('Xác nhận giữ ghế');
    await title('Đã giữ ghế');
    assert.equal(await acknowledgements(), 1, 'one spoken confirmation in the second call');
    await click('Tiếp tục thanh toán');
    await title('Xác nhận & thanh toán');
    assert(await page.evaluate(() => !hardware.closed && hardware.outgoing.readyState === 'live'));
    const count = writes.length;
    await click('Quay lại chọn ghế');
    await page.locator('.call-seating .seat-grid').waitFor();
    assert(await page.evaluate(() => !hardware.closed && hardware.outgoing.readyState === 'live'));
    assert.equal(writes.length, count + 1);
    assert.equal(writes.at(-1).path, '/dat-ve/huy-giu-ghe');
    assert.deepEqual(errors, []);
    console.log('PASS', engine, 'conflict, in-call session recovery, expiry and regular checkout handoff without payment');
  } finally {
    if (live && lastWrite && token) {
      const { MaSuatChieu, DanhSachMaGheSuatChieu } = lastWrite;
      const response = await context.request.post(origin.origin + '/api/v1/dat-ve/huy-giu-ghe',
        { headers: { Authorization: 'Bearer ' + token }, data: { MaSuatChieu, DanhSachMaGheSuatChieu } });
      assert(response.ok(), 'local test cleanup');
      await stock('TRONG');
    }
    await context.unrouteAll({ behavior: 'wait' });
    await context.close();
  }
}

(async () => {
  const browser = await playwright[engine].launch({ executablePath: process.env.TEST_BROWSER_PATH || undefined });
  try { await test(browser); } finally { await browser.close(); }
})().catch(error => { console.error(String(error.stack).replace(/Bearer \S+/gi, '[auth]')); process.exitCode = 1; });
