import * as THREE from 'three';
import { videoProjection } from './videoProjection.js';

const W = 1548,
  H = 720;

function gradient(ctx, start, end, stops) {
  const g = ctx.createLinearGradient(0, start, 0, end);
  stops.forEach(([pos, color]) => g.addColorStop(pos, color));
  return g;
}

// Local pre-show artwork when a film has no CORS-readable wide image.
function preshow(ctx) {
  let seed = 12;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  ctx.fillStyle = gradient(ctx, 0, H, [
    [0, '#08142e'],
    [0.34, '#315075'],
    [0.55, '#ac767d'],
    [0.72, '#ffbc77'],
    [1, '#542f40'],
  ]);
  ctx.fillRect(0, 0, W, H);
  const sun = ctx.createRadialGradient(W * 0.61, 450, 0, W * 0.61, 450, 490);
  sun.addColorStop(0, '#fff3b8');
  sun.addColorStop(0.22, '#ffbd6855');
  sun.addColorStop(1, '#ff473100');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 950; i++) {
    const x = random() * W,
      y = random() * H * 0.52;
    ctx.fillStyle = `rgba(240,245,255,${random() * (1 - y / 410)})`;
    ctx.beginPath();
    ctx.arc(x, y, random() * 1.65, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(W * 0.61, 436, 48, 0, Math.PI * 2);
  ctx.fillStyle = '#ffeac4';
  ctx.fill();
  const colors = ['#745069', '#484062', '#282d4a', '#192239', '#0b1326'];
  colors.forEach((color, i) => {
    ctx.fillStyle = gradient(ctx, 355 + i * 53, 686 + i * 50, [
      [0, color],
      [1, i < 3 ? '#c78074' : '#101a2b'],
    ]);
    ctx.beginPath();
    ctx.moveTo(0, H);
    let drift = 0;
    for (let x = 0; x <= W; x++) {
      drift = drift * 0.974 + (random() - 0.5) * 7;
      const y =
        442 +
        i * 61 -
        Math.abs(x - W * 0.61) * 0.182 +
        30 * Math.sin(x * 0.012 + 8 * i) +
        9 * Math.cos(x * 0.034 + 4 * i) +
        drift;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H);
    ctx.fill();
  });
}

function paint(ctx, image, white) {
  if (white) {
    ctx.fillStyle = '#f3f3ee';
    ctx.fillRect(0, 0, W, H);
    return;
  }
  if (!image) {
    preshow(ctx);
    return;
  }
  const { naturalWidth: w, naturalHeight: h } = image;
  const scale = Math.max(W / w, H / h);
  if (w / h < 1.23) {
    // Preserve portrait posters in full, with an unfocused backdrop sampled from the same poster.
    ctx.save();
    ctx.filter = 'blur(36px) brightness(55%)';
    ctx.drawImage(image, -W * 0.1, (H - h * scale * 1.2) / 2, W * 1.2, h * scale * 1.2);
    ctx.restore();
    ctx.drawImage(image, (W - (w * H) / h) / 2, 0, (w * H) / h, H);
  } else {
    ctx.drawImage(image, (W - w * scale) / 2, (H - h * scale) * 0.21, w * scale, h * scale);
  }
}

export function createProjection(parent, screen, lights, invalidate) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const panel = (border, z, material) => {
    const geo = new THREE.PlaneGeometry(screen.width + border, screen.height + border, 48, 1);
    const positions = geo.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
      const u = (positions.getX(i) * 2) / screen.width;
      positions.setZ(i, u * u * screen.width * 0.028);
    }
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.copy(screen.position);
    mesh.position.z += z;
    parent.add(mesh);
    return mesh;
  };
  const surround = panel(0.2, -0.035, new THREE.MeshBasicMaterial({ color: 0x050507 }));
  const surface = panel(0, 0, new THREE.MeshBasicMaterial({ map }));
  const movie = videoProjection(surface, screen, lights, invalidate);
  let image;
  const update = (poster, white = false) => {
    if (image) image.onload = image.onerror = null;
    const render = source => {
      paint(ctx, source, white);
      const sample = document.createElement('canvas');
      sample.width = sample.height = 1;
      const pixels = sample.getContext('2d');
      pixels.drawImage(canvas, 0, 0, 1, 1);
      const [r, g, b] = pixels.getImageData(0, 0, 1, 1).data;
      const peak = Math.max(60, r, g, b);
      lights.projection.value.setRGB(0.17 + (0.7 * r) / peak, 0.18 + (0.74 * g) / peak, 0.24 + (0.76 * b) / peak);
      map.needsUpdate = true;
      invalidate();
    };
    render(null);
    if (!poster || white) return;
    image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => render(image);
    image.src = poster;
  };
  return {
    update,
    movie,
    setPlayerVisible(visible) {
      // An iframe replaces the image on the front wall, including the old
      // frame. Do not leave a second copy of the poster behind the player.
      surface.visible = surround.visible = !visible;
    },
    dispose() {
      movie.dispose();
      if (image) image.onload = image.onerror = null;
    },
  };
}
