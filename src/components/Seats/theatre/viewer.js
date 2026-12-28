import * as THREE from 'three';
import { PRESET_ANGLES } from '../../../utils/seatMap3DHelper.js';
import { overviewPose, seatedPose } from './camera';
import { loadSeats } from './chairs';
import { bindGestures } from './interaction';
import { theatreLights } from './lighting';
import { createMarkers } from './markers';
import { buildRoom } from './room';
import { createProjection } from './screen';
import { screenFrame } from './screenFrame';

const { clamp, lerp, smootherstep } = THREE.MathUtils;
const emptySelection = new Set();
const look = () => ({ pan: 0, tilt: 0, zoom: 1 });

function disposeScene(scene) {
  const resources = new Set();
  scene.traverse(node => {
    if (node.isInstancedMesh) resources.add(node);
    if (node.geometry) resources.add(node.geometry);
    if (node.material) {
      resources.add(node.material);
      if (node.material.map) resources.add(node.material.map);
    }
  });
  resources.forEach(resource => resource.dispose());
}

export function createViewer(stage, layout, callbacks) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x08080b);
  const camera = new THREE.PerspectiveCamera(56, 1, 0.035, 175);
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', { antialias: true, powerPreference: 'low-power', alpha: false });
  if (!context) throw new Error('WebGL 2 unavailable');
  const renderer = new THREE.WebGLRenderer({ canvas, context });
  canvas.setAttribute('aria-hidden', 'true');
  stage.prepend(canvas);

  let width = 1,
    height = 1,
    frame = 0,
    disposed = false,
    cameraChanged = true,
    playerVisible = false,
    visible = true;
  let preset = 'center',
    yaw = 0,
    elevation = PRESET_ANGLES.center[1],
    zoom = 1;
  let eye = null,
    gaze = look(),
    transition = null,
    lighting = null;
  let byId = new Map(layout.seats.map(item => [item.id, item]));
  let selected = emptySelection,
    focus = null,
    focusSide = 0,
    repaint,
    showLabels = true,
    audience = true;
  const lights = theatreLights(layout);
  const room = buildRoom(scene, layout, lights);
  const screen = createProjection(room.front, layout.screen, lights, invalidate);
  let projectPlayer = null;
  const markers = createMarkers(stage, camera, layout);
  const peek = stage.parentElement.querySelector('.aud-peek');
  const preview = peek.querySelector('canvas');
  const previewCamera = new THREE.PerspectiveCamera(55, preview.width / preview.height, 0.035, 175);
  let peekTimer;
  const hidePreview = () => {
    clearTimeout(peekTimer);
    delete peek.dataset.side;
  };
  function previewSeat(id, side) {
    hidePreview();
    if (!id || width < 715 || !repaint) return;
    peekTimer = setTimeout(() => {
      if (transition || eye || disposed || focus !== id || !visible || document.hidden) return;
      const item = byId.get(id);
      if (!item || !stage.clientWidth || !stage.clientHeight) return;
      const view = seatedPose(item, layout.screen, previewCamera.aspect, { ...look(), side });
      previewCamera.position.copy(view.pos);
      previewCamera.quaternion.copy(view.orientation);
      previewCamera.fov = view.fov;
      previewCamera.updateProjectionMatrix();
      // Reuse the same context and geometry. Copy only the small view before
      // redrawing the main camera in this frame, never within an idle loop.
      const ratio = Math.min(
        renderer.domElement.width / preview.width,
        renderer.domElement.height / preview.height,
        1,
      );
      const w = Math.floor(preview.width * ratio),
        h = Math.floor(preview.height * ratio);
      if (!w || !h) return;
      const pixelRatio = renderer.getPixelRatio();
      try {
        renderer.setScissorTest(true);
        renderer.setScissor(0, 0, w / pixelRatio, h / pixelRatio);
        renderer.setViewport(0, 0, w / pixelRatio, h / pixelRatio);
        room.cutaway(view.pos);
        if (playerVisible) screen.setPlayerVisible(false);
        repaint(byId, emptySelection, null, { id }, audience);
        renderer.render(scene, previewCamera);
        preview
          .getContext('2d')
          .drawImage(canvas, 0, canvas.height - h, w, h, 0, 0, preview.width, preview.height);
        peek.dataset.side = item.position.x < 0 ? 'right' : 'left';
      } finally {
        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, width, height);
        room.cutaway(camera.position);
        if (playerVisible) screen.setPlayerVisible(true);
        repaint(byId, selected, focus);
        renderer.render(scene, camera);
      }
    }, 125);
  }
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const target = () =>
    eye
      ? seatedPose(byId.get(eye.id), layout.screen, camera.aspect, { ...gaze, side: eye.side })
      : overviewPose(layout, camera.aspect, { yaw, elevation, zoom });

  function refresh() {
    cameraChanged = true;
    repaint?.(byId, eye ? emptySelection : selected, eye ? null : focus, eye, audience);
    invalidate();
  }
  function invalidate() {
    if (!frame && !disposed && visible && !document.hidden) frame = requestAnimationFrame(draw);
  }
  function positionCamera(now) {
    const { pos, orientation, fov } = target();
    if (transition) {
      const t = smootherstep(now - transition.start, 0, transition.duration);
      if (transition.orbit) {
        const orbit = overviewPose(layout, camera.aspect, {
          yaw: lerp(transition.yaw, yaw, t),
          elevation: lerp(transition.elevation, elevation, t),
          zoom: lerp(transition.zoom, zoom, t),
        });
        camera.position.copy(orbit.pos);
        camera.quaternion.copy(orbit.orientation);
        camera.fov = orbit.fov;
      } else {
        camera.position.lerpVectors(transition.pos, pos, t);
        // Lift above headrests on entry, and stay level while sliding to a neighbouring seat.
        camera.position.y += transition.lift * Math.sin(t * Math.PI);
        camera.quaternion.slerpQuaternions(transition.orientation, orientation, t);
        camera.fov = lerp(transition.fov, fov, t);
      }
      if (t >= 1) {
        transition = null;
        delete stage.dataset.moving;
      }
    } else {
      camera.position.copy(pos);
      camera.quaternion.copy(orientation);
      camera.fov = fov;
    }
    camera.updateProjectionMatrix();
    room.cutaway(camera.position);
  }
  function draw(now) {
    frame = 0;
    if (disposed || !visible || document.hidden) return;
    // A movie frame doesn't require recomputing the camera, reprojecting seat
    // labels or updating the selected seats. Keep the work on the GPU.
    const moved = cameraChanged || !!transition;
    if (moved) positionCamera(now);
    if (lighting) {
      const t = smootherstep(now - lighting.start, 0, 340);
      lights.house.value = lerp(lighting.from, lighting.to, t);
      if (t >= 1) lighting = null;
    }
    screen.movie.update(renderer);
    if (projectPlayer && moved) {
      camera.updateMatrixWorld();
      const lookingAway = !eye && ['back', 'top'].includes(preset);
      const placement = lookingAway || !room.front.visible
        ? null
        : screenFrame(camera, layout, width, height, !!eye, height < 265);
      if (placement || !transition) {
        playerVisible = Boolean(placement);
        screen.setPlayerVisible(playerVisible);
        projectPlayer(placement);
      }
    }
    renderer.render(scene, camera);
    if (!eye && !transition && moved) markers.project(width, height, selected, focus);
    cameraChanged = false;
    if (transition || lighting) invalidate();
  }
  const fly = (duration, lift, orbit = false) => {
    hidePreview();
    if (reduceMotion.matches) {
      transition = null;
      delete stage.dataset.moving;
      return;
    }
    transition = {
      start: performance.now(),
      duration,
      lift,
      orbit: orbit && !transition,
      yaw,
      elevation,
      zoom,
      pos: camera.position.clone(),
      orientation: camera.quaternion.clone(),
      fov: camera.fov,
    };
    stage.dataset.moving = 'true';
  };
  function changePreset(next) {
    fly(eye ? 670 : 480, eye ? 0.75 : 0, !eye);
    eye = null;
    preset = next;
    const angles = PRESET_ANGLES[next];
    const delta = angles[0] - yaw;
    yaw += Math.atan2(Math.sin(delta), Math.cos(delta));
    elevation = angles[1];
    zoom = 1;
    refresh();
  }
  function viewFrom(next) {
    if (!byId.has(next.id)) return;
    const shift = eye && Math.abs(byId.get(eye.id).rowIndex - byId.get(next.id).rowIndex);
    fly(eye ? 400 : 720, eye ? Math.min(0.84, shift * 0.23) : 0.72);
    eye = next;
    gaze = look();
    refresh();
  }
  const zoomBy = factor => {
    cameraChanged = true;
    if (transition) return;
    if (eye) gaze.zoom = clamp(gaze.zoom * factor, 0.85, 1.75);
    else zoom = clamp(zoom * factor, 0.78, 2.85);
    invalidate();
  };
  const resize = () => {
    hidePreview();
    const w = stage.clientWidth,
      h = stage.clientHeight;
    if (!w || !h) return;
    width = w;
    height = h;
    stage.parentElement.toggleAttribute('data-compact', h < 265);
    cameraChanged = true;
    camera.aspect = w / h;
    const pixelRatio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(2200000 / (w * h)));
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(w, h, false);
    invalidate();
  };
  const visibility = () => {
    if (!document.hidden) invalidate();
  };
  const lost = event => {
    event.preventDefault();
    if (!disposed) callbacks.fallback();
  };
  const resizeObserver = new ResizeObserver(resize);
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) invalidate();
  });
  document.addEventListener('visibilitychange', visibility);
  canvas.addEventListener('webglcontextlost', lost);
  resizeObserver.observe(stage);
  observer.observe(stage);
  resize();
  // A cached model can finish before the first animation frame. Begin voice-
  // requested camera moves at the overview, never at the WebGL origin.
  const startingView = target();
  camera.position.copy(startingView.pos);
  camera.quaternion.copy(startingView.orientation);
  camera.fov = startingView.fov;

  const clearGestures = bindGestures(stage, {
    orbit(dx, dy) {
      cameraChanged = true;
      if (transition) return;
      if (eye) {
        gaze.pan += (dx * 3.1) / width;
        gaze.tilt = clamp(gaze.tilt + (dy * 2.4) / height, -1.35, 1.15);
      } else {
        yaw -= (dx * Math.PI * 1.45) / width;
        elevation = clamp(elevation + (dy * 2.2) / height, 0.2, 1.53);
        if (preset) {
          preset = null;
          callbacks.freeOrbit();
        }
      }
      invalidate();
    },
    zoom: zoomBy,
    hover(point) {
      const hit = point && !transition && !eye ? markers.at(point, width, height, showLabels) : null;
      const side = hit ? markers.sideAt(hit, point) : 0;
      stage.dataset.cursor = hit ? (byId.get(hit).state === 'available' ? 'pointer' : 'not-allowed') : 'grab';
      if (hit !== focus || side !== focusSide) {
        focus = hit;
        focusSide = side;
        callbacks.hover(hit ? { id: hit, side } : null);
        previewSeat(hit, side);
        refresh();
      }
    },
    peek(point) {
      if (transition || eye) return false;
      const hit = markers.at(point, width, height, showLabels);
      if (hit) callbacks.peek(hit, markers.sideAt(hit, point));
      return Boolean(hit);
    },
    tap(point) {
      if (transition || eye) return;
      const hit = markers.at(point, width, height, showLabels);
      if (hit) callbacks.tap(hit, markers.sideAt(hit, point));
    },
    reset() {
      if (eye) viewFrom(eye);
    },
  });
  loadSeats(scene, layout, lights, () => disposed)
    .then(update => {
      if (!disposed && update) {
        repaint = update;
        refresh();
        callbacks.ready();
      }
    })
    .catch(() => {
      if (!disposed) callbacks.fallback();
    });

  return {
    changePreset,
    viewFrom,
    zoomBy,
    update(current, ids, labels, people) {
      audience = people;
      byId = current;
      selected = ids;
      showLabels = labels;
      refresh();
    },
    setDim(dim) {
      const value = dim ? 0.025 : 1;
      if (reduceMotion.matches) {
        lights.house.value = value;
        lighting = null;
      } else if (lights.house.value !== value || lighting) {
        lighting = { start: performance.now(), from: lights.house.value, to: value };
      }
      invalidate();
    },
    setScreen: screen.update,
    setProjector(callback) {
      projectPlayer = callback;
      if (!callback) {
        playerVisible = false;
        screen.setPlayerVisible(false);
      }
      cameraChanged = true;
      invalidate();
    },
    setVideo: screen.movie.attach,
    setBounce: screen.movie.setBounce,
    dispose() {
      disposed = true;
      hidePreview();
      screen.dispose();
      clearGestures();
      document.removeEventListener('visibilitychange', visibility);
      canvas.removeEventListener('webglcontextlost', lost);
      resizeObserver.disconnect();
      observer.disconnect();
      cancelAnimationFrame(frame);
      disposeScene(scene);
      renderer.dispose();
      if (!context.isContextLost()) renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
