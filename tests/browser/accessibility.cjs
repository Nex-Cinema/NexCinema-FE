const assert = require('node:assert/strict');

// Optional so the basic Playwright checks work without installing axe-core.
module.exports = async function audit(page, name) {
  if (process.env.AXE !== '1') return;
  const { AxeBuilder } = require('@axe-core/playwright');
  await page.evaluate(() => document.fonts.ready);
  const report = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
  const violations = report.violations.map(v => [name, v.id, v.nodes[0].target, v.nodes[0].failureSummary]);
  assert.deepEqual(violations, []);
  console.log('AXE PASS', name, page.viewportSize().width);
};
