import { flushSync } from 'react-dom';

let current;

// Only snapshot a user-initiated switch of surface. An interrupted transition
// may still receive a late update callback, even after skipTransition().
export function changeSurface(name, change) {
  if (current) {
    // Don't let a second tap reopen a call while hangup is being committed.
    if (!current.committed && (current.name === 'dismiss' ||
      (current.name === 'hangup' && name !== 'dismiss'))) return;
    current.transition?.skipTransition();
    current = null;
  }
  const root = document.documentElement;
  if (!document.startViewTransition || document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    delete root.dataset.nexMotion;
    change();
    return;
  }

  const motion = { name, committed: false };
  current = motion;
  root.dataset.nexMotion = name;
  const done = () => {
    if (current !== motion) return;
    current = null;
    delete root.dataset.nexMotion;
  };
  try {
    motion.transition = document.startViewTransition(() => {
      if (current !== motion) return;
      motion.committed = true;
      flushSync(change);
    });
  } catch {
    done();
    if (!motion.committed) change();
    return;
  }
  // A browser can skip just the animation, for instance on orientation change.
  motion.transition.ready.catch(() => {});
  motion.transition.finished.then(done, done);
}
