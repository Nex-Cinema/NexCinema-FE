// Use only on loopback for scenarios that never need an authenticated backend.
// Keep the real login form and redirect without consuming the seed account quota.
module.exports = async function mockCustomer(page) {
  await page.route('**/api/v1/auth/login', route => route.fulfill({ json: {
    success: true,
    data: {
      taiKhoan: { VaiTro: 'CUSTOMER', TenDangNhap: 'loopback-user', HoTen: 'Khách thử' },
      tokens: { accessToken: 'loopback-only', refreshToken: 'loopback-refresh' },
    },
  } }));
  await page.getByPlaceholder('Nhập tên đăng nhập').fill('loopback-user');
  await page.getByPlaceholder('Nhập mật khẩu của bạn').fill('test-only-input');
};
