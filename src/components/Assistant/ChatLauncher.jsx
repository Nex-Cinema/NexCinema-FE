import { MessageCircle } from 'lucide-react';

/**
 * Floating Nex AI launcher visible on all customer pages (including /booking/:id).
 * Never mounted in AdminLayout.
 */
const ChatLauncher = ({ onClick, messageCount = 0 }) => (
  <button
    type="button"
    className="nex-chat-fab"
    onClick={onClick}
    aria-label="Mở trợ lý Nex AI"
    title="Hỏi Nex AI về phim, suất chiếu & đặt vé"
  >
    <MessageCircle size={22} />
    <span>Nex AI</span>
    {messageCount > 0 && <i className="nex-chat-fab-dot" aria-hidden="true" />}
  </button>
);

export default ChatLauncher;
