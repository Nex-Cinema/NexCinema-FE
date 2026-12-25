/* Local discovery journey. No credentials or holds. With the speech worker
 * running this also exercises multilingual semantic search against live text. */
const { chromium } = require('playwright');
const { strict: assert } = require('node:assert');
const origin = new URL(process.env.NEX_TEST_URL || 'http://localhost:5188');
assert(['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname));

async function run(browser, width) {
  const ctx = await browser.newContext({ viewport: { width, height: 830 }, reducedMotion: 'reduce' });
  const p = await ctx.newPage();
  p.setDefaultTimeout(9000);
  const requests = [];
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('request', req => {
    if (req.url().includes('assistant/plan')) requests.push(req.postDataJSON());
    if (req.url().includes('/dat-ve/')) errors.push(req.url());
  });
  const shot = async name => {
    await p.waitForTimeout(200);
    if (process.env.CAPTURES) await p.screenshot({ path: process.env.CAPTURES + '/' + name + width + '.png' });
    assert(await p.locator('dialog').evaluate(e => e.scrollWidth <= e.clientWidth));
  };
  const click = name => p.getByRole('button', { name, exact: true }).click();
  const plan = async action => {
    const result = p.waitForResponse(r => r.url().endsWith('/assistant/plan'));
    await action();
    const body = await (await result).json();
    assert(body.success);
    await p.locator('.ticket-paper').waitFor();
    return body.data;
  };
  await require('./localAssistant.cjs')(p);
  await p.goto(origin.origin);
  await click('Lưu phim Spirited Away');
  await click('Lưu phim Inside Out 2');
  await p.reload();
  if (width < 920) {
    await click('Mở menu');
    await click('Phim đã lưu (2)');
  } else await click('Phim đã lưu');
  await p.getByRole('dialog').waitFor();
  assert.equal(requests.length, 0);
  await shot('favorites');
  const saved = await plan(() => click('Tìm suất cho phim đã lưu'));
  assert.equal(saved.preferences.shortlist.length, 2);
  assert.equal(new Set(saved.offers.map(o => o.movie.id)).size, 2);
  const cheap = await plan(() => click('Rẻ nhất'));
  assert(cheap.offers.every(o => saved.preferences.shortlist.includes(o.movie.id)));
  assert.deepEqual(cheap.preferences.shortlist, saved.preferences.shortlist);
  await shot('saved-shows');
  await p.keyboard.press('Escape');
  await p.getByLabel('Nhập yêu cầu cho Nex AI').fill('Phim giống Vùng đất linh hồn');
  const similar = await plan(() => click('Gửi yêu cầu cho Nex AI'));
  assert.equal(similar.similarTitle, 'Spirited Away');
  assert(similar.offers.every(o => o.movie.title === 'Inside Out 2' && o.reason.includes('Hoạt hình')));
  await shot('similar');
  await p.keyboard.press('Escape');
  await p.keyboard.press('Control+k');
  await p.getByRole('searchbox').fill('phim về giấc mơ');
  const dream = await plan(() => click('Tìm theo nội dung với Nex'));
  assert.equal(dream.offers[0].movie.title, 'Inception');
  if (process.env.EXPECT_NEX_AI) assert.equal(dream.semantic, true);
  await shot('dream');
  assert.deepEqual(errors, []);
  console.log('PASS', width, 'saved list opt-in, follow-up filters, genre links, natural-language search. ML:', dream.semantic);
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  try { for (const width of [375, 1280]) await run(browser, width); }
  finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
