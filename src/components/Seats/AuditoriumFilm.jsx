import { useEffect, useRef, useState } from 'react';
import {
  Clapperboard,
  LoaderCircle,
  Pause,
  Play,
  Projector,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import TrailerModal from '../Client/TrailerModal';
import { sampleProjection } from '../../utils/projection';
import { getYoutubeEmbedUrl } from '../../utils/video';

const sampleUrl = import.meta.env.NEX_INLINE_PROJECTION || sampleProjection;
const clock = seconds => Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// The keyed player owns one decoder for the lifetime of a screening. Camera moves,
// polling and price updates must not change its source or recreate the element.
export default function AuditoriumFilm({ viewer, source, trailer, embedded }) {
  const media = useRef(null);
  const progress = useRef(null);
  const command = useRef(null);
  const [state, setState] = useState('idle');
  const [bounce, setBounce] = useState(() => !reduced());
  const [sound, setSound] = useState(false);
  const [external, setExternal] = useState(false);
  const embed = !embedded && getYoutubeEmbedUrl(trailer);
  const playing = state === 'playing' || state === 'loading';
  const name = source ? 'Trailer' : 'Phim mẫu';

  useEffect(() => {
    const video = media.current;
    const bar = progress.current;
    let wanted = !reduced() && !navigator.connection?.saveData;
    let visible = false,
      disposed = false,
      request = 0;
    let timeout;
    video.muted = true;
    const auditorium = viewer.current;
    auditorium?.setVideo(video);

    function updateProgress() {
      const duration = video.duration;
      const valid =
        Number.isFinite(duration) &&
        duration > 0 &&
        video.seekable.length > 0 &&
        video.seekable.end(video.seekable.length - 1) > 0;
      bar.disabled = !valid;
      bar.max = valid ? duration : 1;
      bar.value = valid ? video.currentTime : 0;
      bar.style.setProperty('--elapsed', (valid ? (video.currentTime / duration) * 100 : 0) + '%');
      bar.setAttribute(
        'aria-valuetext',
        valid ? clock(video.currentTime) + ' / ' + clock(duration) : 'Chưa tải',
      );
    }
    const failed = () => {
      clearTimeout(timeout);
      wanted = false;
      video.pause();
      setState('error');
    };
    const loading = () => {
      clearTimeout(timeout);
      setState('loading');
      timeout = setTimeout(failed, 15000);
    };
    function sync() {
      const token = ++request;
      if (!wanted || !visible || document.hidden) {
        clearTimeout(timeout);
        video.pause();
        setState(previous => (previous === 'error' ? previous : 'paused'));
        return;
      }
      if (!video.paused && !video.error) return;
      if (video.error || !video.getAttribute('src')) video.src = source || sampleUrl;
      loading();
      video.play().catch(error => {
        if (disposed || token !== request) return;
        clearTimeout(timeout);
        if (error.name === 'NotAllowedError' || error.name === 'AbortError') {
          wanted = false;
          setState('paused');
        } else failed();
      });
    }
    const events = {
      playing: () => {
        clearTimeout(timeout);
        setState('playing');
      },
      waiting: () => {
        if (!video.paused) loading();
      },
      pause: () => {
        if (video.paused) {
          clearTimeout(timeout);
          setState(previous => (previous === 'error' ? previous : 'paused'));
        }
      },
      ended: () => {
        wanted = false;
        setState('ended');
      },
      error: failed,
      timeupdate: updateProgress,
      durationchange: updateProgress,
      progress: updateProgress,
    };
    const observer = new IntersectionObserver(([entry]) => {
      if (disposed) return;
      visible = entry.isIntersecting;
      sync();
    });
    observer.observe(video.closest('.auditorium'));
    document.addEventListener('visibilitychange', sync);
    for (const [event, fn] of Object.entries(events)) video.addEventListener(event, fn);
    command.current = value => {
      wanted = value;
      sync();
    };
    updateProgress();
    return () => {
      disposed = true;
      clearTimeout(timeout);
      command.current = null;
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
      for (const [event, fn] of Object.entries(events)) video.removeEventListener(event, fn);
      auditorium?.setVideo(null);
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }, [viewer, source]);
  useEffect(() => {
    viewer.current?.setBounce(bounce);
  }, [viewer, bounce]);

  const failed = state === 'error';
  const label = failed ? 'Tải lại video' : (playing ? 'Tạm dừng ' : 'Phát ') + name.toLowerCase();
  const Playback =
    state === 'loading' ? LoaderCircle : failed || state === 'ended' ? RotateCcw : playing ? Pause : Play;
  const audioLabel = sound ? 'Tắt tiếng trailer' : 'Bật tiếng trailer';
  return (
    <div className="aud-film" role="group" aria-label="Màn chiếu" data-state={state}>
      <video ref={media} playsInline muted crossOrigin="anonymous" preload="none" loop={!source} hidden />
      <button
        type="button"
        className="aud-film-toggle"
        aria-label={label}
        title={label}
        onClick={() => command.current?.(!playing)}
      >
        <Playback size={16} aria-hidden="true" />
        <span>{failed ? 'Thử lại' : name}</span>
      </button>
      {failed && <span role="status">Không tải được video</span>}
      <input
        ref={progress}
        type="range"
        aria-label="Tua video"
        step="any"
        min="0"
        defaultValue="0"
        hidden={failed}
        onInput={event => {
          media.current.currentTime = Number(event.currentTarget.value);
        }}
      />
      {!failed && source && !embedded && (
        <button
          type="button"
          aria-label={audioLabel}
          title={audioLabel}
          onClick={() => {
            media.current.muted = sound;
            setSound(!sound);
          }}
        >
          {sound ? <Volume2 size={17} /> : <VolumeX size={17} />}
        </button>
      )}
      {!failed && (
        <button
          type="button"
          aria-label="Ánh sáng theo video"
          title={bounce ? 'Tắt ánh sáng theo video' : 'Bật ánh sáng theo video'}
          aria-pressed={bounce}
          onClick={() => setBounce(value => !value)}
        >
          <Projector size={17} />
        </button>
      )}
      {embed && (
        <button
          type="button"
          className="aud-youtube"
          title="Xem trailer trên YouTube"
          aria-label="Xem trailer trên YouTube"
          onClick={() => {
            command.current?.(false);
            setExternal(true);
          }}
        >
          <Clapperboard size={16} />
          <span>YouTube</span>
        </button>
      )}
      {external && embed && <TrailerModal embedUrl={embed} onClose={() => setExternal(false)} />}
    </div>
  );
}
