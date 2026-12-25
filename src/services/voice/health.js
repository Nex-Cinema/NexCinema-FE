import { echoSetting } from './microphone';
import { reportCallHealth } from '../../api/assistantApi';

// Only sample counters leave the browser. Never serialize WebRTC stats,
// device labels, events, message text or the audio buffers themselves.
export function inputSample(stats, previous, samples) {
  let packets, energy, duration, level;
  stats?.forEach(row => {
    if (row.kind !== 'audio' && row.mediaType !== 'audio') return;
    if (row.type === 'outbound-rtp') packets = row.packetsSent;
    if (row.type === 'media-source') {
      energy = row.totalAudioEnergy;
      duration = row.totalSamplesDuration;
      level = row.audioLevel;
    }
  });
  if (duration > previous?.duration && energy >= previous?.energy) {
    level = Math.sqrt((energy - previous.energy) / (duration - previous.duration));
  }
  if (samples?.length) {
    let sum = 0;
    for (const value of samples) sum += value * value;
    level = Math.max(level || 0, Math.sqrt(sum / samples.length));
  }
  const sent = Number.isFinite(packets) && Number.isFinite(previous?.packets)
    ? packets > previous.packets : undefined;
  return { packets, energy, duration, level, sent };
}

export const callHealth = ({ signal, peer, input, meter, onIssue, onHealth, report = reportCallHealth }) => {
  const metrics = {
    overlaps: 0, similar: 0, samples: 0, sound: 0, sent: 0, stalled: 0, blocked: 0, reopened: 0, background: 0, reconnects: 0,
    starts: 0, stops: 0, recognized: 0, unclear: 0, late: 0, waits: 0, tools: 0,
    replies: 0, cuts: 0, errors: 0, corrections: 0, redirects: 0, lastDelayMs: 0,
  };
  const device = /android/i.test(globalThis.navigator?.userAgent || '') ? 'android' : 'other';
  const start = Date.now();
  let health, previous, pending, issue = '', stalled = 0, unheard = 0;
  let lastSound, echo = 'unknown';
  let speaking = false, stoppedAt, lastSpeech = start, lastReport, timer, reason = 'user';
  const update = state => {
    if (!health?.key) return;
    lastReport = Date.now();
    const seconds = Math.min(65535, Math.max(0, Math.floor((lastReport - start) / 1000)));
    if (!signal.aborted) echo = echoSetting(input?.stream?.getAudioTracks()[0]);
    const snapshot = { state, seconds, echo, metrics: { ...metrics } };
    onHealth?.({ ...snapshot, code: health.code });
    report({ ...snapshot, device, key: health.key }).catch(() => {});
  };
  const warn = value => {
    if (value === issue || signal.aborted) return;
    issue = value;
    onIssue?.(value);
  };
  const reset = () => {
    previous = undefined;
    stalled = unheard = 0;
    lastSpeech = Date.now();
    warn('');
  };
  const hidden = () => {
    if (globalThis.document?.hidden) {
      metrics.background++;
      update('hidden');
    }
    reset();
  };
  const sample = async () => {
    if (signal.aborted || pending) return;
    if (Date.now() - lastReport >= 20000) update('live');
    const source = input?.stream?.getAudioTracks()[0];
    if (input?.muted || globalThis.document?.hidden || peer.connectionState !== 'connected') return reset();
    if (source && (source.readyState === 'ended' || source.muted)) {
      if (issue !== 'blocked') metrics.blocked++;
      warn('blocked');
      return;
    }
    pending = true;
    let stats;
    try { stats = await peer.getStats?.(); } catch { /* Some mobile browsers omit getStats. */ }
    pending = false;
    if (signal.aborted || input?.muted || globalThis.document?.hidden || source !== input?.stream?.getAudioTracks()[0]) return;
    const reading = inputSample(stats, previous, meter?.read('mic'));
    previous = reading;
    metrics.samples++;
    if (reading.sent) metrics.sent++;
    if (reading.level > 0.002) metrics.sound++;
    // DTX can stop packets during silence. Only flag stalled transport when
    // the microphone actually has a signal across multiple samples.
    stalled = reading.sent === false && reading.level > 0.004 ? stalled + 1 : 0;
    if (stalled === 3) metrics.stalled++;
    if (reading.level > 0.009 && !speaking) {
      if (Date.now() - lastSound > 3000) unheard = 0;
      unheard++;
      lastSound = Date.now();
    } else if (speaking) unheard = 0;
    if (Date.now() - lastSound > 8000 && issue === 'unheard') {
      unheard = 0;
      warn('');
    }
    if (stalled >= 3) warn('stalled');
    else if (unheard >= 4 && Date.now() - lastSpeech >= 5000) warn('unheard');
    else if (issue !== 'unheard') warn('');
  };
  signal.addEventListener('abort', () => {
    clearInterval(timer);
    globalThis.document?.removeEventListener?.('visibilitychange', hidden);
    update(reason);
  }, { once: true });
  return {
    start(credentials) {
      if (signal.aborted || timer !== undefined) return;
      health = credentials;
      update('connected');
      globalThis.document?.addEventListener?.('visibilitychange', hidden);
      timer = setInterval(sample, 1000);
    },
    mark(key) {
      if (signal.aborted || !Object.hasOwn(metrics, key)) return;
      metrics[key]++;
      if (key === 'starts') {
        speaking = true;
        stoppedAt = undefined;
        reset();
      }
      if (key === 'stops') {
        speaking = false;
        lastSpeech = stoppedAt = Date.now();
      }
      if (key === 'replies' && stoppedAt) {
        metrics.lastDelayMs = Math.max(0, Math.min(65535, Date.now() - stoppedAt));
        stoppedAt = undefined;
      }
    },
    resetInput(kind) {
      if (signal.aborted) return;
      speaking = false;
      if (kind === 'lost') {
        if (issue !== 'blocked') metrics.blocked++;
        warn('blocked');
        return;
      }
      if (kind === 'switch') {
        metrics.reopened++;
        echo = echoSetting(input?.stream?.getAudioTracks()[0]);
      }
      reset();
    },
    finishAs(value) { reason = value; },
    sample,
  };
};
