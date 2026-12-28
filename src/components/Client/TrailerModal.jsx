import { useState } from 'react';
import { ExternalLink, RefreshCw, X } from 'lucide-react';
import BaseModal from '../common/BaseModal';
import { getYoutubeEmbedUrl, youtubeId } from '../../utils/video';
import { hostedPreview } from '../../utils/hostedPreview';

const TrailerModal = ({ embedUrl, onClose }) => {
  // Some mobile networks cannot resolve the privacy-enhanced domain.
  // Switch only on user action. Never run two players for the same trailer.
  const [privacy, setPrivacy] = useState(!hostedPreview);
  const id = youtubeId(embedUrl);
  if (!id) return null;
  const player = getYoutubeEmbedUrl(embedUrl, privacy);

  return (
    <BaseModal native isOpen panelClassName="nex-trailer" ariaLabel="Trailer phim" onClose={onClose}>
      <div className="client-trailer-dialog">
        <button type="button" className="client-trailer-close" onClick={onClose} aria-label="Đóng trailer">
          <X size={21} strokeWidth={1.8} />
        </button>
        <div className="trailer-actions">
          <a href={`https://www.youtube.com/watch?v=${id}`} target="_blank" rel="noopener noreferrer">
            Mở trên YouTube <ExternalLink size={15} />
          </a>
          <button type="button" onClick={() => setPrivacy(value => !value)}
            title={privacy ? 'Dùng trình phát YouTube thông thường' : 'Dùng trình phát YouTube riêng tư'}>
            <RefreshCw size={15} /> Đổi trình phát
          </button>
        </div>
        <div className="client-trailer-frame">
          <iframe key={player} src={player} title="Trailer phim" allow="autoplay; encrypted-media; picture-in-picture"
            referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />
        </div>
      </div>
    </BaseModal>
  );
};

export default TrailerModal;
