import { parameter } from './controls.js';
import { practiceTarget } from './editor.js';
import { scenarios } from './scenes.js';

const el = (id) => document.getElementById(id);
const code = el('code');

// Only offer an automatic edit when the intended expression is unambiguous.
function targetFor({ goal, enable }) {
  if (!enable) {
    const match = parameter();
    return match && {
      start: match.start,
      length: match.value.length,
      ready: Number(match.value) === goal,
    };
  }
  const lines = [...code.value.matchAll(/^[ \t]*(#?)(.*)$/gm)].filter(
    (m) => m[2].trim() === enable,
  );
  if (lines.length !== 1) return null;
  const [line] = lines;
  if (!line[1]) return { ready: true };
  const hash = line[0].indexOf('#');
  return { start: line.index + hash, length: line[0].indexOf(enable) - hash, ready: false };
}

export function createPractice(lessons, study, navigate, finishPlayback) {
  const panel = el('practice');
  const toggle = el('practiceToggle');
  const action = el('stepAction');
  const { progress } = study;
  let enabled = study.guided;
  toggle.setAttribute('aria-pressed', String(enabled));
  let index = 0;
  let state = 'idle';

  function mark(i, challenge = false) {
    const item = el('tabs').children[i];
    const passed = challenge ? study.attempts[i].passed : !!progress[i].passed;
    item.classList.toggle('passed', passed);
    item.setAttribute('aria-label', lessons[i].name + (passed ? '，已完成' + (challenge ? '挑战' : '跟练') : ''));
  }
  progress.forEach((_, i) => mark(i));
  function instruction(step, text, label, handler) {
    panel.dataset.step = step;
    el('step').textContent = step === 'done' ? '✓' : step + '/3';
    el('prompt').textContent = text;
    action.hidden = !handler;
    action.textContent = label || '';
    action.title = '';
    action.onclick = handler || null;
  }
  function enableLine() {
    const target = targetFor(lessons[index].practice);
    if (!target || target.ready) return;
    code.setRangeText('', target.start, target.start + target.length, 'end');
    code.dispatchEvent(new Event('input'));
  }
  function advance() {
    const next = progress.findIndex((p, i) => i > index && !p.passed);
    const pending = next >= 0 ? next : progress.findIndex((p) => !p.passed);
    if (pending >= 0) navigate(pending);
  }
  function paint() {
    const lesson = lessons[index];
    const task = lesson.practice;
    const memory = progress[index];
    const picker = el(lesson.vision ? 'visionScene' : 'scene');
    const scene = task.scene || lesson.scenes?.[0];
    const target = targetFor(task);
    const changed = memory.observed || code.value !== lesson.code;
    const step = target?.ready ? 3 : changed ? 2 : 1;
    const restore = () => el('restore').click();
    action.disabled = state === 'busy';
    panel.hidden = !enabled;
    practiceTarget(null);
    if (!enabled) return;
    if (state === 'error') {
      if (!el('locateError').hidden)
        return instruction(step, '先修正标红的代码', '定位', () => el('locateError').click());
      return instruction(step, '检查输出，修改后再运行', '恢复示例', restore);
    }
    if (scene && picker.value !== scene) {
      return instruction(1, '先切换到「' + scenarios[scene] + '」', '切换场景', () => {
        picker.value = scene;
        picker.dispatchEvent(new Event('change'));
      });
    }
    if (memory.result) {
      const all = progress.every((p) => p.passed);
      return instruction('done', memory.result, all ? '全部完成' : '下一课 →',
        all ? () => el('picker').click() : advance);
    }
    if (state === 'watch')
      return instruction(step, step === 3 ? task.predict : task.observe, '看结果', finishPlayback);
    if (!target) {
      if (state === 'edit' && document.activeElement === code) return instruction(2, task.edit);
      return instruction(2, '代码已改写，可继续自由运行', '恢复示例', restore);
    }
    if (step === 1) return instruction(1, '点「运行代码」，' + task.observe);
    if (step === 3) {
      if (memory.missed) return instruction(3, task.retry, '提示', () => el('hint').click());
      return instruction(3, '再运行，' + task.predict);
    }
    const row = code.value.slice(0, target.start).split('\n').length;
    instruction(2, task.edit, task.enable ? '去掉 #' : '第 ' + row + ' 行',
      task.enable ? enableLine : () => practiceTarget(target, true));
    action.title = task.enable ? '启用第 ' + row + ' 行的代码' : '选中要改的数字，直接输入新值';
    practiceTarget(target);
  }
  toggle.onclick = () => {
    enabled = !enabled;
    toggle.setAttribute('aria-pressed', String(enabled));
    study.setGuided(enabled);
    paint();
  };
  return {
    marks(challenge) {
      lessons.forEach((_, i) => mark(i, challenge));
    },
    choose(i, restore, challenge) {
      index = i;
      enabled = study.guided;
      toggle.setAttribute('aria-pressed', String(enabled));
      if (challenge) {
        practiceTarget(null);
        panel.hidden = true;
        return;
      }
      if (restore) {
        progress[index] = {};
        mark(index);
      }
      state = 'idle';
      paint();
    },
    update(next) {
      if (next === 'edit' || next === 'run') {
        progress[index].result = '';
        progress[index].missed = false;
      }
      state = next === 'run' ? 'busy' : next;
      paint();
    },
    finish(data, scene) {
      state = 'idle';
      const lesson = lessons[index];
      const task = lesson.practice;
      const memory = progress[index];
      if (enabled && scene === (task.scene || lesson.scenes?.[0] || 'empty')) {
        if (code.value === lesson.code) {
          memory.observed = true;
          // Retain a scalar for comparison, not the previous simulation frames.
          memory.baseline = task.baseline?.(data);
        }
        if (!data.preview && targetFor(task)?.ready) {
          memory.result = task.verify(data, scene, memory.baseline);
          memory.missed = !memory.result;
          if (memory.result) {
            memory.passed = true;
            mark(index);
          }
        }
        study.save(index);
      }
      paint();
    },
  };
}
