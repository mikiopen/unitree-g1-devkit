const el = (name) => document.getElementById(name);
const code = el('code');

// Match one specific expression. A rewritten example stays fully editable by hand.
let tuning;
export function parameter() {
  const matches = [...code.value.matchAll(tuning[1])];
  if (matches.length !== 1) return null;
  const match = matches[0];
  return { start: match.index + match[1].length, value: match[2] };
}
export function syncChoices() {
  const match = parameter();
  el('params').hidden = !match;
  for (const item of el('choices').children) {
    item.setAttribute('aria-pressed', String(!!match && Number(item.value) === Number(match.value)));
  }
}
export function setChoices(tune) {
  tuning = tune;
  const [title, , options, unit] = tune;
  el('paramLabel').textContent = title;
  el('choices').replaceChildren();
  for (const value of options) {
    const button = document.createElement('button');
    button.textContent = value + unit;
    button.value = value;
    button.title = '修改示例参数，点运行代码查看效果';
    button.onclick = () => {
      const match = parameter();
      if (!match) return;
      const { start } = match;
      if (Number(match.value) !== value) {
        code.setRangeText(String(value), start, start + match.value.length, 'select');
        code.dispatchEvent(new Event('input'));
      }
      const line = code.value.slice(0, start).split('\n').length - 1;
      const height = parseFloat(getComputedStyle(code).lineHeight);
      code.scrollTop = Math.max(0, height * (line + 0.5) - code.clientHeight / 2);
      const lineStart = code.value.lastIndexOf('\n', start) + 1;
      code.scrollLeft = Math.max(
        0,
        (start - lineStart) * parseFloat(getComputedStyle(code).fontSize) * 0.56 - code.clientWidth / 2,
      );
      const source = code.parentElement;
      source.style.setProperty('--changed', line * height - code.scrollTop + 'px');
      source.getAnimations().forEach((a) => a.cancel());
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
        source.animate([{ opacity: 1, offset: 0 }, { opacity: 1, offset: 0.55 }, { opacity: 0 }], {
          duration: 800,
          pseudoElement: '::before',
        });
    };
    el('choices').append(button);
  }
  syncChoices();
}

export function lessonPicker(lessons, onChoose) {
  const picker = el('picker');
  const list = el('tabs');
  let current = 0;
  function toggle(open, focus = false) {
    picker.setAttribute('aria-expanded', String(open));
    list.hidden = !open;
    if (open) list.children[current].focus({ preventScroll: true });
    else if (focus) picker.focus({ preventScroll: true });
  }
  function go(index) {
    if (!list.hidden) toggle(false, true);
    if (current !== index && lessons[index]) onChoose(index);
  }
  lessons.forEach((lesson, index) => {
    const b = document.createElement('button');
    const n = document.createElement('b');
    n.textContent = String(index + 1).padStart(2, '0');
    b.append(n, lesson.name);
    b.onclick = () => go(index);
    list.append(b);
  });
  el('prev').onclick = () => go(current - 1);
  el('next').onclick = () => go(current + 1);
  picker.onclick = () => toggle(list.hidden);
  document.addEventListener('pointerdown', (event) => {
    if (!list.hidden && !picker.contains(event.target) && !list.contains(event.target)) toggle(false);
  });
  document.addEventListener('focusin', (event) => {
    if (!list.hidden && !picker.contains(event.target) && !list.contains(event.target)) toggle(false);
  });
  document.addEventListener('keydown', (event) => {
    if (list.hidden) return;
    if (event.key === 'Escape') return toggle(false, true);
    const i = Array.from(list.children).indexOf(document.activeElement);
    const row = getComputedStyle(list).gridTemplateColumns.split(' ').length;
    const delta = { ArrowDown: row, ArrowUp: -row, ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (delta) {
      event.preventDefault();
      list.children[i + delta]?.focus();
    }
  });
  return (index, ready) => {
    current = index;
    el('number').textContent = String(index + 1).padStart(2, '0');
    el('lessonName').textContent = lessons[index].name;
    el('prev').disabled = !ready || index === 0;
    el('next').disabled = !ready || index === lessons.length - 1;
    picker.disabled = !ready;
    Array.from(list.children).forEach((b, i) => b.setAttribute('aria-current', i === index));
  };
}

// Native confirm() is blocked on the sandboxed web version.
export function confirmEdit(message, action, onAccept, detail = '') {
  const dialog = el('confirmEdit');
  el('question').textContent = message;
  el('confirmDetail').hidden = !detail;
  el('confirmDetail').textContent = detail;
  el('approve').textContent = action;
  dialog.returnValue = '';
  el('decline').onclick = () => dialog.close('cancel');
  // The close event is queued. Apply the confirmed edit before a subsequent
  // click can switch lessons or open another confirmation dialog.
  el('approve').onclick = () => {
    dialog.close('yes');
    onAccept();
  };
  dialog.showModal();
}
