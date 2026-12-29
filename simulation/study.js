import { challenges } from './challenges.js';

// Separate keys keep editing one lesson cheap and leave other lessons untouched.
const prefix = 'g1-lab:v1:';
const lessonKey = (lesson) => prefix + 'lesson:' + lesson.id;
const challengeKey = (lesson) => prefix + 'challenge:' + lesson.id;
const currentKey = prefix + 'current';
const guidedKey = prefix + 'guided';

function readProgress(saved) {
  const progress = {};
  if (!saved || typeof saved !== 'object') return progress;
  for (const flag of ['observed', 'passed', 'missed']) {
    if (saved[flag] === true) progress[flag] = true;
  }
  if (progress.passed && typeof saved.result === 'string' && saved.result.length <= 128)
    progress.result = saved.result;
  const value = saved.baseline;
  if (progress.observed && (Number.isFinite(value) ||
      (typeof value === 'string' && /^-?\d{1,4}\.\d$/.test(value))))
    progress.baseline = value;
  return progress;
}

function lessonValue(lesson, code, scene, progress) {
  const entry = {};
  if (code !== lesson.code) entry.code = code;
  if (scene !== (lesson.scenes?.[0] ?? 'empty')) entry.scene = scene;
  const summary = readProgress(progress);
  if (Object.keys(summary).length) entry.progress = summary;
  return Object.keys(entry).length ? JSON.stringify(entry) : null;
}

function write(key, value) {
  if (value === null) localStorage.removeItem(key);
  else localStorage.setItem(key, value);
}

// localStorage has no transaction support across keys. Apply smaller writes
// first and undo the completed writes in reverse order if a quota is reached.
function replaceRecords(records) {
  const changed = [];
  try {
    const changes = Array.from(records, ([key, value]) => {
      const old = localStorage.getItem(key);
      return { key, old, value, delta: (value?.length ?? 0) - (old?.length ?? 0) };
    });
    for (const change of changes.sort((a, b) => a.delta - b.delta)) {
      if (change.old === change.value) continue;
      write(change.key, change.value);
      changed.push(change);
    }
    return true;
  } catch {
    for (const { key, old } of changed.reverse()) {
      try { write(key, old); } catch { /* The in-memory drafts remain available. */ }
    }
    return false;
  }
}

export function openStudy(lessons, notify) {
  let unavailable = false;
  let damaged = false;
  const pending = new Map();
  function read(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      unavailable = true;
      return null;
    }
  }
  function load(key) {
    const raw = read(key);
    if (raw === null) return {};
    try {
      const saved = JSON.parse(raw);
      if (saved && typeof saved === 'object' && !Array.isArray(saved)) return saved;
    } catch {
      // A broken record must not prevent the other courses from opening.
    }
    damaged = true;
    return {};
  }
  const records = lessons.map((lesson) => load(lessonKey(lesson)));
  const drafts = records.map((r, i) => typeof r.code === 'string' ? r.code : lessons[i].code);
  const scenes = lessons.map(({ scenes }, i) =>
    scenes?.includes(records[i].scene) ? records[i].scene : scenes?.[0] ?? 'empty');
  const progress = records.map((r) => readProgress(r.progress));
  const current = read(currentKey);
  const inChallenge = lessons.some((lesson) => 'challenge:' + lesson.id === current);
  const initial = Math.max(0, lessons.findIndex((lesson) =>
    (inChallenge ? 'challenge:' : '') + lesson.id === current));
  const attempts = lessons.map((lesson) => {
    const saved = load(challengeKey(lesson));
    return {
      code: typeof saved.code === 'string' ? saved.code : challenges[lesson.id].starter,
      scene: lesson.scenes?.includes(saved.scene) ? saved.scene : lesson.scenes?.[0] ?? 'empty',
      passed: saved.passed === true,
    };
  });
  const guided = read(guidedKey) !== 'off';
  if (unavailable) notify('unavailable');
  else if (damaged) notify('damaged');
  else if (current || !guided || records.some((r) => Object.keys(r).length)) notify('restored');

  // Commit changes synchronously, including the final keystroke before a reload.
  // If quota is exhausted, keep the newest value per key for the next attempt.
  function flush(showSaved = false) {
    for (const [key, value] of pending) {
      try {
        write(key, value);
        pending.delete(key);
      } catch {
        // A smaller write or a removal may still succeed.
      }
    }
    if (pending.size) {
      unavailable = true;
      notify('unavailable');
    } else if (showSaved || unavailable) {
      unavailable = false;
      notify('saved');
    }
  }
  return {
    drafts, scenes, progress, initial, guided, inChallenge, attempts,
    select(index, challenge = false) {
      pending.set(currentKey, (challenge ? 'challenge:' : '') + lessons[index].id);
      flush();
    },
    saveChallenge(index) {
      const lesson = lessons[index];
      pending.set(challengeKey(lesson), JSON.stringify(attempts[index]));
      pending.set(currentKey, 'challenge:' + lesson.id);
      flush(true);
    },
    setGuided(enabled) {
      this.guided = enabled;
      pending.set(guidedKey, enabled ? null : 'off');
      flush(true);
    },
    save(index) {
      const lesson = lessons[index];
      pending.set(lessonKey(lesson), lessonValue(lesson, drafts[index], scenes[index], progress[index]));
      pending.set(currentKey, lesson.id);
      flush(true);
    },
    snapshot() {
      return lessons.map(({ id }, i) => ({
        id, code: drafts[i], scene: scenes[i], progress: readProgress(progress[i]),
        challenge: { ...attempts[i] },
      }));
    },
    restore({ entries, index, challenge, guided }) {
      const updates = new Map();
      for (const [i, item] of entries.entries()) {
        const lesson = lessons[i];
        updates.set(lessonKey(lesson), lessonValue(lesson, item.code, item.scene, item.progress));
        updates.set(challengeKey(lesson), JSON.stringify(item.challenge));
      }
      updates.set(guidedKey, guided ? null : 'off');
      updates.set(currentKey, (challenge ? 'challenge:' : '') + lessons[index].id);
      if (!replaceRecords(updates)) return false;
      pending.clear();
      unavailable = damaged = false;
      this.guided = guided;
      // Keep the arrays shared by the guide, editor and challenge checker.
      for (const [i, item] of entries.entries()) {
        drafts[i] = item.code;
        scenes[i] = item.scene;
        progress[i] = readProgress(item.progress);
        attempts[i] = item.challenge;
      }
      return true;
    },
    clear() {
      for (const key of [currentKey, guidedKey, ...lessons.map(lessonKey), ...lessons.map(challengeKey)])
        pending.set(key, null);
      flush();
      return pending.size === 0;
    },
  };
}
