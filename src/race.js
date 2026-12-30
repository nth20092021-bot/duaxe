const PROFILE_SAMPLES = 120;
const COUNTDOWN_STEP_SEC = 0.78;
const ZOOM_DURATION_SEC = 1.2;

// === CẤU HÌNH CAMERA ĐUA XE (có thể chỉnh trực tiếp tại đây) ===
export const CAMERA_CONFIG = {
  overviewFov: 48, // FOV toàn cảnh lúc xuất phát & sau khi về đích
  closeupFov: 37, // FOV hẹp khi zoom gần vào xe dẫn đầu ở giai đoạn giữa
  finishFov: 44, // FOV nới nhẹ ở giai đoạn nước rút về đích
  overtakeFovPunch: 4.5, // Đẩy nhẹ FOV tạo hiệu ứng "bắt kịp" khi đổi xe dẫn đầu

  stageLaunchEnd: 0.15, // Kết thúc giai đoạn xuất phát (tiến độ t: 0 → 1)
  stageFinishStart: 0.85, // Bắt đầu giai đoạn về đích

  closeupDistMin: 11.5, // Khoảng cách zoom gần nhất khi 2 xe dẫn đầu bám sát
  closeupDistMax: 17.0, // Khoảng cách lùi ra khi xe dẫn đầu bỏ xa đoàn sau
  gapForMaxPullback: 10.0, // Chênh lệch (đơn vị X) để lùi tới closeupDistMax
  finishPullback: 1.48, // Hệ số nới camera khi tiến gần vạch đích

  followDamping: 5.0, // Độ mượt camera bám xe dẫn đầu (hệ số 4–6)
  stageDamping: 3.4, // Độ mượt chuyển giữa 3 giai đoạn xuất phát / giữa / về đích
  fovDamping: 5.2, // Độ mượt chuyển FOV

  overtakeBlendSec: 0.72, // Thời gian lia camera mượt sang xe vừa vượt (~0.6–0.8s)
  overtakeShakeSec: 0.22, // Thời gian rung nhẹ camera khi vượt (~0.2s)
  overtakeShakeAmp: 0.22, // Biên độ rung camera
  overtakeMinLead: 0.4, // Khoảng cách dẫn trước tối thiểu để đổi mục tiêu (chống chớp)
  overtakeHoldSec: 0.8, // Thời gian giữ ngôi đầu tối thiểu trước khi đổi mục tiêu
};

// 3 góc quay điện ảnh khi zoom gần (không lặp lại cùng góc ở lần vượt kế tiếp)
const CAMERA_ANGLES = [
  { name: 'front-side', ox: 0.5, oy: 0.36, oz: 0.86, lookAheadX: -0.9 },
  { name: 'rear-low', ox: -0.66, oy: 0.32, oz: 0.74, lookAheadX: 2.6 },
  { name: 'diag-high', ox: 0.18, oy: 0.58, oz: 0.82, lookAheadX: 0.8 },
];

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function cryptoRandomUint32() {
  const buf = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buf);
  return buf[0];
}

export function cryptoRandomFloat() {
  return cryptoRandomUint32() / 0x100000000;
}

// Rejection sampling guarantees strictly uniform 1/count probability (zero modulo bias).
export function pickWinnerIndex(count) {
  if (!Number.isInteger(count) || count < 1) {
    throw new Error('pickWinnerIndex requires a positive integer count');
  }
  const range = 0x100000000;
  const limit = Math.floor(range / count) * count;
  let value = 0;
  do {
    value = cryptoRandomUint32();
  } while (value >= limit);
  return value % count;
}

export function pickEligibleWinner(students, excludedIds = []) {
  const excludedSet = new Set(excludedIds);
  const eligible = students.filter((s) => !excludedSet.has(typeof s === 'string' ? s : s?.id));
  if (eligible.length === 0) return null;
  return eligible[pickWinnerIndex(eligible.length)];
}

function sampleTable(table, u) {
  const clamped = clamp01(u);
  const f = clamped * (table.length - 1);
  const i = Math.floor(f);
  if (i >= table.length - 1) return table[table.length - 1];
  return table[i] + (table[i + 1] - table[i]) * (f - i);
}

export function buildRaceProfiles(count, winnerIndex, durationSec) {
  const duration = Number.isFinite(durationSec)
    ? Math.max(5, Math.min(8, durationSec))
    : 5 + cryptoRandomFloat() * 3;

  const rivalSet = new Set();
  const rivalTarget = Math.min(count - 1, 4);
  while (rivalSet.size < rivalTarget) {
    const idx = pickWinnerIndex(count);
    if (idx !== winnerIndex) rivalSet.add(idx);
  }

  const profiles = [];
  for (let i = 0; i < count; i++) {
    const isWinner = i === winnerIndex;
    const isRival = rivalSet.has(i);
    const freq1 = 1.4 + cryptoRandomFloat() * 1.9;
    const freq2 = 2.6 + cryptoRandomFloat() * 2.4;
    const phase1 = cryptoRandomFloat() * Math.PI * 2;
    const phase2 = cryptoRandomFloat() * Math.PI * 2;
    const surgeCenter = isWinner
      ? 0.68 + cryptoRandomFloat() * 0.22
      : 0.2 + cryptoRandomFloat() * 0.6;
    const surgeWidth = 0.08 + cryptoRandomFloat() * 0.09;
    const surgeAmp = isWinner
      ? 0.55 + cryptoRandomFloat() * 0.35
      : 0.25 + cryptoRandomFloat() * 0.45;
    const waveAmp1 = 0.22 + cryptoRandomFloat() * 0.22;
    const waveAmp2 = 0.1 + cryptoRandomFloat() * 0.16;

    const endProgress = isWinner
      ? 1.0
      : isRival
        ? 0.94 + cryptoRandomFloat() * 0.044
        : 0.74 + cryptoRandomFloat() * 0.19;

    const table = new Array(PROFILE_SAMPLES + 1);
    table[0] = 0;
    let sum = 0;
    for (let s = 1; s <= PROFILE_SAMPLES; s++) {
      const u = s / PROFILE_SAMPLES;
      const launch = 0.22 + 0.78 * smoothstep(0.0, 0.16, u);
      const waves =
        Math.sin(u * freq1 * Math.PI * 2 + phase1) * waveAmp1 +
        Math.sin(u * freq2 * Math.PI * 2 + phase2) * waveAmp2;
      const du = (u - surgeCenter) / surgeWidth;
      const surge = Math.exp(-du * du) * surgeAmp;
      const v = Math.max(0.28, launch * (1 + waves) + surge);
      sum += v;
      table[s] = sum;
    }

    const scale = endProgress / sum;
    for (let s = 1; s <= PROFILE_SAMPLES; s++) {
      table[s] *= scale;
    }
    table[PROFILE_SAMPLES] = endProgress;

    profiles.push({ table, endProgress, isWinner });
  }

  return { duration, profiles, winnerIndex };
}

function createRaceAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineSub = null;
  let engineGain = null;
  let engineFilter = null;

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

  function playBeep(freq = 440, duration = 0.14, volume = 0.16) {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain).connect(c.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function startEngine() {
    stopEngine();
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    engineOsc = c.createOscillator();
    engineSub = c.createOscillator();
    engineFilter = c.createBiquadFilter();
    engineGain = c.createGain();

    engineOsc.type = 'sawtooth';
    engineOsc.frequency.setValueAtTime(72, now);
    engineSub.type = 'triangle';
    engineSub.frequency.setValueAtTime(36, now);

    engineFilter.type = 'lowpass';
    engineFilter.frequency.setValueAtTime(320, now);

    engineGain.gain.setValueAtTime(0.0001, now);
    engineGain.gain.exponentialRampToValueAtTime(0.075, now + 0.25);

    engineOsc.connect(engineFilter);
    engineSub.connect(engineFilter);
    engineFilter.connect(engineGain).connect(c.destination);
    engineOsc.start(now);
    engineSub.start(now);
  }

  function updateEngine(normSpeed) {
    if (!ctx || !engineOsc || !engineSub || !engineFilter) return;
    const t = clamp01(normSpeed);
    const now = ctx.currentTime;
    engineOsc.frequency.setTargetAtTime(72 + t * 118, now, 0.08);
    engineSub.frequency.setTargetAtTime(36 + t * 59, now, 0.08);
    engineFilter.frequency.setTargetAtTime(280 + t * 680, now, 0.08);
  }

  function stopEngine() {
    if (engineGain && ctx) {
      const now = ctx.currentTime;
      try {
        engineGain.gain.cancelScheduledValues(now);
        engineGain.gain.setTargetAtTime(0.0001, now, 0.06);
      } catch {
        // Ignore audio node state errors
      }
    }
    const oldOsc = engineOsc;
    const oldSub = engineSub;
    engineOsc = null;
    engineSub = null;
    engineGain = null;
    engineFilter = null;
    setTimeout(() => {
      try {
        oldOsc?.stop();
      } catch {}
      try {
        oldSub?.stop();
      } catch {}
    }, 180);
  }

  function playFanfare() {
    const c = ensureContext();
    if (!c) return;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    const now = c.currentTime;
    notes.forEach((freq, i) => {
      const t = now + i * 0.1;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = i === notes.length - 1 ? 'triangle' : 'square';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(i === notes.length - 1 ? 0.14 : 0.075, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + (i === notes.length - 1 ? 0.9 : 0.28));
      const filter = c.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2400, t);
      osc.connect(filter).connect(gain).connect(c.destination);
      osc.start(t);
      osc.stop(t + (i === notes.length - 1 ? 0.95 : 0.32));
    });
  }

  return { playBeep, startEngine, updateEngine, stopEngine, playFanfare };
}

let activeStartRace = null;

export function startRace() {
  if (!activeStartRace) {
    return Promise.reject(new Error('Race controller is not initialized yet.'));
  }
  return activeStartRace();
}

export function createRaceController(sceneApi, ui, hooks = {}) {
  const audio = createRaceAudio();
  const getSettings = hooks.getSettings ?? (() => ({ durationSec: 6.5, soundEnabled: true }));

  let state = 'idle'; // 'idle' | 'countdown' | 'racing' | 'zooming' | 'finished'
  let raceData = null;
  let elapsed = 0;
  let lastCountdownNum = 0;
  let carVelocities = [];
  let parallaxOffset = 0;
  let dustTimer = 0;
  let streakTimer = 0;

  let currentCam = { ...sceneApi.getOverviewPose() };
  let currentFov = CAMERA_CONFIG.overviewFov;
  let zoomStartCam = null;
  let zoomEndCam = null;
  let zoomStartFov = CAMERA_CONFIG.overviewFov;
  let zoomElapsed = 0;

  let trackedLeaderIdx = -1;
  let candidateLeaderIdx = -1;
  let candidateHoldTime = 0;
  let lastSwitchTime = -99;
  let angleIdx = 0;
  let prevAngleIdx = 0;
  let overtakeBlend = 1;
  let overtakeFrom = { x: 0, z: 0 };
  let focusPos = { x: 0, z: 0 };
  let fovPunch = 0;
  let shakeTimeLeft = 0;
  let shakePhase = 0;
  let overtakeCount = 0;
  let lastProgress = 0;
  let lastCloseupAmount = 0;

  let inFlightPromise = null;
  let resolveRace = null;

  function resetCameraRig() {
    currentFov = CAMERA_CONFIG.overviewFov;
    zoomStartFov = CAMERA_CONFIG.overviewFov;
    trackedLeaderIdx = -1;
    candidateLeaderIdx = -1;
    candidateHoldTime = 0;
    lastSwitchTime = -99;
    angleIdx = 0;
    prevAngleIdx = 0;
    overtakeBlend = 1;
    overtakeFrom = { x: 0, z: 0 };
    focusPos = { x: 0, z: 0 };
    fovPunch = 0;
    shakeTimeLeft = 0;
    shakePhase = 0;
    overtakeCount = 0;
    lastProgress = 0;
    lastCloseupAmount = 0;
  }

  function isSoundOn() {
    return getSettings().soundEnabled !== false;
  }

  function setSoundEnabled(enabled) {
    if (!enabled) audio.stopEngine();
  }

  function applyCurrentCam() {
    sceneApi.setCameraPose(
      currentCam.px,
      currentCam.py,
      currentCam.pz,
      currentCam.lx,
      currentCam.ly,
      currentCam.lz
    );
  }

  function isBusy() {
    return state === 'countdown' || state === 'racing' || state === 'zooming';
  }

  function reset() {
    audio.stopEngine();
    state = 'idle';
    raceData = null;
    elapsed = 0;
    lastCountdownNum = 0;
    carVelocities = [];
    parallaxOffset = 0;
    zoomStartCam = null;
    zoomEndCam = null;
    zoomElapsed = 0;
    inFlightPromise = null;
    resolveRace = null;

    sceneApi.clearParticles();
    sceneApi.setParallax(0);
    for (const car of sceneApi.cars) car.reset();
    resetCameraRig();
    sceneApi.resetCamera();
    currentCam = { ...sceneApi.getOverviewPose() };

    ui?.hideCountdown();
    ui?.hideWinner();
    ui?.setSceneBlur(false);
    ui?.setStartLocked(false);
  }

  function start() {
    if (inFlightPromise) return inFlightPromise;
    if (state === 'finished') reset();
    if (sceneApi.cars.length === 0) return Promise.resolve(null);

    const settings = getSettings();
    const duration = Math.max(5, Math.min(8, Number(settings.durationSec) || 6.5));

    // Fair cryptographic selection happens IMMEDIATELY on start.
    const winnerIndex = pickWinnerIndex(sceneApi.cars.length);
    raceData = buildRaceProfiles(sceneApi.cars.length, winnerIndex, duration);
    carVelocities = new Array(sceneApi.cars.length).fill(0);
    elapsed = 0;
    lastCountdownNum = 0;
    state = 'countdown';

    sceneApi.clearParticles();
    for (const car of sceneApi.cars) car.reset();
    resetCameraRig();
    sceneApi.setCameraFov?.(CAMERA_CONFIG.overviewFov);
    sceneApi.setCameraFx?.({ closeupAmount: 0, speedNorm: 0 });
    sceneApi.setLeaderHighlight?.(-1, 0);
    currentCam = { ...sceneApi.getOverviewPose() };
    applyCurrentCam();

    ui?.setSceneBlur(false);
    ui?.hideWinner();
    ui?.setStartLocked(true);

    inFlightPromise = new Promise((resolve) => {
      resolveRace = resolve;
    });
    return inFlightPromise;
  }

  function enterRacing() {
    state = 'racing';
    elapsed = 0;
    dustTimer = 0;
    streakTimer = 0;
    ui?.hideCountdown();
    if (isSoundOn()) {
      audio.playBeep(880, 0.24, 0.19);
      audio.startEngine();
    }
  }

  function enterZooming() {
    state = 'zooming';
    zoomElapsed = 0;
    audio.stopEngine();
    if (isSoundOn()) {
      audio.playFanfare();
    }

    const winnerCar = sceneApi.cars[raceData.winnerIndex];
    const wx = winnerCar.getX();
    const wz = winnerCar.laneZ;
    const s = sceneApi.config.carScale;

    zoomStartCam = { ...currentCam };
    zoomStartFov = currentFov;
    zoomEndCam = {
      px: wx - s * 4.5,
      py: Math.max(4.8, s * 6.8),
      pz: wz + Math.max(9.5, s * 13.5),
      lx: wx,
      ly: s * 1.15,
      lz: wz,
    };

    sceneApi.setCameraFx?.({ closeupAmount: 0, speedNorm: 0 });
    sceneApi.setLeaderHighlight?.(raceData.winnerIndex, 0.5);
    ui?.setSceneBlur(true);
    ui?.showWinner(winnerCar.student.name);
    hooks.onWinnerFinished?.(winnerCar.student);

    const finishResolve = resolveRace;
    resolveRace = null;
    inFlightPromise = null;
    finishResolve?.(winnerCar.student);
  }

  function update(dt) {
    sceneApi.updateEnvironment(dt);
    sceneApi.updateParticles(dt);

    if (state === 'idle') {
      currentCam = { ...sceneApi.getOverviewPose() };
      return;
    }

    if (state === 'countdown') {
      elapsed += dt;
      const step = Math.floor(elapsed / COUNTDOWN_STEP_SEC);
      const countNum = 3 - step;
      if (countNum >= 1 && countNum !== lastCountdownNum) {
        lastCountdownNum = countNum;
        ui?.showCountdown(countNum);
        if (isSoundOn()) audio.playBeep(440, 0.15, 0.16);
      }
      if (elapsed >= COUNTDOWN_STEP_SEC * 3) {
        enterRacing();
      }
      return;
    }

    if (state === 'racing') {
      elapsed += dt;
      const u = clamp01(elapsed / raceData.duration);
      const cars = sceneApi.cars;
      const wheelR = sceneApi.config.wheelRadius * sceneApi.config.carScale;

      let top1 = -Infinity;
      let top2 = -Infinity;
      let top3 = -Infinity;
      let top1Idx = 0;
      let avgSpeed = 0;

      for (let i = 0; i < cars.length; i++) {
        const car = cars[i];
        const profile = raceData.profiles[i];
        const prog = sampleTable(profile.table, u);
        const prevX = car.getX();
        const nextX = car.startX + (car.finishX - car.startX) * prog;
        const dx = nextX - prevX;
        const vel = dt > 0.0001 ? dx / dt : 0;

        car.setX(nextX);
        car.spinWheels(dx / Math.max(0.05, wheelR));
        carVelocities[i] = vel;
        avgSpeed += vel;

        if (nextX > top1) {
          top3 = top2;
          top2 = top1;
          top1 = nextX;
          top1Idx = i;
        } else if (nextX > top2) {
          top3 = top2;
          top2 = nextX;
        } else if (nextX > top3) {
          top3 = nextX;
        }
      }

      avgSpeed /= Math.max(1, cars.length);
      if (isSoundOn()) audio.updateEngine(Math.min(1, avgSpeed / 16));

      dustTimer += dt;
      if (dustTimer >= 0.045) {
        dustTimer = 0;
        const burst = Math.min(6, Math.max(3, Math.floor(cars.length / 6)));
        for (let b = 0; b < burst; b++) {
          const ci = pickWinnerIndex(cars.length);
          const c = cars[ci];
          sceneApi.spawnDust(c.getX(), c.laneZ, sceneApi.config.carScale, carVelocities[ci]);
        }
      }
      streakTimer += dt;
      if (streakTimer >= 0.055) {
        streakTimer = 0;
        const ci = pickWinnerIndex(cars.length);
        const c = cars[ci];
        if (carVelocities[ci] > 6) {
          sceneApi.spawnStreak(c.getX(), c.laneZ, sceneApi.config.carScale, carVelocities[ci]);
        }
      }

      const ov = sceneApi.getOverviewPose();
      const s = sceneApi.config.carScale;
      const leaderCarRaw = cars[top1Idx];
      const trackSpan = Math.max(1, leaderCarRaw.finishX - leaderCarRaw.startX);
      const t = clamp01((top1 - leaderCarRaw.startX) / trackSpan);
      const gap = top2 > -Infinity ? Math.max(0, top1 - top2) : 0;
      lastProgress = t;

      // Hysteresis leader tracking: avoid flickering when two cars run neck-and-neck
      if (trackedLeaderIdx < 0) {
        trackedLeaderIdx = top1Idx;
        focusPos.x = cars[trackedLeaderIdx].getX();
        focusPos.z = cars[trackedLeaderIdx].laneZ;
        lastSwitchTime = elapsed;
      } else if (top1Idx !== trackedLeaderIdx) {
        const leadMargin = cars[top1Idx].getX() - cars[trackedLeaderIdx].getX();
        if (leadMargin >= CAMERA_CONFIG.overtakeMinLead) {
          if (candidateLeaderIdx === top1Idx) {
            candidateHoldTime += dt;
          } else {
            candidateLeaderIdx = top1Idx;
            candidateHoldTime = 0;
          }
          if (
            candidateHoldTime >= CAMERA_CONFIG.overtakeHoldSec &&
            elapsed - lastSwitchTime >= CAMERA_CONFIG.overtakeHoldSec
          ) {
            overtakeFrom.x = focusPos.x;
            overtakeFrom.z = focusPos.z;
            prevAngleIdx = angleIdx;
            // Pick a new angle randomly from the 2 angles other than current
            const offset = 1 + pickWinnerIndex(CAMERA_ANGLES.length - 1);
            angleIdx = (angleIdx + offset) % CAMERA_ANGLES.length;
            trackedLeaderIdx = top1Idx;
            candidateLeaderIdx = -1;
            candidateHoldTime = 0;
            lastSwitchTime = elapsed;
            overtakeBlend = 0;
            fovPunch = CAMERA_CONFIG.overtakeFovPunch;
            shakeTimeLeft = CAMERA_CONFIG.overtakeShakeSec;
            overtakeCount++;
            if (t >= 0.12 && t < 0.92) {
              sceneApi.triggerOvertakeBanner?.(cars[trackedLeaderIdx]);
            }
          }
        } else {
          candidateLeaderIdx = -1;
          candidateHoldTime = 0;
        }
      } else {
        candidateLeaderIdx = -1;
        candidateHoldTime = 0;
      }

      // Smoothly pan focus target toward tracked leader (blended over overtakeBlendSec on switch)
      const trackedCar = cars[trackedLeaderIdx];
      const followAlpha = 1 - Math.exp(-CAMERA_CONFIG.followDamping * dt);
      if (overtakeBlend < 1) {
        overtakeBlend = Math.min(1, overtakeBlend + dt / CAMERA_CONFIG.overtakeBlendSec);
        const oe = easeInOutCubic(overtakeBlend);
        focusPos.x = overtakeFrom.x + (trackedCar.getX() - overtakeFrom.x) * oe;
        focusPos.z = overtakeFrom.z + (trackedCar.laneZ - overtakeFrom.z) * oe;
      } else {
        focusPos.x += (trackedCar.getX() - focusPos.x) * followAlpha;
        focusPos.z += (trackedCar.laneZ - focusPos.z) * followAlpha;
      }

      // 3 smooth stage weights: launch (<0.15) -> closeup (0.15–0.85) -> finish pull-back (>=0.85)
      const launchEdge0 = Math.max(0.02, CAMERA_CONFIG.stageLaunchEnd - 0.07);
      const launchEdge1 = CAMERA_CONFIG.stageLaunchEnd + 0.07;
      const finishEdge0 = CAMERA_CONFIG.stageFinishStart - 0.03;
      const finishEdge1 = Math.min(0.99, CAMERA_CONFIG.stageFinishStart + 0.09);

      const launchBlend = 1 - smoothstep(launchEdge0, launchEdge1, t);
      const finishBlend = smoothstep(finishEdge0, finishEdge1, t);
      const closeupAmount = clamp01((1 - launchBlend) * (1 - finishBlend));
      lastCloseupAmount = closeupAmount;

      // Dynamic distance widens when leader pulls far ahead, tightens in close battles
      const gapT = clamp01(gap / CAMERA_CONFIG.gapForMaxPullback);
      const baseDist =
        CAMERA_CONFIG.closeupDistMin +
        (CAMERA_CONFIG.closeupDistMax - CAMERA_CONFIG.closeupDistMin) * gapT;
      const dist = baseDist * (1 + finishBlend * (CAMERA_CONFIG.finishPullback - 1));

      // Blend camera angle smoothly during overtakes
      const aPrev = CAMERA_ANGLES[prevAngleIdx];
      const aCurr = CAMERA_ANGLES[angleIdx];
      const ae = easeInOutCubic(overtakeBlend);
      const ox = aPrev.ox + (aCurr.ox - aPrev.ox) * ae;
      const oy = aPrev.oy + (aCurr.oy - aPrev.oy) * ae;
      const oz = aPrev.oz + (aCurr.oz - aPrev.oz) * ae;
      const lookAheadX = aPrev.lookAheadX + (aCurr.lookAheadX - aPrev.lookAheadX) * ae;

      const closePx = focusPos.x + ox * dist;
      let closePy = Math.max(3.6, oy * dist + s * 1.4);
      const closePz = focusPos.z + oz * dist;
      // Pitfall guard: keep camera clear above the low South grandstand for bottom-lane leaders
      if (closePz > sceneApi.config.totalTrackZ / 2 + 2.8) {
        closePy = Math.max(closePy, 5.6);
      }
      const closeLx = focusPos.x + lookAheadX;
      const closeLy = Math.max(0.85, s * 1.25);
      const closeLz = focusPos.z;

      // Stage 1 overview tracking pose (slight gentle pan as pack leaves start line)
      const leadX = top3 > -Infinity ? top1 * 0.65 + ((top1 + top2 + top3) / 3) * 0.35 : top1;
      const ovX = Math.max(-22, Math.min(26, leadX * 0.35));
      const ovPx = ovX;
      const ovPy = ov.py;
      const ovPz = ov.pz;
      const ovLx = ovX * 1.05;
      const ovLy = ov.ly;
      const ovLz = ov.lz;

      const actionWeight = 1 - launchBlend;
      const targetPx = ovPx + (closePx - ovPx) * actionWeight;
      const targetPy = ovPy + (closePy - ovPy) * actionWeight;
      const targetPz = ovPz + (closePz - ovPz) * actionWeight;
      const targetLx = ovLx + (closeLx - ovLx) * actionWeight;
      const targetLy = ovLy + (closeLy - ovLy) * actionWeight;
      const targetLz = ovLz + (closeLz - ovLz) * actionWeight;

      const stageAlpha = 1 - Math.exp(-CAMERA_CONFIG.stageDamping * dt);
      const camAlpha = Math.max(stageAlpha, followAlpha * actionWeight);
      currentCam.px += (targetPx - currentCam.px) * camAlpha;
      currentCam.py += (targetPy - currentCam.py) * camAlpha;
      currentCam.pz += (targetPz - currentCam.pz) * camAlpha;
      currentCam.lx += (targetLx - currentCam.lx) * camAlpha;
      currentCam.ly += (targetLy - currentCam.ly) * camAlpha;
      currentCam.lz += (targetLz - currentCam.lz) * camAlpha;

      // Micro-shake on overtake (~0.2s)
      let sx = 0;
      let sy = 0;
      if (shakeTimeLeft > 0) {
        shakeTimeLeft = Math.max(0, shakeTimeLeft - dt);
        shakePhase += dt * 58;
        const amp = (shakeTimeLeft / CAMERA_CONFIG.overtakeShakeSec) * CAMERA_CONFIG.overtakeShakeAmp;
        sx = Math.sin(shakePhase) * amp;
        sy = Math.cos(shakePhase * 1.37) * amp * 0.7;
      }

      // Dynamic FOV + decaying overtake catch-up punch
      fovPunch *= Math.exp(-5.0 * dt);
      const baseFov =
        CAMERA_CONFIG.overviewFov +
        (CAMERA_CONFIG.closeupFov - CAMERA_CONFIG.overviewFov) * actionWeight +
        (CAMERA_CONFIG.finishFov - CAMERA_CONFIG.closeupFov) * finishBlend;
      const targetFov = baseFov + fovPunch;
      const fovAlpha = 1 - Math.exp(-CAMERA_CONFIG.fovDamping * dt);
      currentFov += (targetFov - currentFov) * fovAlpha;

      const finalPz = currentCam.pz;
      let finalPy = currentCam.py + sy;
      if (finalPz > sceneApi.config.totalTrackZ / 2 + 2.8) {
        finalPy = Math.max(finalPy, 5.6);
      }

      sceneApi.setCameraPose(
        currentCam.px + sx,
        finalPy,
        finalPz,
        currentCam.lx + sx * 0.4,
        currentCam.ly + sy * 0.4,
        currentCam.lz
      );
      sceneApi.setCameraFov?.(currentFov);
      sceneApi.setCameraFx?.({
        closeupAmount,
        speedNorm: clamp01(avgSpeed / 14),
      });
      sceneApi.setLeaderHighlight?.(trackedLeaderIdx, actionWeight);

      parallaxOffset = currentCam.px * (1.55 + closeupAmount * 0.45);
      sceneApi.setParallax(parallaxOffset);

      if (elapsed >= raceData.duration) {
        const winnerCar = cars[raceData.winnerIndex];
        winnerCar.setX(winnerCar.finishX);
        enterZooming();
      }
      return;
    }

    if (state === 'zooming' || state === 'finished') {
      const cars = sceneApi.cars;
      const wheelR = sceneApi.config.wheelRadius * sceneApi.config.carScale;
      const drag = Math.exp(-4.4 * dt);

      for (let i = 0; i < cars.length; i++) {
        const v = carVelocities[i] * drag;
        carVelocities[i] = v < 0.08 ? 0 : v;
        if (carVelocities[i] > 0) {
          const dx = carVelocities[i] * dt;
          cars[i].setX(cars[i].getX() + dx);
          cars[i].spinWheels(dx / Math.max(0.05, wheelR));
        }
      }

      if (state === 'zooming') {
        zoomElapsed += dt;
        const t = easeInOutCubic(clamp01(zoomElapsed / ZOOM_DURATION_SEC));
        currentCam.px = zoomStartCam.px + (zoomEndCam.px - zoomStartCam.px) * t;
        currentCam.py = zoomStartCam.py + (zoomEndCam.py - zoomStartCam.py) * t;
        currentCam.pz = zoomStartCam.pz + (zoomEndCam.pz - zoomStartCam.pz) * t;
        currentCam.lx = zoomStartCam.lx + (zoomEndCam.lx - zoomStartCam.lx) * t;
        currentCam.ly = zoomStartCam.ly + (zoomEndCam.ly - zoomStartCam.ly) * t;
        currentCam.lz = zoomStartCam.lz + (zoomEndCam.lz - zoomStartCam.lz) * t;
        currentFov = zoomStartFov + (CAMERA_CONFIG.overviewFov - zoomStartFov) * t;
        applyCurrentCam();
        sceneApi.setCameraFov?.(currentFov);
        if (zoomElapsed >= ZOOM_DURATION_SEC) {
          state = 'finished';
        }
      }
    }
  }

  function getState() {
    return {
      state,
      carCount: sceneApi.cars.length,
      winnerName: raceData ? sceneApi.cars[raceData.winnerIndex]?.student?.name : null,
      cameraDebug: {
        trackedLeaderIdx,
        angleIdx,
        overtakeCount,
        fov: Number(currentFov.toFixed(2)),
        progress: Number(lastProgress.toFixed(4)),
        closeupAmount: Number(lastCloseupAmount.toFixed(3)),
      },
      zoomEndCam: zoomEndCam ? { ...zoomEndCam } : null,
    };
  }

  activeStartRace = start;

  return {
    reset,
    start,
    startRace: start,
    update,
    setSoundEnabled,
    isBusy,
    getState,
  };
}
