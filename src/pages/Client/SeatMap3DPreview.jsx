import { useCallback, useMemo, useState } from 'react';
import { Box, Grid2x2, MonitorPlay, RotateCcw, X } from 'lucide-react';
import toast from 'react-hot-toast';
import SeatMap3D from '../../components/Seats/SeatMap3D';
import { CinemaSeat, SeatLegend } from '../../components/Seats/SeatVisuals';
import { isAislePosition, parseSeatMapStructure } from '../../utils/seatMapHelper';
import { formatVND } from '../../utils/formatHelper';
import demoPoster from '../../assets/mai.jpg';

const buildDemoRoom = ({ rows, cols, structure, vipRows, coupleRow, soldLabels = [], heldLabels = [] }) => {
  const soldSet = new Set(soldLabels);
  const heldSet = new Set(heldLabels);
  const seats = [];

  for (let r = 0; r < rows; r += 1) {
    const rowName = String.fromCharCode(65 + r);
    for (let c = 0; c < cols; c += 1) {
      if (isAislePosition(structure, r, c)) continue;

      const colNum = c + 1;
      const isCoupleRow = r === coupleRow;
      if (isCoupleRow && colNum % 2 === 0 && !isAislePosition(structure, r, c - 1)) {
        continue;
      }

      if (isCoupleRow && colNum < cols && !isAislePosition(structure, r, c + 1)) {
        const label = `${rowName}${colNum}-${rowName}${colNum + 1}`;
        const status = soldSet.has(label) ? 'DA_DAT' : heldSet.has(label) ? 'DANG_GIU' : 'TRONG';
        seats.push({
          MaGheSuatChieu: `demo-${label}`,
          TenGhe: label,
          SoThuTu: colNum,
          DoRongCot: 2,
          SucChua: 2,
          TenLoaiGhe: 'Ghế đôi',
          TrangThai: status,
          GiaVeTinhToan: 190000,
        });
        continue;
      }

      const label = `${rowName}${colNum}`;
      const isVip = vipRows.includes(r);
      const status = soldSet.has(label) ? 'DA_DAT' : heldSet.has(label) ? 'DANG_GIU' : 'TRONG';
      seats.push({
        MaGheSuatChieu: `demo-${label}`,
        TenGhe: label,
        SoThuTu: colNum,
        DoRongCot: 1,
        SucChua: 1,
        TenLoaiGhe: isVip ? 'VIP' : 'Thường',
        TrangThai: status,
        GiaVeTinhToan: isVip ? 95000 : 75000,
      });
    }
  }

  return {
    SoDoGhe: {
      TongHang: rows,
      TongCot: cols,
      CauTruc: JSON.stringify(structure),
    },
    Ghe: seats,
  };
};

const ROOM_PRESETS = [
  {
    id: 'demo-5x6',
    name: 'Phòng tiêu chuẩn (5×6)',
    description: '27 đơn vị ghế · 30 chỗ ngồi · hàng E ghế đôi',
    data: buildDemoRoom({
      rows: 5,
      cols: 6,
      structure: { aisles: { rows: [], cols: [], custom: [] }, couples: [{ row: 5, startCol: 1 }, { row: 5, startCol: 3 }, { row: 5, startCol: 5 }] },
      vipRows: [2, 3],
      coupleRow: 4,
      soldLabels: ['B3', 'B4', 'C3', 'E3-E4'],
      heldLabels: ['C4', 'D2'],
    }),
  },
  {
    id: 'large-8x10',
    name: 'Phòng lớn có lối đi (8×10)',
    description: 'Có lối đi giữa cột 5 & 6 · hàng H ghế đôi',
    data: buildDemoRoom({
      rows: 8,
      cols: 10,
      structure: { aisles: { rows: [4], cols: [5], custom: [] }, couples: [{ row: 8, startCol: 1 }, { row: 8, startCol: 3 }, { row: 8, startCol: 6 }, { row: 8, startCol: 8 }] },
      vipRows: [2, 4, 5, 6],
      coupleRow: 7,
      soldLabels: ['C3', 'C4', 'E6', 'E7', 'F3', 'F4', 'H3-H4'],
      heldLabels: ['E3', 'E4', 'G7'],
    }),
  },
];

const getSeatState = (seat) => {
  if (seat.TrangThai === 'DA_DAT') return 'sold';
  if (seat.TrangThai === 'DANG_GIU') return 'held';
  return 'available';
};

const PreviewSeatMap2D = ({ data, selectedSeats, onSeatClick }) => {
  const { rows, totalColumns, structure } = useMemo(() => {
    const grouped = data.Ghe.reduce((acc, seat) => {
      const row = seat.TenGhe.charAt(0);
      acc[row] ||= {};
      acc[row][Number(seat.SoThuTu)] = seat;
      return acc;
    }, {});
    return {
      rows: Object.entries(grouped).sort(([a], [b]) => a.localeCompare(b)),
      totalColumns: data.SoDoGhe.TongCot,
      structure: parseSeatMapStructure(data.SoDoGhe.CauTruc),
    };
  }, [data]);

  return (
    <div className="mx-auto flex min-h-full w-fit min-w-full items-center justify-center py-4">
      <div className="relative overflow-hidden rounded-[26px] bg-[linear-gradient(180deg,#fff_0%,#f8fafc_100%)] px-4 pb-6 pt-14 ring-1 ring-slate-200/80 shadow-sm sm:px-8">
        <div className="absolute inset-x-8 top-5 flex items-center gap-3">
          <span className="h-px flex-1 bg-gradient-to-r from-transparent to-red-200" />
          <div className="flex items-center gap-2 rounded-full bg-red-50 px-4 py-1.5 text-[10px] font-black uppercase tracking-[.18em] text-(--client-primary)"><MonitorPlay size={14} /> Màn hình</div>
          <span className="h-px flex-1 bg-gradient-to-l from-transparent to-red-200" />
        </div>
        <div className="flex flex-col gap-2">
          {rows.map(([rowName, columns], rowIndex) => (
            <div key={rowName} className="flex items-center gap-2">
              <span className="w-7 text-center font-mono text-[11px] font-black text-slate-400">{rowName}</span>
              {Array.from({ length: totalColumns }, (_, columnIndex) => {
                const seat = columns[columnIndex + 1];
                const coveringSeat = Object.values(columns).find((item) => {
                  const start = Number(item.SoThuTu);
                  return start < columnIndex + 1 && start + (Number(item.DoRongCot) || 1) > columnIndex + 1;
                });
                if (coveringSeat) return null;
                if (!seat || isAislePosition(structure, rowIndex, columnIndex)) {
                  return <span key={`${rowName}-${columnIndex}`} className="h-11 w-11 shrink-0" />;
                }
                const state = getSeatState(seat);
                const selected = selectedSeats.some((item) => item.MaGheSuatChieu === seat.MaGheSuatChieu);
                return (
                  <CinemaSeat
                    key={seat.MaGheSuatChieu}
                    label={seat.TenGhe}
                    typeName={seat.TenLoaiGhe}
                    state={state}
                    selected={selected}
                    disabled={state !== 'available'}
                    onClick={() => onSeatClick(seat)}
                  />
                );
              })}
              <span className="w-7 text-center font-mono text-[11px] font-black text-slate-400">{rowName}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

const SCREEN_PREVIEW_MODES = [
  { id: 'poster', label: 'Ảnh preview', poster: demoPoster },
  { id: 'white', label: 'Màn trắng', poster: '' },
];

const SeatMap3DPreview = () => {
  const [presetId, setPresetId] = useState(ROOM_PRESETS[0].id);
  const [screenModeId, setScreenModeId] = useState(SCREEN_PREVIEW_MODES[0].id);
  const [selectedSeats, setSelectedSeats] = useState([]);
  const [viewMode, setViewMode] = useState('3d');
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  const activePreset = useMemo(
    () => ROOM_PRESETS.find((item) => item.id === presetId) || ROOM_PRESETS[0],
    [presetId],
  );
  const activeScreenMode = useMemo(
    () => SCREEN_PREVIEW_MODES.find((item) => item.id === screenModeId) || SCREEN_PREVIEW_MODES[0],
    [screenModeId],
  );

  const totalAmount = selectedSeats.reduce((sum, seat) => sum + seat.GiaVeTinhToan, 0);
  const totalCapacity = selectedSeats.reduce((sum, seat) => sum + Math.max(1, Number(seat.SucChua) || 1), 0);

  const handleSwitchPreset = (nextId) => {
    setPresetId(nextId);
    setSelectedSeats([]);
  };

  const handleSeatClick = useCallback((seat) => {
    if (seat.TrangThai !== 'TRONG') return;
    setSelectedSeats((current) => {
      const exists = current.some((item) => item.MaGheSuatChieu === seat.MaGheSuatChieu);
      if (exists) {
        toast(`Đã hủy chọn ghế ${seat.TenGhe}`, { icon: '↩️' });
        return current.filter((item) => item.MaGheSuatChieu !== seat.MaGheSuatChieu);
      }
      toast.success(`Đã chọn ghế ${seat.TenGhe}`);
      return [...current, seat];
    });
  }, []);

  const handleRemoveSeat = useCallback((seatId) => {
    setSelectedSeats((current) => current.filter((item) => item.MaGheSuatChieu !== seatId));
  }, []);

  const handleWebGLUnavailable = useCallback(() => {
    setWebglUnavailable(true);
    setViewMode('2d');
    toast.error('Trình duyệt không hỗ trợ WebGL, đã chuyển sang chế độ 2D.');
  }, []);

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-4.5rem)] w-full max-w-[1180px] flex-col gap-3 px-4 py-4 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-neutral-200 bg-white px-4 py-3 shadow-xs">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-[.2em] text-(--client-primary)">Màn hình kiểm thử 3D</span>
          <h1 className="text-xl font-extrabold tracking-tight text-neutral-950">Sơ đồ chọn ghế 3D</h1>
          <p className="mt-0.5 text-xs text-neutral-500">
            Xoay camera 360° hướng vào sơ đồ ghế, click ghế trống để chọn và click lại (hoặc bấm ×) để hủy chọn.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {ROOM_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleSwitchPreset(preset.id)}
              className={`rounded-xl border px-3.5 py-2 text-left transition ${preset.id === presetId ? 'border-(--client-primary) bg-red-50 text-(--client-primary)' : 'border-neutral-200 bg-neutral-50 text-neutral-700 hover:bg-neutral-100'}`}
            >
              <span className="block text-xs font-bold">{preset.name}</span>
              <span className="block text-[10px] opacity-80">{preset.description}</span>
            </button>
          ))}

          <div className="inline-flex items-center rounded-full border border-neutral-200 bg-neutral-50 p-0.5" role="group" aria-label="Chế độ màn hình chiếu">
            {SCREEN_PREVIEW_MODES.map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => setScreenModeId(mode.id)}
                className={`rounded-full px-2.5 py-1.5 text-[11px] font-bold transition ${screenModeId === mode.id ? 'bg-neutral-900 text-white shadow-xs' : 'text-neutral-600 hover:text-neutral-950'}`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center rounded-full border border-neutral-200 bg-neutral-50 p-0.5" role="group" aria-label="Chế độ xem sơ đồ ghế">
            <button
              type="button"
              disabled={webglUnavailable}
              onClick={() => setViewMode('3d')}
              aria-pressed={viewMode === '3d' && !webglUnavailable}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${viewMode === '3d' && !webglUnavailable ? 'bg-(--client-primary) text-white shadow-xs' : 'text-neutral-600 hover:text-neutral-950 disabled:cursor-not-allowed disabled:opacity-40'}`}
            >
              <Box size={14} /> 3D
            </button>
            <button
              type="button"
              onClick={() => setViewMode('2d')}
              aria-pressed={viewMode === '2d' || webglUnavailable}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${viewMode === '2d' || webglUnavailable ? 'bg-(--client-primary) text-white shadow-xs' : 'text-neutral-600 hover:text-neutral-950'}`}
            >
              <Grid2x2 size={14} /> 2D
            </button>
          </div>
        </div>
      </div>

      <section className="flex flex-1 flex-col gap-2.5 rounded-3xl border border-neutral-200 bg-white p-3 shadow-sm sm:p-4">
        <SeatLegend className="border-b border-neutral-100 pb-2.5" />

        <div className={`flex h-[68dvh] min-h-[560px] w-full flex-col ${viewMode === '3d' && !webglUnavailable ? 'overflow-hidden' : 'overflow-auto custom-scrollbar'}`}>
          {viewMode === '3d' && !webglUnavailable ? (
            <SeatMap3D
              data={activePreset.data}
              selectedSeats={selectedSeats}
              moviePoster={activeScreenMode.poster}
              onSeatClick={handleSeatClick}
              onWebGLUnavailable={handleWebGLUnavailable}
            />
          ) : (
            <PreviewSeatMap2D
              data={activePreset.data}
              selectedSeats={selectedSeats}
              onSeatClick={handleSeatClick}
            />
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-neutral-100 pt-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                Ghế đã chọn ({totalCapacity} người)
              </span>
              {selectedSeats.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedSeats([])}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-neutral-500 hover:text-(--client-primary)"
                >
                  <RotateCcw size={11} /> Bỏ chọn tất cả
                </button>
              )}
            </div>
            {selectedSeats.length > 0 ? (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                {selectedSeats.map((seat) => (
                  <button
                    key={seat.MaGheSuatChieu}
                    type="button"
                    onClick={() => handleRemoveSeat(seat.MaGheSuatChieu)}
                    title={`Hủy chọn ghế ${seat.TenGhe}`}
                    className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-bold text-(--client-primary) transition hover:bg-(--client-primary) hover:text-white"
                  >
                    <span>{seat.TenGhe}</span>
                    <X size={12} />
                  </button>
                ))}
              </div>
            ) : (
              <p className="mt-1 text-xs font-semibold text-neutral-500">Chưa chọn ghế nào</p>
            )}
          </div>

          <div className="text-right">
            <span className="block text-[10px] font-bold uppercase tracking-wider text-neutral-400">Tổng tạm tính</span>
            <strong className="text-lg font-extrabold text-(--client-primary)">{formatVND(totalAmount)}</strong>
          </div>
        </div>
      </section>
    </div>
  );
};

export default SeatMap3DPreview;
