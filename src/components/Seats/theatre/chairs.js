import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import reclinerUrl from '../../../assets/theatre/recliner.glb?url';
import { getSeat3DVisualState, SEAT_3D_DIMENSIONS } from '../../../utils/seatMap3DHelper.js';
import { theatreMaterial } from './lighting';

const pitch = SEAT_3D_DIMENSIONS.colSpacing;
const neutral = new THREE.Color(0xffffff);

function contacts(scene, layout) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const ctx = canvas.getContext('2d');
  const shadow = ctx.createRadialGradient(48, 48, 5, 48, 48, 48);
  shadow.addColorStop(0, 'rgba(0,0,0,.97)');
  shadow.addColorStop(0.52, 'rgba(0,0,0,.74)');
  shadow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = shadow;
  ctx.fillRect(0, 0, 96, 96);
  const material = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(canvas),
    depthWrite: false,
    transparent: true,
  });
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, layout.seats.length);
  const transform = new THREE.Object3D();
  transform.rotation.x = -Math.PI / 2;
  layout.seats.forEach(({ position, span }, i) => {
    transform.position.copy(position);
    transform.position.y += 0.007;
    transform.scale.set(span * pitch + 0.68, 1.38, 1);
    transform.updateMatrix();
    mesh.setMatrixAt(i, transform.matrix);
  });
  scene.add(mesh);
}

export async function loadSeats(scene, layout, uniforms, isDisposed) {
  // The private preview bundles this GLB inside the lazy chunk. Parse those
  // bytes locally so its same-origin network policy can stay unchanged.
  const loader = new GLTFLoader();
  const model = reclinerUrl.startsWith('data:')
    ? await loader.parseAsync(Uint8Array.from(atob(reclinerUrl.split(',')[1]), c => c.charCodeAt(0)).buffer, '')
    : await loader.loadAsync(reclinerUrl);
  const parts = {};
  model.scene.traverse(object => {
    if (!object.isMesh) return;
    object.material.dispose();
    if (isDisposed()) object.geometry.dispose();
    else parts[object.name] = object.geometry;
  });
  if (isDisposed()) return null;
  const singles = [],
    pairs = [],
    arms = [],
    places = [];
  const boundaries = new Set();
  for (const item of layout.seats) {
    const { position, span, id, colIndex, rowIndex } = item;
    const { x, y, z } = position;
    // A loveseat has one frame and one selection, but two potential viewers.
    if (span === 2) {
      pairs.push({ id, x, y, z });
      places.push({ id, x: x - pitch / 2, y, z }, { id, x: x + pitch / 2, y, z });
    } else {
      const place = { id, x, y, z };
      singles.push(place);
      places.push(place);
    }
    // Adjacent seats share one arm. There is no divider inside a couple unit.
    for (const edge of [-1, 1]) {
      const key = `${rowIndex}:${colIndex + (edge > 0 ? span : 0)}`;
      if (boundaries.has(key)) continue;
      boundaries.add(key);
      arms.push({ x: x + (edge * pitch * span) / 2, y, z });
    }
  }
  const material = theatreMaterial(uniforms, true);
  const matrix = new THREE.Matrix4();
  const batch = (geometry, instances, shader = material) => {
    if (!instances.length) {
      geometry.dispose();
      return null;
    }
    const mesh = new THREE.InstancedMesh(geometry, shader, instances.length);
    const accent = new THREE.InstancedBufferAttribute(new Float32Array(instances.length), 1);
    geometry.setAttribute('accent', accent);
    instances.forEach(({ x, y, z }, index) => {
      mesh.setColorAt(index, neutral);
      mesh.setMatrixAt(index, matrix.makeTranslation(x, y, z));
    });
    scene.add(mesh);
    return { mesh, instances, accent };
  };
  const upholstered = [batch(parts.Shell, singles), batch(parts.Loveseat, pairs)].filter(Boolean);
  batch(parts.Arm, arms);
  contacts(scene, layout);

  const people = theatreMaterial(uniforms, true);
  people.defines.AUDIENCE = 1;
  const guests = [batch(parts.Guest, places, people), batch(parts.GuestLong, places, people)];
  const clothes = [0x324960, 0x5f4542, 0x312939, 0x596769, 0x6d4d48];
  const color = new THREE.Color();
  const guest = new THREE.Object3D();
  return (byId, selected, focus, eye = null, audience = false) => {
    guests.forEach(({ mesh }) => {
      mesh.count = 0;
    });
    if (eye && audience) {
      const current = byId.get(eye.id);
      places.forEach(({ id, x, y, z }, i) => {
        const item = byId.get(id);
        const offset = current.rowIndex - item.rowIndex;
        // Simulated occupants are independent of bookings. Only rows ahead
        // contribute to sightlines. Leave some seats empty in each row.
        const seed = Math.abs(Math.sin(i * 48.73 + 4.236) * 981.91);
        if (offset <= 0 || offset > 8 || seed % 1 < 0.24) return;
        const { mesh } = guests[i % 3 === 1 ? 1 : 0];
        guest.position.set(x + 0.022 * Math.sin(seed), y, z);
        guest.scale.set(0.975 + Math.sin(seed) * 0.1, 0.96 + Math.cos(i * 11.28) * 0.027, 1);
        guest.rotation.y = Math.atan2(x, z - layout.screen.position.z) + 0.082 * Math.sin(seed);
        guest.updateMatrix();
        mesh.setColorAt(mesh.count, color.setHex(clothes[i % clothes.length]));
        mesh.setMatrixAt(mesh.count++, guest.matrix);
      });
    }
    guests.forEach(({ mesh }) => {
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
      mesh.boundingSphere = null;
    });
    upholstered.forEach(({ mesh, instances, accent }) => {
      instances.forEach(({ id, x, y, z }, i) => {
        const item = byId.get(id);
        const hover = focus === id;
        const visual = getSeat3DVisualState(item.seat, selected.has(id), hover);
        color.setHex(eye ? 0x98172a : visual.palette.fill);
        if (hover && visual.selectable) color.lerp(neutral, 0.09);
        mesh.setColorAt(i, color);
        mesh.setMatrixAt(i, matrix.makeTranslation(x, y + visual.elevationY, z));
        accent.setX(i, visual.selectable ? (selected.has(id) ? 1 : hover ? 0.25 : 0) : 0);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
      accent.needsUpdate = true;
    });
  };
}
