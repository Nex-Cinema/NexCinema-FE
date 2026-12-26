import { useEffect, useState } from 'react';
import { AudioLines, Heart, LogOut, Menu, Search, UserRound, X } from 'lucide-react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import axiosClient from '../api/axiosClient';
import Brand from './Client/Brand';
import FilmFinder from './Client/FilmFinder';
import useSavedMovies from '../hooks/customer/useSavedMovies';
import { clearAssistantSession } from '../utils/assistantStorage';

const navItems = [
  ['/', 'Trang chủ'], ['/movies/now-showing', 'Phim đang chiếu'], ['/movies/coming-soon', 'Sắp chiếu'],
];

const Navbar = ({ onOpenAssistant }) => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [panel, setPanel] = useState('');
  const [scrolled, setScrolled] = useState(() => window.scrollY > 50);
  const { movies } = useSavedMovies();
  const isCustomer = Boolean(localStorage.getItem('accessToken') && localStorage.getItem('userRole') === 'CUSTOMER');
  const close = () => setPanel('');

  useEffect(() => {
    const scroll = () => setScrolled(window.scrollY > 50);
    const onKey = (event) => {
      if (event.key === 'Escape' && panel === 'menu') close();
      if ((event.metaKey || event.ctrlKey) && event.key === 'k' && !document.querySelector('dialog[open]')) {
        event.preventDefault();
        setPanel('search');
      }
    };
    window.addEventListener('scroll', scroll, { passive: true });
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('scroll', scroll);
      window.removeEventListener('keydown', onKey);
    };
  }, [panel]);

  const handleLogout = async () => {
    const toastId = toast.loading('Đang đăng xuất…');
    try {
      const refreshToken = localStorage.getItem('refreshToken');
      if (refreshToken) await axiosClient.post('/auth/logout', { refreshToken });
    } catch {
      // The local session is cleared even if it has already expired.
    } finally {
      ['accessToken', 'refreshToken', 'userRole', 'userName', 'userCode', 'userInfo'].forEach(key => localStorage.removeItem(key));
      clearAssistantSession();
      toast.success('Đã đăng xuất', { id: toastId });
      navigate('/login');
    }
  };
  const links = <>
    {navItems.map(([to, label]) => <NavLink key={to} to={to} onClick={close} end>{label}</NavLink>)}
    <Link to="/#lich-chieu-section" onClick={close}>Lịch chiếu</Link>
  </>;

  return (
    <header className={`cinema-nav ${pathname === '/' && !scrolled && panel !== 'menu' ? 'on-screen' : ''}`}>
      <div className="cinema-width nav-inner">
        <Brand compact />
        <nav aria-label="Điều hướng chính">{links}</nav>
        <div className="nav-tools">
          <button type="button" onClick={() => { close(); onOpenAssistant(); }} className="nav-nex" aria-label="Mở trợ lý Nex AI">
            <AudioLines size={18} /> <span>Nex AI</span>
          </button>
          <button type="button" onClick={() => setPanel('search')} className="icon-control" title="Tìm phim (Ctrl K)" aria-label="Tìm phim"><Search size={20} /></button>
          <button type="button" onClick={() => setPanel('saved')} className="icon-control nav-saved" aria-label="Phim đã lưu">
            <Heart size={20} />{movies.length > 0 && <i />}
          </button>
          <Link to={isCustomer ? '/profile' : '/login'} state={isCustomer ? { activeTab: 'upcoming' } : undefined} className="nav-login">
            <UserRound size={17} />{isCustomer ? 'Vé của tôi' : 'Đăng nhập'}
          </Link>
          {isCustomer && <button type="button" className="icon-control nav-logout" title="Đăng xuất" onClick={handleLogout}><LogOut size={18} /></button>}
          <button type="button" aria-label={panel === 'menu' ? 'Đóng menu' : 'Mở menu'} aria-expanded={panel === 'menu'}
            className="icon-control nav-menu" onClick={() => setPanel(panel === 'menu' ? '' : 'menu')}>
            {panel === 'menu' ? <X /> : <Menu />}
          </button>
        </div>
      </div>
      {panel === 'menu' && (
        <>
          <button type="button" className="menu-shade" onClick={close} aria-label="Đóng điều hướng" />
          <nav aria-label="Điều hướng di động" className="nav-mobile">
            {links}
            <button type="button" onClick={() => setPanel('saved')}>Phim đã lưu ({movies.length})</button>
            <Link to={isCustomer ? '/profile' : '/login'} state={isCustomer ? { activeTab: 'upcoming' } : undefined} onClick={close}>{isCustomer ? 'Vé của tôi' : 'Đăng nhập'}</Link>
            {isCustomer && <button type="button" onClick={handleLogout}>Đăng xuất</button>}
          </nav>
        </>
      )}
      {(panel === 'search' || panel === 'saved') && <FilmFinder saved={panel === 'saved'} onClose={close} onAsk={onOpenAssistant} />}
    </header>
  );
};

export default Navbar;
