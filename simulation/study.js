// Separate keys keep editing one lesson cheap and leave other lessons untouched.
const prefix = 'g1-lab:v1:';
const lessonKey = (lesson) => prefix + 'lesson:' + lesson.id;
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
  function load(lesson) {
    const raw = read(lessonKey(lesson));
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
  const records = lessons.map(load);
  const drafts = records.map((r, i) => typeof r.code === 'string' ? r.code : lessons[i].code);
  const scenes = lessons.map(({ scenes }, i) =>
    scenes?.includes(records[i].scene) ? records[i].scene : scenes?.[0] ?? 'empty');
  const progress = records.map((r) => readProgress(r.progress));
  const current = read(currentKey);
  const initial = Math.max(0, lessons.findIndex((lesson) => lesson.id === current));
  const guided = read(guidedKey) !== 'off';
  if (unavailable) notify('unavailable');
  else if (damaged) notify('damaged');
  else if (current || !guided || records.some((r) => Object.keys(r).length)) notify('restored');

  // Commit changes synchronously, including the final keystroke before a reload.
  // If quota is exhausted, keep the newest value per key for the next attempt.
  function flush(showSaved = false) {
    for (const [key, value] of pending) {
      try {
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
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
    drafts, scenes, progress, initial, guided,
    select(index) {
      pending.set(currentKey, lessons[index].id);
      flush();
    },
    setGuided(enabled) {
      pending.set(guidedKey, enabled ? null : 'off');
      flush(true);
    },
    save(index) {
      const lesson = lessons[index];
      const entry = {};
      if (drafts[index] !== lesson.code) entry.code = drafts[index];
      if (scenes[index] !== (lesson.scenes?.[0] ?? 'empty')) entry.scene = scenes[index];
      const summary = readProgress(progress[index]);
      if (Object.keys(summary).length) entry.progress = summary;
      pending.set(lessonKey(lesson), Object.keys(entry).length ? JSON.stringify(entry) : null);
      pending.set(currentKey, lesson.id);
      flush(true);
    },
    clear() {
      for (const key of [currentKey, guidedKey, ...lessons.map(lessonKey)]) pending.set(key, null);
      flush();
      return pending.size === 0;
    },
  };
}
