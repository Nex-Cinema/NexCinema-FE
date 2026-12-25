import { useMemo, useState } from 'react';
import { upcoming } from '../../utils/cinemaCalendar';
import useCinemaClock from './useCinemaClock';

const DAYS_OF_WEEK = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const toDateId = (value) => new Date(value).toISOString().slice(0, 10);

/** Gom suất chiếu theo ngày và quản lý lựa chọn hiện tại. */
const useMovieShowtimes = (showtimes = [], preferredShowtimeId, browsing) => {
  const now = useCinemaClock(browsing);
  const [selection, setSelection] = useState({ dateId: '', slotId: '' });

  const future = useMemo(() => {
    return showtimes.filter(slot => upcoming(slot, now)).sort((a, b) => a.GioChieu.localeCompare(b.GioChieu));
  }, [showtimes, now]);

  const groupedShowtimes = useMemo(() => future.reduce((groups, showtime) => {
    const dateId = toDateId(showtime.NgayChieu);
    groups[dateId] ??= [];
    groups[dateId].push(showtime);
    return groups;
  }, {}), [future]);

  const realDates = useMemo(() => Object.keys(groupedShowtimes).sort().map((dateId) => {
    const date = new Date(dateId);
    return { id: dateId, dayName: DAYS_OF_WEEK[date.getUTCDay()], dateNum: date.getUTCDate() };
  }), [groupedShowtimes]);

  const preferred = useMemo(() => {
    const showtime = future.find((item) => item.MaSuatChieu === preferredShowtimeId);
    if (!showtime) return null;
    const dateId = toDateId(showtime.NgayChieu);
    const slotIndex = (groupedShowtimes[dateId] || []).findIndex((item) => item.MaSuatChieu === preferredShowtimeId);
    return { dateId, slotIndex: Math.max(0, slotIndex) };
  }, [groupedShowtimes, preferredShowtimeId, future]);

  const selectedDateId = groupedShowtimes[selection.dateId]
    ? selection.dateId
    : (preferred?.dateId || realDates[0]?.id || '');
  const availableSlots = useMemo(() => (groupedShowtimes[selectedDateId] || []).map((showtime) => ({
    ...showtime,
    time: showtime.GioChieu,
    showId: showtime.MaSuatChieu,
  })), [groupedShowtimes, selectedDateId]);
  const selectedSlotIndex = selection.slotId
    ? availableSlots.findIndex(slot => slot.showId === selection.slotId)
    : (selection.dateId ? 0 : preferred?.slotIndex || 0);

  const handleSelectDate = (dateId) => setSelection({ dateId, slotId: '' });
  const setSelectedSlotIndex = (slotIndex) => setSelection((current) => ({
    dateId: selectedDateId || current.dateId,
    slotId: availableSlots[slotIndex]?.showId,
  }));

  return {
    realDates,
    selectedDateId,
    availableSlots,
    selectedSlotIndex,
    setSelectedSlotIndex,
    handleSelectDate,
    hasShowtimes: future.length > 0,
    preferredUnavailable: Boolean(preferredShowtimeId && !preferred),
  };
};

export default useMovieShowtimes;
