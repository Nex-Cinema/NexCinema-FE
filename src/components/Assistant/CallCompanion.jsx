import { useLayoutEffect, useState } from 'react';
import { PhoneCall, PhoneOff, X } from 'lucide-react';
import { activeCaption } from '../../services/voice/presentation';
import { CallBar } from './CallScreen';

const CallCompanion = ({ voice, messages, pickMic, hangUp, onClose, privateInput, start, onExpand, caption, checkout }) => {
  const [wide, setWide] = useState(false);
  useLayoutEffect(() => {
    const desktop = window.matchMedia('(min-width: 850px) and (min-height: 580px)');
    const resize = () => setWide(desktop.matches);
    resize();
    desktop.addEventListener('change', resize);
    return () => desktop.removeEventListener('change', resize);
  }, []);
  if (voice.status === 'off') return (
    <div className="call-finished">
      <PhoneOff size={16} />
      <span role="status">{voice.error || (voice.endedByNex ? 'Nex AI đã gác máy' : 'Đã kết thúc cuộc gọi')}</span>
      {!privateInput && <button type="button" onClick={() => start(true)} aria-label="Gọi lại Nex AI"><PhoneCall size={18} /></button>}
      {onClose && <button type="button" onClick={onClose} aria-label="Đóng"><X size={20} /></button>}
    </div>
  );
  const last = messages.findLast(item => item.role === 'assistant');
  return <CallBar voice={voice} expand={onExpand} pickMic={pickMic} hangUp={hangUp}
    privateInput={privateInput} wide={wide && !checkout} companion caption={activeCaption(voice, caption || last?.text) || 'Bạn cứ nói, mình vẫn đang nghe.'} />;
};

export default CallCompanion;
