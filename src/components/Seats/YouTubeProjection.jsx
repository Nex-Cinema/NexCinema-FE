import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Focus, Pause, Play, RefreshCw, Projector } from 'lucide-react';
import { theatreEmbedUrl, youtubeId } from '../../utils/video';

let api;
function youtubeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!api) {
    api = new Promise((resolve, reject) => {
      const tag = document.createElement('script');
      const previous = window.onYouTubeIframeAPIReady;
      const fail = () => {
        window.onYouTubeIframeAPIReady = previous;
        tag.remove();
        reject(new Error('Player unavailable'));
      };
      const timer = setTimeout(fail, 12000);
      tag.onerror = () => {
        clearTimeout(timer);
        fail();
      };
      window.onYouTubeIframeAPIReady = () => {
        clearTimeout(timer);
        window.onYouTubeIframeAPIReady = previous;
        resolve(window.YT);
        previous?.();
      };
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      document.head.appendChild(tag);
    }).catch(error => {
      api = null;
      throw error;
    });
  }
  return api;
}

// An independent DOM surface shares the WebGL camera. Only the official
// YouTube player handles the stream. Do not read or copy its pixels.
export default function YouTubeProjection({ viewer, screen, trailer, title, embedded, refocus, onDirect }) {
  const [privacy, setPrivacy] = useState(false);
  const [state, setState] = useState('loading');
  const [inFrame, setInFrame] = useState(true);
  const controls = useRef(null);
  const id = youtubeId(trailer);

  useEffect(() => {
    const node = screen.current;
    const stage = viewer.current;
    const url = theatreEmbedUrl(trailer, location.origin, privacy);
    if (!node || !stage || !url) return;
    let frame, player, timer;
    let disposed = false,
      projected = false,
      visible = false,
      ready = false,
      suspended = false;
    let wantsPlayback =
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches && !navigator.connection?.saveData;
    const canPlay = () => projected && visible && !document.hidden;
    const removeFrame = () => {
      clearTimeout(timer);
      ready = false;
      player?.destroy();
      player = null;
      frame?.remove();
      frame = null;
    };
    const mount = () => {
      const element = document.createElement('iframe');
      frame = element;
      element.title = 'Trailer ' + (title || 'phim');
      element.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      element.allowFullscreen = true;
      element.referrerPolicy = 'strict-origin-when-cross-origin';
      element.src = url;
      node.replaceChildren(element);
      setState('loading');
      timer = setTimeout(() => {
        if (!disposed && !ready) setState('error');
      }, 15000);
      youtubeApi()
        .then(YT => {
          if (disposed || element !== frame) return;
          player = new YT.Player(element, {
            events: {
              onReady(event) {
                if (disposed || element !== frame) return;
                clearTimeout(timer);
                ready = true;
                event.target.mute();
                setState('ready');
                if (canPlay() && wantsPlayback) event.target.playVideo();
              },
              onStateChange(event) {
                if (disposed || element !== frame) return;
                if (event.data === 1) {
                  wantsPlayback = true;
                  if (!canPlay()) {
                    event.target.pauseVideo();
                    return;
                  }
                  setState('playing');
                } else if (event.data === 2 || event.data === 0) {
                  if (!suspended) wantsPlayback = false;
                  setState('ready');
                }
              },
              onAutoplayBlocked() {
                if (disposed || element !== frame) return;
                wantsPlayback = false;
                setState('blocked');
              },
              onError() {
                if (!disposed && element === frame) setState('error');
              },
            },
          });
        })
        .catch(() => {
          if (disposed || element !== frame) return;
          clearTimeout(timer);
          setState('manual');
        });
    };
    const sync = () => {
      if (disposed) return;
      if (!canPlay()) {
        suspended = true;
        if (ready) player.pauseVideo();
        else if (frame) removeFrame();
        return;
      }
      const resume = suspended;
      suspended = false;
      if (!frame) mount();
      else if (ready && resume && wantsPlayback) player.playVideo();
    };
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting && entry.intersectionRatio > 0.5;
        sync();
      },
      { threshold: [0, 0.5, 0.51, 1] },
    );
    observer.observe(node);
    document.addEventListener('visibilitychange', sync);
    stage.setProjector(placement => {
      if (disposed) return;
      if (placement) {
        node.style.width = placement.width + 'px';
        node.style.height = placement.height + 'px';
        node.style.transform = placement.transform;
      }
      const show = Boolean(placement);
      node.hidden = !show;
      setInFrame(show);
      if (show !== projected) {
        projected = show;
        if (!show) visible = false;
        sync();
      }
    });
    controls.current = action => {
      if (action === 'error') {
        removeFrame();
        sync();
      } else if (ready && action === 'playing') {
        wantsPlayback = false;
        player.pauseVideo();
      } else if (ready) {
        wantsPlayback = true;
        if (embedded) player.mute();
        if (canPlay()) player.playVideo();
        else node.scrollIntoView({ block: 'center' });
      }
    };
    return () => {
      disposed = true;
      controls.current = null;
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
      stage.setProjector(null);
      removeFrame();
      node.hidden = true;
    };
  }, [viewer, screen, trailer, privacy, title, embedded]);

  return (
    <div className="aud-film aud-film-youtube" role="group" aria-label="Màn chiếu YouTube" data-state={state}>
      {!inFrame ? (
        <button type="button" onClick={refocus}>
          <Focus size={16} />
          Về màn chiếu
        </button>
      ) : state === 'error' ? (
        <button type="button" onClick={() => controls.current?.(state)}>
          <RefreshCw size={16} />
          Thử lại
        </button>
      ) : state === 'ready' || state === 'playing' || state === 'blocked' ? (
        <button type="button" onClick={() => controls.current?.(state)}>
          {state === 'playing' ? <Pause size={16} /> : <Play size={16} />}
          {state === 'playing' ? 'Tạm dừng' : 'Phát trailer'}
        </button>
      ) : (
        <span className="aud-film-name">
          <Projector size={16} />
          Trailer
        </span>
      )}
      {onDirect && (
        <button type="button" onClick={onDirect}>
          Bản 3D
        </button>
      )}
      <button
        type="button"
        className="aud-player-switch"
        title="Đổi trình phát YouTube"
        aria-label="Đổi trình phát YouTube"
        onClick={() => setPrivacy(value => !value)}
      >
        <RefreshCw size={15} />
        <span>Đổi trình phát</span>
      </button>
      <a
        href={'https://www.youtube.com/watch?v=' + id}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Mở trailer trên YouTube"
      >
        YouTube <ExternalLink size={14} />
      </a>
    </div>
  );
}
