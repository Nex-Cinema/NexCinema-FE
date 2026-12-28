import { Armchair, Check, Clock3, Sofa, Wrench, X } from 'lucide-react';

const items = [
  [Armchair, 'Thường', 'standard'],
  [Armchair, 'VIP', 'vip'],
  [Sofa, 'Ghế đôi', 'couple'],
  [Check, 'Đang chọn', 'selected'],
  [X, 'Đã đặt', 'sold'],
  [Clock3, 'Đang giữ', 'held'],
];

const AuditoriumKey = ({ maintenance }) => (
  <ul aria-label="Chú thích ghế 3D" className="aud-key">
    {items.map(([Icon, label, kind]) => (
      <li key={kind}>
        <span data-kind={kind}>
          <Icon size={15} strokeWidth={2.3} aria-hidden="true" />
        </span>
        {label}
      </li>
    ))}
    {maintenance && (
      <li>
        <Wrench size={14} aria-hidden="true" />
        Bảo trì
      </li>
    )}
  </ul>
);

export default AuditoriumKey;
