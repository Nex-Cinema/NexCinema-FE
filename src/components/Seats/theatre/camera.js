import * as THREE from 'three';
import { getSeatPovCamera } from '../../../utils/seatMap3DHelper.js';

const { clamp, radToDeg, lerp } = THREE.MathUtils;
const up = new THREE.Vector3(0, 1, 0);
const rotation = (from, target) =>
  new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(from, target, up));

export function overviewPose(layout, aspect, { yaw, elevation, zoom }) {
  const { room, screen } = layout;
  const portrait = clamp((1.32 - aspect) / 0.72, 0, 1);
  const frontal = Math.max(0, Math.cos(yaw)) ** 3;
  const bankSize = Math.max(room.bankWidth, room.back * 2, 4);
  const distance = bankSize * 0.57 + 2.45;
  const high = clamp((elevation - 0.5) / 0.94, 0, 1);
  const base = new THREE.Vector3(0, room.rise * 0.5 + 0.82, 0);
  const radius = distance * (1 + 0.52 * portrait + high * 0.42 + (1 - frontal) * 0.49);
  const pos = new THREE.Vector3(
    radius * Math.sin(yaw) * Math.cos(elevation),
    radius * Math.sin(elevation),
    radius * Math.cos(yaw) * Math.cos(elevation),
  ).add(base);

  // A rear view is composed between the top of the screen and the last
  // headrest, not around the midpoint of an empty box.
  const centered = frontal * (1 - high);
  // A longer lens on narrow displays reduces foreshortening of the first rows.
  const dolly = portrait * Math.max(3.2, bankSize * 0.84);
  const cameraZ = room.back + Math.max(3.35, room.bankWidth * 0.58) + dolly;
  const cameraY =
    room.rise + Math.max(3.63, room.bankWidth * 0.49) + dolly * 1.1 + Math.max(0, (room.back - 2.8) * 1.42);
  pos.y += (cameraY - base.y - distance * Math.sin(0.48) * (1 + 0.52 * portrait)) * centered;
  pos.z += (cameraZ - distance * Math.cos(0.48) * (1 + 0.52 * portrait)) * centered;
  const goal = base.clone();
  const tilt =
    (Math.atan2(cameraY - screen.position.y - screen.height / 2, cameraZ - screen.position.z) +
      Math.atan2(cameraY - room.rise - 0.64, cameraZ - room.back - 0.36)) /
    2;
  goal.y = lerp(goal.y, cameraY - cameraZ * Math.tan(tilt), centered);
  const orientation = rotation(pos, goal);
  const inverse = orientation.clone().invert();
  let maxX = 0,
    maxY = 0;
  const include = (x, y, z) => {
    const p = new THREE.Vector3(x, y, z).sub(pos).applyQuaternion(inverse);
    const depth = Math.max(0.2, -p.z);
    maxX = Math.max(maxX, Math.abs(p.x) / depth);
    maxY = Math.max(maxY, Math.abs(p.y) / depth);
  };
  for (const side of [-1, 1]) {
    for (const row of [layout.rows[0], layout.rows.at(-1)]) {
      for (const z of [-0.55, 0.39]) {
        const x = side * (room.bankWidth / 2 + 0.12);
        include(x, row.y + 0.28 + 0.49 * centered, row.z + z);
        include(x, row.y + 1.15, row.z + z);
      }
    }
  }
  const top = Math.atan2(cameraY - screen.position.y - screen.height / 2, cameraZ - screen.position.z);
  maxY = Math.max(maxY, Math.tan(tilt - top) * centered);
  const field = Math.max(0.14, maxX / (aspect * 0.89), maxY / 0.78);
  return { pos, orientation, fov: clamp(radToDeg(2 * Math.atan(field / zoom)), 18, 113) };
}

export function seatedPose(item, screen, aspect, { side, pan, tilt, zoom }) {
  const eye = getSeatPovCamera(item, screen, side);
  const pos = new THREE.Vector3().copy(eye.target);
  const orientation = rotation(pos, new THREE.Vector3().copy(eye.lookAt));
  const euler = new THREE.Euler().setFromQuaternion(orientation, 'YXZ');
  euler.y += pan;
  // Leave a little more room below the screen for the heads in the row ahead.
  const pitch = THREE.MathUtils.smoothstep(item.position.z - screen.position.z, 4.8, 8.2) * 0.085;
  euler.x = clamp(euler.x + tilt - pitch, -1.12, 1.24);
  orientation.setFromEuler(euler);
  // Hold the same lens between seats. Proximity must change how much of the
  // screen fits, instead of always zooming the movie to the same size.
  const fov = clamp(radToDeg(2 * Math.atan(0.95 / (aspect * zoom))), 36, 112);
  return { pos, orientation, fov };
}
