import { encodeNamesToHash } from './data.js';

const GEAR_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="3.2"></circle>
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
  </svg>
`;

const CONFETTI_COLORS = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#ec4899', '#a855f7', '#facc15'];

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy execCommand fallback
    }
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  const ok = document.execCommand('copy');
  document.body.removeChild(ta);
  return ok;
}

export function createUI(
  rootEl,
  {
    onStartClick,
    onReplayClick,
    onSaveNames,
    onSettingsChange,
    onResetList,
    getAllStudents,
    getEligibleCount,
    getExcludedCount,
    getSettings,
    isRaceActive = () => true,
  }
) {
  rootEl.innerHTML = `
    <canvas id="confetti-canvas" class="confetti-canvas" hidden></canvas>

    <div class="top-bar">
      <button id="btn-settings" class="btn-gear" type="button" aria-label="Mở cài đặt" title="Cài đặt">
        ${GEAR_ICON_SVG}
      </button>
    </div>

    <div id="countdown" class="countdown" aria-live="assertive" hidden></div>

    <div id="winner-overlay" class="winner-overlay" role="status" aria-live="polite" hidden>
      <div id="winner-name" class="winner-name"></div>
      <button id="btn-replay" class="btn-replay" type="button">Chơi lại</button>
    </div>

    <div class="bottom-cta">
      <button id="btn-start" class="btn-start" type="button">BẮT ĐẦU ĐUA</button>
    </div>

    <div id="toast" class="toast" role="status" aria-live="polite" hidden></div>

    <div id="settings-backdrop" class="settings-backdrop" hidden>
      <div id="settings-panel" class="settings-panel" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <div class="settings-header">
          <h2 id="settings-title">Cài đặt</h2>
          <button id="btn-close-settings" class="btn-close" type="button" aria-label="Đóng cài đặt">✕</button>
        </div>

        <label class="field-label" for="input-names">Danh sách học sinh (mỗi dòng một tên, 2–60 người)</label>
        <textarea id="input-names" class="names-textarea" rows="8" spellcheck="false" placeholder="Nhập tên học sinh, mỗi dòng một tên..."></textarea>
        <p id="settings-stats" class="settings-stats"></p>

        <div class="settings-actions">
          <button id="btn-save-names" class="btn-primary" type="button">Lưu</button>
          <button id="btn-reset-list" class="btn-secondary" type="button">Đặt lại danh sách</button>
        </div>

        <hr class="settings-divider" />

        <div class="setting-row">
          <label class="setting-label" for="toggle-exclude">Loại người đã trúng khỏi lượt sau</label>
          <label class="switch">
            <input id="toggle-exclude" type="checkbox" />
            <span class="slider-track"></span>
          </label>
        </div>

        <div class="setting-row">
          <label class="setting-label" for="toggle-sound">Âm thanh</label>
          <label class="switch">
            <input id="toggle-sound" type="checkbox" />
            <span class="slider-track"></span>
          </label>
        </div>

        <div class="setting-row">
          <label class="setting-label" for="toggle-cw-input">Hiện nút Gợi ý chữ (Ô chữ)</label>
          <label class="switch">
            <input id="toggle-cw-input" type="checkbox" />
            <span class="slider-track"></span>
          </label>
        </div>

        <div class="setting-row setting-row-col">
          <div class="range-head">
            <label class="setting-label" for="input-duration">Thời gian đua</label>
            <span id="duration-value" class="duration-value">6.5 giây</span>
          </div>
          <input id="input-duration" class="duration-range" type="range" min="5" max="8" step="0.5" />
        </div>

        <hr class="settings-divider" />

        <div class="settings-footer">
          <button id="btn-copy-link" class="btn-share" type="button">Sao chép link chia sẻ</button>
          <p class="shortcut-hint">Phím tắt: <kbd>Space</kbd> bắt đầu đua · <kbd>Esc</kbd> đóng cài đặt</p>
        </div>
      </div>
    </div>
  `;

  const sceneRoot = document.getElementById('scene-root');
  const btnStart = rootEl.querySelector('#btn-start');
  const btnReplay = rootEl.querySelector('#btn-replay');
  const btnSettings = rootEl.querySelector('#btn-settings');
  const btnClose = rootEl.querySelector('#btn-close-settings');
  const backdrop = rootEl.querySelector('#settings-backdrop');
  const inputNames = rootEl.querySelector('#input-names');
  const settingsStats = rootEl.querySelector('#settings-stats');
  const btnSaveNames = rootEl.querySelector('#btn-save-names');
  const btnResetList = rootEl.querySelector('#btn-reset-list');
  const toggleExclude = rootEl.querySelector('#toggle-exclude');
  const toggleSound = rootEl.querySelector('#toggle-sound');
  const toggleCwInput = rootEl.querySelector('#toggle-cw-input');
  const bottomCta = rootEl.querySelector('.bottom-cta');
  const inputDuration = rootEl.querySelector('#input-duration');
  const durationValue = rootEl.querySelector('#duration-value');
  const btnCopyLink = rootEl.querySelector('#btn-copy-link');
  const countdownEl = rootEl.querySelector('#countdown');
  const winnerOverlay = rootEl.querySelector('#winner-overlay');
  const winnerNameEl = rootEl.querySelector('#winner-name');
  const confettiCanvas = rootEl.querySelector('#confetti-canvas');
  const toastEl = rootEl.querySelector('#toast');

  let toastTimer = null;
  let confettiRaf = null;
  let confettiPieces = [];

  function stopConfetti() {
    if (confettiRaf) {
      cancelAnimationFrame(confettiRaf);
      confettiRaf = null;
    }
    confettiPieces = [];
    confettiCanvas.hidden = true;
  }

  function startConfetti() {
    stopConfetti();
    const w = window.innerWidth;
    const h = window.innerHeight;
    confettiCanvas.width = w;
    confettiCanvas.height = h;
    confettiCanvas.hidden = false;
    const ctx = confettiCanvas.getContext('2d');

    confettiPieces = Array.from({ length: 140 }, (_, i) => {
      const fromLeft = i % 2 === 0;
      return {
        x: fromLeft ? w * 0.12 + Math.random() * w * 0.25 : w * 0.63 + Math.random() * w * 0.25,
        y: -20 - Math.random() * h * 0.35,
        vx: (fromLeft ? 1 : -1) * (1.2 + Math.random() * 3.8) + (Math.random() - 0.5) * 2.5,
        vy: 2.8 + Math.random() * 4.2,
        w: 10 + Math.random() * 10,
        h: 6 + Math.random() * 8,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.22,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      };
    });

    function draw() {
      ctx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
      for (const p of confettiPieces) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy = Math.min(8.5, p.vy + 0.04);
        p.vx *= 0.995;
        p.rot += p.vrot;
        if (p.y > confettiCanvas.height + 40) {
          p.y = -20;
          p.vy = 2.6 + Math.random() * 3.2;
          p.x = Math.random() * confettiCanvas.width;
        }
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      if (!confettiCanvas.hidden) {
        confettiRaf = requestAnimationFrame(draw);
      }
    }
    confettiRaf = requestAnimationFrame(draw);
  }

  function syncSettingsUI() {
    const all = getAllStudents();
    const eligibleCount = getEligibleCount();
    const excludedCount = getExcludedCount();
    const s = getSettings();

    settingsStats.textContent = `Tổng: ${all.length} học sinh • Còn lại: ${eligibleCount} (đã loại: ${excludedCount})`;
    toggleExclude.checked = Boolean(s.excludeWinners);
    toggleSound.checked = Boolean(s.soundEnabled);
    toggleCwInput.checked = s.crosswordHintEnabled !== false;
    inputDuration.value = String(s.durationSec);
    durationValue.textContent = `${Number(s.durationSec).toFixed(1).replace(/\.0$/, '')} giây`;
  }

  function populateNamesInput() {
    inputNames.value = getAllStudents()
      .map((s) => s.name)
      .join('\n');
  }

  function showToast(message, durationMs = 2600) {
    toastEl.textContent = message;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, durationMs);
  }

  function setStartLocked(locked) {
    btnStart.disabled = Boolean(locked);
    btnStart.classList.toggle('is-hidden', Boolean(locked));
  }

  function setSceneBlur(blurred) {
    sceneRoot?.classList.toggle('is-blurred', Boolean(blurred));
  }

  function showCountdown(value) {
    countdownEl.textContent = String(value);
    countdownEl.hidden = false;
    countdownEl.classList.remove('is-pop');
    void countdownEl.offsetWidth;
    countdownEl.classList.add('is-pop');
  }

  function hideCountdown() {
    countdownEl.hidden = true;
    countdownEl.classList.remove('is-pop');
  }

  function showWinner(name) {
    winnerNameEl.textContent = name;
    winnerOverlay.hidden = false;
    winnerOverlay.classList.remove('is-pop');
    void winnerOverlay.offsetWidth;
    winnerOverlay.classList.add('is-pop');
    startConfetti();
  }

  function hideWinner() {
    winnerOverlay.hidden = true;
    winnerOverlay.classList.remove('is-pop');
    stopConfetti();
  }

  function toggleSettings(force) {
    const isOpen = !backdrop.hidden;
    const nextOpen = typeof force === 'boolean' ? force : !isOpen;
    if (nextOpen) {
      populateNamesInput();
      syncSettingsUI();
    }
    backdrop.hidden = !nextOpen;
  }

  btnStart.addEventListener('click', () => onStartClick?.());
  btnReplay.addEventListener('click', () => onReplayClick?.());
  btnSettings.addEventListener('click', () => toggleSettings(true));
  btnClose.addEventListener('click', () => toggleSettings(false));
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) toggleSettings(false);
  });

  btnSaveNames.addEventListener('click', () => {
    onSaveNames?.(inputNames.value);
    populateNamesInput();
    syncSettingsUI();
  });

  btnResetList.addEventListener('click', () => {
    onResetList?.();
    populateNamesInput();
    syncSettingsUI();
  });

  toggleExclude.addEventListener('change', () => {
    onSettingsChange?.({ excludeWinners: toggleExclude.checked });
    syncSettingsUI();
  });

  toggleSound.addEventListener('change', () => {
    onSettingsChange?.({ soundEnabled: toggleSound.checked });
    syncSettingsUI();
  });

  toggleCwInput.addEventListener('change', () => {
    onSettingsChange?.({ crosswordHintEnabled: toggleCwInput.checked });
    syncSettingsUI();
  });

  inputDuration.addEventListener('input', () => {
    const val = Number(inputDuration.value);
    durationValue.textContent = `${val.toFixed(1).replace(/\.0$/, '')} giây`;
    onSettingsChange?.({ durationSec: val });
  });

  btnCopyLink.addEventListener('click', async () => {
    const names = inputNames.value
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const source = names.length >= 2 ? names : getAllStudents();
    const hash = encodeNamesToHash(source);
    const url = `${window.location.origin}${window.location.pathname}${hash}`;
    const ok = await copyText(url);
    showToast(ok ? 'Đã sao chép link chia sẻ!' : 'Không sao chép được link, hãy thử lại.');
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !backdrop.hidden) {
      e.preventDefault();
      toggleSettings(false);
      return;
    }

    if (e.code === 'Space' && backdrop.hidden && isRaceActive()) {
      const tag = document.activeElement?.tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT' || tag === 'BUTTON') {
        return;
      }
      e.preventDefault();
      onStartClick?.();
    }
  });

  syncSettingsUI();

  let raceVisible = true;
  let savedCountdownHidden = true;
  let savedWinnerHidden = true;
  let savedConfettiHidden = true;

  function setRaceVisible(visible) {
    if (visible === raceVisible) return;
    raceVisible = visible;
    if (!visible) {
      savedCountdownHidden = countdownEl.hidden;
      savedWinnerHidden = winnerOverlay.hidden;
      savedConfettiHidden = confettiCanvas.hidden;
      bottomCta.hidden = true;
      countdownEl.hidden = true;
      winnerOverlay.hidden = true;
      confettiCanvas.hidden = true;
    } else {
      bottomCta.hidden = false;
      countdownEl.hidden = savedCountdownHidden;
      winnerOverlay.hidden = savedWinnerHidden;
      confettiCanvas.hidden = savedConfettiHidden;
    }
  }

  return {
    showToast,
    toggleSettings,
    isSettingsOpen: () => !backdrop.hidden,
    setRaceVisible,
    syncSettingsUI,
    setStartLocked,
    setSceneBlur,
    showCountdown,
    hideCountdown,
    showWinner,
    hideWinner,
  };
}
