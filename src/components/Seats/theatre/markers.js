import * as THREE from 'three';
import { SEAT_3D_DIMENSIONS } from '../../../utils/seatMap3DHelper.js';

const { colSpacing } = SEAT_3D_DIMENSIONS;

// Labels stay in screen space. Raycasts use two simple proxies per seat,
// so touch selection never has to intersect each triangle of the upholstery.
export function createMarkers(stage, camera, layout) {
  const pointer = new THREE.Vector2();
  const caster = new THREE.Raycaster();
  const hit = new THREE.Vector3();
  const projected = new THREE.Vector3();
  const bounds = (x, y, z, w, h, d) =>
    new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(x, y, z), new THREE.Vector3(w, h, d));
  const markers = layout.seats.map(({ id, span, position: { x, y, z } }, i) => {
    const width = colSpacing * span;
    return {
      id,
      x,
      y,
      z,
      width,
      element: stage.querySelector(`[data-index="${i}"]`),
      boxes: [bounds(x, y + 0.72, z + 0.26, width, 0.87, 0.46), bounds(x, y + 0.33, z - 0.08, width, 0.62, 0.84)],
      u: 0,
      v: 0,
      radius: 0,
      hidden: true,
    };
  });

  function project(width, height, selected, focus) {
    const top = THREE.MathUtils.smoothstep(Math.abs(camera.quaternion.x), 0.43, 0.64);
    const front = THREE.MathUtils.smoothstep(-camera.position.z, -1.2, 1.2);
    const occupied = [];
    const sorted = markers
      .map(item => {
        const { x, y, z } = item;
        projected.set(
          x,
          y + (0.972 - 0.125 * front) * (1 - top) + 0.51 * top,
          z + (0.44 - 0.42 * front) * (1 - top) - 0.09 * top,
        );
        projected.applyMatrix4(camera.matrixWorldInverse);
        const scale = (height * camera.projectionMatrix.elements[5]) / (-2 * projected.z);
        item.radius = (scale * item.width) / 2;
        item.depth = -projected.z;
        projected.applyMatrix4(camera.projectionMatrix);
        item.u = ((projected.x + 1) * width) / 2;
        item.v = ((1 - projected.y) * height) / 2;
        item.primary = selected.has(item.id) || focus === item.id;
        return item;
      })
      .sort((a, b) => Number(b.primary) - Number(a.primary) || a.depth - b.depth);
    for (const item of sorted) {
      const { u, v, element, radius, primary } = item;
      const half = THREE.MathUtils.clamp(radius - 1, 6, item.width > 1 ? 19 : 10);
      const hidden =
        radius <= 0 ||
        u < 2 ||
        u > width - 2 ||
        v < 2 ||
        v > height - 2 ||
        (!primary &&
          (radius < 6 ||
            occupied.some(
              other =>
                Math.abs(other.u - u) < other.half + half &&
                Math.abs(other.v - v) < (radius < 14 ? 8 : radius < 24 ? 10 : 13),
            )));
      item.hidden = hidden;
      if (hidden) {
        element.style.visibility = 'hidden';
        continue;
      }
      occupied.push({ u, v, half });
      const scale = THREE.MathUtils.clamp((radius * 2) / (item.width > 1 ? 80 : 45), 0.8, 1.14);
      element.style.visibility = 'visible';
      element.style.transform = `translate3d(${u.toFixed(1)}px,${v.toFixed(1)}px,0) translate(-50%,-50%) scale(${scale.toFixed(2)})`;
    }
  }

  function at({ x, y }, width, height, labels) {
    if (labels) {
      // In portrait, consecutive rows can be less than a finger-width apart.
      // Pick the closest centre in overlapping label bounds, regardless of row order.
      let label,
        distance = Infinity;
      for (const item of markers) {
        if (item.hidden) continue;
        const dx = Math.abs(x - item.u),
          dy = Math.abs(y - item.v);
        if (dx > (item.width > 1 ? 24 : 12) || dy > 9) continue;
        const d = dx * dx + dy * dy;
        if (d < distance) {
          label = item;
          distance = d;
        }
      }
      if (label) return label.id;
    }
    pointer.set((x / width) * 2 - 1, 1 - (y / height) * 2);
    caster.setFromCamera(pointer, camera);
    let nearest = Infinity;
    let best = null;
    for (const item of markers) {
      for (const box of item.boxes) {
        if (!caster.ray.intersectBox(box, hit)) continue;
        const d = hit.distanceToSquared(camera.position);
        if (d < nearest) {
          nearest = d;
          best = item.id;
        }
      }
    }
    return best;
  }

  // A pair is one purchase. Resolve the side of the cushion for the camera
  // by projecting the row direction, including when facing the seats in reverse.
  function sideAt(id, point) {
    const seat = markers.find(m => m.id === id);
    if (!seat || seat.width <= 1) return 0;
    const across = camera.matrixWorldInverse.elements;
    const dx = point.x - seat.u,
      dy = point.y - seat.v;
    return dx * across[0] - dy * across[1] > 2 ? 1 : -1;
  }

  return { project, at, sideAt };
}
