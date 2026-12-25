import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Mic, MicOff, RefreshCw, X } from 'lucide-react';
import { captureMicrophone, echoSetting, micError } from '../../services/voice/microphone';
import { createMeter } from '../../services/voice/meter';
import BaseModal from '../common/BaseModal';
import { micWarnings } from '../../services/voice/presentation';
import SoundWave from './SoundWave';

const MicrophonePicker = ({ voice, onClose }) => {
  const [devices, setDevices] = useState([]);
  const [error, setError] = useState('');
  const [probe, setProbe] = useState(null);
  const [busy, setBusy] = useState(false);
  const active = useRef(null);
  const refreshToken = useRef(0);
  const live = voice.status !== 'off';
  const available = navigator.mediaDevices;
  const refresh = useCallback(async () => {
    const token = ++refreshToken.current;
    try {
      const list = await available?.enumerateDevices?.();
      if (refreshToken.current !== token) return;
      setDevices((list || []).filter(d => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default'));
    } catch {
      setError('Chưa đọc được danh sách mic. Bạn có thể dùng mic mặc định.');
    }
  }, [available]);

  const stopProbe = useCallback(() => {
    active.current?.abort();
    active.current = null;
    setProbe(null);
    setBusy(false);
  }, []);

  useEffect(() => {
    const hidden = () => { if (document.hidden) stopProbe(); };
    const initial = window.setTimeout(refresh, 0);
    available?.addEventListener?.('devicechange', refresh);
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', stopProbe);
    return () => {
      window.clearTimeout(initial);
      active.current?.abort();
      available?.removeEventListener?.('devicechange', refresh);
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', stopProbe);
    };
  }, [available, refresh, stopProbe]);

  const close = () => {
    active.current?.abort();
    onClose();
  };

  const test = async (id) => {
    stopProbe();
    setError('');
    setBusy(true);
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    try {
      const meter = createMeter(signal);
      const stream = await captureMicrophone(signal, id);
      signal.throwIfAborted();
      meter.attach('mic', stream);
      const track = stream.getAudioTracks()[0];
      track.onended = () => {
        stopProbe();
        setError('Mic đã ngắt kết nối. Hãy chọn mic khác.');
      };
      const timer = setTimeout(stopProbe, 15000);
      signal.addEventListener('abort', () => {
        track.onended = null;
        clearTimeout(timer);
      }, { once: true });
      setProbe({ meter, label: track.label, echo: echoSetting(track) });
      setBusy(false);
      refresh();
    } catch (reason) {
      if (signal.aborted) return;
      setError(micError(reason));
      stopProbe();
    }
  };
  const choose = async (id, label) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await voice.changeMic(id, label);
      if (probe) await test(id);
      else if (live) close();
    } catch (reason) {
      if (reason.name !== 'AbortError') setError(micError(reason));
    } finally {
      setBusy(false);
    }
  };
  const label = id => devices.find(device => device.deviceId === id)?.label;
  const selected = voice.deviceId;
  const choices = [{ deviceId: '', label: 'Mic mặc định' }, ...devices];
  const testing = live || probe;
  const echo = live ? voice.echo : probe?.echo;
  return (
    <BaseModal native isOpen ariaLabel="Chọn mic" panelClassName="mic-picker" onClose={close}>
      <div className="mic-picker-head">
        <h3>Chọn mic</h3>
        <button type="button" className="icon-control" aria-label="Cập nhật danh sách mic" onClick={refresh}>
          <RefreshCw size={18} />
        </button>
        <button type="button" className="icon-control" aria-label="Đóng bộ chọn mic" onClick={close}><X size={21} /></button>
      </div>
      <div className="mic-devices" role="group" aria-label="Thiết bị đầu vào">
        {choices.map(({ deviceId, label }, i) => (
          <button type="button" key={deviceId} aria-pressed={selected === deviceId} disabled={busy}
            onClick={() => choose(deviceId, label || `Mic ${i}`)}>
            <Mic size={19} /><span>{label || `Mic ${i}`}</span>{selected === deviceId && <Check size={19} />}
          </button>
        ))}
      </div>
      {selected && !label(selected) && !busy && <p>Không thấy mic đã chọn. Kiểm tra kết nối và quyền mic hoặc chọn mic mặc định.</p>}
      <div className="mic-preview">
        {testing ? <SoundWave meter={probe?.meter || voice.meter} compact source={voice.muted ? 'idle' : 'mic'} />
          : <span className="mic-test-icon"><MicOff size={21} /></span>}
        <div role="status">
          <strong>{busy ? (live ? 'Đang đổi mic…' : 'Đang mở mic…') : voice.muted ? 'Đã tắt mic'
            : live && voice.micIssue ? micWarnings[voice.micIssue]
              : live && voice.line?.state === 'hearing' ? 'Nex đang nhận giọng bạn'
                : testing ? 'Hãy nói để thử mic' : 'Thử trước khi gọi'}</strong>
          <p>{live ? voice.micLabel || 'Mic mặc định'
            : probe ? probe.label || 'Tự dừng sau 15 giây'
              : devices.length ? 'Âm thanh thử chỉ xử lý trên máy bạn.' : 'Cho phép dùng mic để xem các thiết bị khả dụng.'}</p>
        </div>
      </div>
      {testing && <div className="mic-echo" data-echo={echo}>
        <strong>{echo === 'on' ? 'Đã bật khử tiếng vọng' : echo === 'off'
          ? 'Khử tiếng vọng đang tắt' : 'Thiết bị chưa báo trạng thái khử vọng'}</strong>
        <p>Nếu Nex nghe lại giọng mình, hãy giảm âm lượng loa hoặc dùng tai nghe.</p>
      </div>}
      {error && <p role="alert">{error}</p>}
      {!live && <button type="button" className="client-primary-button" disabled={!available?.getUserMedia}
        onClick={probe || busy ? stopProbe : () => test(selected)}>
        {probe || busy ? 'Dừng thử mic' : devices.length ? 'Thử mic' : 'Cho phép và thử mic'}
      </button>}
      {live && voice.cloudCall && <button type="button" className="client-primary-button"
        disabled={busy || !voice.connectedAt} onClick={() => choose(selected, voice.micLabel)}>
        <RefreshCw size={17} /> Mở lại mic
      </button>}
      {live && devices.length < 2 && <p>Một số điện thoại dùng mic do hệ thống chọn. Bạn có thể đổi thiết bị trong cài đặt âm thanh.</p>}
    </BaseModal>
  );
};

export default MicrophonePicker;
