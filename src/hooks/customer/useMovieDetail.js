import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { getMovieDetail, getMovieReviews, getMovieShowtimes, createReview } from '../../api/movieApi';
import { getMovieVisuals } from '../../utils/visualHelper';
import toast from 'react-hot-toast';

/**
 * useMovieDetail
 *
 * Fetches movie details, reviews, and showtimes concurrently.
 * Also owns review submission logic.
 *
 * @param {string} maPhim – movie ID from route params
 */
const useMovieDetail = (maPhim) => {
  const navigate = useNavigate();

  const [rawMovie, setRawMovie] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [ratingSummary, setRatingSummary] = useState({ DiemTrungBinh: 0, SoLuongDanhGia: 0 });
  const [showtimes, setShowtimes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failures, setFailures] = useState({});
  const [attempt, setAttempt] = useState(0);

  // ── Review modal state ────────────────────────────────────────────────────
  const [isReviewOpen, setIsReviewOpen] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [hoverRating, setHoverRating] = useState(0);
  const [isReviewSubmitting, setIsReviewSubmitting] = useState(false);

  // ── Fetch all movie data ──────────────────────────────────────────────────
  useEffect(() => {
    if (!maPhim) return;

    let cancelled = false;
    const fetchMovieData = async () => {
      setLoading(true);
      try {
        const [movieRes, reviewsRes, showtimesRes] = await Promise.all([
          getMovieDetail(maPhim),
          getMovieReviews(maPhim).catch(() => null),
          getMovieShowtimes(maPhim).catch(() => null),
        ]);
        if (cancelled) return;
        setFailures({ schedule: showtimesRes === null, reviews: reviewsRes === null });
        setRawMovie(movieRes);
        setReviews(reviewsRes?.data || []);
        setRatingSummary(reviewsRes?.ratingSummary || { DiemTrungBinh: 0, SoLuongDanhGia: 0 });
        setShowtimes(showtimesRes || []);
      } catch (err) {
        if (cancelled) return;
        setFailures({ movie: err?.message || 'Chưa tải được thông tin bộ phim.' });
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchMovieData();
    return () => { cancelled = true; };
  }, [maPhim, attempt]);

  // ── Derived movie object (backward-compatible) ────────────────────────────
  const movie = useMemo(() => {
    if (!rawMovie) return null;
    const visuals = getMovieVisuals(rawMovie);
    return {
      ...rawMovie,
      _id: rawMovie.MaPhim,
      id: rawMovie.MaPhim,
      title: rawMovie.TenPhim,
      poster_path: visuals.poster,
      backdrop_path: visuals.backdrop,
      release_date: rawMovie.NgayKhoiChieu
        ? new Date(rawMovie.NgayKhoiChieu).toLocaleDateString('vi-VN', { timeZone: 'UTC' })
        : '',
      runtime: rawMovie.ThoiLuong,
      genres: rawMovie.TheLoai
        ? rawMovie.TheLoai.split(',').map((g) => ({ name: g.trim() }))
        : [],
      videoUrl: visuals.trailer,
    };
  }, [rawMovie]);

  // ── Review handlers ───────────────────────────────────────────────────────
  const handleOpenReviewModal = () => {
    const token = localStorage.getItem('accessToken');
    const role = localStorage.getItem('userRole');
    if (!token || role !== 'CUSTOMER') {
      toast.error('Vui lòng đăng nhập tài khoản khách hàng để đánh giá phim!');
      navigate('/login', { state: { from: `/movie/${maPhim}` } });
      return;
    }
    setRating(5);
    setComment('');
    setIsReviewOpen(true);
  };

  const handleReviewSubmit = async (e) => {
    e.preventDefault();
    const token = localStorage.getItem('accessToken');
    const role = localStorage.getItem('userRole');
    if (!token || role !== 'CUSTOMER') {
      toast.error('Phiên đăng nhập không hợp lệ hoặc bạn không phải là khách hàng!');
      navigate('/login', { state: { from: `/movie/${maPhim}` } });
      return;
    }
    if (rating < 1 || rating > 5) {
      toast.error('Số sao đánh giá phải từ 1 đến 5!');
      return;
    }
    setIsReviewSubmitting(true);
    const toastId = toast.loading('Đang gửi đánh giá...');
    try {
      const payload = { MaPhim: rawMovie?.MaPhim || maPhim, SoSao: Number(rating) };
      if (comment.trim()) payload.BinhLuan = comment.trim();
      await createReview(payload);
      toast.success('Đánh giá phim thành công!');
      setIsReviewOpen(false);
      setComment('');
      setRating(5);
      // A later read failure must never invite a duplicate submission.
      const reviewsRes = await getMovieReviews(maPhim).catch(() => null);
      setFailures(current => ({ ...current, reviews: !reviewsRes }));
      if (reviewsRes) {
        setReviews(reviewsRes.data || []);
        setRatingSummary(reviewsRes.ratingSummary || { DiemTrungBinh: 0, SoLuongDanhGia: 0 });
      }
    } catch (err) {
      console.error('Lỗi khi gửi đánh giá:', err);
      if (err.response?.status === 401 || err.response?.status === 403) {
        toast.error('Phiên đăng nhập đã hết hạn hoặc không hợp lệ. Vui lòng đăng nhập lại.');
        navigate('/login', { state: { from: `/movie/${maPhim}` } });
      } else {
        toast.error(err.response?.data?.message || err.message || 'Gửi đánh giá thất bại.');
      }
    } finally {
      setIsReviewSubmitting(false);
      toast.dismiss(toastId);
    }
  };

  return {
    // Data
    rawMovie,
    movie,
    reviews,
    ratingSummary,
    showtimes,
    loading,
    failures,
    retry: () => setAttempt(n => n + 1),
    // Review modal state
    isReviewOpen,
    rating,
    comment,
    hoverRating,
    isReviewSubmitting,
    // Review actions
    handleOpenReviewModal,
    handleReviewSubmit,
    onCloseReview: () => setIsReviewOpen(false),
    onSetRating: setRating,
    onHoverRating: setHoverRating,
    onSetComment: setComment,
  };
};

export default useMovieDetail;
