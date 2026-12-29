import { renderCamera, width, height, barrier, stations } from './vision.js';
import { stateNames } from './inspection.js';
import { sampleHz } from './physics.js';
import { download } from './editor.js';

const el = (id) => document.getElementById(id);
const rgb = el('rgb'),
  imageCtx = rgb.getContext('2d'),
  marks = el('overlay').getContext('2d');
const display = imageCtx.createImageData(width, height);
const seconds = (i) => (i / sampleHz).toFixed(2);
const lampName = (lamp) => (lamp ? (lamp.color === 'red' ? '红灯' : '绿灯') : '未识别');
const status = { ok: '正常', unknown: '不明', alert: '告警' };
const origin = { 起点: 0, ...stations };
const percent = (x) => (100 * x) / stations.C + '%';

function csv(events, scene) {
  const lines = ['time_s,scene,position_m,station,event,state,captured_s,color,area_px,cx_px,cy_px'];
  for (const e of events) {
    const lamp = e.result;
    lines.push(
      [
        seconds(e.frame),
        scene,
        e.x.toFixed(3),
        e.station,
        e.kind,
        e.state,
        e.source == null ? '' : seconds(e.source),
        lamp?.color,
        lamp?.area,
        lamp?.cx,
        lamp?.cy,
      ].join(','),
    );
  }
  download('g1-' + scene + '.csv', '\uFEFF' + lines.join('\n') + '\n');
}

export function paint(pixels, context = imageCtx, image = display) {
  const rgba = image.data;
  for (let i = 0; i < pixels.length; i++) {
    const p = pixels[i];
    rgba[4 * i] = p >>> 16;
    rgba[4 * i + 1] = (p >> 8) & 255;
    rgba[4 * i + 2] = p & 255;
    rgba[4 * i + 3] = 255;
  }
  context.putImageData(image, 0, 0);
}

export function createVisionView(seek) {
  let lesson,
    scene,
    record,
    events = [],
    lastEvent = -1,
    lastFrame = -1;
  let x = 80,
    y = 48,
    box = null;
  const points = {};
  for (const [key, value] of Object.entries(origin)) {
    const point = document.createElement('span');
    point.style.left = percent(value);
    el('waypoints').append(point);
    points[key] = point;
  }
  function inspectPixel() {
    const offset = (y * width + x) * 4;
    const values = Array.from(display.data.subarray(offset, offset + 3));
    el('pixelXY').textContent = '(' + x + ', ' + y + ')';
    el('pixelRGB').textContent = values.join(', ');
    el('swatch').style.backgroundColor = 'rgb(' + values.join(',') + ')';
    marks.clearRect(0, 0, width * 4, height * 4);
    marks.lineWidth = 3;
    if (box) {
      const [x0, y0, x1, y1] = box;
      marks.strokeStyle = '#ffdf49';
      marks.strokeRect((x0 - 1) * 4, (y0 - 1) * 4, (x1 - x0 + 3) * 4, (y1 - y0 + 3) * 4);
    }
    marks.strokeStyle = 'white';
    marks.beginPath();
    marks.arc(4 * x + 2, 4 * y + 2, 8, 0, Math.PI * 2);
    marks.stroke();
    marks.lineWidth = 1.5;
    marks.strokeStyle = '#142643';
    marks.stroke();
  }
  el('monitor').onclick = (e) => {
    if (record?.empty || !record) return;
    const r = rgb.getBoundingClientRect();
    x = Math.max(0, Math.min(width - 1, Math.floor((width * (e.clientX - r.left)) / r.width)));
    y = Math.max(0, Math.min(height - 1, Math.floor((height * (e.clientY - r.top)) / r.height)));
    inspectPixel();
  };
  el('snapshot').onclick = () => {
    const a = document.createElement('a');
    a.href = rgb.toDataURL('image/png');
    a.download = 'g1-' + scene + '-' + seconds(lastFrame) + 's.png';
    a.click();
  };
  el('eventCsv').onclick = () => csv(record.events, scene);
  const allEvents = el('allEvents');
  let expanded = false;
  function filterEvents() {
    allEvents.setAttribute('aria-pressed', String(expanded));
    allEvents.textContent = expanded ? '仅关键帧' : '全部事件';
    const list = el('eventList');
    [...list.children].forEach((item, i) => {
      const e = events[i];
      item.hidden =
        lesson.patrol && !expanded && e.kind === 'state' && !['retry', 'blocked'].includes(e.state);
    });
    highlightEvent(lastEvent);
  }
  function highlightEvent(index) {
    const list = el('eventList');
    while (index >= 0 && list.children[index].hidden) index--;
    [...list.children].forEach((b, i) => b.classList.toggle('current', i === index));
    const focus = list.children[index];
    list.scrollLeft = focus ? focus.offsetLeft - list.clientWidth / 2 + focus.offsetWidth / 2 : 0;
  }
  allEvents.onclick = () => {
    expanded = !expanded;
    filterEvents();
  };

  let eventLimit;
  function reset(data, activity, sceneId, limit) {
    eventLimit = limit;
    lesson = activity;
    scene = sceneId;
    record = data;
    lastFrame = -1;
    lastEvent = -1;
    box = null;
    x = 80;
    y = 48;
    el('route').hidden = !lesson.patrol;
    el('barrier').hidden = scene !== 'route-block';
    el('barrier').style.left = percent(barrier);
    el('phaseLabel').textContent = lesson.patrol || lesson.task ? '任务状态' : '实际腰角';
    const list = el('eventList');
    list.replaceChildren();
    const available = (data.events ?? []).slice(0, limit);
    const detected = new Set(available.map((e) => e.source));
    events = available.filter((e) => e.kind !== 'capture' || !detected.has(e.frame));
    for (const e of events) {
      const b = document.createElement('button');
      let caption =
        e.kind === 'capture' ? '拍照' : e.kind === 'detect' ? lampName(e.result) : stateNames[e.state];
      if (lesson.patrol && e.station !== '起点') caption = e.station + ' · ' + caption;
      b.textContent = seconds(e.frame) + ' s  ' + caption;
      b.title = '回看 ' + b.textContent;
      b.onclick = () => seek(e.source ?? e.frame);
      list.append(b);
    }
    expanded = false;
    allEvents.hidden = !lesson.patrol || !events.length;
    if (!events.length) list.textContent = '暂无事件';
    else filterEvents();
    el('eventCsv').disabled = !events.length;
    el('snapshot').disabled = !!record.empty;
    el('monitor').classList.toggle('waiting', !!record.empty);
    if (record.empty) {
      imageCtx.clearRect(0, 0, width, height);
      marks.clearRect(0, 0, width * 4, height * 4);
      for (const id of ['pixelXY', 'pixelRGB', 'found', 'centroid', 'phase', 'metres'])
        el(id).textContent = '—';
      el('swatch').style.background = 'transparent';
      el('route').hidden = true;
    }
  }

  function draw(data, at, activity, sceneId, playing, step) {
    if (record !== data || scene !== sceneId || lesson !== activity || eventLimit !== step?.events)
      reset(data, activity, sceneId, step?.events);
    if (data.empty) return;
    const frame = data.frames[at],
      current = frame.vision;
    if (!current) return;
    // Only reconstruct the requested frame. No full video buffer is retained.
    let active = -1,
      detection = null;
    const results = {};
    for (let i = 0; i < events.length && events[i].frame <= at; i++) {
      active = i;
      const e = events[i];
      if (e.kind === 'detect') detection = e;
      if (e.kind === 'state' && status[e.state]) results[e.station] = e.state;
    }
    if (playing && active === lastEvent && at >= lastFrame && at - lastFrame < 4) return;
    lastFrame = at;
    if (active !== lastEvent) {
      lastEvent = active;
      highlightEvent(active);
    }
    paint(renderCamera(scene, current.pose, at / sampleHz));
    const result = detection?.result;
    box = null;
    // Only overlay a detection from this snapshot or an unchanged, stationary view.
    if (result) {
      const original = data.frames[detection.source].vision.pose;
      const stationary = original.every((value, i) => Math.abs(value - current.pose[i]) < 0.002);
      if (stationary && at >= detection.source && at - detection.source < sampleHz * 2) box = result.box;
    }
    inspectPixel();
    el('found').textContent = detection
      ? lampName(result) + (result ? ' · ' + result.area + ' px' : '')
      : '未取样';
    el('centroid').textContent = detection
      ? seconds(detection.source) + ' s' + (result ? ' · (' + result.cx + ', ' + result.cy + ')' : '')
      : '';
    el('phase').textContent =
      lesson.patrol || lesson.task
        ? (lesson.patrol && (step?.station ?? current.station) !== '起点' ? (step?.station ?? current.station) + ' · ' : '') +
          stateNames[step?.state ?? current.state]
        : frame.q[12].toFixed(1) + '°';
    if (!lesson.patrol) return;
    el('position').style.left = percent(current.x);
    el('metres').textContent = current.x.toFixed(2) + ' m';
    for (const [key, item] of Object.entries(points)) {
      item.dataset.result = results[key] ?? '';
      item.textContent = key === '起点' ? key : key + ' ' + (status[results[key]] ?? '待检');
    }
  }
  return draw;
}
