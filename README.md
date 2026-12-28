# Cinema Booking System - Frontend

[Phòng chiếu 3D](docs/3D_AUDITORIUM.md) · [Hướng dẫn Nex AI, sơ đồ ghế và kiểm thử](docs/NEX_ASSISTANT.md) · [API đặt vé](https://github.com/Nex-Cinema/backend)

## Giới thiệu

Cinema Booking System / UIT Cinema là phần giao diện người dùng của đồ án nhóm về hệ thống đặt vé xem phim. Repository này chỉ chứa **frontend** được xây dựng bằng React và Vite; backend nằm ở repository riêng và cần được chạy độc lập để các chức năng gọi API hoạt động.

Ứng dụng có hai nhóm người dùng:

- Khách hàng đặt vé và quản lý lịch sử đặt vé.
- Quản trị viên quản lý rạp và soát vé.

## Liên kết repository

| Thành phần | Liên kết |
| --- | --- |
| Frontend repository | Repository hiện tại |
| Backend repository | [Nex-Cinema/backend](https://github.com/Nex-Cinema/backend) |

## Công nghệ sử dụng

| Nhóm | Công nghệ / thư viện |
| --- | --- |
| Core UI | React 19, React DOM |
| Build tool | Vite |
| Styling | TailwindCSS, `@tailwindcss/vite` |
| Routing | React Router DOM |
| HTTP client | Axios |
| Icon/UI hỗ trợ | Lucide React, React Hot Toast |
| Media / QR | React Player, qrcode.react, html5-qrcode |
| Lint | ESLint, eslint-plugin-react-hooks, eslint-plugin-react-refresh |

## Chức năng chính

### Khách hàng

- Đăng ký, đăng nhập, đăng xuất.
- Xem danh sách phim, tìm kiếm phim.
- Xem chi tiết phim, trailer/hình ảnh với fallback visual khi URL từ backend thiếu hoặc lỗi.
- Xem danh sách đánh giá và gửi đánh giá.
- Chọn suất chiếu.
- Xem sơ đồ ghế, chọn ghế và giữ ghế.
- Thanh toán giả lập qua backend.
- Xác nhận vé sau khi đặt.
- Hiển thị một QR do backend cấp cho mỗi phiếu đặt vé.
- Xem lịch sử đặt vé và chi tiết đặt vé.
- Hủy đặt vé.
- Gửi yêu cầu hoàn tiền và theo dõi trạng thái hoàn tiền.
- Cập nhật hồ sơ cá nhân.
- Đổi mật khẩu.

### Quản trị viên

- Quản lý phim, suất chiếu, phòng, sơ đồ ghế và bảng giá.
- Quản lý khách hàng, giao dịch và cổng thanh toán.
- Xem thống kê vận hành.
- Soát một phiếu đặt vé bằng camera, ảnh QR hoặc mã được dán tại `/admin/check-in`.

## Cấu trúc thư mục

```text
src/
├── api/                 # Axios client và các hàm gọi API nghiệp vụ
├── assets/              # Logo, hình ảnh, SVG và dữ liệu visual fallback
├── components/          # Component dùng chung, layout Admin, bảo vệ route
├── data/                # Dữ liệu mock cục bộ cho một số màn hình
├── hooks/               # Custom hooks, hiện có các hook cho luồng khách hàng
├── pages/
│   ├── Auth/            # Đăng nhập, đăng ký, quên mật khẩu
│   ├── Client/          # Trang khách hàng: phim, đặt vé, hồ sơ
│   └── Admin/           # Trang quản trị và soát vé
├── styles/              # CSS riêng cho một số khu vực giao diện
├── utils/               # Helper định dạng, ngày giờ, trạng thái, visual fallback
├── App.jsx              # Khai báo route chính
├── index.css            # CSS global
└── main.jsx             # Entry point React
```

## Yêu cầu cài đặt

- Node.js.
- npm.
- Backend API của hệ thống phải được chạy riêng trước khi sử dụng các chức năng cần dữ liệu thật.

## Cấu hình môi trường

File `.env.example` hiện khai báo:

```env
VITE_API_BASE_URL=http://localhost:5000/api/v1
```

Tạo file `.env` ở thư mục gốc frontend nếu cần cấu hình lại API:

```env
VITE_API_BASE_URL=http://localhost:5000/api/v1
```

`src/api/axiosClient.js` cũng dùng giá trị mặc định `http://localhost:5000/api/v1` nếu biến môi trường chưa được cấu hình.

## Cài đặt và chạy project

Cài dependency:

```bash
npm install
```

Chạy môi trường phát triển:

```bash
npm run dev
```

### Chuẩn bị trailer 3D trước khi build

Đặt hai repo `backend/` và `NexCinema-FE/` cùng cấp. Trước khi hai PR được merge, dùng nhánh `feat/voice-seat-preview` của cả hai repo. Cấu hình `.env`, chuẩn bị database có danh mục phim và cài FFmpeg, ffprobe, yt-dlp theo [hướng dẫn backend](https://github.com/Nex-Cinema/backend/blob/feat/voice-seat-preview/README.md#deploy-the-3d-trailers).

Từ thư mục frontend, chuyển sang **backend** để chạy bước nhập trailer trước khi build web.

```bash
cd ../backend
npm run trailers:missing
cd ../NexCinema-FE
```

Với máy mới chưa có video, lệnh đọc `Phim.Trailer`, nhập các nguồn được phép sử dụng và cập nhật `Trailer3D`. MP4 có tiếng được giữ nguyên, file thiếu tiếng được kiểm tra để nâng cấp. File nằm ở `public/trailers/` và không vào Git. Chỉ dùng `npm run trailers -- sync` khi đã có sẵn kho MP4. Nếu chạy bằng container, gắn thư mục `TRAILER_DIR` vào đường dẫn phục vụ `/trailers/` của web.

### Build production

```bash
npm run build
```

Xem bản build bằng Vite preview:

```bash
npm run preview
```

Chạy lint:

```bash
npm run lint
```

## Tài khoản test

Tài khoản test phụ thuộc vào seed data của backend. Xem README hoặc seed script của backend để biết tài khoản khách hàng, quản trị viên và dữ liệu mẫu.

## Quy trình phát triển nhóm

Khuyến nghị quy trình làm việc:

1. Cập nhật branch nền trước khi làm việc.
2. Tạo branch riêng cho từng task/feature.
3. Commit rõ nội dung thay đổi.
4. Mở pull request để review trước khi merge.
5. Tránh code trực tiếp trên `main`.

Ví dụ commit message:

```text
feat(customer): add booking history view
fix(admin): handle check-in validation error
docs: update frontend README
```

## Lưu ý quan trọng

- Đây là repository **frontend only**, không phải monorepo/full-stack repository.
- Backend phải chạy riêng để các API như đăng nhập, phim, suất chiếu, giữ ghế, thanh toán giả lập và lịch sử đặt vé hoạt động.
- API prefix mặc định: `http://localhost:5000/api/v1`.
- Thanh toán trực tuyến hỗ trợ PayOS và VNPay Sandbox dành cho demo/tích hợp.
- QR vé dùng `QRPayload` của phiếu đặt do backend trả về; frontend không tự tạo mã thay thế khi field này thiếu.
- Ảnh trong danh mục rạp luôn được ưu tiên. [Ảnh mẫu tùy chọn](docs/NEX_ASSISTANT.md#ảnh-phim-và-bản-xem-thử) chỉ phục vụ phát triển cục bộ.
- Dự án phục vụ mục đích học thuật/đồ án nhóm, không nên xem là hệ thống production-ready.

## Thành viên / Liên hệ

- Nhóm phát triển: cập nhật theo danh sách thành viên nhóm.
- Liên hệ:
  - Phan Gia Đạt
  - Email: phangiadat300106@gmail.com
  - Phone: 0907510942
