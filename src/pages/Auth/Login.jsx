import { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Film, User, Lock, Eye, EyeOff, ArrowRight } from 'lucide-react';
import { dayMonth } from '../../utils/cinemaCalendar';
import { formatVND } from '../../utils/formatHelper';
import { signIn } from '../../api/authApi';
import toast from 'react-hot-toast';
import { hostedPreview } from '../../utils/hostedPreview';

const Login = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const ticket = location.state?.ticketSelection;
  const [showPassword, setShowPassword] = useState(false);
  const [formData, setFormData] = useState({ username: '', password: '' });
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      const taiKhoan = await signIn(formData);
      toast.success("Đăng nhập thành công!");

      // Role-based redirect
      const from = location.state?.from;
      const role = taiKhoan.VaiTro;

      if (role === "CUSTOMER") {
        navigate(from || "/", { replace: true, state: ticket ? { ticketSelection: ticket } : null });
      } else if (role === "ADMIN") {
        const adminTarget = from && from.startsWith("/admin") ? from : "/admin";
        navigate(adminTarget, { replace: true });
      } else {
        // Any role outside the current CUSTOMER/ADMIN scope is forbidden.
        navigate("/403", { replace: true });
      }
    } catch (err) {
      const msg = err.response?.data?.message || err.message || "Đăng nhập thất bại. Vui lòng thử lại.";
      toast.error(msg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <section className="w-full max-w-[720px] rounded-2xl bg-white px-6 py-10 shadow-sm ring-1 ring-black/5 sm:px-18 sm:py-12">
      <div className="text-center">
        <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-(--client-bg) text-(--client-primary)"><Film size={29} /></span>
        <h1 className="mt-5 text-4xl font-extrabold tracking-tight text-neutral-950">Đăng nhập</h1>
        {ticket?.movieTitle && Array.isArray(ticket.labels) ? (
          <div className="mt-5 rounded-xl bg-neutral-50 p-4 text-left text-sm text-neutral-700">
            <h2 className="mb-1 font-bold text-neutral-950">{ticket.movieTitle} · {ticket.time}, {dayMonth(ticket.date)}</h2>
            <p>Ghế {ticket.labels.join(', ')} · {formatVND(ticket.total)}</p>
            <p className="mt-2 text-xs">Nex sẽ kiểm tra lại chỗ trống sau khi đăng nhập. Chưa giữ ghế.</p>
          </div>
        ) : <p className="mt-2 text-sm text-neutral-600">Chào mừng bạn trở lại NexCinema</p>}
      </div>

      {hostedPreview && <p className="mt-4 rounded-xl bg-neutral-50 p-4 text-sm leading-relaxed text-neutral-700">
        Dùng tài khoản khách mẫu để giữ ghế và xem vé. Bản trải nghiệm không thu tiền.
      </p>}
      <form onSubmit={handleSubmit} className="mt-8 space-y-5 text-left">
        <label className="block space-y-2 text-sm font-semibold text-neutral-900">Tên đăng nhập <span className="text-(--client-primary)">*</span>
          <span className="relative block"><User className="absolute left-4 top-1/2 size-5 -translate-y-1/2 text-neutral-500" /><input type="text" autoComplete="username" required placeholder="Nhập tên đăng nhập" value={formData.username} onChange={(event) => setFormData({ ...formData, username: event.target.value })} disabled={isLoading} className="h-13 w-full rounded-xl bg-(--client-bg) pl-12 pr-4 font-normal text-neutral-950 outline-none ring-1 ring-transparent focus:bg-white focus:ring-(--client-primary)" /></span>
        </label>
        <label className="block space-y-2 text-sm font-semibold text-neutral-900">Mật khẩu
          <span className="relative block"><Lock className="absolute left-4 top-1/2 size-5 -translate-y-1/2 text-neutral-500" /><input type={showPassword ? 'text' : 'password'} autoComplete="current-password" required placeholder="Nhập mật khẩu của bạn" value={formData.password} onChange={(event) => setFormData({ ...formData, password: event.target.value })} disabled={isLoading} className="h-13 w-full rounded-xl bg-(--client-bg) pl-12 pr-12 font-normal text-neutral-950 outline-none ring-1 ring-transparent focus:bg-white focus:ring-(--client-primary)" /><button type="button" onClick={() => setShowPassword((shown) => !shown)} className="absolute right-1 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full text-neutral-600" aria-pressed={showPassword} aria-label="Hiện mật khẩu">{showPassword ? <EyeOff size={19} /> : <Eye size={19} />}</button></span>
        </label>
        {!hostedPreview && <div className="flex items-center justify-between text-sm"><Link to="/forgot-password" className="font-semibold text-(--client-primary) hover:underline">Quên mật khẩu?</Link></div>}
        <button type="submit" disabled={isLoading} className="client-primary-button h-13 w-full text-base">{isLoading ? 'Đang xử lý...' : 'Đăng nhập'}<ArrowRight size={19} /></button>
      </form>
      {!hostedPreview && <p className="mt-8 text-center text-sm text-neutral-500">Chưa có tài khoản? <Link to="/register" state={location.state} className="font-semibold text-(--client-primary) hover:underline">Đăng ký ngay</Link></p>}
    </section>
  );
};

export default Login;
