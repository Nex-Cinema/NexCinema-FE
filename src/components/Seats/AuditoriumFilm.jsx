import { useEffect, useEffectEvent, useRef, useState } from 'react';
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
import TrailerTimeline from './TrailerTimeline';
import { observePlayback } from './theatre/playback';
import { sampleProjection } from '../../utils/projection';
import { getYoutubeEmbedUrl } from '../../utils/video';

const sampleUrl = import.meta.env.NEX_INLINE_PROJECTION || sampleProjection;
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// The keyed player owns one decoder for the lifetime of a screening. Camera moves,
// polling and price updates must not change its source or recreate the element.
export default function AuditoriumFilm({ viewer, source, trailer, embedded, onYouTube }) {
  const media = useRef(null);
  const command = useRef(null);
  const [state, setState] = useState('idle');
  const [bounce, setBounce] = useState(() => !reduced());
  const [sound, setSound] = useState(Boolean(source && !embedded));
  const [silent, setSilent] = useState(false);
  const embed = !embedded && getYoutubeEmbedUrl(trailer);
  const playing = state === 'playing' || state === 'loading';
  const name = source ? 'Trailer' : 'Phim mẫu';

  // A database may be restored before its media volume. Keep the original
  // trailer available without changing the screening, seat draft or call.
  const missingImport = useEffectEvent(() => {
    if (/^\/trailers\/nex-(?:[\w-]{11}|movie-[\w-]{1,36})\.mp4$/.test(source) && getYoutubeEmbedUrl(trailer)) {
      onYouTube();
    }
  });

  useEffect(() => {
    const video = media.current;
    let wanted = Boolean(source) || (!reduced() && !navigator.connection?.saveData);
    let visible = false,
      disposed = false,
      request = 0;
    let timeout;
    video.muted = embedded || !source;
    const auditorium = viewer.current;
    auditorium?.setVideo(video);

    const failed = () => {
      clearTimeout(timeout);
      wanted = false;
      video.pause();
      setState('error');
      if (video.error && !video.played.length) missingImport();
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
      const play = async () => {
        try {
          await video.play();
        } catch (error) {
          if (disposed || token !== request) return;
          if (error.name !== 'NotAllowedError' || video.muted) throw error;
          video.muted = true;
          setSound(false);
          await video.play();
        }
      };
      play().catch(error => {
        if (disposed || token !== request) return;
        clearTimeout(timeout);
        if (error.name === 'NotAllowedError' || error.name === 'AbortError') {
          wanted = false;
          setState('paused');
        } else failed();
      });
    }
    // Video-only imports have no volume to adjust. Wait for actual playback
    // before consulting Chromium's decoded byte count, which starts at zero.
    const checkTracks = () => {
      if (!source || embedded || video.seeking || video.currentTime < 0.5) return;
      const noAudio = video.audioTracks ? video.audioTracks.length === 0
        : typeof video.mozHasAudio === 'boolean' ? !video.mozHasAudio
          : video.webkitAudioDecodedByteCount === 0;
      setSilent(noAudio);
      video.removeEventListener('timeupdate', checkTracks);
    };
    const events = {
      timeupdate: checkTracks,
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
    };
    const stop = observePlayback(video.closest('.auditorium'), active => {
      if (disposed || visible === active) return;
      visible = active;
      sync();
    });
    for (const [event, fn] of Object.entries(events)) video.addEventListener(event, fn);
    command.current = value => {
      wanted = value;
      sync();
    };
    return () => {
      disposed = true;
      clearTimeout(timeout);
      command.current = null;
      stop();
      for (const [event, fn] of Object.entries(events)) video.removeEventListener(event, fn);
      auditorium?.setVideo(null);
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }, [viewer, source, embedded]);
  useEffect(() => {
    viewer.current?.setBounce(bounce);
  }, [viewer, bounce]);

  const failed = state === 'error';
  const label = failed ? 'Tải lại video' : (playing ? 'Tạm dừng ' : 'Phát ') + name.toLowerCase();
  const Playback =
    state === 'loading' ? LoaderCircle : failed || state === 'ended' ? RotateCcw : playing ? Pause : Play;
  const alternate = silent ? 'Xem bản có tiếng trên YouTube' : 'Xem trailer trên YouTube';
  const audioLabel = sound ? 'Tắt tiếng trailer' : 'Bật tiếng trailer';
  return (
    <div className="aud-film" role="group" aria-label="Màn chiếu" data-state={state}>
      <video ref={media} playsInline muted={!sound} crossOrigin="anonymous" preload="none" loop={!source} hidden />
      <button
        type="button"
        className="aud-film-toggle"
        aria-label={label}
        title={label}
        onClick={() => command.current?.(!playing)}
      >
        <Playback size={16} aria-hidden="true" />
      </button>
      {!failed && source && !embedded && !silent && (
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
      {!failed && <TrailerTimeline media={media} onSeek={time => { media.current.currentTime = time; }} />}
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
          title={alternate}
          aria-label={alternate}
          onClick={() => {
            command.current?.(false);
            onYouTube();
          }}
        >
          {silent ? <Volume2 size={17} /> : <Clapperboard size={16} />}
          {silent && <span>YouTube</span>}
        </button>
      )}
    </div>
  );
}
