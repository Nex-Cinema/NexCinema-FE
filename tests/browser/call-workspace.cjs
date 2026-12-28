/* Live local catalog, deterministic WebRTC events. All mutations and PayOS
   are stubbed. No real microphone, credentials, or chargeable connection. */
const assert = require('node:assert/strict');
const { join } = require('node:path');
const playwright = require('playwright');
const audit = require('./accessibility.cjs');
const { installDevices } = require('./call.cjs');

const host = new URL(process.env.NEX_TEST_URL || 'http://localhost:5188');
assert(['localhost', '127.0.0.1', '[::1]'].includes(host.hostname));
const engine = process.env.ENGINE || 'chromium';
const shots = process.env.CAPTURES;
const auth = () => {
  localStorage.setItem('accessToken', 'in-call-fixture');
  localStorage.setItem('userRole', 'CUSTOMER');
  localStorage.setItem('userCode', 'fixture-private');
};

async function test(browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'vi-VN', serviceWorkers: 'block' });
  const p = await ctx.newPage();
  p.setDefaultTimeout(6000);
  await p.addInitScript(installDevices);
  await p.addInitScript(auth);
  const errors = [], writes = [], orders = [];
  let connects = 0, currentMap, active, check = false;
  const id = '123e4567-e89b-12d3-a456-426614174000';
  const tx = 'ea4e0001-e89b-12d3-a456-426614174000';
  p.on('pageerror', error => errors.push(error.message));
  await ctx.route('**/*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.href === 'https://www.youtube.com/iframe_api') return route.fulfill({
      contentType: 'text/javascript',
      body: `window.YT = {Player: class {
        constructor(frame, {events}) {
          this.frame = frame;
          this.events = events;
          setTimeout(() => events.onReady({target:this}), 0);
        }
        mute() { this.frame.dataset.muted = 'true'; }
        getDuration() { return 150; }
        getCurrentTime() { return Number(this.frame.dataset.time || 0); }
        seekTo(time, allowSeekAhead) {
          if (!allowSeekAhead) throw new Error('Cannot seek beyond the buffer');
          this.frame.dataset.time = String(time);
        }
        playVideo() {
          if (!this.frame.dataset.muted) throw new Error('unmuted playback in a call');
          this.events.onStateChange({data:1});
        }
        pauseVideo() { this.events.onStateChange({data:2}); }
        destroy() { this.frame.remove(); }
      }}; window.onYouTubeIframeAPIReady();`,
    });
    if (url.origin === 'https://www.youtube.com' && url.pathname.startsWith('/embed/')) {
      return route.fulfill({ contentType:'text/html', body:'<!doctype html><html lang="vi"><title>Trailer</title></html>' });
    }
    if (url.origin !== host.origin && url.protocol.startsWith('http')) return route.abort();
    const path = url.pathname.replace(/^\/api\/v1/, '');
    const ok = data => route.fulfill({ json: { success: true, data } });
    if (path === '/assistant/capabilities') return ok({ local: true, realtime: true, privateVoice: true });
    if (path === '/assistant/preview-call') { connects++; return ok({ sdp: 'v=0 local' }); }
    if (path === '/assistant/plan') return route.continue();
    if (path.match(/^\/suat-chieu\/[^/]+\/ghe$/)) {
      const reply = await route.fetch({ url: url.origin + url.pathname });
      const map = (await reply.json()).data;
      // Keep this YouTube fallback fixture independent of local MP4 imports.
      if (process.env.TEST_3D === '1') map.Phim.Trailer3D = null;
      if (active?.MaSuatChieu === map.SuatChieu.MaSuatChieu) {
        for (const s of map.Ghe) if (active.ids.includes(s.MaGheSuatChieu)) {
          s.TrangThai = 'DANG_GIU';
          s.ThoiGianGiuGhe = active.until;
        }
      }
      currentMap = map;
      return ok(map);
    }
    if (path === '/dat-ve/giu-ghe' || path === '/dat-ve/huy-giu-ghe') {
      const body = req.postDataJSON();
      const ids = body.DanhSachMaGheSuatChieu;
      const until = new Date(Date.now() + 600000).toISOString();
      writes.push(body);
      active = path.endsWith('/giu-ghe') ? { ids, until, ...body } : null;
      return ok({ MaSuatChieu: body.MaSuatChieu, ThoiGianHetHan: until,
        DanhSachGhe: ids.map(MaGheSuatChieu => ({ MaGheSuatChieu, TrangThai: active ? 'DANG_GIU' : 'TRONG' })) });
    }
    if (path === '/payment/gateways') return ok([{ provider: 'PAYOS', available: true }, { provider: 'VNPAY', available: false }]);
    if (path === '/dat-ve/thanh-toan') {
      orders.push(req.postDataJSON());
      return ok({ MaPhieuDat: id, TongTien: active.TongTienDuKien, HetHanLuc: active.until });
    }
    if (path === '/payment/payos/create') return ok({ maPhieuDat: id, maGiaoDich: tx,
      amount: active.TongTienDuKien, orderCode: 4545, qrCode: 'fixture-only-qr', expiresAt: active.until });
    if (path === '/payment/payos/' + tx + '/status') return ok({ maPhieuDat: id, maGiaoDich: tx,
      soTien: active.TongTienDuKien, phuongThuc: 'PAYOS', trangThaiGiaoDich: check ? 'THANH_CONG' : 'CHO_XU_LY',
      trangThaiPhieuDatVe: check ? 'DA_THANH_TOAN' : 'CHO_THANH_TOAN' });
    if (path === '/lich-su-giao-dich/' + id) return ok({
      MaPhieuDat: id, TrangThai: 'DA_THANH_TOAN', TongTien: active.TongTienDuKien, QRPayload: 'QR_' + id, GiaLap: true,
      ChiTietDatVes: currentMap.Ghe.filter(s => active.ids.includes(s.MaGheSuatChieu)).map(s => ({
        MaChiTietDat: s.MaGheSuatChieu, Ghe: s.TenGhe, SucChua: s.SucChua, GiaVe: s.GiaVeTinhToan,
        SuatChieu: { ...currentMap.SuatChieu, PhongChieu: currentMap.PhongChieu, Phim: currentMap.Phim },
      })),
    });
    if (['GET', 'HEAD'].includes(req.method())) return route.continue();
    errors.push(path);
    return route.abort();
  });
  let n = 0;
  const button = name => p.getByRole('button', { name, exact: true });
  const click = name => button(name).click();
  const labels = () => p.locator('.seat-grid [aria-pressed=true]').allTextContents();
  const event = data => p.evaluate(value => hardware.send(value), data);
  const talk = async words => {
    const item_id = 'input-' + ++n;
    await event({ type: 'input_audio_buffer.speech_started', item_id });
    await event({ type: 'input_audio_buffer.speech_stopped', item_id });
    await event({ type: 'conversation.item.input_audio_transcription.completed', item_id, transcript: words });
  };
  const tool = async (name, args, say = false) => {
    const id = 'tool-' + ++n;
    await event({ type: 'response.created', response: { id } });
    if (say) {
      await event({ type: 'output_audio_buffer.started', response_id: id });
      await event({ type: 'response.output_audio_transcript.done', response_id: id, transcript: 'Tạm biệt nhé!' });
    }
    await event({ type: 'response.done', response: { id, status: 'completed', output: [
      { type: 'function_call', call_id: id, name, arguments: JSON.stringify(args) },
    ] } });
    const output = await p.evaluate(id => hardware.sent.find(e => e.item?.call_id === id)?.item.output, id);
    if (name !== 'end_call') {
      await event({ type: 'response.created', response: { id: 'result-' + id } });
      await event({ type: 'response.done', response: { id: 'result-' + id, status: 'completed', output: [] } });
    }
    if (name === 'end_call' && !output) return { pending: true, id };
    return { ...JSON.parse(output), id };
  };
  const hold = () => tool('prepare_booking', { choice: 'selected', intent: 'hold' });
  const select = (action, labels = []) => tool('select_seats', { action, labels });
  const connected = async (count = 1) => {
    assert.equal(connects, count);
    assert(await p.evaluate(() => !hardware.closed && hardware.outgoing.readyState === 'live'));
  };
  const visual = async (name, target = p) => {
    await target.evaluate(() => document.fonts.ready);
    await target.waitForTimeout(330);
    const issues = await target.evaluate(() => [...document.querySelectorAll(
      '.call-seating,.room-scroll,.room-stub,.call-booking,.call-slip,.mini-call,.hold-code,.call-pay-qr,.call-checkout-page'
    )].flatMap(el => {
      const r = el.getBoundingClientRect();
      return r.left < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || el.scrollWidth > el.clientWidth + 1
        ? [[el.className, r.x, r.y, r.width, r.height, el.scrollWidth, el.clientWidth]] : [];
    }));
    if (shots) await target.screenshot({ path: join(shots, engine + '-' + name + '.png') });
    assert.deepEqual(issues, [], name);
  };
  try {
    await p.goto(host.origin + '/?nex=voice');
    await click('Gọi Nex AI');
    await p.getByText('Nex AI đang nghe', { exact: true }).waitFor();
    // Simulate a late final caption after an incorrect answer has begun.
    // The live planner and the visible screen must both retire the old film.
    await talk('Hai vé Endgame, ghế giữa');
    await tool('find_tickets', { message: 'Hai vé Endgame ghế giữa', period: 'unspecified' });
    await p.locator('.room-heading h2').filter({ hasText: 'Endgame' }).waitFor();
    await p.locator('.seat-grid').waitFor();
    await event({ type: 'input_audio_buffer.speech_started', item_id: 'switch' });
    await event({ type: 'input_audio_buffer.speech_stopped', item_id: 'switch' });
    await event({ type: 'response.created', response: { id: 'wrong' } });
    await event({ type: 'output_audio_buffer.started', response_id: 'wrong' });
    await event({ type: 'response.output_audio_transcript.delta', response_id: 'wrong', delta: 'Endgame' });
    const fresh = p.waitForRequest(r => new URL(r.url()).pathname.endsWith('/assistant/plan'));
    await event({ type: 'conversation.item.input_audio_transcription.completed', item_id: 'switch', transcript: 'PHIM HOẠT HÌNH' });
    const request = (await fresh).postDataJSON();
    assert.deepEqual(request.choices, []);
    assert(!request.focus && !request.preferences.movieId && !request.preferences.showtimeId);
    assert.equal(request.preferences.people, 2);
    assert.equal(request.preferences.position, 'center');
    await p.locator('.room-heading h2').filter({ hasText: /Spirited Away|Inside Out 2/ }).waitFor();
    await p.locator('.seat-grid').waitFor();
    const next = await p.evaluate(() => hardware.sent.findLast(e => e.response?.metadata?.nex_focus)?.response);
    assert.equal(next.tool_choice, 'none');
    assert.doesNotMatch(JSON.stringify(next.input), /Endgame|showtimeId/);
    const offered = JSON.parse(next.input[0].content[0].text).cinema.offers;
    assert(offered.every(offer => offer.genres.includes('Hoạt hình')));
    assert.deepEqual(await labels(), offered[0].seats);
    await event({ type: 'response.created', response: { id: 'right', metadata: next.metadata } });
    await event({ type: 'response.done', response: { id: 'right', status: 'completed', output: [] } });
    await event({ type: 'response.done', response: { id: 'wrong', status: 'completed', output: [
      { type: 'function_call', call_id: 'ignored', name: 'prepare_booking', arguments: '{"choice":"selected","intent":"hold"}' },
    ] } });
    assert.equal(writes.length, 0);
    await connected();
    await visual('genre-switch');
    await talk('Cho mình hai vé Inception');
    const facts = await tool('find_tickets', { message: 'Hai vé Inception', period: 'unspecified' });
    assert(facts.offers.length > 1);
    await p.locator('.seat-grid').waitFor();
    assert.deepEqual(await labels(), facts.offers[0].seats);
    await connected();
    await audit(p, 'companion-map');
    if (process.env.TEST_3D === '1') {
      const room = p.locator('.room-theatre .auditorium');
      const idle = () => p.locator('.room-theatre .auditorium[data-ready=true] .aud-stage:not([data-moving])').waitFor({ timeout:12000 });
      const draft = await labels();
      await p.evaluate(() => { hardware.originalTrack = hardware.outgoing; });
      await talk('So góc nhìn từ D3 và E4 cho mình.');
      const comparison = await select('preview', ['D3', 'E4']);
      assert.equal(comparison.preview.seat, 'D3');
      assert.equal(comparison.preview.comparison.length, 2);
      assert(comparison.preview.comparison[0].screenAngleDeg > comparison.preview.comparison[1].screenAngleDeg);
      assert.deepEqual(comparison.selected.map(s=>s.seat), draft);
      await idle();
      await room.locator('.aud-projection iframe[data-muted="true"]').waitFor({ timeout:12000 });
      await p.evaluate(() => {
        hardware.viewer = document.querySelector('.aud-stage canvas');
        hardware.screen = document.querySelector('.aud-projection iframe');
      });
      assert.equal(await p.evaluate(() => new URL(hardware.screen.src).pathname), '/embed/YoHD9XEInc0');
      assert.equal(await room.locator('video').count(), 0);
      const film = room.locator('.aud-film-youtube');
      await film.getByRole('button', { name: 'Tạm dừng trailer' }).click();
      const scrubber = room.getByRole('slider', { name: 'Tua video' });
      assert.equal(await scrubber.count(), 0);
      await film.getByRole('button', { name: 'Tua video' }).click();
      await scrubber.click();
      assert(Math.abs(await p.evaluate(() => Number(hardware.screen.dataset.time)) - 75) < 1);
      await scrubber.press('Escape');
      assert.equal(await scrubber.count(), 0);
      assert.equal(await room.getAttribute('data-view'), 'seat');
      await film.getByRole('button', { name: 'Phát trailer' }).click();
      await film.getByRole('button', { name: 'Tạm dừng trailer' }).waitFor();
      assert.equal(await button('Bật tiếng trailer').count(), 0);
      assert.equal(await p.evaluate(() => new URL(hardware.screen.src).searchParams.get('autoplay')), '0');
      await visual('theatre-phone');
      await audit(p, 'theatre-phone');
      for (const [width,height] of [[320,568],[375,812],[430,932],[568,320],[844,390],[920,640],[390,844]]) {
        await p.setViewportSize({width,height});
        await visual('theatre-' + width);
        const reachable = await p.evaluate(() => ['.aud-action', '.mini-call .call-end', '.room-view-toggle'].every(selector => {
          const control = document.querySelector(selector);
          if (!control) return false;
          const r = control.getBoundingClientRect();
          return control.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        }));
        assert(reachable, 'Camera and call controls must remain reachable at ' + width);
      }
      await p.locator('.room-view-compare button').last().click();
      await idle();
      assert.match(await room.locator('.aud-seek strong').innerText(), /E4/);
      assert.equal((await select('inspect')).preview.seat, 'E4');
      assert(await button('Chốt suất này').isDisabled());
      await talk('Đặt đi');
      assert.equal((await hold()).status, 'preview_only');
      assert.equal(writes.length,0);
      await talk('Thử sang trái một ghế');
      assert.equal((await select('view_left')).preview.seat, 'E3');
      await idle();
      assert(await p.evaluate(() => hardware.screen === document.querySelector('.aud-projection iframe')
        && hardware.screen.dataset.muted === 'true'));
      assert.match(await room.locator('.aud-seek strong').innerText(), /E3/);
      assert.equal((await select('lights_off')).preview.lights, 'dim');
      await idle();
      assert.equal(await room.getAttribute('data-dim'), 'true');
      assert.equal((await select('audience_off')).preview.simulatedAudience, false);
      await click('Bật đèn rạp');
      assert.equal((await select('inspect')).preview.lights, 'on');
      await click('Mô phỏng khán giả');
      await p.setViewportSize({ width: 1360, height: 900 });
      await visual('theatre-wide');
      await audit(p, 'theatre-wide');
      await select('overview');
      await idle();
      assert.equal(await room.getAttribute('data-view'), 'center');
      await visual('theatre-overview');
      await select('preview', ['C3']);
      await idle();
      assert(await button('Chốt suất này').isEnabled());
      assert.equal(writes.length,0);
      assert(await p.evaluate(() => hardware.outgoing === hardware.originalTrack &&
        hardware.viewer === document.querySelector('.aud-stage canvas')));
      await connected();
      await select('show');
      await p.locator('.seat-grid').waitFor();
      assert(await p.evaluate(() => !hardware.screen.isConnected));
      assert.deepEqual(await labels(),draft);
      await click('Xem góc nhìn 3D');
      await idle();
      await click('Về sơ đồ 2D');
      await click('Xem góc nhìn 3D');
      await idle();
      await p.locator('.aud-stage canvas').evaluate(canvas =>
        canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true })));
      await p.locator('.seat-grid').waitFor();
      assert.deepEqual(await labels(), draft);
      assert.equal(await button('Xem góc nhìn 3D').count(), 0);
      await p.setViewportSize({ width:390, height:844 });
      await connected();
      console.log('PASS independent 3D view, comparison, hold guard, 2D return, persistent microphone and peer');
    }
    const sizes = [[390, 844], [320, 568], [360, 740], [375, 667], [430, 932], [568, 320], [844, 390], [768, 1024], [920, 600], [1280, 820]];
    for (const [width, height] of sizes) {
      await p.setViewportSize({ width, height });
      await visual('seats-' + width);
    }
    await audit(p, 'companion-wide');
    await click('Nhắn với Nex AI');
    await p.getByLabel('Nhắn cho Nex').fill('Đổi sang ghế D3, D4');
    await visual('chat-wide');
    await audit(p, 'companion-chat');
    await p.setViewportSize({ width: 390, height: 844 });
    await visual('chat-small');
    await click('Gửi tin nhắn');
    assert(await p.evaluate(() => hardware.sent.some(e => e.item?.content?.[0]?.text === 'Đổi sang ghế D3, D4')));
    await select('replace', ['D3', 'D4']);
    assert.deepEqual(await labels(), ['D3', 'D4']);
    await p.getByLabel('Nhắn cho Nex').focus();
    await p.keyboard.press('Escape');
    await button('Nhắn với Nex AI').waitFor();
    await connected();
    await p.locator('.room-times button').nth(1).click();
    await p.locator('.seat-grid').waitFor();
    if (process.env.TEST_3D === '1') assert.equal(await button('Xem góc nhìn 3D').count(), 0);
    assert.equal(await p.locator('.room-heading h2').innerText(), facts.offers[1].title);
    await p.locator('.room-times button').nth(0).click();
    await p.locator('.seat-grid').waitFor();
    const price = (await select('inspect', ['B3'])).inspected[0].priceVND;
    assert(price > 0);
    assert.deepEqual(await labels(), facts.offers[0].seats);
    const pair = await select('replace', ['E3', 'E4']);
    assert.equal(pair.partySize, 2);
    assert.equal(pair.selected.length, 1);
    await visual('double');
    await select('clear');
    assert.deepEqual(await labels(), []);
    assert.equal((await hold()).status, 'selection_changed');
    await p.getByRole('button', { name: /^Ghế B3 / }).click();
    await p.getByRole('button', { name: /^Ghế B4 / }).click();
    await p.waitForFunction(() => hardware.sent.some(e => e.item?.content?.[0]?.text.includes('"seat":"B4"')));
    assert.deepEqual(await labels(), ['B3', 'B4']);
    await talk('Okay cái ghế giữa này ổn đó, đặt đi');
    await select('forward');
    const before = await labels();
    await talk('Giữ ghế này cho mình nhé');
    await p.locator('.seat-grid [aria-pressed=true]').first().click();
    assert.equal((await hold()).status, 'selection_changed');
    assert.equal(writes.length, 0);
    assert.deepEqual(before, ['A3', 'A4']);
    await select('replace', ['D3', 'D4']);
    await talk('Khoan, đừng đặt đi');
    assert.equal((await hold()).status, 'review');
    assert.equal(writes.length, 0);
    await click('Đổi ghế');
    await talk('Okay cái ghế giữa này ổn đó, đặt đi');
    const result = await hold();
    assert.equal(result.status, 'held', JSON.stringify(result));
    assert.deepEqual(result.offer.seats, ['D3', 'D4']);
    assert.equal(result.offer.totalVND, active.TongTienDuKien);
    assert.deepEqual(active.ids, currentMap.Ghe.filter(s => ['D3', 'D4'].includes(s.TenGhe)).map(s => s.MaGheSuatChieu));
    await connected();
    const qr = p.locator('.hold-scan svg[role=img]');
    await qr.waitFor();
    await visual('hold-qr');
    await audit(p, 'hold-qr');
    await click('Nhắn với Nex AI');
    await p.getByLabel('Nhắn cho Nex').fill('Còn bao lâu vậy?');
    await click('Gửi tin nhắn');
    assert(await p.evaluate(() => hardware.sent.some(e => /Giữ chỗ còn \d+ giây/.test(e.item?.content?.[0]?.text))));
    await event({ type: 'response.created', response: { id: 'clock' } });
    await event({ type: 'response.done', response: { id: 'clock', status: 'completed', output: [] } });
    await click('Ẩn ô nhắn tin');
    await connected();
    const link = await p.locator('.hold-scan a').getAttribute('href');
    assert.equal(new URL(link).origin, host.origin);
    if (process.env.QR_SCAN === '1') {
      const image = require('pngjs').PNG.sync.read(await qr.screenshot());
      const scanned = require('jsqr')(new Uint8ClampedArray(image.data), image.width, image.height);
      assert.equal(scanned?.data, link);
    }
    const other = await ctx.newPage();
    await other.goto(link);
    await other.getByText('D3, D4').waitFor();
    await visual('scan', other);
    await audit(other, 'hold-scan');
    assert.equal((await hold()).status, 'held');
    assert.equal(writes.length, 1);
    assert.equal(orders.length, 0);
    await talk('Đợi mình chút nha.');
    assert.equal((await tool('end_call', {})).ending, false);
    await talk('Tạm biệt bạn.');
    const pending = await tool('end_call', {}, true);
    assert(pending.pending, 'the model cannot be told the call ended before the caller hears the farewell');
    await p.waitForTimeout(600);
    await connected();
    await event({ type: 'output_audio_buffer.stopped', response_id: pending.id });
    await talk('Khoan, mình hỏi thêm một chuyện');
    assert(await p.evaluate(id => hardware.sent.some(e => e.item?.call_id === id &&
      JSON.parse(e.item.output).status === 'connected'), pending.id));
    await p.waitForTimeout(620);
    await connected();
    await click('Trả ghế');
    await click('Xác nhận trả ghế');
    await other.getByText('Đã hết giữ chỗ').waitFor();
    await other.close();
    await click('Chọn lại ghế');
    await p.locator('.seat-grid').waitFor();
    await talk('Đặt đi');
    assert.equal((await hold()).status, 'held');
    await click('Tiếp tục thanh toán');
    await p.getByRole('button', { name: /^Thanh toán [0-9]/ }).click();
    await p.locator('.call-pay-qr').waitFor();
    await connected();
    await visual('payos');
    await audit(p, 'payos-while-speaking');
    await click('Tắt mic');
    assert(!await p.evaluate(() => hardware.outgoing.enabled));
    await click('Bật mic');
    await click('Đóng thanh toán');
    await click('Mở lại mã QR');
    assert.equal(orders.length, 1);
    check = true;
    await p.getByRole('button', { name: 'Sao chép mã QR đặt vé' }).waitFor();
    await connected();
    await visual('issued');
    assert(!await p.evaluate(() => /fixture-private|in-call-fixture|fixture-only-qr|QR_123e|MaGheSuatChieu|accessToken|showtimeId/.test(JSON.stringify(hardware.sent))));
    await talk('Vậy là xong. Cảm ơn và hẹn gặp lại nhé.');
    const end = await tool('end_call', {}, true);
    await connected();
    await event({ type: 'output_audio_buffer.stopped', response_id: end.id });
    await p.getByText('Nex AI đã gác máy').waitFor();
    assert(await p.evaluate(id => hardware.sent.some(e => e.item?.call_id === id && JSON.parse(e.item.output).ending), end.id));
    assert(await p.evaluate(() => hardware.closed && hardware.outgoing.readyState === 'ended'));
    assert.equal(writes.length, 3);
    await p.getByRole('button', { name: 'Sao chép mã QR đặt vé' }).waitFor();
    assert.deepEqual(errors, []);
    console.log('PASS', engine, 'one peer, live map, labels, direct hold, expiry, scanned QR, PayOS, ticket, interrupted and completed hangup');
  } finally {
    if (errors.length) console.log('Page errors', errors);
    await ctx.unrouteAll({ behavior: 'wait' });
    await ctx.close();
  }
}

(async () => {
  const browser = await playwright[engine].launch({
    executablePath: process.env.TEST_BROWSER_PATH || undefined,
    ...(process.env.TEST_3D === '1' && engine === 'chromium' && { args: ['--enable-unsafe-swiftshader'] }),
  });
  try { await test(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error.stack); process.exitCode = 1; });
