import { useMemo, useSyncExternalStore } from 'react';
import toast from 'react-hot-toast';

const key = 'nexcinema.saved.v1';
const changed = 'nexcinema:saved';
const subscribe = (notify) => {
  window.addEventListener('storage', notify);
  window.addEventListener(changed, notify);
  return () => {
    window.removeEventListener('storage', notify);
    window.removeEventListener(changed, notify);
  };
};

const snapshot = () => {
  try { return localStorage.getItem(key) || '[]'; } catch { return '[]'; }
};

const read = (value) => {
  try {
    const list = JSON.parse(value);
    return Array.isArray(list) ? list.filter((item) => typeof item?.MaPhim === 'string' && typeof item?.TenPhim === 'string') : [];
  } catch { return []; }
};

/** Only public film metadata is saved on the current device. */
const useSavedMovies = () => {
  const value = useSyncExternalStore(subscribe, snapshot, () => '[]');
  const movies = useMemo(() => read(value), [value]);
  const toggle = ({ MaPhim, TenPhim, HinhAnh, TheLoai }) => {
    const current = read(snapshot());
    const added = !current.some((item) => item.MaPhim === MaPhim);
    const next = added ? [{ MaPhim, TenPhim, HinhAnh, TheLoai }, ...current].slice(0, 100)
      : current.filter((item) => item.MaPhim !== MaPhim);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      window.dispatchEvent(new Event(changed));
      toast.success(added ? 'Đã lưu phim trên thiết bị này' : 'Đã bỏ lưu phim', { id: 'saved-film', duration: 1800 });
    } catch { toast.error('Trình duyệt chưa cho phép lưu phim.'); }
  };
  return { movies, toggle };
};

export default useSavedMovies;
