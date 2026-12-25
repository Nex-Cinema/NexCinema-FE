import PayOSModal from '../../../components/payment/PayOSModal';
import usePendingPayment from '../../../hooks/customer/usePendingPayment';
import useCinemaClock from '../../../hooks/customer/useCinemaClock';
import useWalletList from '../../../hooks/customer/useWalletList';
import { useState, useEffect, useRef } from 'react';
import ReviewModal from '../MovieDetails/ReviewModal';
import { createReview } from '../../../api/movieApi';
import toast from 'react-hot-toast';
import { useNavigate, useLocation } from 'react-router-dom';
import axiosClient from '../../../api/axiosClient';
import { getCustomerProfile, updateCustomerProfile, changeCustomerPassword } from '../../../api/accountApi';
import { getBookingHistory, getBookingDetail } from '../../../api/bookingHistoryApi';
import { cancelBooking, getMyRefundRequests } from '../../../api/refundApi';
import { isUpcomingBooking } from '../../../utils/refundLifecycleHelper';
import { ticketActions } from '../../../utils/ticketActions';
import { getShowtimeStartFromBooking } from '../../../utils/showtimeHelper';
import { hostedPreview } from '../../../utils/hostedPreview';

// Sub-components
import ProfileSidebar from './ProfileSidebar';
import ProfileInfoTab from './ProfileInfoTab';
import BookingHistoryTab from './BookingHistoryTab';
import BookingDetailModal from './BookingDetailModal';
import RefundRequestsTab from './RefundRequestsTab';
import RefundRequestModal from './RefundRequestModal';
import ConfirmDialog from '../../../components/common/ConfirmDialog';

// ─────────────────────────────────────────────
// Helper: parse "YYYY-MM-DD" from backend date
// ─────────────────────────────────────────────
const parseDate = (dStr) => {
  if (!dStr) return '';
  const d = new Date(dStr);
  if (isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
};

// ─────────────────────────────────────────────
// Profile container — owns all state & API calls
// ─────────────────────────────────────────────
const Profile = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [tab, setTab] = useState(null);
  const activeTab = tab?.key === location.key ? tab.name
    : hostedPreview ? 'upcoming' : location.state?.activeTab || 'account';
  const [isLogoutConfirmOpen, setIsLogoutConfirmOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const [sendingReview, setSendingReview] = useState(false);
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
  const history = useWalletList(getBookingHistory, location.key, 'MaPhieuDat', 'Chưa tải được lịch sử đặt vé.');
  const refunds = useWalletList(getMyRefundRequests, location.key, 'MaHoanTien', 'Chưa tải được trạng thái hoàn tiền.');
  const bookings = history.items;
  const refundRequests = refunds.loading || refunds.error || refunds.next ? null : refunds.items;
  const detailRequest = useRef(0);

  const [bookingDetail, setBookingDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [copiedTicketId, setCopiedTicketId] = useState('');

  // --- REFUND STATE ---
  const [refundTarget, setRefundTarget] = useState(null);
  const [refundReason, setRefundReason] = useState('');
  const [isSubmittingRefund, setIsSubmittingRefund] = useState(false);
  const submittingRefund = useRef(false);

  // ─── Computed ──────────────────────────────
  const now = new Date();

  const upcomingTickets = bookings.filter(item => {
    const s = getShowtimeStartFromBooking(item);
    return isUpcomingBooking(item, s, now);
  }).sort((a, b) => getShowtimeStartFromBooking(a) - getShowtimeStartFromBooking(b));
  const upcoming = new Set(upcomingTickets);
  const pastTickets = bookings.filter(item => !upcoming.has(item));

  // ─── Data fetching ──────────────────────────
  const refreshTickets = () => Promise.all([history.reload(), refunds.reload()]);
  const [profileAttempt, setProfileAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const fetchData = async () => {
      setProfileLoading(true);
      setProfileError(null);
      try {
        const data = await getCustomerProfile();
        if (!active) return;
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
        if (!active) return;
        setProfileError(err?.message || 'Không thể tải thông tin tài khoản.');
      } finally {
        if (active) setProfileLoading(false);
      }
    };
    fetchData();
    return () => { active = false; detailRequest.current += 1; };
  }, [location.key, profileAttempt]);

  // ─── Booking detail ─────────────────────────
  const handleOpenDetail = async (maPhieuDat) => {
    const request = ++detailRequest.current;
    setIsDetailOpen(true);
    setDetailLoading(true);
    setBookingDetail(null);
    try {
      const data = await getBookingDetail(maPhieuDat);
      if (request === detailRequest.current) setBookingDetail(data);
    } catch (err) {
      if (request !== detailRequest.current) return;
      toast.error(err?.message || 'Không thể tải chi tiết phiếu đặt.');
      setIsDetailOpen(false);
    } finally {
      if (request === detailRequest.current) setDetailLoading(false);
    }
  };

  const closeDetail = () => { detailRequest.current += 1; setIsDetailOpen(false); };
  const pending = usePendingPayment({
    now, refresh: refreshTickets, openDetail: handleOpenDetail, closeDetail,
    showTab: name => setTab({ name, key: location.key }),
  });

  const pendingTimer = pending.order || bookings.some(item => item.TrangThai === 'CHO_THANH_TOAN')
    || (isDetailOpen && bookingDetail?.TrangThai === 'CHO_THANH_TOAN');
  useCinemaClock(true, pendingTimer ? 1000 : 60000);

  // ─── Copy ticket ID ─────────────────────────
  const handleCopyTicketId = async (id) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedTicketId(id);
      toast.success('Đã sao chép mã vé!');
      setTimeout(() => setCopiedTicketId(''), 2000);
    } catch {
      toast.error('Không thể sao chép. Bạn có thể chọn mã và sao chép thủ công.');
    }
  };

  const openRefund = id => {
    const booking = bookings.find(item => item.MaPhieuDat === id)
      || (bookingDetail?.MaPhieuDat === id && bookingDetail);
    const { cancel, resubmit, refund } = ticketActions(booking, refundRequests);
    if (!cancel && !resubmit) return toast.error('Vé này không còn đủ điều kiện hoàn tiền.');
    setRefundReason('');
    setRefundTarget({ booking, cancel, refund });
  };

  // First request and corrections to a rejected request use the same booking lock.
  const handleRefundSubmit = async (event, bankInfo) => {
    event.preventDefault();
    if (!refundTarget || submittingRefund.current) return;
    const { booking, cancel } = refundTarget;
    const id = booking.MaPhieuDat;
    const actions = ticketActions(booking, refundRequests);
    if (cancel ? !actions.cancel : !actions.resubmit) return toast.error('Vui lòng kiểm tra lại hạn hoàn tiền của vé.');
    submittingRefund.current = true;
    setIsSubmittingRefund(true);
    const toastId = toast.loading('Đang gửi yêu cầu hoàn tiền…');
    try {
      const payload = { ...bankInfo };
      if (refundReason.trim()) payload.LyDoHoan = refundReason.trim();
      await cancelBooking(id, payload);
      toast.success('Đã gửi yêu cầu hoàn tiền. Rạp sẽ kiểm tra yêu cầu của bạn.');
      setRefundTarget(null);
      if (isDetailOpen && bookingDetail?.MaPhieuDat === id) handleOpenDetail(id);
      await refreshTickets();
    } catch (error) {
      toast.error(error.response?.data?.message || error.message || 'Chưa gửi được yêu cầu hoàn tiền.');
    } finally {
      submittingRefund.current = false;
      setIsSubmittingRefund(false);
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

  const openReviewModal = (movie) => {
    setSelectedMovie(movie);
    setRating(5);
    setHoverRating(0);
    setComment('');
    setIsReviewOpen(true);
  };

  const handleReviewSubmit = async (event) => {
    event.preventDefault();
    if (sendingReview || !selectedMovie?.MaPhim) return;
    setSendingReview(true);
    try {
      await createReview({
        MaPhim: selectedMovie.MaPhim,
        SoSao: rating,
        ...(comment.trim() && { BinhLuan: comment.trim() }),
      });
      toast.success('Đã gửi đánh giá của bạn.');
      setIsReviewOpen(false);
    } catch (error) {
      toast.error(error.response?.data?.message || error.message || 'Không gửi được đánh giá. Vui lòng thử lại.');
    } finally {
      setSendingReview(false);
    }
  };

  return (
    <div className="cinema-width wallet">
      {/* SIDEBAR */}
      <ProfileSidebar
        userInfo={userInfo}
        activeTab={activeTab}
        onTabChange={name => setTab({ name, key: location.key })}
        upcomingCount={upcomingTickets.length}
        pastCount={pastTickets.length}
        refundCount={refunds.items.length}
        onLogout={() => setIsLogoutConfirmOpen(true)}
      />

      {/* MAIN CONTENT */}
      <div className="w-full min-w-0 flex flex-col gap-6 text-left">

        {activeTab === 'account' && (
          <ProfileInfoTab
            profileLoading={profileLoading}
            onRetry={() => setProfileAttempt(count => count + 1)}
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
            {...pending.actions}
            activeTab={activeTab}
            bookings={activeTab === 'upcoming' ? upcomingTickets : pastTickets}
            history={history}
            refunds={refunds}
            refundRequests={refundRequests}
            now={now}
            onViewDetail={handleOpenDetail}
            onCancelBooking={openRefund}
            onRefundRequest={openRefund}
            onReview={openReviewModal}
          />
        )}

        {activeTab === 'refunds' && (
          <RefundRequestsTab
            history={refunds}
            onViewDetail={handleOpenDetail}
          />
        )}
      </div>

      {/* MODALS */}
      {pending.order && <PayOSModal order={pending.order} state={pending.qr.state}
        timeLeft={pending.qr.seconds} onClose={pending.closeQr} />}
      <ConfirmDialog
        isOpen={Boolean(pending.cancelId)}
        title="Hủy đơn chờ thanh toán"
        message="Bạn có muốn hủy đơn chưa thanh toán này? Rạp sẽ nhả ghế ngay khi hủy."
        confirmText="Hủy đơn chờ"
        cancelText="Giữ lại"
        variant="danger"
        isLoading={pending.cancelling}
        onConfirm={pending.confirmCancel}
        onCancel={pending.dismissCancel}
      />
      <BookingDetailModal
        {...pending.actions}
        now={now}
        isOpen={isDetailOpen && !refundTarget && !pending.cancelId && !pending.order}
        detailLoading={detailLoading}
        bookingDetail={bookingDetail}
        refundRequests={refundRequests}
        copiedTicketId={copiedTicketId}
        onClose={closeDetail}
        onCopyTicketId={handleCopyTicketId}
        onCancelBooking={openRefund}
        onRefundRequest={openRefund}
      />

      {refundTarget && (
        <RefundRequestModal
          key={refundTarget.booking.MaPhieuDat}
          isOpen
          cancel={refundTarget.cancel}
          booking={refundTarget.booking}
          initialBankInfo={refundTarget.refund}
          refundReason={refundReason}
          onRefundReasonChange={setRefundReason}
          isSubmitting={isSubmittingRefund}
          onClose={() => setRefundTarget(null)}
          onSubmit={handleRefundSubmit}
        />
      )}

      <ReviewModal
        isOpen={isReviewOpen}
        movieTitle={selectedMovie?.TenPhim}
        rating={rating}
        hoverRating={hoverRating}
        comment={comment}
        isSubmitting={sendingReview}
        onClose={() => { if (!sendingReview) setIsReviewOpen(false); }}
        onSetRating={setRating}
        onHoverRating={setHoverRating}
        onSetComment={setComment}
        onSubmit={handleReviewSubmit}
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
