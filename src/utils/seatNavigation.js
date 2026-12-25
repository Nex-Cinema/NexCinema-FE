/** Pick the closest usable seat in the next occupied row. Physical coordinates
 * matter here because aisles and double seats make array indices misleading. */
export const adjacentSeat = (key, current, layout) => {
  if (!current) return null;
  const { row, column } = current;
  const vertical = key === 'ArrowDown' || key === 'ArrowUp';
  const backwards = key === 'ArrowLeft' || key === 'ArrowUp' || key === 'Home';
  const jump = key === 'Home' || key === 'End';
  const direction = backwards ? -1 : 1;
  if (!vertical && !jump && !['ArrowLeft', 'ArrowRight'].includes(key)) return null;
  const options = layout.filter(item => {
    if (item.disabled) return false;
    if (vertical) return direction * (item.row - row) > 0;
    return item.row === row && (jump || direction * (item.column - column) > 0);
  });
  const midpoint = seat => seat.column + (seat.width - 1) / 2;
  const offset = seat => Math.abs(midpoint(seat) - midpoint(current));
  return options.sort((a, b) => {
    if (!vertical) return (jump ? -direction : direction) * (a.column - b.column);
    return direction * (a.row - b.row) || offset(a) - offset(b) || a.column - b.column;
  })[0] ?? null;
};
