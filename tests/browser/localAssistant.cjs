// Loopback integration tests use real local speech and inventory. Never spend
// the developer's cloud quota even if the installed preview has a key.
module.exports = async function localAssistant(page) {
  await page.route(/\/assistant\/(realtime|chat|preview-(?:call|chat))$/, route => route.abort('blockedbyclient'));
  await page.route('**/assistant/capabilities', async route => {
    const response = await route.fetch();
    const payload = await response.json();
    if (payload.data) {
      payload.data.realtime = false;
      delete payload.data.privateVoice;
    }
    await route.fulfill({ response, json: payload });
  });
};
