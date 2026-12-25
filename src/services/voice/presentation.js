import { captionPage } from './captions.js';

const labels = {
  starting: 'Đang kết nối…', listening: 'Nex AI đang nghe', transcribing: 'Đang nhận dạng…',
  thinking: 'Nex AI đang nghĩ…', speaking: 'Nex AI đang nói',
  searching: 'Đang xem lịch rạp…', reconnecting: 'Đang kết nối lại…',
};

export const micWarnings = {
  blocked: 'Mic bị gián đoạn',
  stalled: 'Mic chưa gửi được tiếng',
  unheard: 'Nex chưa nhận rõ lời',
};

export const stateLabel = voice => {
  if (voice.status === 'reconnecting' || voice.status === 'starting') return labels[voice.status];
  if (voice.soundBlocked) return 'Chạm loa để bật tiếng';
  if (voice.status === 'listening') {
    if (voice.muted) return 'Đã tắt mic';
    if (voice.micIssue) return micWarnings[voice.micIssue];
    if (voice.line?.state === 'hearing') return 'Đang nghe bạn nói';
  }
  return labels[voice.status];
};

export const activeCaption = (voice, fallback) => {
  if (!voice.cloudCall) return voice.partial || fallback;
  if (voice.status === 'starting' || voice.status === 'reconnecting') return '';
  if (voice.status === 'speaking') return voice.partial || '…';
  if (voice.micIssue && !voice.muted) return 'Kiểm tra hoặc mở lại mic để nói tiếp.';
  if (voice.status === 'searching') return 'Đang kiểm tra thông tin tại rạp…';
  const line = voice.line;
  if (line?.state === 'said') return captionPage(line.text, Infinity);
  if (line?.text) return line.text;
  return {
    hearing: '…',
    received: 'Đã nhận giọng của bạn.',
    unclear: 'Chưa chép rõ lời bạn nói.',
    echo: 'Có thể bị vọng tiếng. Thử giảm âm lượng loa nhé.',
    waiting: 'Bạn cứ nói tiếp khi sẵn sàng.',
    failed: 'Lượt này bị gián đoạn. Bạn nói lại hoặc nhắn cho Nex nhé.',
  }[line?.state] || '';
};
