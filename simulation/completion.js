import { commands, methods, example, scan } from './python-help.js';

const values = {
  gyro: ['x', 'y', 'z'],
  go: ['A', 'B', 'C'],
  enter: ['inspect', 'retry', 'ok', 'alert', 'unknown'],
};
const labels = {
  x: '横滚', y: '俯仰', z: '偏航', inspect: '开始检查', retry: '等待重试',
  ok: '正常', alert: '告警', unknown: '无法确认',
};
const allCalls = { ...commands, ...methods.image, ...methods.task };
const lower = (s) => s.toLowerCase();
const matches = (name, prefix) => lower(name).startsWith(lower(prefix));

function memberGroup(before, object) {
  if (object === 'camera()') return methods.image;
  if (object === 'Task()') return methods.task;
  const assigned = [...before.matchAll(/\b([A-Za-z_]\w*)\s*=\s*(Task|camera)\s*\(/g)]
    .findLast((match) => match[1] === object);
  if (assigned) return assigned[2] === 'Task' ? methods.task : methods.image;
  if (/^(task|mission)$/.test(object)) return methods.task;
  if (/^(frame|photo|img|image|before|after)$/.test(object)) return methods.image;
}

// Restrict edits to the token around the caret. Keep any arguments, quotes
// and closing parentheses the learner has already typed.
export function suggest(source, at, joints, manual = false) {
  const before = source.slice(0, at);
  const { stack, quote, comment } = scan(before);
  if (comment) return;
  const call = stack.at(-1);
  const method = call?.name;
  const prefix = before.match(/\b[a-zA-Z_]\w*$/)?.[0] || '';
  const from = at - prefix.length;
  const to = at + (source.slice(at).match(/^\w*/)?.[0].length ?? 0);
  const tail = source.slice(to).split('\n')[0];
  const prev = before.slice(0, from);
  const arg = call ? prev.slice(call.at + 1).trim() : '';
  const close = tail.trim() ? '' : ')';
  const items = [];
  let hint = '';
  function offer(name, detail, insert) {
    if (matches(name, prefix)) items.push({ name, detail, insert });
  }
  function strings(name, detail) {
    const mark = quote || '"';
    const end = tail.startsWith(mark) ? '' : mark + close;
    offer(name, detail, (quote ? '' : mark) + name + end);
  }
  if ((method === 'angle' || Object.hasOwn(values, method)) && !call.commas &&
      (arg === '' || (arg === quote && quote.length === 1))) {
    if (method === 'angle') {
      for (const j of joints) strings(j.name, j.detail);
    } else {
      for (const value of values[method]) strings(value, labels[value] || '检查点 ' + value);
    }
  } else if (quote) return;
  else if (method === 'move' && call.commas && arg.endsWith(',')) {
    const used = new Set(Array.from(arg.matchAll(/\b(\w+)\s*=/g), (m) => m[1]));
    for (const j of joints) {
      if (used.has(j.name)) continue;
      const insert = /^\s*=/.test(tail) ? j.name : j.name + '=[' + j.sample + ']' + close;
      offer(j.name, j.detail, insert);
    }
  } else {
    const object = prev.match(/(camera\(\)|Task\(\)|[a-zA-Z_]\w*)\.$/);
    const group = object ? memberGroup(prev, object[1]) : commands;
    if (group && (object || prefix || manual)) {
      for (const [name, entry] of Object.entries(group)) {
        const detail = name === prefix && entry[2] ? entry[2] : entry[0];
        offer(name, detail, /^\s*\(/.test(tail) ? name : entry[1]);
      }
    }
    if (!object && !items.length && method && Object.hasOwn(allCalls, method)) {
      const entry = allCalls[method];
      hint = entry[2] || example(entry);
      if (method === 'move') {
        const assigned = arg.match(/(\w+)\s*=\s*[-+.\d]*$/);
        const joint = joints.find((j) => j.name === assigned?.[1]);
        if (joint) hint = joint.detail;
        else if (!prefix && !arg && (!tail.trim() || tail.trim() === ')')) {
          offer('1, right_shoulder_roll=-60', '向外抬起右臂', '1, right_shoulder_roll=[-60]' + close);
        }
      }
    }
  }
  if (items.length || hint) return { from, to, items, hint };
}

export function createCompletion(code) {
  const el = (id) => document.getElementById(id);
  const popup = el('completion'), options = el('suggestions'), probe = el('caretMetric');
  let joints = [], menu, active = 0;
  function hide() {
    menu = null;
    popup.hidden = true;
    code.removeAttribute('aria-activedescendant');
  }
  function position() {
    if (!menu) return;
    const rect = code.getBoundingClientRect();
    const style = getComputedStyle(code);
    const height = parseFloat(style.lineHeight);
    const before = code.value.slice(0, code.selectionStart);
    const lines = before.split('\n');
    probe.textContent = lines.at(-1);
    const x = rect.left + parseFloat(style.paddingLeft) + probe.getBoundingClientRect().width - code.scrollLeft;
    const y = rect.top + parseFloat(style.paddingTop) + (lines.length - 1) * height - code.scrollTop;
    const viewport = window.visualViewport;
    const top = viewport?.offsetTop ?? 0;
    const bottom = top + (viewport?.height ?? innerHeight);
    const below = bottom - y - height - 8;
    const above = y - top - 8;
    const upward = below < Math.min(180, popup.offsetHeight + 8) && above > below;
    const available = Math.max(36, (upward ? above : below) - el('signature').offsetHeight - 6);
    options.style.maxHeight = Math.min(164, available) + 'px';
    popup.style.top = Math.max(top + 3, upward ? y - popup.offsetHeight - 4 : y + height + 4) + 'px';
    popup.style.left = Math.max(6, Math.min(innerWidth - popup.offsetWidth - 6, x)) + 'px';
  }
  function select(i) {
    if (!menu?.items.length) return;
    active = (i + menu.items.length) % menu.items.length;
    const item = options.children[active];
    for (const option of options.children)
      option.setAttribute('aria-selected', String(option === item));
    code.setAttribute('aria-activedescendant', item.id);
    if (item.offsetTop < options.scrollTop) options.scrollTop = item.offsetTop;
    else if (item.offsetTop + item.offsetHeight > options.scrollTop + options.clientHeight)
      options.scrollTop = item.offsetTop + item.offsetHeight - options.clientHeight;
  }
  function insert(i) {
    if (!menu?.items[i]) return;
    const { from, to } = menu;
    const text = menu.items[i].insert;
    const slot = text.match(/\[([^\]]*)\]/);
    const value = slot ? text.replace(slot[0], slot[1]) : text;
    hide();
    code.focus({ preventScroll: true });
    code.setRangeText(value, from, to, 'end');
    if (slot) code.setSelectionRange(from + slot.index, from + slot.index + slot[1].length);
    code.dispatchEvent(new Event('input', { bubbles: true }));
    // Keep the editable number visible on narrow screens.
    const line = code.value.slice(0, code.selectionEnd).split('\n').at(-1);
    probe.textContent = line;
    const end = probe.offsetWidth + parseFloat(getComputedStyle(code).paddingLeft) + 18;
    code.scrollLeft = Math.max(code.scrollLeft, end - code.clientWidth);
  }
  function show(manual = false) {
    hide();
    if (code.readOnly || document.activeElement !== code || code.selectionStart !== code.selectionEnd) return;
    menu = suggest(code.value, code.selectionStart, joints, manual);
    if (!menu) return;
    const signature = el('signature');
    signature.textContent = menu.hint;
    signature.hidden = !menu.hint;
    options.hidden = !menu.items.length;
    const rows = menu.items.map(({ name, detail }, index) => {
      const row = document.createElement('div');
      row.id = 'suggestion-' + index;
      row.setAttribute('role', 'option');
      const label = document.createElement('span');
      const description = document.createElement('small');
      label.textContent = name;
      description.textContent = detail;
      row.append(label, description);
      row.onclick = () => insert(index);
      return row;
    });
    options.replaceChildren(...rows);
    options.scrollTop = 0;
    popup.hidden = false;
    position();
    select(0);
  }
  options.onpointerdown = (e) => e.preventDefault();
  code.addEventListener('blur', hide);
  code.addEventListener('pointerdown', hide);
  code.addEventListener('compositionstart', hide);
  code.addEventListener('scroll', position);
  window.addEventListener('resize', position);
  window.addEventListener('scroll', position);
  window.visualViewport?.addEventListener('resize', position);
  return {
    hide,
    setJoints(limits, label) {
      const samples = { right_shoulder_roll: -60, left_shoulder_roll: 60, right_elbow: -30, left_elbow: -30, waist_yaw: 25 };
      joints = limits.map(({ name, min, max }) => ({
        name, detail: label(name) + '  ' + min + '° ~ ' + max + '°',
        sample: Math.max(min, Math.min(max, samples[name] ?? 10)),
      }));
      const priority = ['right_shoulder_roll', 'left_shoulder_roll', 'right_elbow', 'waist_yaw'];
      const rank = (j) => priority.includes(j.name) ? priority.indexOf(j.name) : priority.length;
      joints.sort((a, b) => rank(a) - rank(b));
    },
    input(e) {
      if (!e.isComposing && ['insertText', 'deleteContentBackward'].includes(e.inputType)) show();
    },
    key(e) {
      if ((e.ctrlKey || e.metaKey) && e.code === 'Space') show(true);
      else if (!menu) return false;
      else if (e.key === 'Escape') hide();
      else if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || !menu.items.length) {
        hide();
        return false;
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') select(active + (e.key === 'ArrowDown' ? 1 : -1));
      else if (e.key === 'Tab' || e.key === 'Enter') insert(active);
      else {
        hide();
        return false;
      }
      e.preventDefault();
      e.stopPropagation();
      return true;
    },
  };
}
