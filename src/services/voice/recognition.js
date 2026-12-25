// ASR runs separately from speech-to-speech inference. Only use the final
// transcript for this exact turn. Never guess missing words or "fix" a name.
export const recognize = (event, durationMs) => {
  const text = typeof event.transcript === 'string' ? event.transcript.trim() : '';
  if (!text || !/[\p{L}\d]/u.test(text)) return;
  const words = text.split(/\s+/);
  // Reject obvious hallucinations on short or empty microphone turns. Leave
  // ample margin for fast Vietnamese, punctuation and VAD timing differences.
  if (words.length > 12 + Math.max(0, durationMs || 0) * 0.011 || text.length > 1800) return;
  const scores = event.logprobs?.map(part => part.logprob).filter(Number.isFinite);
  const uncertain = Boolean(scores?.length &&
    (scores.reduce((sum, value) => sum + value, 0) / scores.length < -0.55 ||
      scores.some(value => value < -3)));
  return { text, uncertain };
};

// A matching transcription can arrive after the entire reply has played.
// Keep the chat in conversational order without retaining provider IDs.
export const insertMessage = (history, message) => {
  const { turn, role } = message;
  const index = turn && role === 'user'
    ? history.findIndex(item => item.turn === turn && item.role === 'assistant') : -1;
  const result = history.slice();
  result.splice(index < 0 ? result.length : index, 0, message);
  return result.slice(-20);
};
// Only consider a long, contiguous copy during actual speaker playback.
// "Không, phim hoạt hình" and other corrections must keep working while
// Nex is speaking. This is a safety veto, never a reason to mute the caller.
export const possibleEcho = (text, playback) => {
  if (!text || !playback) return false;
  const words = value => value.normalize('NFC').toLocaleLowerCase('vi')
    .match(/[\p{L}\p{N}]+/gu) || [];
  const heard = words(text);
  if (heard.length < 5) return false;
  return (' ' + words(playback).join(' ') + ' ').includes(' ' + heard.join(' ') + ' ');
};
