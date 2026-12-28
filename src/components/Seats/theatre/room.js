import * as THREE from 'three';
import { SEAT_3D_DIMENSIONS } from '../../../utils/seatMap3DHelper.js';
import { addPracticalLights, addProjectionBeam } from './optics';
import { theatreMaterial } from './lighting';

// Build a handful of batches, grouped by which side of the cutaway is visible.
const PLAIN = 0,
  CARPET = 1,
  FABRIC = 2,
  GUIDE = 3,
  SURROUND = 4,
  VELVET = 5,
  LAMP = 6;
const brass = 0xb17d42,
  iron = 0x242228,
  amber = 0xffbb6b,
  black = 0x0e1015;

function boxBatch(parent, material, create) {
  const parts = [];
  const transform = new THREE.Object3D();
  const box = (x, y, z, w, h, d, tint, finish = PLAIN, yaw = 0, pitch = 0) => {
    transform.position.set(x, y, z);
    transform.rotation.set(pitch, yaw, 0);
    transform.scale.set(w, h, d);
    transform.updateMatrix();
    parts.push({ matrix: transform.matrix.clone(), tint: new THREE.Color(tint), finish });
  };
  create(box);
  const geometry = new THREE.BoxGeometry();
  const mesh = new THREE.InstancedMesh(geometry, material, parts.length);
  geometry.setAttribute(
    'finish',
    new THREE.InstancedBufferAttribute(
      Float32Array.from(parts, p => p.finish),
      1,
    ),
  );
  parts.forEach(({ matrix, tint }, i) => {
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, tint);
  });
  parent.add(mesh);
  return mesh;
}

function exitSigns(group, width, z, y, house) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 72;
  const c = canvas.getContext('2d');
  c.fillStyle = '#08704e';
  c.fillRect(0, 0, 256, 72);
  c.fillStyle = '#bdffdf';
  c.font = 'bold 53px Arial';
  c.textAlign = 'center';
  c.fillText('EXIT  ↗', 128, 55);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({ map });
  material.onBeforeRender = () => material.color.setScalar(0.16 + 0.84 * house.value);
  const geometry = new THREE.PlaneGeometry(0.55, 0.155);
  for (const side of [-1, 1]) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.rotation.y = (-side * Math.PI) / 2;
    mesh.position.set(side * (width - 0.24), y, z);
    group.add(mesh);
  }
}

export function buildRoom(scene, layout, uniforms) {
  const { room, screen, totalRows, totalColumns, seats } = layout;
  const { colSpacing: pitch, stepHeight: rise, rowSpacing: tread } = SEAT_3D_DIMENSIONS;
  const { width, height, depth, frontZ, backZ, back, centerZ: z0, bankWidth } = room;
  const hw = width / 2;
  const sw = screen.width / 2;
  const material = theatreMaterial(uniforms);
  const occupied = new Set(seats.flatMap(seat => Array.from({ length: seat.span }, (_, i) => seat.colIndex + i)));
  const aisles = [-(bankWidth / 2 + 0.66), bankWidth / 2 + 0.66];
  for (let i = 0; i < totalColumns; i++) {
    if (!occupied.has(i)) aisles.push((i - (totalColumns - 1) / 2) * pitch);
  }

  boxBatch(scene, material, box => {
    box(0, -0.06, z0, width, 0.1, depth, 0x391f26, CARPET);
    // Each row lands on a full-width terrace. Subdivide the walking lanes
    // into half-risers, so nobody has to step onto the old floating block.
    for (let r = 0; r < totalRows; r++) {
      const z = -back + r * tread,
        y = r * rise;
      const bottom = -0.08;
      box(0, (bottom + y) / 2, z, bankWidth + 0.26, y - bottom, tread, 0x3a232a, CARPET);
      for (const side of [-1, 1]) {
        const lane = hw - bankWidth / 2 - 0.13;
        for (const sub of [0, 1]) {
          const level = Math.max(0, y - ((1 - sub) * rise) / 2);
          const edge = z + ((sub - 1) * tread) / 2;
          const x = side * (hw - lane / 2);
          box(x, (bottom + level) / 2, edge + tread / 4, lane, level - bottom, tread / 2, 0x402128, CARPET);
          box(x, level + 0.009, edge + 0.025, lane - 0.07, 0.019, 0.055, 0x795336);
          box(x, level + 0.022, edge + 0.016, lane - 0.16, 0.012, 0.022, 0xffb461, GUIDE);
          box(side * (hw - 0.135), level + 0.105, edge + 0.3, 0.047, 0.21, tread / 2, 0x2c181c);
          box(side * (hw - 0.16), level + 0.11, edge + 0.32, 0.022, 0.045, 0.23, amber, GUIDE);
        }
      }
      for (const x of aisles) {
        if (Math.abs(x) >= bankWidth / 2) continue;
        box(x, y + 0.014, z - tread / 2 + 0.04, pitch - 0.13, 0.02, 0.039, amber, GUIDE);
      }
    }
    const tail = backZ - back - tread / 2;
    box(0, (room.rise - 0.085) / 2, backZ - tail / 2, width, room.rise + 0.085, tail, 0x362029, CARPET);
    // Low black stage and continuous recessed screen wash.
    box(0, 0.11, frontZ + 0.75, width, 0.23, 1.48, 0x141018);
    box(0, 0.185, frontZ + 1.495, width - 0.33, 0.028, 0.018, 0x93502c, LAMP);
  });

  const front = new THREE.Group();
  scene.add(front);
  boxBatch(front, material, box => {
    box(0, height / 2, frontZ - 0.055, width, height, 0.11, 0x241e27, SURROUND);
    const drape = hw - sw - 0.035;
    for (const s of [-1, 1]) {
      box(s * (hw - drape / 2), height / 2, frontZ + 0.22, drape, height, 0.19, 0x92122e, VELVET);
      box(s * (sw + 0.07), height / 2, frontZ + 0.35, 0.035, height, 0.04, brass);
      for (let i = 0; i < drape / 0.16; i++) {
        box(
          s * (sw + 0.11 + i * 0.16),
          height / 2,
          frontZ + 0.349,
          0.069,
          height,
          0.06,
          0x88162d,
          VELVET,
          0.38 * s,
        );
      }
    }
    box(0, 0.58, frontZ + 0.24, screen.width, 0.7, 0.12, black);
    box(0, 0.92, frontZ + 0.33, screen.width, 0.018, 0.026, 0x70443a);
  });

  const wallGroups = [];
  const bays = Math.round(depth / uniforms.bank.value.w);
  for (const side of [-1, 1]) {
    const lamps = [];
    const wall = new THREE.Group();
    wallGroups.push(wall);
    scene.add(wall);
    boxBatch(wall, material, box => {
      const panel = depth / bays;
      const at = (offset, ...args) => box(side * (hw - offset), ...args);
      at(-0.045, height / 2, z0, 0.09, height, depth, black);
      for (let i = 0; i < bays; i++) {
        const z = frontZ + (i + 0.5) * panel;
        const floor = THREE.MathUtils.clamp(((z + back) / tread) * rise, 0, room.rise);
        const y = 2.12 + floor * 0.7;
        at(0.036, height / 2, z, 0.085, height - 0.06, panel - 0.055, i % 2 === 0 ? 0x50252b : 0x42232c, FABRIC);
        for (const edge of [-1, 1]) {
          at(0.084, height / 2, z + edge * (panel / 2 - 0.06), 0.067, height - 0.08, 0.047, iron);
          at(0.1, height / 2, z + edge * (panel / 2 - 0.1), 0.047, height - 0.08, 0.012, brass);
        }
        if (i === 0) continue;
        at(0.103, y, z, 0.095, 0.98, 0.13, 0x433337);
        at(0.154, y, z, 0.052, 0.8, 0.081, brass);
        at(0.184, y, z, 0.028, 0.69, 0.052, 0xffd298, LAMP);
        lamps.push([side * (hw - 0.21), y, z, 0.62, 2.25]);
        // Suspended surround speakers, individually tilted down into the bank.
        if (i > 0 && i < bays - 1) {
          const beam = height - 0.91;
          const spot = z - panel * 0.31;
          at(0.23, beam, spot, 0.335, 0.68, 0.42, 0x18161c, PLAIN, -0.13 * side, 0.06);
          at(0.41, beam, spot, 0.022, 0.58, 0.37, 0x2b282d, PLAIN, -0.13 * side, 0.06);
          at(0.428, beam - 0.23, spot, 0.012, 0.023, 0.05, brass);
        }
      }
      at(0.14, height - 0.24, z0, 0.27, 0.44, depth, iron);
      at(0.28, height - 0.43, z0, 0.021, 0.024, depth, amber, LAMP);
      const doorZ = screen.position.z + 1.82;
      at(0.121, 1.19, doorZ, 0.124, 2.38, 1.46, 0x33252a);
      at(0.178, 1.12, doorZ, 0.03, 2.23, 1.29, 0x121118);
      at(0.207, 0.93, doorZ, 0.041, 0.044, 0.91, brass);
      at(0.198, 2.382, doorZ, 0.011, 0.186, 0.59, iron);
    });
    addPracticalLights(wall, lamps, uniforms);
  }
  exitSigns(front, hw, screen.position.z + 1.82, 2.38, uniforms.house);
  const ceiling = boxBatch(scene, material, box => {
    box(0, height + 0.08, z0, width, 0.16, depth, 0x232027);
    const count = Math.round(width / 1.75);
    for (let i = 0; i < count; i++) {
      const x = ((i - (count - 1) / 2) * (width - 0.6)) / count;
      box(x, height - 0.025, z0, (width - 0.74) / count, 0.085, depth - 0.09, 0x24212a);
      if (i % 2 === 0) {
        for (let j = 0; j < bays; j++) {
          const z = frontZ + ((j + 0.61) * depth) / bays;
          box(x, height - 0.08, z, 0.16, 0.034, 0.16, black);
          box(x, height - 0.104, z, 0.089, 0.012, 0.089, 0xf8bd79, LAMP);
        }
      }
    }
    for (const side of [-1, 1])
      box(side * (hw - 0.67), height - 0.12, z0, 0.041, 0.038, depth - 0.42, 0xea9e59, LAMP);
  });

  const rear = boxBatch(scene, material, box => {
    box(0, height / 2, backZ + 0.055, width, height, 0.11, 0x39202c, FABRIC);
    for (let i = -5; i <= 5; i++) {
      const x = (i * width) / 11;
      box(x, height / 2, backZ - 0.04, width / 11 - 0.06, height, 0.09, 0x301921, FABRIC);
      if (i % 3 === 0) {
        box(x, room.rise + 1.79, backZ - 0.097, 0.15, 0.93, 0.055, iron);
        box(x, room.rise + 1.79, backZ - 0.14, 0.052, 0.79, 0.027, 0xffc685, LAMP);
      }
    }
    box(0, height - 0.93, backZ - 0.149, 2.1, 0.73, 0.18, black);
    box(0, height - 0.93, backZ - 0.245, 1.97, 0.6, 0.025, 0x324051);
    box(0, height - 0.93, backZ - 0.26, 0.178, 0.139, 0.037, 0xcde4ff, GUIDE);
  });

  const lightPath = new THREE.Group();
  addPracticalLights(lightPath, [[0, height - 0.93, backZ - 0.32, 1.48, 1.48]], uniforms);
  addProjectionBeam(lightPath, room, screen, uniforms);
  scene.add(lightPath);
  return {
    front,
    cutaway({ x, y, z }) {
      wallGroups[0].visible = x > -hw + 0.23;
      wallGroups[1].visible = x < hw - 0.23;
      ceiling.visible = y < height - 0.23;
      rear.visible = z < backZ - 0.35;
      lightPath.visible = rear.visible && ceiling.visible && x > -hw && x < hw;
      front.visible = z > screen.position.z + 0.36;
    },
  };
}
