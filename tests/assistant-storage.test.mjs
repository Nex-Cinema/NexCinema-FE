import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ASSISTANT_STORAGE_KEY,
  MAX_SAVED_MESSAGES,
  clearAssistantSession,
  loadAssistantSession,
  saveAssistantSession,
} from '../src/utils/assistantStorage.js';

const memStorage = (init = {}) => {
  const map = new Map(Object.entries(init));
  return {
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: k => map.delete(k),
  };
};

test('preserves history on guest -> customer login and promotes owner', () => {
  const session = memStorage();
  const local = memStorage();
  saveAssistantSession({
    messages: [{ role: 'user', text: 'Tìm 2 vé tối nay' }],
    plan: { preferences: { people: 2 }, offers: [] },
  }, session, local);

  // User logs in as customer A
  local.setItem('accessToken', 'tok-a');
  local.setItem('userRole', 'CUSTOMER');
  local.setItem('userCode', 'khachhang01');

  const loaded = loadAssistantSession(session, local);
  assert.equal(loaded.messages.length, 1);
  assert.equal(loaded.messages[0].text, 'Tìm 2 vé tối nay');
  assert.equal(JSON.parse(session.getItem(ASSISTANT_STORAGE_KEY)).owner, 'customer:khachhang01');
});

test('wipes history on logout or account switch to protect private booking cards', () => {
  const session = memStorage();
  const local = memStorage({ accessToken: 'tok-a', userRole: 'CUSTOMER', userCode: 'khachhang01' });
  saveAssistantSession({
    messages: [{ role: 'assistant', text: 'Vé của bạn', cards: [{ type: 'booking', bookingId: 'b1' }] }],
    plan: { preferences: {}, offers: [] },
  }, session, local);

  // Account switch -> customer B
  local.setItem('userCode', 'khachhang02');
  assert.deepEqual(loadAssistantSession(session, local).messages, []);
  assert.equal(session.getItem(ASSISTANT_STORAGE_KEY), null);

  // Save under customer B then log out
  saveAssistantSession({ messages: [{ role: 'user', text: 'B chat' }], plan: { preferences: {}, offers: [] } }, session, local);
  local.removeItem('accessToken');
  local.removeItem('userRole');
  local.removeItem('userCode');
  assert.deepEqual(loadAssistantSession(session, local).messages, []);
  assert.equal(session.getItem(ASSISTANT_STORAGE_KEY), null);
});

test('caps saved history to the latest 30 messages and strips audio buffers', () => {
  const session = memStorage();
  const local = memStorage();
  const messages = Array.from({ length: 45 }, (_, i) => ({ role: 'user', text: `Msg ${i}` }));
  saveAssistantSession({ messages, plan: { preferences: {}, offers: [], audio: 'huge-wav' } }, session, local);

  const loaded = loadAssistantSession(session, local);
  assert.equal(loaded.messages.length, MAX_SAVED_MESSAGES);
  assert.equal(loaded.messages[0].text, 'Msg 15');
  assert.equal(loaded.plan.audio, undefined);
  clearAssistantSession(session);
  assert.equal(session.getItem(ASSISTANT_STORAGE_KEY), null);
});
