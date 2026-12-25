import { PenLine, Star } from 'lucide-react';
import { hostedPreview } from '../../../utils/hostedPreview';

const ReviewSection = ({ error, retry, ratingSummary, reviews, onOpenReviewModal }) => (
  <section className="film-reviews" aria-labelledby="reviews-caption">
    <div>
      <h2 id="reviews-caption">Đánh giá từ khán giả</h2>
      {!hostedPreview && <button type="button" onClick={onOpenReviewModal} className="client-secondary-button">
        <PenLine size={16} /> Viết đánh giá
      </button>}
    </div>
    {ratingSummary.SoLuongDanhGia > 0 && (
      <p><strong>{ratingSummary.DiemTrungBinh}/5</strong> · {ratingSummary.SoLuongDanhGia} đánh giá</p>
    )}
    {error ? <p role="status">Chưa tải được đánh giá. <button type="button" className="client-secondary-button" onClick={retry}>Thử lại</button></p>
      : reviews.length === 0 ? <p>Chưa có đánh giá cho phim này.</p> : reviews.map(review => (
      <article key={review.MaDanhGia}>
        <header>
          <strong>{review.KhachHang?.HoTen || 'Khán giả'}</strong>
          <time dateTime={review.NgayTao}>{new Date(review.NgayTao).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}</time>
          <span>{review.SoSao} <Star size={15} fill="currentColor" aria-label="sao" /></span>
        </header>
        <p>{review.BinhLuan}</p>
      </article>
    ))}
  </section>
);

export default ReviewSection;
