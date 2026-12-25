export const stopStream = stream => stream?.getTracks().forEach(track => track.stop());

export const micError = (error) => {
  if (error?.name === 'NotAllowedError') return 'Bạn chưa cho phép dùng mic. Hãy kiểm tra quyền trong trình duyệt hoặc nhập tin nhắn.';
  if (['NotFoundError', 'OverconstrainedError'].includes(error?.name)) return 'Không tìm thấy mic đã chọn. Hãy chọn mic khác hoặc dùng mic mặc định.';
  if (error?.name === 'NotReadableError') return 'Mic đang được dùng hoặc không phản hồi. Hãy thử lại.';
  return error?.message?.match(/[À-ỹ]/) ? error.message : 'Mic chưa sẵn sàng. Hãy thử lại hoặc nhập tin nhắn.';
};

export const captureMicrophone = async (signal, deviceId = '') => {
  signal.throwIfAborted();
  if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext) {
    throw new Error('Mic cần kết nối HTTPS hoặc localhost. Bạn vẫn có thể nhập tin nhắn.');
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      autoGainControl: true, echoCancellation: true, noiseSuppression: true, channelCount: 1,
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
    },
  });
  // A permission prompt can outlive the screen which requested it.
  if (signal.aborted) stopStream(stream);
  signal.throwIfAborted();
  signal.addEventListener('abort', () => stopStream(stream), { once: true });
  const track = stream.getAudioTracks()[0];
  if (echoSetting(track) === 'off' && track?.applyConstraints) {
    // A best-effort retry on this same track preserves hardware selection.
    // Unsupported echo cancellation must not cost the user a working mic.
    try {
      await track.applyConstraints({ ...track.getConstraints?.(), echoCancellation: { exact: true } });
    } catch { /* The picker will show the actual setting and headset tip. */ }
  }
  signal.throwIfAborted();
  return stream;
};

// Each track gets its own lifetime. While a replacement is being negotiated,
// both tracks follow mute and hangup. The old track survives a failed switch.
export const openInput = async (signal, deviceId, onLost) => {
  let current;
  let pending;
  let muted = false;
  let sink;
  let reset;
  const lost = () => {
    reset?.('lost');
    onLost('Mic đã ngắt kết nối. Hãy chọn mic khác để gọi lại.');
  };
  const release = device => {
    if (device?.track) device.track.onended = null;
    device?.controller.abort();
  };
  signal.addEventListener('abort', () => {
    release(current);
    release(pending);
  }, { once: true });
  const switchTo = async id => {
    signal.throwIfAborted();
    if (pending) throw new Error('Đang đổi mic. Vui lòng đợi một chút.');
    const next = { controller: new AbortController() };
    pending = next;
    try {
      next.stream = await captureMicrophone(next.controller.signal, id);
      signal.throwIfAborted();
      next.track = next.stream.getAudioTracks()[0];
      if (!next.track || next.track.readyState === 'ended') throw new Error('Mic đã ngắt kết nối.');
      if (muted) next.track.enabled = false;
      if (sink) await sink(next.stream);
      signal.throwIfAborted();
      const previous = current;
      current = next;
      current.track.onended = lost;
      release(previous);
      reset?.('switch');
      if (current.track.readyState === 'ended') lost();
      return current.track.label;
    } catch (error) {
      release(next);
      throw error;
    } finally {
      pending = undefined;
    }
  };
  await switchTo(deviceId);
  return {
    get stream() { return current.stream; },
    get muted() { return muted; },
    setMuted(value) {
      muted = value;
      current.track.enabled = !value;
      if (pending?.track) pending.track.enabled = !value;
      reset?.('mute');
    },
    useSink(callback) { sink = callback; },
    onReset(callback) { reset = callback; },
    switchTo,
  };
};
// A requested constraint may be ignored by an Android WebView or a headset.
// Never infer "on" just because getUserMedia accepted the request.
export const echoSetting = track => {
  let value;
  try { value = track?.getSettings?.()?.echoCancellation; } catch { return 'unknown'; }
  if (value === false) return 'off';
  return value === true || value === 'all' || value === 'remote-only' ? 'on' : 'unknown';
};
