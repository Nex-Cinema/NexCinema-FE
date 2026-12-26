import { connectCall, getMyAccountSummary, getMyBookings, listMovies } from '../../api/assistantApi';
import { isCustomer } from '../../api/authApi';
import { captureMicrophone } from './microphone';
import { answerTool, carryConversation, ticketFacts } from './dialogue';
import { callCaptions } from './captions';
import { callHealth } from './health';
import { genreFocus, focusedReply, matchesGenre, mismatchedUpdate, namesWrongFilm } from './genreFocus';
import { possibleEcho, recognize } from './recognition';

export { answerTool };

// The model decides whether this is a farewell. These are vetoes for the
// common cases where a mistaken hang-up would be especially disruptive.
const keepListening = words => {
  const phrase = words.toLowerCase().normalize('NFC');
  const text = phrase.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, ' ').trim();
  // Require an actual goodbye as well as a contextual model decision.
  const farewell = /\b(tam biet|bye|goodbye|see you|hen gap lai|chao nhe|chao nha|minh (di|ve) day|thoi (nha|nhe)|(?:tat|ngat|cup|gac|dung|ket thuc) (?:may|call|cuoc (?:goi|tro chuyen))|hang up|end (the )?call)\b/.test(text);
  return !farewell || /[?？]|(?:^|[\s,])(?:đừng|chờ|đợi|từ từ)(?=[\s,.!]|$)/u.test(phrase)
    || /\b(khoan|tu tu|doi (mot|minh|ti|ty|chut|xiu)|cho (?:minh |toi )?(ti|ty|chut|xiu|mot chut|mot luc|nghi)|chua|khong (muon|duoc|can|tat|cup|gac|ngat|ket thuc)|dung (tat|cup|gac|ngat|ket thuc)|noi tiep|con mot|hoi them|giu may|giu duong day|tat (mic|micro|mi cro|loa|tieng)|vi du|loi thoai|trong phim|neu minh noi|sao lai|tai sao|hold on|wait|don t)\b/.test(text)
    || /^(a lo|alo|hello|chao|xin chao|chao ban|cam on|thanks|thank you|ok|okay|u|vang|da|uh|a|o|um|umh|duoc roi)( (minh|ban|nex|ai|nhe|nha|a|nhieu|lam|roi|da|cam on))*$/.test(text);
};

// Audio runs in both directions for the entire call. The WebRTC service handles
// barge-in and truncation of unheard output. This channel only coordinates UI,
// captions, context and scoped ticket actions.
export const openRealtime = async ({
  signal, stage, transcript, search, prepare, selectSeats, beginTurn, readTopic, onContext, onEnd, fail, player, input, meter, context, preview, partial = () => {},
  onLine = () => {}, onHealth, onIssue, onPlaybackBlocked,
}) => {
  const stream = input?.stream || await captureMicrophone(signal);
  signal.throwIfAborted();
  const peer = new RTCPeerConnection();
  const channel = peer.createDataChannel('oai-events');
  const handled = new Set();
  let lookup;
  let welcome;
  let reconnect;
  let started = false;
  let talking = false;
  const health = callHealth({ signal, peer, input, meter, onHealth, onIssue });
  let credentials;
  let turn;
  let utterance;
  const publish = () => {
    if (!utterance?.admitted || !utterance.result || utterance.saved || utterance.silent) return;
    utterance.saved = true;
    const { text, uncertain } = utterance.result;
    transcript('user', text, true, { turn, uncertain });
  };
  const admit = () => {
    if (!utterance) return;
    utterance.admitted = true;
    publish();
  };
  const audio = callCaptions(partial, (role, text) => {
    transcript(role, text, true, { turn });
    onLine({ state: 'said', text });
  });
  const interrupted = new Set();
  let spoken = '';
  let awaitingResult = false;
  let focusResponse;
  let focusNumber = 0;
  let lastResponse;
  let generating = false;
  let listening = false;
  let program = [];
  let inputTurn;
  let proof;
  let finishTranscript;
  const send = event => {
    if (!signal.aborted && channel.readyState === 'open') channel.send(JSON.stringify(event));
  };
  let ending;
  // A tool request is provisional. Publishing success before the last audio
  // packet makes the next model turn believe that the caller has gone away.
  const reportEnd = (callId, completed) => {
    const result = completed ? { ending: true } : {
      ending: false, status: 'connected', message: 'Cuộc gọi vẫn đang kết nối. Tiếp tục nghe và đáp yêu cầu mới nhất.',
    };
    send({ type: 'conversation.item.create', item: {
      type: 'function_call_output', call_id: callId, output: JSON.stringify(result),
    } });
  };
  const cancelEnding = () => {
    if (!ending) return;
    clearTimeout(ending.timer);
    reportEnd(ending.callId, false);
    ending = undefined;
  };
  const finishAfterPlayback = () => {
    if (!ending || ending.timer || audio.playing || audio.has(ending.responseId) || talking || signal.aborted) return;
    // Leave a small window for the last audio packet to play and for
    // "khoan, còn một chuyện nữa" to interrupt a sign-off.
    const pending = ending;
    pending.timer = window.setTimeout(() => {
      if (ending !== pending) return;
      if (talking || audio.playing || signal.aborted || reconnect || globalThis.document?.hidden) return cancelEnding();
      ending = undefined;
      reportEnd(pending.callId, true);
      health.finishAs('nex');
      onEnd?.();
    }, 450);
  };
  // Only a real speech event can start a voice confirmation. UI context,
  // messages typed into the call, and model arguments cannot create one.
  const forgetSpeech = () => {
    finishTranscript?.('');
    finishTranscript = undefined;
    proof = undefined;
    inputTurn = undefined;
    utterance = undefined;
  };

  const cancelLookup = () => {
    clearTimeout(welcome);
    lookup?.abort();
    lookup = undefined;
  };
  const interrupt = () => {
    focusResponse?.finishUpdate?.([]);
    focusResponse = undefined;
    cancelEnding();
    forgetSpeech();
    cancelLookup();
    if (lastResponse) interrupted.add(lastResponse);
    lastResponse = undefined;
    if (audio.playing) health.mark('cuts');
    if (audio.active) interrupted.add(audio.active);
    if (interrupted.size > 100) interrupted.delete(interrupted.values().next().value);
    awaitingResult = false;
    audio.clear();
  };
  // Never place a screen update between the caller's words and the answer.
  // Coalesce superseded seat/clock snapshots while the model is responding.
  let nextContext;
  const flushContext = () => {
    if (!nextContext) return;
    send({ type: 'conversation.item.create', item: {
      type: 'message', role: 'user', content: [{ type: 'input_text', text: nextContext }],
    } });
    nextContext = undefined;
  };
  const show = status => {
    if (signal.aborted || reconnect) return;
    listening = status === 'listening';
    if (listening && !talking && !lookup && !generating && !audio.playing) flushContext();
    stage(status);
  };
  const lost = () => {
    health.finishAs('network');
    if (!signal.aborted) fail('Mạng bị gián đoạn. Bạn gọi lại để nói tiếp nhé.');
  };
  const timer = window.setTimeout(() => {
    health.finishAs('failed');
    fail('Mất nhiều thời gian để kết nối. Bạn thử gọi lại nhé.');
  }, 22000);
  const leave = () => health.finishAs('page');
  globalThis.window.addEventListener?.('pagehide', leave, true);
  signal.addEventListener('abort', () => {
    globalThis.window.removeEventListener?.('pagehide', leave, true);
    interrupt();
    clearTimeout(timer);
    clearTimeout(reconnect);
    channel.close();
    peer.close();
    player.pause();
    player.srcObject = null;
  }, { once: true });
  const sender = peer.addTrack(stream.getAudioTracks()[0], stream);
  input?.useSink(next => sender.replaceTrack(next.getAudioTracks()[0]));
  input?.onReset?.(kind => {
    health.resetInput(kind);
    // On mobile a track can end before the final VAD event arrives. A
    // deliberate mic change or mute discards the incomplete turn.
    if (signal.aborted || !talking) return;
    send({ type: 'input_audio_buffer.clear' });
    talking = false;
    forgetSpeech();
    onLine(null);
    show('listening');
  });
  peer.ontrack = event => {
    if (signal.aborted) return;
    player.srcObject = event.streams[0] || new MediaStream([event.track]);
    meter?.attach('speaker', player.srcObject);
    player.play().catch(() => {
      if (signal.aborted) return;
      health.mark('errors');
      if (onPlaybackBlocked) return onPlaybackBlocked();
      health.finishAs('audio');
      fail('Trình duyệt đã chặn âm thanh cuộc gọi.');
    });
  };
  peer.onconnectionstatechange = () => {
    if (signal.aborted) return;
    if (['failed', 'closed'].includes(peer.connectionState)) lost();
    else if (peer.connectionState === 'disconnected' && !reconnect) {
      // A Wi-Fi handover may transiently disconnect even if ICE recovers.
      cancelEnding();
      health.mark('reconnects');
      reconnect = window.setTimeout(lost, 15000);
      stage('reconnecting');
    } else if (peer.connectionState === 'connected' && reconnect) {
      clearTimeout(reconnect);
      reconnect = undefined;
      show(audio.playing ? 'speaking' : awaitingResult ? 'searching' : 'listening');
    }
  };
  channel.onopen = () => {
    if (signal.aborted) return;
    clearTimeout(timer);
    health.start(credentials);
    show('listening');
    carryConversation(send, context);
    // Manual actions update the next turn. An acknowledged hold may also
    // get one spoken receipt, only on an idle, audible call. Never queue it.
    onContext?.((text, announceHold) => {
      if (signal.aborted || channel.readyState !== 'open') return;
      nextContext = text;
      if (!listening || talking || generating || lookup || awaitingResult || audio.playing || reconnect) return;
      flushContext();
      if (!announceHold || globalThis.document?.hidden || input?.muted || player.muted) return;
      generating = true;
      send({ type: 'response.create', response: {
        tool_choice: 'none',
        instructions: 'Bạn là Nex AI. Rạp vừa xác nhận giữ ghế. Báo tin vui bằng một câu tiếng Việt tự nhiên, tối đa 14 từ. Chỉ nói đã giữ ghế tạm thời cho bạn ấy, có thể nhắc tên ghế. Không nói đã mua vé, không mời thanh toán. Rồi dừng.',
      } });
    });
    // Let the caller speak first. Never send a welcome over a caller or start
    // a ticket search just because the connection became ready.
    welcome = window.setTimeout(() => {
      if (started || signal.aborted || talking || audio.playing || player.muted || input?.muted) return;
      send({ type: 'response.create', response: {
        tool_choice: 'none',
        instructions: 'Bạn là Nex AI vừa nhấc máy. Chào thân mật bằng tiếng Việt trong một câu rất ngắn, giọng ấm, để người bên kia biết bạn đang nghe. Rồi im lặng. Không hỏi, không nhắc rạp, phim, vé, giá, lịch sử hay chức năng.',
      } });
    }, 650);
  };
  // An error event does not imply closure. Only a closed data channel or a
  // failed peer is terminal. A single late cancellation must never end a call.
  channel.onclose = lost;
  channel.onerror = () => { if (channel.readyState === 'closed') lost(); };

  const stopUpdate = current => {
    if (!current?.finishUpdate) return;
    const id = current.update;
    interrupted.add(id);
    send({ type: 'response.cancel', response_id: id });
    if (audio.active === id || audio.has(id)) send({ type: 'output_audio_buffer.clear' });
    audio.stop(id, false);
    current.finishUpdate([]);
  };

  // When a trusted, unambiguous correction contradicts the current topic,
  // keep the peer and microphone live, but retire the obsolete output. Do
  // not wait for a transcript on ordinary turns or authorize any action.
  const redirect = async (focus, voice) => {
    const screen = voice && readTopic?.();
    const canUpdate = voice && focus.tickets && lastResponse && generating &&
      (audio.isUpdate(lastResponse) || (!audio.has(lastResponse) && !audio.playing));
    const update = canUpdate && !mismatchedUpdate(focus, utterance.reply, screen) ? lastResponse : undefined;
    const line = update ? utterance.reply || '' : '';
    if (voice) {
      utterance.silent = false;
      admit();
    }
    if (update) {
      // Keep only a short acknowledgement. Its tool arguments will never
      // run. Invalidate the old selection and start the new read right now.
      cancelEnding();
      cancelLookup();
      forgetSpeech();
    } else {
      if (generating) send({ type: 'response.cancel' });
      if (audio.playing || generating) send({ type: 'output_audio_buffer.clear' });
      interrupt();
      generating = false;
    }
    nextContext = undefined;
    health.mark('redirects');
    const current = { key: String(++focusNumber), voice, update, line, screen, focus };
    focusResponse = current;
    const request = new AbortController();
    lookup = request;
    awaitingResult = true;
    if (!audio.playing) show(focus.tickets ? 'searching' : 'thinking');
    // Start the lookup alongside the spoken update. Only one response can
    // write to the conversation at a time, even with separate scoped input.
    const updateDone = update && new Promise(resolve => {
      const limit = window.setTimeout(() => stopUpdate(current), 1800);
      current.finishUpdate = calls => {
        clearTimeout(limit);
        current.finishUpdate = undefined;
        resolve(calls);
      };
    });
    let result;
    if (focus.tickets) {
      try {
        result = await search(focus.query, request.signal, undefined, focus.genre);
      } catch { /* Respond without claiming availability. */ }
    }
    const updates = updateDone ? await updateDone : [];
    if (request.signal.aborted || signal.aborted || focusResponse !== current) return;
    lookup = undefined;
    for (const call of updates) {
      if (!call.call_id || handled.has(call.call_id)) continue;
      handled.add(call.call_id);
      const output = call.name === 'find_tickets' && result ? ticketFacts(result) : { status: 'superseded' };
      send({ type: 'conversation.item.create', item: {
        type: 'function_call_output', call_id: call.call_id, output: JSON.stringify(output),
      } });
    }
    // A new seat map will normally publish its own snapshot. With no
    // matches, explicitly retire the previous one for follow-up questions.
    if (focus.tickets && !result?.offers.length) {
      nextContext = 'Cập nhật màn hình. Đã bỏ lựa chọn cũ. Đang tìm ' + focus.query.toLowerCase() + ', chưa chọn suất hay ghế.';
    }
    current.reply = focusedReply(focus, result, current.key);
    generating = true;
    send({ type: 'response.create', response: current.reply });
  };

  const runTools = async (calls, responseId) => {
    // The same response can contain a spoken update. Keep its audio playing
    // and launch the read as soon as the tool call has been completed.
    cancelLookup();
    const turn = new AbortController();
    lookup = turn;
    const silent = calls.some(call => call.name === 'wait_for_user');
    if (silent) {
      health.mark('waits');
      if (utterance) utterance.silent = true;
    } else {
      admit();
      health.mark('tools');
    }
    const evidence = proof;
    proof = undefined;
    const finalWords = () => evidence?.words || (evidence && new Promise(resolve => {
      const timeout = window.setTimeout(() => resolve(''), 2200);
      evidence.wordsReady.then(words => { clearTimeout(timeout); resolve(words); });
    }));
    const end = calls.length === 1 && calls[0].name === 'end_call';
    if (end) {
      const call = calls[0];
      handled.add(call.call_id);
      const words = await finalWords();
      if (signal.aborted) return;
      if (turn.signal.aborted) return reportEnd(call.call_id, false);
      // The model makes the contextual call. Never disconnect on a stray
      // tool result, a background pause, or while the user is speaking.
      const accept = Boolean(onEnd && words?.trim() && !globalThis.document?.hidden && !talking && !reconnect
        && /^\s*\{\s*\}\s*$/.test(call.arguments) && !keepListening(words));
      lookup = undefined;
      awaitingResult = false;
      if (accept) {
        ending = { responseId, callId: call.call_id };
        finishAfterPlayback();
      } else reportEnd(call.call_id, false);
      if (!audio.playing) show('listening');
      return;
    }
    const request = prepare && (async (choice, intent) => {
      if (intent !== 'hold' || !evidence?.snapshot || choice !== 'selected') return prepare(choice, 'review');
      const heard = await finalWords();
      if (turn.signal.aborted || signal.aborted) return { status: 'busy' };
      const current = () => !turn.signal.aborted && !signal.aborted && !input?.muted && !globalThis.document?.hidden && !reconnect;
      if (!heard || !current()) return prepare(choice, 'review');
      return prepare(choice, 'hold', { ...evidence.snapshot, heard, signal: turn.signal, current });
    });
    awaitingResult = !silent;
    if (!silent && !audio.playing) show(['prepare_booking', 'select_seats', 'get_my_bookings', 'get_my_account_summary'].includes(calls[0]?.name) ? 'thinking' : 'searching');
    const personal = !preview && typeof globalThis.localStorage !== 'undefined' && isCustomer() ? {
      bookings: params => getMyBookings(params, turn.signal),
      summary: () => getMyAccountSummary(turn.signal),
    } : undefined;
    for (const call of calls) {
      if (signal.aborted || turn.signal.aborted || handled.has(call.call_id)) continue;
      handled.add(call.call_id);
      let output;
      try {
        output = silent ? { waiting: true } : await answerTool(call,
          (text, period) => search(text, turn.signal, period), day => listMovies(day, turn.signal), spoken,
          calls.length === 1 ? request : undefined,
          calls.length === 1 && selectSeats ? (action, labels) => selectSeats(action, labels, turn.signal) : undefined,
          personal);
      } catch {
        output = { error: 'Chưa kiểm tra được dữ liệu rạp. Không suy đoán suất chiếu.' };
      }
      if (signal.aborted || turn.signal.aborted) return;
      if (Array.isArray(output?.movies)) {
        program = output.movies.map(({ title, genres }) => ({ title, genres }));
        if (utterance?.focus) {
          const genre = utterance.focus.genre;
          const movies = output.movies.filter(movie => matchesGenre(movie.genres, genre));
          output = { ...output, movies, count: movies.length, genre };
        }
      }
      send({ type: 'conversation.item.create', item: {
        type: 'function_call_output', call_id: call.call_id, output: JSON.stringify(output),
      } });
    }
    if (signal.aborted || turn.signal.aborted) return;
    lookup = undefined;
    if (silent) {
      audio.clear();
      onLine({ state: 'waiting' });
      show('listening');
      return;
    }
    send({ type: 'response.create', response: { tool_choice: 'none' } });
  };

  channel.onmessage = async ({ data }) => {
    if (signal.aborted) return;
    let event;
    try { event = JSON.parse(data); } catch { return; }
    if (typeof event?.type !== 'string') return;
    const id = event.response_id ?? event.response?.id ?? lastResponse ?? '';
    // A native response can be announced *after* the final transcript.
    // A late scoped answer may also arrive after a new interruption. Only
    // its own metadata token may claim the replacement audio on this turn.
    if (event.type === 'response.created') {
      const key = event.response?.metadata?.nex_focus;
      if ((key && key !== focusResponse?.key) || (!key && focusResponse?.voice)) {
        interrupted.add(id);
        send({ type: 'response.cancel', response_id: id });
        return;
      }
      if (focusResponse) focusResponse.id = id;
    }
    if (focusResponse?.voice && focusResponse.id !== id && focusResponse.update !== id &&
      (event.type.startsWith('response.') || event.type.startsWith('output_audio_buffer.'))) return;
    if (interrupted.has(id) && (event.type.startsWith('response.') || event.type.startsWith('output_audio_buffer.'))) return;
    // ASR sometimes beats the first message by a few milliseconds. An
    // update can continue, but never let an old answer take its place.
    if (focusResponse?.finishUpdate && focusResponse.update === id) {
      const pending = focusResponse;
      if (event.type === 'response.output_audio_transcript.delta' || event.type === 'response.output_audio_transcript.done') {
        pending.line = event.transcript ?? (pending.line + (event.delta || ''));
      }
      if ((event.type === 'response.output_item.added' && event.item?.type === 'message' && event.item.phase !== 'commentary')
        || (event.type === 'output_audio_buffer.started' && !audio.isUpdate(id))
        || mismatchedUpdate(pending.focus, pending.line, pending.screen)) {
        stopUpdate(pending);
        return;
      }
    }
    switch (event.type) {
      case 'input_audio_buffer.speech_started': {
        if (talking && inputTurn && inputTurn === event.item_id) break;
        const playback = !player.muted && !player.paused && audio.audible;
        if (playback) health.mark('overlaps');
        started = talking = true;
        interrupt();
        health.mark('starts');
        turn = {};
        utterance = { start: event.audio_start_ms, clock: Date.now(), playback };
        inputTurn = event.item_id;
        onLine({ state: 'hearing' });
        spoken = '';
        if (inputTurn && !input?.muted && !globalThis.document?.hidden) {
          const snapshot = beginTurn?.();
          proof = {
            snapshot, wordsReady: new Promise(resolve => { finishTranscript = resolve; }),
          };
        }
        // This screen snapshot precedes the committed audio item.
        flushContext();
        generating = false;
        show('listening');
        break;
      }
      case 'input_audio_buffer.speech_stopped':
        if (inputTurn && event.item_id && inputTurn !== event.item_id) break;
        health.mark('stops');
        if (utterance) {
          const duration = event.audio_end_ms - utterance.start;
          utterance.duration = duration > 0 ? duration : Date.now() - utterance.clock;
          if (!utterance.result) onLine({ state: 'received' });
        }
        started = true;
        clearTimeout(welcome);
        talking = false;
        show('thinking');
        break;
      case 'response.created':
        lastResponse = event.response?.id;
        generating = true;
        break;
      case 'response.output_item.added':
        if (!talking) audio.message(id, event.item);
        break;
      case 'output_audio_buffer.started':
        if (talking) break;
        if (ending?.responseId === id) {
          clearTimeout(ending.timer);
          ending.timer = undefined;
        }
        if (!audio.start(id)) break;
        health.mark('replies');
        if (utterance) utterance.answered = true;
        admit();
        onLine({ state: 'playing' });
        if (!lookup) awaitingResult = false;
        show('speaking');
        break;
      case 'output_audio_buffer.cleared':
      case 'output_audio_buffer.stopped':
        if (audio.stop(id, event.type === 'output_audio_buffer.stopped' && !talking)) {
          if (event.type === 'output_audio_buffer.cleared') onLine(null);
          show(awaitingResult ? 'searching' : 'listening');
        }
        if (ending?.responseId === id) {
          if (event.type === 'output_audio_buffer.cleared') cancelEnding();
          else finishAfterPlayback();
        }
        break;
      case 'conversation.item.input_audio_transcription.failed':
      case 'conversation.item.input_audio_transcription.completed': {
        // Recognition is asynchronous, sometimes even later than playback.
        // Never let an old, duplicated or unpaired result authorize an action.
        if (!utterance || !inputTurn || event.item_id !== inputTurn || utterance.done) {
          health.mark('late');
          break;
        }
        utterance.done = true;
        if (utterance.answered) health.mark('late');
        const result = event.type.endsWith('.completed') && recognize(event, utterance.duration);
        const echo = possibleEcho(result?.text, utterance.playback);
        if (echo) health.mark('similar');
        const trusted = result && !result.uncertain && !echo ? result.text : '';
        if (finishTranscript) {
          if (proof) proof.words = trusted;
          finishTranscript(trusted);
          finishTranscript = undefined;
        }
        if (trusted) health.mark('recognized');
        else health.mark('unclear');
        const focus = trusted && !talking && !input?.muted && !globalThis.document?.hidden
          && genreFocus(trusted, readTopic?.());
        if (focus) {
          utterance.result = result;
          utterance.focus = focus;
          // A conflicting screen needs new verified seat data. In casual
          // chat, leave a relevant native reply completely uninterrupted.
          if (focus.tickets || utterance.silent || namesWrongFilm(focus, utterance.reply, program)) {
            if (!utterance.answered) onLine({ state: 'heard', ...result });
            await redirect(focus, true);
            break;
          }
        }
        if (utterance.silent) break;
        if (echo) {
          if (!utterance.answered) onLine({ state: 'echo' });
          break;
        }
        utterance.result = result;
        // All free-form speech, uncertain recognition and questions stay
        // with the native voice model and its original audio.
        if (!utterance.answered && !audio.playing) {
          onLine(result ? { state: 'heard', ...result } : { state: 'unclear' });
        }
        publish();
        break;
      }
      case 'response.output_audio_transcript.delta':
      case 'response.output_audio_transcript.done':
        if (!talking && utterance && (program.length || audio.isUpdate(id))) {
          utterance.reply = event.transcript ?? ((utterance.reply || '') + (event.delta || ''));
          if (namesWrongFilm(utterance.focus, utterance.reply, program)) {
            await redirect(utterance.focus, true);
            break;
          }
        }
        if (!talking) audio.append(id, event);
        break;
      case 'response.done': {
        if (focusResponse?.update === id) {
          generating = false;
          focusResponse.finishUpdate?.(event.response.output?.filter(item => item.type === 'function_call') || []);
          break;
        }
        if (focusResponse?.id === id) focusResponse = undefined;
        if (!lastResponse || event.response?.id === lastResponse) generating = false;
        if (talking) break;
        if (event.response?.status !== 'completed') {
          if (id) interrupted.add(id);
          audio.stop(id, false);
          if (event.response?.status === 'failed') {
            health.mark('errors');
            onLine({ state: 'failed' });
          } else if (!audio.playing) onLine(null);
          awaitingResult = false;
          if (!audio.playing && !lookup) show('listening');
          break;
        }
        const calls = event.response.output?.filter(item =>
          item.type === 'function_call' && item.call_id && !handled.has(item.call_id)) || [];
        if (utterance?.focus && calls.some(call => call.name !== 'list_movies')) {
          // A clear topic correction in conversation cannot move seats,
          // change the ticket, hang up, or be swallowed as silence.
          await redirect(utterance.focus, true);
          break;
        }
        if (calls.length) await runTools(calls, id);
        else {
          proof = undefined;
          if (event.response.output?.some(item => item.type === 'message')) admit();
        }
        if (!calls.length && !audio.playing && !audio.has(id) && !lookup) {
          awaitingResult = false;
          show('listening');
        }
        break;
      }
      case 'error':
        if (event.error?.code === 'session_expired') {
          health.finishAs('expired');
          fail('Đã hết thời gian của phiên gọi. Gọi lại để tiếp tục cuộc trò chuyện nhé.');
          break;
        }
        if (event.error?.code === 'response_cancel_not_active') break;
        if (event.error?.code === 'conversation_already_has_active_response') {
          // A server-VAD response raced a correction. Its targeted cancel
          // precedes this single retry on the ordered data channel.
          if (!focusResponse?.reply || focusResponse.id) break;
          if (!focusResponse.retried) {
            focusResponse.retried = true;
            send({ type: 'response.create', response: focusResponse.reply });
            break;
          }
        }
        health.mark('errors');
        if (!audio.playing && !lookup) {
          focusResponse = undefined;
          onLine({ state: 'failed' });
          generating = false;
          awaitingResult = false;
          show('listening');
        }
        break;
    }
  };
  const offer = await peer.createOffer();
  signal.throwIfAborted();
  await peer.setLocalDescription(offer);
  const answer = await connectCall(offer.sdp, signal, preview);
  signal.throwIfAborted();
  credentials = answer.health;
  await peer.setRemoteDescription({ type: 'answer', sdp: answer.sdp });
  // A typed message is another turn on the same call. Avoid a second request
  // to the text service and keep the caller's microphone and call context.
  return (text, correcting = false) => {
    if (signal.aborted || channel.readyState !== 'open' || talking || reconnect) return false;
    if (generating) send({ type: 'response.cancel' });
    if (audio.playing) send({ type: 'output_audio_buffer.clear' });
    interrupt();
    generating = false;
    started = true;
    spoken = text;
    turn = {};
    if (correcting) health.mark('corrections');
    onLine({ state: 'typed', text });
    beginTurn?.(); // Refresh the cinema clock, without granting permission to reserve.
    flushContext();
    if (!correcting) proof = { words: text };
    const words = correcting ? 'Mình xin sửa câu vừa nói. Ý mình là ' + text : text;
    send({ type: 'conversation.item.create', item: {
      type: 'message', role: 'user', content: [{ type: 'input_text', text: words }],
    } });
    transcript('user', text, false, { turn, correcting });
    show('thinking');
    const focus = genreFocus(text, readTopic?.());
    if (focus) void redirect(focus, false);
    else send({ type: 'response.create' });
    return true;
  };
};
