import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { cinemaDay } from '../../../utils/cinemaCalendar';

const PasswordField = ({ label, name, value, onChange }) => {
  const [visible, setVisible] = useState(false);
  const current = name === 'oldPassword';
  return (
    <div className="account-password">
      <label htmlFor={name}>{label}</label>
      <div>
        <input type={visible ? 'text' : 'password'} id={name} value={value} onChange={onChange} required
          minLength={current ? 1 : 6} maxLength={current ? undefined : 100}
          autoComplete={current ? 'current-password' : 'new-password'} />
        <button type="button" className="icon-control" aria-label={`${visible ? 'Ẩn' : 'Hiện'} ${label.toLowerCase()}`}
          onClick={() => setVisible(show => !show)}>{visible ? <EyeOff size={18} /> : <Eye size={18} />}</button>
      </div>
    </div>
  );
};

const ProfileInfoTab = ({
  profileLoading, profileError, onRetry, userInfo, setUserInfo, saving, onSaveInfo,
  passwordData, setPasswordData, changingPassword, onUpdatePassword,
}) => {
  const field = key => ({
    value: userInfo[key],
    onChange: event => setUserInfo({ ...userInfo, [key]: event.target.value }),
  });
  const password = key => ({
    name: key, value: passwordData[key],
    onChange: event => setPasswordData({ ...passwordData, [key]: event.target.value }),
  });

  return (
    <section className="grid gap-5" aria-busy={profileLoading}>
      <h1 className="wallet-heading">Tài khoản</h1>
      {profileLoading ? <p className="client-empty-state" role="status">Đang tải thông tin…</p>
        : profileError ? <div className="client-empty-state" role="alert">
          {profileError} <button type="button" onClick={onRetry}>Thử lại</button>
        </div> : <>
          <form onSubmit={onSaveInfo} className="account-form">
            <h2>Thông tin cá nhân</h2>
            <label>Họ và tên<input type="text" maxLength={255} autoComplete="name" {...field('name')} /></label>
            <label>Ngày sinh<input type="date" max={cinemaDay()} autoComplete="bday" {...field('dob')} /></label>
            <label>Số điện thoại<input type="tel" autoComplete="tel" maxLength={20} {...field('phone')} /></label>
            <label>Email<input type="email" autoComplete="email" maxLength={255} {...field('email')} /></label>
            <label>Giới tính
              <select {...field('gender')}>
                <option value="" disabled>Chưa cập nhật</option>
                <option value="Nam">Nam</option>
                <option value="Nữ">Nữ</option>
              </select>
            </label>
            <label>Tên đăng nhập<input readOnly autoComplete="username" value={userInfo.username} /></label>
            <button type="submit" disabled={saving} className="client-primary-button">
              {saving ? 'Đang lưu…' : 'Lưu thông tin'}
            </button>
          </form>
          <form onSubmit={onUpdatePassword} className="account-form">
            <h2>Đổi mật khẩu</h2>
            <input hidden readOnly autoComplete="username" value={userInfo.username} />
            <PasswordField label="Mật khẩu hiện tại" {...password('oldPassword')} />
            <p>Dùng từ 6 đến 100 ký tự. Sau khi đổi, bạn sẽ cần đăng nhập lại.</p>
            <PasswordField label="Mật khẩu mới" {...password('newPassword')} />
            <PasswordField label="Nhập lại mật khẩu mới" {...password('confirmPassword')} />
            <button type="submit" disabled={changingPassword} className="client-primary-button">
              {changingPassword ? 'Đang cập nhật…' : 'Đổi mật khẩu'}
            </button>
          </form>
        </>}
    </section>
  );
};

export default ProfileInfoTab;
