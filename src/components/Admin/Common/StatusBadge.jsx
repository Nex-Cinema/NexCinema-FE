const statusGroups = {
  success: ['Active', 'Showing', 'Success', 'DA_HOAN', 'DA_THANH_TOAN', 'THANH_CONG', 'Đang hoạt động', 'Đã xuất bản', 'Đang chiếu', 1],
  danger: ['Inactive', 'Ended', 'Maintenance', 'Failed', 'TU_CHOI', 'HET_HAN', 'DA_HUY', 'THAT_BAI', 'BAO_TRI', 'Đang ẩn', 'Đã lưu trữ', 'Ngừng chiếu', 'Ngừng hoạt động', 0],
  info: ['Coming Soon', 'Refunded', 'DA_HOAN_TIEN', 'Sắp chiếu'],
  warning: ['Pending', 'CHO_XU_LY', 'CHO_HOAN_TIEN', 'CHO_THANH_TOAN', 'Bản nháp', 'Đã lên lịch'],
};

const labels = {
  1: 'Hoạt động / Sẵn sàng',
  0: 'Vô hiệu / Bảo trì',
  Maintenance: 'Bảo trì',
  BAO_TRI: 'Bảo trì',
  Active: 'Sẵn sàng',
  Success: 'Thành công',
  THANH_CONG: 'Thành công',
  DA_THANH_TOAN: 'Đã thanh toán',
  Failed: 'Thất bại',
  THAT_BAI: 'Thất bại',
  HET_HAN: 'Hết hạn',
  DA_HUY: 'Đã hủy',
  Pending: 'Chờ xử lý',
  CHO_THANH_TOAN: 'Chờ thanh toán',
  CHO_HOAN_TIEN: 'Chờ duyệt hoàn tiền',
  Refunded: 'Đã hoàn tiền',
  DA_HOAN_TIEN: 'Đã hoàn tiền',
  CHO_XU_LY: 'Chờ xử lý',
  DA_HOAN: 'Đã hoàn',
  TU_CHOI: 'Từ chối',
};

const StatusBadge = ({ status }) => {
  const tone = Object.entries(statusGroups).find(([, statuses]) => statuses.includes(status))?.[0] || 'neutral';
  return <span className={`admin-status admin-status--${tone}`}><i aria-hidden="true" />{labels[status] || status}</span>;
};

export default StatusBadge;
