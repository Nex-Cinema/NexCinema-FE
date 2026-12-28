import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PerspectiveCamera, Raycaster, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  buildSeatMap3DLayout, getSeatPovCamera, PRESET_ANGLES, SEAT_3D_DIMENSIONS, withSeatMapDimensions,
} from '../src/utils/seatMap3DHelper.js';
import { overviewPose, seatedPose } from '../src/components/Seats/theatre/camera.js';
import { screenFrame } from '../src/components/Seats/theatre/screenFrame.js';

function room(rows, cols, aisles = {}) {
  const seats = [];
  for (let i = 1; i <= rows; i++)
    for (let c = 1; c <= cols; c++) {
      if (aisles.rows?.includes(i) || aisles.cols?.includes(c)) continue;
      const name = String.fromCharCode(i + 64) + c;
      seats.push({ TenGhe: name, MaGheSuatChieu: name, TrangThai: 'TRONG' });
    }
  return buildSeatMap3DLayout({ SoDoGhe: { TongHang: rows, TongCot: cols, CauTruc: { aisles } }, Ghe: seats });
}

test('missing and zero dimensions use the actual grid including the second cushion of the last pair', () => {
  const Ghe = [{ TenGhe: 'A2' }, { TenGhe: 'C3–C4', DoRongCot: 2 }];
  for (const missing of [undefined, null, 0, '0']) {
    const data = { Ghe, SoDoGhe: { TongHang: missing, TongCot: missing } };
    const layout = buildSeatMap3DLayout(data);
    assert.equal(layout.seats.length, 2);
    assert.equal(layout.totalRows, 3);
    assert.equal(layout.totalColumns, 4);
    const restored = withSeatMapDimensions(data);
    assert.deepEqual(restored.SoDoGhe, { TongHang: 3, TongCot: 4 });
    assert.equal(restored.Ghe, Ghe);
    assert.equal(withSeatMapDimensions(restored), restored);
  }
  for (const SoDoGhe of [{ TongHang: 2, TongCot: 0 }, { TongHang: null, TongCot: 3 }]) {
    assert.deepEqual(buildSeatMap3DLayout({ Ghe, SoDoGhe }).seats.map(s => s.label), ['A2']);
  }
});

test('empty aisle rows preserve physical positions and do not remove the following row', () => {
  const hall = room(8, 10, { rows: [4], cols: [5] });
  assert.equal(hall.seats.length, 63);
  assert.deepEqual(
    hall.rows.map(r => r.rowName),
    ['A', 'B', 'C', 'E', 'F', 'G', 'H'],
  );
  const [a, b, c, e] = hall.rows;
  assert.ok(Math.abs(e.z - c.z - 2 * (b.z - a.z)) < 0.0001);
  assert.equal(e.rowIndex, 4);
  assert.ok(e.y > c.y);
  assert.equal(hall.seats.filter(s => s.colIndex === 4).length, 0);
});

test('the two eye positions of a couple seat share a single selectable seat with distinct views', () => {
  const hall = buildSeatMap3DLayout({
    SoDoGhe: { TongHang: 1, TongCot: 4 },
    Ghe: [
      { TenGhe: 'A1–A2', MaGheSuatChieu: 'pair', DoRongCot: 2, SucChua: 2, TrangThai: 'TRONG' },
      { TenGhe: 'A4', MaGheSuatChieu: 'off', KhaDung: false, TrangThai: 'TRONG' },
    ],
  });
  assert.equal(hall.seats.length, 2);
  assert.equal(hall.seats[0].kind, 'couple');
  assert.equal(hall.seats[1].state, 'maintenance');
  const left = getSeatPovCamera(hall.seats[0], hall.screen, -1);
  const right = getSeatPovCamera(hall.seats[0], hall.screen, 1);
  assert.ok(left.target.x < right.target.x);
  assert.ok(left.offCenter > right.offCenter);
});

test('the exported loveseat fits between the shared arms and has a continuous seat without a divider', async () => {
  const file = await readFile(new URL('../src/assets/theatre/recliner.glb', import.meta.url));
  const { scene } = await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), '');
  const pitch = SEAT_3D_DIMENSIONS.colSpacing;
  const seat = scene.getObjectByName('Loveseat');
  const arm = scene.getObjectByName('Arm');
  assert.ok(seat?.geometry.hasAttribute('color'), 'upholstery needs baked vertex colours');
  const box = seat.geometry.boundingBox;
  const armBox = arm.geometry.boundingBox;
  assert.ok(box.min.x >= -pitch + armBox.max.x && box.max.x <= pitch + armBox.min.x);
  assert.ok(box.max.y < 1.21, 'headrest must clear the seated camera');
  const below = new Vector3(0, -1, 0);
  for (const x of [-pitch / 2, 0, pitch / 2]) {
    const [hit] = new Raycaster(new Vector3(x, 1, -0.2), below).intersectObject(seat);
    assert.ok(hit && hit.point.y > 0.38 && hit.point.y < 0.52, `unexpected cushion height at ${x}`);
  }
});

test('picking another row changes the screen angle without changing the camera lens', () => {
  const hall = room(8, 9);
  const seat = id => hall.seats.find(item => item.id === id);
  const front = seat('A5'),
    back = seat('H5');
  const angle = s => getSeatPovCamera(s, hall.screen);
  assert.ok(angle(front).screenAngle > angle(back).screenAngle);
  assert.equal(angle(back).offCenter, 0);
  assert.equal(angle(seat('C1')).offCenter, angle(seat('C9')).offCenter);
  for (const aspect of [0.65, 1, 2.1]) {
    const pose = item => seatedPose(item, hall.screen, aspect, { side: 0, tilt: 0, pan: 0, zoom: 1 });
    assert.equal(pose(front).fov, pose(back).fov);
    assert.notDeepEqual(pose(front).pos, pose(back).pos);
  }
});

test('all booking anchors fit each preset across landscape and portrait even in larger rooms', () => {
  for (const [rows, cols] of [
    [1, 1],
    [5, 6],
    [8, 10],
    [4, 15],
    [15, 5],
    [15, 15],
  ]) {
    const hall = room(rows, cols);
    for (const aspect of [0.59, 0.87, 1.4, 2.14, 2.9]) {
      for (const [name, [yaw, elevation]] of Object.entries(PRESET_ANGLES)) {
        const { pos, orientation, fov } = overviewPose(hall, aspect, { yaw, elevation, zoom: 1 });
        const camera = new PerspectiveCamera(fov, aspect, 0.035, 175);
        camera.position.copy(pos);
        camera.quaternion.copy(orientation);
        camera.updateMatrixWorld();
        for (const {
          position: { x, y, z },
          label,
        } of hall.seats) {
          const projected = new Vector3(x, y + 0.9, z + 0.27).project(camera);
          assert.ok(
            Math.abs(projected.x) < 1 && Math.abs(projected.y) < 1 && projected.z < 1,
            `${rows}x${cols}, ${aspect}, ${name}, ${label} was clipped at ${projected.toArray()}`,
          );
        }
      }
    }
  }
});

test('inline trailer fits on mobile, tablet and desktop from the overview and outermost seats', () => {
  for (const hall of [room(5, 6), room(8, 12)]) {
    for (const [width, height] of [[282, 435], [352, 435], [800, 505], [1105, 486]]) {
      const aspect = width / height;
      const project = (pose, seated) => {
        const camera = new PerspectiveCamera(pose.fov, aspect, 0.035, 175);
        camera.position.copy(pose.pos);
        camera.quaternion.copy(pose.orientation);
        camera.updateMatrixWorld();
        const frame = screenFrame(camera, hall, width, height, seated);
        assert.ok(frame && frame.width >= 200 && frame.height >= 200);
        assert.ok(frame.width <= width && frame.height <= height);
        assert.match(frame.transform, /^matrix3d\(/);
        assert.doesNotMatch(frame.transform, /NaN|Infinity/);
        assert.equal(screenFrame(camera, hall, 180, height, seated), null);
        return frame.transform;
      };
      const [yaw, elevation] = PRESET_ANGLES.center;
      const overview = project(overviewPose(hall, aspect, { yaw, elevation, zoom: 1 }), false);
      for (const row of [hall.rows[0], hall.rows.at(-1)]) {
        for (const seat of [row.seats[0], row.seats.at(-1)]) {
          const pose = seatedPose(seat, hall.screen, aspect, { side: 0, tilt: 0, pan: 0, zoom: 1 });
          assert.notEqual(project(pose, true), overview);
        }
      }
    }
  }
});
