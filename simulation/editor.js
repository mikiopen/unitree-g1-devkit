const code = document.querySelector('#code');
const highlight = document.querySelector('#highlight');
const lines = document.querySelector('#lines');
const lineMark = document.querySelector('#errorLine');
const locate = document.querySelector('#locateError');
const details = document.querySelector('#errorDetails');
const trace = document.querySelector('#traceback');
let errorIndex = -1;
let practiceStart = -1;
const running = document.querySelector('#executingLine');
let activeStep;

function positionMark() {
  if (errorIndex < 0 && !activeStep) return;
  const lineHeight = parseFloat(getComputedStyle(code).lineHeight);
  if (activeStep) {
    running.style.transform = 'translateY(' + ((activeStep.line - 1) * lineHeight - code.scrollTop) + 'px)';
    running.style.height = (activeStep.last - activeStep.line + 1) * lineHeight + 'px';
  }
  if (errorIndex < 0) return;
  lineMark.style.transform = 'translateY(' + (errorIndex * lineHeight - code.scrollTop) + 'px)';
}
new ResizeObserver(positionMark).observe(code);

export function highlightStep(step) {
  if (activeStep === step) return;
  activeStep = step;
  running.hidden = !step;
  if (!step) return;
  running.dataset.line = step.line;
  const style = getComputedStyle(code);
  const height = parseFloat(style.lineHeight);
  const top = (step.line - 1) * height + parseFloat(style.paddingTop);
  if (top < code.scrollTop ||
      top + height * (step.last - step.line + 1) > code.scrollTop + code.clientHeight) {
    code.scrollTop = Math.max(0, top - code.clientHeight / 3);
  }
  scroll();
}

function revealLine(select) {
  if (errorIndex < 0) return;
  const height = parseFloat(getComputedStyle(code).lineHeight);
  if (select) {
    const rows = code.value.split('\n');
    const start = rows.slice(0, errorIndex).join('\n').length + (errorIndex ? 1 : 0);
    code.focus({ preventScroll: true });
    code.setSelectionRange(start, start + rows[errorIndex].length);
    code.scrollIntoView({ block: 'nearest' });
  }
  code.scrollTop = Math.max(0, height * (errorIndex + 0.5) - code.clientHeight / 2);
  code.scrollLeft = 0;
  scroll();
}
locate.onclick = () => revealLine(true);

export function clearError() {
  if (details.hidden) return;
  errorIndex = -1;
  lineMark.hidden = locate.hidden = details.hidden = true;
  trace.textContent = '';
  code.removeAttribute('aria-invalid');
}

// The highlight layer shares the exact character offsets of the textarea.
export function practiceTarget(target, focus = false) {
  practiceStart = target?.start ?? -1;
  highlight.querySelector('.practiceTarget')?.classList.remove('practiceTarget');
  if (!target) return;
  const span = highlight.querySelector('[data-start="' + practiceStart + '"]');
  span?.classList.add('practiceTarget');
  if (!focus && document.activeElement === code) return;
  if (focus) {
    code.focus({ preventScroll: true });
    code.setSelectionRange(practiceStart, practiceStart + target.length);
    code.scrollIntoView({ block: 'nearest' });
  }
  if (!span) return;
  if (span.offsetTop < code.scrollTop + 3 ||
      span.offsetTop + span.offsetHeight > code.scrollTop + code.clientHeight - 3) {
    code.scrollTop = Math.max(0, span.offsetTop - code.clientHeight / 2 + span.offsetHeight / 2);
  }
  code.scrollLeft = Math.max(0, span.offsetLeft + Math.min(span.offsetWidth, 50) - code.clientWidth + 28);
  scroll();
}

export function describeError(message) {
  clearError();
  const raw = message.trim();
  if (!raw.startsWith('Traceback (most recent call last):')) return raw;
  const rows = raw.split('\n');
  const frames = rows.slice(1);
  let number;
  while (frames.length && /^  File "/.test(frames[0])) {
    const match = frames.shift().match(/^  File "<stdin>", line (\d+)/);
    if (match) number = Number(match[1]);
  }
  trace.textContent = raw;
  details.hidden = false;
  // An unfinished expression may point to the first line after end-of-file.
  if (number > 0) {
    const count = code.value.trimEnd().split('\n').length;
    errorIndex = Math.min(number, count) - 1;
    lineMark.hidden = locate.hidden = false;
    locate.textContent = '第 ' + (errorIndex + 1) + ' 行';
    code.setAttribute('aria-invalid', 'true');
    revealLine(false);
  }
  const summary = frames.join('\n') || raw;
  if (summary.startsWith('SyntaxError:')) return 'SyntaxError · 检查括号、引号、冒号和缩进。';
  if (summary.startsWith('IndentationError:')) return 'IndentationError · 检查这一行的缩进。';
  if (summary.startsWith('NameError:')) return summary + '\n检查变量名和函数名的拼写。';
  return summary.replace(/^ValueError:\s*/, '');
}

export function refresh() {
  lines.textContent = code.value
    .split('\n')
    .map((_, i) => i + 1)
    .join('\n');
  const typed =
    /(#[^\n]*)|("[^"\n]*"|'[^'\n]*')|(-?\b\d+(?:\.\d+)?)|\b(move|hold|home|angle|gyro|distance|wave|camera|pixel|detect|Task|go|enter|finish|check|print|round|range|abs)\b|\b(if|in|for|else|elif|while|break|def|and|or|not|is|None|return|import)\b/g;
  const fragment = document.createDocumentFragment();
  let start = 0;
  for (const match of code.value.matchAll(typed)) {
    fragment.append(code.value.slice(start, match.index));
    const span = document.createElement('span');
    span.className = ['comment', 'str', 'num', 'fn', 'kw'][match.slice(1).findIndex(Boolean)];
    span.textContent = match[0];
    span.dataset.start = match.index;
    if (match.index === practiceStart) span.classList.add('practiceTarget');
    fragment.append(span);
    start = match.index + match[0].length;
  }
  fragment.append(code.value.slice(start) + '\n');
  highlight.replaceChildren(fragment);
  scroll();
}

function scroll() {
  lines.scrollTop = highlight.scrollTop = code.scrollTop;
  highlight.scrollLeft = code.scrollLeft;
  positionMark();
}
code.onscroll = scroll;
code.onkeydown = (e) => {
  if (e.isComposing || code.readOnly) return;
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    document.querySelector('#run').click();
  } else if ((e.key === 'Tab' && !e.shiftKey) || e.key === 'Enter') {
    e.preventDefault();
    const current = code.value.slice(0, code.selectionStart).split('\n').pop();
    const indent = current.match(/^ */)[0] + (current.trimEnd().endsWith(':') ? '    ' : '');
    code.setRangeText(
      e.key === 'Tab' ? '    ' : '\n' + indent,
      code.selectionStart,
      code.selectionEnd,
      'end',
    );
    code.dispatchEvent(new Event('input'));
    const line = code.value.slice(0, code.selectionStart).split('\n').length;
    const bottom = 16 + line * parseFloat(getComputedStyle(code).lineHeight);
    if (bottom > code.clientHeight + code.scrollTop) code.scrollTop = bottom - code.clientHeight + 8;
  }
};

export function download(name, content) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
