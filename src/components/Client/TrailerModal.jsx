import { ExternalLink, X } from 'lucide-react';
import BaseModal from '../common/BaseModal';
import { youtubeId } from '../../utils/video';

const TrailerModal = ({ embedUrl, onClose }) => {
  const id = youtubeId(embedUrl);
  if (!id) return null;

  return (
    <BaseModal native isOpen panelClassName="nex-trailer" ariaLabel="Trailer phim" onClose={onClose}>
      <div className="client-trailer-dialog">
        <button type="button" className="client-trailer-close" onClick={onClose} aria-label="Đóng trailer">
          <X size={21} strokeWidth={1.8} />
        </button>
        <a className="trailer-external" href={`https://www.youtube.com/watch?v=${id}`} target="_blank" rel="noopener noreferrer">
          Mở trên YouTube <ExternalLink size={15} />
        </a>
        <div className="client-trailer-frame">
          <iframe src={embedUrl} title="Trailer phim" allow="autoplay; encrypted-media; picture-in-picture"
            referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />
        </div>
      </div>
    </BaseModal>
  );
};

export default TrailerModal;
