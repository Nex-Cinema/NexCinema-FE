import { useEffect, useRef, useState } from 'react';
import {
  ExternalLink,
  Focus,
  LoaderCircle,
  Pause,
  Play,
  RefreshCw,
  Projector,
  Volume2,
  VolumeX,
} from 'lucide-react';
import TrailerTimeline from './TrailerTimeline';
import { observePlayback } from './theatre/playback';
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
  const [sound, setSound] = useState(!embedded);
  const audible = useRef(!embedded);
  const [inFrame, setInFrame] = useState(true);
  const controls = useRef(null);
  const media = useRef(null);
  const id = youtubeId(trailer);

  useEffect(() => {
    const node = screen.current;
    const stage = viewer.current;
    if (!node || !stage) return;
    let frame, player, timer;
    let disposed = false,
      projected = false,
      visible = false,
      ready = false,
      suspended = false;
    let wantsPlayback = true;
    const changeSound = value => {
      audible.current = value && !embedded;
      if (audible.current) player.unMute();
      else player.mute();
      setSound(audible.current);
    };
    const canPlay = () => projected && visible && !document.hidden;
    const removeFrame = () => {
      clearTimeout(timer);
      ready = false;
      media.current = null;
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
      element.src = theatreEmbedUrl(trailer, location.origin, privacy, !audible.current || !wantsPlayback);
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
                media.current = event.target;
                changeSound(audible.current);
                // Native autoplay may already be buffering when the API
                // connects. Reflect that state even if we missed its event.
                if (canPlay() && wantsPlayback) {
                  const current = event.target.getPlayerState?.();
                  setState(current === 1 ? 'playing' : 'buffering');
                  if (current !== 1 && current !== 3) event.target.playVideo();
                } else setState('ready');
              },
              onStateChange(event) {
                if (disposed || element !== frame) return;
                if (event.data === 3 && wantsPlayback) setState('buffering');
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
                // A browser may refuse audible autoplay. Retry only once,
                // silently, without restarting the player or the call.
                if (audible.current) {
                  wantsPlayback = true;
                  if (ready) {
                    changeSound(false);
                    if (canPlay()) player.playVideo();
                  } else {
                    // The initial iframe request can be denied before onReady.
                    audible.current = false;
                  }
                } else {
                  wantsPlayback = false;
                  setState('blocked');
                }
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
          // The API failed, so let YouTube itself expose its playback controls.
          const fallback = new URL(element.src);
          fallback.searchParams.set('controls', '1');
          fallback.searchParams.set('autoplay', '0');
          element.src = fallback.href;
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
    const stop = observePlayback(node, active => {
      visible = active;
      sync();
    });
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
      if (action === 'sound' && ready) {
        changeSound(!audible.current);
        if (wantsPlayback && canPlay()) player.playVideo();
      } else if (action === 'error') {
        wantsPlayback = true;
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
      stop();
      stage.setProjector(null);
      removeFrame();
      node.hidden = true;
    };
  }, [viewer, screen, trailer, privacy, title, embedded]);

  const playing = state === 'playing' || state === 'buffering';
  const label = playing ? 'Tạm dừng trailer' : 'Phát trailer';
  const volumeLabel = sound ? 'Tắt tiếng trailer' : 'Bật tiếng trailer';
  return (
    <div className="aud-film aud-film-youtube" role="group" aria-label="Màn chiếu YouTube" data-state={state}>
      {!inFrame ? (
        <button type="button" aria-label="Về màn chiếu" title="Về màn chiếu" onClick={refocus}>
          <Focus size={17} />
        </button>
      ) : state === 'error' || state === 'manual' ? (
        <>
          <button
            type="button"
            aria-label="Thử lại"
            title="Thử lại"
            onClick={() => controls.current?.('error')}
          >
            <RefreshCw size={17} />
          </button>
          <button
            type="button"
            title="Đổi trình phát YouTube"
            aria-label="Đổi trình phát YouTube"
            onClick={() => setPrivacy(value => !value)}
          >
            <Projector size={17} />
          </button>
          <a
            href={'https://www.youtube.com/watch?v=' + id}
            target="_blank"
            rel="noopener noreferrer"
            title="Mở trailer trên YouTube"
            aria-label="Mở trailer trên YouTube"
          >
            <ExternalLink size={17} />
          </a>
        </>
      ) : state === 'loading' ? (
        <span role="status" aria-label="Đang tải trailer" className="aud-film-toggle">
          <LoaderCircle size={17} />
        </span>
      ) : (
        <>
          <button
            type="button"
            aria-label={label}
            title={label}
            onClick={() => controls.current?.(playing ? 'playing' : 'ready')}
          >
            {playing ? <Pause size={17} /> : <Play size={17} />}
          </button>
          {!embedded && (
            <button
              type="button"
              aria-label={volumeLabel}
              title={volumeLabel}
              onClick={() => controls.current?.('sound')}
            >
              {sound ? <Volume2 size={17} /> : <VolumeX size={17} />}
            </button>
          )}
          <TrailerTimeline media={media} onSeek={time => media.current.seekTo(time, true)} />
        </>
      )}
      {onDirect && (
        <button type="button" title="Bản 3D" aria-label="Bản 3D" onClick={onDirect}>
          <Projector size={17} />
        </button>
      )}
    </div>
  );
}
