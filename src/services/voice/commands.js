const ordinal = { '1': 0, mot: 0, nhat: 0, dau: 0, 'dau tien': 0, '2': 1, hai: 1, '3': 2, ba: 2 };

/** Deliberately narrow local controls. No tool output, guesses or fragments may
 * navigate. A review only opens an existing offer for the normal seat checks. */
export const voiceControl = (utterance, offers, focusedId) => {
  const text = utterance.normalize('NFD').toLowerCase().replace(/\p{M}/gu, '').replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, ' ').trim().replace(/^(?:nex oi |nex |vui long |hay |lam on )/, '')
    .replace(/^([a-z]) (?=\1[a-z])/, '')
    .replace(/ (?:giup (?:toi|minh)|nhe|nha|di|please)$/, '');
  // Allow more variation for releasing the microphone than for navigation.
  // Vietnamese ASR can substitute a syllable in "kết thúc cuộc gọi".
  const request = text.replace(/^(?:(?:toi|minh) muon |cho (?:toi|minh) )/, '');
  const mute = /^tat (?:mic|mic ro|micro|mi cro|mi ro|mi cro pho|microphone)$/.test(request);
  const finish = /^(?:dung|ngung|ngat|(?:ket|thiet) thuc) (?:lai|nghe|ket noi|cuoc goi|cuoc hoi|(?:cuoc )?tro chuyen|hoi thoai)$/.test(request);
  if (mute || request === 'stop microphone') return { type: 'mute' };
  if (finish || /^(?:(?:gac|cup|ngat) may|stop listening|end call)$/.test(request)) return { type: 'stop' };
  // Local recognition has no model tools. A complete, affirmative request
  // may display a review, without selecting a price, seat ID or write action.
  // Short phrases can be heard as “chúc suất” and “cho mình” as “cho Bình”.
  // Keep the whole utterance anchored to a screening review.
  const close = request.match(/^(?:chot|chuc|chut|lay) (?:[sx]uat|phuong an)(?: thu| so)? (nay|1|2|3|mot|nhat|dau|dau tien|hai|ba)(?: cho (?:toi|minh|binh|em|anh|chi|to|bon minh|tui minh))?$/);
  if (close) return { type: 'prepare', choice: close[1] === 'nay' ? 'selected' : ['first', 'second', 'third'][ordinal[close[1]]] };
  const match = text.match(/^(?:(?:cho (?:toi|minh) |(?:toi|minh) muon )?(?:mo|xem|hien|hien thi) (?:so do (?:ghe|cho ngoi)|ban do ghe)|(?:show|open) (?:the )?seat map)(?: (?:cua )?(?:suat|phuong an|lua chon)(?: thu| so)? (1|2|3|mot|nhat|dau tien|dau|hai|ba))?$/);
  if (!match) return null;
  const selected = match[1] ? offers[ordinal[match[1]]] : focusedId ? offers.find(o => o.showtimeId === focusedId) : offers[0];
  return selected ? { type: 'review', offer: selected } : { type: 'missing' };
};
