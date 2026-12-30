import './style.css';
import './crossword.css';
import {
  createDefaultStudents,
  decodeNamesFromHash,
  getEligibleStudents,
  loadExcludedIds,
  loadSettings,
  loadStudents,
  parseNamesText,
  saveExcludedIds,
  saveSettings,
  saveStudents,
} from './data.js';
import { createRaceScene } from './scene.js';
import { createRaceController, startRace } from './race.js';
import { createCrosswordGame } from './crosswordgame.js';
import { createTransitionController } from './transition.js';
import { createUI } from './ui.js';

export { startRace };

let activeMode = 'race'; // 'race' | 'crossword'
let settings = loadSettings();
let allStudents = null;
let excludedIds = [];
let loadedFromHash = false;

const fromHash = decodeNamesFromHash(window.location.hash);
if (fromHash) {
  allStudents = saveStudents(fromHash);
  excludedIds = saveExcludedIds([]);
  loadedFromHash = true;
} else {
  allStudents = loadStudents();
  const validIds = new Set(allStudents.map((s) => s.id));
  excludedIds = loadExcludedIds().filter((id) => validIds.has(id));
}

function resolveActiveStudents(autoResetIfEmpty = true) {
  let eligible = getEligibleStudents(allStudents, excludedIds, settings.excludeWinners);
  if (eligible.length === 0 && autoResetIfEmpty) {
    excludedIds = saveExcludedIds([]);
    eligible = allStudents.slice();
    return { students: eligible, autoReset: true };
  }
  return { students: eligible, autoReset: false };
}

let activeStudents = resolveActiveStudents(true).students;

const sceneRoot = document.getElementById('scene-root');
const crosswordRoot = document.getElementById('crossword-root');
const uiRoot = document.getElementById('ui-root');
const modeSwitcher = document.getElementById('mode-switcher');
const tabRace = document.getElementById('tab-race');
const tabCrossword = document.getElementById('tab-crossword');

if (!window.__INAPP_BLOCKED__ && sceneRoot && crosswordRoot && uiRoot) {
  initApp();
}

function initApp() {

const sceneApi = createRaceScene(sceneRoot, activeStudents);
let race = null;
let ui = null;
let crossword = null;
let transition = null;

function refreshGrid(autoToast = true) {
  const res = resolveActiveStudents(true);
  activeStudents = res.students;
  sceneApi.rebuild(activeStudents);
  ui?.syncSettingsUI();
  if (res.autoReset && autoToast) {
    ui?.showToast('Đã chọn hết danh sách — tự động đặt lại vòng mới!');
  }
}

function handleReplayOrResetToGrid() {
  race.reset();
  refreshGrid(true);
}

ui = createUI(uiRoot, {
  getAllStudents: () => allStudents,
  getEligibleCount: () =>
    getEligibleStudents(allStudents, excludedIds, settings.excludeWinners).length,
  getExcludedCount: () => excludedIds.length,
  getSettings: () => settings,
  isRaceActive: () => activeMode === 'race' && !transition?.isTransitioning(),
  onStartClick: () => {
    if (activeMode !== 'race' || transition?.isTransitioning() || race.isBusy()) return;
    if (race.getState().state === 'finished') {
      handleReplayOrResetToGrid();
    }
    race.startRace();
  },
  onReplayClick: () => {
    handleReplayOrResetToGrid();
  },
  onSaveNames: (rawText) => {
    allStudents = saveStudents(parseNamesText(rawText));
    excludedIds = saveExcludedIds([]);
    race.reset();
    refreshGrid(false);
    ui.showToast(`Đã lưu danh sách ${allStudents.length} học sinh!`);
  },
  onResetList: () => {
    excludedIds = saveExcludedIds([]);
    race.reset();
    refreshGrid(false);
    ui.showToast(`Đã đặt lại toàn bộ ${allStudents.length} học sinh!`);
  },
  onSettingsChange: (partial) => {
    const prevExclude = settings.excludeWinners;
    settings = saveSettings({ ...settings, ...partial });
    race.setSoundEnabled(settings.soundEnabled);
    crossword?.syncSettings();
    if (
      partial.excludeWinners !== undefined &&
      partial.excludeWinners !== prevExclude &&
      !race.isBusy()
    ) {
      race.reset();
      refreshGrid(false);
    }
  },
});

race = createRaceController(sceneApi, ui, {
  getSettings: () => settings,
  onWinnerFinished: (student) => {
    if (settings.excludeWinners && student?.id) {
      excludedIds = saveExcludedIds([...excludedIds, student.id]);
      ui.syncSettingsUI();
    }
  },
});

crossword = createCrosswordGame(crosswordRoot, {
  getSettings: () => settings,
  isActive: () => activeMode === 'crossword' && !transition?.isTransitioning(),
  isSettingsOpen: () => ui.isSettingsOpen(),
});

function applyModeDOM(mode) {
  const next = mode === 'crossword' ? 'crossword' : 'race';
  activeMode = next;
  const isRace = next === 'race';

  // Keep #scene-root visible in both modes so the shared golden-hour sky renders behind Crossword!
  sceneRoot.hidden = false;
  crosswordRoot.hidden = isRace;
  ui.setRaceVisible(isRace);

  tabRace.classList.toggle('is-active', isRace);
  tabRace.setAttribute('aria-pressed', String(isRace));
  tabCrossword.classList.toggle('is-active', !isRace);
  tabCrossword.setAttribute('aria-pressed', String(!isRace));
}

transition = createTransitionController({
  sceneApi,
  crosswordRoot,
  raceUiRoot: uiRoot,
  modeSwitcherEl: modeSwitcher,
  ui,
  getSettings: () => settings,
  isRaceBusy: () => race.isBusy(),
  onModeApplied: applyModeDOM,
});

function setMode(mode, { instant = false } = {}) {
  const next = mode === 'crossword' ? 'crossword' : 'race';
  if (next === 'crossword') {
    return transition.goToCrossword({ instant });
  }
  return transition.goToRace({ instant });
}

tabRace.addEventListener('click', () => setMode('race'));
tabCrossword.addEventListener('click', () => setMode('crossword'));

if (loadedFromHash) {
  ui.showToast(`Đã nạp ${allStudents.length} học sinh từ link chia sẻ!`);
}

let lastTime = performance.now();
let fpsSmooth = 60;

function tick(now) {
  const rawDt = (now - lastTime) / 1000;
  lastTime = now;
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  if (rawDt > 0.001) {
    fpsSmooth = fpsSmooth * 0.92 + (1 / rawDt) * 0.08;
  }

  if (transition.isTransitioning()) {
    sceneApi.updateEnvironment(dt);
    transition.update(dt);
  } else if (activeMode === 'race') {
    race.update(dt);
  } else {
    sceneApi.updateEnvironment(dt);
    transition.update(dt);
  }

  // Single shared Three.js renderer powers both Race stadium and Crossword sky!
  sceneApi.render();
  requestAnimationFrame(tick);
}

window.addEventListener('resize', () => {
  sceneApi.resize();
  if (activeMode === 'crossword') {
    sceneApi.setSkyMode(true);
    sceneApi.setSkyCamera(0, 0);
  }
});

window.__APP__ = {
  ready: true,
  setMode,
  getMode: () => activeMode,
  getTransitionState: () => transition.getState(),
  startRace,
  resetRace: handleReplayOrResetToGrid,
  getCrosswordState: () => crossword.getState(),
  getStats: () => ({
    ...sceneApi.getStats(),
    fps: Math.round(fpsSmooth),
    ...race.getState(),
    transitionState: transition.getState(),
    totalStudents: allStudents.length,
    excludedCount: excludedIds.length,
    settings,
    mode: activeMode,
  }),
  getStudents: () => allStudents,
  rebuildWithCount(count) {
    allStudents = saveStudents(createDefaultStudents(count));
    excludedIds = saveExcludedIds([]);
    race.reset();
    refreshGrid(false);
    return sceneApi.getStats();
  },
};

requestAnimationFrame(tick);
}
