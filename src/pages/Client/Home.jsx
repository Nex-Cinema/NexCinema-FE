import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import HomeHero from '../../components/Client/HomeHero';
import MovieSection from '../../components/Client/MovieSection';
import TodayShowtimes from '../../components/Client/TodayShowtimes';
import TrailerModal from '../../components/Client/TrailerModal';
import QuickBookingDock from '../../components/Client/QuickBookingDock';
import { hostedPreview } from '../../utils/hostedPreview';
import useHomeContent from '../../hooks/customer/useHomeContent';

const Home = () => {
  const { nowShowing, comingSoon, showtimes, isLoading, error, currentError, upcomingError, scheduleError, refreshing, reload } = useHomeContent();
  const { openAssistant } = useOutletContext();
  const [trailerUrl, setTrailerUrl] = useState('');

  if (isLoading) return <div className="client-page-state" role="status"><span className="client-loader" /><p>Đang tải lịch chiếu…</p></div>;
  if (error && hostedPreview) return (
    <div className="client-page-state px-5 text-center">
      <img alt="" src="/favicon.svg" width="48" height="48" />
      <h1 className="text-2xl font-bold text-(--client-text)">Chưa kết nối được với rạp</h1>
      <p className="max-w-md" role="status">Trang sẽ tự kết nối lại. Trong lúc chờ, bạn có thể ngồi thử trong phòng chiếu 3D.</p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <button type="button" onClick={reload} disabled={refreshing} className="client-primary-button">Thử lại</button>
        <a className="client-secondary-button" href="/seat-map-3d">Xem phòng chiếu 3D</a>
        <a className="client-secondary-button" href="/tour">Xem demo 43 giây</a>
      </div>
    </div>
  );
  if (error) return <div className="client-page-state"><p>{error}</p><button type="button" onClick={reload} className="client-primary-button">Thử lại</button></div>;

  return (
    <>
      <HomeHero movies={nowShowing.length ? nowShowing : comingSoon} upcomingOnly={!nowShowing.length}
        onPlayTrailer={setTrailerUrl} />
      <QuickBookingDock movies={nowShowing} showtimes={showtimes} onOpenAssistant={openAssistant} />
      <MovieSection nowShowing={nowShowing} comingSoon={comingSoon} currentError={currentError}
        upcomingError={upcomingError} refreshing={refreshing} reload={reload} />
      <TodayShowtimes showtimes={showtimes} scheduleError={scheduleError} refreshing={refreshing} reload={reload} />
      <TrailerModal embedUrl={trailerUrl} onClose={() => setTrailerUrl('')} />
    </>
  );
};

export default Home;
