import { Vector3 } from 'three';

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const minimum = 202;

// Place the real, interactive player on the plane joining the edges of the
// curved WebGL screen. CSS can project the iframe without reading its pixels.
export function screenFrame(camera, layout, width, height, seated, compact = false) {
  const { screen } = layout;
  const { x, y, z } = screen.position;
  const edge = z + screen.width * 0.028;
  if (camera.position.z <= edge || width < minimum + 16 || height < minimum + 12) return null;
  const project = (x, y, z) => {
    const p = new Vector3(x, y, z).project(camera);
    return { x: (width * (1 + p.x)) / 2, y: (height * (1 - p.y)) / 2, depth: p.z };
  };
  const center = project(x, y, z);
  if (
    center.depth >= 1 ||
    center.depth < -1 ||
    center.x < 0 ||
    center.x > width ||
    center.y < 0 ||
    center.y > height
  )
    return null;
  const quad = [
    [-1, 1],
    [1, 1],
    [1, -1],
    [-1, -1],
  ].map(([sx, sy]) => project(x + (sx * screen.width) / 2, y + (sy * screen.height) / 2, edge));
  if (quad.some(p => p.depth > 1 || p.depth < -1)) return null;
  const [a, b, c, d] = quad;
  const left = Math.min(a.x, d.x),
    right = Math.max(b.x, c.x);
  const top = Math.min(a.y, b.y),
    bottom = Math.max(c.y, d.y);
  const w = right - left,
    h = bottom - top;
  // When viewing from above or behind, the projection is edge-on or reversed.
  if (!(w > 0 && h > 0) || Math.min(b.x - a.x, c.x - d.x) <= 0 || Math.min(d.y - a.y, c.y - b.y) <= 0)
    return null;
  if (
    !seated &&
    (Math.min(b.x - a.x, c.x - d.x) < w * 0.55 ||
      Math.min(d.y - a.y, c.y - b.y) < h * 0.45 ||
      Math.abs(camera.position.x - x) > (camera.position.z - edge) * 0.82)
  )
    return null;

  const margin = width < 600 ? 8 : 16;
  const inset = width > 720 && !seated ? 76 : margin;
  const maxWidth = width - 2 * inset;
  let ceiling = 6;
  let limit = seated ? height - (compact ? 6 : 52) : height - 8;
  if (!seated) {
    // Never steal a hit target from a seat, even after a pan or zoom.
    const row = layout.rows[0];
    for (const seat of [row.seats[0], row.seats.at(-1)]) {
      const { x, y, z } = seat.position;
      limit = Math.min(limit, project(x, y + 1.18, z - 0.25).y - 6);
    }
  }
  if (maxWidth < minimum || limit - ceiling < minimum) return null;
  const minWidth = Math.min(358, width * 0.57 + w * 0.5);
  const playerWidth = clamp(Math.max(w, minWidth), minimum, maxWidth);
  const tx = clamp((left + right - playerWidth) / 2, inset, width - inset - playerWidth);
  if (width >= 960 && (tx < (seated ? 116 : 235) || tx + playerWidth > width - 265)) ceiling = 68;
  if (limit - ceiling < minimum) return null;
  const playerHeight = clamp(h, minimum, limit - ceiling);
  const ty = clamp(bottom - playerHeight, ceiling, limit - playerHeight);
  // Keep a readable viewport on small/distant projections, while retaining
  // perspective where the full quadrilateral and controls fit.
  const xLoss = 1 - Math.min(b.x - a.x, c.x - d.x) / w;
  const yLoss = 1 - Math.min(d.y - a.y, c.y - b.y) / h;
  const perspective = clamp(
    Math.min(
      xLoss < 0.001 ? 1 : (1 - minimum / playerWidth) / xLoss,
      yLoss < 0.001 ? 1 : (1 - minimum / playerHeight) / yLoss,
    ),
    0,
    1,
  );
  const points = quad.map((p, i) => {
    const u = i === 1 || i === 2 ? 1 : 0;
    const v = i >= 2 ? 1 : 0;
    return [
      tx + playerWidth * (u + perspective * ((p.x - left) / w - u)),
      ty + playerHeight * (v + perspective * ((p.y - top) / h - v)),
    ];
  });
  return { width: playerWidth, height: playerHeight, transform: toCSS(points, playerWidth, playerHeight) };
}

// Homography mapping the four corners of the CSS box to the projected screen.
function toCSS([[x0, y0], [x1, y1], [x2, y2], [x3, y3]], w, h) {
  const dx = x0 - x1 + x2 - x3,
    dy = y0 - y1 + y2 - y3;
  const x12 = x1 - x2,
    x32 = x3 - x2,
    y12 = y1 - y2,
    y32 = y3 - y2;
  const det = x12 * y32 - x32 * y12;
  const u = (dx * y32 - x32 * dy) / det,
    v = (x12 * dy - dx * y12) / det;
  const matrix = [
    (x1 - x0 + u * x1) / w,
    (y1 - y0 + u * y1) / w,
    0,
    u / w,
    (x3 - x0 + v * x3) / h,
    (y3 - y0 + v * y3) / h,
    0,
    v / h,
    0,
    0,
    1,
    0,
    x0,
    y0,
    0,
    1,
  ];
  return 'matrix3d(' + matrix.join(',') + ')';
}
