// === CẤU HÌNH THỜI GIAN & ÂM THANH CHUYỂN CẢNH (chỉnh trực tiếp tại đây) ===
export const TRANSITION_CONFIG = {
  pitchUpSec: 1.15, // Thời gian camera đua ngước lên trời (~1.2s)
  cloudCloseSec: 0.78, // Thời gian mây bay vào che kín màn hình (~0.8s)
  cloudOpenSec: 0.96, // Thời gian mây tách ra hai bên & trôi xuống (~1.0s)
  pitchDownSec: 0.88, // Thời gian camera trời cúi xuống lao qua mây
  landSec: 0.96, // Thời gian camera đua hạ xuống sân đua có đệm nhẹ
  rowStaggerMs: 60, // Độ trễ xuất hiện từng hàng ô chữ (ms)
  soundVolume: 0.16, // Âm lượng tổng hiệu ứng chuyển cảnh (Web Audio API)
};

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutBackSoft(t) {
  const c1 = 0.85;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function prefersReducedMotion() {
  return Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

// Generate one shared fluffy cloud PNG data URL, reused across all pooled cloud elements
function createCloudSpriteUrl() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 512, 256);

  const puffs = [
    { x: 132, y: 158, r: 78, a: 0.9 },
    { x: 204, y: 118, r: 92, a: 0.96 },
    { x: 298, y: 108, r: 104, a: 0.98 },
    { x: 382, y: 148, r: 84, a: 0.92 },
    { x: 256, y: 162, r: 98, a: 0.96 },
    { x: 170, y: 168, r: 68, a: 0.88 },
    { x: 342, y: 168, r: 72, a: 0.88 },
  ];

  for (const p of puffs) {
    const grad = ctx.createRadialGradient(p.x, p.y - p.r * 0.22, p.r * 0.14, p.x, p.y, p.r);
    grad.addColorStop(0.0, `rgba(255, 255, 255, ${p.a})`);
    grad.addColorStop(0.68, `rgba(255, 247, 237, ${p.a * 0.92})`);
    grad.addColorStop(1.0, 'rgba(254, 215, 170, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
  return canvas.toDataURL('image/png');
}

function createTransitionAudio() {
  let ctx = null;
  let noiseBuffer = null;
  let activeNodes = [];

  function ensureContext() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    }
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
      return ctx;
    } catch {
      return null;
    }
  }

  function getNoiseBuffer(c) {
    if (noiseBuffer) return noiseBuffer;
    const len = Math.floor(c.sampleRate * 2.0);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    noiseBuffer = buf;
    return buf;
  }

  function track(node) {
    activeNodes.push(node);
    if (activeNodes.length > 24) activeNodes = activeNodes.slice(-24);
  }

  function stopAll() {
    for (const n of activeNodes) {
      try {
        n.stop?.();
      } catch {
        // Node already ended
      }
      try {
        n.disconnect?.();
      } catch {
        // Already disconnected
      }
    }
    activeNodes = [];
  }

  function playWhoosh(direction = 'up', durationSec = 1.0) {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = getNoiseBuffer(c);
    src.loop = true;

    const filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(1.6, now);
    const startF = direction === 'up' ? 180 : 960;
    const endF = direction === 'up' ? 960 : 180;
    filter.frequency.setValueAtTime(startF, now);
    filter.frequency.exponentialRampToValueAtTime(endF, now + durationSec);

    const gain = c.createGain();
    const vol = TRANSITION_CONFIG.soundVolume * 0.72;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + durationSec * 0.35);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    src.connect(filter).connect(gain).connect(c.destination);
    src.start(now);
    src.stop(now + durationSec + 0.04);
    track(src);
  }

  function playCloudWind(durationSec = 1.7) {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = getNoiseBuffer(c);
    src.loop = true;

    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.linearRampToValueAtTime(680, now + durationSec * 0.48);
    filter.frequency.linearRampToValueAtTime(280, now + durationSec);

    const gain = c.createGain();
    const vol = TRANSITION_CONFIG.soundVolume * 0.9;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + durationSec * 0.44);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    src.connect(filter).connect(gain).connect(c.destination);
    src.start(now);
    src.stop(now + durationSec + 0.05);
    track(src);
  }

  function playRowTing(rowIndex = 0) {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660 + rowIndex * 68, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(TRANSITION_CONFIG.soundVolume * 0.34, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    osc.connect(gain).connect(c.destination);
    osc.start(now);
    osc.stop(now + 0.25);
    track(osc);
  }

  function playLandThudAndCheer() {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;

    // Soft cushioned landing thud
    const osc = c.createOscillator();
    const gThud = c.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.19);
    gThud.gain.setValueAtTime(0.0001, now);
    gThud.gain.exponentialRampToValueAtTime(TRANSITION_CONFIG.soundVolume * 0.95, now + 0.015);
    gThud.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
    osc.connect(gThud).connect(c.destination);
    osc.start(now);
    osc.stop(now + 0.26);
    track(osc);

    // Brief warm stadium cheer swell
    const cheer = c.createBufferSource();
    cheer.buffer = getNoiseBuffer(c);
    cheer.loop = true;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(680, now);
    bp.Q.setValueAtTime(0.85, now);
    const gCheer = c.createGain();
    gCheer.gain.setValueAtTime(0.0001, now);
    gCheer.gain.exponentialRampToValueAtTime(TRANSITION_CONFIG.soundVolume * 0.42, now + 0.18);
    gCheer.gain.exponentialRampToValueAtTime(0.0001, now + 0.85);
    cheer.connect(bp).connect(gCheer).connect(c.destination);
    cheer.start(now);
    cheer.stop(now + 0.9);
    track(cheer);
  }

  return { playWhoosh, playCloudWind, playRowTing, playLandThudAndCheer, stopAll };
}

// Reusable pool of 12 large cloud sprites + white fog layer for smooth 60 FPS transitions
function createCloudVeil(mountEl) {
  const root = document.createElement('div');
  root.id = 'cloud-veil';
  root.setAttribute('aria-hidden', 'true');
  root.style.cssText = [
    'position:fixed',
    'inset:0',
    'z-index:22',
    'pointer-events:none',
    'overflow:hidden',
    'display:none',
  ].join(';');

  const fog = document.createElement('div');
  fog.style.cssText = [
    'position:absolute',
    'inset:0',
    'opacity:0',
    'will-change:opacity',
    'background:radial-gradient(ellipse at 50% 50%, rgba(255,255,255,0.98) 0%, rgba(255,247,237,0.95) 55%, rgba(254,226,191,0.9) 100%)',
  ].join(';');
  root.appendChild(fog);

  const cloudUrl = createCloudSpriteUrl();
  // 12 pooled cloud specs: 5 left, 5 right, 2 center billow puffs
  const specs = [
    { side: -1, y: 8, scale: 1.85, baseX: -18 },
    { side: -1, y: 30, scale: 2.15, baseX: -24 },
    { side: -1, y: 54, scale: 2.0, baseX: -16 },
    { side: -1, y: 78, scale: 2.25, baseX: -22 },
    { side: -1, y: 95, scale: 1.9, baseX: -14 },
    { side: 1, y: 10, scale: 1.95, baseX: 18 },
    { side: 1, y: 34, scale: 2.2, baseX: 24 },
    { side: 1, y: 58, scale: 2.05, baseX: 16 },
    { side: 1, y: 80, scale: 2.2, baseX: 20 },
    { side: 1, y: 96, scale: 1.85, baseX: 14 },
    { side: 0, y: 26, scale: 2.55, baseX: 0 },
    { side: 0, y: 72, scale: 2.6, baseX: 0 },
  ];

  const pool = specs.map((sp) => {
    const img = document.createElement('img');
    img.src = cloudUrl;
    img.alt = '';
    img.decoding = 'async';
    img.style.cssText = [
      'position:absolute',
      'left:50%',
      `top:${sp.y}%`,
      'width:58vw',
      'height:auto',
      'transform:translate3d(-50%, -50%, 0) scale(1)',
      'opacity:0',
      'will-change:transform,opacity',
      'pointer-events:none',
      'user-select:none',
    ].join(';');
    root.appendChild(img);
    return { el: img, ...sp };
  });

  mountEl.appendChild(root);

  function setActive(active) {
    root.style.display = active ? 'block' : 'none';
  }

  // coverage: 0 = parted off-screen, 1 = completely covering viewport; partDown: drift downward on open
  function apply(coverage, fogAlpha, partDown = 0) {
    const c = clamp01(coverage);
    fog.style.opacity = clamp01(fogAlpha).toFixed(3);
    for (const item of pool) {
      const spreadX =
        item.side === 0
          ? 0
          : item.side * ((1 - c) * 92 + partDown * 28);
      const driftY =
        item.side === 0
          ? (1 - c) * (item.y < 50 ? -64 : 64) + partDown * 22
          : partDown * 26;
      const sc = item.scale * (0.85 + c * 0.28);
      const xPct = -50 + item.baseX + spreadX;
      const yPct = -50 + driftY;
      item.el.style.transform = `translate3d(${xPct.toFixed(1)}%, ${yPct.toFixed(1)}%, 0) scale(${sc.toFixed(3)})`;
      item.el.style.opacity = Math.min(1, c * 1.28).toFixed(3);
    }
  }

  return { setActive, apply };
}

export function createTransitionController({
  sceneApi,
  crosswordRoot,
  raceUiRoot,
  modeSwitcherEl,
  ui,
  getSettings,
  isRaceBusy,
  onModeApplied,
}) {
  const audio = createTransitionAudio();
  const veil = createCloudVeil(document.body);

  let state = 'IDLE_RACE'; // 'IDLE_RACE' | 'TO_CROSSWORD' | 'IDLE_CROSSWORD' | 'TO_RACE'
  let elapsed = 0;
  let swapped = false;
  let staggerTimers = [];
  let savedRaceCam = null;
  let skyDriftTime = 0;

  function isSoundOn() {
    return getSettings().soundEnabled !== false;
  }

  function clearStaggerTimers() {
    for (const id of staggerTimers) clearTimeout(id);
    staggerTimers = [];
  }

  function setSwitcherLocked(locked) {
    modeSwitcherEl?.classList.toggle('is-transitioning', Boolean(locked));
  }

  function revealCrosswordRowsStaggered() {
    clearStaggerTimers();
    const rows = crosswordRoot.querySelectorAll('.cw-row');
    const reduced = prefersReducedMotion();
    if (reduced) {
      rows.forEach((r) => r.classList.remove('is-entering'));
      return;
    }
    rows.forEach((r) => r.classList.add('is-entering'));
    rows.forEach((r, idx) => {
      const tid = setTimeout(() => {
        r.classList.remove('is-entering');
        if (isSoundOn()) audio.playRowTing(idx);
      }, idx * TRANSITION_CONFIG.rowStaggerMs);
      staggerTimers.push(tid);
    });
  }

  function applyInstantMode(mode) {
    audio.stopAll();
    clearStaggerTimers();
    veil.setActive(false);
    veil.apply(0, 0, 0);
    crosswordRoot.classList.remove('is-fading-out');
    raceUiRoot.classList.remove('is-fading-out');
    raceUiRoot.style.opacity = '';
    crosswordRoot.style.opacity = '';
    setSwitcherLocked(false);

    const toCrossword = mode === 'crossword';
    state = toCrossword ? 'IDLE_CROSSWORD' : 'IDLE_RACE';
    swapped = false;
    sceneApi.setSkyMode(toCrossword);
    if (toCrossword) {
      sceneApi.setSkyCamera(0, 0);
    } else {
      sceneApi.resize();
      if (savedRaceCam) {
        sceneApi.setCameraPose(
          savedRaceCam.px, savedRaceCam.py, savedRaceCam.pz,
          savedRaceCam.lx, savedRaceCam.ly, savedRaceCam.lz
        );
      }
    }
    crosswordRoot.querySelectorAll('.cw-row').forEach((r) => r.classList.remove('is-entering'));
    onModeApplied?.(mode);
  }

  function goToCrossword({ instant = false } = {}) {
    if (state === 'IDLE_CROSSWORD' || state === 'TO_CROSSWORD' || state === 'TO_RACE') return false;
    if (isRaceBusy?.()) {
      ui?.showToast?.('Cuộc đua đang diễn ra — hãy chờ kết thúc rồi chuyển nhé!');
      return false;
    }
    if (instant || prefersReducedMotion()) {
      applyInstantMode('crossword');
      return true;
    }

    audio.stopAll();
    clearStaggerTimers();
    state = 'TO_CROSSWORD';
    elapsed = 0;
    swapped = false;
    const ov = sceneApi.getOverviewPose();
    savedRaceCam = {
      ...ov,
      px: sceneApi.camera.position.x,
      py: sceneApi.camera.position.y,
      pz: sceneApi.camera.position.z,
    };
    setSwitcherLocked(true);
    veil.setActive(true);
    veil.apply(0, 0, 0);
    if (isSoundOn()) {
      audio.playWhoosh('up', TRANSITION_CONFIG.pitchUpSec);
    }
    return true;
  }

  function goToRace({ instant = false } = {}) {
    if (state === 'IDLE_RACE' || state === 'TO_RACE' || state === 'TO_CROSSWORD') return false;
    if (instant || prefersReducedMotion()) {
      applyInstantMode('race');
      return true;
    }

    audio.stopAll();
    clearStaggerTimers();
    state = 'TO_RACE';
    elapsed = 0;
    swapped = false;
    setSwitcherLocked(true);
    veil.setActive(true);
    veil.apply(0, 0, 0);
    if (isSoundOn()) {
      audio.playWhoosh('down', TRANSITION_CONFIG.pitchDownSec);
    }
    return true;
  }

  function update(dt) {
    skyDriftTime += dt;

    if (state === 'IDLE_CROSSWORD') {
      const driftX = prefersReducedMotion() ? 0 : Math.sin(skyDriftTime * 0.14) * 3.2;
      sceneApi.setSkyCamera(0, driftX);
      return;
    }

    if (state === 'IDLE_RACE') return;

    elapsed += dt;

    if (state === 'TO_CROSSWORD') {
      const tPitch = TRANSITION_CONFIG.pitchUpSec;
      const tClose = tPitch + TRANSITION_CONFIG.cloudCloseSec;
      const tOpen = tClose + TRANSITION_CONFIG.cloudOpenSec;

      if (elapsed < tPitch) {
        const p = easeInOutCubic(clamp01(elapsed / tPitch));
        const ov = sceneApi.getOverviewPose();
        // Tilt camera smoothly upward from track toward open sunset sky
        const px = ov.px;
        const py = ov.py - p * 12;
        const pz = ov.pz - p * 18;
        const lx = ov.lx;
        const ly = ov.ly + p * 86;
        const lz = ov.lz - p * 54;
        sceneApi.setCameraPose(px, py, pz, lx, ly, lz);
        raceUiRoot.style.opacity = String((1 - p * 1.15 > 0 ? 1 - p * 1.15 : 0).toFixed(3));
      } else if (elapsed < tClose) {
        if (!swapped && elapsed === tPitch) {
          // Audio cue right as clouds rush inward
        }
        const p = easeInOutCubic(clamp01((elapsed - tPitch) / TRANSITION_CONFIG.cloudCloseSec));
        if (elapsed - dt < tPitch && isSoundOn()) {
          audio.playCloudWind(TRANSITION_CONFIG.cloudCloseSec + TRANSITION_CONFIG.cloudOpenSec);
        }
        veil.apply(p, p * 0.96, 0);
        raceUiRoot.style.opacity = '0';
      } else {
        if (!swapped) {
          swapped = true;
          sceneApi.setSkyMode(true);
          sceneApi.setSkyCamera(0, 0);
          onModeApplied?.('crossword');
          raceUiRoot.style.opacity = '';
          crosswordRoot.style.opacity = '0';
          revealCrosswordRowsStaggered();
        }
        const p = easeInOutCubic(clamp01((elapsed - tClose) / TRANSITION_CONFIG.cloudOpenSec));
        veil.apply(1 - p, (1 - p) * 0.96, p);
        crosswordRoot.style.opacity = Math.min(1, p * 1.35).toFixed(3);
      }

      if (elapsed >= tOpen) {
        veil.setActive(false);
        veil.apply(0, 0, 0);
        crosswordRoot.style.opacity = '';
        raceUiRoot.style.opacity = '';
        setSwitcherLocked(false);
        state = 'IDLE_CROSSWORD';
      }
      return;
    }

    if (state === 'TO_RACE') {
      const tDown = TRANSITION_CONFIG.pitchDownSec;
      const tClose = tDown + TRANSITION_CONFIG.cloudCloseSec;
      const tOpen = tClose + TRANSITION_CONFIG.landSec;

      if (elapsed < tDown) {
        const p = easeInOutCubic(clamp01(elapsed / tDown));
        sceneApi.setSkyCamera(-p * 1.65, 0);
        crosswordRoot.style.opacity = Math.max(0, 1 - p * 1.45).toFixed(3);
        const cloudIn = clamp01((p - 0.35) / 0.65);
        veil.apply(cloudIn * 0.5, cloudIn * 0.4, 0);
      } else if (elapsed < tClose) {
        const p = easeInOutCubic(clamp01((elapsed - tDown) / TRANSITION_CONFIG.cloudCloseSec));
        if (elapsed - dt < tDown && isSoundOn()) {
          audio.playCloudWind(TRANSITION_CONFIG.cloudCloseSec + TRANSITION_CONFIG.landSec * 0.7);
        }
        veil.apply(0.5 + p * 0.5, 0.4 + p * 0.56, 0);
        crosswordRoot.style.opacity = '0';
      } else {
        if (!swapped) {
          swapped = true;
          sceneApi.setSkyMode(false);
          sceneApi.resize();
          onModeApplied?.('race');
          crosswordRoot.style.opacity = '';
          raceUiRoot.style.opacity = '0';
          if (isSoundOn()) {
            audio.playLandThudAndCheer();
          }
        }
        const rawP = clamp01((elapsed - tClose) / TRANSITION_CONFIG.landSec);
        const eLand = easeOutBackSoft(rawP);
        const ov = sceneApi.getOverviewPose();
        // Descend smoothly from sky down to default overview pose with gentle cushion
        const startPy = ov.py + 34;
        const startLy = ov.ly + 48;
        sceneApi.setCameraPose(
          ov.px,
          startPy + (ov.py - startPy) * eLand,
          ov.pz,
          ov.lx,
          startLy + (ov.ly - startLy) * eLand,
          ov.lz
        );
        const openP = easeInOutCubic(rawP);
        veil.apply(1 - openP, (1 - openP) * 0.96, openP);
        raceUiRoot.style.opacity = Math.min(1, openP * 1.45).toFixed(3);
      }

      if (elapsed >= tOpen) {
        veil.setActive(false);
        veil.apply(0, 0, 0);
        crosswordRoot.style.opacity = '';
        raceUiRoot.style.opacity = '';
        sceneApi.resetCamera();
        setSwitcherLocked(false);
        state = 'IDLE_RACE';
      }
    }
  }

  return {
    goToCrossword,
    goToRace,
    update,
    applyInstantMode,
    getState: () => state,
    isTransitioning: () => state === 'TO_CROSSWORD' || state === 'TO_RACE',
  };
}
