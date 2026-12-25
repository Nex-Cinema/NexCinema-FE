import axiosPublic from './axiosPublic';

export const isCustomer = () => Boolean(localStorage.getItem('accessToken') && localStorage.getItem('userRole') === 'CUSTOMER');

export const signIn = async ({ username, password }, { customerOnly = false, signal } = {}) => {
  // A failed login is not a request to refresh a previous user’s session.
  const { taiKhoan, tokens } = await axiosPublic.post('/auth/login', {
    TenDangNhap: username, MatKhau: password,
  }, { signal, timeout: 12000 });
  signal?.throwIfAborted();
  if (!taiKhoan?.VaiTro || !tokens?.accessToken || !tokens?.refreshToken) {
    throw new Error('Phản hồi đăng nhập không hợp lệ từ máy chủ.');
  }
  if (customerOnly && taiKhoan.VaiTro !== 'CUSTOMER') {
    throw new Error('Vui lòng dùng tài khoản khách hàng để giữ ghế.');
  }
  localStorage.setItem('accessToken', tokens.accessToken);
  localStorage.setItem('refreshToken', tokens.refreshToken);
  localStorage.setItem('userRole', taiKhoan.VaiTro);
  localStorage.setItem('userName', taiKhoan.HoTen);
  localStorage.setItem('userCode', taiKhoan.TenDangNhap);
  localStorage.setItem('userInfo', JSON.stringify(taiKhoan));
  return taiKhoan;
};

/**
 * Gửi yêu cầu mã OTP khôi phục mật khẩu tới email.
 * @param {string} email 
 */
export const forgotPassword = async (email) => {
  return axiosPublic.post('/auth/forgot-password', { Email: email });
};

/**
 * Xác thực mã OTP khôi phục mật khẩu.
 * @param {string} email 
 * @param {string} otp 
 */
export const verifyResetOtp = async (email, otp) => {
  return axiosPublic.post('/auth/verify-reset-otp', { Email: email, Otp: otp });
};

/**
 * Đặt lại mật khẩu mới.
 * @param {string} email 
 * @param {string} otp 
 * @param {string} newPassword 
 * @param {string} confirmPassword 
 */
export const resetPassword = async (email, otp, newPassword, confirmPassword) => {
  return axiosPublic.post('/auth/reset-password', {
    Email: email,
    Otp: otp,
    MatKhauMoi: newPassword,
    XacNhanMatKhauMoi: confirmPassword,
  });
};
