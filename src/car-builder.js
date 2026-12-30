import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const SECONDARY_PALETTE = [
  '#ffffff',
  '#fde047',
  '#0f172a',
  '#38bdf8',
  '#fb923c',
  '#a3e635',
  '#f472b6',
  '#2dd4bf',
];

const HELMET_PALETTE = [
  '#ffffff',
  '#facc15',
  '#ef4444',
  '#22d3ee',
  '#f97316',
  '#e879f9',
  '#4ade80',
  '#f8fafc',
];

const RIM_PALETTE = ['#e2e8f0', '#fbbf24', '#f8fafc', '#94a3b8', '#38bdf8', '#fb7185'];

function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createSeededRng(seedStr) {
  let a = hashString(seedStr) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function colorLuminance(hex) {
  const c = new THREE.Color(hex);
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}

function pickContrastingColor(primaryHex, rng, palette = SECONDARY_PALETTE) {
  const pLum = colorLuminance(primaryHex);
  const pCol = new THREE.Color(primaryHex);
  const candidates = palette.filter((hex) => {
    const c = new THREE.Color(hex);
    const dist = Math.hypot(c.r - pCol.r, c.g - pCol.g, c.b - pCol.b);
    const lumDiff = Math.abs(colorLuminance(hex) - pLum);
    return dist > 0.48 || lumDiff > 0.28;
  });
  const pool = candidates.length > 0 ? candidates : palette;
  return pool[Math.floor(rng() * pool.length)];
}

function getCarDesign(student, laneIndex) {
  const rng = createSeededRng(`${student.name}:${laneIndex}`);
  const primaryColor = student.color || '#ef4444';
  const stripeColor = pickContrastingColor(primaryColor, rng, SECONDARY_PALETTE);
  const wingRoll = rng();
  const wingColor =
    wingRoll < 0.48 ? stripeColor : wingRoll < 0.8 ? '#1e293b' : pickContrastingColor(primaryColor, rng);
  const helmetColor = pickContrastingColor(primaryColor, rng, HELMET_PALETTE);
  const rimColor = RIM_PALETTE[Math.floor(rng() * RIM_PALETTE.length)];

  return {
    number: laneIndex + 1,
    primaryColor,
    stripeColor,
    wingColor,
    helmetColor,
    rimColor,
    pattern: Math.floor(rng() * 5), // 0: twin stripe, 1: chevron, 2: dots, 3: two-tone, 4: roundel
    bodyVariant: Math.floor(rng() * 3), // 0: long F1, 1: compact, 2: wide endurance
    noseVariant: Math.floor(rng() * 3), // 0: needle, 1: spoon, 2: stepped twin-pylon
    wingVariant: Math.floor(rng() * 4), // 0: single, 1: dual-tier, 2: tall, 3: wide swept
    accessory: rng() < 0.35 ? 0 : rng() < 0.65 ? 1 : 2, // 0: none, 1: antenna, 2: pennant flag
    flagColor: pickContrastingColor(primaryColor, rng, SECONDARY_PALETTE),
    rng,
  };
}

function createCarLiveryTexture(design) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const { primaryColor, stripeColor, pattern, number } = design;

  // Base chassis color
  ctx.fillStyle = primaryColor;
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = stripeColor;
  if (pattern === 0) {
    // Bold twin longitudinal racing stripes
    ctx.fillRect(0, 92, 256, 26);
    ctx.fillRect(0, 138, 256, 26);
    ctx.fillRect(0, 0, 256, 18);
    ctx.fillRect(0, 238, 256, 18);
  } else if (pattern === 1) {
    // Dynamic diagonal racing chevrons
    for (let x = -128; x < 384; x += 52) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 24, 0);
      ctx.lineTo(x - 18, 128);
      ctx.lineTo(x + 24, 256);
      ctx.lineTo(x, 256);
      ctx.lineTo(x - 42, 128);
      ctx.closePath();
      ctx.fill();
    }
  } else if (pattern === 2) {
    // Bold polka/halftone dots across body & sidepods
    for (let y = 24; y < 256; y += 44) {
      const offset = (Math.floor(y / 44) % 2) * 22;
      for (let x = 20 + offset; x < 256; x += 44) {
        ctx.beginPath();
        ctx.arc(x, y, 13, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (pattern === 3) {
    // Two-tone diagonal split
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(155, 0);
    ctx.lineTo(105, 256);
    ctx.lineTo(0, 256);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(0, 118, 256, 20);
  } else {
    // Championship side bands + crisp center accent
    ctx.fillRect(0, 0, 256, 36);
    ctx.fillRect(0, 220, 256, 36);
    ctx.fillRect(0, 114, 256, 28);
  }

  // Helper to paint high-contrast racing number roundel
  function drawNumberBadge(cx, cy, r, rotateRad = 0) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rotateRad);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = `900 ${Math.round(r * 1.18)}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(number), 0, 2);
    ctx.restore();
  }

  // Nose top number + both sidepod numbers
  drawNumberBadge(204, 128, 30, Math.PI / 2);
  drawNumberBadge(118, 42, 26, 0);
  drawNumberBadge(118, 214, 26, Math.PI);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createBodyPart(geo, matrix) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  geo.dispose();
  g.applyMatrix4(matrix);
  if (!g.attributes.normal) g.computeVertexNormals();

  // Planar top-down / wrap UV projection along X (length) & Z (width) for crisp livery mapping
  const pos = g.attributes.position;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    uvs[i * 2] = Math.max(0, Math.min(1, (x + 1.35) / 2.85));
    uvs[i * 2 + 1] = Math.max(0, Math.min(1, (z + 0.72) / 1.44));
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return g;
}

function paintPart(geo, matrix, colorHex, disposeInput = true) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (disposeInput) geo.dispose();
  if (matrix) g.applyMatrix4(matrix);
  if (!g.attributes.normal) g.computeVertexNormals();
  g.deleteAttribute('uv');

  const col = new THREE.Color(colorHex);
  const count = g.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

function makeMat(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz));
  m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz));
  return m;
}

function createContactShadowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(64, 32, 6, 64, 32, 58);
  grad.addColorStop(0, 'rgba(8, 12, 22, 0.56)');
  grad.addColorStop(0.65, 'rgba(8, 12, 22, 0.24)');
  grad.addColorStop(1, 'rgba(8, 12, 22, 0.0)');
  ctx.fillStyle = grad;
  ctx.scale(1, 0.54);
  ctx.beginPath();
  ctx.arc(64, 59, 58, 0, Math.PI * 2);
  ctx.fill();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createNameBoardSprite(shortName, carNumber, accentColor) {
  const canvas = document.createElement('canvas');
  canvas.width = 336;
  canvas.height = 78;
  const ctx = canvas.getContext('2d');

  // Crisp high-contrast signboard
  ctx.beginPath();
  ctx.roundRect(4, 4, canvas.width - 8, canvas.height - 8, 18);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = accentColor;
  ctx.stroke();

  // Small colored number pill on the left
  ctx.beginPath();
  ctx.roundRect(12, 12, 58, 54, 12);
  ctx.fillStyle = accentColor;
  ctx.fill();

  const numTextColor = colorLuminance(accentColor) > 0.55 ? '#0f172a' : '#ffffff';
  ctx.fillStyle = numTextColor;
  ctx.font = '900 30px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(carNumber), 41, 41);

  // Student short name
  ctx.fillStyle = '#0f172a';
  ctx.font = '800 33px "Segoe UI", "Be Vietnam Pro", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(shortName, 200, 41, 240);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: true,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.renderOrder = 6;
  return { sprite, texture: tex, material: mat };
}

function buildAxleGeometry(wheelRadius, width, halfTrackZ, rimColor) {
  const parts = [];
  for (const side of [-1, 1]) {
    const z = side * halfTrackZ;
    // Wide rubber tire
    const tireGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, width, 14);
    tireGeo.rotateX(Math.PI / 2);
    parts.push(paintPart(tireGeo, makeMat(0, 0, z), '#181c24'));

    // Inner bright metallic rim
    const rimGeo = new THREE.CylinderGeometry(wheelRadius * 0.62, wheelRadius * 0.62, width + 0.02, 10);
    rimGeo.rotateX(Math.PI / 2);
    parts.push(paintPart(rimGeo, makeMat(0, 0, z), rimColor));

    // Contrasting hub & twin spokes so rotation is clearly visible from afar
    parts.push(
      paintPart(
        new THREE.BoxGeometry(wheelRadius * 1.12, wheelRadius * 0.22, width + 0.04),
        makeMat(0, 0, z),
        '#0f172a'
      )
    );
    parts.push(
      paintPart(
        new THREE.BoxGeometry(wheelRadius * 0.22, wheelRadius * 1.12, width + 0.04),
        makeMat(0, 0, z),
        '#0f172a'
      )
    );
  }
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

export function createCarAssets() {
  const shadowTex = createContactShadowTexture();
  const shadowGeo = new THREE.PlaneGeometry(3.25, 1.55);
  shadowGeo.rotateX(-Math.PI / 2);

  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
  });

  const detailMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.38,
    metalness: 0.22,
  });

  const wheelMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.55,
    metalness: 0.25,
  });

  const flameMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.92,
  });

  // Shared exhaust flame geometry (twin orange-yellow cones pointing backward -X)
  const flameParts = [];
  for (const side of [-0.14, 0.14]) {
    const outer = new THREE.ConeGeometry(0.085, 0.48, 6);
    outer.rotateZ(Math.PI / 2);
    flameParts.push(paintPart(outer, makeMat(-0.24, 0, side), '#f97316'));
    const inner = new THREE.ConeGeometry(0.048, 0.3, 6);
    inner.rotateZ(Math.PI / 2);
    flameParts.push(paintPart(inner, makeMat(-0.15, 0, side), '#fef08a'));
  }
  const flameGeo = mergeGeometries(flameParts, false);
  for (const p of flameParts) p.dispose();

  return { shadowTex, shadowGeo, shadowMat, detailMat, wheelMat, flameMat, flameGeo };
}

export function buildRaceCar({
  student,
  laneIndex,
  laneZ,
  laneWidth,
  carScale,
  startX,
  finishX,
  wheelRadius,
  carAssets,
  disposableResources,
}) {
  const design = getCarDesign(student, laneIndex);
  const { bodyVariant, noseVariant, wingVariant, accessory } = design;

  // Body proportions per variant
  const bodyLen = bodyVariant === 0 ? 1.08 : bodyVariant === 1 ? 0.92 : 1.0;
  const sideW = bodyVariant === 2 ? 1.24 : bodyVariant === 1 ? 0.94 : 1.06;
  const frontX = 0.88 * bodyLen;
  const rearX = -0.82 * bodyLen;
  const halfTrackZ = 0.58 * sideW;

  const root = new THREE.Group();
  root.position.set(startX, 0, laneZ);

  // Soft contact shadow directly under car
  const shadow = new THREE.Mesh(carAssets.shadowGeo, carAssets.shadowMat);
  shadow.position.set(-0.02 * carScale, 0.018, 0);
  shadow.scale.set(carScale * bodyLen * 1.04, 1, carScale * sideW * 1.05);
  root.add(shadow);

  const scaleGroup = new THREE.Group();
  scaleGroup.scale.setScalar(carScale);
  root.add(scaleGroup);

  // Chassis group tilts gently on acceleration/deceleration
  const chassisGroup = new THREE.Group();
  scaleGroup.add(chassisGroup);

  // === 1. MERGED LIVERY BODY MESH ===
  const bodyParts = [];
  // Central monocoque tub
  bodyParts.push(
    createBodyPart(new THREE.BoxGeometry(1.75 * bodyLen, 0.34, 0.54 * sideW), makeMat(-0.05, 0.34, 0))
  );
  // Sculpted left & right sidepods
  for (const side of [-1, 1]) {
    bodyParts.push(
      createBodyPart(
        new THREE.BoxGeometry(1.12 * bodyLen, 0.28, 0.29 * sideW),
        makeMat(-0.18, 0.3, side * 0.38 * sideW)
      )
    );
    // Angled sidepod inlet taper
    bodyParts.push(
      createBodyPart(
        new THREE.BoxGeometry(0.45 * bodyLen, 0.22, 0.24 * sideW),
        makeMat(0.42 * bodyLen, 0.28, side * 0.35 * sideW, 0, side * -0.18, -0.08)
      )
    );
  }
  // Raised engine cover spine behind driver
  bodyParts.push(
    createBodyPart(
      new THREE.BoxGeometry(0.88 * bodyLen, 0.34, 0.34 * sideW),
      makeMat(-0.46 * bodyLen, 0.56, 0, 0, 0, -0.12)
    )
  );
  // Shark fin on long F1 variant
  if (bodyVariant === 0) {
    bodyParts.push(
      createBodyPart(
        new THREE.BoxGeometry(0.68, 0.26, 0.06),
        makeMat(-0.62, 0.72, 0, 0, 0, -0.08)
      )
    );
  }

  // Nose cone (3 distinct variants)
  if (noseVariant === 0) {
    // Pointed needle nose
    const cone = new THREE.ConeGeometry(0.24, 0.92, 6);
    cone.rotateZ(-Math.PI / 2);
    bodyParts.push(createBodyPart(cone, makeMat(frontX + 0.2, 0.31, 0, 0, 0, -0.07)));
  } else if (noseVariant === 1) {
    // Wide low spoon nose
    bodyParts.push(
      createBodyPart(
        new THREE.BoxGeometry(0.82, 0.2, 0.44 * sideW),
        makeMat(frontX + 0.14, 0.28, 0, 0, 0, -0.09)
      )
    );
    bodyParts.push(
      createBodyPart(new THREE.BoxGeometry(0.28, 0.14, 0.36 * sideW), makeMat(frontX + 0.56, 0.22, 0))
    );
  } else {
    // Stepped twin-pylon aero nose
    bodyParts.push(
      createBodyPart(
        new THREE.BoxGeometry(0.66, 0.25, 0.34 * sideW),
        makeMat(frontX + 0.08, 0.35, 0, 0, 0, -0.04)
      )
    );
    bodyParts.push(
      createBodyPart(
        new THREE.BoxGeometry(0.36, 0.16, 0.26 * sideW),
        makeMat(frontX + 0.46, 0.25, 0, 0, 0, -0.1)
      )
    );
  }

  const bodyGeo = mergeGeometries(bodyParts, false);
  for (const p of bodyParts) p.dispose();
  const liveryTex = createCarLiveryTexture(design);
  const bodyMat = new THREE.MeshStandardMaterial({
    map: liveryTex,
    roughness: 0.36,
    metalness: 0.18,
  });
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  chassisGroup.add(bodyMesh);
  disposableResources.push(bodyGeo, liveryTex, bodyMat);

  // === 2. MERGED HIGH-DETAIL PARTS (wings, halo, helmet, exhaust, nitro tank, suspension, accessories) ===
  const dParts = [];
  const darkCarbon = '#111827';
  const metal = '#94a3b8';

  // Carbon floor & rear diffuser
  dParts.push(
    paintPart(new THREE.BoxGeometry(1.96 * bodyLen, 0.07, 0.88 * sideW), makeMat(-0.08, 0.15, 0), darkCarbon)
  );

  // Front wing + endplates (styled per nose variant)
  const fwWidth = (noseVariant === 1 ? 1.38 : 1.28) * sideW;
  const fwX = frontX + 0.56;
  dParts.push(paintPart(new THREE.BoxGeometry(0.34, 0.055, fwWidth), makeMat(fwX, 0.13, 0), design.wingColor));
  dParts.push(
    paintPart(
      new THREE.BoxGeometry(0.22, 0.045, fwWidth * 0.96),
      makeMat(fwX - 0.06, 0.19, 0, 0, 0, 0.18),
      design.stripeColor
    )
  );
  for (const side of [-1, 1]) {
    dParts.push(
      paintPart(
        new THREE.BoxGeometry(0.42, 0.22, 0.05),
        makeMat(fwX, 0.19, side * (fwWidth / 2)),
        design.wingColor
      )
    );
  }

  // Front & rear suspension wishbones
  for (const ax of [frontX * 0.92, rearX * 0.98]) {
    dParts.push(
      paintPart(
        new THREE.BoxGeometry(0.08, 0.05, halfTrackZ * 1.92),
        makeMat(ax, wheelRadius, 0),
        darkCarbon
      )
    );
  }

  // Cockpit seat, round driver helmet + glossy visor
  const cockpitX = 0.06;
  dParts.push(
    paintPart(new THREE.BoxGeometry(0.56, 0.12, 0.4), makeMat(cockpitX - 0.06, 0.48, 0), darkCarbon)
  );
  dParts.push(
    paintPart(
      new THREE.BoxGeometry(0.12, 0.36, 0.36),
      makeMat(cockpitX - 0.28, 0.6, 0, 0, 0, -0.25),
      '#334155'
    )
  );
  // Helmet
  dParts.push(
    paintPart(new THREE.SphereGeometry(0.185, 10, 8), makeMat(cockpitX - 0.06, 0.72, 0), design.helmetColor)
  );
  // Visor
  dParts.push(
    paintPart(
      new THREE.BoxGeometry(0.14, 0.085, 0.28),
      makeMat(cockpitX + 0.08, 0.74, 0),
      '#0f172a'
    )
  );

  // Protective Halo cockpit bar (center pillar + sweeping hoop)
  dParts.push(
    paintPart(
      new THREE.BoxGeometry(0.06, 0.24, 0.06),
      makeMat(cockpitX + 0.34, 0.64, 0, 0, 0, -0.35),
      darkCarbon
    )
  );
  const haloRing = new THREE.TorusGeometry(0.24, 0.032, 6, 12, Math.PI * 1.15);
  haloRing.rotateX(Math.PI / 2);
  haloRing.rotateZ(Math.PI * 0.42);
  dParts.push(paintPart(haloRing, makeMat(cockpitX + 0.12, 0.76, 0, 0, 0, 0.06), darkCarbon));

  // Air intake roll hoop behind helmet
  dParts.push(
    paintPart(new THREE.BoxGeometry(0.24, 0.24, 0.22), makeMat(-0.34, 0.79, 0), design.stripeColor)
  );

  // Rear Wing (4 distinct variants)
  const rwX = rearX - 0.28;
  const wingH = wingVariant === 2 ? 1.16 : wingVariant === 1 ? 1.02 : 0.96;
  const wingW = wingVariant === 3 ? 1.48 * sideW : wingVariant === 1 ? 1.24 * sideW : 1.18 * sideW;
  const endplateH = wingVariant === 2 ? 0.56 : 0.42;

  // Rear wing support pylons
  for (const side of [-0.18, 0.18]) {
    dParts.push(
      paintPart(
        new THREE.BoxGeometry(0.16, wingH - 0.42, 0.05),
        makeMat(rwX + 0.04, 0.42 + (wingH - 0.42) / 2, side),
        darkCarbon
      )
    );
  }
  // Main rear wing plane
  dParts.push(
    paintPart(
      new THREE.BoxGeometry(0.32, 0.065, wingW),
      makeMat(rwX, wingH, 0, 0, 0, 0.14),
      design.wingColor
    )
  );
  // Biplane upper flap on variant 1 (and trim on variant 3)
  if (wingVariant === 1) {
    dParts.push(
      paintPart(
        new THREE.BoxGeometry(0.24, 0.055, wingW),
        makeMat(rwX - 0.06, wingH + 0.18, 0, 0, 0, 0.26),
        design.stripeColor
      )
    );
  }
  // Wing endplates
  for (const side of [-1, 1]) {
    dParts.push(
      paintPart(
        new THREE.BoxGeometry(wingVariant === 3 ? 0.52 : 0.4, endplateH, 0.055),
        makeMat(rwX, wingH - 0.04, side * (wingW / 2)),
        wingVariant === 3 ? design.stripeColor : design.wingColor
      )
    );
  }

  // Dual exhaust pipes + glowing red rear tail light + cylindrical nitro/air tank (bình khí)
  for (const side of [-0.14, 0.14]) {
    const ex = new THREE.CylinderGeometry(0.055, 0.065, 0.26, 8);
    ex.rotateZ(Math.PI / 2);
    dParts.push(paintPart(ex, makeMat(rearX - 0.22, 0.34, side), metal));
  }
  dParts.push(paintPart(new THREE.BoxGeometry(0.08, 0.14, 0.24), makeMat(rearX - 0.24, 0.22, 0), '#ef4444'));
  // Side-mounted nitro / air cylinder tank
  const tank = new THREE.CylinderGeometry(0.085, 0.085, 0.44, 8);
  tank.rotateZ(Math.PI / 2);
  dParts.push(paintPart(tank, makeMat(-0.56, 0.52, 0.28 * sideW), '#0ea5e9'));
  dParts.push(paintPart(new THREE.SphereGeometry(0.084, 8, 6), makeMat(-0.34, 0.52, 0.28 * sideW), '#e2e8f0'));

  // Optional antenna or mini team pennant flag
  if (accessory === 1) {
    dParts.push(paintPart(new THREE.CylinderGeometry(0.015, 0.022, 0.85, 5), makeMat(-0.35, 1.18, -0.06), '#cbd5e1'));
    dParts.push(paintPart(new THREE.SphereGeometry(0.042, 6, 5), makeMat(-0.35, 1.62, -0.06), '#ef4444'));
  } else if (accessory === 2) {
    dParts.push(paintPart(new THREE.CylinderGeometry(0.018, 0.024, 0.92, 5), makeMat(-0.4, 1.2, 0.06), '#e2e8f0'));
    const flag = new THREE.BoxGeometry(0.42, 0.22, 0.03);
    dParts.push(paintPart(flag, makeMat(-0.62, 1.54, 0.06), design.flagColor));
  }

  // Thin vertical strut holding rear name board cleanly behind rear wing
  dParts.push(
    paintPart(
      new THREE.CylinderGeometry(0.02, 0.02, 0.72, 5),
      makeMat(rwX - 0.14, wingH + 0.34, 0),
      '#475569'
    )
  );

  const detailsGeo = mergeGeometries(dParts, false);
  for (const p of dParts) p.dispose();
  const detailsMesh = new THREE.Mesh(detailsGeo, carAssets.detailMat);
  detailsMesh.castShadow = true;
  detailsMesh.receiveShadow = true;
  chassisGroup.add(detailsMesh);
  disposableResources.push(detailsGeo);

  // === 3. LARGE SPINNING WHEELS (front & rear merged axles) ===
  const frontWheelR = wheelRadius * 1.02;
  const rearWheelR = wheelRadius * 1.18;
  const frontAxleGeo = buildAxleGeometry(frontWheelR, 0.24, halfTrackZ, design.rimColor);
  const rearAxleGeo = buildAxleGeometry(rearWheelR, 0.31, halfTrackZ + 0.03, design.rimColor);
  const frontAxle = new THREE.Mesh(frontAxleGeo, carAssets.wheelMat);
  const rearAxle = new THREE.Mesh(rearAxleGeo, carAssets.wheelMat);
  frontAxle.position.set(frontX * 0.92, frontWheelR, 0);
  rearAxle.position.set(rearX * 0.98, rearWheelR, 0);
  frontAxle.castShadow = true;
  rearAxle.castShadow = true;
  scaleGroup.add(frontAxle, rearAxle);
  disposableResources.push(frontAxleGeo, rearAxleGeo);

  // === 4. EXHAUST FLAME (visible when accelerating/moving) ===
  const flameMesh = new THREE.Mesh(carAssets.flameGeo, carAssets.flameMat);
  flameMesh.position.set(rearX - 0.34, 0.34, 0);
  flameMesh.visible = false;
  chassisGroup.add(flameMesh);

  // === 5. REAR-MOUNTED NAME BOARD (above & behind wing, never covers car body) ===
  const { sprite, texture, material } = createNameBoardSprite(
    student.shortName,
    design.number,
    design.primaryColor
  );
  disposableResources.push(texture, material);
  const labelW = Math.max(1.95, Math.min(3.35, laneWidth * 2.55));
  const labelH = labelW * (78 / 336);
  const staggerY = (laneIndex % 2) * 0.22 * carScale;
  sprite.scale.set(labelW, labelH, 1);
  sprite.position.set((rwX - 0.14) * carScale, (wingH + 0.62) * carScale + labelH * 0.52 + staggerY, 0);
  root.add(sprite);

  // Dynamic motion state
  let prevX = startX;
  let velocity = 0;
  let smoothAccel = 0;
  let smoothPitch = 0;
  let phaseTime = design.rng() * Math.PI * 2;
  let lastMoveTime = 0;

  function updateVisuals(dt) {
    phaseTime += dt;
    const isMoving = velocity > 1.8 && dt > 0;
    if (isMoving) {
      // Subtle nose lift on launch/surge + slight dip under braking
      const targetPitch = Math.max(-0.075, Math.min(0.09, smoothAccel * 0.008));
      smoothPitch += (targetPitch - smoothPitch) * Math.min(1, dt * 10);
      chassisGroup.rotation.z = smoothPitch;
      chassisGroup.position.y = Math.sin(phaseTime * 28) * 0.012;

      flameMesh.visible = true;
      const flare = 0.65 + Math.min(1.45, velocity / 14) + Math.max(0, smoothAccel * 0.06);
      const flicker = 0.8 + 0.4 * Math.abs(Math.sin(phaseTime * 42));
      flameMesh.scale.set(flare * flicker, 0.85 + 0.25 * flicker, 0.85 + 0.25 * flicker);
    } else {
      smoothPitch *= 0.86;
      chassisGroup.rotation.z = smoothPitch;
      chassisGroup.position.y = 0;
      flameMesh.visible = false;
    }
  }

  return {
    student,
    laneIndex,
    laneZ,
    startX,
    finishX: finishX - carScale * 1.15,
    root,
    wheels: [frontAxle, rearAxle],
    design,
    setX(x) {
      const now = performance.now();
      const dt = lastMoveTime ? Math.max(0.008, Math.min(0.05, (now - lastMoveTime) / 1000)) : 0.016;
      lastMoveTime = now;
      const nextVel = (x - prevX) / dt;
      const instAccel = (nextVel - velocity) / dt;
      velocity = nextVel;
      smoothAccel = smoothAccel * 0.8 + instAccel * 0.2;
      prevX = x;
      root.position.x = x;
      updateVisuals(dt);
    },
    getX() {
      return root.position.x;
    },
    spinWheels(deltaRad) {
      frontAxle.rotation.z -= deltaRad;
      rearAxle.rotation.z -= deltaRad;
    },
    reset() {
      prevX = startX;
      velocity = 0;
      smoothAccel = 0;
      smoothPitch = 0;
      lastMoveTime = 0;
      chassisGroup.rotation.z = 0;
      chassisGroup.position.y = 0;
      flameMesh.visible = false;
      root.position.x = startX;
    },
  };
}
