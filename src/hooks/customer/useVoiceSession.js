import { useCallback, useEffect, useRef, useState } from 'react';
import { transcribe } from '../../api/assistantApi';
import { browserPhrase, localRecorder, readReply } from '../../services/voice/capture';
import { canTalk } from '../../services/voice/dialogue';
import { openRealtime } from '../../services/voice/realtime';
import { echoSetting, micError, openInput } from '../../services/voice/microphone';
import { createMeter } from '../../services/voice/meter';

const preferredInput = () => {
  try { return sessionStorage.getItem('nex-microphone') || ''; } catch { return ''; }
};

// Some phones hide the page until the permission sheet closes. A permission
// grant alone must never open a paid connection or send audio in the background.
const waitForPage = async (input, signal) => {
  input.setMuted(true);
  while (document.hidden) {
    signal.throwIfAborted();
    await new Promise(resolve => {
      const resume = () => {
        document.removeEventListener('visibilitychange', resume);
        signal.removeEventListener('abort', resume);
        resolve();
      };
      document.addEventListener('visibilitychange', resume);
      signal.addEventListener('abort', resume);
    });
  }
  signal.throwIfAborted();
  input.setMuted(false);
};

/** Voice is opt-in. Every recorder, response and player belongs to one cancellable call. */
const useVoiceSession = (ask, transcript, handleCommand, startOnOpen, getContext, modes, getModes, prepare, selectSeats, beginTurn, readTopic) => {
  const [status, setStatus] = useState(startOnOpen ? 'starting' : 'off');
  const [partial, setPartial] = useState('');
  const [line, setLine] = useState(null);
  const [micIssue, setMicIssue] = useState('');
  const [echo, setEcho] = useState('unknown');
  const [soundBlocked, setSoundBlocked] = useState(false);
  const [health, setHealth] = useState(null);
  const [session, setSession] = useState(null);
  const [meter, setMeter] = useState(null);
  const [muted, setMuted] = useState(false);
  const [quiet, setQuiet] = useState(false);
  const [connectedAt, setConnectedAt] = useState(null);
  const [deviceId, setDeviceId] = useState(preferredInput);
  const [micLabel, setMicLabel] = useState('');
  const selected = useRef(deviceId);
  const [error, setError] = useState('');
  const [cloudCall, setCloudCall] = useState(false);
  const [browserPrompt, setBrowserPrompt] = useState(false);
  const [ticketVisible, setTicketVisible] = useState(false);
  const [endedByNex, setEndedByNex] = useState(false);
  const active = useRef(null);

  const stop = useCallback((transition) => {
    // Release tracks and playback on the click, even if a visual transition
    // defers the next React commit to the following frame.
    active.current?.abort();
    active.current = null;
    const reset = () => {
      if (active.current) return;
      setPartial('');
      setLine(null);
      setMicIssue('');
      setSoundBlocked(false);
      setEcho('unknown');
      setTicketVisible(false);
      setSession(null);
      setMeter(null);
      setMuted(false);
      setQuiet(false);
      setConnectedAt(null);
      setCloudCall(false);
      setBrowserPrompt(false);
      setStatus('off');
    };
    if (typeof transition === 'function') transition(reset);
    else reset();
  }, []);

  useEffect(() => {
    const hidden = () => {
      const call = active.current;
      // A notification or permission panel can briefly obscure a mobile tab.
      // Suspend the mic on blur without disconnecting the conversation.
      if (!call) return;
      if (document.hidden) {
        if (!call.input) {
          if (!call.requestingMic) stop();
          return;
        }
        if (!call.input.muted) {
          call.input.setMuted(true);
          call.paused = true;
          setMuted(true);
        }
      } else {
        call.resume?.();
        if (call.paused) {
          call.paused = false;
          call.input.setMuted(false);
          setMuted(false);
        }
      }
    };
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', stop);
    return () => {
      active.current?.abort();
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', stop);
    };
  }, [stop]);

  const changeMic = async (id, label) => {
    const call = active.current;
    if (call && !call.input) throw new Error('Hãy đợi kết nối mic.');
    if (call && (selected.current !== id || call.sendText)) {
      label = await call.input.switchTo(id) || label;
      call.signal.throwIfAborted();
      call.meter?.attach('mic', call.input.stream);
      setEcho(echoSetting(call.input.stream.getAudioTracks()[0]));
      setMicIssue('');
    }
    selected.current = id;
    setDeviceId(id);
    setMicLabel(label);
    setError('');
    try { sessionStorage.setItem('nex-microphone', id); } catch { /* In-memory preference only. */ }
  };
  // Protect form entry from both microphone input and automatic resumption
  // on visibility change. Respect a mic the caller had already muted.
  const pauseForLogin = useCallback(() => {
    const call = active.current;
    if (!call?.input || (call.input.muted && !call.paused)) return;
    call.paused = false;
    call.input.setMuted(true);
    setMuted(true);
    return () => {
      if (active.current !== call || call.signal.aborted) return;
      if (document.hidden) call.paused = true;
      else {
        call.input.setMuted(false);
        setMuted(false);
      }
    };
  }, []);
  const toggleMute = () => {
    const input = active.current?.input;
    if (!input) return;
    input.setMuted(!input.muted);
    setMuted(input.muted);
  };

  const start = useCallback(async (realtime = false, browserApproved = false) => {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setEndedByNex(false);
    setHealth(null);
    setSession(controller.signal);
    const conversation = getContext();
    setTicketVisible(Boolean(conversation.time && conversation.date));
    const { signal } = controller;
    setError('');
    setStatus('starting');
    setBrowserPrompt(false);
    const player = new Audio();
    const playbackBlocked = () => {
      if (signal.aborted) return;
      player.muted = true;
      setQuiet(true);
      setSoundBlocked(true);
    };
    controller.resume = () => {
      controller.meter?.resume();
      if (player.srcObject && !player.muted && player.paused) player.play().catch(playbackBlocked);
    };
    controller.toggleSound = () => {
      player.muted = !player.muted;
      setSoundBlocked(false);
      setQuiet(player.muted);
      controller.resume();
    };
    const fail = message => {
      if (signal.aborted) return;
      setError(message);
      stop();
    };
    const stage = value => {
      if (signal.aborted) return;
      if (value === 'listening') setConnectedAt(time => time || Date.now());
      setStatus(value);
    };
    const setupInput = async (live = false) => {
      controller.requestingMic = true;
      const input = await openInput(signal, selected.current, live ? () => {
        if (!signal.aborted) setMicIssue('blocked');
      } : fail);
      if (document.hidden) await waitForPage(input, signal);
      signal.throwIfAborted();
      controller.requestingMic = false;
      controller.input = input;
      setMicLabel(input.stream.getAudioTracks()[0].label || '');
      setEcho(echoSetting(input.stream.getAudioTracks()[0]));
      return input;
    };
    const monitor = (input, context) => {
      const meter = createMeter(signal, context);
      meter.attach('mic', input.stream);
      controller.meter = meter;
      setMeter(meter);
      return meter;
    };
    try {
      const available = await getModes();
      signal.throwIfAborted();
      if (realtime && canTalk(available)) {
        setCloudCall(true);
        const input = await setupInput(true);
        controller.sendText = await openRealtime({
          signal, stage, transcript, fail, player, input, meter: monitor(input),
          onLine: setLine, onIssue: setMicIssue, onPlaybackBlocked: playbackBlocked,
          onHealth: report => { if (active.current === controller) setHealth(report); },
          prepare, selectSeats, beginTurn, readTopic, onContext: send => { controller.inform = send; },
          onEnd: () => {
            if (active.current !== controller || signal.aborted) return;
            setEndedByNex(true);
            stop();
          },
          context: conversation, preview: available.privateVoice, partial: setPartial,
          search: async (text, turn, period, genre) => {
            const result = await ask(text, { fromTool: true, signal: turn, period, genre });
            if (!turn.aborted) setTicketVisible(Boolean(result?.offers.length));
            return result;
          },
        });
        return;
      }
      if (!available.local && !browserApproved) {
        if (!window.SpeechRecognition && !window.webkitSpeechRecognition) {
          fail('Trình duyệt chưa hỗ trợ giọng nói. Bạn có thể nhập tin nhắn bên dưới.');
        } else {
          stop();
          setBrowserPrompt(true);
        }
        return;
      }
      const input = available.local ? await setupInput() : null;
      const { record, context } = input ? await localRecorder(signal, input) : {};
      signal.throwIfAborted();
      const meter = input ? monitor(input, context) : null;
      // The local fallback also watches for a new turn while its reply plays.
      let listening;
      while (!signal.aborted) {
        stage('listening');
        let text;
        if (record) {
          const samples = await (listening || record());
          listening = null;
          signal.throwIfAborted();
          setStatus('transcribing');
          try { text = (await transcribe(samples, signal)).text; }
          catch (error) {
            signal.throwIfAborted();
            if (error?.status === 429) throw error;
            setPartial('Mình chưa nghe rõ, bạn nói lại nhé.');
            continue;
          }
          if (!text?.trim()) continue;
          setPartial('');
        } else {
          text = await browserPhrase(signal, setPartial);
          setPartial('');
        }
        signal.throwIfAborted();
        if (!text) { fail('Chưa nghe rõ. Bạn thử lại hoặc nhập tin nhắn nhé.'); return; }
        // Process only an actual local/browser transcript. A cloud tool call cannot navigate.
        const command = handleCommand(text);
        if (command === 'mute' && input) {
          input.setMuted(true);
          controller.paused = false;
          setMuted(true);
          continue;
        }
        if (command === 'continue' && record) continue;
        if (command) { stop(); return; }
        setStatus('thinking');
        const reply = await ask(text, { narrate: Boolean(record), signal, spoken: true, inCall: Boolean(record) });
        signal.throwIfAborted();
        if (!reply || reply.waiting) continue;
        setTicketVisible(Boolean(!reply.replyOnly && reply.offers.length));
        setStatus('speaking');
        const sound = new AbortController();
        const interrupt = () => sound.abort();
        signal.addEventListener('abort', interrupt, { once: true });
        if (record) {
          listening = record(sound);
          listening.catch(() => {}); // aborted together with playback on hangup
        }
        try {
          meter?.followReply(reply.audio, player, sound.signal);
          if (reply.audio || !player.muted) await readReply(reply, sound.signal, player, Boolean(record));
        } finally {
          meter?.clear('speaker');
          signal.removeEventListener('abort', interrupt);
          sound.abort();
        }
        // Native recognition may send audio to a browser vendor. One intentional
        // activation per phrase. Only local sessions continue hands-free.
        if (!record) { if (!signal.aborted) stop(); return; }
      }
    } catch (cause) {
      fail(micError(cause));
    }
  }, [ask, stop, transcript, handleCommand, getContext, getModes, prepare, selectSeats, beginTurn, readTopic]);
  const inform = useCallback((text, announceHold = false) => active.current?.inform?.(text, announceHold), []);
  const source = cloudCall ? 'Nex AI · Âm thanh được xử lý trên đám mây' : !modes ? 'Đang kiểm tra giọng nói…'
    : modes.local ? 'Giọng nói AI · Xử lý trên máy chủ của rạp' : 'Mic dùng dịch vụ giọng nói của trình duyệt';
  return {
    start, stop, status, partial, line, micIssue, echo, soundBlocked, health, modes, error, source, browserPrompt, cloudCall,
    session, meter, muted, toggleMute, pauseForLogin, inform, connectedAt, deviceId, micLabel, changeMic, quiet,
    toggleSound: () => active.current?.toggleSound(),
    sendText: (text, correcting) => active.current?.sendText?.(text, correcting),
    endedByNex, ticketVisible, liveAvailable: canTalk(modes), clearError: () => { setError(''); setEndedByNex(false); },
  };
};

export default useVoiceSession;
