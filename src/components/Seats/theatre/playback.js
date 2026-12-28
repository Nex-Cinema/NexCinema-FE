// IntersectionObserver cannot see a dialog covering a still-visible movie.
// Pause the booking page before Nex opens the mic. The in-call player lives
// outside the main page and keeps its own camera and playback state.
export function observePlayback(element, onChange) {
  let inView = false;
  const page = element.closest('.cinema-main');
  const sync = () => onChange(inView && !document.hidden && !page?.hasAttribute('data-assistant-open'));
  const observer = new IntersectionObserver(
    ([entry]) => {
      inView = entry.isIntersecting && entry.intersectionRatio > 0.5;
      sync();
    },
    { threshold: [0, 0.5, 0.51, 1] },
  );
  const changes = new MutationObserver(sync);
  if (page) changes.observe(page, { attributes: true, attributeFilter: ['data-assistant-open'] });
  observer.observe(element);
  document.addEventListener('visibilitychange', sync);
  return () => {
    changes.disconnect();
    observer.disconnect();
    document.removeEventListener('visibilitychange', sync);
  };
}
