import assert from 'node:assert/strict';
import {
  DEFAULT_STUDENT_NAMES,
  createDefaultStudents,
  decodeNamesFromHash,
  encodeNamesToHash,
  getEligibleStudents,
  normalizeSettings,
  parseNamesText,
} from '../src/data.js';
import { pickEligibleWinner, pickWinnerIndex } from '../src/race.js';

const RUNS = 1000;
const students = createDefaultStudents();
const n = students.length;

console.log(`=== 1) Uniform Distribution Test (${RUNS} runs, ${n} students) ===`);
const counts = new Array(n).fill(0);
for (let i = 0; i < RUNS; i++) {
  const idx = pickWinnerIndex(n);
  assert.ok(idx >= 0 && idx < n, `index out of bounds: ${idx}`);
  counts[idx]++;
}

const expected = RUNS / n;
let chi2 = 0;
let minC = Infinity;
let maxC = -Infinity;
for (let i = 0; i < n; i++) {
  chi2 += ((counts[i] - expected) ** 2) / expected;
  if (counts[i] < minC) minC = counts[i];
  if (counts[i] > maxC) maxC = counts[i];
}
console.log(
  `Expected/student: ${expected.toFixed(2)} (${(100 / n).toFixed(2)}%) | ` +
    `Min: ${minC} | Max: ${maxC} | Chi-squared (df=${n - 1}): ${chi2.toFixed(2)}`
);
assert.ok(counts.every((c) => c > 0), 'every student must be picked at least once');
// Critical value for df=28 at p=0.0001 is ~60.5; use 65 as safe wide bound for genuine RNG
assert.ok(chi2 < 65, `Chi-squared too high: ${chi2.toFixed(2)}`);

console.log(`\n=== 2) Fixed Exclusion Test (${RUNS} runs, 10 excluded, ${n - 10} eligible) ===`);
const excludedIds = students.slice(0, 10).map((s) => s.id);
const excludedSet = new Set(excludedIds);
const eligibleCounts = new Map();
for (const s of getEligibleStudents(students, excludedIds, true)) {
  eligibleCounts.set(s.id, 0);
}
for (let i = 0; i < RUNS; i++) {
  const winner = pickEligibleWinner(students, excludedIds);
  assert.ok(winner !== null, 'must pick a winner when eligible exist');
  assert.ok(!excludedSet.has(winner.id), `BUG: picked excluded student ${winner.name}`);
  eligibleCounts.set(winner.id, (eligibleCounts.get(winner.id) ?? 0) + 1);
}
const eligExpected = RUNS / eligibleCounts.size;
let eligChi2 = 0;
for (const c of eligibleCounts.values()) {
  eligChi2 += ((c - eligExpected) ** 2) / eligExpected;
}
console.log(
  `Excluded picked: 0 | Eligible expected: ${eligExpected.toFixed(2)} | ` +
    `Chi-squared (df=${eligibleCounts.size - 1}): ${eligChi2.toFixed(2)}`
);
assert.ok(eligChi2 < 50, `Eligible chi-squared too high: ${eligChi2.toFixed(2)}`);

console.log(`\n=== 3) Elimination Cycle Test (${RUNS} consecutive picks with auto-reset) ===`);
let excludedCycle = [];
let seenInCycle = new Set();
let cyclesCompleted = 0;
for (let i = 0; i < RUNS; i++) {
  if (excludedCycle.length === n) {
    assert.equal(seenInCycle.size, n, 'every cycle must pick all unique students once');
    excludedCycle = [];
    seenInCycle = new Set();
    cyclesCompleted++;
  }
  const winner = pickEligibleWinner(students, excludedCycle);
  assert.ok(!seenInCycle.has(winner.id), `duplicate winner in cycle: ${winner.name}`);
  seenInCycle.add(winner.id);
  excludedCycle.push(winner.id);
}
console.log(`Cycles completed: ${cyclesCompleted} | Duplicates in any cycle: 0`);

console.log('\n=== 4) URL Hash & Settings Sanity Tests ===');
const hash = encodeNamesToHash(DEFAULT_STUDENT_NAMES);
const decoded = decodeNamesFromHash(hash);
assert.ok(decoded !== null, 'hash must decode cleanly');
assert.deepEqual(
  decoded.map((s) => s.name),
  DEFAULT_STUDENT_NAMES,
  'Vietnamese diacritics must round-trip losslessly'
);
assert.equal(decodeNamesFromHash('#invalid=!!!'), null);
assert.equal(parseNamesText('  An \n\n  Bình  \r\nChâu').length, 3);
assert.deepEqual(normalizeSettings({}), {
  excludeWinners: true,
  durationSec: 6.5,
  soundEnabled: true,
  crosswordInputEnabled: true,
  crosswordHintEnabled: true,
});
assert.equal(normalizeSettings({ durationSec: 2 }).durationSec, 5);
assert.equal(normalizeSettings({ durationSec: 12 }).durationSec, 8);
console.log(`Share hash length for 29 Vietnamese names: ${hash.length} chars`);
console.log('\nFAIRNESS_AND_SETTINGS_TESTS_PASSED');
