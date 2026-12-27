import { useState } from 'react';
import { Box, ChevronDown, Grid2X2, MonitorPlay, X } from 'lucide-react';
import SeatMap3D from '../../components/Seats/SeatMap3D';
import SeatMap2D from '../../components/Seats/SeatMap2D';
import AuditoriumKey from '../../components/Seats/AuditoriumKey';
import { SeatLegend } from '../../components/Seats/SeatVisuals';
import { isAislePosition } from '../../utils/seatMapHelper';
import { formatVND } from '../../utils/formatHelper';
import demoPoster from '../../assets/mai.jpg';

function demoRoom(name, rows, cols, aisles, couples, sold, held) {
  const structure = {
    aisles: { custom: [], ...aisles },
    couples: couples.map(startCol => ({ row: rows, startCol })),
  };
  const seats = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 1; col <= cols; col++) {
      if (isAislePosition(structure, row, col - 1)) continue;
      const double = row === rows - 1 && couples.includes(col);
      const vip = row > 1 && row < rows - 1;
      const letter = String.fromCharCode(65 + row);
      const label = letter + col;
      seats.push({
        MaGheSuatChieu: `demo-${name}-${label}`,
        TenGhe: double ? `${label}–${letter}${col + 1}` : label,
        SoThuTu: col,
        DoRongCot: double ? 2 : 1,
        SucChua: double ? 2 : 1,
        TenLoaiGhe: double ? 'Ghế đôi' : vip ? 'VIP' : 'Thường',
        TrangThai: sold.includes(label) ? 'DA_DAT' : held.includes(label) ? 'DANG_GIU' : 'TRONG',
        GiaVeTinhToan: double ? 190000 : vip ? 95000 : 75000,
      });
      if (double) col++;
    }
  }
  const capacity = seats.reduce((count, s) => count + s.SucChua, 0);
  return {
    name: `${name} · ${capacity} chỗ`,
    data: { SoDoGhe: { TongHang: rows, TongCot: cols, CauTruc: structure }, Ghe: seats },
  };
}

const rooms = [
  demoRoom(
    'Phòng tiêu chuẩn',
    5,
    6,
    { rows: [], cols: [] },
    [1, 3, 5],
    ['A2', 'B3', 'B4', 'C3', 'E3'],
    ['C4', 'D2'],
  ),
  demoRoom(
    'Phòng lớn',
    8,
    10,
    { rows: [4], cols: [5] },
    [1, 3, 6, 8],
    ['A8', 'B2', 'C3', 'C4', 'E6', 'E7', 'F3', 'F4', 'H3'],
    ['E3', 'E4', 'G7'],
  ),
];

const screens = ['Phong cảnh', 'Phim Mai', 'Màn trắng', 'Quỹ đạo'];

export default function SeatMap3DPreview() {
  const [index, setIndex] = useState(0);
  const [screen, setScreen] = useState(3);
  const [selected, setSelected] = useState([]);
  const [mode, setMode] = useState('3d');
  const [fallback, setFallback] = useState(false);
  const data = rooms[index].data;
  const use3D = mode === '3d' && !fallback;
  const total = selected.reduce((sum, s) => sum + s.GiaVeTinhToan, 0);
  const guests = selected.reduce((sum, s) => sum + s.SucChua, 0);
  const pick = seat => {
    if (seat.TrangThai !== 'TRONG') return;
    setSelected(prev => (prev.includes(seat) ? prev.filter(s => s !== seat) : [...prev, seat]));
  };

  return (
    <section className="aud-preview cinema-width" aria-labelledby="preview-title">
      <header>
        <div className="aud-heading">
          <h1 id="preview-title">Phòng chiếu 3D</h1>
          <p>Xem thử từ từng ghế trước khi đặt vé.</p>
        </div>
        <div className="studio-mode" role="group" aria-label="Chế độ xem sơ đồ ghế">
          <button type="button" disabled={fallback} aria-pressed={use3D} onClick={() => setMode('3d')}>
            <Box size={15} />
            3D
          </button>
          <button type="button" aria-pressed={!use3D} onClick={() => setMode('2d')}>
            <Grid2X2 size={15} />
            2D
          </button>
        </div>
        <div className="aud-demo-options">
          <label>
            {rooms[index].name}
            <ChevronDown size={14} />
            <select
              aria-label="Chọn phòng chiếu"
              value={index}
              onChange={e => {
                setIndex(Number(e.target.value));
                setSelected([]);
              }}
            >
              {rooms.map((r, i) => (
                <option key={r.name} value={i}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
          {use3D && (
            <label>
              <MonitorPlay size={16} />
              {screens[screen]}
              <ChevronDown size={14} />
              <select
                aria-label="Nội dung màn chiếu"
                value={screen}
                onChange={e => setScreen(Number(e.target.value))}
              >
                {screens.map((s, i) => (
                  <option key={s} value={i}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </header>
      {fallback && <p role="status">Trình duyệt không hỗ trợ 3D. Bạn vẫn có thể chọn ghế trên sơ đồ 2D.</p>}
      <div className="aud-demo-map">
        {use3D ? (
          <SeatMap3D
            data={data}
            selectedSeats={selected}
            moviePoster={screen === 1 ? demoPoster : ''}
            whiteScreen={screen === 2}
            projectFilm={screen === 3}
            onSeatClick={pick}
            onWebGLUnavailable={() => setFallback(true)}
          />
        ) : (
          <SeatMap2D data={data} selectedSeats={selected} onSeatClick={pick} />
        )}
      </div>
      {use3D ? <AuditoriumKey /> : <SeatLegend className="studio-key" />}
      <footer>
        <div className="studio-picked">
          <div>
            <strong>{guests ? `${guests} người` : 'Chưa chọn ghế'}</strong>
            {selected.map(s => (
              <button key={s.TenGhe} type="button" onClick={() => pick(s)} aria-label={`Bỏ ghế ${s.TenGhe}`}>
                {s.TenGhe}
                <X size={13} />
              </button>
            ))}
          </div>
          <p>Phòng mẫu · Không giữ ghế hoặc thu tiền</p>
        </div>
        <div className="studio-total" aria-live="polite">
          Tạm tính<strong>{formatVND(total)}</strong>
        </div>
      </footer>
    </section>
  );
}
