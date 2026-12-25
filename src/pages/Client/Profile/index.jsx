import { useState, useEffect, useRef } from 'react';
import { Star, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { useNavigate, useLocation } from 'react-router-dom';
import axiosClient from '../../../api/axiosClient';
import { getCustomerProfile, updateCustomerProfile, changeCustomerPassword } from '../../../api/accountApi';
import { getBookingHistory, getBookingDetail } from '../../../api/bookingHistoryApi';
import { cancelBooking, getMyRefundRequests } from '../../../api/refundApi';
import { createPayOSPayment, createVNPayPayment, getPaymentGateways } from '../../../api/paymentApi';
import { getShowtimeStartFromBooking } from '../../../utils/showtimeHelper';
import {
  getLatestRefundForBooking,
  isResumablePendingBooking,
  isUpcomingBooking,
} from '../../../utils/refundLifecycleHelper';
import { getPaymentErrorMessage } from '../../../utils/paymentFlowHelper';
import { getErrorMessage } from '../../../utils/toastHelper';

// Sub-components
import ProfileSidebar from './ProfileSidebar';
import ProfileInfoTab from './ProfileInfoTab';
import BookingHistoryTab from './BookingHistoryTab';
import BookingDetailModal from './BookingDetailModal';
import RefundRequestsTab from './RefundRequestsTab';
import CancelBookingModal from './CancelBookingModal';
import ConfirmDialog from '../../../components/common/ConfirmDialog';
import PayOSModal from '../../../components/payment/PayOSModal';

// ─────────────────────────────────────────────
// Helper: parse "YYYY-MM-DD" from backend date
// ─────────────────────────────────────────────
const parseDate = (dStr) => {
  if (!dStr) return '';
  const d = new Date(dStr);
  if (isNaN(d.getTime())) return '';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

// ─────────────────────────────────────────────
// Profile container — owns all state & API calls
// ─────────────────────────────────────────────
const Profile = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [activeTab, setActiveTab] = useState(
    () => location.state?.activeTab || 'account'
  );
  const [isLogoutConfirmOpen, setIsLogoutConfirmOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  // --- REVIEW STATE (legacy, kept for backward compat) ---
  const [isReviewOpen, setIsReviewOpen] = useState(false);
  const [selectedMovie, setSelectedMovie] = useState(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [hoverRating, setHoverRating] = useState(0);

  // --- PROFILE STATE ---
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileError, setProfileError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);

  const [userInfo, setUserInfo] = useState({
    name: '', dob: '', phone: '', email: '', username: '', gender: ''
  });

  const [passwordData, setPasswordData] = useState({
    oldPassword: '', newPassword: '', confirmPassword: ''
  });

  // --- BOOKING HISTORY STATE ---
  const [bookings, setBookings] = useState([]);
  const [bookingsLoading, setBookingsLoading] = useState(true);
  const [bookingsError, setBookingsError] = useState(null);

  const [bookingDetail, setBookingDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [copiedTicketId, setCopiedTicketId] = useState('');

  // --- REFUND STATE ---
  const [refundRequests, setRefundRequests] = useState([]);
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [isSubmittingCancel, setIsSubmittingCancel] = useState(false);
  const [selectedBookingId, setSelectedBookingId] = useState(null);
  const isSubmittingCancelRef = useRef(false);
  const selectedBookingIdRef = useRef(null);

  // --- PENDING PAYMENT RECOVERY STATE ---
  const [resumingBookingId, setResumingBookingId] = useState(null);
  const [payOSData, setPayOSData] = useState(null);
  const [showPayOSModal, setShowPayOSModal] = useState(false);
  const [pendingCancelBookingId, setPendingCancelBookingId] = useState(null);
  const [isCancellingPending, setIsCancellingPending] = useState(false);

  // ─── Computed & live clock (REV-05) ─────────
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const shouldTick = activeTab === 'upcoming' || activeTab === 'past' || isDetailOpen;
    if (!shouldTick) return undefined;
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 5000);
    return () => window.clearInterval(timer);
  }, [activeTab, isDetailOpen]);

  const upcomingTickets = bookings.filter(item => {
    const s = getShowtimeStartFromBooking(item);
    return isUpcomingBooking(item, s, now);
  });
  const pastTickets = bookings.filter(item => {
    const s = getShowtimeStartFromBooking(item);
    return !isUpcomingBooking(item, s, now);
  });
  const selectedBookingRefund = getLatestRefundForBooking(refundRequests, selectedBookingId);
  const isResubmitRefund = selectedBookingRefund?.TrangThai === 'TU_CHOI';

  // ─── Data fetching ──────────────────────────
  const fetchBookingsAndRefunds = async (showLoading = true) => {
    if (showLoading) setBookingsLoading(true);
    setBookingsError(null);
    try {
      const [bookingsRes, refundsRes] = await Promise.all([
        getBookingHistory({ page: 1, limit: 100 }),
        getMyRefundRequests({ page: 1, limit: 100 })
      ]);
      setBookings(bookingsRes.data || []);
      setRefundRequests(refundsRes.data || []);
    } catch (err) {
      console.error('Lỗi khi tải lịch sử đặt vé hoặc hoàn tiền:', err);
      setBookingsError(err?.message || 'Không thể tải dữ liệu đặt vé.');
    } finally {
      if (showLoading) setBookingsLoading(false);
    }
  };

  useEffect(() => {
    const fetchData = async () => {
      setProfileLoading(true);
      setProfileError(null);
      try {
        const data = await getCustomerProfile();
        setUserInfo({
          name: data.HoTen || '',
          dob: parseDate(data.NgaySinh),
          phone: data.SoDienThoai || '',
          email: data.Email || '',
          username: data.TenDangNhap || '',
          gender: data.GioiTinh === true ? 'Nam' : data.GioiTinh === false ? 'Nữ' : ''
        });
        localStorage.setItem('userName', data.HoTen || '');
        localStorage.setItem('userInfo', JSON.stringify(data));
      } catch (err) {
        console.error('Lỗi khi lấy thông tin tài khoản:', err);
        setProfileError(err?.message || 'Không thể tải thông tin tài khoản.');
      } finally {
        setProfileLoading(false);
      }
      await fetchBookingsAndRefunds(true);
    };
    fetchData();
  }, [location.key]);

  // ─── Booking detail ─────────────────────────
  const handleOpenDetail = async (maPhieuDat) => {
    setIsDetailOpen(true);
    setDetailLoading(true);
    setBookingDetail(null);
    try {
      const data = await getBookingDetail(maPhieuDat);
      setBookingDetail(data);
    } catch (err) {
      console.error('Lỗi khi tải chi tiết phiếu đặt:', err);
      toast.error(err?.message || 'Không thể tải chi tiết phiếu đặt.');
      setIsDetailOpen(false);
    } finally {
      setDetailLoading(false);
    }
  };

  // ─── Copy ticket ID ─────────────────────────
  const handleCopyTicketId = (id) => {
    navigator.clipboard.writeText(id);
    setCopiedTicketId(id);
    toast.success('Đã sao chép mã vé!');
    setTimeout(() => setCopiedTicketId(''), 2000);
  };

  // ─── Pending payment recovery (NC-11) ──────
  const resolveGatewayForBooking = async (booking) => {
    const txs = Array.isArray(booking?.GiaoDichs) ? booking.GiaoDichs : [];
    const sortedTxs = [...txs].sort(
      (a, b) => new Date(b?.NgayGiaoDich || 0).getTime() - new Date(a?.NgayGiaoDich || 0).getTime(),
    );
    const preferredRaw = String(sortedTxs[0]?.PhuongThuc || '').toUpperCase();
    const preferred = preferredRaw === 'PAYOS' || preferredRaw === 'VNPAY' ? preferredRaw : '';

    let availability = { PAYOS: true, VNPAY: true };
    try {
      const gateways = await getPaymentGateways();
      if (Array.isArray(gateways)) {
        availability = Object.fromEntries(gateways.map((g) => [String(g.provider || '').toUpperCase(), Boolean(g.available)]));
      } else if (gateways && typeof gateways === 'object') {
        availability = {
          PAYOS: Boolean(gateways.payos?.enabled ?? gateways.PAYOS?.available ?? gateways.PAYOS),
          VNPAY: Boolean(gateways.vnpay?.enabled ?? gateways.VNPAY?.available ?? gateways.VNPAY),
        };
      }
    } catch {
      // Fallback to preferred gateway and let payment endpoint validate availability.
    }

    if (preferred && availability[preferred]) return preferred;
    if (availability.PAYOS) return 'PAYOS';
    if (availability.VNPAY) return 'VNPAY';
    return '';
  };

  const handleResumePayment = async (booking) => {
    if (!booking?.MaPhieuDat || resumingBookingId) return;
    const nowCheck = new Date();
    const showtimeStart = getShowtimeStartFromBooking(booking);
    if (!isResumablePendingBooking(booking, nowCheck, showtimeStart)) {
      const started = showtimeStart && showtimeStart.getTime() <= nowCheck.getTime();
      toast.error(
        started
          ? 'Suất chiếu đã bắt đầu, không thể tiếp tục thanh toán.'
          : 'Đơn đặt vé đã hết hạn giữ ghế, không thể tiếp tục thanh toán.',
      );
      await fetchBookingsAndRefunds(false);
      return;
    }

    setResumingBookingId(booking.MaPhieuDat);
    const toastId = toast.loading('Đang mở lại giao dịch thanh toán...');
    try {
      const provider = await resolveGatewayForBooking(booking);
      if (!provider) {
        toast.error('Hiện không có cổng thanh toán trực tuyến khả dụng.');
        return;
      }

      if (provider === 'VNPAY') {
        const res = await createVNPayPayment(booking.MaPhieuDat);
        if (!res?.paymentUrl) {
          throw new Error('VNPay không trả về URL thanh toán.');
        }
        toast.dismiss(toastId);
        window.location.assign(res.paymentUrl);
        return;
      }

      const res = await createPayOSPayment(booking.MaPhieuDat);
      toast.dismiss(toastId);
      setIsDetailOpen(false);
      setPayOSData({ ...res, maPhieuDat: booking.MaPhieuDat });
      setShowPayOSModal(true);
    } catch (err) {
      toast.error(getPaymentErrorMessage(err, 'thanh toán'));
    } finally {
      toast.dismiss(toastId);
      setResumingBookingId(null);
    }
  };

  const handleOpenCancelPendingConfirm = (maPhieuDat) => {
    setPendingCancelBookingId(maPhieuDat);
  };

  const handleConfirmCancelPending = async () => {
    if (!pendingCancelBookingId || isCancellingPending) return;
    const targetId = pendingCancelBookingId;
    setIsCancellingPending(true);
    const toastId = toast.loading('Đang hủy đơn chờ thanh toán...');
    try {
      await cancelBooking(targetId, {});
      toast.success('Đã hủy đơn chờ thanh toán và nhả ghế.');
      setPendingCancelBookingId(null);
      if (isDetailOpen && bookingDetail?.MaPhieuDat === targetId) {
        setIsDetailOpen(false);
      }
      await fetchBookingsAndRefunds(false);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Không thể hủy đơn chờ thanh toán.'));
    } finally {
      toast.dismiss(toastId);
      setIsCancellingPending(false);
    }
  };

  const handleViewRefundsTab = () => {
    setIsDetailOpen(false);
    setActiveTab('refunds');
  };

  const handlePayOSResumeSuccess = async () => {
    const completedId = payOSData?.maPhieuDat;
    setShowPayOSModal(false);
    setPayOSData(null);
    setActiveTab('upcoming');
    await fetchBookingsAndRefunds(false);
    if (completedId) {
      handleOpenDetail(completedId);
    }
  };

  const handlePayOSResumeLatePayment = async () => {
    await fetchBookingsAndRefunds(false);
    setActiveTab('refunds');
  };

  const handlePayOSResumeTimeout = async () => {
    setShowPayOSModal(false);
    setPayOSData(null);
    await fetchBookingsAndRefunds(false);
  };

  // ─── Cancel booking ─────────────────────────
  const handleOpenCancelModal = (maPhieuDat) => {
    setIsDetailOpen(false);
    selectedBookingIdRef.current = maPhieuDat;
    setSelectedBookingId(maPhieuDat);
    setCancelReason('');
    setIsCancelModalOpen(true);
  };

  const handleCancelBookingSubmit = async (e, bankInfo) => {
    e.preventDefault();
    const targetBookingId = selectedBookingIdRef.current || selectedBookingId;
    if (!targetBookingId || isSubmittingCancelRef.current) return;
    isSubmittingCancelRef.current = true;
    setIsSubmittingCancel(true);
    const toastId = toast.loading('Đang gửi yêu cầu hoàn tiền...');
    try {
      const payload = {
        ...bankInfo,
      };
      if (cancelReason.trim()) {
        payload.LyDoHoan = cancelReason.trim();
      }
      await cancelBooking(targetBookingId, payload);
      toast.success('Đã gửi yêu cầu hoàn tiền. Vé của bạn đang chờ quản trị viên duyệt.');
      if (selectedBookingIdRef.current === targetBookingId) {
        setIsCancelModalOpen(false);
      }
      await fetchBookingsAndRefunds(false);
      if (isDetailOpen && bookingDetail?.MaPhieuDat === targetBookingId) {
        handleOpenDetail(targetBookingId);
      }
    } catch (err) {
      console.error('Lỗi khi hủy vé:', err);
      toast.error(getErrorMessage(err, 'Gửi yêu cầu hoàn tiền thất bại.'));
    } finally {
      isSubmittingCancelRef.current = false;
      setIsSubmittingCancel(false);
      toast.dismiss(toastId);
    }
  };

  // ─── Save profile info ──────────────────────
  const handleSaveInfo = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        HoTen: userInfo.name || undefined,
        Email: userInfo.email || undefined,
        SoDienThoai: userInfo.phone || undefined,
      };
      if (userInfo.gender === 'Nam') payload.GioiTinh = true;
      else if (userInfo.gender === 'Nữ') payload.GioiTinh = false;
      if (userInfo.dob) payload.NgaySinh = userInfo.dob;

      const updated = await updateCustomerProfile(payload);
      setUserInfo({
        name: updated.HoTen || '',
        dob: parseDate(updated.NgaySinh),
        phone: updated.SoDienThoai || '',
        email: updated.Email || '',
        username: updated.TenDangNhap || userInfo.username,
        gender: updated.GioiTinh === true ? 'Nam' : updated.GioiTinh === false ? 'Nữ' : ''
      });
      localStorage.setItem('userName', updated.HoTen || '');
      localStorage.setItem('userInfo', JSON.stringify(updated));
      toast.success('Lưu thông tin khách hàng thành công!');
    } catch (err) {
      console.error('Lỗi cập nhật thông tin:', err);
      toast.error(err?.message || 'Cập nhật thông tin thất bại!');
    } finally {
      setSaving(false);
    }
  };

  // ─── Change password ────────────────────────
  const handleUpdatePassword = async (e) => {
    e.preventDefault();
    if (passwordData.newPassword.length < 6) {
      toast.error('Mật khẩu mới phải có ít nhất 6 ký tự!');
      return;
    }
    if (passwordData.newPassword !== passwordData.confirmPassword) {
      toast.error('Mật khẩu xác thực mới không trùng khớp!');
      return;
    }
    if (passwordData.newPassword === passwordData.oldPassword) {
      toast.error('Mật khẩu mới phải khác mật khẩu cũ!');
      return;
    }
    setChangingPassword(true);
    try {
      await changeCustomerPassword({
        MatKhauCu: passwordData.oldPassword,
        MatKhauMoi: passwordData.newPassword,
        XacNhanMatKhauMoi: passwordData.confirmPassword
      });
      toast.success('Đổi mật khẩu thành công! Vui lòng đăng nhập lại.');
      setPasswordData({ oldPassword: '', newPassword: '', confirmPassword: '' });
      setTimeout(() => {
        localStorage.removeItem('accessToken');
        localStorage.removeItem('refreshToken');
        localStorage.removeItem('userRole');
        localStorage.removeItem('userName');
        localStorage.removeItem('userCode');
        localStorage.removeItem('userInfo');
        navigate('/login');
      }, 1500);
    } catch (err) {
      console.error('Lỗi đổi mật khẩu:', err);
      toast.error(err?.message || 'Đổi mật khẩu thất bại!');
    } finally {
      setChangingPassword(false);
    }
  };

  // ─── Logout ─────────────────────────────────
  const handleLogoutSubmit = async () => {
    setIsLoggingOut(true);
    const toastId = toast.loading('Đang đăng xuất...');
    try {
      const refreshToken = localStorage.getItem('refreshToken');
      if (refreshToken) {
        await axiosClient.post('/auth/logout', { refreshToken });
      }
    } catch (e) {
      console.error('Logout API error:', e);
    } finally {
      setIsLoggingOut(false);
      setIsLogoutConfirmOpen(false);
      localStorage.removeItem('accessToken');
      localStorage.removeItem('refreshToken');
      localStorage.removeItem('userRole');
      localStorage.removeItem('userName');
      localStorage.removeItem('userCode');
      localStorage.removeItem('userInfo');
      toast.dismiss(toastId);
      toast.success('Đã đăng xuất tài khoản!');
      navigate('/login');
    }
  };

  // ─── Review (legacy stub) ────────────────────
  const openReviewModal = (movie) => {
    setSelectedMovie(movie);
    setRating(5);
    setComment('');
    setIsReviewOpen(true);
  };

  const handleReviewSubmit = (e) => {
    e.preventDefault();
    toast.success(`Đánh giá phim ${selectedMovie?.title} thành công!`);
    setIsReviewOpen(false);
  };

  // ────────────────────────────────────────────
  return (
    <div className="mx-auto grid min-h-screen max-w-7xl grid-cols-1 items-start gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[280px_1fr] lg:px-8">

      {/* SIDEBAR */}
      <ProfileSidebar
        userInfo={userInfo}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        upcomingCount={upcomingTickets.length}
        pastCount={pastTickets.length}
        refundCount={refundRequests.length}
        onLogout={() => setIsLogoutConfirmOpen(true)}
      />

      {/* MAIN CONTENT */}
      <div className="w-full min-w-0 flex flex-col gap-6 text-left">

        {activeTab === 'account' && (
          <ProfileInfoTab
            profileLoading={profileLoading}
            profileError={profileError}
            userInfo={userInfo}
            setUserInfo={setUserInfo}
            saving={saving}
            onSaveInfo={handleSaveInfo}
            passwordData={passwordData}
            setPasswordData={setPasswordData}
            changingPassword={changingPassword}
            onUpdatePassword={handleUpdatePassword}
          />
        )}

        {(activeTab === 'upcoming' || activeTab === 'past') && (
          <BookingHistoryTab
            activeTab={activeTab}
            bookings={bookings}
            bookingsLoading={bookingsLoading}
            bookingsError={bookingsError}
            refundRequests={refundRequests}
            now={now}
            resumingBookingId={resumingBookingId}
            onViewDetail={handleOpenDetail}
            onCancelBooking={handleOpenCancelModal}
            onResumePayment={handleResumePayment}
            onCancelPendingBooking={handleOpenCancelPendingConfirm}
            onViewRefunds={handleViewRefundsTab}
            onReview={openReviewModal}
          />
        )}

        {activeTab === 'refunds' && (
          <RefundRequestsTab
            refundRequests={refundRequests}
            bookingsLoading={bookingsLoading}
            onViewDetail={handleOpenDetail}
          />
        )}
      </div>

      {/* MODALS */}
      <BookingDetailModal
        isOpen={isDetailOpen}
        detailLoading={detailLoading}
        bookingDetail={bookingDetail}
        refundRequests={refundRequests}
        copiedTicketId={copiedTicketId}
        resumingBookingId={resumingBookingId}
        now={now}
        onClose={() => setIsDetailOpen(false)}
        onCopyTicketId={handleCopyTicketId}
        onCancelBooking={handleOpenCancelModal}
        onResumePayment={handleResumePayment}
        onCancelPendingBooking={handleOpenCancelPendingConfirm}
        onViewRefunds={handleViewRefundsTab}
      />

      {showPayOSModal && payOSData && (
        <PayOSModal
          key={payOSData.maGiaoDich || payOSData.orderCode}
          isOpen={showPayOSModal}
          onClose={() => { setShowPayOSModal(false); setPayOSData(null); }}
          maGiaoDich={payOSData.maGiaoDich}
          qrCode={payOSData.qrCode}
          checkoutUrl={payOSData.checkoutUrl}
          orderCode={payOSData.orderCode}
          amount={payOSData.amount}
          expiresAt={payOSData.expiresAt}
          onSuccess={handlePayOSResumeSuccess}
          onLatePaymentExit={handlePayOSResumeLatePayment}
          onCancel={() => { setShowPayOSModal(false); setPayOSData(null); }}
          onTimeout={handlePayOSResumeTimeout}
        />
      )}

      {isCancelModalOpen && (
        <CancelBookingModal
          key={`${selectedBookingId || 'cancel'}-${selectedBookingRefund?.MaHoanTien || 'new'}`}
          isOpen={isCancelModalOpen}
          cancelReason={cancelReason}
          onCancelReasonChange={setCancelReason}
          initialBankInfo={isResubmitRefund ? selectedBookingRefund : null}
          isResubmit={isResubmitRefund}
          isSubmitting={isSubmittingCancel}
          onClose={() => setIsCancelModalOpen(false)}
          onSubmit={handleCancelBookingSubmit}
        />
      )}

      {/* LEGACY REVIEW MODAL (unchanged) */}
      {isReviewOpen && (
        <div className="fixed inset-0 z-100 flex items-center justify-center overflow-y-auto bg-black/75 p-4 backdrop-blur-md animate-in fade-in duration-300">
          <div className="relative max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto overscroll-contain rounded-2xl border border-white/10 bg-[#020617]/95 p-5 shadow-2xl animate-in zoom-in-95 duration-300 sm:p-6">
            <button onClick={() => setIsReviewOpen(false)} className="absolute top-4 right-4 p-2 bg-white/5 hover:bg-red-600 rounded-full text-white transition-colors cursor-pointer">
              <X size={16} />
            </button>
            <div className="text-center mb-6">
              <h3 className="text-xl font-bold text-white uppercase tracking-tight mb-1">Đánh giá điện ảnh</h3>
              <p className="text-xs text-yellow-400 font-semibold truncate">Phim: {selectedMovie?.title}</p>
            </div>
            <form onSubmit={handleReviewSubmit} className="flex flex-col gap-5 text-left">
              <div className="flex flex-col items-center gap-2 bg-white/5 p-4 rounded-2xl border border-white/5">
                <p className="text-xs font-bold text-gray-400 uppercase tracking-wider">Bạn chấm phim này mấy sao?</p>
                <div className="flex gap-2 mt-1">
                  {[1, 2, 3, 4, 5].map((star) => {
                    const isLit = star <= (hoverRating || rating);
                    return (
                      <button
                        key={star} type="button"
                        onClick={() => setRating(star)}
                        onMouseEnter={() => setHoverRating(star)}
                        onMouseLeave={() => setHoverRating(0)}
                        className="text-gray-600 hover:scale-120 transition-transform cursor-pointer"
                      >
                        <Star size={28} fill={isLit ? '#fde047' : 'transparent'} className={isLit ? 'text-[#fde047] drop-shadow-[0_0_8px_rgba(253,224,71,0.5)]' : 'text-gray-500'} />
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-gray-400 pl-1">Nhận xét của bạn</label>
                <textarea required rows="4" placeholder="Hãy chia sẻ cảm nghĩ của bạn về nội dung bộ phim, diễn xuất, âm thanh kỹ xảo nhé..." value={comment} onChange={(e) => setComment(e.target.value)} className="w-full bg-white/5 border border-white/10 rounded-2xl p-4 text-sm text-white focus:outline-none focus:ring-2 focus:ring-yellow-400 focus:bg-white/10 transition-all resize-none leading-relaxed" />
              </div>
              <button type="submit" className="btn-bright w-full py-3 rounded-xl normal-case font-bold text-base shadow-[0_0_20px_rgba(253,224,71,0.3)] cursor-pointer mt-2">Gửi Đánh Giá Ngay</button>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(pendingCancelBookingId)}
        title="Hủy đơn chờ thanh toán"
        message="Bạn có chắc chắn muốn hủy đơn đặt vé chưa thanh toán này? Ghế đang giữ sẽ được nhả ngay lập tức."
        confirmText="Hủy đơn chờ"
        cancelText="Giữ lại"
        variant="danger"
        isLoading={isCancellingPending}
        onConfirm={handleConfirmCancelPending}
        onCancel={() => setPendingCancelBookingId(null)}
      />

      <ConfirmDialog
        isOpen={isLogoutConfirmOpen}
        title="Xác nhận đăng xuất"
        message="Bạn có chắc chắn muốn đăng xuất khỏi tài khoản của mình không?"
        confirmText="Đăng xuất"
        cancelText="Hủy bỏ"
        variant="danger"
        isLoading={isLoggingOut}
        onConfirm={handleLogoutSubmit}
        onCancel={() => setIsLogoutConfirmOpen(false)}
      />
    </div>
  );
};

export default Profile;
