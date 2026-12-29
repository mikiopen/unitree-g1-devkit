import { highlightStep } from './editor.js';
import { sampleHz } from './physics.js';

const el = (id) => document.getElementById(id);

// Playback follows the last statement reached at time t. Manual steps keep
// separate indices for consecutive statements that take no simulation time.
function indexAt(steps, at) {
  let lo = 0, hi = steps.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (steps[mid].start <= at) lo = mid + 1;
    else hi = mid;
  }
  return Math.max(0, lo - 1);
}

export function createSteps(seek, start, stopLive) {
  let index = -1, trace, advance;
  const toggle = el('debugToggle');
  function close() {
    index = -1;
    el('debugBar').hidden = true;
    toggle.setAttribute('aria-pressed', 'false');
    document.querySelector('.workbench').classList.remove('stepping');
    highlightStep(null);
  }
  function select(i) {
    const steps = trace?.steps;
    if (advance && i === steps.length) return advance(false);
    if (!steps?.length || !steps[i]) return;
    index = i;
    const step = steps[i];
    toggle.setAttribute('aria-pressed', 'true');
    document.querySelector('.workbench').classList.add('stepping');
    el('debugBar').hidden = false;
    el('backStep').disabled = i === 0;
    el('forwardStep').disabled = !advance && i === steps.length - 1;
    const elapsed = step.end - step.start;
    const scalar = step.value?.replace(/( = )(-?\d+\.\d{4,})$/, (_, prefix, value) =>
      prefix + Number(value).toFixed(3));
    const detail = scalar || (elapsed ? (elapsed / sampleHz).toFixed(2) + ' s' : '');
    const more = trace.truncated && i === steps.length - 1;
    const count = advance ? '第 ' + (i + 1) + ' 步' : (i + 1) + '/' + steps.length;
    const label = count + ' · 第 ' + step.line + ' 行' +
      (more ? ' · 仅记录前 4096 步' : detail ? ' · ' + detail : '');
    el('stepReadout').textContent = el('stepReadout').title = label;
    seek(step.end);
  }
  function exit() {
    if (advance) return stopLive();
    close();
    seek();
  }
  toggle.onclick = () => index >= 0 ? exit() : start();
  el('exitSteps').onclick = exit;
  el('forwardStep').onclick = () => select(index + 1);
  el('backStep').onclick = () => select(index - 1);
  return {
    close,
    load(data, next) {
      close();
      trace = data.trace;
      advance = next;
    },
    show(index) {
      select(Math.min(index, trace.steps.length - 1));
    },
    begin(at) {
      select(at ? indexAt(trace.steps, at) : 0);
    },
    render(at, follow) {
      const steps = trace?.steps;
      const manual = steps?.[index];
      let current = manual;
      if (!manual && follow && steps?.length) {
        const step = steps[indexAt(steps, at)];
        if (at <= step.end) current = step;
      }
      highlightStep(current);
      return manual;
    },
    key(e) {
      if (toggle.disabled) return false;
      if (e.key === 'Escape' && index >= 0) {
        exit();
        return true;
      }
      if (e.key !== 'F10') return false;
      e.preventDefault();
      if (index < 0) start();
      else select(index + (e.shiftKey ? -1 : 1));
      return true;
    },
  };
}
