export const MIN_STUDENTS = 2;
export const MAX_STUDENTS = 60;
export const MIN_DURATION_SEC = 5;
export const MAX_DURATION_SEC = 8;
export const STORAGE_KEY = 'race-picker:students:v2';
export const SETTINGS_KEY = 'race-picker:settings:v1';
export const EXCLUDED_KEY = 'race-picker:excluded:v1';

export const DEFAULT_SETTINGS = {
  excludeWinners: true,
  durationSec: 6.5,
  soundEnabled: true,
  crosswordInputEnabled: true,
  crosswordHintEnabled: true,
};

export const DEFAULT_STUDENT_NAMES = [
  'Thiên Ái',
  'Hải Anh',
  'Minh Anh',
  'Minh Châu',
  'Diễm Chi',
  'Khải Hoàn',
  'Se Kinl',
  'Nhã Kỳ',
  'Bảo Linh',
  'Trúc Linh',
  'Gia Mẫn',
  'Bảo Nghi',
  'Ánh Ngọc',
  'Thiên Ngọc',
  'Hoàng Nhân',
  'Tâm Như',
  'Thảo Như',
  'Phúc Ni',
  'Hoàng Phúc',
  'Hoàng Quân',
  'Ngọc Thuận',
  'Anh Thư',
  'Minh Thư',
  'Bảo Thy',
  'Phương Trang',
  'Minh Triết',
  'Thanh Vy',
  'Tường Vy',
  'Thanh Xuân',
];

export const DEFAULT_COUNT = DEFAULT_STUDENT_NAMES.length;

function clampCount(count) {
  const n = Math.round(Number(count) || DEFAULT_COUNT);
  return Math.max(MIN_STUDENTS, Math.min(MAX_STUDENTS, n));
}

function hslToHex(h, s, l) {
  const sNorm = s / 100;
  const lNorm = l / 100;
  const c = (1 - Math.abs(2 * lNorm - 1)) * sNorm;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = lNorm - c / 2;

  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  const toHex = (v) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

// Golden-angle hue stepping prevents adjacent lanes from sharing similar colors.
export function getStudentColor(index) {
  const hue = (index * 137.508) % 360;
  const sat = 74 + (index % 3) * 4;
  const light = 46 + (index % 2) * 8;
  return hslToHex(hue, sat, light);
}

export function formatShortName(name, maxLen = 14) {
  const clean = String(name ?? '').trim().replace(/\s+/g, ' ');
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

export function createDefaultStudents(count = DEFAULT_COUNT) {
  const safeCount = clampCount(count);
  return Array.from({ length: safeCount }, (_, i) => {
    const name = DEFAULT_STUDENT_NAMES[i] ?? `HS ${i + 1}`;
    return {
      id: `hs-${i + 1}`,
      name,
      shortName: formatShortName(name),
      color: getStudentColor(i),
    };
  });
}

export function normalizeStudents(list) {
  const source = Array.isArray(list) ? list : [];
  const cleaned = [];

  for (const item of source) {
    if (cleaned.length >= MAX_STUDENTS) break;
    const rawName = typeof item === 'string' ? item : item?.name;
    const name = String(rawName ?? '').trim().replace(/\s+/g, ' ');
    if (!name) continue;
    const idx = cleaned.length;
    const color =
      typeof item === 'object' && /^#[0-9a-fA-F]{6}$/.test(item?.color ?? '')
        ? item.color
        : getStudentColor(idx);
    cleaned.push({
      id: typeof item === 'object' && item?.id ? String(item.id) : `hs-${idx + 1}`,
      name,
      shortName: formatShortName(name),
      color,
    });
  }

  while (cleaned.length < MIN_STUDENTS) {
    const idx = cleaned.length;
    const name = DEFAULT_STUDENT_NAMES[idx] ?? `HS ${idx + 1}`;
    cleaned.push({
      id: `hs-${idx + 1}`,
      name,
      shortName: formatShortName(name),
      color: getStudentColor(idx),
    });
  }

  return cleaned;
}

export function parseNamesText(text) {
  const lines = String(text ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return normalizeStudents(lines);
}

export function loadStudents(storage = globalThis.localStorage) {
  try {
    if (!storage) return createDefaultStudents(DEFAULT_COUNT);
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) {
      const defaults = createDefaultStudents(DEFAULT_COUNT);
      saveStudents(defaults, storage);
      return defaults;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      const defaults = createDefaultStudents(DEFAULT_COUNT);
      saveStudents(defaults, storage);
      return defaults;
    }
    return normalizeStudents(parsed);
  } catch {
    return createDefaultStudents(DEFAULT_COUNT);
  }
}

export function saveStudents(students, storage = globalThis.localStorage) {
  const normalized = normalizeStudents(students);
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage quota/privacy-mode errors so the scene stays usable.
  }
  return normalized;
}

export function normalizeSettings(input) {
  const src = input && typeof input === 'object' ? input : {};
  const rawDuration = Number(src.durationSec);
  const durationSec = Number.isFinite(rawDuration)
    ? Math.max(MIN_DURATION_SEC, Math.min(MAX_DURATION_SEC, Math.round(rawDuration * 2) / 2))
    : DEFAULT_SETTINGS.durationSec;

  return {
    excludeWinners:
      typeof src.excludeWinners === 'boolean'
        ? src.excludeWinners
        : DEFAULT_SETTINGS.excludeWinners,
    durationSec,
    soundEnabled:
      typeof src.soundEnabled === 'boolean' ? src.soundEnabled : DEFAULT_SETTINGS.soundEnabled,
    crosswordInputEnabled:
      typeof src.crosswordInputEnabled === 'boolean'
        ? src.crosswordInputEnabled
        : DEFAULT_SETTINGS.crosswordInputEnabled,
    crosswordHintEnabled:
      typeof src.crosswordHintEnabled === 'boolean'
        ? src.crosswordHintEnabled
        : DEFAULT_SETTINGS.crosswordHintEnabled,
  };
}

export function loadSettings(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return normalizeSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings, storage = globalThis.localStorage) {
  const normalized = normalizeSettings(settings);
  try {
    storage?.setItem(SETTINGS_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage errors
  }
  return normalized;
}

export function loadExcludedIds(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(EXCLUDED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? [...new Set(parsed.map(String))] : [];
  } catch {
    return [];
  }
}

export function saveExcludedIds(ids, storage = globalThis.localStorage) {
  const unique = [...new Set((Array.isArray(ids) ? ids : []).map(String))];
  try {
    storage?.setItem(EXCLUDED_KEY, JSON.stringify(unique));
  } catch {
    // Ignore storage errors
  }
  return unique;
}

export function getEligibleStudents(allStudents, excludedIds, excludeWinners = true) {
  if (!excludeWinners) return allStudents.slice();
  const excludedSet = new Set(excludedIds);
  return allStudents.filter((s) => !excludedSet.has(s.id));
}

function bytesToBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64 =
    typeof btoa === 'function' ? btoa(binary) : Buffer.from(bytes).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64url) {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const b64 = padded + '='.repeat(padLen);
  if (typeof atob === 'function') {
    const binary = atob(b64);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

export function encodeNamesToHash(studentsOrNames) {
  const names = (Array.isArray(studentsOrNames) ? studentsOrNames : [])
    .map((item) => (typeof item === 'string' ? item : item?.name))
    .map((n) => String(n ?? '').trim().replace(/\s+/g, ' '))
    .filter(Boolean)
    .slice(0, MAX_STUDENTS);
  const bytes = new TextEncoder().encode(names.join('\n'));
  return `#list=${bytesToBase64Url(bytes)}`;
}

export function decodeNamesFromHash(hash) {
  if (!hash || typeof hash !== 'string') return null;
  const match = hash.match(/(?:^#|&)list=([A-Za-z0-9\-_]+)/);
  if (!match) return null;
  try {
    const bytes = base64UrlToBytes(match[1]);
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    const lines = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (lines.length === 0) return null;
    return normalizeStudents(lines);
  } catch {
    return null;
  }
}
