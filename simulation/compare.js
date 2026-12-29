import { plotComparison } from './chart.js';
import { sampleHz } from './physics.js';
import { scenarios } from './scenes.js';
import { skeleton } from './view.js';
import { width, height, renderCamera } from './vision.js';
import { paint } from './vision-view.js';
import { stateNames } from './inspection.js';

const el = (id) => document.getElementById(id);
const seconds = (i) => (i / sampleHz).toFixed(2) + ' s';

export function createComparison(pause) {
  const dialog = el('comparison'), toggle = el('compare');
  const joint = el('compareJoint'), slider = el('compareTime'), play = el('comparePlay');
  const pair = [...el('pair').children].map((section) => ({
    title: section.querySelector('span'),
    canvas: section.querySelector('canvas'),
    output: section.querySelector('pre'),
    value: section.querySelector('b'),
  }));
  const runs = [];
  let animation, position, image;

  function draw(at) {
    const axis = Number(joint.value);
    slider.value = at;
    el('compareAt').textContent = seconds(at);
    el('compareCursor').style.left = position(at);
    for (const [i, { frames, logs, scene }] of runs.entries()) {
      const index = Math.min(at, frames.length - 1);
      const { q, vision } = frames[index];
      const { canvas, value, output } = pair[i];
      if (vision) {
        const ctx = canvas.getContext('2d');
        image ??= ctx.createImageData(width, height);
        paint(renderCamera(scene, vision.pose, index / sampleHz), ctx, image);
      } else {
        const w = 480, h = 288;
        const project = (p) => ({ x: w / 2 + (p.y * 0.93 - p.x * 0.37) * 190, y: h * 0.95 - p.z * 190 });
        skeleton(canvas, frames[index], project, w, h, axis);
      }
      value.textContent = (Math.abs(q[axis]) < 0.05 ? '0.0' : q[axis].toFixed(1)) + '°' +
        (vision && vision.state !== 'ready' ? ' · ' + stateNames[vision.state] : '');
      const text = logs.filter((l) => l.at <= index).map((l) => l.text).join('\n') || '暂无输出';
      if (output.textContent !== text) {
        output.textContent = text;
        output.scrollTop = output.scrollHeight;
      }
    }
  }
  function stop() {
    cancelAnimationFrame(animation);
    animation = null;
    play.textContent = '播放';
  }
  play.onclick = () => {
    if (animation) return stop();
    if (slider.value === slider.max) draw(0);
    const start = performance.now() - Number(slider.value) * 1000 / sampleHz;
    let last = 0;
    play.textContent = '暂停';
    function tick(now) {
      if (now - last >= 50) {
        last = now;
        const index = Math.floor((now - start) * sampleHz / 1000);
        draw(Math.min(index, Number(slider.max)));
        if (index >= Number(slider.max)) return stop();
      }
      animation = requestAnimationFrame(tick);
    }
    animation = requestAnimationFrame(tick);
  };
  slider.oninput = () => {
    stop();
    draw(Number(slider.value));
  };
  function replot() {
    if (!dialog.open) return;
    position = plotComparison(el('compareChart'), runs[0].frames, runs[1].frames, Number(joint.value));
    draw(Number(slider.value));
  }
  joint.onchange = replot;
  new ResizeObserver(replot).observe(el('compareChart'));
  toggle.onclick = () => {
    pause();
    const selector = el('joint');
    joint.replaceChildren(...[...selector.options].map((o) => o.cloneNode(true)));
    joint.value = selector.value;
    slider.max = Math.max(...runs.map((r) => r.frames.length - 1));
    slider.value = slider.max;
    slider.disabled = play.disabled = slider.max === '0';
    for (const [i, { frames, scene }] of runs.entries()) {
      const { title, canvas } = pair[i];
      title.textContent = (scene === 'empty' ? '' : scenarios[scene] + ' · ') + seconds(frames.length - 1);
      if (frames[0].vision) {
        canvas.width = width;
        canvas.height = height;
      }
    }
    dialog.showModal();
    replot();
  };
  el('closeCompare').onclick = () => dialog.close();
  dialog.onclose = stop;
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  return {
    clear() {
      runs.length = 0;
      position = null;
      toggle.disabled = true;
      toggle.title = '修改代码再运行一次，即可对比';
      for (const item of pair) item.output.textContent = '';
    },
    remember({ frames, logs }, source, scene) {
      const prev = runs.at(-1);
      if (prev?.source === source && prev.scene === scene) runs.pop();
      if (runs.length === 2) runs.shift();
      // Keep references to existing pose arrays, never another simulator or video.
      runs.push({ source, scene, logs, frames: frames.map(({ q, pos, rot, vision }) =>
        vision ? { q, vision } : { q, pos, rot }) });
      toggle.disabled = runs.length < 2;
      if (!toggle.disabled) toggle.title = '对比最近两次运行';
    },
  };
}
