/* Loopback only. Keep the real catalog and substitute three known local clock times.
   Exercise independent catalog failures, film links and an already-open schedule. */
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const root = new URL(process.env.NEX_TEST_URL || 'http://localhost:5188');
assert(['localhost', '127.0.0.1', '[::1]'].includes(root.hostname));

async function exercise(browser) {
  const page = await browser.newPage({
    viewport: { width: 360, height: 730 }, timezoneId: 'America/New_York', reducedMotion: 'reduce',
  });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const btn = name => page.getByRole('button', { name, exact: true });
  const day = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  const at = async (time) => {
    await page.clock.setFixedTime(new Date(`${day}T${time}:00+07:00`));
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  };
  const lineup = page.locator('.cinema-lineup');
  const slots = page.locator('.details-slots button');
  const quick = page.getByLabel('Chọn suất chiếu', { exact: true });
  let late = false;
  const tomorrow = new Date(Date.parse(day) + 86400000).toISOString().slice(0, 10);
  const shows = async route => {
    const response = await route.fetch();
    const body = await response.json();
    const original = body.data.find(show => show.Phim?.TenPhim === 'Inception') || body.data[0];
    body.data = ['14:01', '15:30', '17:40'].map((time, index) => ({
      ...original, MaSuatChieu: `preview-${index}`, NgayChieu: day, GioChieu: `1970-01-01T${time}:00.000Z`,
    }));
    if (late) body.data.unshift({ ...body.data[0], MaSuatChieu: 'next-day', NgayChieu: tomorrow });
    await route.fulfill({ json: body });
  };
  await page.route('**/api/v1/suat-chieu', shows);
  await page.route('**/phim/*/suat-chieu', shows);
  await page.route('**/phim?*conChieuTuNgay*', route => route.abort(), { times: 1 });
  await page.route('https://www.youtube-nocookie.com/**', route => route.fulfill({ body: 'Player', contentType: 'text/html' }));
  await at('14:00');
  await page.goto(root.origin);
  await lineup.getByText(/Chưa tải được danh sách phim đang chiếu/).waitFor();
  await lineup.getByText('Thử lại').click();
  await lineup.locator('.catalog-film').first().waitFor();
  await btn('Xem trailer').click();
  const iframe = page.locator('dialog iframe');
  const video = await iframe.getAttribute('src');
  assert.match(video, /^https:\/\/www\.youtube-nocookie\.com\/embed\//);
  const link = await page.getByRole('link', { name: 'Mở trên YouTube' }).getAttribute('href');
  assert.equal(new URL(link).searchParams.get('v'), new URL(video).pathname.split('/').pop());
  assert((await iframe.boundingBox()).width >= 300);
  await page.keyboard.press('Escape');
  assert.equal(await btn('Xem trailer').evaluate(el => el === document.activeElement), true);
  console.log('PASS independent lineup retry, trusted trailer iframe, fallback link, Escape and focus');
  await btn('Đặt vé nhanh').click();
  await page.getByLabel('Chọn phim', { exact: true }).selectOption({ label: 'Inception' });
  await quick.selectOption('preview-1');
  await at('14:01');
  await quick.locator('option[value=preview-0]').waitFor({ state: 'detached' });
  assert.equal(await quick.inputValue(), 'preview-1');
  await at('15:30');
  await quick.locator('option[value=preview-1]').waitFor({ state: 'detached' });
  assert.equal(await quick.inputValue(), '');
  await btn('Chi tiết phim').waitFor();
  await btn('Chi tiết phim').click();
  await slots.first().waitFor();
  await at('14:00');
  await slots.nth(2).waitFor();
  await slots.nth(1).click();
  await at('14:01');
  await page.locator('.details-slots').getByText('14:01').waitFor({ state: 'detached' });
  assert.match(await page.locator('.details-slots [aria-pressed=true]').innerText(), /15:30/);
  await at('15:30');
  await page.getByText(/Suất đã chọn vừa hết giờ bán/).waitFor();
  assert(await btn('Chọn ghế').isDisabled());
  await slots.first().click();
  assert(await btn('Chọn ghế').isEnabled());
  await at('17:40');
  await page.getByText(/Chưa có suất chiếu mở bán/).waitFor();
  late = true;
  await page.goto(root.origin + '/#lich-chieu-section');
  await page.locator('.next-day-note').waitFor();
  const schedule = page.locator('#lich-chieu-section');
  assert.match(await schedule.locator('[aria-pressed=true]').innerText(), /Ngày mai/);
  assert.equal(await schedule.locator('article div a').first().getAttribute('href'), '/booking/next-day');
  await schedule.getByRole('button', { name: /Hôm nay/ }).click();
  await schedule.getByText(/Không còn suất/).waitFor();
  await schedule.getByRole('button', { name: /Xem lịch/ }).click();
  await schedule.locator('article').first().waitFor();
  assert.deepEqual(errors, []);
  console.log('PASS cinema clock refresh across zones, keep the chosen slot by ID, require reselection after expiry');
}

(async () => {
  const browser = await chromium.launch();
  try { await exercise(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
