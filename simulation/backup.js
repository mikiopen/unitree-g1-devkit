import { confirmEdit } from './controls.js';
import { download } from './editor.js';

const el = (id) => document.getElementById(id);
const format = 'g1-lab-study';
const version = 1;
const maxBytes = 4 * 1024 * 1024;
const invalid = '进度文件不完整或内容有误，请选择本实验室导出的 JSON 文件。';
const tooLarge = '进度文件超过 4 MiB。请先单独保存较大的脚本。';

function requireField(valid) {
  if (!valid) throw Error(invalid);
}
function fields(value, keys) {
  requireField(value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).every((key) => keys.includes(key)));
}

function checkProgress(progress) {
  const flags = ['observed', 'passed', 'missed'];
  fields(progress, [...flags, 'baseline', 'result']);
  for (const key of flags)
    if (Object.hasOwn(progress, key)) requireField(typeof progress[key] === 'boolean');
  if (Object.hasOwn(progress, 'result'))
    requireField(progress.passed && typeof progress.result === 'string' && progress.result.length <= 128);
  if (Object.hasOwn(progress, 'baseline')) {
    const value = progress.baseline;
    requireField(progress.observed && (Number.isFinite(value) ||
      (typeof value === 'string' && /^-?\d{1,4}\.\d$/.test(value))));
  }
}

// Validate the complete file before offering to replace anything. Resolve by
// lesson id, so the file's order has no effect on which draft is restored.
export function parseBackup(text, lessons) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw Error(invalid);
  }
  requireField(data?.format === format);
  if (data.version !== version) throw Error('进度文件版本不匹配，请用相同版本的实验室导入。');
  fields(data, ['format', 'version', 'current', 'guided', 'lessons']);
  fields(data.current, ['id', 'challenge']);
  const index = lessons.findIndex((l) => l.id === data.current.id);
  requireField(index >= 0 && typeof data.current.challenge === 'boolean' && typeof data.guided === 'boolean');
  requireField(Array.isArray(data.lessons) && data.lessons.length === lessons.length);
  const entries = lessons.map((lesson) => {
    const entry = data.lessons.find((e) => e?.id === lesson.id);
    fields(entry, ['id', 'code', 'scene', 'progress', 'challenge']);
    fields(entry.challenge, ['code', 'scene', 'passed']);
    for (const draft of [entry, entry.challenge]) {
      requireField(typeof draft.code === 'string' && (lesson.scenes ?? ['empty']).includes(draft.scene));
    }
    checkProgress(entry.progress);
    requireField(typeof entry.challenge.passed === 'boolean');
    return entry;
  });
  return { index, challenge: data.current.challenge, guided: data.guided, entries };
}

export function setupBackup(lessons, study, current, apply) {
  const file = el('studyFile'), status = el('transferStatus');
  function message(text, error = false) {
    status.textContent = text;
    status.dataset.error = String(error);
    status.hidden = false;
    status.scrollIntoView({ block: 'nearest' });
  }
  el('exportStudy').onclick = () => {
    // Export the live drafts, including unsaved changes when storage is full.
    const snapshot = {
      format, version, current: current(), guided: study.guided, lessons: study.snapshot(),
    };
    const content = JSON.stringify(snapshot, null, 2) + '\n';
    if (new Blob([content]).size > maxBytes) return message(tooLarge, true);
    const date = new Date().toISOString().slice(0, 10);
    download('G1-Lab-progress-' + date + '.json', content, 'application/json');
    message('已生成进度文件，包含十课代码。请妥善保管。');
  };
  el('importStudy').onclick = () => file.click();
  file.onchange = async () => {
    const chosen = file.files[0];
    file.value = '';
    if (!chosen) return;
    if (chosen.size > maxBytes) return message(tooLarge, true);
    let backup;
    try {
      backup = parseBackup(await chosen.text(), lessons);
    } catch (error) {
      return message(error.name === 'Error' ? error.message : '文件读取失败，请重新选择。', true);
    }
    if (!el('info').open || el('helpBody').hidden) return;
    const { entries, index, challenge } = backup;
    const guided = entries.filter((e) => e.progress.passed).length;
    const solved = entries.filter((e) => e.challenge.passed).length;
    const target = lessons[index].name + (challenge ? ' · 挑战' : ' · 跟练');
    const preview = '将回到「' + target + '」，已完成跟练 ' + guided + ' 课、挑战 ' + solved + ' 题。';
    confirmEdit('替换本机十课的代码和进度？', '确认导入', () => {
      if (!study.restore(backup)) {
        message('本机存储受限，导入失败。当前草稿仍可导出，请检查浏览器设置或剩余空间。', true);
        return;
      }
      el('info').close();
      apply(index, challenge);
    }, preview + '如需保留当前代码，请先取消并导出。');
  };
}
