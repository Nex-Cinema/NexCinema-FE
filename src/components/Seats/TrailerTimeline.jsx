import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Timer } from 'lucide-react';

const clock = time => Math.floor(time / 60) + ':' + String(Math.floor(time % 60)).padStart(2, '0');

// Mount only while in use. The bar lives outside both the WebGL gesture
// surface and the YouTube iframe, so scrubbing never moves the camera.
function Scrubber({ media, onSeek, dismiss, onBlur, onScrub, keyboard }) {
  const slider = useRef(null);
  const pointer = useRef(null);
  const [duration, setDuration] = useState(0);
  const [position, setPosition] = useState(0);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const read = () => {
      const player = media.current;
      if (!player || pointer.current !== null) return;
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
    const player = media.current;
    if (!player || !duration) return;
    const time = Math.max(0, Math.min(duration, value));
    const ranges = player.seekable;
    // Native video may report an empty seekable range on a server that ignores
    // Range. Assigning currentTime there can restart playback at the beginning.
    if (ranges && !Array.from({ length: ranges.length }, (_, index) =>
      time >= ranges.start(index) - .05 && time <= ranges.end(index) + .05).some(Boolean)) {
      setPosition(player.currentTime);
      setNotice('Đoạn này chưa tải. Bạn thử tua lại sau.');
      return;
    }
    setNotice('');
    setPosition(time);
    onSeek(time);
  };

  const pointerTime = event => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const fraction = width > 0 ? (event.clientX - left) / width : 0;
    return Math.min(1, Math.max(0, fraction)) * duration;
  };

  const endScrub = event => {
    if (pointer.current !== event.pointerId) return;
    pointer.current = null;
    onScrub(false);
    if (event.type === 'pointerup') seek(pointerTime(event));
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
            dir="ltr"
            value={position}
            style={{ '--elapsed': (position * 100) / duration + '%' }}
            onPointerDown={event => {
              if (event.button !== 0 || pointer.current !== null) return;
              event.preventDefault();
              pointer.current = event.pointerId;
              onScrub(true);
              event.currentTarget.focus({ preventScroll: true });
              event.currentTarget.setPointerCapture(event.pointerId);
              setNotice('');
              setPosition(pointerTime(event));
            }}
            onPointerMove={event => {
              if (pointer.current === event.pointerId) setPosition(pointerTime(event));
            }}
            onChange={event => {
              if (pointer.current === null) seek(event.currentTarget.valueAsNumber);
            }}
            onPointerUp={endScrub}
            onPointerCancel={endScrub}
            onLostPointerCapture={endScrub}
            onKeyDown={event => {
              if (event.key === '5') seek(duration / 2);
              else if (['ArrowLeft', 'ArrowRight'].includes(event.key))
                seek(position + (event.key === 'ArrowLeft' ? -5 : 5));
              else return;
              event.preventDefault();
            }}
          />
          <span>{clock(duration)}</span>
          {notice && <span className="aud-timeline-notice" role="status">{notice}</span>}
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
  const scrubbing = useRef(false);
  const [scene, setScene] = useState(null);
  const [keyboard, setKeyboard] = useState(false);
  const openedByButton = useRef(false);

  const reveal = (focus = false) => {
    const host = button.current.closest('.aud-scene');
    setScene(host);
    if (focus) setKeyboard(true);
    clearTimeout(timer.current);
    if (scrubbing.current) return;
    timer.current = setTimeout(() => {
      if (!host.querySelector('.aud-timeline input:focus-visible')) {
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
    scrubbing.current = false;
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
            onScrub={active => {
              scrubbing.current = active;
              reveal();
            }}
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
