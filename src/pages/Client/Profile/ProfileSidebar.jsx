import { Ticket, History, RotateCcw, User, LogOut } from 'lucide-react';
import { hostedPreview } from '../../../utils/hostedPreview';

const ProfileSidebar = ({ userInfo, activeTab, onTabChange, upcomingCount, pastCount, refundCount, onLogout }) => {
  const label = userInfo.name || userInfo.username;
  const initials = label.split(/\s+/).slice(-2).map(word => word[0]).join('').toUpperCase();
  const items = [
    { key: 'upcoming', icon: <Ticket size={18} />, label: 'Sắp xem', count: upcomingCount },
    { key: 'past', icon: <History size={18} />, label: 'Lịch sử', count: pastCount },
    { key: 'refunds', icon: <RotateCcw size={18} />, label: 'Hoàn tiền', count: refundCount },
    { key: 'account', icon: <User size={18} />, label: 'Tài khoản' },
  ];
  return (
    <aside className="wallet-nav">
      <div className="wallet-user">
        <span aria-hidden="true">{initials || <User size={18} />}</span>
        <div><strong>{label}</strong>{userInfo.username && <small>@{userInfo.username}</small>}</div>
      </div>
      <nav aria-label="Tài khoản và vé">
        {items.filter(item => !hostedPreview || ['upcoming', 'past'].includes(item.key)).map(item => (
          <button key={item.key} type="button" aria-current={activeTab === item.key ? 'page' : undefined}
            onClick={() => onTabChange(item.key)}>
            {item.icon}{item.label}{item.count > 0 && <small>{item.count}</small>}
          </button>
        ))}
      </nav>
      <button className="wallet-logout" type="button" onClick={onLogout}><LogOut size={18} />Đăng xuất</button>
    </aside>
  );
};

export default ProfileSidebar;
