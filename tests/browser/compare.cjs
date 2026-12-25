/* Read-only live prices on an isolated local cinema. */
const assert = require('node:assert/strict');
const accessibility = require('./accessibility.cjs');
const { chromium } = require('playwright');
const root = new URL(process.env.NEX_TEST_URL || 'http://localhost:5188');
assert(['localhost', '127.0.0.1', '[::1]'].includes(root.hostname));

async function test(browser, width) {
  const ctx = await browser.newContext({ viewport: { width, height: width <= 400 ? 812 : 888 }, reducedMotion: 'reduce' });
  const p = await ctx.newPage();
  p.setDefaultTimeout(9500);
  const errors = [];
  p.on('pageerror', error => errors.push(error.message));
  p.on('request', r => { if (r.url().includes('/dat-ve/')) errors.push(r.url()); });
  const btn = name => p.getByRole('button', { name, exact: true });
  const inspect = async name => {
    await p.evaluate(() => document.fonts.ready);
    const overflow = await p.locator('.proposals').evaluate(el => el.scrollWidth - el.clientWidth);
    assert(overflow <= 1, 'ticket comparison overflows');
    if (process.env.CAPTURES) await p.screenshot({ path: `${process.env.CAPTURES}/${name}-${width}.png` });
    await accessibility(p, name);
  };
  const ask = async action => {
    const response = p.waitForResponse(r => r.url().endsWith('/assistant/plan'));
    await action();
    const json = await (await response).json();
    assert(json.success, json.message);
    await p.locator('.plan-loading').waitFor({ state: 'hidden' });
    return json.data;
  };
  const type = async text => {
    await p.getByLabel('Nhắn cho Nex').fill(text);
    return ask(() => btn('Gửi tin nhắn').click());
  };
  await require('./localAssistant.cjs')(p);
  await p.goto(root.origin);
  await p.getByLabel('Nhập yêu cầu cho Nex AI').fill('Hai vé');
  const original = await ask(() => btn('Gửi yêu cầu cho Nex AI').click());
  await p.locator('.ticket-paper').waitFor();
  assert(original.offers.length > 1);
  await inspect('offer');
  const tabs = p.locator('.proposal-switch button');
  await tabs.nth(1).click();
  assert.equal(await tabs.nth(1).getAttribute('aria-pressed'), 'true');
  const refreshed = await type('Hai người');
  await p.locator('.ticket-paper').waitFor();
  assert.equal(await tabs.first().getAttribute('aria-pressed'), 'true');
  assert.equal(await p.locator('.ticket-movie h3').innerText(), refreshed.offers[0].movie.title);
  const compared = await ask(() => btn('So sánh').click());
  const options = p.locator('.comparison-list button');
  await options.first().waitFor();
  const ids = plan => plan.offers.map(show => show.showtimeId);
  assert.deepEqual(ids(original), ids(refreshed));
  assert.deepEqual(ids(compared), ids(refreshed));
  assert.equal(await options.count(), compared.offers.length);
  assert.equal(compared.comparison, true);
  await inspect('compare');
  const index = compared.offers.findLastIndex(show => show.lowestTotal < show.total);
  assert(index >= 0, 'A seed screening with another price tier is required');
  const item = compared.offers[index];
  await options.nth(index).click();
  await p.locator('.ticket-paper').waitFor();
  assert.equal(await p.locator('.ticket-movie h3').innerText(), item.movie.title);
  const saving = p.locator('.save-on-seat');
  assert.equal(Number((await saving.innerText()).replace(/\D/g,'')), item.total - item.lowestTotal);
  const discounted = await ask(() => saving.click());
  assert.equal(discounted.offers[0].showtimeId, item.showtimeId);
  assert.equal(discounted.offers[0].total, item.lowestTotal);
  const inventory = await type('Còn bao nhiêu chỗ trống?');
  assert(inventory.message.includes(`${item.remaining} chỗ trống`));
  assert.equal(inventory.offers[0].showtimeId, item.showtimeId);
  await inspect('discount');
  const wrong = await type('Phim Inside Out 3');
  assert.deepEqual(wrong.offers, []);
  await p.getByRole('button', { name:'Inside Out 2', exact:true }).waitFor();
  assert.deepEqual(errors, []);
  await ctx.close();
  console.log('PASS comparison, same screening discount, capacity, sequel confirmation, no holds', width);
}

(async () => {
  const b = await chromium.launch();
  try { for (const width of [375, 1320, 320]) await test(b, width); } finally { await b.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
