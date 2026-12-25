import { ticketFacts } from './dialogue.js';

const fold = value => (value || '').toLowerCase().normalize('NFD')
  .replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, ' ').trim();

const labels = {
  'hoat hinh': 'Hoạt hình', anime: 'Hoạt hình', 'hanh dong': 'Hành động',
  'kinh di': 'Kinh dị', 'tam ly': 'Tâm lý', 'giat gan': 'Giật gân', 'phieu luu': 'Phiêu lưu',
  'tinh cam': 'Tình cảm', 'khoa hoc vien tuong': 'Viễn tưởng', 'hai huoc': 'Hài',
};
const genrePattern = new RegExp('\\b(' + Object.keys(labels).join('|') + ')\\b', 'g');

// A deliberately narrow safety net for a *complete* change of topic. A
// title, comparison, question about a movie, mixed intent or uncertain ASR
// stays in the native speech conversation. No list of movie names here.
export const genreFocus = (text, context) => {
  if (!context || context.locked || !context.engaged || !text || text.length > 180) return;
  const words = fold(text.replace(/(?:^|\s)kh[oô]ng\s*[,;.!?]+/giu, ' '));
  if (/\b(co phai|nhu|giong|hay la|hoac|so sanh|tai sao|vi sao|dat ve|giu ghe|thanh toan|chot|tam biet|cup may)\b/.test(words)) return;
  const hits = [...words.matchAll(genrePattern)].filter(hit =>
    !/\b(khong|khong phai|khong muon|khong thich|thay vi|tru|bo qua|dung xem|dung chon)(?: la| xem)?(?: the loai)?(?: phim)?$/.test(words.slice(0, hit.index).trim()));
  if (hits.length !== 1) return;
  const [{ 0: name, index }] = hits;
  const before = words.slice(0, index).trim();
  const after = words.slice(index + name.length).trim();
  const correction = /\b(khong phai|khong muon|khong thich|dung chon|y (minh|toi|tao|em|anh) la|doi sang|chuyen sang|da bao|da noi|minh bao|tao bao|toi bao|dung nhac)\b/.test(before)
    || /\b(co ma|chu khong phai|thay vi)\b/.test(after);
  if (before && !correction && !before.split(' ').every(word =>
    /^(a|o|u|uh|oi|roi|nex|minh|toi|tao|em|anh|chi|tim|xem|muon|noi|bao|goi|y|cho|cai|bo|the|loai|phim)$/.test(word))) return;
  const tail = after.replace(/^(?:chu )?(?:khong phai|thay vi) .+$/, '').trim();
  if (tail && !tail.split(' ').every(word =>
    /^(co|ma|chu|nhe|nha|nhi|di|a|day|do|ay|thoi|cho|ca|gia|dinh|tre|em|thieu|be|nho|vao|ngay|mai|hom|nay|sang|chieu|toi)$/.test(word))) return;
  const genre = labels[name];
  if (fold(context.genres).includes(fold(genre))) return;
  const family = /\b(gia dinh|thieu nhi|tre em|tre nho|cho be)\b/.test(tail);
  // Use only bounded constraints for the correction. In particular, never
  // turn a free-form ASR guess into a booking or an instruction to the model.
  const when = tail.match(/\b(?:(?:sang|chieu|toi) )?(?:ngay mai|mai|hom nay|nay)\b/)?.[0];
  const dateWords = { sang: 'sáng', chieu: 'chiều', toi: 'tối', ngay: 'ngày', mai: 'mai', hom: 'hôm', nay: 'nay' };
  const query = ['Phim ' + genre.toLowerCase(), family && 'cho gia đình',
    when && when.split(' ').map(word => dateWords[word]).join(' ')].filter(Boolean).join(' ');
  return { query, genre, tickets: Boolean(context.tickets) };
};

export const matchesGenre = (genres, genre) => Boolean(genres && fold(genres).includes(fold(genre)));

// In ordinary conversation the model often already understands. Let that
// response play unless it actually returns to a known, incompatible film.
// Use public titles from the current call, never guesses about a new title.
export const namesWrongFilm = (focus, text, movies) => {
  if (!focus || !text || !movies?.length) return false;
  const line = ' ' + fold(text) + ' ';
  return movies.some(({ title, genres }) =>
    genres && !matchesGenre(genres, focus.genre) && title &&
    [title, ...title.split(':')].some(part => {
      const name = fold(part);
      return name.length >= 5 && line.includes(' ' + name + ' ');
    }));
};

export const mismatchedUpdate = (focus, text, screen) => Boolean(text && (
  (screen && namesWrongFilm(focus, text, [screen])) ||
  [...fold(text).matchAll(genrePattern)].some(match => labels[match[0]] !== focus.genre)
));

// Only the user’s new category and newly verified public facts are sent to
// this one response. It still belongs to the same duplex conversation.
export const focusedReply = (focus, result, key) => {
  const facts = result && ticketFacts(result);
  const verified = facts && facts.offers.every(offer => matchesGenre(offer.genres, focus.genre));
  const input = { topic: focus.query };
  if (focus.tickets) input.cinema = verified ? facts : { unavailable: true };
  return {
    metadata: { nex_focus: key }, tool_choice: 'none',
    input: [{ type: 'message', role: 'user', content: [{ type: 'input_text', text: JSON.stringify(input) }] }],
    instructions: 'Bạn là Nex AI. Người kia vừa đính chính thể loại phim. Nói tiếng Việt tự nhiên như một người bạn, xưng mình. Đi thẳng vào tên một phim đúng với topic và một nét riêng của phim. Một câu tiếng Việt tối đa 16 từ, rồi dừng. Không mào đầu, không lặp tên thể loại, không nhắc lại chủ đề cũ. ' +
      (focus.tickets
        ? 'Chỉ được chọn phim đầu tiên trong offers. Nếu offers rỗng hoặc unavailable, chỉ nói chưa có suất phù hợp hoặc chưa kiểm tra được lịch, không nêu tên phim. Không đọc giá hay ghế, không nói đã đặt.'
        : 'Không tiết lộ kết phim. Đừng nói về lịch rạp, giá hay đặt vé.'),
  };
};
