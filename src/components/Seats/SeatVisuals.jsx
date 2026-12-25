const seatKinds = {
  standard: { icon: 'text-[#E8F0FE]', stroke: 'stroke-[#5B7BB2]', text: 'text-[#233A62]' },
  vip: { icon: 'text-[#FFF0B8]', stroke: 'stroke-[#D97706]', text: 'text-[#78350F]' },
  couple: { icon: 'text-[#EDE9FE]', stroke: 'stroke-[#7C3AED]', text: 'text-[#4C1D95]' },
};

const seatStates = {
  selected: { icon: 'text-[#DC2626]', stroke: 'stroke-[#991B1B]', text: 'text-white' },
  sold: { icon: 'text-[#D1D5DB]', stroke: 'stroke-[#64748B]', text: 'text-[#334155]' },
  held: { icon: 'text-[#CFFAFE]', stroke: 'stroke-[#0891B2]', text: 'text-[#155E75]' },
  locked: { icon: 'text-[#E5E7EB]', stroke: 'stroke-[#9CA3AF]', text: 'text-[#4B5563]' },
};

const getSeatKind = (name = '') => {
  const normalized = name.toUpperCase();
  if (normalized.includes('ĐÔI') || normalized.includes('COUPLE') || normalized.includes('SWEETBOX')) return 'couple';
  if (normalized.includes('VIP')) return 'vip';
  return 'standard';
};

export const SeatIcon = ({ className = '', strokeClassName = '' }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M6 4c0-1.1.9-2 2-2h8c1.1 0 2 .9 2 2v9H6V4z" fill="currentColor" stroke="currentColor" strokeWidth=".5" className={strokeClassName} opacity=".75" />
    <path d="M5 13c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2v3c0 1.1-.9 2-2 2H7c-1.1 0-2-.9-2-2v-3z" fill="currentColor" stroke="currentColor" strokeWidth=".5" className={strokeClassName} />
    <rect x="3" y="7" width="2.5" height="10" rx="1" fill="currentColor" stroke="currentColor" strokeWidth=".5" className={strokeClassName} opacity=".9" />
    <rect x="18.5" y="7" width="2.5" height="10" rx="1" fill="currentColor" stroke="currentColor" strokeWidth=".5" className={strokeClassName} opacity=".9" />
  </svg>
);

export const CoupleSeatIcon = ({ className = '', strokeClassName = '' }) => (
  <svg className={className} viewBox="0 0 48 24" fill="none" aria-hidden="true">
    <path d="M6 4c0-1.1.9-2 2-2h13c1.1 0 2 .9 2 2v9H6V4zm19 0c0-1.1.9-2 2-2h13c1.1 0 2 .9 2 2v9H25V4z" fill="currentColor" stroke="currentColor" strokeWidth=".5" className={strokeClassName} opacity=".75" />
    <path d="M5 13c0-1.1.9-2 2-2h15c1.1 0 2 .9 2 2v3c0 1.1-.9 2-2 2H7c-1.1 0-2-.9-2-2v-3zm19 0c0-1.1.9-2 2-2h15c1.1 0 2 .9 2 2v3c0 1.1-.9 2-2 2H26c-1.1 0-2-.9-2-2v-3z" fill="currentColor" stroke="currentColor" strokeWidth=".5" className={strokeClassName} />
    <path d="M5 17h38v2H5z" fill="currentColor" className={strokeClassName} />
    <rect x="3" y="7" width="2.5" height="10" rx="1" fill="currentColor" stroke="currentColor" strokeWidth=".5" className={strokeClassName} opacity=".9" />
    <rect x="42.5" y="7" width="2.5" height="10" rx="1" fill="currentColor" stroke="currentColor" strokeWidth=".5" className={strokeClassName} opacity=".9" />
  </svg>
);

// Reserve the backrest for the seat number. The cushion seam belongs below
// the text, including on double seats where one ticket spans two columns.
const FloorChair = ({ couple, tone, state, selected }) => {
  const w = couple ? 92 : 44;
  return (
    <svg className={`absolute inset-0 size-full ${tone.icon}`} viewBox={`0 0 ${w} 44`} fill="currentColor" aria-hidden="true">
      <g className={tone.stroke} strokeWidth={1.1}>
        <rect x="6" y="5" width={w - 12} height="32" rx="7.5" />
        {couple && <path d="M46 5v6m0 17v6" fill="none" />}
        <rect x="5" y="30" width={w - 10} height="8" rx="3" />
        <rect x="2" y="17" width="5" height="19" rx="2" />
        <rect x={w - 7} y="17" width="5" height="19" rx="2" />
      </g>
      {selected && <g transform={`translate(${w - 9},8)`}>
        <circle r="7" fill="var(--client-primary)" stroke="white" strokeWidth="1.5" />
        <path d="m-3 0 2 2 4-4" fill="none" stroke="white" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </g>}
      {state !== 'available' && <g transform={`translate(${w - 9},8)`} fill="none" strokeWidth="1.6" strokeLinecap="round">
        <circle r="7" className={state === 'held' ? 'fill-cyan-800' : 'fill-slate-600'} stroke="white" />
        <path d={state === 'held' ? 'M0 -3V0L2 2' : 'M-2 -2L2 2M-2 2L2 -2'} stroke="white" />
      </g>}
    </svg>
  );
};

export const CinemaSeat = ({ floor = false, label, typeName, state = 'available', selected = false, warning = false, onClick, disabled = false, compact = false, showLabel = true, className = '', title, accessibleName }) => {
  const kind = getSeatKind(typeName);
  const tone = selected ? seatStates.selected : seatStates[state] || seatKinds[kind];
  const Icon = kind === 'couple' ? CoupleSeatIcon : SeatIcon;
  const dimensions = compact
    ? kind === 'couple' ? 'h-9 w-20' : 'size-9'
    : kind === 'couple' ? 'h-11 w-24' : 'size-11';
  const warningRing = warning ? 'ring-2 ring-amber-500 ring-offset-1 ring-offset-white' : '';

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={`${accessibleName || `Ghế ${label}, ${typeName || 'Thường'}`}${warning ? ' (đang để trống lẻ)' : ''}`}
      aria-pressed={selected}
      title={title}
      className={`group relative flex shrink-0 select-none items-center justify-center rounded-xl bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626] focus-visible:ring-offset-2 ${dimensions} ${warningRing} ${disabled ? 'cursor-not-allowed' : 'cursor-pointer transition-transform duration-300 ease-[cubic-bezier(.32,.72,0,1)] hover:-translate-y-1'} ${className}`}
    >
      {floor ? <FloorChair couple={kind === 'couple'} tone={tone} state={state} selected={selected} />
        : <Icon className={`absolute inset-0 size-full ${tone.icon}`} strokeClassName={tone.stroke} />}
      {showLabel && <span className={`relative z-10 font-mono text-[9px] font-black tracking-tighter ${tone.text}`}>{label}</span>}
    </button>
  );
};

const legendItems = [
  { label: 'Còn trống', typeName: 'Thường' },
  { label: 'Đang chọn', typeName: 'Thường', selected: true },
  { label: 'Đã đặt', typeName: 'Thường', state: 'sold' },
  { label: 'Đang giữ', typeName: 'Thường', state: 'held' },
  { label: 'Ghế VIP', typeName: 'VIP' },
  { label: 'Ghế đôi', typeName: 'Sweetbox' },
];

export const SeatLegend = ({ items = legendItems, className = '' }) => (
  <div className={`grid w-full grid-cols-3 items-center gap-x-2 gap-y-2 sm:flex sm:w-auto sm:flex-wrap sm:justify-center sm:gap-x-5 ${className}`}>
    {items.map(({ label, ...seatProps }) => (
      <div key={label} className="flex min-w-0 items-center justify-center gap-1.5 sm:justify-start">
        <CinemaSeat label="" {...seatProps} disabled className={`pointer-events-none !h-6 ${getSeatKind(seatProps.typeName) === 'couple' ? '!w-12' : '!w-7'}`} />
        <span className="whitespace-nowrap text-[9px] font-bold uppercase tracking-[.08em] text-slate-500">{label}</span>
      </div>
    ))}
  </div>
);
