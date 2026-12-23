import { useId } from 'react';
import { Loader2, Star } from 'lucide-react';
import BaseModal from '../../../components/common/BaseModal';

/**
 * ReviewModal — overlay form for submitting a movie review.
 * Built on the unified BaseModal shell.
 */
const ReviewModal = ({
  isOpen,
  movieTitle,
  rating,
  hoverRating,
  comment,
  isSubmitting,
  onClose,
  onSetRating,
  onHoverRating,
  onSetComment,
  onSubmit,
}) => {
  const formId = useId();

  const ratingLabels = {
    1: 'Rất tệ',
    2: 'Tệ',
    3: 'Bình thường',
    4: 'Hay',
    5: 'Tuyệt vời!',
  };

  return (
    <BaseModal
      isOpen={isOpen}
      onClose={onClose}
      size="default"
      eyebrow="Viết đánh giá phim"
      title={movieTitle}
      disableClose={isSubmitting}
      footer={(
        <>
          <span className="text-[11px] text-neutral-500">Tránh tiết lộ nội dung (spoil)</span>
          <div>
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="rounded-lg border border-neutral-300 bg-white px-5 py-2.5 text-sm font-semibold text-neutral-700 transition hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              form={formId}
              disabled={isSubmitting}
              className="client-primary-button px-6 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Đang gửi…
                </>
              ) : (
                'Gửi đánh giá'
              )}
            </button>
          </div>
        </>
      )}
    >
      <form id={formId} onSubmit={onSubmit} className="flex flex-col gap-5">
        <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-neutral-200 bg-neutral-50 py-5">
          <p className="text-xs font-bold uppercase tracking-wider text-neutral-600">
            Chọn số sao đánh giá
          </p>
          <div className="mt-1 flex items-center gap-2">
            {[1, 2, 3, 4, 5].map((starNum) => {
              const isHighlighted = hoverRating >= starNum || (!hoverRating && rating >= starNum);
              return (
                <button
                  key={starNum}
                  type="button"
                  onClick={() => onSetRating(starNum)}
                  onMouseEnter={() => onHoverRating(starNum)}
                  onMouseLeave={() => onHoverRating(0)}
                  aria-label={`Đánh giá ${starNum} sao`}
                  className="cursor-pointer transition-transform hover:scale-110 active:scale-95 focus:outline-hidden"
                >
                  <Star
                    size={34}
                    fill={isHighlighted ? '#f59e0b' : 'none'}
                    className={isHighlighted ? 'text-amber-500' : 'text-neutral-300 transition-colors'}
                  />
                </button>
              );
            })}
          </div>
          <span className="mt-1 text-sm font-bold text-amber-700">
            {ratingLabels[hoverRating || rating] || ''}
          </span>
        </div>

        <div className="flex flex-col gap-2">
          <label className="text-xs font-bold uppercase tracking-wider text-neutral-700">
            Bình luận phim
          </label>
          <textarea
            value={comment}
            onChange={(e) => onSetComment(e.target.value)}
            maxLength={255}
            placeholder="Chia sẻ cảm nghĩ của bạn về bộ phim này... (Không bắt buộc, tối đa 255 ký tự)"
            className="min-h-[120px] w-full resize-none rounded-xl border border-neutral-300 bg-white p-3.5 text-sm leading-relaxed text-neutral-900 placeholder:text-neutral-400 transition focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-100"
          />
          <div className="flex items-center justify-between text-xs text-neutral-500">
            <span>Giữ bình luận lịch sự, đúng tiêu chuẩn cộng đồng.</span>
            <span className={comment.length >= 240 ? 'font-bold text-red-600' : ''}>
              {comment.length}/255
            </span>
          </div>
        </div>
      </form>
    </BaseModal>
  );
};

export default ReviewModal;
