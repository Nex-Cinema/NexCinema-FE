// The service often emits 10 seconds of transcript in 2 seconds. Page it
// from the playback start (no word timestamps on the WebRTC data channel).
// The play/clear/stop events always win over this approximate reading pace.
export function captionPage(text, elapsed) {
  const words = text.trim().split(/\s+/);
  let index = 0;
  while (index < words.length) {
    let end = index;
    let width = 0;
    while (end < words.length && end - index < 12) {
      const next = words[end];
      if (end > index && width + next.length > 62) break;
      width += next.length + 1;
      end++;
      if (end - index >= 6 && /[.!?…,;]$/.test(next)) break;
    }
    // Avoid marooning a final word or splitting a short name onto a page
    // of its own, particularly when the final transcript arrives in a burst.
    const trailing = words.length - end;
    if (trailing > 0 && trailing < 4 && end - index > 6) end -= 4 - trailing;
    if (elapsed < end * 257 || end === words.length) {
      const ready = Math.min(end, Math.floor(elapsed / 257) + 4);
      return words.slice(index, ready).join(' ');
    }
    index = end;
  }
  return '';
}

// A lookup acknowledgement and the final answer may overlap in generation.
// Neither generated text nor the chat history is a source of audio captions.
export const callCaptions = (partial, transcript) => {
  const queue = new Map();
  const finished = new Set();
  let playing, timer, since, rendered;
  const retire = id => {
    queue.delete(id);
    finished.add(id);
    if (finished.size > 60) finished.delete(finished.values().next().value);
  };
  const reset = () => {
    clearTimeout(timer);
    timer = playing = rendered = undefined;
    partial('');
  };
  const render = id => {
    if (playing !== id || timer !== undefined) return;
    timer = setTimeout(() => {
      timer = undefined;
      if (playing !== id) return;
      const text = queue.get(id)?.text;
      if (!text) return;
      const elapsed = Date.now() - since;
      const page = captionPage(text, elapsed);
      if (page !== rendered) {
        partial(page);
        rendered = page;
      }
      if (elapsed < text.split(/\s+/).length * 257) render(id);
    }, rendered ? 120 : 50);
  };
  const entry = (id, itemId) => {
    let line = queue.get(id);
    if (!line) {
      line = { text: '' };
      queue.set(id, line);
    }
    if (line.itemId && itemId && line.itemId !== itemId) return;
    line.itemId ||= itemId;
    return line;
  };

  return {
    get playing() { return playing !== undefined; },
    get active() { return playing; },
    get audible() {
      if (playing === undefined) return '';
      const end = 4 + Math.floor((Date.now() - since) / 257);
      return queue.get(playing)?.text.trim().split(/\s+/).slice(Math.max(0, end - 22), end).join(' ');
    },
    has: id => queue.has(id),
    isUpdate: id => Boolean(queue.get(id)?.update),
    message(id, item) {
      if (item?.type !== 'message' || finished.has(id)) return;
      const line = entry(id, item.id);
      if (line) line.update = item.phase === 'commentary';
    },
    append(id, event) {
      if (finished.has(id)) return;
      const line = entry(id, event.item_id);
      if (!line || line.final) return;
      line.text = event.transcript ?? (line.text + (event.delta || ''));
      line.final = typeof event.transcript === 'string';
      render(id);
    },
    start(id) {
      if (finished.has(id) || playing === id) return false;
      if (playing !== undefined) {
        retire(playing);
        reset();
      }
      since = Date.now();
      playing = id;
      if (queue.get(id)?.text) render(id);
      return true;
    },
    stop(id, completed) {
      const line = queue.get(id);
      retire(id);
      if (playing !== id) return false;
      // A brief acknowledgement isn't a second answer in chat. Never save
      // the unheard tail of an interrupted or cancelled reply.
      if (completed && line?.text && !line.update) transcript('assistant', line.text);
      reset();
      return true;
    },
    clear() {
      for (const id of queue.keys()) retire(id);
      if (playing !== undefined) retire(playing);
      reset();
    },
  };
};
