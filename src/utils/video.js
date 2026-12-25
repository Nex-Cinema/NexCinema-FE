/** Only turn a valid YouTube video ID into a playable URL, never embed catalog input directly. */
export function youtubeId(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  try {
    const url = new URL(raw.trim());
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port) return '';
    const host = url.hostname.replace(/^(?:www|m)\./, '');
    const [, mode, item] = url.pathname.split('/');
    let id;
    if (host === 'youtu.be') id = mode;
    else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      if (mode === 'watch') id = url.searchParams.get('v');
      if (['embed', 'shorts', 'v', 'live'].includes(mode)) id = item;
    }
    return /^[A-Za-z0-9_-]{11}$/.test(id || '') ? id : '';
  } catch {
    return '';
  }
}

export const getYoutubeEmbedUrl = raw => {
  const id = youtubeId(raw);
  return id ? `https://www.youtube-nocookie.com/embed/${id}?autoplay=1` : '';
};
