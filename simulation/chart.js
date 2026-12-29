import { sampleHz } from './physics.js';

const canvas = document.querySelector('#chart');
const cursorLine = document.querySelector('#chartCursor');
const probe = document.querySelector('#probe');
let cache;
const left = 47,
  right = 14;
export function chartPosition(event) {
  const rect = canvas.getBoundingClientRect();
  const fraction = (event.clientX - rect.left - left) / (rect.width - left - right);
  return Math.min(1, Math.max(0, fraction));
}

// CSS resolves the current plot width before ResizeObserver redraws its canvas.
// Keep the same fixed margins as the time axis, even on the first narrow frame.
function timeOffset(index, frames) {
  const fraction = index / Math.max(1, frames.length - 1);
  return `calc(${left}px + (100% - ${left + right}px) * ${fraction})`;
}

export function plot(frames, joint, cursor) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    dpr = Math.min(devicePixelRatio, 2);
  if (w < 90 || h < 40) return;
  // A completed recording is immutable. Only the playhead moves between frames.
  if (!cache || cache.frames !== frames || cache.joint !== joint ||
      cache.w !== w || cache.h !== h || cache.dpr !== dpr) {
    probe.hidden = true;
    cache = { frames, joint, w, h, dpr, ...drawCurve(canvas, frames, joint, w, h, dpr) };
  }
  cursorLine.hidden = frames.length <= 1;
  cursorLine.style.left = timeOffset(cursor, frames);
  cursorLine.style.setProperty('--mark', cache.y(frames[cursor].q[joint]) - 6 + 'px');
}

export function plotComparison(surface, before, after, joint) {
  const frames = Array.from({ length: Math.max(before.length, after.length) }, (_, i) => ({
    target: (before[i] ?? before.at(-1)).q,
    q: (after[i] ?? after.at(-1)).q,
  }));
  drawCurve(surface, frames, joint, surface.clientWidth, surface.clientHeight, Math.min(devicePixelRatio, 2));
  return (index) => timeOffset(index, frames);
}

function drawCurve(canvas, frames, joint, w, h, dpr) {
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  const last = frames.length - 1;
  let min = Infinity,
    max = -Infinity;
  for (const f of frames) {
    min = Math.min(min, f.q[joint], f.target[joint]);
    max = Math.max(max, f.q[joint], f.target[joint]);
  }
  const mid = (min + max) / 2;
  const half = Math.max(2, (max - min) * 0.58);
  const lo = Math.floor(mid - half),
    hi = Math.ceil(mid + half);
  const x = (i) => left + ((w - left - right) * i) / Math.max(last, 1);
  const y = (a) => 10 + ((h - 33) * (hi - a)) / (hi - lo);
  ctx.strokeStyle = '#e1e8f0';
  ctx.lineWidth = 1;
  ctx.fillStyle = '#64788f';
  ctx.font = '12px Consolas, monospace';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let i = 0; i <= 2; i++) {
    const a = Math.round(lo + ((hi - lo) * i) / 2);
    ctx.fillText(a + '°', left - 9, y(a));
    ctx.beginPath();
    ctx.moveTo(left, y(a));
    ctx.lineTo(w - right, y(a));
    ctx.stroke();
  }
  const ticks = last === 0 ? 0 : w < 430 ? 2 : 4;
  for (let i = 0; i <= ticks; i++) {
    const idx = Math.round((last * i) / Math.max(ticks, 1));
    ctx.textAlign = i === ticks ? 'right' : i === 0 ? 'left' : 'center';
    ctx.fillText(+(idx / sampleHz).toFixed(2) + ' s', x(idx), h - 7);
  }
  for (const [key, color] of [
    ['q', '#008776'],
    ['target', '#2459e4'],
  ]) {
    ctx.setLineDash(key === 'q' ? [] : [6, 5]);
    ctx.strokeStyle = color;
    ctx.lineWidth = key === 'q' ? 2.8 : 1.9;
    ctx.beginPath();
    frames.forEach((f, i) => ctx.lineTo(x(i), y(f[key][joint])));
    ctx.stroke();
  }
  ctx.setLineDash([]);
  // A visible beam can sweep over a target between two Python reads.
  frames.forEach((frame, i) => {
    if (!frame.reads) return;
    ctx.beginPath();
    ctx.arc(x(i), y(frame.q[joint]), 3, 0, Math.PI * 2);
    ctx.fillStyle = frame.ray[4] < 0 ? '#fff' : '#f99a28';
    ctx.strokeStyle = frame.ray[4] < 0 ? '#536b8a' : '#9d5100';
    ctx.lineWidth = 1.25;
    ctx.fill();
    ctx.stroke();
  });
  return { y };
}

function hideProbe() {
  probe.hidden = true;
}
function inspectPoint(event) {
  const touch = event.pointerType === 'touch';
  if (!cache || cache.frames.length < 2 || !event.isPrimary || (!touch && event.buttons)) {
    hideProbe();
    return;
  }
  const { frames, joint } = cache;
  const index = Math.round(chartPosition(event) * (frames.length - 1));
  const frame = frames[index];
  const error = Math.abs(frame.target[joint] - frame.q[joint]);
  probe.style.left = timeOffset(index, frames);
  probe.classList.toggle('flip', index >= (frames.length - 1) / 2);
  probe.querySelector('span').textContent =
    (index / sampleHz).toFixed(2) + ' s · 误差 ' + error.toFixed(2) + '°';
  probe.hidden = false;
}
canvas.addEventListener('pointerdown', inspectPoint);
canvas.addEventListener('pointermove', inspectPoint);
canvas.addEventListener('pointerup', hideProbe);
canvas.addEventListener('pointercancel', hideProbe);
canvas.addEventListener('pointerleave', hideProbe);
