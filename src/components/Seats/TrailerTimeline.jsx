import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Timer } from 'lucide-react';

const clock = time => Math.floor(time / 60) + ':' + String(Math.floor(time % 60)).padStart(2, '0');

// Mount only while in use. The bar lives outside both the WebGL gesture
// surface and the YouTube iframe, so scrubbing never moves the camera.
function Scrubber({ media, onSeek, dismiss, onBlur, keyboard }) {
  const slider = useRef(null);
  const dragging = useRef(false);
  const [duration, setDuration] = useState(0);
  const [position, setPosition] = useState(0);
  useEffect(() => {
    const read = () => {
      const player = media.current;
      if (!player || dragging.current) return;
      const length = player.getDuration?.() ?? player.duration;
      const time = player.getCurrentTime?.() ?? player.currentTime;
      if (Number.isFinite(length) && length > 0) {
        setDuration(length);
        setPosition(Number.isFinite(time) ? Math.min(time, length) : 0);
      }
    };
    read();
    const timer = setInterval(read, 250);
    return () => clearInterval(timer);
  }, [media]);
  useEffect(() => {
    if (keyboard && duration) slider.current?.focus({ preventScroll: true });
  }, [keyboard, duration]);

  const seek = value => {
    if (!media.current || !duration) return;
    const time = Math.max(0, Math.min(duration, value));
    setPosition(time);
    onSeek(time);
  };

  return (
    <div
      className="aud-timeline"
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          event.preventDefault();
          dismiss();
        }
      }}
    >
      {duration ? (
        <>
          <span>{clock(position)}</span>
          <input
            ref={slider}
            type="range"
            onBlur={onBlur}
            aria-label="Tua video"
            aria-valuetext={clock(position) + ' / ' + clock(duration)}
            min="0"
            max={duration}
            step="any"
            value={position}
            style={{ '--elapsed': (position * 100) / duration + '%' }}
            onPointerDown={event => {
              event.currentTarget.setPointerCapture(event.pointerId);
              dragging.current = true;
            }}
            onChange={event => {
              const time = event.currentTarget.valueAsNumber;
              if (dragging.current) setPosition(time);
              else seek(time);
            }}
            onPointerUp={event => {
              if (dragging.current) seek(event.currentTarget.valueAsNumber);
              dragging.current = false;
            }}
            onLostPointerCapture={() => {
              dragging.current = false;
            }}
            onKeyDown={event => {
              if (event.key === '5') seek(duration / 2);
              else if (['ArrowLeft', 'ArrowRight'].includes(event.key))
                seek(position + (event.key === 'ArrowLeft' ? -5 : 5));
              else return;
              event.preventDefault();
            }}
          />
          <span>{clock(duration)}</span>
        </>
      ) : (
        <span role="status">Đang tải thời lượng…</span>
      )}
    </div>
  );
}

export default function TrailerTimeline({ media, onSeek }) {
  const button = useRef(null);
  const timer = useRef(null);
  const [scene, setScene] = useState(null);
  const [keyboard, setKeyboard] = useState(false);
  const openedByButton = useRef(false);

  const reveal = (focus = false) => {
    const host = button.current.closest('.aud-scene');
    setScene(host);
    if (focus) setKeyboard(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (!host.querySelector('.aud-timeline input:is(:active, :focus-visible)')) {
        openedByButton.current = false;
        setScene(null);
        setKeyboard(false);
      }
    }, 2800);
  };

  useEffect(() => {
    const host = button.current.closest('.aud-scene');
    const activity = event => {
      if (event.type === 'pointermove' && event.pointerType !== 'mouse') return;
      if (event.target.closest('.aud-timeline')) return reveal();
      if (host.hasAttribute('data-compact') || event.buttons) return;
      if (event.target.closest('.aud-stage') && !event.target.closest('.aud-marker')) reveal();
    };
    host.addEventListener('pointermove', activity);
    host.addEventListener('pointerup', activity);
    return () => {
      clearTimeout(timer.current);
      host.removeEventListener('pointermove', activity);
      host.removeEventListener('pointerup', activity);
    };
  }, []);

  const dismiss = () => {
    clearTimeout(timer.current);
    openedByButton.current = false;
    setScene(null);
    setKeyboard(false);
    button.current.focus({ preventScroll: true });
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        title="Tua video"
        aria-label="Tua video"
        aria-expanded={!!scene}
        onClick={event => {
          if (openedByButton.current) return dismiss();
          openedByButton.current = true;
          reveal(event.detail === 0);
        }}
      >
        <Timer size={17} />
      </button>
      {scene &&
        createPortal(
          <Scrubber
            media={media}
            onSeek={onSeek}
            keyboard={keyboard}
            dismiss={dismiss}
            onBlur={event => {
              if (event.relatedTarget === button.current) return;
              setKeyboard(false);
              reveal();
            }}
          />,
          scene,
        )}
    </>
  );
}
