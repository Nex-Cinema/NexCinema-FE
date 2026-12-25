import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, Eye, EyeOff, MicOff } from 'lucide-react';
import { signIn } from '../../api/authApi';

// This form is separate from the call transcript and message composer.
const CallSignIn = ({ voice, onComplete }) => {
  const [visible, setVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(null);
  const username = useRef(null);
  const pause = voice.pauseForLogin;
  useLayoutEffect(() => {
    const resume = pause();
    username.current?.focus({ preventScroll: true });
    return () => {
      request.current?.abort();
      resume?.();
    };
  }, [pause]);

  const login = async event => {
    event.preventDefault();
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setError('');
    try {
      const data = new FormData(event.currentTarget);
      await signIn({ username: data.get('username').trim(), password: data.get('password') },
        { customerOnly: true, signal: controller.signal });
      if (!controller.signal.aborted) onComplete();
    } catch {
      if (controller.signal.aborted) return;
      setError('Chưa đăng nhập được. Kiểm tra tài khoản khách hàng và mật khẩu nhé.');
      request.current = null;
      setPending(false);
    }
  };

  return (
    <form className="call-login" onSubmit={login} aria-label="Đăng nhập tài khoản rạp" aria-busy={pending}>
      {voice.status !== 'off' && <p><MicOff size={16} /> Mic tạm tắt khi đăng nhập</p>}
      <label>Tên đăng nhập
        <input ref={username} name="username" autoComplete="username" required disabled={pending} />
      </label>
      <label>Mật khẩu
        <span><input name="password" type={visible ? 'text' : 'password'} required disabled={pending}
          autoComplete="current-password" />
          <button type="button" onClick={() => setVisible(!visible)} aria-pressed={visible} aria-label="Hiện mật khẩu">
            {visible ? <EyeOff size={19} /> : <Eye size={19} />}
          </button>
        </span>
      </label>
      {error && <p role="alert">{error}</p>}
      <button className="client-primary-button" type="submit" disabled={pending}>
        {pending ? 'Đang đăng nhập…' : 'Đăng nhập'} <ArrowRight size={17} />
      </button>
    </form>
  );
};

export default CallSignIn;
