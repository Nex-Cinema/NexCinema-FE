import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ChevronLeft, ChevronRight, Compass, Moon, Move3d, RotateCcw, Sun } from 'lucide-react';
import {
  buildSeatMap3DLayout,
  CAMERA_CONSTRAINTS,
  getCameraPresetPosition,
  getSeat3DVisualState,
} from '../../utils/seatMap3DHelper';
import { formatVND } from '../../utils/formatHelper';

const createLabelTexture = (text, { textColor = '#171717', bgColor = 'transparent', fontSize = 44, width = 128, height = 64 } = {}) => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, width, height);
  if (bgColor !== 'transparent') {
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.fillStyle = textColor;
  ctx.font = `700 ${fontSize}px "Be Vietnam Pro", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, width / 2, height / 2 + 1);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
};

const createRowBadgeTexture = (rowName) => {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, 128, 128);
  ctx.beginPath();
  ctx.arc(64, 64, 48, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#cbd5e1';
  ctx.stroke();

  ctx.fillStyle = '#334155';
  ctx.font = '800 54px "Be Vietnam Pro", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(rowName, 64, 66);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
};

const createGlowTexture = () => {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  grad.addColorStop(0.45, 'rgba(255, 255, 255, 0.42)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
};

const applySeatGlow = (group, visual, isSelected, isHovered) => {
  const { bodyMaterial, glowMaterial } = group.userData;
  if (isSelected) {
    bodyMaterial.emissive.setHex(visual.palette.fill);
    bodyMaterial.emissiveIntensity = 0.36;
    if (glowMaterial) {
      glowMaterial.color.setHex(visual.palette.fill);
      glowMaterial.opacity = 0.72;
    }
  } else if (isHovered && visual.selectable) {
    bodyMaterial.emissive.setHex(visual.palette.accent);
    bodyMaterial.emissiveIntensity = 0.2;
    if (glowMaterial) {
      glowMaterial.color.setHex(visual.palette.accent);
      glowMaterial.opacity = 0.42;
    }
  } else {
    bodyMaterial.emissive.setHex(0x000000);
    bodyMaterial.emissiveIntensity = 0;
    if (glowMaterial) {
      glowMaterial.opacity = 0;
    }
  }
};

const LIGHTING_THEMES = {
  light: {
    background: 0xf8fafc,
    floor: 0xf1f5f9,
    riser: 0xe2e8f0,
    riserEdge: 0xcbd5e1,
    riserEdgeEmissive: 0.16,
    hemiSky: 0xffffff,
    hemiGround: 0xe2e8f0,
    hemiIntensity: 1.05,
    dirIntensity: 0.95,
    rimIntensity: 0.45,
    screenEmissive: 0.24,
    screenLightIntensity: 1.35,
    floorGlowOpacity: 0.32,
  },
  cinema: {
    background: 0x0b1120,
    floor: 0x0f172a,
    riser: 0x1e293b,
    riserEdge: 0x334155,
    riserEdgeEmissive: 0.72,
    hemiSky: 0x94a3b8,
    hemiGround: 0x0f172a,
    hemiIntensity: 0.52,
    dirIntensity: 0.58,
    rimIntensity: 0.32,
    screenEmissive: 0.56,
    screenLightIntensity: 2.6,
    floorGlowOpacity: 0.58,
  },
};

const bendGeometry = (geometry, radius) => {
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const z = position.getZ(i);
    position.setZ(i, z + (x * x) / (2 * radius));
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
};

const createScreenTexture = () => {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(1, '#f1f5f9');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#d71920';
  ctx.fillRect(0, 0, canvas.width, 10);

  ctx.fillStyle = '#64748b';
  ctx.font = '800 44px "Be Vietnam Pro", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('MÀN HÌNH CHIẾU', canvas.width / 2, canvas.height / 2 + 6);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
};

const buildSeatMeshGroup = (seatItem, sharedGeos, glowTexture, disposables) => {
  const group = new THREE.Group();
  const isCouple = seatItem.span >= 2 || seatItem.kind === 'couple';

  const visual = getSeat3DVisualState(seatItem.seat, false, false);
  const bodyMaterial = new THREE.MeshStandardMaterial({
    color: visual.palette.fill,
    roughness: 0.55,
    metalness: 0.08,
    emissive: 0x000000,
    emissiveIntensity: 0,
  });
  const accentMaterial = new THREE.MeshStandardMaterial({
    color: visual.palette.accent,
    roughness: 0.45,
    metalness: 0.14,
  });
  disposables.materials.push(bodyMaterial, accentMaterial);

  let glowMaterial = null;
  if (glowTexture) {
    glowMaterial = new THREE.MeshBasicMaterial({
      map: glowTexture,
      color: visual.palette.accent,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    disposables.materials.push(glowMaterial);

    const glowMesh = new THREE.Mesh(
      isCouple ? sharedGeos.coupleGlowPlane : sharedGeos.singleGlowPlane,
      glowMaterial,
    );
    glowMesh.rotation.x = -Math.PI / 2;
    glowMesh.position.set(0, 0.025, 0.05);
    group.add(glowMesh);
  }

  if (isCouple) {
    // Ghế Sweetbox (ghế đôi): 2 đệm + 2 tựa riêng, 2 gối tựa đầu đôi và vách ngăn riêng tư 2 bên.
    const baseMesh = new THREE.Mesh(sharedGeos.coupleBase, accentMaterial);
    baseMesh.position.set(0, 0.12, 0);
    baseMesh.castShadow = true;
    baseMesh.receiveShadow = true;

    const leftCushion = new THREE.Mesh(sharedGeos.coupleHalfCushion, bodyMaterial);
    leftCushion.position.set(-0.52, 0.3, 0.05);
    leftCushion.castShadow = true;
    leftCushion.receiveShadow = true;

    const rightCushion = new THREE.Mesh(sharedGeos.coupleHalfCushion, bodyMaterial);
    rightCushion.position.set(0.52, 0.3, 0.05);
    rightCushion.castShadow = true;
    rightCushion.receiveShadow = true;

    const centerBridge = new THREE.Mesh(sharedGeos.coupleBridge, accentMaterial);
    centerBridge.position.set(0, 0.27, 0.05);

    const leftBack = new THREE.Mesh(sharedGeos.coupleHalfBack, bodyMaterial);
    leftBack.position.set(-0.52, 0.66, 0.34);
    leftBack.rotation.x = 0.14;
    leftBack.castShadow = true;

    const rightBack = new THREE.Mesh(sharedGeos.coupleHalfBack, bodyMaterial);
    rightBack.position.set(0.52, 0.66, 0.34);
    rightBack.rotation.x = 0.14;
    rightBack.castShadow = true;

    const leftPillow = new THREE.Mesh(sharedGeos.couplePillow, accentMaterial);
    leftPillow.position.set(-0.52, 1.06, 0.39);
    leftPillow.rotation.x = 0.14;
    leftPillow.castShadow = true;

    const rightPillow = new THREE.Mesh(sharedGeos.couplePillow, accentMaterial);
    rightPillow.position.set(0.52, 1.06, 0.39);
    rightPillow.rotation.x = 0.14;
    rightPillow.castShadow = true;

    const leftWing = new THREE.Mesh(sharedGeos.couplePrivacyWing, accentMaterial);
    leftWing.position.set(-1.06, 0.66, 0.08);
    leftWing.castShadow = true;

    const rightWing = new THREE.Mesh(sharedGeos.couplePrivacyWing, accentMaterial);
    rightWing.position.set(1.06, 0.66, 0.08);
    rightWing.castShadow = true;

    group.add(
      baseMesh,
      leftCushion,
      rightCushion,
      centerBridge,
      leftBack,
      rightBack,
      leftPillow,
      rightPillow,
      leftWing,
      rightWing,
    );
  } else {
    const baseMesh = new THREE.Mesh(sharedGeos.singleBase, accentMaterial);
    baseMesh.position.set(0, 0.12, 0);
    baseMesh.castShadow = true;
    baseMesh.receiveShadow = true;

    const cushion = new THREE.Mesh(sharedGeos.singleCushion, bodyMaterial);
    cushion.position.set(0, 0.3, 0.05);
    cushion.castShadow = true;
    cushion.receiveShadow = true;

    const backrest = new THREE.Mesh(sharedGeos.singleBack, bodyMaterial);
    backrest.position.set(0, 0.66, 0.34);
    backrest.rotation.x = 0.14;
    backrest.castShadow = true;

    const leftArm = new THREE.Mesh(sharedGeos.armrest, accentMaterial);
    leftArm.position.set(-0.46, 0.45, 0.05);
    leftArm.castShadow = true;

    const rightArm = new THREE.Mesh(sharedGeos.armrest, accentMaterial);
    rightArm.position.set(0.46, 0.45, 0.05);
    rightArm.castShadow = true;

    group.add(baseMesh, cushion, backrest, leftArm, rightArm);

    // Ghế VIP: thêm tựa đầu cao nổi bật phía trên tựa lưng
    if (seatItem.kind === 'vip') {
      const headrestStem = new THREE.Mesh(sharedGeos.vipHeadrestStem, accentMaterial);
      headrestStem.position.set(0, 1.03, 0.39);
      headrestStem.rotation.x = 0.14;

      const headrest = new THREE.Mesh(sharedGeos.vipHeadrest, accentMaterial);
      headrest.position.set(0, 1.15, 0.4);
      headrest.rotation.x = 0.14;
      headrest.castShadow = true;

      group.add(headrestStem, headrest);
    }
  }

  const labelTexture = createLabelTexture(seatItem.label, {
    textColor: visual.palette.text,
    fontSize: isCouple ? 34 : 42,
    width: isCouple ? 192 : 128,
    height: 64,
  });
  let labelMaterial = null;
  if (labelTexture) {
    labelMaterial = new THREE.MeshBasicMaterial({
      map: labelTexture,
      transparent: true,
      depthWrite: false,
    });
    disposables.textures.push(labelTexture);
    disposables.materials.push(labelMaterial);

    const labelPlaneBack = new THREE.Mesh(
      isCouple ? sharedGeos.coupleLabelPlane : sharedGeos.singleLabelPlane,
      labelMaterial,
    );
    labelPlaneBack.position.set(0, 0.69, 0.44);
    labelPlaneBack.rotation.x = 0.14;
    group.add(labelPlaneBack);

    const labelPlaneFront = new THREE.Mesh(
      isCouple ? sharedGeos.coupleLabelPlane : sharedGeos.singleLabelPlane,
      labelMaterial,
    );
    labelPlaneFront.position.set(0, 0.69, 0.24);
    labelPlaneFront.rotation.y = Math.PI;
    labelPlaneFront.rotation.x = -0.14;
    group.add(labelPlaneFront);
  }

  group.position.set(seatItem.position.x, seatItem.position.y, seatItem.position.z);
  group.userData = {
    seatId: seatItem.id,
    seatItem,
    baseY: seatItem.position.y,
    targetY: seatItem.position.y,
    springVelY: 0,
    targetTiltX: 0,
    tiltVelX: 0,
    bodyMaterial,
    accentMaterial,
    glowMaterial,
    labelMaterial,
    isCouple,
    lastTextColor: visual.palette.text,
  };
  group.traverse((child) => {
    child.userData.seatId = seatItem.id;
  });

  return group;
};

const getTooltipStatusText = (seat, isSelected) => {
  if (isSelected) return 'Đang chọn · Bấm để hủy';
  if (seat.TrangThai === 'DA_DAT') return 'Đã đặt';
  if (seat.TrangThai === 'DANG_GIU') return 'Đang được giữ';
  return 'Còn trống · Bấm để chọn';
};

const SeatMap3D = ({ data, selectedSeats, onSeatClick, onWebGLUnavailable }) => {
  const containerRef = useRef(null);
  const sceneStateRef = useRef(null);
  const onSeatClickRef = useRef(onSeatClick);
  const onWebGLUnavailableRef = useRef(onWebGLUnavailable);
  const selectedIdsRef = useRef(new Set());
  const hoveredIdRef = useRef(null);

  const [hoveredInfo, setHoveredInfo] = useState(null);
  const [activePreset, setActivePreset] = useState('center');
  const [lightingMode, setLightingMode] = useState('light');
  const [cursorStyle, setCursorStyle] = useState('grab');
  const lightingModeRef = useRef('light');

  const layout = useMemo(() => buildSeatMap3DLayout(data), [data]);
  const selectedIds = useMemo(
    () => new Set((selectedSeats || []).map((item) => item.MaGheSuatChieu)),
    [selectedSeats],
  );

  useEffect(() => {
    onSeatClickRef.current = onSeatClick;
  }, [onSeatClick]);

  useEffect(() => {
    onWebGLUnavailableRef.current = onWebGLUnavailable;
  }, [onWebGLUnavailable]);

  useEffect(() => {
    const prevSelectedIds = selectedIdsRef.current;
    selectedIdsRef.current = selectedIds;
    const state = sceneStateRef.current;
    if (!state) return;

    state.seatGroups.forEach((group, seatId) => {
      const wasSelected = prevSelectedIds.has(seatId);
      const isSelected = selectedIds.has(seatId);
      const isHovered = hoveredIdRef.current === seatId;
      const visual = getSeat3DVisualState(group.userData.seatItem.seat, isSelected, isHovered);

      group.userData.bodyMaterial.color.setHex(visual.palette.fill);
      group.userData.accentMaterial.color.setHex(visual.palette.accent);
      applySeatGlow(group, visual, isSelected, isHovered);
      group.userData.targetY = group.userData.baseY + visual.elevationY;
      group.userData.targetTiltX = isSelected ? 0.065 : 0;
      group.scale.setScalar(visual.scale);

      if (wasSelected !== isSelected) {
        group.userData.springVelY = isSelected ? 0.048 : -0.028;
        group.userData.tiltVelX = isSelected ? 0.018 : -0.014;
        state.spawnRipple(group, visual.palette.fill, isSelected);
      }

      if (group.userData.labelMaterial && group.userData.lastTextColor !== visual.palette.text) {
        const nextTexture = createLabelTexture(group.userData.seatItem.label, {
          textColor: visual.palette.text,
          fontSize: group.userData.isCouple ? 34 : 42,
          width: group.userData.isCouple ? 192 : 128,
          height: 64,
        });
        if (nextTexture) {
          group.userData.labelMaterial.map?.dispose();
          group.userData.labelMaterial.map = nextTexture;
          group.userData.labelMaterial.needsUpdate = true;
          group.userData.lastTextColor = visual.palette.text;
          state.disposables.textures.push(nextTexture);
        }
      }
    });
  }, [selectedIds]);

  useEffect(() => {
    lightingModeRef.current = lightingMode;
    sceneStateRef.current?.applyLightingMode(lightingMode);
  }, [lightingMode]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || layout.seats.length === 0) return undefined;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    } catch {
      onWebGLUnavailableRef.current?.();
      return undefined;
    }

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = false;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const initialTheme = LIGHTING_THEMES[lightingModeRef.current] || LIGHTING_THEMES.light;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(initialTheme.background);

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 160);
    camera.position.set(layout.camera.position.x, layout.camera.position.y, layout.camera.position.z);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(layout.camera.target.x, layout.camera.target.y, layout.camera.target.z);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minAzimuthAngle = CAMERA_CONSTRAINTS.minAzimuthAngle;
    controls.maxAzimuthAngle = CAMERA_CONSTRAINTS.maxAzimuthAngle;
    controls.minPolarAngle = CAMERA_CONSTRAINTS.minPolarAngle;
    controls.maxPolarAngle = CAMERA_CONSTRAINTS.maxPolarAngle;
    controls.minDistance = layout.camera.minDistance;
    controls.maxDistance = layout.camera.maxDistance;
    controls.update();

    const disposables = {
      geometries: [],
      materials: [],
      textures: [],
    };

    // Hệ ánh sáng thích ứng giữa nền sáng và chế độ đèn rạp tối dịu
    const hemiLight = new THREE.HemisphereLight(initialTheme.hemiSky, initialTheme.hemiGround, initialTheme.hemiIntensity);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, initialTheme.dirIntensity);
    dirLight.position.set(7, 15, 11);
    dirLight.castShadow = false;
    const shadowBound = Math.max(layout.totalColumns, layout.totalRows) * 1.3 + 4;
    scene.add(dirLight);

    const rimLight = new THREE.DirectionalLight(0xf1f5f9, initialTheme.rimIntensity);
    rimLight.position.set(-8, 8, -10);
    scene.add(rimLight);

    // Sàn nền tổng
    const floorGeo = new THREE.PlaneGeometry(shadowBound * 3, shadowBound * 3);
    const floorMat = new THREE.MeshStandardMaterial({ color: initialTheme.floor, roughness: 0.95 });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = -0.04;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);
    disposables.geometries.push(floorGeo);
    disposables.materials.push(floorMat);

    // Các bậc thang theo từng hàng + đèn LED mép bậc + nhãn hàng A, B, C... (billboard luôn hướng vào camera)
    const riserMat = new THREE.MeshStandardMaterial({ color: initialTheme.riser, roughness: 0.88 });
    const riserEdgeMat = new THREE.MeshStandardMaterial({
      color: initialTheme.riserEdge,
      roughness: 0.5,
      emissive: 0xd71920,
      emissiveIntensity: initialTheme.riserEdgeEmissive,
    });
    disposables.materials.push(riserMat, riserEdgeMat);

    layout.rows.forEach((row) => {
      const riserHeight = row.y + 0.14;
      const riserGeo = new THREE.BoxGeometry(row.width, riserHeight, row.depth - 0.08);
      const riserMesh = new THREE.Mesh(riserGeo, riserMat);
      riserMesh.position.set(0, riserHeight / 2 - 0.14, row.z);
      riserMesh.receiveShadow = true;
      scene.add(riserMesh);
      disposables.geometries.push(riserGeo);

      const stripGeo = new THREE.BoxGeometry(row.width, 0.04, 0.06);
      const stripMesh = new THREE.Mesh(stripGeo, riserEdgeMat);
      stripMesh.position.set(0, row.y, row.z - (row.depth - 0.08) / 2);
      scene.add(stripMesh);
      disposables.geometries.push(stripGeo);

      const rowTex = createRowBadgeTexture(row.rowName);
      if (rowTex) {
        const spriteMat = new THREE.SpriteMaterial({ map: rowTex, transparent: true, depthWrite: false });
        disposables.textures.push(rowTex);
        disposables.materials.push(spriteMat);

        const leftMarker = new THREE.Sprite(spriteMat);
        leftMarker.position.set(row.leftLabelX, row.y + 0.42, row.z);
        leftMarker.scale.set(0.62, 0.62, 1);
        scene.add(leftMarker);
      }
    });

    // Texture hào quang dùng chung cho ghế đang chọn/hover và chân màn hình
    const glowTexture = createGlowTexture();
    if (glowTexture) disposables.textures.push(glowTexture);

    // Màn hình chiếu cong nhẹ 3D phía trước hàng A (tự làm mờ khi nằm giữa camera và sơ đồ ghế)
    const screenMaterials = [];
    let screenFrameMesh = null;
    let screenSurfaceMat = null;
    let screenFloorGlowMat = null;
    let screenGlowLight = null;
    let screenPlaneZ = null;
    let currentScreenOpacity = 1;
    let activeTheme = initialTheme;

    if (layout.screen) {
      const { width: sWidth, height: sHeight, position: sPos } = layout.screen;
      const curveRadius = Math.max(sWidth * 2.1, 14);
      screenPlaneZ = sPos.z;

      const frameGeo = bendGeometry(
        new THREE.BoxGeometry(sWidth + 0.36, sHeight + 0.32, 0.16, 32, 1, 1),
        curveRadius,
      );
      const frameMat = new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.4,
        metalness: 0.35,
        transparent: true,
        opacity: 1,
      });
      const frameMesh = new THREE.Mesh(frameGeo, frameMat);
      frameMesh.position.set(sPos.x, sPos.y, sPos.z - 0.1);
      frameMesh.castShadow = true;
      scene.add(frameMesh);
      screenFrameMesh = frameMesh;
      screenMaterials.push(frameMat);
      disposables.geometries.push(frameGeo);
      disposables.materials.push(frameMat);

      const screenTex = createScreenTexture();
      const screenGeo = bendGeometry(new THREE.PlaneGeometry(sWidth, sHeight, 32, 1), curveRadius);
      const screenMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: screenTex || undefined,
        roughness: 0.32,
        emissive: 0xffffff,
        emissiveIntensity: initialTheme.screenEmissive,
        transparent: true,
        opacity: 1,
      });
      const screenMesh = new THREE.Mesh(screenGeo, screenMat);
      screenMesh.position.set(sPos.x, sPos.y, sPos.z);
      scene.add(screenMesh);
      screenSurfaceMat = screenMat;
      screenMaterials.push(screenMat);
      disposables.geometries.push(screenGeo);
      disposables.materials.push(screenMat);
      if (screenTex) disposables.textures.push(screenTex);

      // Thanh nhấn đỏ NexCinema uốn cong theo chân màn hình + dải glow dịu trên sàn
      const glowBarGeo = bendGeometry(
        new THREE.BoxGeometry(sWidth * 0.72, 0.07, 0.1, 24, 1, 1),
        curveRadius,
      );
      const glowBarMat = new THREE.MeshBasicMaterial({
        color: 0xd71920,
        transparent: true,
        opacity: 1,
      });
      const glowBar = new THREE.Mesh(glowBarGeo, glowBarMat);
      glowBar.position.set(sPos.x, 0.12, sPos.z + 0.16);
      scene.add(glowBar);
      screenMaterials.push(glowBarMat);
      disposables.geometries.push(glowBarGeo);
      disposables.materials.push(glowBarMat);

      if (glowTexture) {
        const floorGlowGeo = new THREE.PlaneGeometry(sWidth * 0.94, 2.4);
        const floorGlowMat = new THREE.MeshBasicMaterial({
          map: glowTexture,
          color: 0xd71920,
          transparent: true,
          opacity: initialTheme.floorGlowOpacity,
          depthWrite: false,
        });
        const floorGlowMesh = new THREE.Mesh(floorGlowGeo, floorGlowMat);
        floorGlowMesh.rotation.x = -Math.PI / 2;
        floorGlowMesh.position.set(sPos.x, 0.01, sPos.z + 0.9);
        scene.add(floorGlowMesh);
        screenFloorGlowMat = floorGlowMat;
        screenMaterials.push(floorGlowMat);
        disposables.geometries.push(floorGlowGeo);
        disposables.materials.push(floorGlowMat);
      }

      screenGlowLight = new THREE.PointLight(0xfff1f2, initialTheme.screenLightIntensity, sWidth * 2.4, 1.5);
      screenGlowLight.position.set(sPos.x, sPos.y * 0.85, sPos.z + 1.5);
      scene.add(screenGlowLight);
    }

    // Shared geometries cho tất cả ghế (gồm tựa đầu VIP, gối/vách Sweetbox và vòng ripple)
    const sharedGeos = {
      singleBase: new THREE.BoxGeometry(0.68, 0.18, 0.62),
      singleCushion: new THREE.BoxGeometry(0.84, 0.2, 0.78),
      singleBack: new THREE.BoxGeometry(0.84, 0.72, 0.16),
      vipHeadrestStem: new THREE.BoxGeometry(0.32, 0.12, 0.1),
      vipHeadrest: new THREE.BoxGeometry(0.66, 0.22, 0.18),
      coupleBase: new THREE.BoxGeometry(1.92, 0.18, 0.62),
      coupleHalfCushion: new THREE.BoxGeometry(0.92, 0.2, 0.78),
      coupleBridge: new THREE.BoxGeometry(0.24, 0.14, 0.66),
      coupleHalfBack: new THREE.BoxGeometry(0.92, 0.72, 0.16),
      couplePillow: new THREE.BoxGeometry(0.68, 0.18, 0.16),
      couplePrivacyWing: new THREE.BoxGeometry(0.11, 0.92, 0.78),
      armrest: new THREE.BoxGeometry(0.11, 0.3, 0.7),
      singleLabelPlane: new THREE.PlaneGeometry(0.66, 0.32),
      coupleLabelPlane: new THREE.PlaneGeometry(1.32, 0.38),
      singleGlowPlane: new THREE.PlaneGeometry(1.45, 1.45),
      coupleGlowPlane: new THREE.PlaneGeometry(2.65, 1.55),
      rippleRing: new THREE.RingGeometry(0.42, 0.56, 36),
    };
    Object.values(sharedGeos).forEach((geo) => disposables.geometries.push(geo));

    const activeRipples = [];
    const spawnRipple = (group, colorHex, isSelectAction) => {
      const rippleMat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: isSelectAction ? 0.85 : 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const rippleMesh = new THREE.Mesh(sharedGeos.rippleRing, rippleMat);
      rippleMesh.rotation.x = -Math.PI / 2;
      rippleMesh.position.set(group.position.x, group.userData.baseY + 0.04, group.position.z + 0.05);
      const startScale = group.userData.isCouple ? 1.05 : 0.72;
      rippleMesh.scale.set(startScale * (group.userData.isCouple ? 1.45 : 1), startScale, 1);
      scene.add(rippleMesh);
      activeRipples.push({
        mesh: rippleMesh,
        material: rippleMat,
        progress: 0,
        isCouple: group.userData.isCouple,
        initialOpacity: isSelectAction ? 0.85 : 0.45,
      });
    };

    const seatGroups = new Map();
    const pickableObjects = [];

    layout.seats.forEach((seatItem) => {
      const seatGroup = buildSeatMeshGroup(seatItem, sharedGeos, glowTexture, disposables);
      const isSelected = selectedIdsRef.current.has(seatItem.id);
      if (isSelected) {
        const visual = getSeat3DVisualState(seatItem.seat, true, false);
        seatGroup.userData.bodyMaterial.color.setHex(visual.palette.fill);
        seatGroup.userData.accentMaterial.color.setHex(visual.palette.accent);
        applySeatGlow(seatGroup, visual, true, false);
        seatGroup.userData.targetY = seatGroup.userData.baseY + visual.elevationY;
        seatGroup.position.y = seatGroup.userData.targetY;
        seatGroup.scale.setScalar(visual.scale);
      }
      scene.add(seatGroup);
      seatGroups.set(seatItem.id, seatGroup);
      pickableObjects.push(seatGroup);
    });

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownPos = null;
    let cameraTransitionTarget = null;

    const handleControlStart = () => {
      cameraTransitionTarget = null;
      setCursorStyle('grabbing');
    };
    const handleControlEnd = () => {
      setCursorStyle(hoveredIdRef.current ? 'pointer' : 'grab');
    };
    controls.addEventListener('start', handleControlStart);
    controls.addEventListener('end', handleControlEnd);

    const updateSeatHoverVisual = (seatId) => {
      const group = seatGroups.get(seatId);
      if (!group) return;
      const isSelected = selectedIdsRef.current.has(seatId);
      const isHovered = hoveredIdRef.current === seatId;
      const visual = getSeat3DVisualState(group.userData.seatItem.seat, isSelected, isHovered);
      applySeatGlow(group, visual, isSelected, isHovered);
      group.userData.targetY = group.userData.baseY + visual.elevationY;
      group.scale.setScalar(visual.scale);
    };

    const pickSeatAtClientPoint = (clientX, clientY) => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(pickableObjects, true);
      if (hits.length === 0) return null;
      const seatId = hits[0].object.userData?.seatId;
      return seatId ? seatGroups.get(seatId) || null : null;
    };

    const handlePointerDown = (event) => {
      pointerDownPos = { x: event.clientX, y: event.clientY };
    };

    const handlePointerMove = (event) => {
      const hitGroup = pickSeatAtClientPoint(event.clientX, event.clientY);
      const nextHoveredId = hitGroup?.userData?.seatId || null;
      const prevHoveredId = hoveredIdRef.current;

      if (prevHoveredId !== nextHoveredId) {
        hoveredIdRef.current = nextHoveredId;
        if (prevHoveredId) updateSeatHoverVisual(prevHoveredId);
        if (nextHoveredId) updateSeatHoverVisual(nextHoveredId);
      }

      if (hitGroup) {
        const seatItem = hitGroup.userData.seatItem;
        const rect = container.getBoundingClientRect();
        setCursorStyle(seatItem.state === 'available' ? 'pointer' : 'not-allowed');
        setHoveredInfo({
          seat: seatItem.seat,
          capacity: seatItem.capacity,
          x: Math.min(Math.max(event.clientX - rect.left, 90), rect.width - 90),
          y: Math.max(event.clientY - rect.top - 14, 16),
        });
      } else {
        setCursorStyle(pointerDownPos ? 'grabbing' : 'grab');
        setHoveredInfo(null);
      }
    };

    const handlePointerUp = (event) => {
      if (!pointerDownPos) return;
      const distance = Math.hypot(event.clientX - pointerDownPos.x, event.clientY - pointerDownPos.y);
      pointerDownPos = null;

      if (distance >= CAMERA_CONSTRAINTS.dragThresholdPx) return;
      const hitGroup = pickSeatAtClientPoint(event.clientX, event.clientY);
      if (!hitGroup) return;

      const seatItem = hitGroup.userData.seatItem;
      if (seatItem.state === 'available') {
        onSeatClickRef.current?.(seatItem.seat);
      }
    };

    const handlePointerLeave = () => {
      pointerDownPos = null;
      const prevHoveredId = hoveredIdRef.current;
      hoveredIdRef.current = null;
      if (prevHoveredId) updateSeatHoverVisual(prevHoveredId);
      setHoveredInfo(null);
      setCursorStyle('grab');
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);
    renderer.domElement.addEventListener('pointerleave', handlePointerLeave);

    const resizeObserver = new ResizeObserver(() => {
      const nextWidth = Math.max(container.clientWidth, 240);
      const nextHeight = Math.max(container.clientHeight, 240);
      camera.aspect = nextWidth / nextHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(nextWidth, nextHeight);
    });
    resizeObserver.observe(container);

    let frameId = 0;
    const animate = () => {
      frameId = window.requestAnimationFrame(animate);

      if (cameraTransitionTarget) {
        camera.position.lerp(cameraTransitionTarget, 0.12);
        if (camera.position.distanceTo(cameraTransitionTarget) < 0.04) {
          camera.position.copy(cameraTransitionTarget);
          cameraTransitionTarget = null;
        }
      }

      const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.004);
      seatGroups.forEach((group, seatId) => {
        // Spring bounce theo trục Y + hơi ngả ghế nhẹ khi chọn
        const forceY = (group.userData.targetY - group.position.y) * 0.2;
        group.userData.springVelY = (group.userData.springVelY + forceY) * 0.74;
        if (Math.abs(group.userData.springVelY) > 0.0004 || Math.abs(group.userData.targetY - group.position.y) > 0.001) {
          group.position.y += group.userData.springVelY;
        }

        const forceTilt = (group.userData.targetTiltX - group.rotation.x) * 0.18;
        group.userData.tiltVelX = (group.userData.tiltVelX + forceTilt) * 0.74;
        if (Math.abs(group.userData.tiltVelX) > 0.0003 || Math.abs(group.userData.targetTiltX - group.rotation.x) > 0.001) {
          group.rotation.x += group.userData.tiltVelX;
        }

        if (selectedIdsRef.current.has(seatId)) {
          group.userData.bodyMaterial.emissiveIntensity = 0.28 + pulse * 0.18;
          if (group.userData.glowMaterial) {
            group.userData.glowMaterial.opacity = 0.55 + pulse * 0.25;
          }
        }
      });

      // Cập nhật vòng sóng ripple lan tỏa dưới chân ghế vừa click
      for (let i = activeRipples.length - 1; i >= 0; i -= 1) {
        const ripple = activeRipples[i];
        ripple.progress += 0.042;
        if (ripple.progress >= 1) {
          scene.remove(ripple.mesh);
          ripple.material.dispose();
          activeRipples.splice(i, 1);
          continue;
        }
        const eased = 1 - ((1 - ripple.progress) ** 3);
        const scale = 0.72 + eased * 1.95;
        ripple.mesh.scale.set(scale * (ripple.isCouple ? 1.55 : 1), scale, 1);
        ripple.material.opacity = ripple.initialOpacity * (1 - ripple.progress);
      }

      if (screenPlaneZ !== null && screenMaterials.length > 0) {
        const isScreenBlockingSeats = camera.position.z < screenPlaneZ + 1.2;
        const targetOpacity = isScreenBlockingSeats ? 0.14 : 1;
        if (Math.abs(targetOpacity - currentScreenOpacity) > 0.004) {
          currentScreenOpacity += (targetOpacity - currentScreenOpacity) * 0.16;
          const isOpaque = currentScreenOpacity > 0.92;
          screenMaterials.forEach((mat) => {
            const baseOpacity = mat === screenFloorGlowMat ? activeTheme.floorGlowOpacity : 1;
            mat.opacity = currentScreenOpacity * baseOpacity;
            mat.depthWrite = isOpaque && mat !== screenFloorGlowMat;
          });
          if (screenFrameMesh) {
            screenFrameMesh.castShadow = isOpaque;
          }
          if (screenGlowLight) {
            screenGlowLight.intensity = activeTheme.screenLightIntensity * currentScreenOpacity;
          }
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    sceneStateRef.current = {
      seatGroups,
      disposables,
      spawnRipple,
      applyLightingMode: (mode) => {
        activeTheme = LIGHTING_THEMES[mode] || LIGHTING_THEMES.light;
        scene.background.setHex(activeTheme.background);
        floorMat.color.setHex(activeTheme.floor);
        riserMat.color.setHex(activeTheme.riser);
        riserEdgeMat.color.setHex(activeTheme.riserEdge);
        riserEdgeMat.emissiveIntensity = activeTheme.riserEdgeEmissive;
        hemiLight.color.setHex(activeTheme.hemiSky);
        hemiLight.groundColor.setHex(activeTheme.hemiGround);
        hemiLight.intensity = activeTheme.hemiIntensity;
        dirLight.intensity = activeTheme.dirIntensity;
        rimLight.intensity = activeTheme.rimIntensity;
        if (screenSurfaceMat) screenSurfaceMat.emissiveIntensity = activeTheme.screenEmissive;
        if (screenFloorGlowMat) screenFloorGlowMat.opacity = activeTheme.floorGlowOpacity * currentScreenOpacity;
        if (screenGlowLight) screenGlowLight.intensity = activeTheme.screenLightIntensity * currentScreenOpacity;
      },
      moveToPreset: (preset) => {
        const nextPos = getCameraPresetPosition(layout.camera, preset);
        cameraTransitionTarget = new THREE.Vector3(nextPos.x, nextPos.y, nextPos.z);
        controls.target.set(layout.camera.target.x, layout.camera.target.y, layout.camera.target.z);
      },
    };

    return () => {
      window.cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', handleControlStart);
      controls.removeEventListener('end', handleControlEnd);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('pointerleave', handlePointerLeave);
      activeRipples.forEach((ripple) => {
        scene.remove(ripple.mesh);
        ripple.material.dispose();
      });
      controls.dispose();
      disposables.geometries.forEach((geo) => geo.dispose());
      disposables.materials.forEach((mat) => mat.dispose());
      disposables.textures.forEach((tex) => tex.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneStateRef.current = null;
      hoveredIdRef.current = null;
    };
  }, [layout]);

  const handlePresetClick = (preset) => {
    setActivePreset(preset);
    sceneStateRef.current?.moveToPreset(preset);
  };

  const hoveredSelected = hoveredInfo ? selectedIds.has(hoveredInfo.seat.MaGheSuatChieu) : false;

  return (
    <div className="relative h-full min-h-[340px] w-full overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-50">
      <div
        ref={containerRef}
        className="h-full w-full touch-none select-none"
        style={{ cursor: cursorStyle }}
        aria-label="Sơ đồ ghế 3D tương tác"
      />

      <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-1.5 rounded-full border border-neutral-200 bg-white/90 px-3 py-1.5 text-[11px] font-semibold text-neutral-600 shadow-xs backdrop-blur-xs">
        <Move3d size={13} className="text-(--client-primary)" />
        <span>Kéo xoay 360° · Cuộn thu phóng · Chạm ghế để chọn/hủy</span>
      </div>

      <div className="absolute right-3 top-3 inline-flex items-center rounded-full border border-neutral-200 bg-white/95 p-0.5 shadow-sm backdrop-blur-xs" role="group" aria-label="Chế độ ánh sáng phòng chiếu">
        <button
          type="button"
          onClick={() => setLightingMode('light')}
          aria-pressed={lightingMode === 'light'}
          className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition ${lightingMode === 'light' ? 'bg-(--client-primary) text-white' : 'text-neutral-600 hover:text-neutral-950'}`}
          title="Nền sáng dễ nhìn tổng quan"
        >
          <Sun size={12} /> Sáng
        </button>
        <button
          type="button"
          onClick={() => setLightingMode('cinema')}
          aria-pressed={lightingMode === 'cinema'}
          className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition ${lightingMode === 'cinema' ? 'bg-(--client-primary) text-white' : 'text-neutral-600 hover:text-neutral-950'}`}
          title="Chế độ đèn rạp tối dịu"
        >
          <Moon size={12} /> Đèn rạp
        </button>
      </div>

      <div className="absolute bottom-3 right-3 flex items-center gap-1 rounded-full border border-neutral-200 bg-white/95 p-1 shadow-sm backdrop-blur-xs">
        <button
          type="button"
          onClick={() => handlePresetClick('left')}
          className={`flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-bold transition ${activePreset === 'left' ? 'bg-(--client-primary) text-white' : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950'}`}
          title="Xoay sang trái"
        >
          <ChevronLeft size={13} /> Trái
        </button>
        <button
          type="button"
          onClick={() => handlePresetClick('center')}
          className={`flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-bold transition ${activePreset === 'center' ? 'bg-(--client-primary) text-white' : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950'}`}
          title="Góc nhìn chính diện"
        >
          <Compass size={13} /> Giữa
        </button>
        <button
          type="button"
          onClick={() => handlePresetClick('right')}
          className={`flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-bold transition ${activePreset === 'right' ? 'bg-(--client-primary) text-white' : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950'}`}
          title="Xoay sang phải"
        >
          Phải <ChevronRight size={13} />
        </button>
        <button
          type="button"
          onClick={() => handlePresetClick('back')}
          className={`flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-bold transition ${activePreset === 'back' ? 'bg-(--client-primary) text-white' : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950'}`}
          title="Nhìn từ phía màn hình"
        >
          Phía màn
        </button>
        <button
          type="button"
          onClick={() => handlePresetClick('top')}
          className={`flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-bold transition ${activePreset === 'top' ? 'bg-(--client-primary) text-white' : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950'}`}
          title="Nhìn từ trên cao"
        >
          <RotateCcw size={12} /> Trên cao
        </button>
      </div>

      {hoveredInfo && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-xl border border-neutral-200 bg-white/95 px-3 py-2 text-xs shadow-md backdrop-blur-xs"
          style={{ left: hoveredInfo.x, top: hoveredInfo.y }}
        >
          <div className="flex items-center gap-2 font-bold text-neutral-950">
            <span>Ghế {hoveredInfo.seat.TenGhe}</span>
            <span className="text-neutral-400">·</span>
            <span className="text-(--client-primary)">{formatVND(hoveredInfo.seat.GiaVeTinhToan)}</span>
          </div>
          <p className="mt-0.5 text-[11px] text-neutral-600">
            {hoveredInfo.seat.TenLoaiGhe} · {hoveredInfo.capacity} người
          </p>
          <p className={`mt-0.5 text-[10px] font-semibold ${hoveredSelected ? 'text-(--client-primary)' : 'text-neutral-500'}`}>
            {getTooltipStatusText(hoveredInfo.seat, hoveredSelected)}
          </p>
        </div>
      )}
    </div>
  );
};

export default SeatMap3D;
