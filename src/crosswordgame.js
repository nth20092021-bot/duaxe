import {
  CROSSWORD_KEY_COL,
  CROSSWORD_KEYWORD,
  CROSSWORD_ROWS,
  CROSSWORD_TOTAL_COLS,
  checkKeywordAnswer,
  checkRowAnswer,
} from './crossword-data.js';

const CONFETTI_COLORS = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#ec4899', '#a855f7', '#facc15'];
const FLIP_STAGGER_MS = 80;
const AUTO_CLOSE_MS = 1000;
const WRONG_CLEAR_MS = 460;

function createCrosswordAudio() {
  let ctx = null;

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

  function playFlipBeep(stepIndex = 0) {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520 + stepIndex * 54, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.14, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    osc.connect(gain).connect(c.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  function playHintBeep() {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(740, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.09);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.11, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
    osc.connect(gain).connect(c.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  function playWrongBuzz() {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(175, now);
    osc.frequency.linearRampToValueAtTime(132, now + 0.18);
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(580, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.09, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    osc.connect(filter).connect(gain).connect(c.destination);
    osc.start(now);
    osc.stop(now + 0.24);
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

  return { playFlipBeep, playHintBeep, playWrongBuzz, playFanfare };
}

function prefersReducedMotion() {
  return Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

function toUpperVi(str) {
  return String(str ?? '').toLocaleUpperCase('vi-VN');
}

export function createCrosswordGame(rootEl, { getSettings, isActive, isSettingsOpen }) {
  const audio = createCrosswordAudio();

  const solvedRows = new Set();
  const hintedByRow = new Map();
  let activeRowId = null;
  let keywordSolved = false;
  let isComposing = false;
  let focusToken = 0;

  let flipTimers = [];
  let pendingCloseTimer = null;
  let wrongResetTimer = null;
  let flyTimers = [];
  let activeFlyEls = [];
  let confettiRaf = null;
  let confettiPieces = [];

  rootEl.innerHTML = `
    <canvas id="cw-confetti" class="cw-confetti" hidden></canvas>

    <div class="cw-shell">
      <div id="cw-keyword-bar" class="cw-keyword-bar" aria-live="polite">
        <span class="cw-keyword-title">TỪ KHÓA:</span>
        <div id="cw-keyword-slots" class="cw-keyword-slots"></div>
        <div class="cw-kw-actions">
          <button id="cw-btn-guess-keyword" class="cw-btn-keyword" type="button">Đoán từ khóa</button>
          <button id="cw-btn-reset" class="cw-btn-reset" type="button">Chơi lại</button>
        </div>
      </div>

      <div class="cw-stage">
        <div class="cw-grid-wrap">
          <div id="cw-grid" class="cw-grid" role="grid" aria-label="Bảng ô chữ Tin học 12"></div>
        </div>
      </div>
    </div>

    <div id="cw-focus-backdrop" class="cw-focus-backdrop" aria-hidden="true"></div>

    <div id="cw-question-card" class="cw-question-card" role="region" aria-live="polite">
      <div class="cw-q-head">
        <span id="cw-q-badge" class="cw-q-badge"></span>
        <button id="cw-btn-close-focus" class="cw-q-close" type="button" aria-label="Đóng câu hỏi">✕</button>
      </div>
      <p id="cw-question-text" class="cw-question-text"></p>
    </div>

    <div id="cw-focus-actions" class="cw-focus-actions">
      <button id="cw-btn-check" class="cw-btn-focus-check" type="button">Kiểm tra</button>
      <button id="cw-btn-reveal" class="cw-btn-focus-reveal" type="button">Hiện đáp án</button>
      <button id="cw-btn-hint" class="cw-btn-focus-hint" type="button">Gợi ý chữ</button>
    </div>

    <div id="cw-keyword-modal" class="cw-modal-backdrop" hidden>
      <div class="cw-modal" role="dialog" aria-modal="true" aria-labelledby="cw-kw-modal-title">
        <div class="cw-modal-head">
          <h2 id="cw-kw-modal-title" class="cw-modal-title">Đoán từ khóa cột dọc</h2>
          <button id="cw-btn-close-kw" class="cw-btn-close-modal" type="button" aria-label="Đóng hộp thoại">✕</button>
        </div>
        <p class="cw-modal-sub">Từ khóa gồm <strong>7 chữ cái</strong> (nhập có dấu hoặc không dấu đều được).</p>
        <form id="cw-kw-form" class="cw-answer-form" autocomplete="off">
          <input id="cw-kw-input" class="cw-answer-input" type="text" placeholder="Ví dụ: BẢNG MÀU" aria-label="Nhập từ khóa" />
          <button class="cw-btn-check" type="submit">Xác nhận</button>
        </form>
      </div>
    </div>

    <div id="cw-win-overlay" class="cw-win-overlay" role="status" aria-live="polite" hidden>
      <div id="cw-win-word" class="cw-win-word">${CROSSWORD_KEYWORD.display}</div>
      <button id="cw-btn-win-replay" class="cw-btn-win-replay" type="button">Chơi lại</button>
    </div>
  `;

  const keywordSlotsEl = rootEl.querySelector('#cw-keyword-slots');
  const gridEl = rootEl.querySelector('#cw-grid');
  const backdropEl = rootEl.querySelector('#cw-focus-backdrop');
  const questionCardEl = rootEl.querySelector('#cw-question-card');
  const qBadgeEl = rootEl.querySelector('#cw-q-badge');
  const qTextEl = rootEl.querySelector('#cw-question-text');
  const btnCloseFocus = rootEl.querySelector('#cw-btn-close-focus');
  const focusActionsEl = rootEl.querySelector('#cw-focus-actions');
  const btnCheck = rootEl.querySelector('#cw-btn-check');
  const btnReveal = rootEl.querySelector('#cw-btn-reveal');
  const btnHint = rootEl.querySelector('#cw-btn-hint');
  const btnGuessKeyword = rootEl.querySelector('#cw-btn-guess-keyword');
  const btnReset = rootEl.querySelector('#cw-btn-reset');
  const kwModal = rootEl.querySelector('#cw-keyword-modal');
  const btnCloseKw = rootEl.querySelector('#cw-btn-close-kw');
  const kwForm = rootEl.querySelector('#cw-kw-form');
  const kwInput = rootEl.querySelector('#cw-kw-input');
  const winOverlay = rootEl.querySelector('#cw-win-overlay');
  const btnWinReplay = rootEl.querySelector('#cw-btn-win-replay');
  const confettiCanvas = rootEl.querySelector('#cw-confetti');

  const rowEls = new Map();
  const cellEls = new Map();
  const kwSlotEls = [];

  function isSoundOn() {
    return getSettings().soundEnabled !== false;
  }

  function isHintEnabled() {
    return getSettings().crosswordHintEnabled !== false;
  }

  function getHintSet(rowId) {
    let set = hintedByRow.get(rowId);
    if (!set) {
      set = new Set();
      hintedByRow.set(rowId, set);
    }
    return set;
  }

  function clearFocusTimers() {
    clearTimeout(pendingCloseTimer);
    pendingCloseTimer = null;
    clearTimeout(wrongResetTimer);
    wrongResetTimer = null;
  }

  function clearAllTimers() {
    clearFocusTimers();
    for (const id of flipTimers) clearTimeout(id);
    flipTimers = [];
    for (const id of flyTimers) clearTimeout(id);
    flyTimers = [];
    for (const el of activeFlyEls) el.remove();
    activeFlyEls = [];
  }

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
        x: fromLeft ? w * 0.1 + Math.random() * w * 0.25 : w * 0.65 + Math.random() * w * 0.25,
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
      if (!confettiCanvas.hidden) confettiRaf = requestAnimationFrame(draw);
    }
    confettiRaf = requestAnimationFrame(draw);
  }

  function triggerShake(el) {
    el.classList.remove('is-shake');
    void el.offsetWidth;
    el.classList.add('is-shake');
  }

  function buildBoard() {
    keywordSlotsEl.innerHTML = '';
    kwSlotEls.length = 0;
    CROSSWORD_KEYWORD.letters.forEach((letter, idx) => {
      const slot = document.createElement('div');
      slot.className = 'cw-kw-slot';
      slot.setAttribute('aria-label', `Chữ khóa ${idx + 1}`);
      slot.innerHTML = `
        <div class="cw-kw-slot-inner">
          <div class="cw-kw-face cw-kw-front">_</div>
          <div class="cw-kw-face cw-kw-back">${letter}</div>
        </div>
      `;
      keywordSlotsEl.appendChild(slot);
      kwSlotEls.push(slot);
      if (idx === 3) {
        const gap = document.createElement('span');
        gap.className = 'cw-kw-gap';
        gap.setAttribute('aria-hidden', 'true');
        keywordSlotsEl.appendChild(gap);
      }
    });

    gridEl.innerHTML = '';
    rowEls.clear();
    cellEls.clear();

    CROSSWORD_ROWS.forEach((row) => {
      const rowEl = document.createElement('div');
      rowEl.className = 'cw-row';
      rowEl.setAttribute('role', 'row');
      rowEl.dataset.rowId = String(row.id);

      const numBtn = document.createElement('button');
      numBtn.type = 'button';
      numBtn.className = 'cw-row-num';
      numBtn.textContent = String(row.id);
      numBtn.setAttribute('aria-label', `Chọn hàng số ${row.id}`);
      numBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (activeRowId === row.id) {
          closeFocus();
        } else {
          openFocus(row.id);
        }
      });
      rowEl.appendChild(numBtn);

      const startCol = CROSSWORD_KEY_COL - row.keyIndex + 1;
      const cellsList = [];

      for (let col = 1; col <= CROSSWORD_TOTAL_COLS; col++) {
        const letterIdx = col - startCol;
        if (letterIdx < 0 || letterIdx >= row.cells.length) {
          const spacer = document.createElement('div');
          spacer.className = 'cw-cell-empty';
          spacer.setAttribute('aria-hidden', 'true');
          rowEl.appendChild(spacer);
          continue;
        }

        const isKey = col === CROSSWORD_KEY_COL;
        const cell = document.createElement('div');
        cell.className = isKey ? 'cw-cell cw-cell-key' : 'cw-cell';
        cell.setAttribute('role', 'gridcell');

        const inner = document.createElement('div');
        inner.className = 'cw-cell-inner';

        const front = document.createElement('div');
        front.className = 'cw-cell-front';

        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'cw-cell-input';
        input.autocomplete = 'off';
        input.setAttribute('autocorrect', 'off');
        input.setAttribute('autocapitalize', 'characters');
        input.setAttribute('spellcheck', 'false');
        input.setAttribute('tabindex', '-1');
        input.setAttribute('aria-label', `Hàng ${row.id} ô ${letterIdx + 1}`);
        front.appendChild(input);

        const back = document.createElement('div');
        back.className = 'cw-cell-back';
        back.textContent = row.cells[letterIdx];

        inner.appendChild(front);
        inner.appendChild(back);
        cell.appendChild(inner);

        const cellObj = { el: cell, input, isKey, letter: row.cells[letterIdx], idx: letterIdx };
        attachCellHandlers(row, cellObj, cellsList);

        cell.addEventListener('click', (e) => {
          if (activeRowId !== row.id) {
            e.stopPropagation();
            openFocus(row.id, letterIdx);
          } else if (!solvedRows.has(row.id) && !getHintSet(row.id).has(letterIdx)) {
            input.focus({ preventScroll: true });
          }
        });

        rowEl.appendChild(cell);
        cellsList.push(cellObj);
      }

      gridEl.appendChild(rowEl);
      rowEls.set(row.id, { rowEl, numBtn });
      cellEls.set(row.id, cellsList);
    });
  }

  function findNextEditableIdx(rowId, fromIdx, step = 1) {
    const cells = cellEls.get(rowId) ?? [];
    const hints = getHintSet(rowId);
    for (let i = fromIdx + step; i >= 0 && i < cells.length; i += step) {
      if (!hints.has(i)) return i;
    }
    return -1;
  }

  function focusFirstEditableCell(rowId, preferredIdx = -1) {
    if (solvedRows.has(rowId)) return;
    const cells = cellEls.get(rowId) ?? [];
    const hints = getHintSet(rowId);
    if (preferredIdx >= 0 && preferredIdx < cells.length && !hints.has(preferredIdx)) {
      cells[preferredIdx].input.focus({ preventScroll: true });
      return;
    }
    const firstEmpty = cells.find((c) => !hints.has(c.idx) && !c.input.value);
    const fallback = cells.find((c) => !hints.has(c.idx));
    (firstEmpty ?? fallback)?.input.focus({ preventScroll: true });
  }

  function commitChars(row, cellObj, cellsList, rawText) {
    const hints = getHintSet(row.id);
    const cleaned = Array.from(toUpperVi(rawText).replace(/\s+/g, ''));
    if (cleaned.length === 0) {
      cellObj.input.value = '';
      return;
    }
    if (cleaned.length === 1) {
      cellObj.input.value = cleaned[0];
      cellObj.el.classList.remove('is-wrong');
      const next = findNextEditableIdx(row.id, cellObj.idx, 1);
      if (next >= 0) cellsList[next].input.focus({ preventScroll: true });
      return;
    }
    // Multi-char input/paste: distribute sequentially across editable cells
    let cursor = cellObj.idx;
    let lastFilled = cursor;
    for (const ch of cleaned) {
      while (cursor < cellsList.length && hints.has(cursor)) cursor++;
      if (cursor >= cellsList.length) break;
      cellsList[cursor].input.value = ch;
      cellsList[cursor].el.classList.remove('is-wrong');
      lastFilled = cursor;
      cursor++;
    }
    const next = findNextEditableIdx(row.id, lastFilled, 1);
    cellsList[next >= 0 ? next : lastFilled]?.input.focus({ preventScroll: true });
  }

  function attachCellHandlers(row, cellObj, cellsList) {
    const { input } = cellObj;

    input.addEventListener('compositionstart', () => {
      isComposing = true;
    });

    input.addEventListener('compositionend', () => {
      isComposing = false;
      if (activeRowId !== row.id || solvedRows.has(row.id)) return;
      commitChars(row, cellObj, cellsList, input.value);
    });

    input.addEventListener('input', () => {
      if (isComposing) return;
      if (activeRowId !== row.id || solvedRows.has(row.id)) return;
      if (!input.value) return;
      commitChars(row, cellObj, cellsList, input.value);
    });

    input.addEventListener('keydown', (e) => {
      if (activeRowId !== row.id) return;
      if (e.key === 'Escape') return; // Handled globally
      if (isComposing || e.isComposing) return;

      if (e.key === 'Enter') {
        e.preventDefault();
        if (!solvedRows.has(row.id)) checkCurrentRow();
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        if (!solvedRows.has(row.id)) revealRow(row.id);
        return;
      }

      if (e.key === 'Backspace') {
        if (!input.value) {
          e.preventDefault();
          const prev = findNextEditableIdx(row.id, cellObj.idx, -1);
          if (prev >= 0) {
            cellsList[prev].input.value = '';
            cellsList[prev].el.classList.remove('is-wrong');
            cellsList[prev].input.focus({ preventScroll: true });
          }
        } else {
          cellObj.el.classList.remove('is-wrong');
        }
        return;
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const prev = findNextEditableIdx(row.id, cellObj.idx, -1);
        if (prev >= 0) cellsList[prev].input.focus({ preventScroll: true });
        return;
      }

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        const next = findNextEditableIdx(row.id, cellObj.idx, 1);
        if (next >= 0) cellsList[next].input.focus({ preventScroll: true });
      }
    });

    input.addEventListener('paste', (e) => {
      if (activeRowId !== row.id || solvedRows.has(row.id)) return;
      const text = e.clipboardData?.getData('text') ?? '';
      if (!text) return;
      e.preventDefault();
      commitChars(row, cellObj, cellsList, text);
    });
  }

  function updateKeywordSlot(rowIndex, revealed) {
    const slot = kwSlotEls[rowIndex];
    if (!slot) return;
    slot.classList.toggle('is-revealed', Boolean(revealed));
  }

  function updateKeywordBar() {
    CROSSWORD_ROWS.forEach((row, i) => {
      updateKeywordSlot(i, solvedRows.has(row.id) || keywordSolved);
    });
  }

  function syncSettings() {
    btnHint.hidden = !isHintEnabled();
  }

  function computeZoomMetrics(rowId) {
    const refs = rowEls.get(rowId);
    const cells = cellEls.get(rowId) ?? [];
    if (!refs || cells.length === 0) return null;

    const rowEl = refs.rowEl;
    // Measure from untransformed layout metrics so switching directly between rows stays exact
    const gridRect = gridEl.getBoundingClientRect();
    const rowW = rowEl.offsetWidth;
    const rowH = rowEl.offsetHeight;
    const rowCenterX = gridRect.left + rowEl.offsetLeft + rowW / 2;
    const rowCenterY = gridRect.top + rowEl.offsetTop + rowH / 2;

    let minX = Infinity;
    let maxX = -Infinity;
    for (const c of cells) {
      const left = c.el.offsetLeft;
      const right = left + c.el.offsetWidth;
      if (left < minX) minX = left;
      if (right > maxX) maxX = right;
    }

    const cellsW = Math.max(maxX - minX, 1);
    const cellH = Math.max(cells[0].el.offsetHeight, 1);
    const cellsCenterOffsetX = (minX + maxX) / 2 - rowW / 2;

    const maxW = window.innerWidth * 0.8;
    const maxH = Math.min(148, window.innerHeight * 0.165);
    const scale = Math.max(1.2, Math.min(1.52, maxW / cellsW, maxH / cellH));

    const targetX = window.innerWidth / 2;
    const targetY = window.innerHeight * 0.565;

    // translate3d(tx, ty, 0) scale(s) around center: screen = origin + p*s + t
    const tx = targetX - rowCenterX - cellsCenterOffsetX * scale;
    const ty = targetY - rowCenterY;

    const zoomedTop = targetY - (rowH * scale) / 2;
    const zoomedBottom = targetY + (rowH * scale) / 2;

    return { tx, ty, scale, zoomedTop, zoomedBottom };
  }

  function applyZoomPosition(rowId) {
    const refs = rowEls.get(rowId);
    const metrics = computeZoomMetrics(rowId);
    if (!refs || !metrics) return;

    refs.rowEl.style.setProperty('--zoom-tx', `${metrics.tx.toFixed(1)}px`);
    refs.rowEl.style.setProperty('--zoom-ty', `${metrics.ty.toFixed(1)}px`);
    refs.rowEl.style.setProperty('--zoom-scale', metrics.scale.toFixed(3));

    const qBottomPx = Math.max(16, window.innerHeight - metrics.zoomedTop + 26);
    const actionsTopPx = Math.min(window.innerHeight - 88, metrics.zoomedBottom + 26);
    questionCardEl.style.bottom = `${qBottomPx.toFixed(0)}px`;
    focusActionsEl.style.top = `${actionsTopPx.toFixed(0)}px`;
  }

  function updateFocusCard(row) {
    const isSolved = solvedRows.has(row.id);
    qBadgeEl.textContent = isSolved
      ? `Hàng ${row.id} · ${row.cells.length} ô chữ · Đã giải`
      : `Hàng ${row.id} · ${row.cells.length} ô chữ`;
    qBadgeEl.classList.toggle('is-solved', isSolved);
    qTextEl.textContent = row.question;
    focusActionsEl.classList.toggle('is-open', !isSolved);
    syncSettings();
  }

  function syncTabIndices(focusedRowId) {
    for (const [id, cells] of cellEls.entries()) {
      const hints = getHintSet(id);
      const editable = id === focusedRowId && !solvedRows.has(id);
      for (const c of cells) {
        c.input.tabIndex = editable && !hints.has(c.idx) ? 0 : -1;
        c.input.readOnly = !editable || hints.has(c.idx);
      }
    }
  }

  function openFocus(rowId, preferredCellIdx = -1) {
    const row = CROSSWORD_ROWS.find((r) => r.id === rowId);
    if (!row) return;

    focusToken++;
    clearFocusTimers();
    isComposing = false;
    activeRowId = rowId;

    rootEl.classList.add('is-focusing');
    backdropEl.classList.add('is-open');

    for (const [id, refs] of rowEls.entries()) {
      const isTarget = id === rowId;
      refs.rowEl.classList.toggle('is-zoomed', isTarget);
      refs.rowEl.classList.toggle('is-dimmed', !isTarget);
      if (!isTarget) {
        refs.rowEl.style.removeProperty('--zoom-tx');
        refs.rowEl.style.removeProperty('--zoom-ty');
        refs.rowEl.style.removeProperty('--zoom-scale');
      }
    }

    applyZoomPosition(rowId);
    updateFocusCard(row);
    questionCardEl.classList.add('is-open');
    syncTabIndices(rowId);

    const tokenAtOpen = focusToken;
    if (!solvedRows.has(rowId)) {
      const delay = prefersReducedMotion() ? 0 : 90;
      const tid = setTimeout(() => {
        if (tokenAtOpen === focusToken && activeRowId === rowId) {
          focusFirstEditableCell(rowId, preferredCellIdx);
        }
      }, delay);
      flipTimers.push(tid);
    }
  }

  function closeFocus() {
    if (activeRowId === null) return;
    focusToken++;
    clearFocusTimers();
    isComposing = false;
    activeRowId = null;

    rootEl.classList.remove('is-focusing');
    backdropEl.classList.remove('is-open');
    questionCardEl.classList.remove('is-open');
    focusActionsEl.classList.remove('is-open');

    for (const refs of rowEls.values()) {
      refs.rowEl.classList.remove('is-zoomed', 'is-dimmed');
      refs.rowEl.style.removeProperty('--zoom-tx');
      refs.rowEl.style.removeProperty('--zoom-ty');
      refs.rowEl.style.removeProperty('--zoom-scale');
    }

    for (const cells of cellEls.values()) {
      for (const c of cells) {
        c.el.classList.remove('is-wrong', 'is-shake');
      }
    }

    syncTabIndices(null);
    if (document.activeElement?.classList.contains('cw-cell-input')) {
      document.activeElement.blur();
    }
  }

  function flyKeyLetterToBar(row, keyCellObj, rowIndex) {
    if (prefersReducedMotion() || !keyCellObj) {
      updateKeywordSlot(rowIndex, true);
      return;
    }
    const targetSlot = kwSlotEls[rowIndex];
    if (!targetSlot) {
      updateKeywordSlot(rowIndex, true);
      return;
    }

    const fromRect = keyCellObj.el.getBoundingClientRect();
    const toRect = targetSlot.getBoundingClientRect();

    const flyEl = document.createElement('div');
    flyEl.className = 'cw-fly-letter';
    flyEl.textContent = row.keyLetter;
    flyEl.style.left = `${fromRect.left}px`;
    flyEl.style.top = `${fromRect.top}px`;
    flyEl.style.width = `${fromRect.width}px`;
    flyEl.style.height = `${fromRect.height}px`;
    flyEl.style.fontSize = `${Math.round(fromRect.height * 0.56)}px`;
    flyEl.style.transform = 'translate3d(0, 0, 0) scale(1)';
    rootEl.appendChild(flyEl);
    activeFlyEls.push(flyEl);

    const dx = toRect.left + toRect.width / 2 - (fromRect.left + fromRect.width / 2);
    const dy = toRect.top + toRect.height / 2 - (fromRect.top + fromRect.height / 2);
    const scale = toRect.width / Math.max(fromRect.width, 1);

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        flyEl.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
      });
    });

    const tid = setTimeout(() => {
      updateKeywordSlot(rowIndex, true);
      flyEl.style.opacity = '0';
      const rmTid = setTimeout(() => {
        flyEl.remove();
        activeFlyEls = activeFlyEls.filter((el) => el !== flyEl);
      }, 140);
      flyTimers.push(rmTid);
    }, 560);
    flyTimers.push(tid);
  }

  function revealRow(rowId, { autoClose = true } = {}) {
    const rowIndex = CROSSWORD_ROWS.findIndex((r) => r.id === rowId);
    const row = CROSSWORD_ROWS[rowIndex];
    if (!row || solvedRows.has(rowId)) return;

    solvedRows.add(rowId);
    clearTimeout(wrongResetTimer);
    wrongResetTimer = null;

    const refs = rowEls.get(rowId);
    const cells = cellEls.get(rowId) ?? [];
    refs?.rowEl.classList.add('is-solved');
    syncTabIndices(activeRowId);

    if (activeRowId === rowId) {
      updateFocusCard(row);
    }

    const reduced = prefersReducedMotion();
    const myToken = focusToken;
    let keyFlipDelay = 0;

    cells.forEach((cellObj, idx) => {
      cellObj.el.classList.remove('is-wrong', 'is-shake');
      cellObj.input.value = cellObj.letter;
      cellObj.input.readOnly = true;
      const delay = reduced ? 0 : idx * FLIP_STAGGER_MS;
      if (cellObj.isKey) keyFlipDelay = delay;

      const tid = setTimeout(() => {
        cellObj.el.classList.add('is-flipped');
        if (isSoundOn()) audio.playFlipBeep(idx);
      }, delay);
      flipTimers.push(tid);
    });

    const keyCellObj = cells.find((c) => c.isKey);
    const flyStartTid = setTimeout(() => {
      flyKeyLetterToBar(row, keyCellObj, rowIndex);
    }, keyFlipDelay + (reduced ? 0 : 120));
    flyTimers.push(flyStartTid);

    if (autoClose && activeRowId === rowId) {
      pendingCloseTimer = setTimeout(() => {
        if (myToken === focusToken && activeRowId === rowId) {
          closeFocus();
        }
      }, AUTO_CLOSE_MS);
    }
  }

  function checkCurrentRow() {
    if (activeRowId === null || solvedRows.has(activeRowId)) return;
    const row = CROSSWORD_ROWS.find((r) => r.id === activeRowId);
    const cells = cellEls.get(activeRowId) ?? [];
    if (!row) return;

    const guess = cells.map((c) => c.input.value).join('');
    if (checkRowAnswer(row, guess)) {
      revealRow(row.id, { autoClose: true });
      return;
    }

    if (isSoundOn()) audio.playWrongBuzz();
    const hints = getHintSet(row.id);
    cells.forEach((c) => {
      if (!hints.has(c.idx)) {
        c.el.classList.add('is-wrong');
        triggerShake(c.el);
      }
    });

    const myToken = focusToken;
    clearTimeout(wrongResetTimer);
    wrongResetTimer = setTimeout(() => {
      if (myToken !== focusToken || activeRowId !== row.id || solvedRows.has(row.id)) return;
      cells.forEach((c) => {
        if (!hints.has(c.idx)) {
          c.input.value = '';
          c.el.classList.remove('is-wrong', 'is-shake');
        }
      });
      focusFirstEditableCell(row.id);
    }, WRONG_CLEAR_MS);
  }

  function giveHintLetter() {
    if (activeRowId === null || solvedRows.has(activeRowId)) return;
    const row = CROSSWORD_ROWS.find((r) => r.id === activeRowId);
    const cells = cellEls.get(activeRowId) ?? [];
    if (!row) return;

    const hints = getHintSet(row.id);
    const candidates = cells.filter((c) => !hints.has(c.idx));
    if (candidates.length === 0) return;

    const pick = candidates[Math.floor(Math.random() * candidates.length)];
    hints.add(pick.idx);
    pick.input.value = pick.letter;
    pick.input.readOnly = true;
    pick.input.tabIndex = -1;
    pick.el.classList.remove('is-wrong', 'is-shake');
    pick.el.classList.add('is-hinted');
    if (isSoundOn()) audio.playHintBeep();

    const currentGuess = cells.map((c) => c.input.value).join('');
    if (hints.size >= cells.length || checkRowAnswer(row, currentGuess)) {
      revealRow(row.id, { autoClose: true });
    } else {
      focusFirstEditableCell(row.id);
    }
  }

  function openKeywordModal() {
    if (keywordSolved) return;
    kwModal.hidden = false;
    kwInput.value = '';
    setTimeout(() => kwInput.focus(), 20);
  }

  function closeKeywordModal() {
    kwModal.hidden = true;
  }

  function revealKeywordWin() {
    keywordSolved = true;
    closeKeywordModal();
    closeFocus();

    const reduced = prefersReducedMotion();
    CROSSWORD_ROWS.forEach((row, idx) => {
      const keyCell = (cellEls.get(row.id) ?? []).find((c) => c.isKey);
      if (keyCell && !keyCell.el.classList.contains('is-flipped')) {
        const tid = setTimeout(() => {
          keyCell.el.classList.add('is-flipped', 'is-key-won');
          if (isSoundOn()) audio.playFlipBeep(idx);
        }, reduced ? 0 : idx * FLIP_STAGGER_MS);
        flipTimers.push(tid);
      } else if (keyCell) {
        keyCell.el.classList.add('is-key-won');
      }
    });

    updateKeywordBar();
    if (isSoundOn()) audio.playFanfare();
    winOverlay.hidden = false;
    winOverlay.classList.remove('is-pop');
    void winOverlay.offsetWidth;
    winOverlay.classList.add('is-pop');
    startConfetti();
  }

  function reset() {
    focusToken++;
    clearAllTimers();
    stopConfetti();
    solvedRows.clear();
    hintedByRow.clear();
    keywordSolved = false;
    isComposing = false;
    activeRowId = null;

    rootEl.classList.remove('is-focusing');
    backdropEl.classList.remove('is-open');
    questionCardEl.classList.remove('is-open');
    focusActionsEl.classList.remove('is-open');
    closeKeywordModal();
    winOverlay.hidden = true;
    winOverlay.classList.remove('is-pop');

    for (const refs of rowEls.values()) {
      refs.rowEl.classList.remove('is-zoomed', 'is-dimmed', 'is-solved');
      refs.rowEl.style.removeProperty('--zoom-tx');
      refs.rowEl.style.removeProperty('--zoom-ty');
      refs.rowEl.style.removeProperty('--zoom-scale');
    }
    for (const list of cellEls.values()) {
      for (const c of list) {
        c.el.classList.remove('is-flipped', 'is-key-won', 'is-hinted', 'is-wrong', 'is-shake');
        c.input.value = '';
        c.input.readOnly = true;
        c.input.tabIndex = -1;
      }
    }
    updateKeywordBar();
    syncSettings();
  }

  backdropEl.addEventListener('click', closeFocus);
  btnCloseFocus.addEventListener('click', closeFocus);
  btnCheck.addEventListener('click', checkCurrentRow);
  btnReveal.addEventListener('click', () => {
    if (activeRowId !== null) revealRow(activeRowId, { autoClose: true });
  });
  btnHint.addEventListener('click', giveHintLetter);

  btnGuessKeyword.addEventListener('click', openKeywordModal);
  btnCloseKw.addEventListener('click', closeKeywordModal);
  kwModal.addEventListener('click', (e) => {
    if (e.target === kwModal) closeKeywordModal();
  });

  kwForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (checkKeywordAnswer(kwInput.value)) {
      revealKeywordWin();
    } else {
      if (isSoundOn()) audio.playWrongBuzz();
      triggerShake(kwInput);
      kwInput.select();
    }
  });

  btnReset.addEventListener('click', reset);
  btnWinReplay.addEventListener('click', reset);

  window.addEventListener('resize', () => {
    if (activeRowId !== null && isActive()) {
      applyZoomPosition(activeRowId);
    }
  });

  window.addEventListener('keydown', (e) => {
    if (!isActive() || isSettingsOpen()) return;

    if (e.key === 'Escape') {
      if (!kwModal.hidden) {
        e.preventDefault();
        closeKeywordModal();
        return;
      }
      if (activeRowId !== null) {
        e.preventDefault();
        closeFocus();
      }
      return;
    }

    const tag = document.activeElement?.tagName;
    const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

    if (!typing && kwModal.hidden && /^[1-7]$/.test(e.key)) {
      e.preventDefault();
      const targetId = Number(e.key);
      if (activeRowId === targetId) {
        closeFocus();
      } else {
        openFocus(targetId);
      }
      return;
    }

    if (e.code === 'Space' && !typing && tag !== 'BUTTON' && kwModal.hidden) {
      if (activeRowId !== null && !solvedRows.has(activeRowId)) {
        e.preventDefault();
        revealRow(activeRowId, { autoClose: true });
      }
    }
  });

  buildBoard();
  updateKeywordBar();
  syncSettings();

  return {
    syncSettings,
    reset,
    getState: () => ({
      solvedRowIds: [...solvedRows].sort((a, b) => a - b),
      activeRowId,
      keywordSolved,
      hintEnabled: isHintEnabled(),
      hintedCells: Object.fromEntries(
        [...hintedByRow.entries()].map(([rowId, set]) => [rowId, [...set].sort((a, b) => a - b)])
      ),
    }),
  };
}
