export const ASSISTANT_STORAGE_KEY = 'nex-assistant-session-v1';
export const MAX_SAVED_MESSAGES = 30;

const emptyPlan = { preferences: {}, offers: [] };

const getOwnerKey = (storage = globalThis.localStorage) => {
  try {
    const token = storage?.getItem?.('accessToken');
    const role = storage?.getItem?.('userRole');
    const code = storage?.getItem?.('userCode');
    if (token && role === 'CUSTOMER' && code) return `customer:${code}`;
  } catch {
    // Ignore storage access errors in restricted environments.
  }
  return 'guest';
};

const sanitizeMessage = (msg) => {
  if (!msg || typeof msg !== 'object') return null;
  if (msg.role !== 'user' && msg.role !== 'assistant') return null;
  const clean = {
    role: msg.role,
    text: typeof msg.text === 'string' ? msg.text : '',
  };
  if (msg.spoken) clean.spoken = true;
  if (msg.uncertain) clean.uncertain = true;
  if (msg.heading) clean.heading = msg.heading;
  if (msg.semantic) clean.semantic = true;
  if (msg.comparison) clean.comparison = true;
  if (Array.isArray(msg.offers) && msg.offers.length) clean.offers = msg.offers;
  if (Array.isArray(msg.alternatives) && msg.alternatives.length) clean.alternatives = msg.alternatives;
  if (Array.isArray(msg.cards) && msg.cards.length) clean.cards = msg.cards;
  if (msg.preferences && typeof msg.preferences === 'object') clean.preferences = msg.preferences;
  return clean;
};

export const clearAssistantSession = (session = globalThis.sessionStorage) => {
  try {
    session?.removeItem?.(ASSISTANT_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
};

/**
 * Load conversation history from sessionStorage.
 * - Preserves history when a guest logs in as a CUSTOMER (upgrades owner).
 * - Wipes history on logout or account switch so private booking cards never leak.
 */
export const loadAssistantSession = (
  session = globalThis.sessionStorage,
  local = globalThis.localStorage,
) => {
  const currentOwner = getOwnerKey(local);
  try {
    const raw = session?.getItem?.(ASSISTANT_STORAGE_KEY);
    if (!raw) return { messages: [], plan: emptyPlan };
    const parsed = JSON.parse(raw);
    const savedOwner = typeof parsed?.owner === 'string' ? parsed.owner : 'guest';

    const guestPromoted = savedOwner === 'guest' && currentOwner.startsWith('customer:');
    if (savedOwner !== currentOwner && !guestPromoted) {
      session.removeItem(ASSISTANT_STORAGE_KEY);
      return { messages: [], plan: emptyPlan };
    }

    const messages = Array.isArray(parsed?.messages)
      ? parsed.messages.map(sanitizeMessage).filter(Boolean).slice(-MAX_SAVED_MESSAGES)
      : [];
    const plan = parsed?.plan && typeof parsed.plan === 'object'
      ? {
          ...emptyPlan,
          ...parsed.plan,
          audio: undefined,
          preferences: parsed.plan.preferences && typeof parsed.plan.preferences === 'object'
            ? parsed.plan.preferences
            : {},
          offers: Array.isArray(parsed.plan.offers) ? parsed.plan.offers : [],
        }
      : emptyPlan;

    if (guestPromoted) {
      session.setItem(ASSISTANT_STORAGE_KEY, JSON.stringify({ owner: currentOwner, messages, plan }));
    }
    return { messages, plan };
  } catch {
    clearAssistantSession(session);
    return { messages: [], plan: emptyPlan };
  }
};

export const saveAssistantSession = (
  { messages = [], plan = emptyPlan } = {},
  session = globalThis.sessionStorage,
  local = globalThis.localStorage,
) => {
  const owner = getOwnerKey(local);
  try {
    const cleanMessages = messages.map(sanitizeMessage).filter(Boolean).slice(-MAX_SAVED_MESSAGES);
    const cleanPlan = {
      ...plan,
      audio: undefined,
      preferences: plan?.preferences && typeof plan.preferences === 'object' ? plan.preferences : {},
      offers: Array.isArray(plan?.offers) ? plan.offers : [],
    };
    session?.setItem?.(
      ASSISTANT_STORAGE_KEY,
      JSON.stringify({ owner, messages: cleanMessages, plan: cleanPlan }),
    );
  } catch {
    // Ignore quota errors gracefully.
  }
};
