import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'vite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

let server;
let BaseModal;
let ConfirmDialog;
let AdminConfirmDialog;
let Modal;
let RefundRequestModal;
let ReviewModal;
let TransactionRefundModal;

const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

before(async () => {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: () => null },
  });
  server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
  });
  BaseModal = (await server.ssrLoadModule('/src/components/common/BaseModal.jsx')).default;
  ConfirmDialog = (await server.ssrLoadModule('/src/components/common/ConfirmDialog.jsx')).default;
  AdminConfirmDialog = (await server.ssrLoadModule('/src/components/Admin/Common/AdminConfirmDialog.jsx')).default;
  Modal = (await server.ssrLoadModule('/src/components/Admin/Common/Modal.jsx')).default;
  RefundRequestModal = (await server.ssrLoadModule('/src/pages/Client/Profile/RefundRequestModal.jsx')).default;
  ReviewModal = (await server.ssrLoadModule('/src/pages/Client/MovieDetails/ReviewModal.jsx')).default;
  TransactionRefundModal = (await server.ssrLoadModule('/src/pages/Admin/Transactions/TransactionRefundModal.jsx')).default;
});

after(async () => {
  await server?.close();
  if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage);
  else delete globalThis.localStorage;
});

test('BaseModal renders dialog structure with header, description, body, footer and hides when closed', () => {
  assert.equal(renderToStaticMarkup(createElement(BaseModal, { isOpen: false, title: 'Ẩn' }, 'Nội dung')), '');

  const html = renderToStaticMarkup(createElement(BaseModal, {
    isOpen: true,
    title: 'Tiêu đề modal',
    eyebrow: 'Nhóm chức năng',
    description: 'Mô tả ngắn gọn',
    size: 'wide',
    footer: createElement('button', { type: 'button' }, 'Lưu lại'),
    onClose() {},
  }, createElement('p', null, 'Nội dung chính')));

  assert.match(html, /role="dialog"/);
  assert.match(html, /aria-modal="true"/);
  assert.match(html, /nex-modal-layer/);
  assert.match(html, /data-size="wide"/);
  assert.match(html, /Nhóm chức năng/);
  assert.match(html, /Tiêu đề modal/);
  assert.match(html, /Mô tả ngắn gọn/);
  assert.match(html, /Nội dung chính/);
  assert.match(html, /Lưu lại/);
});

test('ConfirmDialog implements severity signal ring, consequence box and friction checkbox', () => {
  const dangerHtml = renderToStaticMarkup(createElement(ConfirmDialog, {
    isOpen: true,
    variant: 'danger',
    title: 'Xóa vĩnh viễn phim này?',
    message: 'Hành động này sẽ gỡ phim khỏi hệ thống.',
    consequence: 'Không thể khôi phục sau khi xác nhận.',
    frictionLabel: 'Tôi hiểu rủi ro và muốn tiếp tục',
    confirmText: 'Xóa phim',
    cancelText: 'Giữ lại',
    onConfirm() {},
    onCancel() {},
  }));

  assert.match(dangerHtml, /nex-modal-layer/);
  assert.match(dangerHtml, /z-\[160\]/);
  assert.match(dangerHtml, /nex-confirm-ring--danger/);
  assert.match(dangerHtml, /aria-labelledby="([^"]+)"[\s\S]*<h2 id="\1"/);
  assert.match(dangerHtml, /Không thể khôi phục sau khi xác nhận\./);
  assert.match(dangerHtml, /type="checkbox"/);
  assert.match(dangerHtml, /Tôi hiểu rủi ro và muốn tiếp tục/);
  assert.match(dangerHtml, /<button[^>]*disabled=""[^>]*>Xóa phim<\/button>/);
  assert.match(dangerHtml, /Giữ lại/);
  assert.doesNotMatch(dangerHtml, /#131A2A|#c91920|#a9141a/);

  const warningHtml = renderToStaticMarkup(createElement(ConfirmDialog, {
    isOpen: true,
    variant: 'warning',
    title: 'Hủy phiếu đặt chờ?',
    message: 'Ghế sẽ được giải phóng.',
    confirmText: 'Xác nhận hủy',
    onConfirm() {},
    onCancel() {},
  }));
  assert.doesNotMatch(warningHtml, /nex-confirm-ring--/);

  const infoHtml = renderToStaticMarkup(createElement(ConfirmDialog, {
    isOpen: true,
    variant: 'info',
    title: 'Đăng xuất khỏi NexCinema?',
    message: 'Bạn có thể đăng nhập lại bất kỳ lúc nào.',
    confirmText: 'Đăng xuất',
    cancelText: 'Ở lại',
    onConfirm() {},
    onCancel() {},
  }));

  assert.doesNotMatch(infoHtml, /nex-confirm-ring--/);
  assert.doesNotMatch(infoHtml, /<button[^>]*disabled=""[^>]*>Đăng xuất<\/button>/);
});

test('AdminConfirmDialog and Admin/Common/Modal delegate cleanly to unified components', () => {
  const confirmHtml = renderToStaticMarkup(createElement(AdminConfirmDialog, {
    isOpen: true,
    title: 'Xóa suất chiếu?',
    message: 'Suất chiếu chưa có vé bán sẽ bị xóa.',
    confirmText: 'Xóa suất chiếu',
    onConfirm() {},
    onCancel() {},
  }));
  assert.match(confirmHtml, /nex-modal-layer/);
  assert.match(confirmHtml, /nex-confirm-ring--danger/);
  assert.match(confirmHtml, />Hủy</);

  const modalHtml = renderToStaticMarkup(createElement(Modal, {
    isOpen: true,
    title: 'Sơ đồ ghế suất chiếu',
    size: 'wide',
    bodyClassName: 'custom-body',
    footer: createElement('span', null, 'Footer'),
    onClose() {},
  }, 'Nội dung'));
  assert.match(modalHtml, /nex-modal-layer admin-modal-layer max-md:p-0/);
  assert.match(modalHtml, /max-md:max-w-none/);
  assert.match(modalHtml, /data-size="wide"/);
  assert.match(modalHtml, /custom-body/);
  assert.match(modalHtml, /Footer/);
});

test('RefundRequestModal, ReviewModal and TransactionRefundModal use unified light BaseModal shell', () => {
  const refundHtml = renderToStaticMarkup(createElement(RefundRequestModal, {
    isOpen: true,
    refundReason: '',
    onRefundReasonChange() {},
    isSubmitting: false,
    onClose() {},
    onSubmit() {},
  }));
  assert.match(refundHtml, /nex-modal-layer/);
  assert.match(refundHtml, /nex-modal-footer/);
  assert.doesNotMatch(refundHtml, /#020617/);

  const reviewHtml = renderToStaticMarkup(createElement(ReviewModal, {
    isOpen: true,
    movieTitle: 'Avengers: Doomsday',
    rating: 5,
    hoverRating: 0,
    comment: 'Rất hay',
    isSubmitting: false,
    onClose() {},
    onSetRating() {},
    onHoverRating() {},
    onSetComment() {},
    onSubmit() {},
  }));
  assert.match(reviewHtml, /nex-modal-layer/);
  assert.match(reviewHtml, /Viết đánh giá phim/);
  assert.match(reviewHtml, /Avengers: Doomsday/);
  assert.match(reviewHtml, /nex-modal-footer/);

  const txRefundHtml = renderToStaticMarkup(createElement(TransactionRefundModal, {
    isRefundModalOpen: true,
    setIsRefundModalOpen() {},
    selectedTx: { MaGiaoDich: 'gd-1', KhachHang: 'Nguyễn A', Phim: 'Phim Test', Ghe: 'A1', SoTien: 90000 },
    refundReason: 'Khách yêu cầu hủy',
    setRefundReason() {},
    handleRefundSubmit() {},
    isSubmitting: false,
  }));
  assert.match(txRefundHtml, /nex-modal-layer admin-modal-layer/);
  assert.match(txRefundHtml, /admin-modal-footer-note/);
  assert.match(txRefundHtml, /nex-modal-footer/);
  assert.match(txRefundHtml, /type="checkbox"/);
  assert.match(txRefundHtml, /chuyển khoản hoàn tiền thủ công/);
  assert.match(txRefundHtml, /disabled=""[^>]*><span>Xác nhận đã hoàn tiền<\/span><\/button>/);
});

test('BaseModal uses @layer components, mobile admin rules, modal stack, Escape and focus trap', async () => {
  const [css, adminCss, baseModalSource] = await Promise.all([
    readFile(new URL('../src/index.css', import.meta.url), 'utf8'),
    readFile(new URL('../src/styles/admin.css', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/common/BaseModal.jsx', import.meta.url), 'utf8'),
  ]);

  assert.match(css, /@layer components\s*\{[\s\S]*\.nex-modal-layer/);
  assert.match(css, /z-index:\s*110/);
  assert.match(css, /@media \(max-width:\s*767px\)[\s\S]*\.nex-modal-layer\.admin-modal-layer/);
  assert.doesNotMatch(adminCss, /\.admin-modal-layer\s*\{/);
  assert.match(baseModalSource, /const modalStack = \[\]/);
  assert.match(baseModalSource, /modalStack\[modalStack\.length - 1\] !== entry/);
  assert.match(baseModalSource, /addEventListener\('keydown', handleKeyDown, true\)/);
  assert.match(baseModalSource, /event\.stopImmediatePropagation\(\)/);
  assert.match(baseModalSource, /const wasTop = modalStack\[modalStack\.length - 1\] === entry/);
  assert.match(baseModalSource, /if \(wasTop\) previousFocus\?\.focus\?\.\(\)/);
  assert.match(baseModalSource, /onCloseRef/);
  assert.match(baseModalSource, /disableCloseRef/);
  assert.match(baseModalSource, /event\.key !== 'Tab'/);
});
