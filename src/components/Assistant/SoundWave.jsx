import { useLayoutEffect, useRef } from 'react';

// Each spoke samples its own slice of the current PCM window. Compress the
// dynamic range so a quiet phone mic and a loud reply both remain legible.
const volume = rms => Math.min(1, Math.log1p(Math.max(0, rms - 0.0018) * 85) / 3.05);
const circle = Math.PI * 2;

// Build a small colour ramp once. A speaker change should preserve the ring's
// previous heights rather than clear the canvas between two audio sources.
function makeInk(ctx, mix, accent) {
  const ink = ctx.createLinearGradient(-100, -112, 92, 106);
  const blend = (from, to) => 'rgb(' + from.map((c, i) => Math.round(c + (to[i] - c) * mix)).join(' ') + ')';
  ink.addColorStop(0, blend([255, 81, 125], [255, 173, 101]));
  ink.addColorStop(.32, blend([255, 195, 189], [255, 240, 190]));
  ink.addColorStop(.68, accent);
  ink.addColorStop(1, blend([255, 40, 100], [255, 66, 113]));
  return ink;
}

function drawWave(canvas, compact) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const count = compact ? 44 : 128;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const heights = new Float32Array(count);
  const energy = new Float32Array(count);
  const rays = Array.from({ length: count }, (_, i) => {
    const angle = (i / count - .25) * circle;
    return [Math.cos(angle), Math.sin(angle)];
  });
  const size = compact ? 160 : 800;
  canvas.width = canvas.height = size;
  ctx.setTransform(size / 320, 0, 0, size / 320, size / 2, size / 2);
  ctx.lineCap = 'round';
  const accent = getComputedStyle(canvas).getPropertyValue('--wave-accent').trim() || 'coral';
  const inks = Array.from({ length: 17 }, (_, i) => makeInk(ctx, i / 16, accent));
  ctx.lineWidth = compact ? 6 : 2.55;
  let input;
  let source;
  let warmth;
  let previous;
  let frame;
  let resting = false;

  function paint(time) {
    const dt = previous === undefined ? 16 : Math.min(100, Math.max(0, time - previous));
    const reduced = motion.matches;
    if (previous !== undefined && dt < (reduced ? 98 : 7)) {
      frame = requestAnimationFrame(paint);
      return;
    }
    previous = time;
    const speaking = source === 'speaker';
    const listen = source !== 'idle' && input;
    const pcm = listen ? input.read(source) : null;
    const n = pcm?.length || 0;
    let sum = 0;
    for (let i = 0, start = 0; i < count; i++) {
      const end = Math.floor(n * (i + 1) / count);
      let power = 0;
      for (let j = start; j < end; j++) power += pcm[j] * pcm[j];
      energy[i] = volume(Math.sqrt(power / Math.max(1, end - start)));
      sum += power;
      start = end;
    }
    const level = n ? volume(Math.sqrt(sum / n)) : 0;
    if (listen || !resting) frame = requestAnimationFrame(paint);
    if (!level && resting) return;
    // Dissolve the tint on a voice handoff and use frame time to keep the
    // attack and decay consistent on high-refresh and slower phone displays.
    const targetTone = Number(speaking);
    warmth = reduced || warmth === undefined ? targetTone : targetTone + (warmth - targetTone) * Math.exp(-dt / 55);
    ctx.strokeStyle = inks[Math.round(warmth * 16)];
    const attack = reduced ? 1 : 1 - Math.exp(-dt / 27);
    const release = reduced ? 1 : 1 - Math.exp(-dt / 79);
    resting = !level && Math.abs(warmth - targetTone) < .025;
    canvas.dataset.level = level.toFixed(3);
    canvas.parentElement.style.setProperty('--energy', reduced ? 0 : level.toFixed(2));
    ctx.clearRect(-160, -160, 320, 320);
    ctx.globalAlpha = source === 'idle' ? .36 : .73 + level * .27;
    const radius = compact ? 84 : 89;
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const [x, y] = rays[i];
      // A soft edge between adjacent slices preserves the peaks of syllables.
      const local = .64 * energy[i] + .18 * (energy[(i + 1) % count] + energy[(i + count - 1) % count]);
      const target = level ? (.86 * local ** 1.55 + .14 * level) * (reduced ? 27 : 60) : 0;
      heights[i] += (target - heights[i]) * (target > heights[i] ? attack : release);
      if (heights[i] > .2) resting = false;
      const outer = radius + (compact ? 10 : 4) + heights[i];
      ctx.moveTo(x * radius, y * radius);
      ctx.lineTo(x * outer, y * outer);
    }
    ctx.stroke();
  }
  return {
    follow(meter, next) {
      cancelAnimationFrame(frame);
      input = meter;
      source = next;
      previous = undefined;
      resting = false;
      paint(performance.now());
    },
    destroy() { cancelAnimationFrame(frame); },
  };
}

const SoundWave = ({ meter, source = 'mic', compact = false }) => {
  const canvas = useRef(null);
  const wave = useRef(null);
  useLayoutEffect(() => {
    const renderer = drawWave(canvas.current, compact);
    wave.current = renderer;
    return () => renderer?.destroy();
  }, [compact]);
  useLayoutEffect(() => { wave.current?.follow(meter, source); }, [meter, source, compact]);
  return (
    <div className={compact ? 'nex-orbit is-compact' : 'nex-orbit'} data-sound={source} aria-hidden="true">
      <canvas ref={canvas} className="sound-wave" data-source={source} />
      <div className="nex-avatar">
        <svg viewBox="0 0 36 36" fill="currentColor">
          <path fillRule="evenodd" d="M8 8h5.5L23 20V8h5v20h-5.5L13 16v12H8zM9.3 10h2.4v2H9.3zm0 5h2.4v2H9.3zm0 5h2.4v2H9.3zm0 5h2.4v2H9.3zm15-16h2.4v2h-2.4zm0 5h2.4v2h-2.4zm0 5h2.4v2h-2.4zm0 5h2.4v2h-2.4z" />
        </svg>
      </div>
    </div>
  );
};

export default SoundWave;
