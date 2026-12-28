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

export const getYoutubeEmbedUrl = (raw, privacyEnhanced = true) => {
  const id = youtubeId(raw);
  const host = privacyEnhanced ? 'www.youtube-nocookie.com' : 'www.youtube.com';
  return id ? `https://${host}/embed/${id}?autoplay=1` : '';
};

// Let the official player mute before asking for playback. Never navigate an
// iframe to an arbitrary catalogue value, including when switching films.
export function theatreEmbedUrl(raw, origin, privacy = false) {
  const id = youtubeId(raw);
  if (!id) return '';
  const url = new URL(getYoutubeEmbedUrl(raw, privacy));
  url.search = new URLSearchParams({ enablejsapi: '1', playsinline: '1', controls: '1', origin });
  return url.href;
}
