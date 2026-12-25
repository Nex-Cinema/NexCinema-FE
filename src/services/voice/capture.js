import workletUrl from './samples.worklet.js?url&no-inline';
import workletSource from './samples.worklet.js?raw';
import { hostedPreview } from '../../utils/hostedPreview';

export { captureMicrophone, stopStream } from './microphone';

const noSpeech = 'Chưa nghe rõ. Bạn thử nói lại gần mic hơn hoặc nhập yêu cầu nhé.';

/** Wait for a complete phrase, with pre-roll for the first syllable and a hard recording limit. */
const recordPhrase = (node, input, signal, playback) => new Promise((resolve, reject) => {
  const frames = [];
  let speaking = false;
  let loud = 0;
  let quiet = 0;
  const finish = (error) => {
    node.port.onmessage = null;
    signal.removeEventListener('abort', abort);
    input.onReset(null);
    if (error) return reject(error);
    const result = new Int16Array(frames.length * 800);
    frames.forEach((chunk, index) => result.set(chunk, index * 800));
    resolve(result.buffer);
  };
  const abort = () => finish(signal.reason);
  const reset = () => {
    frames.length = loud = quiet = 0;
    speaking = false;
    // Waiting is unbounded within the call. Only the phrase has a length cap.
  };
  signal.addEventListener('abort', abort, { once: true });
  input.onReset(reset);
  reset();
  node.port.onmessage = ({ data }) => {
    if (input.muted) return;
    let energy = 0;
    for (const sample of data) energy += (sample / 32768) ** 2;
    const rms = Math.sqrt(energy / data.length);
    frames.push(data);
    const duringReply = playback && !playback.signal.aborted;
    // Browser echo cancellation is on. Require a sustained, louder signal
    // during playback so a single breath or click does not stop the speaker.
    if (rms > (duringReply ? 0.023 : 0.012)) {
      loud++;
      quiet = 0;
    } else {
      quiet++;
      if (!speaking) loud = Math.max(loud - 1, 0);
    }
    if (loud >= (duringReply ? 5 : 3)) {
      speaking = true;
      if (duringReply) playback.abort();
    }
    if (!speaking && frames.length > 9) frames.shift();
    if (speaking && (quiet >= 21 || frames.length >= 350)) finish();
  };
});

export const localRecorder = async (signal, input) => {
  const context = new AudioContext({ sampleRate: 16000 });
  signal.addEventListener('abort', () => { context.close().catch(() => {}); }, { once: true });
  if (!context.audioWorklet || context.sampleRate !== 16000) throw new Error('Trình duyệt chưa hỗ trợ mic chất lượng cao. Bạn có thể nhập tin nhắn.');
  // Some devices grant mic access but never start the audio graph. Limit setup
  // after consent, so the user has as much time as needed to answer the prompt.
  let timer;
  let abort;
  const deadline = new Promise((_, reject) => {
    abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    timer = window.setTimeout(() => reject(new Error('Thiết bị âm thanh chưa sẵn sàng. Bạn có thể thử lại hoặc nhập tin nhắn.')), 8000);
  });
  // A worklet fetch can run outside the authenticated Site navigation. Load the
  // bundled, application-owned processor in this tab without a second sign-in.
  let moduleUrl;
  try {
    if (hostedPreview) moduleUrl = URL.createObjectURL(new Blob([workletSource], { type: 'text/javascript' }));
    await Promise.race([context.audioWorklet.addModule(moduleUrl || workletUrl), deadline]);
    signal.throwIfAborted();
    let source = context.createMediaStreamSource(input.stream);
    const node = new AudioWorkletNode(context, 'cinema-samples');
    source.connect(node);
    node.connect(context.destination);
    await Promise.race([context.resume(), deadline]);
    signal.throwIfAborted();
    input.useSink(stream => {
      const replacement = context.createMediaStreamSource(stream);
      replacement.connect(node);
      source.disconnect();
      source = replacement;
    });
    return { context, record: playback => recordPhrase(node, input, signal, playback) };
  } finally {
    if (moduleUrl) URL.revokeObjectURL(moduleUrl);
    window.clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
};

export const browserPhrase = (signal, partial) => new Promise((resolve, reject) => {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) {
    reject(new Error('Trình duyệt chưa hỗ trợ nhận dạng giọng nói. Bạn có thể mở Chrome hoặc nhập tin nhắn.'));
    return;
  }
  const engine = new Recognition();
  engine.lang = 'vi-VN';
  engine.interimResults = true;
  engine.continuous = false;
  const finish = (text, error) => {
    signal.removeEventListener('abort', abort);
    window.clearTimeout(timer);
    engine.onresult = engine.onerror = engine.onend = null;
    engine.abort();
    if (text) resolve(text);
    else reject(error || new Error(noSpeech));
  };
  const abort = () => finish(null, signal.reason);
  const timer = window.setTimeout(() => finish(), 18000);
  signal.addEventListener('abort', abort, { once: true });
  engine.onresult = event => {
    const text = Array.from(event.results).map(result => result[0].transcript).join(' ').trim();
    partial(text);
    if (event.results[event.results.length - 1].isFinal) finish(text);
  };
  engine.onerror = ({ error }) => finish(null, new Error(
    error === 'not-allowed' || error === 'service-not-allowed' ? 'Hãy cho phép truy cập mic trong trình duyệt hoặc nhập tin nhắn.'
      : error === 'network' ? 'Dịch vụ giọng nói của trình duyệt chưa kết nối được. Bạn có thể nhập tin nhắn.' : noSpeech,
  ));
  engine.onend = () => finish();
  try { engine.start(); } catch { finish(); }
});

/** One playback at a time. Stopping the call also cancels pending playback. */
export const readReply = ({ message, audio }, signal, player, localOnly = false) => new Promise((resolve, reject) => {
  const synth = window.speechSynthesis;
  const complete = (failed = false) => {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
    player.onended = player.onerror = null;
    if (failed && !signal.aborted) reject(new Error('Chưa thể phát âm thanh. Bạn có thể đọc câu trả lời và tiếp tục nhắn tin.'));
    else resolve();
  };
  const stop = () => {
    if (audio) player.pause();
    else synth?.cancel();
    complete(true);
  };
  const timer = setTimeout(stop, 25000);
  signal.addEventListener('abort', stop, { once: true });
  if (audio) {
    player.src = `data:audio/wav;base64,${audio}`;
    player.onended = () => complete();
    player.onerror = () => complete(true);
    player.play().catch(() => complete(true));
  } else if (synth && window.SpeechSynthesisUtterance) {
    const deviceVoice = synth.getVoices().find(v => v.lang.startsWith('vi') && v.localService);
    if (localOnly && !deviceVoice) { complete(true); return; }
    const voice = new SpeechSynthesisUtterance(message);
    if (deviceVoice) voice.voice = deviceVoice;
    voice.lang = 'vi-VN';
    voice.onend = () => complete();
    voice.onerror = () => complete(true);
    synth.speak(voice);
  } else complete(true);
});
