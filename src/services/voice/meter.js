/** Read-only Web Audio taps. Neither source connects to the speakers here.
 * The player owns playback, including interruption and mobile audio routing. */
export function createMeter(signal, sharedContext) {
  const taps = new Map();
  let context = sharedContext;
  if (!context) {
    try {
      context = new AudioContext();
      context.resume().catch(() => {});
    } catch { /* Playback and WebRTC can still work without Web Audio. */ }
  }
  const clear = kind => {
    taps.get(kind)?.disconnect?.();
    taps.delete(kind);
  };
  signal.addEventListener('abort', () => {
    clear('mic');
    clear('speaker');
    if (!sharedContext) context?.close().catch(() => {});
  }, { once: true });

  const attach = (kind, stream) => {
    clear(kind);
    if (!context || signal.aborted) return;
    try {
      if (context.state === 'suspended') context.resume().catch(() => {});
      const source = context.createMediaStreamSource(stream);
      const analyser = context.createAnalyser();
      analyser.fftSize = context.sampleRate > 32000 ? 2048 : 1024;
      const samples = new Float32Array(analyser.fftSize);
      source.connect(analyser);
      taps.set(kind, {
        read() {
          if (context.state !== 'running') return;
          analyser.getFloatTimeDomainData(samples);
          return samples;
        },
        disconnect: () => { source.disconnect(); analyser.disconnect(); },
      });
    } catch { /* Meter failure should never interrupt a call. */ }
  };

  // Local speech uses a short WAV in an HTMLAudioElement. Follow its actual
  // playhead, without re-routing the player or generating any extra sound.
  const followReply = (audio, player, playback) => {
    clear('speaker');
    if (!audio || !context || signal.aborted || playback.aborted) return;
    let decoded;
    const tap = {
      read() {
        if (!decoded || player.paused || player.ended) return;
        const offset = Math.floor(player.currentTime * decoded.sampleRate);
        return decoded.getChannelData(0).subarray(Math.max(0, offset - 768), offset);
      },
    };
    taps.set('speaker', tap);
    try {
      const bytes = Uint8Array.from(atob(audio), c => c.charCodeAt(0));
      context.decodeAudioData(bytes.buffer).then(buffer => {
        if (taps.get('speaker') === tap && !playback.aborted) decoded = buffer;
      }).catch(() => {});
    } catch { /* The audio element reports playback errors separately. */ }
  };
  const resume = () => {
    if (!signal.aborted && context && context.state !== 'running') context.resume().catch(() => {});
  };
  return { attach, followReply, clear, resume, read: kind => taps.get(kind)?.read() };
}
