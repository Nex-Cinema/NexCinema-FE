import { getSeatColumn, getSeatRow } from '../../utils/seatMapHelper';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ChevronLeft, ChevronRight, Compass, Eye, Maximize2, Minimize2, Moon, RotateCcw, Sun, X } from 'lucide-react';
import {
  buildSeatMap3DLayout,
  CAMERA_CONSTRAINTS,
  getCameraPresetPosition,
  getSeat3DId,
  getSeat3DKind,
  getSeat3DVisualState,
  getSeatPovCamera,
  getSeat3DState,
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
    background: 0x161114,
    floor: 0x191215,
    wall: 0x1d1316,
    wallPanel: 0x3b1118,
    ceiling: 0x151013,
    stage: 0x261015,
    sconceEmissive: 0xffd1d1,
    sconceIntensity: 1.25,
    sconceGlowOpacity: 0.48,
    wallLightIntensity: 1.15,
    riser: 0x241a1e,
    riserEdge: 0x5c1922,
    riserEdgeEmissive: 0.32,
    hemiSky: 0xfff5f5,
    hemiGround: 0x2b1217,
    hemiIntensity: 1.12,
    dirIntensity: 0.96,
    rimIntensity: 0.45,
    screenEmissive: 0.48,
    screenLightIntensity: 2.3,
    screenBackGlowOpacity: 0.52,
    floorGlowOpacity: 0.42,
  },
  cinema: {
    background: 0x090709,
    floor: 0x0d090b,
    wall: 0x120a0d,
    wallPanel: 0x280a10,
    ceiling: 0x090709,
    stage: 0x1a090d,
    sconceEmissive: 0xff9e9e,
    sconceIntensity: 1.75,
    sconceGlowOpacity: 0.78,
    wallLightIntensity: 1.65,
    riser: 0x171013,
    riserEdge: 0x451118,
    riserEdgeEmissive: 0.75,
    hemiSky: 0xd6b4b8,
    hemiGround: 0x14080b,
    hemiIntensity: 0.56,
    dirIntensity: 0.56,
    rimIntensity: 0.34,
    screenEmissive: 0.88,
    screenLightIntensity: 3.9,
    screenBackGlowOpacity: 0.82,
    floorGlowOpacity: 0.66,
  },
};

const createAcousticWallTexture = (mode = 'light') => {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const isCinema = mode === 'cinema';
  // Tông nền đen than pha ánh đỏ rượu
  ctx.fillStyle = isCinema ? '#0d080a' : '#1a1114';
  ctx.fillRect(0, 0, 256, 256);

  // Các nan tiêu âm dọc (acoustic fluted slats) tông đỏ đậm trên nền đen
  const slatCount = 16;
  const slatW = 256 / slatCount;
  for (let i = 0; i < slatCount; i += 1) {
    const x = i * slatW;
    ctx.fillStyle = isCinema ? 'rgba(92, 18, 28, 0.52)' : 'rgba(118, 24, 36, 0.55)';
    ctx.fillRect(x + 2, 0, slatW - 5, 256);
    ctx.fillStyle = isCinema ? 'rgba(4, 2, 3, 0.85)' : 'rgba(10, 5, 7, 0.72)';
    ctx.fillRect(x, 0, 2.5, 256);
  }

  // Đường chỉ ngang đỏ đậm chia mảng tường rạp
  ctx.fillStyle = isCinema ? 'rgba(185, 28, 28, 0.45)' : 'rgba(185, 28, 28, 0.55)';
  ctx.fillRect(0, 124, 256, 5);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(8, 2);
  texture.needsUpdate = true;
  return texture;
};

const createCarpetFloorTexture = (mode = 'light') => {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const isCinema = mode === 'cinema';
  ctx.fillStyle = isCinema ? '#0c080a' : '#181013';
  ctx.fillRect(0, 0, 256, 256);

  // Họa tiết dệt chìm đỏ đô trên thảm đen
  ctx.strokeStyle = isCinema ? 'rgba(153, 27, 27, 0.24)' : 'rgba(185, 28, 28, 0.28)';
  ctx.lineWidth = 2;
  for (let y = 0; y < 256; y += 32) {
    for (let x = 0; x < 256; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x + 16, y + 4);
      ctx.lineTo(x + 28, y + 16);
      ctx.lineTo(x + 16, y + 28);
      ctx.lineTo(x + 4, y + 16);
      ctx.closePath();
      ctx.stroke();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(10, 10);
  texture.needsUpdate = true;
  return texture;
};

const SCREEN_SURFACE_VERTEX_SHADER = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SCREEN_SURFACE_FRAGMENT_SHADER = `
  uniform float uTime;
  uniform float uGlowIntensity;
  uniform float uOpacity;
  uniform float uHasTexture;
  uniform sampler2D uMap;
  varying vec2 vUv;

  void main() {
    vec2 centered = (vUv - 0.5) * 2.0;
    float radial = length(centered * vec2(0.85, 1.0));
    float centerBoost = smoothstep(1.35, 0.0, radial);
    float pulse = 0.94 + 0.06 * sin(uTime * 1.8);

    if (uHasTexture > 0.5) {
      vec3 texColor = texture2D(uMap, vUv).rgb;
      vec3 ambientTint = texColor * (0.04 + 0.06 * centerBoost) * uGlowIntensity * pulse;
      gl_FragColor = vec4(texColor + ambientTint, uOpacity);
      return;
    }

    vec3 edgeColor = vec3(0.86, 0.89, 0.94);
    vec3 coreColor = vec3(1.0, 1.0, 1.0);
    vec3 glowTint = vec3(1.0, 0.96, 0.96);

    vec3 color = mix(edgeColor, coreColor, centerBoost);
    color += glowTint * (0.22 + 0.35 * centerBoost) * uGlowIntensity * pulse;

    gl_FragColor = vec4(color, uOpacity);
  }
`;

const SCREEN_HALO_FRAGMENT_SHADER = `
  uniform float uTime;
  uniform float uIntensity;
  uniform float uOpacity;
  uniform vec3 uInnerColor;
  uniform vec3 uOuterColor;
  varying vec2 vUv;

  float sdBox(vec2 p, vec2 b) {
    vec2 d = abs(p) - b;
    return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
  }

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    // Khung chữ nhật khớp với màn hình nằm ở vùng trung tâm của tấm halo
    float dist = sdBox(p, vec2(0.68, 0.62));
    float innerGlow = exp(-max(dist, 0.0) * 6.5);
    float outerGlow = exp(-max(dist, 0.0) * 2.8);
    float edgeFade = smoothstep(1.0, 0.62, max(abs(p.x), abs(p.y)));
    float pulse = 0.92 + 0.08 * sin(uTime * 1.6);

    vec3 col = mix(uOuterColor, uInnerColor, innerGlow);
    float alpha = (innerGlow * 0.65 + outerGlow * 0.45) * edgeFade * uIntensity * pulse * uOpacity;

    gl_FragColor = vec4(col, alpha);
  }
`;

const DEFAULT_SCREEN_AMBIENT_HEX = 0xfff5f5;
const DEFAULT_HALO_OUTER_HEX = 0xfca5a5;

const extractDominantImageColor = (image) => {
  try {
    const sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = 16;
    sampleCanvas.height = 16;
    const ctx = sampleCanvas.getContext('2d');
    if (!ctx) return null;

    ctx.drawImage(image, 0, 0, 16, 16);
    const { data } = ctx.getImageData(0, 0, 16, 16);
    let r = 0;
    let g = 0;
    let b = 0;
    const pixelCount = data.length / 4;
    for (let i = 0; i < data.length; i += 4) {
      r += data[i];
      g += data[i + 1];
      b += data[i + 2];
    }
    const color = new THREE.Color(r / (pixelCount * 255), g / (pixelCount * 255), b / (pixelCount * 255));
    const hsl = { h: 0, s: 0, l: 0 };
    color.getHSL(hsl);
    // Giữ sắc màu đặc trưng nhưng nâng độ sáng vừa phải để ánh sáng ambient dịu mắt
    color.setHSL(hsl.h, Math.min(1, hsl.s * 1.15), Math.min(0.74, Math.max(0.42, hsl.l)));
    return color;
  } catch {
    return null;
  }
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

    const leftCushion = new THREE.Mesh(sharedGeos.coupleHalfCushion, bodyMaterial);
    leftCushion.position.set(-0.52, 0.3, 0.05);

    const rightCushion = new THREE.Mesh(sharedGeos.coupleHalfCushion, bodyMaterial);
    rightCushion.position.set(0.52, 0.3, 0.05);

    const centerBridge = new THREE.Mesh(sharedGeos.coupleBridge, accentMaterial);
    centerBridge.position.set(0, 0.27, 0.05);

    const leftBack = new THREE.Mesh(sharedGeos.coupleHalfBack, bodyMaterial);
    leftBack.position.set(-0.52, 0.66, 0.34);
    leftBack.rotation.x = 0.14;

    const rightBack = new THREE.Mesh(sharedGeos.coupleHalfBack, bodyMaterial);
    rightBack.position.set(0.52, 0.66, 0.34);
    rightBack.rotation.x = 0.14;

    const leftPillow = new THREE.Mesh(sharedGeos.couplePillow, accentMaterial);
    leftPillow.position.set(-0.52, 1.06, 0.39);
    leftPillow.rotation.x = 0.14;

    const rightPillow = new THREE.Mesh(sharedGeos.couplePillow, accentMaterial);
    rightPillow.position.set(0.52, 1.06, 0.39);
    rightPillow.rotation.x = 0.14;

    const leftWing = new THREE.Mesh(sharedGeos.couplePrivacyWing, accentMaterial);
    leftWing.position.set(-1.06, 0.66, 0.08);

    const rightWing = new THREE.Mesh(sharedGeos.couplePrivacyWing, accentMaterial);
    rightWing.position.set(1.06, 0.66, 0.08);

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

    const cushion = new THREE.Mesh(sharedGeos.singleCushion, bodyMaterial);
    cushion.position.set(0, 0.3, 0.05);

    const backrest = new THREE.Mesh(sharedGeos.singleBack, bodyMaterial);
    backrest.position.set(0, 0.66, 0.34);
    backrest.rotation.x = 0.14;

    const leftArm = new THREE.Mesh(sharedGeos.armrest, accentMaterial);
    leftArm.position.set(-0.46, 0.45, 0.05);

    const rightArm = new THREE.Mesh(sharedGeos.armrest, accentMaterial);
    rightArm.position.set(0.46, 0.45, 0.05);

    group.add(baseMesh, cushion, backrest, leftArm, rightArm);

    // Ghế VIP: thêm tựa đầu cao nổi bật phía trên tựa lưng
    if (seatItem.kind === 'vip') {
      const headrestStem = new THREE.Mesh(sharedGeos.vipHeadrestStem, accentMaterial);
      headrestStem.position.set(0, 1.03, 0.39);
      headrestStem.rotation.x = 0.14;

      const headrest = new THREE.Mesh(sharedGeos.vipHeadrest, accentMaterial);
      headrest.position.set(0, 1.15, 0.4);
      headrest.rotation.x = 0.14;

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
    labelTextures: labelTexture ? { [visual.palette.text]: labelTexture } : {},
    isCouple,
    lastTextColor: visual.palette.text,
  };
  group.traverse((child) => {
    child.userData.seatId = seatItem.id;
  });

  return group;
};

const getTooltipStatusMeta = (seat, isSelected) => {
  const selectable = seat?.TrangThai === 'TRONG' && Boolean(seat?.MaGheSuatChieu);
  if (isSelected && selectable) {
    return {
      text: 'Đang chọn · Bấm để hủy',
      badgeClass: 'bg-red-50 text-(--client-primary) border-red-200',
      dotClass: 'bg-(--client-primary)',
    };
  }
  if (seat?.TrangThai === 'DA_DAT') {
    return {
      text: 'Đã có người đặt',
      badgeClass: 'bg-neutral-100 text-neutral-600 border-neutral-200',
      dotClass: 'bg-neutral-400',
    };
  }
  if (seat?.TrangThai === 'DANG_GIU') {
    return {
      text: 'Đang được giữ',
      badgeClass: 'bg-cyan-50 text-cyan-700 border-cyan-200',
      dotClass: 'bg-cyan-500',
    };
  }
  if (!selectable) {
    return {
      text: 'Đang bảo trì',
      badgeClass: 'bg-neutral-100 text-neutral-600 border-neutral-200',
      dotClass: 'bg-neutral-400',
    };
  }
  return {
    text: 'Còn trống · Bấm để chọn',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dotClass: 'bg-emerald-500',
  };
};

const getSeatKindBadgeClass = (kind) => {
  if (kind === 'vip') return 'bg-amber-50 text-amber-800 border-amber-200';
  if (kind === 'couple') return 'bg-violet-50 text-violet-800 border-violet-200';
  return 'bg-slate-100 text-slate-700 border-slate-200';
};

const SeatMap3D = ({
  data,
  selectedSeats,
  moviePoster = '',
  onSeatClick,
  onWebGLUnavailable,
}) => {
  const wrapperRef = useRef(null);
  const containerRef = useRef(null);
  const sceneStateRef = useRef(null);
  const onSeatClickRef = useRef(onSeatClick);
  const onWebGLUnavailableRef = useRef(onWebGLUnavailable);
  const selectedIdsRef = useRef(new Set());
  const hoveredIdRef = useRef(null);

  const [hoveredSeatId, setHoveredSeatId] = useState(null);
  const [activePreset, setActivePreset] = useState('center');
  const [lightingMode, setLightingMode] = useState('light');
  const [povSeat, setPovSeat] = useState(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isFallbackFullscreen, setIsFallbackFullscreen] = useState(false);
  const [cursorStyle, setCursorStyle] = useState('grab');
  const lightingModeRef = useRef('light');
  const screenPosterRef = useRef(moviePoster);
  const latestDataRef = useRef(data);
  const isPovActiveRef = useRef(false);

  const latestSelectedSeat = selectedSeats?.length ? selectedSeats[selectedSeats.length - 1] : null;

  const getSeatKey = (item) => {
    const rowName = getSeatRow(item);
    const colNumber = getSeatColumn(item);
    return getSeat3DId(item, rowName, Number.isFinite(colNumber) ? colNumber : '');
  };

  const layoutKey = useMemo(() => {
    if (!data || !Array.isArray(data.Ghe) || data.Ghe.length === 0) return '';
    const mapMeta = `${data.SoDoGhe?.MaSoDoGhe || ''}:${data.SoDoGhe?.TongHang || 0}:${data.SoDoGhe?.TongCot || 0}:${data.SoDoGhe?.CauTruc || ''}`;
    const seatIdsKey = data.Ghe.map((item) => getSeatKey(item)).join(',');
    return `${mapMeta}|${seatIdsKey}`;
  }, [data]);

  const selectedIds = useMemo(
    () => new Set((selectedSeats || []).map((item) => getSeat3DId(item))),
    [selectedSeats],
  );
  const hoveredInfo = useMemo(() => {
    if (!hoveredSeatId || !Array.isArray(data?.Ghe)) return null;
    const seat = data.Ghe.find((item) => getSeatKey(item) === hoveredSeatId);
    if (!seat) return null;
    return {
      id: hoveredSeatId,
      seat,
      kind: getSeat3DKind(seat.TenLoaiGhe),
      capacity: Math.max(1, Number(seat.SucChua) || 1),
      state: getSeat3DState(seat),
    };
  }, [data, hoveredSeatId]);

  useEffect(() => {
    latestDataRef.current = data;
  }, [data]);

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

    const seatsById = new Map((data?.Ghe || []).map((item) => [getSeatKey(item), item]));

    state.seatGroups.forEach((group, seatId) => {
      const latestSeat = seatsById.get(seatId);
      if (latestSeat) {
        group.userData.seatItem.seat = latestSeat;
        group.userData.seatItem.state = getSeat3DState(latestSeat);
      }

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
        let nextTexture = group.userData.labelTextures?.[visual.palette.text];
        if (!nextTexture) {
          nextTexture = createLabelTexture(group.userData.seatItem.label, {
            textColor: visual.palette.text,
            fontSize: group.userData.isCouple ? 34 : 42,
            width: group.userData.isCouple ? 192 : 128,
            height: 64,
          });
          if (nextTexture) {
            group.userData.labelTextures[visual.palette.text] = nextTexture;
            state.disposables.textures.push(nextTexture);
          }
        }
        if (nextTexture) {
          group.userData.labelMaterial.map = nextTexture;
          group.userData.labelMaterial.needsUpdate = true;
          group.userData.lastTextColor = visual.palette.text;
        }
      }
    });
  }, [data, selectedIds]);

  useEffect(() => {
    lightingModeRef.current = lightingMode;
    sceneStateRef.current?.applyLightingMode(lightingMode);
  }, [lightingMode]);

  useEffect(() => {
    screenPosterRef.current = moviePoster;
    sceneStateRef.current?.updateScreenPoster(moviePoster);
  }, [moviePoster]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(document.fullscreenElement === wrapperRef.current);
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && isFallbackFullscreen) {
        setIsFallbackFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isFallbackFullscreen]);

  const activePovSeat = povSeat && selectedIds.has(getSeat3DId(povSeat)) ? povSeat : null;

  useEffect(() => {
    if (isPovActiveRef.current && !activePovSeat) {
      isPovActiveRef.current = false;
      setPovSeat(null);
      setActivePreset('center');
      sceneStateRef.current?.exitSeatPov();
    }
  }, [activePovSeat]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !layoutKey) return undefined;
    const layout = buildSeatMap3DLayout(latestDataRef.current);
    if (layout.seats.length === 0) return undefined;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    } catch {
      onWebGLUnavailableRef.current?.();
      return undefined;
    }

    const lostContext = () => onWebGLUnavailableRef.current?.();
    renderer.domElement.addEventListener('webglcontextlost', lostContext);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const width = Math.max(container.clientWidth, 240);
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

    const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 160);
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

    // Bối cảnh phòng chiếu rộng, trần cao có ánh sáng nhẹ (BackSide giúp tự mở góc nhìn khi xoay 360°)
    const roomShell = layout.room || {
      width: shadowBound * 2.2,
      depth: shadowBound * 2.2,
      height: 8.5,
      frontZ: -shadowBound,
      backZ: shadowBound,
      centerZ: 0,
    };

    const wallTextures = {
      light: createAcousticWallTexture('light'),
      cinema: createAcousticWallTexture('cinema'),
    };
    const floorTextures = {
      light: createCarpetFloorTexture('light'),
      cinema: createCarpetFloorTexture('cinema'),
    };
    Object.values(wallTextures).forEach((tex) => { if (tex) disposables.textures.push(tex); });
    Object.values(floorTextures).forEach((tex) => { if (tex) disposables.textures.push(tex); });

    const initialMode = lightingModeRef.current === 'cinema' ? 'cinema' : 'light';
    const floorGeo = new THREE.PlaneGeometry(roomShell.width, roomShell.depth);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: floorTextures[initialMode] || undefined,
      roughness: 0.92,
      metalness: 0.04,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.set(0, -0.04, roomShell.centerZ);
    scene.add(floorMesh);
    disposables.geometries.push(floorGeo);
    disposables.materials.push(floorMat);

    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: wallTextures[initialMode] || undefined,
      bumpMap: wallTextures[initialMode] || undefined,
      bumpScale: 0.06,
      roughness: 0.88,
      metalness: 0.05,
      side: THREE.BackSide,
    });
    const ceilingMat = new THREE.MeshStandardMaterial({
      color: initialTheme.ceiling,
      roughness: 0.94,
      side: THREE.BackSide,
    });
    const shellMaterials = [wallMat, wallMat, ceilingMat, floorMat, wallMat, wallMat];
    const shellGeo = new THREE.BoxGeometry(roomShell.width, roomShell.height, roomShell.depth);
    const shellMesh = new THREE.Mesh(shellGeo, shellMaterials);
    shellMesh.position.set(0, roomShell.height / 2 - 0.04, roomShell.centerZ);
    scene.add(shellMesh);
    disposables.geometries.push(shellGeo);
    disposables.materials.push(wallMat, ceilingMat);

    // Texture hào quang dùng chung cho đèn tường, ghế đang chọn/hover và màn hình
    const glowTexture = createGlowTexture();
    if (glowTexture) disposables.textures.push(glowTexture);

    // Tấm ốp tiêu âm dọc hai tường bên + đèn tường có vầng phát sáng nhẹ
    const wallPanelMat = new THREE.MeshStandardMaterial({ color: initialTheme.wallPanel, roughness: 0.82 });
    const sconceMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: initialTheme.sconceEmissive,
      emissiveIntensity: initialTheme.sconceIntensity,
      roughness: 0.25,
    });
    const sconceGlowMat = glowTexture
      ? new THREE.MeshBasicMaterial({
          map: glowTexture,
          color: 0xf87171,
          transparent: true,
          opacity: initialTheme.sconceGlowOpacity,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      : null;
    const stageMat = new THREE.MeshStandardMaterial({ color: initialTheme.stage, roughness: 0.85 });
    disposables.materials.push(wallPanelMat, sconceMat, stageMat);
    if (sconceGlowMat) disposables.materials.push(sconceGlowMat);

    const wallLights = [];
    const leftWallDecor = new THREE.Group();
    const rightWallDecor = new THREE.Group();
    const ceilingDecor = new THREE.Group();
    scene.add(leftWallDecor, rightWallDecor, ceilingDecor);

    const panelCount = Math.max(3, Math.min(6, Math.round(roomShell.depth / 4.2)));
    const panelGeo = new THREE.BoxGeometry(0.18, roomShell.height * 0.78, 1.35);
    const sconceGeo = new THREE.BoxGeometry(0.08, 1.15, 0.12);
    const sconceGlowGeo = new THREE.PlaneGeometry(1.75, 2.6);
    const ceilingStripGeo = new THREE.BoxGeometry(0.14, 0.05, roomShell.depth * 0.72);
    disposables.geometries.push(panelGeo, sconceGeo, sconceGlowGeo, ceilingStripGeo);

    for (let i = 0; i < panelCount; i += 1) {
      const zPos = roomShell.frontZ + ((i + 0.8) / (panelCount + 0.6)) * roomShell.depth;
      [-1, 1].forEach((side) => {
        const wallX = side * (roomShell.width / 2 - 0.12);
        const decorGroup = side < 0 ? leftWallDecor : rightWallDecor;

        const panel = new THREE.Mesh(panelGeo, wallPanelMat);
        panel.position.set(wallX, roomShell.height * 0.43, zPos);
        decorGroup.add(panel);

        const sconce = new THREE.Mesh(sconceGeo, sconceMat);
        sconce.position.set(wallX - side * 0.12, roomShell.height * 0.56, zPos);
        decorGroup.add(sconce);

        if (sconceGlowMat) {
          const glowHalo = new THREE.Mesh(sconceGlowGeo, sconceGlowMat);
          glowHalo.position.set(wallX - side * 0.18, roomShell.height * 0.56, zPos);
          glowHalo.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
          decorGroup.add(glowHalo);
        }
      });
    }

    // 2 nguồn đèn tường ấm dịu ở giữa chiều dài phòng chiếu
    [-1, 1].forEach((side) => {
      const wallLight = new THREE.PointLight(0xffd6d6, initialTheme.wallLightIntensity, roomShell.width * 1.45, 1.6);
      wallLight.position.set(side * (roomShell.width / 2 - 1.0), roomShell.height * 0.58, roomShell.centerZ);
      scene.add(wallLight);
      wallLights.push(wallLight);
    });

    // Dải đèn trần hắt sáng nhẹ chạy dọc trần cao
    [-1, 1].forEach((side) => {
      const strip = new THREE.Mesh(ceilingStripGeo, sconceMat);
      strip.position.set(side * (roomShell.width * 0.28), roomShell.height - 0.12, roomShell.centerZ);
      ceilingDecor.add(strip);
    });

    // Bục sân khấu thấp phía dưới màn hình chiếu
    if (layout.screen) {
      const stageGeo = new THREE.BoxGeometry(layout.screen.width + 1.4, 0.36, 1.8);
      const stageMesh = new THREE.Mesh(stageGeo, stageMat);
      stageMesh.position.set(0, 0.14, layout.screen.position.z + 0.35);
      scene.add(stageMesh);
      disposables.geometries.push(stageGeo);
    }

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

    // Màn hình chiếu phẳng 3D hiển thị ảnh preview phim, fallback màn hình trắng GLSL Shader
    const screenMaterials = [];
    let screenFrameMesh = null;
    let screenShaderMat = null;
    let screenHaloShaderMat = null;
    let screenGlowLight = null;
    let screenAmbientLight = null;
    let screenPlaneZ = null;
    let currentScreenOpacity = 1;
    let activeTheme = initialTheme;
    let isDisposed = false;
    let activeScreenTexture = null;
    let posterRequestId = 0;

    const getTargetScreenAmbientIntensity = () => (
      activeTheme === LIGHTING_THEMES.cinema ? 0.34 : 0.18
    );

    const applyScreenAmbientColor = (color) => {
      const nextColor = color || new THREE.Color(DEFAULT_SCREEN_AMBIENT_HEX);
      const outerColor = color || new THREE.Color(DEFAULT_HALO_OUTER_HEX);
      if (screenAmbientLight) {
        screenAmbientLight.color.copy(nextColor);
        screenAmbientLight.intensity = getTargetScreenAmbientIntensity() * currentScreenOpacity;
      }
      if (screenGlowLight) {
        screenGlowLight.color.copy(nextColor);
      }
      if (screenHaloShaderMat) {
        screenHaloShaderMat.uniforms.uInnerColor.value.copy(nextColor).lerp(new THREE.Color(0xffffff), 0.35);
        screenHaloShaderMat.uniforms.uOuterColor.value.copy(outerColor);
      }
    };

    const cleanupScreenTexture = () => {
      if (activeScreenTexture) {
        activeScreenTexture.dispose();
        activeScreenTexture = null;
      }
    };

    const setWhiteScreenFallback = () => {
      cleanupScreenTexture();
      applyScreenAmbientColor(null);
      if (screenShaderMat) {
        screenShaderMat.uniforms.uHasTexture.value = 0;
        screenShaderMat.uniforms.uMap.value = null;
      }
    };

    const applyScreenPoster = (posterUrl = '') => {
      posterRequestId += 1;
      const requestToken = posterRequestId;
      cleanupScreenTexture();

      if (!screenShaderMat) return;
      if (!posterUrl) {
        setWhiteScreenFallback();
        return;
      }

      const img = new Image();
      if (/^https?:/i.test(posterUrl)) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => {
        if (isDisposed || requestToken !== posterRequestId || !screenShaderMat) return;
        cleanupScreenTexture();
        const tex = new THREE.Texture(img);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.needsUpdate = true;
        activeScreenTexture = tex;
        screenShaderMat.uniforms.uMap.value = tex;
        screenShaderMat.uniforms.uHasTexture.value = 1;
        applyScreenAmbientColor(extractDominantImageColor(img));
      };
      img.onerror = () => {
        if (isDisposed || requestToken !== posterRequestId) return;
        setWhiteScreenFallback();
      };
      img.src = posterUrl;
    };

    if (layout.screen) {
      const { width: sWidth, height: sHeight, position: sPos } = layout.screen;
      screenPlaneZ = sPos.z;

      const frameGeo = new THREE.BoxGeometry(sWidth + 0.36, sHeight + 0.32, 0.16);
      const frameMat = new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.45,
        metalness: 0.3,
        transparent: true,
        opacity: 1,
      });
      const frameMesh = new THREE.Mesh(frameGeo, frameMat);
      frameMesh.position.set(sPos.x, sPos.y, sPos.z - 0.1);
      scene.add(frameMesh);
      screenFrameMesh = frameMesh;
      screenMaterials.push(frameMat);
      disposables.geometries.push(frameGeo);
      disposables.materials.push(frameMat);

      const screenGeo = new THREE.PlaneGeometry(sWidth, sHeight);
      const screenMat = new THREE.ShaderMaterial({
        vertexShader: SCREEN_SURFACE_VERTEX_SHADER,
        fragmentShader: SCREEN_SURFACE_FRAGMENT_SHADER,
        uniforms: {
          uTime: { value: 0 },
          uGlowIntensity: { value: initialTheme.screenEmissive },
          uOpacity: { value: 1 },
          uHasTexture: { value: 0 },
          uMap: { value: null },
        },
        transparent: true,
      });
      const screenMesh = new THREE.Mesh(screenGeo, screenMat);
      screenMesh.position.set(sPos.x, sPos.y, sPos.z);
      scene.add(screenMesh);
      screenShaderMat = screenMat;
      disposables.geometries.push(screenGeo);
      disposables.materials.push(screenMat);

      // Quầng sáng SDF Shader ôm sát 4 cạnh màn hình chiếu phẳng
      const haloGeo = new THREE.PlaneGeometry(sWidth * 1.42, sHeight * 1.56);
      const haloMat = new THREE.ShaderMaterial({
        vertexShader: SCREEN_SURFACE_VERTEX_SHADER,
        fragmentShader: SCREEN_HALO_FRAGMENT_SHADER,
        uniforms: {
          uTime: { value: 0 },
          uIntensity: { value: initialTheme.screenBackGlowOpacity },
          uOpacity: { value: 1 },
          uInnerColor: { value: new THREE.Color(0xffffff) },
          uOuterColor: { value: new THREE.Color(0xfca5a5) },
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const haloMesh = new THREE.Mesh(haloGeo, haloMat);
      haloMesh.position.set(sPos.x, sPos.y, sPos.z - 0.18);
      scene.add(haloMesh);
      screenHaloShaderMat = haloMat;
      disposables.geometries.push(haloGeo);
      disposables.materials.push(haloMat);

      screenGlowLight = new THREE.PointLight(DEFAULT_SCREEN_AMBIENT_HEX, initialTheme.screenLightIntensity, sWidth * 3.0, 1.35);
      screenGlowLight.position.set(sPos.x, sPos.y * 0.9, sPos.z + 1.8);
      scene.add(screenGlowLight);

      screenAmbientLight = new THREE.AmbientLight(DEFAULT_SCREEN_AMBIENT_HEX, getTargetScreenAmbientIntensity());
      scene.add(screenAmbientLight);

      applyScreenPoster(screenPosterRef.current);

      // Thanh nhấn đỏ NexCinema dọc mép sân khấu dưới màn hình
      const glowBarGeo = new THREE.BoxGeometry(sWidth * 0.78, 0.07, 0.1);
      const glowBarMat = new THREE.MeshBasicMaterial({
        color: 0xd71920,
        transparent: true,
        opacity: 1,
      });
      const glowBar = new THREE.Mesh(glowBarGeo, glowBarMat);
      glowBar.position.set(sPos.x, 0.34, sPos.z + 0.22);
      scene.add(glowBar);
      screenMaterials.push(glowBarMat);
      disposables.geometries.push(glowBarGeo);
      disposables.materials.push(glowBarMat);
    }

    // Shared RoundedBoxGeometry cho ghế 3D bo tròn mềm mại (gồm tựa đầu VIP, gối/vách Sweetbox và vòng ripple)
    const sharedGeos = {
      singleBase: new RoundedBoxGeometry(0.68, 0.18, 0.62, 3, 0.045),
      singleCushion: new RoundedBoxGeometry(0.84, 0.22, 0.78, 3, 0.075),
      singleBack: new RoundedBoxGeometry(0.84, 0.72, 0.18, 3, 0.065),
      vipHeadrestStem: new RoundedBoxGeometry(0.32, 0.12, 0.1, 2, 0.03),
      vipHeadrest: new RoundedBoxGeometry(0.68, 0.24, 0.2, 3, 0.075),
      coupleBase: new RoundedBoxGeometry(1.92, 0.18, 0.62, 3, 0.045),
      coupleHalfCushion: new RoundedBoxGeometry(0.92, 0.22, 0.78, 3, 0.075),
      coupleBridge: new RoundedBoxGeometry(0.24, 0.14, 0.66, 2, 0.04),
      coupleHalfBack: new RoundedBoxGeometry(0.92, 0.72, 0.18, 3, 0.065),
      couplePillow: new RoundedBoxGeometry(0.68, 0.2, 0.18, 3, 0.065),
      couplePrivacyWing: new RoundedBoxGeometry(0.12, 0.94, 0.78, 3, 0.045),
      armrest: new RoundedBoxGeometry(0.12, 0.3, 0.7, 3, 0.045),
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
    let cameraTransition = null;
    let savedOverviewCamera = null;
    const tempLookAt = new THREE.Vector3();

    const startCameraTransition = ({
      toPos,
      toTarget,
      fromLookAt,
      toLookAt,
      toFov = 48,
      duration = 820,
      arcLift = 0.65,
      onComplete,
    }) => {
      cameraTransition = {
        startTime: performance.now(),
        duration,
        fromPos: camera.position.clone(),
        toPos: new THREE.Vector3(toPos.x, toPos.y, toPos.z),
        fromLookAt: fromLookAt.clone(),
        toLookAt: new THREE.Vector3(toLookAt.x, toLookAt.y, toLookAt.z),
        finalTarget: new THREE.Vector3(toTarget.x, toTarget.y, toTarget.z),
        fromFov: camera.fov,
        toFov,
        arcLift,
        onComplete,
      };
    };

    const handleControlStart = () => {
      if (cameraTransition) {
        controls.target.copy(cameraTransition.finalTarget);
        cameraTransition.onComplete?.();
        cameraTransition = null;
      }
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

    let activePointerId = null;

    const handlePointerDown = (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      if (activePointerId !== null) {
        // Bỏ qua chạm đa điểm (pinch-to-zoom) để tránh chọn nhầm ghế
        pointerDownPos = null;
        return;
      }
      activePointerId = event.pointerId;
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

        if (hitGroup) {
          const seatItem = hitGroup.userData.seatItem;
          setCursorStyle(seatItem.state === 'available' ? 'pointer' : 'not-allowed');
          setHoveredSeatId(seatItem.id);
        } else {
          setCursorStyle(pointerDownPos ? 'grabbing' : 'grab');
          setHoveredSeatId(null);
        }
      }
    };

    const handlePointerUp = (event) => {
      if (event.pointerId !== activePointerId) return;
      activePointerId = null;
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
      activePointerId = null;
      pointerDownPos = null;
      const prevHoveredId = hoveredIdRef.current;
      hoveredIdRef.current = null;
      if (prevHoveredId) updateSeatHoverVisual(prevHoveredId);
      setHoveredSeatId(null);
      setCursorStyle('grab');
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);
    renderer.domElement.addEventListener('pointerleave', handlePointerLeave);
    renderer.domElement.addEventListener('pointercancel', handlePointerLeave);

    const resizeObserver = new ResizeObserver(() => {
      const nextWidth = Math.max(container.clientWidth, 240);
      const nextHeight = Math.max(container.clientHeight, 240);
      camera.aspect = nextWidth / nextHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(nextWidth, nextHeight);
    });
    resizeObserver.observe(container);

    let visible = true;
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; });
    observer.observe(container);
    let frameId = 0;
    const animate = () => {
      frameId = window.requestAnimationFrame(animate);
      if (!visible || document.hidden) return;

      const nowMs = performance.now();
      const isTransitioningCamera = Boolean(cameraTransition);
      if (cameraTransition) {
        const elapsed = nowMs - cameraTransition.startTime;
        const rawT = reducedMotion.matches ? 1 : Math.min(1, elapsed / cameraTransition.duration);
        // Cubic ease-in-out mượt mà ở cả điểm xuất phát lẫn điểm dừng
        const eased = rawT < 0.5
          ? 4 * rawT * rawT * rawT
          : 1 - (((-2 * rawT + 2) ** 3) / 2);

        camera.position.lerpVectors(cameraTransition.fromPos, cameraTransition.toPos, eased);
        camera.position.y += Math.sin(Math.PI * eased) * cameraTransition.arcLift;
        tempLookAt.lerpVectors(cameraTransition.fromLookAt, cameraTransition.toLookAt, eased);

        const nextFov = THREE.MathUtils.lerp(cameraTransition.fromFov, cameraTransition.toFov, eased);
        if (Math.abs(camera.fov - nextFov) > 0.01) {
          camera.fov = nextFov;
          camera.updateProjectionMatrix();
        }
        camera.lookAt(tempLookAt);

        if (rawT >= 1) {
          camera.position.copy(cameraTransition.toPos);
          controls.target.copy(cameraTransition.finalTarget);
          camera.fov = cameraTransition.toFov;
          camera.updateProjectionMatrix();
          camera.lookAt(cameraTransition.toLookAt);
          const finish = cameraTransition.onComplete;
          cameraTransition = null;
          finish?.();
          controls.update();
        }
      }

      const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.004);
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

      const nowSec = nowMs * 0.001;
      if (screenShaderMat) screenShaderMat.uniforms.uTime.value = nowSec;
      if (screenHaloShaderMat) screenHaloShaderMat.uniforms.uTime.value = nowSec;

      if (screenPlaneZ !== null && (screenMaterials.length > 0 || screenShaderMat)) {
        const isScreenBlockingSeats = camera.position.z < screenPlaneZ + 1.2;
        const targetOpacity = isScreenBlockingSeats ? 0.14 : 1;
        if (Math.abs(targetOpacity - currentScreenOpacity) > 0.004) {
          currentScreenOpacity += (targetOpacity - currentScreenOpacity) * 0.16;
          const isOpaque = currentScreenOpacity > 0.92;
          screenMaterials.forEach((mat) => {
            mat.opacity = currentScreenOpacity;
            mat.depthWrite = isOpaque;
          });
          if (screenShaderMat) {
            screenShaderMat.uniforms.uOpacity.value = currentScreenOpacity;
            screenShaderMat.depthWrite = isOpaque;
          }
          if (screenHaloShaderMat) {
            screenHaloShaderMat.uniforms.uOpacity.value = currentScreenOpacity;
          }
          if (screenFrameMesh) {
            screenFrameMesh.castShadow = false;
          }
          if (screenGlowLight) {
            screenGlowLight.intensity = activeTheme.screenLightIntensity * currentScreenOpacity;
          }
          if (screenAmbientLight) {
            screenAmbientLight.intensity = getTargetScreenAmbientIntensity() * currentScreenOpacity;
          }
        }
      }

      if (!isTransitioningCamera) {
        controls.update();
      }

      // Giữ camera phía trên mặt sàn; khi lùi ra ngoài tường/trần tự ẩn chi tiết trang trí của mặt đó để nhìn xuyên vào phòng
      if (camera.position.y < 0.65) {
        camera.position.y = 0.65;
      }
      const halfRoomW = roomShell.width / 2;
      leftWallDecor.visible = camera.position.x > -halfRoomW + 0.15;
      rightWallDecor.visible = camera.position.x < halfRoomW - 0.15;
      ceilingDecor.visible = camera.position.y < roomShell.height - 0.15;

      renderer.render(scene, camera);
    };
    animate();

    sceneStateRef.current = {
      seatGroups,
      disposables,
      spawnRipple,
      updateScreenPoster: (posterUrl) => {
        applyScreenPoster(posterUrl);
      },
      applyLightingMode: (mode) => {
        const nextMode = mode === 'cinema' ? 'cinema' : 'light';
        activeTheme = LIGHTING_THEMES[nextMode];
        scene.background.setHex(activeTheme.background);
        floorMat.map = floorTextures[nextMode] || null;
        floorMat.needsUpdate = true;
        wallMat.map = wallTextures[nextMode] || null;
        wallMat.bumpMap = wallTextures[nextMode] || null;
        wallMat.needsUpdate = true;
        ceilingMat.color.setHex(activeTheme.ceiling);
        wallPanelMat.color.setHex(activeTheme.wallPanel);
        stageMat.color.setHex(activeTheme.stage);
        sconceMat.emissive.setHex(activeTheme.sconceEmissive);
        sconceMat.emissiveIntensity = activeTheme.sconceIntensity;
        if (sconceGlowMat) sconceGlowMat.opacity = activeTheme.sconceGlowOpacity;
        wallLights.forEach((light) => {
          light.intensity = activeTheme.wallLightIntensity;
        });
        riserMat.color.setHex(activeTheme.riser);
        riserEdgeMat.color.setHex(activeTheme.riserEdge);
        riserEdgeMat.emissiveIntensity = activeTheme.riserEdgeEmissive;
        hemiLight.color.setHex(activeTheme.hemiSky);
        hemiLight.groundColor.setHex(activeTheme.hemiGround);
        hemiLight.intensity = activeTheme.hemiIntensity;
        dirLight.intensity = activeTheme.dirIntensity;
        rimLight.intensity = activeTheme.rimIntensity;
        if (screenShaderMat) screenShaderMat.uniforms.uGlowIntensity.value = activeTheme.screenEmissive;
        if (screenHaloShaderMat) screenHaloShaderMat.uniforms.uIntensity.value = activeTheme.screenBackGlowOpacity;
        if (screenGlowLight) screenGlowLight.intensity = activeTheme.screenLightIntensity * currentScreenOpacity;
        if (screenAmbientLight) screenAmbientLight.intensity = getTargetScreenAmbientIntensity() * currentScreenOpacity;
      },
      moveToPreset: (preset) => {
        savedOverviewCamera = null;
        const nextPos = getCameraPresetPosition(layout.camera, preset);
        const isLeavingPov = controls.minDistance < 1;
        // Nếu đang ở góc nhìn ghế, lấy điểm nhìn thực tế phía trước camera để lia mượt về tâm phòng
        const currentForward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
        const currentLookAt = isLeavingPov
          ? camera.position.clone().addScaledVector(currentForward, 10)
          : controls.target.clone();

        startCameraTransition({
          toPos: nextPos,
          toTarget: layout.camera.target,
          fromLookAt: currentLookAt,
          toLookAt: layout.camera.target,
          toFov: 48,
          duration: isLeavingPov ? 900 : 620,
          arcLift: isLeavingPov ? 0.9 : 0.25,
          onComplete: () => {
            controls.enableZoom = true;
            controls.rotateSpeed = 1;
            controls.minDistance = layout.camera.minDistance;
            controls.maxDistance = layout.camera.maxDistance;
            controls.minPolarAngle = CAMERA_CONSTRAINTS.minPolarAngle;
            controls.maxPolarAngle = CAMERA_CONSTRAINTS.maxPolarAngle;
          },
        });
      },
      exitSeatPov: () => {
        const returnPos = savedOverviewCamera?.position || getCameraPresetPosition(layout.camera, 'center');
        const returnTarget = savedOverviewCamera?.target || layout.camera.target;
        savedOverviewCamera = null;

        const currentForward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
        const currentLookAt = camera.position.clone().addScaledVector(currentForward, 10);

        startCameraTransition({
          toPos: returnPos,
          toTarget: returnTarget,
          fromLookAt: currentLookAt,
          toLookAt: returnTarget,
          toFov: 48,
          duration: 900,
          arcLift: 0.9,
          onComplete: () => {
            controls.enableZoom = true;
            controls.rotateSpeed = 1;
            controls.minDistance = layout.camera.minDistance;
            controls.maxDistance = layout.camera.maxDistance;
            controls.minPolarAngle = CAMERA_CONSTRAINTS.minPolarAngle;
            controls.maxPolarAngle = CAMERA_CONSTRAINTS.maxPolarAngle;
          },
        });
      },
      moveToSeatPov: (seatId) => {
        const group = seatGroups.get(seatId);
        if (!group) return false;
        const pov = getSeatPovCamera(group.userData.seatItem, layout.screen);
        if (!pov) return false;
        const isAlreadyPov = controls.minDistance < 1;
        if (!isAlreadyPov) {
          savedOverviewCamera = {
            position: camera.position.clone(),
            target: controls.target.clone(),
          };
        }
        const currentForward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
        const currentLookAt = isAlreadyPov
          ? camera.position.clone().addScaledVector(currentForward, 10)
          : controls.target.clone();

        startCameraTransition({
          toPos: pov.position,
          toTarget: pov.target,
          fromLookAt: currentLookAt,
          toLookAt: pov.lookAt,
          toFov: 56,
          duration: 900,
          arcLift: 0.75,
          onComplete: () => {
            controls.enableZoom = false;
            controls.rotateSpeed = -0.55;
            controls.minDistance = 0.01;
            controls.maxDistance = layout.camera.maxDistance;
            controls.minPolarAngle = 0.35;
            controls.maxPolarAngle = Math.PI - 0.35;
          },
        });
        return true;
      },
    };

    return () => {
      isDisposed = true;
      cleanupScreenTexture();
      window.cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      observer.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', lostContext);
      controls.removeEventListener('start', handleControlStart);
      controls.removeEventListener('end', handleControlEnd);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('pointerleave', handlePointerLeave);
      renderer.domElement.removeEventListener('pointercancel', handlePointerLeave);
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
  }, [layoutKey]);

  const handlePresetClick = (preset) => {
    isPovActiveRef.current = false;
    setPovSeat(null);
    setActivePreset(preset);
    sceneStateRef.current?.moveToPreset(preset);
  };

  const handleEnterSeatPov = () => {
    if (!latestSelectedSeat) return;
    const seatId = getSeat3DId(latestSelectedSeat);
    if (sceneStateRef.current?.moveToSeatPov(seatId)) {
      isPovActiveRef.current = true;
      setPovSeat(latestSelectedSeat);
      setActivePreset('pov');
    }
  };

  const handleExitSeatPov = () => {
    isPovActiveRef.current = false;
    setPovSeat(null);
    setActivePreset('center');
    sceneStateRef.current?.exitSeatPov();
  };

  const handleToggleFullscreen = async () => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;

    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
        return;
      } catch {
        setIsFullscreen(false);
        return;
      }
    }

    if (isFallbackFullscreen) {
      setIsFallbackFullscreen(false);
      return;
    }

    if (wrapper.requestFullscreen) {
      try {
        await wrapper.requestFullscreen();
        return;
      } catch {
        setIsFallbackFullscreen(true);
        return;
      }
    }
    setIsFallbackFullscreen(true);
  };

  const isExpandedFullscreen = isFullscreen || isFallbackFullscreen;
  const hoveredSelected = hoveredInfo ? selectedIds.has(hoveredInfo.id) : false;
  const effectiveCursor = hoveredInfo
    ? (hoveredInfo.state === 'available' ? 'pointer' : 'not-allowed')
    : cursorStyle;

  return (
    <div
      ref={wrapperRef}
      className={isFallbackFullscreen
        ? 'fixed inset-0 z-50 h-dvh w-dvw overflow-hidden bg-neutral-950'
        : 'relative h-full min-h-[420px] w-full flex-1 overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-950'}
    >
      <div
        ref={containerRef}
        className="h-full w-full touch-none select-none"
        style={{ cursor: effectiveCursor }}
        role="img"
        aria-label="Sơ đồ ghế 3D tương tác. Chuyển sang 2D để chọn ghế bằng bàn phím."
      />

      {hoveredInfo && (() => {
        const statusMeta = getTooltipStatusMeta(hoveredInfo.seat, hoveredSelected);
        return (
          <div className="pointer-events-none absolute left-3 top-3 z-20 rounded-xl border border-neutral-200 bg-white/95 px-2.5 py-2 text-left shadow-md ring-1 ring-black/5 backdrop-blur-sm">
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-extrabold tracking-tight text-neutral-950">
                  Ghế {hoveredInfo.seat.TenGhe}
                </span>
                <span className={`rounded-full border px-1.5 py-0.5 text-[9px] font-bold leading-none ${getSeatKindBadgeClass(hoveredInfo.kind)}`}>
                  {hoveredInfo.seat.TenLoaiGhe}
                </span>
              </div>
              <span className="text-xs font-extrabold text-(--client-primary)">
                {formatVND(hoveredInfo.seat.GiaVeTinhToan)}
              </span>
            </div>

            <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-neutral-100 pt-1.5">
              <span className="text-[10px] font-medium text-neutral-500">
                {hoveredInfo.capacity} người
              </span>
              <span className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-bold leading-none ${statusMeta.badgeClass}`}>
                <span className={`size-1.5 rounded-full ${statusMeta.dotClass}`} />
                {statusMeta.text}
              </span>
            </div>
          </div>
        );
      })()}

      <div className="absolute right-3 top-3 flex items-center gap-1.5">
        <div className="inline-flex items-center rounded-full border border-neutral-200 bg-white/95 p-0.5 shadow-sm backdrop-blur-xs" role="group" aria-label="Chế độ ánh sáng phòng chiếu">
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

        <button
          type="button"
          onClick={handleToggleFullscreen}
          aria-label={isExpandedFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
          title={isExpandedFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
          className="inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-white/95 px-2.5 py-1.5 text-[11px] font-bold text-neutral-700 shadow-sm backdrop-blur-xs transition hover:border-neutral-300 hover:bg-neutral-50 hover:text-neutral-950"
        >
          {isExpandedFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
          <span className="hidden sm:inline">{isExpandedFullscreen ? 'Thu nhỏ' : 'Toàn màn hình'}</span>
        </button>
      </div>

      {activePovSeat && (
        <div className="absolute left-1/2 top-14 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full border border-red-200 bg-white/95 px-3.5 py-1.5 text-xs font-bold text-neutral-900 shadow-md backdrop-blur-xs">
          <Eye size={13} className="text-(--client-primary)" />
          <span>Góc nhìn từ ghế {activePovSeat.TenGhe} · Kéo để nhìn xung quanh</span>
          <button
            type="button"
            onClick={handleExitSeatPov}
            className="inline-flex items-center gap-1 rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-bold text-neutral-700 transition hover:bg-(--client-primary) hover:text-white"
          >
            <X size={11} /> Thoát
          </button>
        </div>
      )}

      {latestSelectedSeat && (
        <div className="absolute bottom-3 left-3 z-20">
          <button
            type="button"
            onClick={activePovSeat ? handleExitSeatPov : handleEnterSeatPov}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold shadow-sm backdrop-blur-xs transition ${activePovSeat ? 'border-neutral-300 bg-white/95 text-neutral-800 hover:bg-neutral-100' : 'border-red-200 bg-(--client-primary) text-white hover:bg-(--client-primary-hover)'}`}
            title={`Bay camera xuống tầm mắt ghế ${latestSelectedSeat.TenGhe}`}
          >
            <Eye size={14} />
            <span>{activePovSeat ? 'Về góc nhìn tổng quan' : `Xem từ ghế này (${latestSelectedSeat.TenGhe})`}</span>
          </button>
        </div>
      )}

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
    </div>
  );
};

export default SeatMap3D;
