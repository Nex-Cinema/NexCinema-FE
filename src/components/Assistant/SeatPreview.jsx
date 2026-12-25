/** Read-only map of the exact inventory snapshot used to quote the suggested group. */
const SeatPreview = ({ layout, seats }) => {
  const { columns, rows } = layout;
  const width = columns * 20;
  const height = rows.length * 16;
  return (
    <div className="plan-preview">
      <span>Màn hình</span>
      <svg viewBox={`-16 -13 ${width + 32} ${height + 16}`} role="img"
        aria-label={`Vị trí ghế đề xuất ${seats.map(s => s.label).join(', ')} trong phòng chiếu`}>
        <path d={`M 0 -5 Q ${width / 2} -15 ${width} -5`} stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
        {rows.map(({ name, units }, index) => (
          <g key={name} transform={`translate(0,${16 * index})`}>
            <text x={-8} y={11} textAnchor="middle" fontSize="8" fill="currentColor">{name}</text>
            <text x={width + 8} y={11} textAnchor="middle" fontSize="8" fill="currentColor">{name}</text>
            {units.map(([column, span, state]) => (
              <g key={column} className={['is-taken', 'is-open', 'is-choice'][state]} transform={`translate(${(column - 1) * 20},2)`}>
                {Array.from({ length: span }, (_, offset) =>
                  <rect key={offset} x={offset * 20 + 2} width={16} height={11} rx={3} />)}
                <rect x="2" y="9" width={span * 20 - 4} height="3" rx="1.5" />
                {state === 2 && <path d="M7 5.5l2 2 4-4" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" fill="none" />}
              </g>
            ))}
          </g>
        ))}
      </svg>
    </div>
  );
};

export default SeatPreview;
