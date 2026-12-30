import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildRaceCar, createCarAssets } from './car-builder.js';

// Chỉnh số lượng khán giả cổ vũ trên khán đài tại đây (mặc định 480 người):
export const SPECTATOR_COUNT = 480;

const START_X = -39;
const FINISH_X = 39;
const TRACK_LENGTH = FINISH_X - START_X;
const TRACK_PAD_X = 7;
const WHEEL_RADIUS = 0.29;
const MAX_DUST = 160;
const MAX_STREAKS = 90;
const OVERVIEW_FOV = 48;
const DEFAULT_FOG_NEAR = 165;
const DEFAULT_FOG_FAR = 360;
const CLOSEUP_FOG_NEAR = 32;
const CLOSEUP_FOG_FAR = 118;

const SHIRT_COLORS = [
  '#ef4444', '#f97316', '#facc15', '#22c55e', '#14b8a6',
  '#3b82f6', '#6366f1', '#ec4899', '#f8fafc', '#fb7185',
];
const SKIN_COLORS = ['#f5d0b5', '#eab892', '#d69c72', '#f8dcc6'];
const HAIR_COLORS = ['#1c1917', '#3f2e21', '#78350f', '#0f172a', '#dc2626', '#2563eb', '#eab308'];
const FLAG_COLORS = ['#ef4444', '#facc15', '#38bdf8', '#22c55e', '#f97316', '#e879f9'];

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createCheckeredTexture(cols = 4, rows = 16, size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = Math.max(64, Math.round(size * (rows / cols)));
  const ctx = canvas.getContext('2d');
  const cw = canvas.width / cols;
  const ch = canvas.height / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#0f172a' : '#f8fafc';
      ctx.fillRect(c * cw, r * ch, cw, ch);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createStripeTexture(colorA = '#ef4444', colorB = '#ffffff', stripes = 12) {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const sh = canvas.height / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? colorA : colorB;
    ctx.fillRect(0, i * sh, canvas.width, sh);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createAsphaltTexture(laneCount) {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const rand = seededRand(4242);

  // Dark grainy asphalt base
  ctx.fillStyle = '#262b35';
  ctx.fillRect(0, 0, w, h);

  // Subtle alternating lane shades so every lane reads clearly from afar
  const laneH = h / laneCount;
  for (let i = 0; i < laneCount; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(0, i * laneH, w, laneH);
  }

  // Fine asphalt grain speckles
  for (let i = 0; i < 9500; i++) {
    const gx = rand() * w;
    const gy = rand() * h;
    const lum = rand() > 0.5 ? 210 : 12;
    ctx.fillStyle = `rgba(${lum},${lum},${lum},${0.04 + rand() * 0.08})`;
    ctx.fillRect(gx, gy, 2, 2);
  }

  // Subtle transverse surface expansion joints
  ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
  for (let x = 90; x < w; x += 128) {
    ctx.fillRect(x, 0, 2, h);
  }

  // Progressive dark rubber launch/skid marks fading out from the start line (left)
  for (let i = 0; i < laneCount; i++) {
    const cy = (i + 0.5) * laneH;
    const streakGrad = ctx.createLinearGradient(0, cy, w * 0.55, cy);
    streakGrad.addColorStop(0, 'rgba(8, 10, 14, 0.58)');
    streakGrad.addColorStop(0.28, 'rgba(8, 10, 14, 0.34)');
    streakGrad.addColorStop(1, 'rgba(8, 10, 14, 0.0)');
    ctx.fillStyle = streakGrad;
    ctx.fillRect(w * 0.03, cy - laneH * 0.22, w * 0.52, laneH * 0.14);
    ctx.fillRect(w * 0.03, cy + laneH * 0.08, w * 0.52, laneH * 0.14);
  }

  // Extra dark rubber burnout bands across mid-track tire lines
  for (let i = 0; i < laneCount; i++) {
    const cy = (i + 0.5) * laneH;
    ctx.fillStyle = 'rgba(12, 16, 24, 0.18)';
    ctx.fillRect(w * 0.04, cy - laneH * 0.2, w * 0.92, laneH * 0.1);
    ctx.fillRect(w * 0.04, cy + laneH * 0.1, w * 0.92, laneH * 0.1);
  }

  // Crisp dashed white lane dividers
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.78)';
  ctx.lineWidth = Math.max(1.4, laneH * 0.075);
  ctx.setLineDash([22, 18]);
  for (let i = 1; i < laneCount; i++) {
    const y = i * laneH;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Outer solid white track border lines
  ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
  ctx.fillRect(0, 0, w, 4);
  ctx.fillRect(0, h - 4, w, 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createMowedGrassTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const stripes = 8;
  const sw = canvas.width / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#5ea94c' : '#6cb958';
    ctx.fillRect(i * sw, 0, sw, canvas.height);
  }
  // Subtle turf grain
  const rand = seededRand(9001);
  for (let i = 0; i < 3200; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(15,40,10,0.05)';
    ctx.fillRect(rand() * 512, rand() * 512, 3, 3);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 5);
  return tex;
}

function createSponsorBannerTexture() {
  const labels = [
    { text: 'LỚP 10A', bg: '#dc2626', fg: '#ffffff' },
    { text: 'CSS', bg: '#2563eb', fg: '#ffffff' },
    { text: 'HTML', bg: '#ea580c', fg: '#ffffff' },
    { text: 'RGB', bg: '#16a34a', fg: '#ffffff' },
    { text: 'HSL', bg: '#7c3aed', fg: '#fde047' },
  ];
  const panelW = 220;
  const canvas = document.createElement('canvas');
  canvas.width = panelW * labels.length;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');

  labels.forEach((item, i) => {
    const x = i * panelW;
    ctx.fillStyle = item.bg;
    ctx.fillRect(x, 0, panelW, 96);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(x, 0, panelW, 10);
    ctx.fillRect(x, 86, panelW, 10);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(x + panelW - 5, 0, 5, 96);

    ctx.fillStyle = item.fg;
    ctx.font = '900 44px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(item.text, x + panelW / 2 - 2, 50);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(4, 1);
  return tex;
}

function createFenceTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);

  // Diagonal metallic chain-link mesh
  ctx.strokeStyle = 'rgba(203, 213, 225, 0.7)';
  ctx.lineWidth = 3;
  for (let i = -128; i < 256; i += 24) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 128, 128);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(i + 128, 0);
    ctx.lineTo(i, 128);
    ctx.stroke();
  }
  // Top rail
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, 0, 128, 8);
  // Vertical post
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(0, 0, 6, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(36, 1);
  return tex;
}

function createFinishBannerTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 200;
  const ctx = canvas.getContext('2d');

  // Checkered border strips top & bottom
  const sq = 32;
  for (let x = 0; x < 1024; x += sq) {
    ctx.fillStyle = (x / sq) % 2 === 0 ? '#0f172a' : '#f8fafc';
    ctx.fillRect(x, 0, sq, 34);
    ctx.fillStyle = (x / sq) % 2 === 0 ? '#f8fafc' : '#0f172a';
    ctx.fillRect(x, 166, sq, 34);
  }
  // Bold red center banner
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 34, 1024, 132);
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(14, 46, 996, 108);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 94px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('FINISH', 512, 103);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createStandTitleTexture(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 112;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 1024, 112);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 0, 1024, 10);
  ctx.fillRect(0, 102, 1024, 10);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 54px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 512, 58);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Shared golden-hour sky gradient stops (reused by both Race & Crossword modes)
export const SKY_GRADIENT_STOPS = [
  { stop: 0.0, color: '#1e4fa3' },
  { stop: 0.32, color: '#4a8fd9' },
  { stop: 0.58, color: '#a6c9e2' },
  { stop: 0.76, color: '#f6cda0' },
  { stop: 0.9, color: '#f6ad7b' },
  { stop: 1.0, color: '#e8956a' },
];

function createGoldenSkyTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  for (const s of SKY_GRADIENT_STOPS) {
    grad.addColorStop(s.stop, s.color);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 512);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSunGlowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 128);
  grad.addColorStop(0.0, 'rgba(255, 251, 235, 1.0)');
  grad.addColorStop(0.22, 'rgba(254, 240, 138, 0.95)');
  grad.addColorStop(0.5, 'rgba(251, 191, 36, 0.42)');
  grad.addColorStop(0.78, 'rgba(249, 115, 22, 0.14)');
  grad.addColorStop(1.0, 'rgba(249, 115, 22, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBalloonTexture(colorA, colorB) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 === 0 ? colorA : colorB;
    ctx.fillRect(i * 32, 0, 32, 128);
  }
  ctx.fillStyle = '#fde047';
  ctx.fillRect(0, 56, 256, 14);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createLeaderGlowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 384, 128);

  const grad = ctx.createRadialGradient(192, 64, 48, 192, 64, 184);
  grad.addColorStop(0.0, 'rgba(253, 224, 71, 0.96)');
  grad.addColorStop(0.62, 'rgba(245, 158, 11, 0.65)');
  grad.addColorStop(1.0, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 384, 128);

  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 10;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.roundRect(18, 18, 348, 92, 22);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createOvertakeBannerTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 112;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 384, 112);

  // Orange-gold pill background
  const grad = ctx.createLinearGradient(0, 14, 0, 98);
  grad.addColorStop(0, '#facc15');
  grad.addColorStop(1, '#ea580c');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(14, 14, 356, 84, 42);
  ctx.fill();

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.font = '900 44px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 10;
  ctx.strokeText('VƯỢT LÊN!', 192, 58);
  ctx.fillStyle = '#ffffff';
  ctx.fillText('VƯỢT LÊN!', 192, 58);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildBenchStudents(existing) {
  const out = existing.slice();
  while (out.length < 38) {
    const i = out.length;
    const hue = (i * 137.508) % 360;
    const c = new THREE.Color().setHSL(hue / 360, 0.78, 0.5);
    out.push({
      id: `bench-${i + 1}`,
      name: `HS ${i + 1}`,
      shortName: `HS ${i + 1}`,
      color: `#${c.getHexString()}`,
    });
  }
  return out.slice(0, 38);
}

export function createRaceScene(container, initialStudents) {
  const isBenchMode =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('bench') === '38';
  const startStudents = isBenchMode ? buildBenchStudents(initialStudents) : initialStudents;

  const scene = new THREE.Scene();
  // Warm golden-hour aerial fog for atmospheric depth
  scene.fog = new THREE.Fog(0xf5d7ae, DEFAULT_FOG_NEAR, DEFAULT_FOG_FAR);

  const width = container.clientWidth || window.innerWidth;
  const height = container.clientHeight || window.innerHeight;
  const camera = new THREE.PerspectiveCamera(OVERVIEW_FOV, width / height, 0.5, 480);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  // Lightweight GPU-composited edge speed-lines + subtle vignette (zero post-processing passes)
  let speedFxEl = null;
  if (typeof document !== 'undefined') {
    speedFxEl = document.createElement('div');
    speedFxEl.id = 'race-speed-fx';
    speedFxEl.setAttribute('aria-hidden', 'true');
    speedFxEl.style.cssText = [
      'position:absolute',
      'inset:0',
      'pointer-events:none',
      'z-index:2',
      'opacity:0',
      'will-change:opacity',
      'background:repeating-conic-gradient(from 0deg at 50% 52%, rgba(255,255,255,0.62) 0deg 0.9deg, transparent 0.9deg 6.8deg), radial-gradient(ellipse at 50% 52%, transparent 54%, rgba(15,23,42,0.34) 100%)',
      '-webkit-mask-image:radial-gradient(ellipse at 50% 52%, transparent 48%, rgba(0,0,0,0.5) 70%, rgba(0,0,0,1) 100%)',
      'mask-image:radial-gradient(ellipse at 50% 52%, transparent 48%, rgba(0,0,0,0.5) 70%, rgba(0,0,0,1) 100%)',
    ].join(';');
    container.appendChild(speedFxEl);
  }

  // Reusable glowing leader label backdrop & "VƯỢT LÊN!" pop-up banner sprites
  const leaderGlowTex = createLeaderGlowTexture();
  const leaderGlowMat = new THREE.SpriteMaterial({
    map: leaderGlowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.95,
  });
  const leaderGlowSprite = new THREE.Sprite(leaderGlowMat);
  leaderGlowSprite.visible = false;
  leaderGlowSprite.renderOrder = 1;
  scene.add(leaderGlowSprite);

  const overtakeBannerTex = createOvertakeBannerTexture();
  const overtakeBannerMat = new THREE.SpriteMaterial({
    map: overtakeBannerTex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    opacity: 1,
  });
  const overtakeBannerSprite = new THREE.Sprite(overtakeBannerMat);
  overtakeBannerSprite.visible = false;
  overtakeBannerSprite.renderOrder = 5;
  scene.add(overtakeBannerSprite);

  const overtakeState = { active: false, car: null, age: 0, duration: 0.95 };
  const tmpCamDir = new THREE.Vector3();

  // Golden-hour afternoon lighting (warm directional sun + soft shadows, no HDR/bloom)
  scene.add(new THREE.HemisphereLight(0xffe7c2, 0x5d9448, 0.85));
  scene.add(new THREE.AmbientLight(0xfff1dc, 0.32));

  const dirLight = new THREE.DirectionalLight(0xffdfb0, 1.5);
  dirLight.position.set(-34, 52, 38);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.set(2048, 2048);
  dirLight.shadow.camera.near = 10;
  dirLight.shadow.camera.far = 175;
  dirLight.shadow.camera.left = -62;
  dirLight.shadow.camera.right = 62;
  dirLight.shadow.camera.top = 48;
  dirLight.shadow.camera.bottom = -48;
  dirLight.shadow.bias = -0.0005;
  dirLight.shadow.radius = 2.4;
  scene.add(dirLight);

  // Tall golden-hour sky backdrop so pitching up into clouds never exposes empty edges
  const skyTex = createGoldenSkyTexture();
  const skyBackdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(720, 340),
    new THREE.MeshBasicMaterial({ map: skyTex, fog: false, depthWrite: false })
  );
  skyBackdrop.position.set(0, 108, -135);
  scene.add(skyBackdrop);

  // Low sunset sun glow behind the drifting clouds (shared by Race & Crossword sky)
  const sunGlowTex = createSunGlowTexture();
  const sunSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: sunGlowTex,
      transparent: true,
      fog: false,
      depthWrite: false,
      opacity: 0.92,
    })
  );
  sunSprite.position.set(-28, 28, -120);
  sunSprite.scale.set(66, 66, 1);
  scene.add(sunSprite);

  // Extra layered sky clouds shown only in Crossword sky mode for richer parallax depth
  const skyExtraCloudsGroup = new THREE.Group();
  skyExtraCloudsGroup.visible = false;
  scene.add(skyExtraCloudsGroup);
  const skyExtraClouds = [];

  // Two-tone mowed stadium turf ground
  const grassTex = createMowedGrassTexture();
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(480, 190),
    new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.94, metalness: 0.0 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.03, 18);
  ground.receiveShadow = true;
  scene.add(ground);

  // Shared static textures & materials
  const carAssets = createCarAssets();
  const finishStripeTex = createCheckeredTexture(2, 24, 256);
  const finishBannerTex = createFinishBannerTexture();
  const postStripeTex = createStripeTexture('#ef4444', '#ffffff', 10);
  const sponsorTex = createSponsorBannerTexture();
  const fenceTex = createFenceTexture();
  const northStandTitleTex = createStandTitleTexture('RACE PICKER GRAND PRIX');
  const southStandTitleTex = createStandTitleTexture('ĐUA XE LỚP HỌC');

  const curbMat = new THREE.MeshStandardMaterial({
    map: createStripeTexture('#ef4444', '#ffffff', 32),
    roughness: 0.7,
  });
  curbMat.map.rotation = Math.PI / 2;
  curbMat.map.center.set(0.5, 0.5);

  const concreteMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.85 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.45 });
  const sponsorMat = new THREE.MeshLambertMaterial({ map: sponsorTex });
  const fenceMat = new THREE.MeshBasicMaterial({
    map: fenceTex,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  // Groups
  const dynamicTrackGroup = new THREE.Group();
  const propsGroup = new THREE.Group();
  const northStandGroup = new THREE.Group();
  const southStandGroup = new THREE.Group();
  const carsGroup = new THREE.Group();
  const parallaxGroup = new THREE.Group();
  scene.add(parallaxGroup, dynamicTrackGroup, northStandGroup, propsGroup, carsGroup, southStandGroup);

  const farMountainsLayer = new THREE.Group();
  const midHillsLayer = new THREE.Group();
  const nearTreesLayer = new THREE.Group();
  const farCloudsLayer = new THREE.Group();
  parallaxGroup.add(farCloudsLayer, farMountainsLayer, midHillsLayer, nearTreesLayer);

  const parallaxLayers = [
    { group: farCloudsLayer, factor: 0.14, baseX: 0 },
    { group: farMountainsLayer, factor: 0.24, baseX: 0 },
    { group: midHillsLayer, factor: 0.38, baseX: 0 },
    { group: nearTreesLayer, factor: 0.62, baseX: 0 },
  ];

  // Animated handles
  const clouds = [];
  const hotAirBalloons = [];
  const birds = [];
  const flutteringFlags = [];
  const finishLeds = [];
  const startRedLights = [];
  const startGreenLights = [];
  let flowersMesh = null;
  let birdsGroup = null;
  let shadowCastersExtra = [];

  function buildParallaxEnvironment() {
    // Layered distant mountains (golden-hour atmospheric palette)
    const mtnGeo = new THREE.ConeGeometry(1, 1, 6);
    const farMtnMat = new THREE.MeshLambertMaterial({ color: 0x7c86a1 });
    const midMtnMat = new THREE.MeshLambertMaterial({ color: 0x6f8f82 });
    const nearHillGeo = new THREE.DodecahedronGeometry(1, 1);
    const nearHillMat = new THREE.MeshLambertMaterial({ color: 0x579258 });

    for (let x = -140; x <= 140; x += 36) {
      const i = Math.round((x + 140) / 36);
      const m = new THREE.Mesh(mtnGeo, farMtnMat);
      m.position.set(x, 8 + (i % 3) * 2.5, -56);
      m.scale.set(30 + (i % 2) * 10, 18 + (i % 3) * 6, 20);
      m.rotation.y = i * 0.65;
      farMountainsLayer.add(m);
    }
    for (let x = -132; x <= 132; x += 32) {
      const i = Math.round((x + 132) / 32);
      const m = new THREE.Mesh(mtnGeo, midMtnMat);
      m.position.set(x, 6 + (i % 2) * 2, -38);
      m.scale.set(24 + (i % 3) * 6, 13 + (i % 3) * 4, 16);
      m.rotation.y = i * 1.1;
      midHillsLayer.add(m);
    }
    for (let x = -126; x <= 126; x += 28) {
      const i = Math.round((x + 126) / 28);
      const h = new THREE.Mesh(nearHillGeo, nearHillMat);
      h.position.set(x, -1.5, -23);
      h.scale.set(22 + (i % 3) * 4, 7.5 + (i % 2) * 2.2, 11);
      midHillsLayer.add(h);
    }

    // Trees, bushes, rocks & tiny flowers behind the north grandstand (all InstancedMesh!)
    const rand = seededRand(1337);
    const dummy = new THREE.Object3D();

    const treeCount = 62;
    const trunkMesh = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.32, 0.48, 2.5, 6),
      new THREE.MeshLambertMaterial({ color: 0x6f4a32 }),
      treeCount
    );
    const crownMesh = new THREE.InstancedMesh(
      new THREE.ConeGeometry(1.9, 4.9, 7),
      new THREE.MeshLambertMaterial({ color: 0x2e7d43 }),
      treeCount
    );
    const colTmp = new THREE.Color();
    for (let i = 0; i < treeCount; i++) {
      const tx = -115 + (i / (treeCount - 1)) * 230 + (rand() - 0.5) * 2.4;
      const tz = -13.5 - rand() * 7;
      const s = 0.95 + rand() * 0.55;
      dummy.position.set(tx, 1.25 * s, tz);
      dummy.scale.set(s, s, s);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.updateMatrix();
      trunkMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(tx, 4.0 * s, tz);
      dummy.scale.set(s, s * 1.1, s);
      dummy.updateMatrix();
      crownMesh.setMatrixAt(i, dummy.matrix);
      colTmp.setHSL(0.3 + (rand() - 0.5) * 0.06, 0.48, 0.3 + rand() * 0.1);
      crownMesh.setColorAt(i, colTmp);
    }
    trunkMesh.instanceMatrix.needsUpdate = true;
    crownMesh.instanceMatrix.needsUpdate = true;
    crownMesh.instanceColor.needsUpdate = true;
    nearTreesLayer.add(trunkMesh, crownMesh);

    // Bushes
    const bushCount = 48;
    const bushMesh = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(1.0, 0),
      new THREE.MeshLambertMaterial({ color: 0x3b8e49 }),
      bushCount
    );
    for (let i = 0; i < bushCount; i++) {
      dummy.position.set(-106 + rand() * 212, 0.6, -11.5 - rand() * 8);
      const s = 0.75 + rand() * 0.65;
      dummy.scale.set(s * 1.25, s * 0.75, s);
      dummy.rotation.set(0, rand() * Math.PI, 0);
      dummy.updateMatrix();
      bushMesh.setMatrixAt(i, dummy.matrix);
    }
    bushMesh.instanceMatrix.needsUpdate = true;
    nearTreesLayer.add(bushMesh);

    // Rocks
    const rockCount = 30;
    const rockMesh = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(0.65, 0),
      new THREE.MeshLambertMaterial({ color: 0x8b95a5 }),
      rockCount
    );
    for (let i = 0; i < rockCount; i++) {
      dummy.position.set(-102 + rand() * 204, 0.25, -10.8 - rand() * 8);
      const s = 0.5 + rand() * 0.9;
      dummy.scale.set(s * 1.2, s * 0.65, s);
      dummy.rotation.set(rand(), rand(), rand());
      dummy.updateMatrix();
      rockMesh.setMatrixAt(i, dummy.matrix);
    }
    rockMesh.instanceMatrix.needsUpdate = true;
    nearTreesLayer.add(rockMesh);

    // Small colorful flowers
    const flowerCount = 85;
    flowersMesh = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.24, 0),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      flowerCount
    );
    const flowerColors = ['#fef08a', '#fb7185', '#f97316', '#f8fafc', '#c084fc'];
    for (let i = 0; i < flowerCount; i++) {
      dummy.position.set(-96 + rand() * 192, 0.16, -9.8 - rand() * 6.5);
      dummy.scale.setScalar(0.7 + rand() * 0.6);
      dummy.rotation.set(0, rand() * Math.PI, 0);
      dummy.updateMatrix();
      flowersMesh.setMatrixAt(i, dummy.matrix);
      colTmp.set(flowerColors[i % flowerColors.length]);
      flowersMesh.setColorAt(i, colTmp);
    }
    flowersMesh.instanceMatrix.needsUpdate = true;
    flowersMesh.instanceColor.needsUpdate = true;
    nearTreesLayer.add(flowersMesh);

    // Warm golden-tinted clouds drifting gently
    const cloudGeo = new THREE.IcosahedronGeometry(1, 1);
    const cloudMat = new THREE.MeshBasicMaterial({
      color: 0xfff7ed,
      transparent: true,
      opacity: 0.9,
      fog: false,
    });
    for (let i = 0; i < 12; i++) {
      const cg = new THREE.Group();
      const puffs = 3 + (i % 2);
      for (let p = 0; p < puffs; p++) {
        const puff = new THREE.Mesh(cloudGeo, cloudMat);
        puff.position.set((p - (puffs - 1) / 2) * 2.5, p % 2 === 0 ? 0 : 0.72, 0);
        const ps = p % 2 === 0 ? 1.9 : 2.5;
        puff.scale.set(ps * 1.4, ps * 0.65, ps * 0.85);
        cg.add(puff);
      }
      cg.position.set(-110 + i * 20, 21 + (i % 3) * 3.5, -48 - (i % 2) * 12);
      cg.scale.setScalar(1.0 + (i % 3) * 0.25);
      farCloudsLayer.add(cg);
      clouds.push({ group: cg, speed: 0.8 + (i % 4) * 0.22 });
    }

    // Extra multi-depth fluffy clouds for the serene Crossword sky mode (zero distraction)
    const skyCloudMatSoft = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.78,
      fog: false,
    });
    for (let i = 0; i < 10; i++) {
      const cg = new THREE.Group();
      const puffs = 3 + (i % 2);
      for (let p = 0; p < puffs; p++) {
        const puff = new THREE.Mesh(cloudGeo, skyCloudMatSoft);
        puff.position.set((p - (puffs - 1) / 2) * 3.1, p % 2 === 0 ? 0 : 0.88, 0);
        const ps = p % 2 === 0 ? 2.4 : 3.2;
        puff.scale.set(ps * 1.45, ps * 0.62, ps * 0.85);
        cg.add(puff);
      }
      cg.position.set(-100 + i * 22, 8 + (i % 4) * 9.5, -24 - (i % 3) * 20);
      cg.scale.setScalar(0.95 + (i % 3) * 0.35);
      skyExtraCloudsGroup.add(cg);
      skyExtraClouds.push({ group: cg, speed: 0.45 + (i % 3) * 0.22 });
    }

    // 3 colorful Hot-Air Balloons drifting slowly across the golden sky
    const balloonSpecs = [
      { x: -34, y: 17, z: -40, c1: '#ef4444', c2: '#fef08a', speed: 0.55 },
      { x: 18, y: 20, z: -46, c1: '#3b82f6', c2: '#f8fafc', speed: 0.42 },
      { x: 52, y: 16, z: -38, c1: '#ec4899', c2: '#38bdf8', speed: 0.62 },
    ];
    const basketGeo = new THREE.BoxGeometry(1.1, 0.9, 1.1);
    const basketMat = new THREE.MeshLambertMaterial({ color: 0x78350f });
    const envGeo = new THREE.SphereGeometry(2.8, 12, 10);
    for (const sp of balloonSpecs) {
      const bg = new THREE.Group();
      const bTex = createBalloonTexture(sp.c1, sp.c2);
      const env = new THREE.Mesh(
        envGeo,
        new THREE.MeshLambertMaterial({ map: bTex, fog: false })
      );
      env.scale.set(1, 1.18, 1);
      bg.add(env);
      const basket = new THREE.Mesh(basketGeo, basketMat);
      basket.position.y = -4.2;
      bg.add(basket);
      bg.position.set(sp.x, sp.y, sp.z);
      farCloudsLayer.add(bg);
      hotAirBalloons.push({ group: bg, baseY: sp.y, speed: sp.speed, phase: sp.x * 0.1 });
    }

    // Flapping low-poly birds
    birdsGroup = new THREE.Group();
    const wingGeo = new THREE.BoxGeometry(0.9, 0.08, 0.35);
    const birdMat = new THREE.MeshBasicMaterial({ color: 0x1e293b, fog: false });
    for (let i = 0; i < 8; i++) {
      const bird = new THREE.Group();
      const leftW = new THREE.Mesh(wingGeo, birdMat);
      leftW.position.x = -0.45;
      const rightW = new THREE.Mesh(wingGeo, birdMat);
      rightW.position.x = 0.45;
      bird.add(leftW, rightW);
      bird.position.set(-60 + i * 18, 19 + (i % 3) * 3.5, -26 - (i % 2) * 8);
      birdsGroup.add(bird);
      birds.push({
        group: bird,
        leftW,
        rightW,
        speed: 3.6 + (i % 3) * 1.1,
        phase: i * 1.3,
      });
    }
    farCloudsLayer.add(birdsGroup);
  }

  buildParallaxEnvironment();

  // === ANIMATED SPECTATOR CROWD (InstancedMesh, low draw calls) ===
  const activeCountMax = Math.max(20, SPECTATOR_COUNT);
  const crowdGeoTorso = new THREE.BoxGeometry(0.46, 0.58, 0.32);
  const crowdGeoHead = new THREE.SphereGeometry(0.21, 7, 6);
  const crowdGeoHair = new THREE.SphereGeometry(0.225, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.55);
  const crowdGeoArm = new THREE.BoxGeometry(0.13, 0.46, 0.13);
  const crowdGeoFlag = new THREE.BoxGeometry(0.55, 0.34, 0.04);

  const crowdMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const crowdTorso = new THREE.InstancedMesh(crowdGeoTorso, crowdMat, activeCountMax);
  const crowdHead = new THREE.InstancedMesh(crowdGeoHead, crowdMat, activeCountMax);
  const crowdHair = new THREE.InstancedMesh(crowdGeoHair, crowdMat, activeCountMax);
  const crowdArms = new THREE.InstancedMesh(crowdGeoArm, crowdMat, activeCountMax * 2);
  const crowdPropCount = Math.floor(activeCountMax * 0.28);
  const crowdFlags = new THREE.InstancedMesh(crowdGeoFlag, crowdMat, crowdPropCount);

  for (const m of [crowdTorso, crowdHead, crowdHair, crowdArms, crowdFlags]) {
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    scene.add(m);
  }

  const specX = new Float32Array(activeCountMax);
  const specY = new Float32Array(activeCountMax);
  const specZ = new Float32Array(activeCountMax);
  const specFacing = new Float32Array(activeCountMax); // +1 face south, -1 face north
  const specPhase = new Float32Array(activeCountMax);
  const specScale = new Float32Array(activeCountMax);
  const specHasProp = new Int32Array(activeCountMax);
  const specDummy = new THREE.Object3D();

  let activeSpectatorCount = activeCountMax;

  function populateSpectators(totalTrackZ) {
    const rand = seededRand(2026);
    const col = new THREE.Color();
    const northBaseZ = -totalTrackZ / 2 - 4.6;
    const southBaseZ = totalTrackZ / 2 + 5.2;

    let propCursor = 0;
    for (let i = 0; i < activeCountMax; i++) {
      // 60% north (full length), 40% south (stops at x=21 so finish zoom stays clear!)
      const isNorth = i % 5 < 3;
      const tier = Math.floor(rand() * 2); // 0 lower tier, 1 upper tier
      const rowInTier = Math.floor(rand() * 2);

      let x;
      let y;
      let z;
      if (isNorth) {
        x = -42 + rand() * 84;
        y = 0.85 + tier * 2.1 + rowInTier * 0.72;
        z = northBaseZ - (tier * 2.2 + rowInTier * 0.95);
        specFacing[i] = 1;
      } else {
        x = -41 + rand() * 61; // Keep x > 20 clear for winner zoom camera!
        y = 0.65 + tier * 1.9 + rowInTier * 0.65;
        z = southBaseZ + (tier * 2.1 + rowInTier * 0.9);
        specFacing[i] = -1;
      }

      specX[i] = x;
      specY[i] = y;
      specZ[i] = z;
      specPhase[i] = rand() * Math.PI * 2;
      specScale[i] = 0.88 + rand() * 0.24;

      col.set(SHIRT_COLORS[Math.floor(rand() * SHIRT_COLORS.length)]);
      crowdTorso.setColorAt(i, col);
      crowdArms.setColorAt(i * 2, col);
      crowdArms.setColorAt(i * 2 + 1, col);

      col.set(SKIN_COLORS[Math.floor(rand() * SKIN_COLORS.length)]);
      crowdHead.setColorAt(i, col);

      col.set(HAIR_COLORS[Math.floor(rand() * HAIR_COLORS.length)]);
      crowdHair.setColorAt(i, col);

      if (propCursor < crowdPropCount && rand() < 0.34) {
        specHasProp[i] = propCursor;
        col.set(FLAG_COLORS[Math.floor(rand() * FLAG_COLORS.length)]);
        crowdFlags.setColorAt(propCursor, col);
        propCursor++;
      } else {
        specHasProp[i] = -1;
      }
    }

    // Hide any unused prop slots
    specDummy.position.set(0, -100, 0);
    specDummy.scale.set(0, 0, 0);
    specDummy.updateMatrix();
    while (propCursor < crowdPropCount) {
      crowdFlags.setMatrixAt(propCursor, specDummy.matrix);
      propCursor++;
    }

    crowdTorso.instanceColor.needsUpdate = true;
    crowdHead.instanceColor.needsUpdate = true;
    crowdHair.instanceColor.needsUpdate = true;
    crowdArms.instanceColor.needsUpdate = true;
    if (crowdFlags.instanceColor) crowdFlags.instanceColor.needsUpdate = true;
  }

  let crowdTime = 0;
  let crowdExcitement = 0; // 0 idle, 1 racing, 2 celebrating winner

  function updateCrowd(dt) {
    crowdTime += dt;
    const hideMatrixScale = 0;

    for (let i = 0; i < activeCountMax; i++) {
      if (i >= activeSpectatorCount) {
        specDummy.position.set(0, -100, 0);
        specDummy.scale.setScalar(hideMatrixScale);
        specDummy.updateMatrix();
        crowdTorso.setMatrixAt(i, specDummy.matrix);
        crowdHead.setMatrixAt(i, specDummy.matrix);
        crowdHair.setMatrixAt(i, specDummy.matrix);
        crowdArms.setMatrixAt(i * 2, specDummy.matrix);
        crowdArms.setMatrixAt(i * 2 + 1, specDummy.matrix);
        if (specHasProp[i] >= 0) crowdFlags.setMatrixAt(specHasProp[i], specDummy.matrix);
        continue;
      }

      const ph = specPhase[i];
      const s = specScale[i];
      const speed = crowdExcitement === 2 ? 9.5 : crowdExcitement === 1 ? 6.2 : 2.1;
      const amp = crowdExcitement === 2 ? 0.52 : crowdExcitement === 1 ? 0.28 : 0.06;
      const bounce = Math.max(0, Math.sin(crowdTime * speed + ph)) * amp;
      const x = specX[i];
      const baseY = specY[i] + bounce;
      const z = specZ[i];
      const f = specFacing[i];

      // Torso
      specDummy.position.set(x, baseY + 0.3 * s, z);
      specDummy.rotation.set(0, 0, 0);
      specDummy.scale.setScalar(s);
      specDummy.updateMatrix();
      crowdTorso.setMatrixAt(i, specDummy.matrix);

      // Head
      specDummy.position.set(x, baseY + 0.78 * s, z);
      specDummy.updateMatrix();
      crowdHead.setMatrixAt(i, specDummy.matrix);

      // Hair / Cap
      specDummy.position.set(x, baseY + 0.81 * s, z - 0.02 * f * s);
      specDummy.updateMatrix();
      crowdHair.setMatrixAt(i, specDummy.matrix);

      // Left & Right Arms (wave higher when racing / celebrating)
      const waveBase = crowdExcitement === 2 ? 2.65 : crowdExcitement === 1 ? 2.25 : 0.35;
      const waveAmp = crowdExcitement === 2 ? 0.55 : crowdExcitement === 1 ? 0.45 : 0.16;
      const leftAngle = waveBase + Math.sin(crowdTime * (speed + 1.2) + ph) * waveAmp;
      const rightAngle = waveBase + Math.sin(crowdTime * (speed + 1.2) + ph + 1.4) * waveAmp;

      specDummy.position.set(
        x - 0.31 * s,
        baseY + (0.48 + Math.sin(leftAngle) * 0.18) * s,
        z
      );
      specDummy.rotation.set(0, 0, leftAngle * 0.48);
      specDummy.updateMatrix();
      crowdArms.setMatrixAt(i * 2, specDummy.matrix);

      specDummy.position.set(
        x + 0.31 * s,
        baseY + (0.48 + Math.sin(rightAngle) * 0.18) * s,
        z
      );
      specDummy.rotation.set(0, 0, -rightAngle * 0.48);
      specDummy.updateMatrix();
      crowdArms.setMatrixAt(i * 2 + 1, specDummy.matrix);

      // Handheld flag / sign
      const pIdx = specHasProp[i];
      if (pIdx >= 0) {
        const flagY = baseY + (crowdExcitement > 0 ? 1.28 : 0.96) * s;
        specDummy.position.set(x + 0.38 * s, flagY, z + 0.06 * f);
        specDummy.rotation.set(0, 0, Math.sin(crowdTime * 7 + ph) * 0.35);
        specDummy.scale.setScalar(s);
        specDummy.updateMatrix();
        crowdFlags.setMatrixAt(pIdx, specDummy.matrix);
      }
    }

    crowdTorso.instanceMatrix.needsUpdate = true;
    crowdHead.instanceMatrix.needsUpdate = true;
    crowdHair.instanceMatrix.needsUpdate = true;
    crowdArms.instanceMatrix.needsUpdate = true;
    crowdFlags.instanceMatrix.needsUpdate = true;
  }

  // === BOUNDED POOLED PARTICLES (dust + speed streaks) ===
  const particleDummy = new THREE.Object3D();
  const dustMesh = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.24, 0),
    new THREE.MeshBasicMaterial({ color: 0xf1f5f9, transparent: true, opacity: 0.72, depthWrite: false }),
    MAX_DUST
  );
  dustMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  dustMesh.frustumCulled = false;
  scene.add(dustMesh);

  const streakMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.5, 0.06, 0.06),
    new THREE.MeshBasicMaterial({ color: 0xfff7ed, transparent: true, opacity: 0.85, depthWrite: false }),
    MAX_STREAKS
  );
  streakMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  streakMesh.frustumCulled = false;
  scene.add(streakMesh);

  const dustPool = Array.from({ length: MAX_DUST }, () => ({
    active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, age: 0, life: 0.5, scale: 1,
  }));
  const streakPool = Array.from({ length: MAX_STREAKS }, () => ({
    active: false, x: 0, y: 0, z: 0, vx: 0, age: 0, life: 0.24, scale: 1,
  }));
  let dustCursor = 0;
  let streakCursor = 0;

  function hideInstance(mesh, index) {
    particleDummy.position.set(0, -100, 0);
    particleDummy.scale.set(0, 0, 0);
    particleDummy.updateMatrix();
    mesh.setMatrixAt(index, particleDummy.matrix);
  }

  function clearParticles() {
    for (let i = 0; i < MAX_DUST; i++) {
      dustPool[i].active = false;
      hideInstance(dustMesh, i);
    }
    for (let i = 0; i < MAX_STREAKS; i++) {
      streakPool[i].active = false;
      hideInstance(streakMesh, i);
    }
    dustMesh.instanceMatrix.needsUpdate = true;
    streakMesh.instanceMatrix.needsUpdate = true;
  }
  clearParticles();

  function spawnDust(x, z, carScale, speed) {
    const p = dustPool[dustCursor];
    dustCursor = (dustCursor + 1) % MAX_DUST;
    p.active = true;
    p.x = x - carScale * 1.25;
    p.y = 0.22 * carScale;
    p.z = z + (Math.random() - 0.5) * 0.36 * carScale;
    p.vx = -speed * (0.14 + Math.random() * 0.12);
    p.vy = 0.8 + Math.random() * 0.9;
    p.age = 0;
    p.life = 0.36 + Math.random() * 0.28;
    p.scale = (0.72 + Math.random() * 0.55) * carScale;
  }

  function spawnStreak(x, z, carScale, speed) {
    const p = streakPool[streakCursor];
    streakCursor = (streakCursor + 1) % MAX_STREAKS;
    p.active = true;
    p.x = x - carScale * 1.65;
    p.y = (0.45 + Math.random() * 0.45) * carScale;
    p.z = z + (Math.random() - 0.5) * 0.72 * carScale;
    p.vx = -speed * 0.45 - 6;
    p.age = 0;
    p.life = 0.18 + Math.random() * 0.12;
    p.scale = (0.85 + Math.min(1.4, speed / 18)) * carScale;
  }

  function updateParticles(dt) {
    let dustDirty = false;
    for (let i = 0; i < MAX_DUST; i++) {
      const p = dustPool[i];
      if (!p.active) continue;
      dustDirty = true;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        hideInstance(dustMesh, i);
        continue;
      }
      const t = p.age / p.life;
      p.x += p.vx * dt;
      p.y += p.vy * dt * (1 - t * 0.5);
      const s = p.scale * (0.65 + t * 1.25) * (1 - t);
      particleDummy.position.set(p.x, p.y, p.z);
      particleDummy.scale.setScalar(Math.max(0.001, s));
      particleDummy.rotation.set(p.age * 2, p.age * 1.4, 0);
      particleDummy.updateMatrix();
      dustMesh.setMatrixAt(i, particleDummy.matrix);
    }
    if (dustDirty) dustMesh.instanceMatrix.needsUpdate = true;

    let streakDirty = false;
    for (let i = 0; i < MAX_STREAKS; i++) {
      const p = streakPool[i];
      if (!p.active) continue;
      streakDirty = true;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        hideInstance(streakMesh, i);
        continue;
      }
      const t = p.age / p.life;
      p.x += p.vx * dt;
      particleDummy.position.set(p.x, p.y, p.z);
      particleDummy.scale.set(p.scale * (1.2 - t * 0.6), Math.max(0.01, 1 - t), 1);
      particleDummy.rotation.set(0, 0, 0);
      particleDummy.updateMatrix();
      streakMesh.setMatrixAt(i, particleDummy.matrix);
    }
    if (streakDirty) streakMesh.instanceMatrix.needsUpdate = true;
  }

  // === BUILD TRACK, BARRIERS, GRANDSTANDS & PROPS ===
  const cars = [];
  const disposableResources = [];
  const config = {
    startX: START_X,
    finishX: FINISH_X,
    laneWidth: 1,
    carScale: 0.7,
    totalTrackZ: 36,
    wheelRadius: WHEEL_RADIUS,
  };
  const overviewPose = { px: 0, py: 40, pz: 60, lx: 0, ly: 1.6, lz: 2.2 };

  function clearGroup(group) {
    while (group.children.length) group.remove(group.children[0]);
  }

  function disposeDynamic() {
    for (const r of disposableResources) r.dispose?.();
    disposableResources.length = 0;
  }

  function buildGrandstand(targetGroup, { xStart, xEnd, zEdge, isNorth, titleTex }) {
    const length = xEnd - xStart;
    const midX = (xStart + xEnd) / 2;
    const dir = isNorth ? -1 : 1; // Step backward away from track

    // Concrete base & 2 seating tiers
    const tier1 = new THREE.Mesh(
      new THREE.BoxGeometry(length, 1.8, 3.2),
      concreteMat
    );
    tier1.position.set(midX, 0.9, zEdge + dir * 2.2);
    tier1.receiveShadow = true;
    targetGroup.add(tier1);

    const tier2 = new THREE.Mesh(
      new THREE.BoxGeometry(length, 3.7, 3.2),
      concreteMat
    );
    tier2.position.set(midX, 1.85, zEdge + dir * 5.0);
    tier2.receiveShadow = true;
    targetGroup.add(tier2);
    disposableResources.push(tier1.geometry, tier2.geometry);

    // Colorful seat fascia strips
    const fasciaColors = ['#2563eb', '#ef4444'];
    fasciaColors.forEach((hex, idx) => {
      const fMat = new THREE.MeshLambertMaterial({ color: hex });
      const fGeo = new THREE.BoxGeometry(length + 0.2, 0.45, 0.2);
      const fascia = new THREE.Mesh(fGeo, fMat);
      fascia.position.set(
        midX,
        idx === 0 ? 1.55 : 3.45,
        zEdge + dir * (idx === 0 ? 0.55 : 3.35)
      );
      targetGroup.add(fascia);
      disposableResources.push(fGeo, fMat);
    });

    // Support columns (full tall canopy columns on far North stand; clean low rail posts on South)
    const colH = isNorth ? 9.4 : 1.5;
    const colGeo = new THREE.BoxGeometry(isNorth ? 0.42 : 0.24, colH, isNorth ? 0.42 : 0.24);
    const colStep = isNorth ? 14 : 12;
    for (let x = xStart + 2; x <= xEnd - 1; x += colStep) {
      const col = new THREE.Mesh(colGeo, darkMetalMat);
      col.position.set(x, isNorth ? colH / 2 : 3.9, zEdge + dir * (isNorth ? 6.5 : 3.6));
      if (isNorth) col.castShadow = true;
      targetGroup.add(col);
    }
    disposableResources.push(colGeo);

    // Segmented colored roof canopy (full tall canopy on far North stand)
    if (isNorth) {
      const segCount = 6;
      const segLen = length / segCount;
      const canopyColors = ['#2563eb', '#f8fafc', '#ef4444', '#f8fafc', '#f59e0b', '#2563eb'];
      const segGeo = new THREE.BoxGeometry(segLen - 0.12, 0.35, 8.2);
      for (let i = 0; i < segCount; i++) {
        const sMat = new THREE.MeshLambertMaterial({ color: canopyColors[i % canopyColors.length] });
        const seg = new THREE.Mesh(segGeo, sMat);
        seg.position.set(xStart + segLen * (i + 0.5), colH + 0.1, zEdge + dir * 3.1);
        seg.rotation.x = 0.12;
        seg.castShadow = true;
        targetGroup.add(seg);
        disposableResources.push(sMat);
      }
      disposableResources.push(segGeo);

      // Race title banner mounted cleanly in front of the canopy edge (zero z-fighting)
      const bannerGeo = new THREE.BoxGeometry(Math.min(46, length * 0.58), 2.1, 0.28);
      const bannerMat = new THREE.MeshLambertMaterial({ map: titleTex });
      const banner = new THREE.Mesh(bannerGeo, bannerMat);
      banner.position.set(midX, colH + 1.35, zEdge + 1.05);
      targetGroup.add(banner);
      disposableResources.push(bannerGeo, bannerMat);

      // Rooftop PA speakers, broadcast TV cameras & light banks
      const spkGeo = new THREE.BoxGeometry(1.1, 0.85, 0.85);
      const camGeo = new THREE.BoxGeometry(0.9, 0.55, 1.3);
      const lightBankGeo = new THREE.BoxGeometry(3.2, 0.65, 0.45);
      const lightBankMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
      disposableResources.push(spkGeo, camGeo, lightBankGeo, lightBankMat);

      for (const px of [-26, 0, 26]) {
        const spk = new THREE.Mesh(spkGeo, darkMetalMat);
        spk.position.set(px, colH + 1.05, zEdge - 1.4);
        targetGroup.add(spk);

        const lb = new THREE.Mesh(lightBankGeo, lightBankMat);
        lb.position.set(px + 6, colH + 1.2, zEdge - 1.35);
        targetGroup.add(lb);
      }
      for (const cx of [-14, 14]) {
        const tv = new THREE.Mesh(camGeo, darkMetalMat);
        tv.position.set(cx, colH + 1.2, zEdge - 1.1);
        tv.rotation.x = 0.25;
        targetGroup.add(tv);
      }
    } else {
      // Low colorful front banner + sleek safety rail on near stand
      const bannerGeo = new THREE.BoxGeometry(Math.min(34, length * 0.56), 1.45, 0.22);
      const bannerMat = new THREE.MeshLambertMaterial({ map: titleTex });
      const banner = new THREE.Mesh(bannerGeo, bannerMat);
      banner.position.set(midX, 0.9, zEdge - 0.12);
      targetGroup.add(banner);
      const railGeo = new THREE.BoxGeometry(length, 0.18, 0.18);
      const rail = new THREE.Mesh(railGeo, darkMetalMat);
      rail.position.set(midX, 4.65, zEdge + dir * 3.6);
      targetGroup.add(rail);
      disposableResources.push(bannerGeo, bannerMat, railGeo);
    }
  }

  function buildTrackAndStadium(count) {
    clearGroup(dynamicTrackGroup);
    clearGroup(propsGroup);
    clearGroup(northStandGroup);
    clearGroup(southStandGroup);
    flutteringFlags.length = 0;
    finishLeds.length = 0;
    startRedLights.length = 0;
    startGreenLights.length = 0;
    shadowCastersExtra = [];

    const totalTrackZ = Math.min(40, Math.max(12, count * 1.06));
    const laneWidth = totalTrackZ / count;
    const carScale = clamp(laneWidth / 1.42, 0.46, 1.05);
    const roadLength = TRACK_LENGTH + TRACK_PAD_X * 2;

    config.totalTrackZ = totalTrackZ;
    config.laneWidth = laneWidth;
    config.carScale = carScale;

    parallaxGroup.position.z = -totalTrackZ / 2 - 4.2;

    // 1. Procedural grainy dark asphalt with dashed lanes & launch skid marks
    const asphaltTex = createAsphaltTexture(count);
    const roadGeo = new THREE.PlaneGeometry(roadLength, totalTrackZ);
    const roadMat = new THREE.MeshStandardMaterial({
      map: asphaltTex,
      roughness: 0.9,
      metalness: 0.05,
    });
    const road = new THREE.Mesh(roadGeo, roadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0.002, 0);
    road.receiveShadow = true;
    dynamicTrackGroup.add(road);
    disposableResources.push(asphaltTex, roadGeo, roadMat);

    // 2. Starting grid brackets (merged into 1 draw call!)
    const gridParts = [];
    const bracketMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    for (let i = 0; i < count; i++) {
      const z = -totalTrackZ / 2 + laneWidth * (i + 0.5);
      const bx = START_X - carScale * 0.25;
      const bw = laneWidth * 0.72;
      const lineT = 0.09;
      const g1 = new THREE.BoxGeometry(lineT, 0.015, bw);
      g1.translate(bx, 0.012, z);
      const g2 = new THREE.BoxGeometry(0.55, 0.015, lineT);
      g2.translate(bx - 0.27, 0.012, z - bw / 2);
      const g3 = new THREE.BoxGeometry(0.55, 0.015, lineT);
      g3.translate(bx - 0.27, 0.012, z + bw / 2);
      gridParts.push(g1, g2, g3);
    }
    const mergedGrid = mergeGeometries(gridParts, false);
    for (const p of gridParts) p.dispose();
    dynamicTrackGroup.add(new THREE.Mesh(mergedGrid, bracketMat));
    disposableResources.push(mergedGrid, bracketMat);

    // 3. Red-white rumble curbs + concrete barriers + sponsor billboards + catch fence
    const curbGeo = new THREE.BoxGeometry(roadLength, 0.16, 0.58);
    const barrierGeo = new THREE.BoxGeometry(roadLength, 0.92, 0.55);
    const adGeo = new THREE.BoxGeometry(roadLength, 0.86, 0.08);
    const fenceGeo = new THREE.PlaneGeometry(roadLength, 2.2);
    disposableResources.push(curbGeo, barrierGeo, adGeo, fenceGeo);

    for (const side of [-1, 1]) {
      const edgeZ = side * (totalTrackZ / 2);
      const curb = new THREE.Mesh(curbGeo, curbMat);
      curb.position.set(0, 0.08, edgeZ + side * 0.3);
      curb.receiveShadow = true;
      dynamicTrackGroup.add(curb);

      const barrier = new THREE.Mesh(barrierGeo, concreteMat);
      barrier.position.set(0, 0.46, edgeZ + side * 1.45);
      barrier.receiveShadow = true;
      dynamicTrackGroup.add(barrier);

      // Sponsor billboards on both barriers ("LỚP 10A", "CSS", "HTML", "RGB", "HSL")
      const ad = new THREE.Mesh(adGeo, sponsorMat);
      ad.position.set(0, 0.49, edgeZ + side * 1.14);
      dynamicTrackGroup.add(ad);

      // Chain-link catch fence on North side (and short West section on South side so finish zoom stays clear)
      if (side === -1) {
        const fence = new THREE.Mesh(fenceGeo, fenceMat);
        fence.position.set(0, 2.02, edgeZ - 1.45);
        dynamicTrackGroup.add(fence);
      }
    }

    // 4. Start Line + Overhead Truss Gantry with 5 Red Traffic Lights
    const startLineGeo = new THREE.PlaneGeometry(0.68, totalTrackZ);
    const startLineMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    const startLine = new THREE.Mesh(startLineGeo, startLineMat);
    startLine.rotation.x = -Math.PI / 2;
    startLine.position.set(START_X, 0.015, 0);
    dynamicTrackGroup.add(startLine);
    disposableResources.push(startLineGeo, startLineMat);

    const startGateH = Math.max(7.2, Math.min(9.5, totalTrackZ * 0.25));
    const sPostGeo = new THREE.CylinderGeometry(0.28, 0.34, startGateH, 10);
    const sPostMat = new THREE.MeshStandardMaterial({ map: postStripeTex, roughness: 0.45 });
    disposableResources.push(sPostGeo, sPostMat);
    for (const side of [-1, 1]) {
      const p = new THREE.Mesh(sPostGeo, sPostMat);
      p.position.set(START_X, startGateH / 2, side * (totalTrackZ / 2 + 1.45));
      p.castShadow = true;
      dynamicTrackGroup.add(p);
      shadowCastersExtra.push(p);
    }

    const sBeamGeo = new THREE.BoxGeometry(0.65, 0.72, totalTrackZ + 3.2);
    const sBeam = new THREE.Mesh(sBeamGeo, darkMetalMat);
    sBeam.position.set(START_X, startGateH, 0);
    dynamicTrackGroup.add(sBeam);
    disposableResources.push(sBeamGeo);

    // 5-light start signal pod (faces slightly toward camera +X/+Z)
    const podGeo = new THREE.BoxGeometry(1.1, 1.85, 7.6);
    const pod = new THREE.Mesh(podGeo, darkMetalMat);
    pod.position.set(START_X, startGateH - 0.8, 0);
    dynamicTrackGroup.add(pod);
    disposableResources.push(podGeo);

    const lampGeo = new THREE.SphereGeometry(0.42, 10, 8);
    disposableResources.push(lampGeo);
    for (let i = 0; i < 5; i++) {
      const lMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
      const lamp = new THREE.Mesh(lampGeo, lMat);
      lamp.position.set(START_X + 0.56, startGateH - 0.8, -2.6 + i * 1.3);
      dynamicTrackGroup.add(lamp);
      startRedLights.push({ mesh: lamp, mat: lMat });
      disposableResources.push(lMat);
    }
    for (const side of [-3.4, 3.4]) {
      const gMat = new THREE.MeshBasicMaterial({ color: 0x1e293b });
      const gLamp = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), gMat);
      gLamp.position.set(START_X + 0.56, startGateH - 0.8, side);
      dynamicTrackGroup.add(gLamp);
      startGreenLights.push({ mesh: gLamp, mat: gMat });
      disposableResources.push(gLamp.geometry, gMat);
    }

    // 5. Tall Arched Checkered Finish Gate with pulsing LED lights & "FINISH" banner
    const finStripGeo = new THREE.PlaneGeometry(1.9, totalTrackZ);
    const finStripMat = new THREE.MeshBasicMaterial({ map: finishStripeTex });
    const finStrip = new THREE.Mesh(finStripGeo, finStripMat);
    finStrip.rotation.x = -Math.PI / 2;
    finStrip.position.set(FINISH_X, 0.016, 0);
    dynamicTrackGroup.add(finStrip);
    disposableResources.push(finStripGeo, finStripMat);

    const finH = Math.max(8.8, Math.min(11.5, totalTrackZ * 0.3));
    const finPostGeo = new THREE.BoxGeometry(0.92, finH, 0.92);
    disposableResources.push(finPostGeo);
    for (const side of [-1, 1]) {
      const gp = new THREE.Mesh(finPostGeo, sPostMat);
      gp.position.set(FINISH_X, finH / 2, side * (totalTrackZ / 2 + 1.45));
      gp.castShadow = true;
      dynamicTrackGroup.add(gp);
      shadowCastersExtra.push(gp);
    }

    const finBannerGeo = new THREE.BoxGeometry(1.15, 2.55, totalTrackZ + 3.6);
    const finBannerMat = new THREE.MeshStandardMaterial({ map: finishBannerTex, roughness: 0.42 });
    const finBanner = new THREE.Mesh(finBannerGeo, finBannerMat);
    finBanner.position.set(FINISH_X, finH + 0.4, 0);
    finBanner.castShadow = true;
    dynamicTrackGroup.add(finBanner);
    disposableResources.push(finBannerGeo, finBannerMat);

    // Pulsing LED strip dots along the finish arch
    const ledGeo = new THREE.BoxGeometry(0.22, 0.34, 0.34);
    disposableResources.push(ledGeo);
    for (let z = -totalTrackZ / 2; z <= totalTrackZ / 2; z += 4.2) {
      const lMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
      const led = new THREE.Mesh(ledGeo, lMat);
      led.position.set(FINISH_X - 0.62, finH - 0.72, z);
      dynamicTrackGroup.add(led);
      finishLeds.push({ mat: lMat, phase: z * 0.28 });
      disposableResources.push(lMat);
    }

    // Large fluttering checkered flags atop finish pillars
    const flagPoleGeo = new THREE.CylinderGeometry(0.1, 0.1, 4.2, 6);
    const flagClothGeo = new THREE.PlaneGeometry(3.2, 1.9);
    const checkFlagMat = new THREE.MeshBasicMaterial({
      map: finishStripeTex,
      side: THREE.DoubleSide,
    });
    disposableResources.push(flagPoleGeo, flagClothGeo, checkFlagMat);
    for (const side of [-1, 1]) {
      const pole = new THREE.Mesh(flagPoleGeo, darkMetalMat);
      pole.position.set(FINISH_X, finH + 3.5, side * (totalTrackZ / 2 + 1.45));
      dynamicTrackGroup.add(pole);

      const cloth = new THREE.Mesh(flagClothGeo, checkFlagMat);
      cloth.position.set(FINISH_X - 1.65, finH + 4.4, side * (totalTrackZ / 2 + 1.45));
      dynamicTrackGroup.add(cloth);
      flutteringFlags.push({ mesh: cloth, phase: side });
    }

    // 6. Trackside Pit Tents, Tire Stacks, Flagpoles, Balloons & Floodlight Towers
    const northZ = -totalTrackZ / 2 - 2.9;
    const southZ = totalTrackZ / 2 + 3.1;

    // Pit tents along far side edge
    const tentColors = ['#ef4444', '#2563eb', '#f59e0b', '#10b981'];
    const tentRoofGeo = new THREE.ConeGeometry(2.6, 1.6, 4);
    tentRoofGeo.rotateY(Math.PI / 4);
    const tentLegGeo = new THREE.CylinderGeometry(0.08, 0.08, 2.2, 5);
    disposableResources.push(tentRoofGeo, tentLegGeo);
    for (let i = 0; i < 4; i++) {
      const tx = -28 + i * 18;
      const tMat = new THREE.MeshLambertMaterial({ color: tentColors[i] });
      const roof = new THREE.Mesh(tentRoofGeo, tMat);
      roof.position.set(tx, 3.0, northZ - 0.5);
      propsGroup.add(roof);
      disposableResources.push(tMat);
      for (const lx of [-1.4, 1.4]) {
        const leg = new THREE.Mesh(tentLegGeo, darkMetalMat);
        leg.position.set(tx + lx, 1.1, northZ - 0.5);
        propsGroup.add(leg);
      }
    }

    // Stacked red/white/black tire barriers
    const tireStackGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.36, 10);
    const tireMats = [
      new THREE.MeshLambertMaterial({ color: 0x1e293b }),
      new THREE.MeshLambertMaterial({ color: 0xef4444 }),
      new THREE.MeshLambertMaterial({ color: 0xf8fafc }),
    ];
    disposableResources.push(tireStackGeo, ...tireMats);
    const tireSpots = [
      [-43, southZ], [-32, southZ], [-18, southZ], [26, southZ], [34, southZ], [43, southZ],
      [-43, northZ], [43, northZ],
    ];
    for (const [sx, sz] of tireSpots) {
      for (let h = 0; h < 3; h++) {
        const t = new THREE.Mesh(tireStackGeo, tireMats[(h + Math.abs(sx)) % 3]);
        t.position.set(sx, 0.18 + h * 0.35, sz);
        propsGroup.add(t);
      }
    }

    // Tall stadium floodlight towers (North side)
    const towerPoleGeo = new THREE.CylinderGeometry(0.32, 0.55, 16, 6);
    const towerHeadGeo = new THREE.BoxGeometry(3.8, 1.5, 0.65);
    const towerLampMat = new THREE.MeshBasicMaterial({ color: 0xfffbeb });
    disposableResources.push(towerPoleGeo, towerHeadGeo, towerLampMat);
    for (const tx of [-44, 0, 44]) {
      const pole = new THREE.Mesh(towerPoleGeo, darkMetalMat);
      pole.position.set(tx, 8, northZ - 9.2);
      propsGroup.add(pole);
      const head = new THREE.Mesh(towerHeadGeo, towerLampMat);
      head.position.set(tx, 16.2, northZ - 8.7);
      head.rotation.x = 0.32;
      propsGroup.add(head);
    }

    // Tethered colorful balloon bunches at corners
    const balGeo = new THREE.SphereGeometry(0.55, 8, 7);
    const balColors = ['#ef4444', '#facc15', '#3b82f6', '#ec4899', '#22c55e'];
    const balMats = balColors.map((hex) => new THREE.MeshLambertMaterial({ color: hex }));
    disposableResources.push(balGeo, ...balMats);
    for (const [bx, bz] of [[-42, northZ - 1.5], [42, northZ - 1.5], [-42, southZ + 0.8]]) {
      for (let b = 0; b < 5; b++) {
        const bal = new THREE.Mesh(balGeo, balMats[b]);
        bal.position.set(bx + Math.cos(b * 1.2) * 0.8, 3.8 + (b % 3) * 0.65, bz + Math.sin(b * 1.2) * 0.8);
        propsGroup.add(bal);
      }
    }

    // 7. Two-Tier Grandstands on both sides (South stand ends at x=21 so finish zoom is unobstructed!)
    buildGrandstand(northStandGroup, {
      xStart: -44,
      xEnd: 44,
      zEdge: -totalTrackZ / 2 - 4.0,
      isNorth: true,
      titleTex: northStandTitleTex,
    });
    buildGrandstand(southStandGroup, {
      xStart: -44,
      xEnd: 21,
      zEdge: totalTrackZ / 2 + 4.4,
      isNorth: false,
      titleTex: southStandTitleTex,
    });

    populateSpectators(totalTrackZ);
    updateCrowd(0);
  }

  function setCameraPose(px, py, pz, lx, ly, lz) {
    camera.position.set(px, py, pz);
    camera.lookAt(lx, ly, lz);
  }

  function setCameraFov(fov) {
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }

  function setCameraFx({ closeupAmount = 0, speedNorm = 0 } = {}) {
    const c = clamp(closeupAmount, 0, 1);
    const s = clamp(speedNorm, 0, 1);
    scene.fog.near = DEFAULT_FOG_NEAR + (CLOSEUP_FOG_NEAR - DEFAULT_FOG_NEAR) * c;
    scene.fog.far = DEFAULT_FOG_FAR + (CLOSEUP_FOG_FAR - DEFAULT_FOG_FAR) * c;
    if (speedFxEl) {
      speedFxEl.style.opacity = (c * s * 0.72).toFixed(3);
    }
  }

  const tmpLabelPos = new THREE.Vector3();

  function setLeaderHighlight(leaderIndex, amount = 0) {
    const amt = clamp(amount, 0, 1);
    const instantReset = leaderIndex < 0 || amt <= 0.001;

    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      const sp = car._labelSprite;
      if (!sp || !car._baseLabelScale) continue;

      const isLeader = !instantReset && i === leaderIndex;
      const targetScale = instantReset ? 1 : isLeader ? 1 + 0.5 * amt : 1 - 0.28 * amt;
      const nextScale = instantReset
        ? 1
        : car._curLabelScale + (targetScale - car._curLabelScale) * 0.22;
      car._curLabelScale = nextScale;

      sp.scale.set(car._baseLabelScale.x * nextScale, car._baseLabelScale.y * nextScale, 1);
      sp.position.y = car._baseLabelY + (isLeader ? (nextScale - 1) * 0.45 : 0);
      sp.renderOrder = isLeader ? 3 : 0;

      if (instantReset || isLeader) {
        sp.visible = true;
        sp.material.opacity = 1;
      } else {
        // Fade & hide giant foreground non-leader labels close to the lens (reduces clutter & overdraw)
        sp.getWorldPosition(tmpLabelPos);
        const distToCam = camera.position.distanceTo(tmpLabelPos);
        const nearFade = clamp((distToCam - 7.0) / 5.5, 0, 1);
        const baseAlpha = 1 - 0.36 * amt;
        const alpha = baseAlpha * nearFade + (1 - amt) * (1 - nearFade);
        sp.material.opacity = clamp(alpha, 0, 1);
        sp.visible = sp.material.opacity > 0.06;
      }
    }

    const leaderCar = !instantReset ? cars[leaderIndex] : null;
    if (leaderCar?._labelSprite && amt > 0.05) {
      const sp = leaderCar._labelSprite;
      leaderGlowSprite.visible = true;
      sp.getWorldPosition(leaderGlowSprite.position);
      // Nudge slightly away from camera so the glowing frame always sits cleanly behind the board
      tmpCamDir.subVectors(leaderGlowSprite.position, camera.position).normalize();
      leaderGlowSprite.position.addScaledVector(tmpCamDir, 0.1);
      leaderGlowSprite.scale.set(sp.scale.x * 1.24, sp.scale.y * 1.56, 1);
      leaderGlowMat.opacity = clamp(amt * 0.96, 0, 1);
    } else {
      leaderGlowSprite.visible = false;
    }
  }

  function triggerOvertakeBanner(car) {
    if (!car) return;
    overtakeState.active = true;
    overtakeState.car = car;
    overtakeState.age = 0;
    overtakeBannerSprite.visible = true;
    overtakeBannerMat.opacity = 1;
  }

  function hideOvertakeBanner() {
    overtakeState.active = false;
    overtakeState.car = null;
    overtakeState.age = 0;
    overtakeBannerSprite.visible = false;
  }

  function getOverviewPose() {
    return { ...overviewPose };
  }

  function resetCamera() {
    setCameraFov(OVERVIEW_FOV);
    setCameraFx({ closeupAmount: 0, speedNorm: 0 });
    setLeaderHighlight(-1, 0);
    hideOvertakeBanner();
    setCameraPose(
      overviewPose.px, overviewPose.py, overviewPose.pz,
      overviewPose.lx, overviewPose.ly, overviewPose.lz
    );
  }

  function frameCamera() {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    const aspect = w / Math.max(1, h);
    camera.aspect = aspect;
    camera.fov = OVERVIEW_FOV;

    // Wider FOV & slightly higher/further vantage shows grandstands on both sides, minimal wasted grass
    const pitchRad = THREE.MathUtils.degToRad(34);
    const fovRad = THREE.MathUtils.degToRad(camera.fov);
    const tanHalfV = Math.tan(fovRad / 2);
    const tanHalfH = tanHalfV * aspect;

    const halfWidthNeeded = TRACK_LENGTH / 2 + TRACK_PAD_X + 7.5;
    const distForWidth = halfWidthNeeded / tanHalfH;

    const trackProjectedHalfH = (config.totalTrackZ / 2 + 8.0) * Math.sin(pitchRad) + 4.8;
    const distForHeight = trackProjectedHalfH / (tanHalfV * 0.88);
    const dist = clamp(Math.max(distForWidth, distForHeight), 48, 96);

    overviewPose.lx = 0;
    overviewPose.ly = 2.6;
    overviewPose.lz = 1.8;
    overviewPose.px = 0;
    overviewPose.py = overviewPose.ly + dist * Math.sin(pitchRad);
    overviewPose.pz = overviewPose.lz + dist * Math.cos(pitchRad);

    resetCamera();
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }

  function rebuild(students) {
    disposeDynamic();
    clearGroup(carsGroup);
    clearParticles();
    cars.length = 0;

    buildTrackAndStadium(students.length);
    students.forEach((student, idx) => {
      const laneZ = -config.totalTrackZ / 2 + config.laneWidth * (idx + 0.5);
      const startX = START_X - config.carScale * 1.65;
      const car = buildRaceCar({
        student,
        laneIndex: idx,
        laneZ,
        laneWidth: config.laneWidth,
        carScale: config.carScale,
        startX,
        finishX: FINISH_X,
        wheelRadius: WHEEL_RADIUS,
        carAssets,
        disposableResources,
      });
      const labelSprite = car.root.children.find((c) => c.isSprite) ?? null;
      if (labelSprite) {
        car._labelSprite = labelSprite;
        car._baseLabelScale = { x: labelSprite.scale.x, y: labelSprite.scale.y };
        car._baseLabelY = labelSprite.position.y;
        car._curLabelScale = 1;
      }
      carsGroup.add(car.root);
      cars.push(car);
    });
    hideOvertakeBanner();
    leaderGlowSprite.visible = false;
    frameCamera();
  }

  function setParallax(offsetX) {
    for (const layer of parallaxLayers) {
      layer.group.position.x = layer.baseX - offsetX * layer.factor;
    }
  }

  // Passive state detection keeps race.js untouched while driving lights & crowd reaction
  let envTime = 0;
  let lastLeadX = -Infinity;
  let countdownActiveElapsed = 0;

  function updateStartLights(dt) {
    const countdownEl = typeof document !== 'undefined' ? document.getElementById('countdown') : null;
    const winnerEl = typeof document !== 'undefined' ? document.getElementById('winner-overlay') : null;
    const counting = Boolean(countdownEl && !countdownEl.hidden);
    const won = Boolean(winnerEl && !winnerEl.hidden);

    let maxCarX = -Infinity;
    for (const c of cars) {
      const cx = c.getX();
      if (cx > maxCarX) maxCarX = cx;
    }
    const racingNow = !counting && !won && maxCarX > START_X - 0.5 && maxCarX > lastLeadX + 0.002;
    lastLeadX = maxCarX;

    crowdExcitement = won ? 2 : racingNow ? 1 : 0;

    if (counting) {
      countdownActiveElapsed += dt;
      // 3-2-1 takes ~2.34s; extinguish the 5 red lamps progressively (5 -> 4 -> 3 -> 2 -> 1 -> 0)
      const litCount = Math.max(0, 5 - Math.floor((countdownActiveElapsed / 2.34) * 5));
      for (let i = 0; i < startRedLights.length; i++) {
        startRedLights[i].mat.color.setHex(i < litCount ? 0xef4444 : 0x1e293b);
      }
      for (const gl of startGreenLights) gl.mat.color.setHex(0x1e293b);
    } else if (racingNow || won) {
      countdownActiveElapsed = 0;
      for (const rl of startRedLights) rl.mat.color.setHex(0x1e293b);
      for (const gl of startGreenLights) gl.mat.color.setHex(0x22c55e);
    } else {
      countdownActiveElapsed = 0;
      for (const rl of startRedLights) rl.mat.color.setHex(0xef4444);
      for (const gl of startGreenLights) gl.mat.color.setHex(0x1e293b);
    }
  }

  function updateEnvironment(dt) {
    envTime += dt;
    updateStartLights(dt);
    updateCrowd(dt);

    // Drift clouds
    for (const c of clouds) {
      c.group.position.x += c.speed * dt;
      if (c.group.position.x > 118) c.group.position.x = -118;
    }

    if (skyExtraCloudsGroup.visible) {
      for (const c of skyExtraClouds) {
        c.group.position.x += c.speed * dt;
        if (c.group.position.x > 118) c.group.position.x = -118;
      }
    }

    // Drift hot-air balloons
    for (const b of hotAirBalloons) {
      b.group.position.x += b.speed * dt;
      b.group.position.y = b.baseY + Math.sin(envTime * 0.8 + b.phase) * 1.1;
      if (b.group.position.x > 112) b.group.position.x = -112;
    }

    // Flapping birds
    if (birdsGroup && birdsGroup.visible) {
      for (const bird of birds) {
        bird.group.position.x += bird.speed * dt;
        if (bird.group.position.x > 105) bird.group.position.x = -105;
        const flap = Math.sin(envTime * 11 + bird.phase) * 0.55;
        bird.leftW.rotation.z = flap;
        bird.rightW.rotation.z = -flap;
      }
    }

    // Fluttering finish checkered flags
    for (const f of flutteringFlags) {
      f.mesh.rotation.y = Math.sin(envTime * 6 + f.phase) * 0.22;
    }

    // Pulsing LED dots on finish arch
    for (const led of finishLeds) {
      const pulse = Math.sin(envTime * 8 + led.phase);
      led.mat.color.setHex(pulse > 0 ? 0xfde047 : 0xef4444);
    }

    // Pop-in, float up, and fade out "VƯỢT LÊN!" overtake banner
    if (overtakeState.active && overtakeState.car) {
      overtakeState.age += dt;
      const p = overtakeState.age / overtakeState.duration;
      if (p >= 1) {
        hideOvertakeBanner();
      } else {
        const s = config.carScale;
        const pop = p < 0.14 ? 0.4 + 0.72 * (p / 0.14) : 1.0 + Math.max(0, 0.12 * (1 - (p - 0.14) / 0.16));
        const liftY = (p * 1.45 + 2.7) * s + 1.05;
        const alpha = p > 0.65 ? clamp(1 - (p - 0.65) / 0.35, 0, 1) : 1;
        overtakeBannerSprite.position.set(overtakeState.car.getX(), liftY, overtakeState.car.laneZ);
        overtakeBannerSprite.scale.set(Math.max(2.6, 3.8 * s) * pop, Math.max(0.76, 1.12 * s) * pop, 1);
        overtakeBannerMat.opacity = alpha;
      }
    }
  }

  // === AUTO-FPS SAFEGUARD (>= 50 FPS ON SCHOOL PCs) ===
  let qualityTier = 0; // 0 = High, 1 = Medium, 2 = Performance
  let lastRenderTime = 0;
  let fpsSmooth = 60;
  let lowFpsAccum = 0;
  let benchEl = null;
  let lastBenchUpdate = 0;

  if (isBenchMode && typeof document !== 'undefined') {
    benchEl = document.createElement('div');
    benchEl.id = 'scene-bench';
    benchEl.style.cssText =
      'position:fixed;bottom:14px;left:16px;z-index:35;padding:8px 14px;border-radius:10px;background:rgba(15,23,42,0.82);color:#fde047;font:700 14px/1.3 monospace;pointer-events:none;border:1px solid rgba(255,255,255,0.28);';
    container.appendChild(benchEl);
  }

  function applyQualityTier(tier) {
    if (tier <= qualityTier) return;
    qualityTier = tier;
    if (tier === 1) {
      activeSpectatorCount = Math.min(activeSpectatorCount, 220);
      dirLight.shadow.mapSize.set(1024, 1024);
      dirLight.shadow.map?.dispose();
      dirLight.shadow.map = null;
      if (flowersMesh) flowersMesh.visible = false;
      if (birdsGroup) birdsGroup.visible = false;
    } else if (tier >= 2) {
      activeSpectatorCount = Math.min(activeSpectatorCount, 120);
      for (const m of shadowCastersExtra) m.castShadow = false;
    }
  }

  function render() {
    const now = performance.now();
    if (lastRenderTime > 0) {
      const rawDt = (now - lastRenderTime) / 1000;
      if (rawDt > 0.001 && rawDt < 0.25) {
        fpsSmooth = fpsSmooth * 0.9 + (1 / rawDt) * 0.1;
        if (fpsSmooth < 50) {
          lowFpsAccum += rawDt;
          if (lowFpsAccum > 1.5 && qualityTier < 2) {
            lowFpsAccum = 0;
            applyQualityTier(qualityTier + 1);
          }
        } else {
          lowFpsAccum = Math.max(0, lowFpsAccum - rawDt);
        }
      }
    }
    lastRenderTime = now;

    renderer.render(scene, camera);

    if (benchEl && now - lastBenchUpdate > 280) {
      lastBenchUpdate = now;
      benchEl.textContent =
        `FPS:${Math.round(fpsSmooth)} | Cars:${cars.length} | Crowd:${activeSpectatorCount}/${activeCountMax} ` +
        `| Draws:${renderer.info.render.calls} | Tris:${renderer.info.render.triangles} | Tier:${qualityTier}`;
    }
  }

  function resize() {
    frameCamera();
  }

  let isSkyMode = false;

  function setSkyMode(skyOnly) {
    isSkyMode = Boolean(skyOnly);
    const showRace = !isSkyMode;

    dynamicTrackGroup.visible = showRace;
    propsGroup.visible = showRace;
    northStandGroup.visible = showRace;
    southStandGroup.visible = showRace;
    carsGroup.visible = showRace;
    ground.visible = showRace;
    farMountainsLayer.visible = showRace;
    midHillsLayer.visible = showRace;
    nearTreesLayer.visible = showRace;
    dustMesh.visible = showRace;
    streakMesh.visible = showRace;
    crowdTorso.visible = showRace;
    crowdHead.visible = showRace;
    crowdHair.visible = showRace;
    crowdArms.visible = showRace;
    crowdFlags.visible = showRace;
    skyExtraCloudsGroup.visible = isSkyMode;

    if (isSkyMode) {
      leaderGlowSprite.visible = false;
      overtakeBannerSprite.visible = false;
      parallaxGroup.position.z = -12;
      sunSprite.position.set(-22, 19, -118);
      sunSprite.scale.set(78, 78, 1);
      skyBackdrop.position.set(0, 48, -135);
      setCameraFx({ closeupAmount: 0, speedNorm: 0 });
      setCameraFov(46);
      if (benchEl) benchEl.style.display = 'none';
    } else {
      parallaxGroup.position.z = -config.totalTrackZ / 2 - 4.2;
      sunSprite.position.set(-28, 28, -120);
      sunSprite.scale.set(66, 66, 1);
      skyBackdrop.position.set(0, 108, -135);
      if (benchEl) benchEl.style.display = '';
    }
  }

  function setSkyCamera(pitchOffset = 0, driftX = 0) {
    camera.position.set(driftX, 24, 34);
    const lookY = 23 + pitchOffset * 22;
    camera.lookAt(driftX * 0.4, lookY, -45);
  }

  function getStats() {
    return {
      carCount: cars.length,
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      activeSpectators: activeSpectatorCount,
      maxSpectators: activeCountMax,
      qualityTier,
      laneWidth: Number(config.laneWidth.toFixed(3)),
      carScale: Number(config.carScale.toFixed(3)),
      totalTrackZ: Number(config.totalTrackZ.toFixed(2)),
    };
  }

  rebuild(startStudents);

  return {
    scene,
    camera,
    renderer,
    cars,
    config,
    rebuild,
    resize,
    setParallax,
    updateEnvironment,
    spawnDust,
    spawnStreak,
    updateParticles,
    clearParticles,
    getOverviewPose,
    setCameraPose,
    setCameraFov,
    setCameraFx,
    setLeaderHighlight,
    triggerOvertakeBanner,
    setSkyMode,
    setSkyCamera,
    isSkyMode: () => isSkyMode,
    resetCamera,
    render,
    getStats,
  };
}
