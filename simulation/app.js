import { confirmEdit, lessonPicker, setChoices, syncChoices } from './controls.js';
import { lessons } from './lessons.js';
import { loadLab } from './runner.js';
import { createView } from './view.js';
import { sampleHz } from './physics.js';
import { plot, chartPosition } from './chart.js';
import { clearError, completion, describeError, refresh, download } from './editor.js';
import { scenarios } from './scenes.js';
import { drawRange } from './range-view.js';
import { createVisionView } from './vision-view.js';
import { createPractice } from './practice.js';
import { openStudy } from './study.js';
import { createSteps } from './steps.js';
import { challenges } from './challenges.js';
import { createComparison } from './compare.js';
import { setupBackup } from './backup.js';

const el = (id) => document.getElementById(id);
let noticeTimer;
function saveNotice(state) {
  const notice = el('storageNotice');
  const labels = {
    restored: '已恢复进度',
    imported: '已导入进度',
    saved: '已自动保存',
    unavailable: '本机未保存',
    damaged: '部分记录损坏',
  };
  clearTimeout(noticeTimer);
  notice.dataset.state = state;
  if (notice.textContent !== labels[state]) notice.textContent = labels[state];
  notice.hidden = false;
  if (state === 'saved' || state === 'restored' || state === 'imported')
    noticeTimer = setTimeout(() => { notice.hidden = true; }, 2200);
}
const study = openStudy(lessons, saveNotice);
const { drafts, attempts } = study;
let inChallenge = study.inChallenge;
const challenge = () => challenges[lessons[active].id];
const scene = () => inChallenge ? attempts[active].scene : study.scenes[active];
const starter = () => inChallenge ? challenge().starter : lessons[active].code;
const comparison = createComparison(() => { if (playing) setPlaying(false); });
const steps = createSteps((at) => {
  if (at != null) cursor = at;
  setPlaying(false);
}, () => {
  focusStage(false);
  if (!recording || recording.empty || (recording.preview && !cursor && !playing)) return run(false, true);
  if (!recording.trace?.steps.length) return report('没有可单步的语句', lastOutput);
  steps.begin(cursor === recording.frames.length - 1 ? 0 : cursor);
}, () => {
  clearRecording();
  guide('idle');
});
function guide(state) {
  if (!inChallenge) practice.update(state);
}
const stage = document.querySelector('.stage');
const showVision = createVisionView((at) => {
  if (!task && recording && !recording.empty && !recording.partial) {
    steps.close();
    cursor = at;
    setPlaying(false);
  }
});
function viewMode(pose) {
  el('axisOptions').hidden = true;
  const camera = lessons[active].vision;
  stage.hidden = Boolean(camera && !pose);
  el('visionPanel').hidden = !stage.hidden;
  el('backToVision').hidden = !camera || !pose;
}
el('viewPose').onclick = () => {
  viewMode(true);
  render(cursor);
};
el('backToVision').onclick = () => {
  focusStage(false);
  viewMode(false);
  render(cursor);
};
const code = el('code'),
  timeline = el('timeline'),
  selector = el('joint');
let lab,
  show,
  limits,
  active = 0,
  ready = false,
  task = null,
  suspended = null;
let recording,
  cursor = 0,
  playing = false,
  animation,
  lastTime,
  progress,
  lastOutput = '';
const names = {
  shoulder_roll: '肩侧抬',
  shoulder_pitch: '肩前后摆',
  shoulder_yaw: '肩旋转',
  wrist_roll: '腕翻转',
  wrist_pitch: '腕俯仰',
  wrist_yaw: '腕偏转',
  elbow: '肘屈伸',
  hip_pitch: '髋前后摆',
  hip_roll: '髋侧摆',
  hip_yaw: '髋旋转',
  knee: '膝屈伸',
  ankle_pitch: '踝俯仰',
  ankle_roll: '踝侧摆',
  waist_pitch: '腰俯仰',
  waist_roll: '腰侧弯',
  waist_yaw: '转腰',
};
function label(name) {
  const split = name.indexOf('_');
  const side = { left: '左', right: '右' }[name.slice(0, split)];
  return side ? side + names[name.slice(split + 1)] : names[name];
}

function populate(list) {
  limits = list;
  completion.setJoints(list, label);
  for (const [i, { name, min, max }] of list.entries()) {
    selector.add(new Option(label(name), String(i)));
    const tr = document.createElement('tr');
    for (const text of ['q' + i, label(name), name, min + '° ~ ' + max + '°']) {
      const cell = document.createElement('td');
      cell.textContent = text;
      tr.append(cell);
    }
    el('joints').append(tr);
  }
}

function report(status, text, error = false) {
  if (!error) clearError();
  const state = el('status');
  if (state.textContent !== status) state.textContent = status;
  state.dataset.phase = error
    ? 'error'
    : playing || task
      ? 'active'
      : status === '运行完成'
        ? 'done'
        : 'idle';
  el('status').parentElement.parentElement.classList.toggle('error', error);
  if (lastOutput !== text) {
    el('log').textContent = text;
    el('log').scrollTop = el('log').scrollHeight;
    lastOutput = text;
  }
}

function angleText(value) {
  return (Math.abs(value) < 0.05 ? 0 : value).toFixed(1) + '°';
}

function render(at) {
  if (!recording) return;
  const { frames, logs, preview } = recording;
  cursor = Math.max(0, Math.min(frames.length - 1, at));
  const frame = frames[cursor],
    joint = Number(selector.value);
  const end = cursor === frames.length - 1;
  const manual = steps.render(cursor, !task && (playing || (cursor > 0 && !end)));
  const q = angleText(frame.q[joint]);
  timeline.value = cursor;
  timeline.setAttribute('aria-valuetext', (cursor / sampleHz).toFixed(2) + ' 秒');
  timeline.style.setProperty('--progress', (100 * cursor) / Math.max(1, frames.length - 1) + '%');
  el('time').textContent = (cursor / sampleHz).toFixed(2) + ' s';
  el('target').textContent = angleText(frame.target[joint]);
  el('actual').textContent = q;
  if (!stage.hidden) show(frame, joint, label(limits[joint].name), q);
  else showVision(recording, cursor, lessons[active], scene(), playing, manual);
  if (!el('rangePanel').hidden) drawRange(recording.empty ? null : frame.ray);
  plot(frames, joint, cursor);
  const messages = logs
    .filter((l, i) => manual ? i < manual.logs : l.at <= cursor)
    .map((l) => '[' + (l.at / sampleHz).toFixed(2) + ' s] ' + l.text);
  const done = end && !recording.partial &&
    (!manual || (manual === recording.trace.steps.at(-1) && !recording.trace.truncated));
  if (!recording.failed && !task) {
    const status = recording.partial ? '单步调试' : manual && !done ? '单步回放' : playing
      ? '播放中'
      : recording.empty
        ? '待运行'
        : done
          ? '运行完成'
          : cursor
            ? '已暂停'
            : preview
              ? '示例预览'
              : '已复位';
    report(status, messages.join('\n') || (done && !recording.empty ? '无输出' : ''));
    if (done && !playing && !recording.empty && !recording.reviewed) {
      recording.reviewed = true;
      if (!inChallenge) practice.finish(recording, scene());
    }
  }
}
function setPlaying(value) {
  if (value && suspended) return suspended.advance(true);
  el('axisOptions').hidden = true;
  playing = value;
  cancelAnimationFrame(animation);
  const button = el('play');
  button.querySelector('use').setAttribute('href', value ? '#pauseIcon' : '#playIcon');
  button.title = suspended ? '继续运行剩余代码' : value ? '暂停' : '播放';
  button.setAttribute('aria-label', button.title);
  if (value) {
    steps.close();
    if (!recording.reviewed) guide('watch');
    if (cursor === recording.frames.length - 1) cursor = 0;
    lastTime = performance.now();
    progress = cursor;
    animation = requestAnimationFrame(tick);
  }
  render(cursor);
}
function tick(now) {
  const diff = now - lastTime;
  if (diff >= 1000 / 32) {
    progress += (Math.min(diff, 120) * sampleHz * Number(el('speed').value)) / 1000;
    lastTime = now;
    if (progress >= recording.frames.length - 1) {
      cursor = recording.frames.length - 1;
      setPlaying(false);
      return;
    }
    if (Math.floor(progress) !== cursor) render(Math.floor(progress));
  }
  animation = requestAnimationFrame(tick);
}
function controls() {
  const busy = Boolean(task);
  for (const button of el('choices').children) button.disabled = !ready || busy;
  el('scene').disabled = !ready || busy;
  el('visionScene').disabled = !ready || busy;
  el('sensorCsv').disabled = busy || !recording || recording.empty;
  el('debugToggle').disabled = !ready || busy;
  el('exitSteps').disabled = busy;
  el('challengeToggle').disabled = !ready || busy;
  el('judge').disabled = !ready || busy;
  el('exportStudy').disabled = el('importStudy').disabled = !ready || busy;
  el('backPractice').disabled = !ready;
  el('run').disabled = !ready || busy;
  el('run').setAttribute('aria-busy', String(busy));
  el('run').querySelector('span').textContent = busy ? '计算中' : '运行代码';
  for (const id of ['open', 'restore', 'save', 'hint', 'reference']) el(id).disabled = !ready;
  el('reset').disabled = !ready;
  const short = !recording || recording.frames.length < 2;
  el('csv').disabled = busy || short;
  el('play').disabled = busy || (short && !suspended);
  timeline.disabled = busy || short || !!suspended;
  selector.disabled = !ready || busy;
}
function loadRecording(data, stepIndex = null, start = 0) {
  recording = data;
  steps.load(data, suspended?.advance);
  cursor = start;
  timeline.max = data.frames.length - 1;
  el('duration').textContent = ((data.frames.length - 1) / sampleHz).toFixed(2) + ' s';
  controls();
  if (stepIndex != null && data.trace?.steps.length) return steps.show(stepIndex);
  setPlaying(false);
  if (stepIndex != null) report('没有可单步的语句', lastOutput);
}
function cancel() {
  suspended?.controller.abort();
  suspended = null;
  task?.abort();
  task = null;
  steps.close();
  setPlaying(false);
  controls();
}
function clearRecording() {
  cancel();
  if (recording)
    loadRecording({ frames: [{ ...recording.frames[0], reads: 0 }], logs: [], empty: true });
}

function verdict(message, state = '') {
  el('verdict').textContent = message;
  el('verdict').dataset.state = state;
  el('nextChallenge').hidden = state !== 'passed' || attempts.every((item) => item.passed);
}
function selectScene(value) {
  if (inChallenge) {
    attempts[active].scene = value;
    study.saveChallenge(active);
  } else {
    study.scenes[active] = value;
    study.save(active);
  }
}

async function run(preview = false, single = false, judge = false) {
  if (!lab) return;
  completion.hide();
  cancel();
  if (lessons[active].vision) viewMode(false);
  if (recording) render(0);
  const current = new AbortController();
  task = current;
  controls();
  report('计算中', '');
  guide(preview ? 'busy' : 'run');
  try {
    // An edited draft may be unfinished. Initialize just the model on reopen.
    const empty = preview && (inChallenge || code.value !== lessons[active].code);
    const source = preview ? (empty ? null : lessons[active].code) : code.value;
    let stepIndex = single ? 0 : null, resumeAt = 0;
    function paused(snapshot, resume) {
      if (current !== task) return;
      task = null;
      suspended = {
        controller: current,
        advance(continueAll) {
          if (suspended?.controller !== current) return;
          stepIndex = continueAll ? null : snapshot.trace.steps.length;
          resumeAt = cursor;
          suspended = null;
          task = current;
          controls();
          el('forwardStep').disabled = el('backStep').disabled = true;
          report('计算中', lastOutput);
          resume(continueAll);
        },
      };
      loadRecording(snapshot, stepIndex);
    }
    // Run one case at a time. Stop at the first failure and show its recording.
    const cases = judge ? [...(challenge().cases ?? ['empty'])] : [scene()];
    // Leave the learner's chosen scene on screen after a successful check
    // without keeping all the other recordings or running it twice.
    if (cases.length > 1 && cases.includes(scene())) {
      cases.splice(cases.indexOf(scene()), 1);
      cases.push(scene());
    }
    let result, failure, tested;
    for (const [i, id] of cases.entries()) {
      tested = id;
      if (judge) verdict('正在验收 ' + (i + 1) + ' / ' + cases.length);
      result = await lab.run(source, current.signal, id, single ? paused : null);
      if (current !== task) return;
      if (judge) {
        failure = challenge().verify(result, id);
        if (failure) break;
      }
    }
    task = null;
    if (!limits) populate(result.limits);
    if (!ready || preview) selector.value = limits.findIndex((l) => l.name === lessons[active].joint);
    ready = true;
    updatePicker(active, true);
    el('loading').hidden = true;
    if (preview) guide('idle');
    if (judge) {
      if (!failure) attempts[active].passed = true;
      selectScene(tested);
      el(lessons[active].vision ? 'visionScene' : 'scene').value = tested;
      practice.marks(true);
      const prefix = cases.length > 1 ? scenarios[tested] + ' · ' : '';
      verdict(failure ? prefix + failure : '✓ 挑战通过' + (cases.length > 1 ? ' · ' + cases.length + ' 个场景' : ''),
        failure ? 'failed' : 'passed');
    }
    if (!empty) comparison.remember(result, source, tested);
    const lastFrame = result.frames.length - 1;
    loadRecording({ ...result, preview, empty }, stepIndex, judge ? lastFrame : resumeAt);
    if (!preview && stepIndex == null && !judge && resumeAt < lastFrame) {
      if (matchMedia('(max-width:940px)').matches)
        (stage.hidden ? el('visionPanel') : stage).scrollIntoView();
      setPlaying(true);
    }
  } catch (error) {
    if (current !== task) return;
    task = null;
    clearRecording();
    if (recording) recording.failed = true;
    if (!ready) el('loading').textContent = '加载失败，请用新版 Chrome 或 Edge 打开。';
    expandCode(false);
    report('运行出错', describeError(error.message, limits), true);
    guide('error');
    if (judge) verdict('检查标红的代码，再点验收', 'failed');
    el('log').scrollIntoView({ block: 'nearest' });
  }
}

function choose(index, restore = false, challengeMode = inChallenge, preview = true) {
  if (ready) clearRecording();
  if (index !== active || challengeMode !== inChallenge) {
    comparison.clear();
    focusStage(false);
    expandCode(false);
  }
  active = index;
  inChallenge = challengeMode;
  const lesson = lessons[index];
  viewMode(false);
  el('rangePanel').hidden = !lesson.scenes || !!lesson.vision;
  const picker = el(lesson.vision ? 'visionScene' : 'scene');
  picker.replaceChildren();
  for (const id of lesson.scenes ?? []) picker.add(new Option(scenarios[id], id));
  picker.value = scene();
  for (const key of ['title', 'intro', 'tip']) el(key).textContent = lesson[key];
  document.querySelector('.workbench').classList.toggle('inChallenge', inChallenge);
  for (const id of ['backPractice', 'challengePanel', 'verdict']) el(id).hidden = !inChallenge;
  for (const id of ['practiceToggle', 'challengeToggle']) el(id).hidden = inChallenge;
  el('challengeToggle').querySelector('span').textContent = attempts[index].passed ? '挑战 ✓' : '挑战';
  el('restore').title = inChallenge ? '恢复挑战起始代码' : '恢复示例';
  el('restore').setAttribute('aria-label', el('restore').title);
  verdict('');
  updatePicker(index, ready);
  if (inChallenge) {
    const attempt = attempts[index];
    if (restore) {
      attempt.code = starter();
      attempt.passed = false;
    }
    code.value = attempt.code;
    el('title').textContent = '挑战 · ' + lesson.name;
    el('goal').textContent = el('intro').textContent = challenge().goal;
    el('tip').textContent = challenge().hint;
    if (attempt.passed) verdict('✓ 已通过本题', 'passed');
    else verdict('改好代码后，点「验收」');
  } else {
    if (restore) drafts[index] = lesson.code;
    code.value = drafts[index];
  }
  setChoices(lesson.tune);
  controls();
  code.scrollTop = code.scrollLeft = 0;
  refresh();
  practice.choose(index, restore, inChallenge);
  practice.marks(inChallenge);
  if (restore) {
    if (inChallenge) study.saveChallenge(index);
    else study.save(index);
  } else if (ready) study.select(index, inChallenge);
  if (limits) selector.value = limits.findIndex((l) => l.name === lesson.joint);
  if (preview && !inChallenge && code.value === lesson.code) run(true);
  else render(0);
}
const updatePicker = lessonPicker(lessons, choose);
const practice = createPractice(lessons, study, choose, () => {
  if (task || !recording || recording.empty) return;
  steps.close();
  cursor = recording.frames.length - 1;
  setPlaying(false);
});
code.oninput = (event) => {
  if (inChallenge) {
    attempts[active].code = code.value;
    verdict('改好代码后，点「验收」');
  } else {
    drafts[active] = code.value;
    syncChoices();
  }
  refresh();
  if (ready && (task || !recording?.empty || recording.failed)) clearRecording();
  guide('edit');
  if (inChallenge) study.saveChallenge(active);
  else study.save(active);
  completion.input(event);
};
el('challengeToggle').onclick = () => choose(active, false, true);
el('backPractice').onclick = () => choose(active, false, false);
el('judge').onclick = () => {
  expandCode(false);
  run(false, false, true);
};
el('nextChallenge').onclick = () => {
  const next = attempts.findIndex((a, i) => i > active && !a.passed);
  choose(next < 0 ? attempts.findIndex((a) => !a.passed) : next);
};
el('run').onclick = () => run();
function expandCode(expanded) {
  document.querySelector('.workbench').classList.toggle('expanded', expanded);
  el('expand').setAttribute('aria-pressed', String(expanded));
  el('expand').querySelector('span').textContent = expanded ? '收起' : '展开';
  el('expand').title = expanded ? '收起代码区' : '展开代码区';
  el('expand')
    .querySelector('use')
    .setAttribute('href', expanded ? '#shrinkIcon' : '#expandIcon');
  refresh();
}
function focusStage(focus) {
  document.body.classList.toggle('focused', focus);
  const button = el('focusStage');
  button.setAttribute('aria-pressed', String(focus));
  button.title = focus ? '还原视图' : '放大视图';
  button.setAttribute('aria-label', button.title);
  button.querySelector('use').setAttribute('href', focus ? '#shrinkIcon' : '#expandIcon');
}
el('focusStage').onclick = () => focusStage(!document.body.classList.contains('focused'));
document.addEventListener('keydown', (event) => {
  if (event.isComposing || document.querySelector('dialog[open]') || !el('tabs').hidden) return;
  if (steps.key(event)) return;
  if (event.key === 'Escape') {
    if (!el('axisOptions').hidden) {
      el('axisOptions').hidden = true;
      return;
    }
    focusStage(false);
    expandCode(false);
  }
  if (
    event.code === 'Space' &&
    !event.repeat &&
    !event.target.closest('button, select, input, textarea, pre') &&
    !el('play').disabled
  ) {
    event.preventDefault();
    setPlaying(!playing);
  }
});
el('expand').onclick = () => expandCode(el('expand').getAttribute('aria-pressed') !== 'true');

el('scene').onchange = el('visionScene').onchange = (event) => {
  selectScene(event.target.value);
  clearRecording();
  guide('idle');
  if (inChallenge) verdict('点「运行代码」试试这个场景');
  // Only the bundled example may run automatically after a scene change.
  if (!inChallenge && code.value === lessons[active].code) run(true);
};
el('play').onclick = () => setPlaying(!playing);
el('reset').onclick = () => {
  if (recording.partial) clearRecording();
  else cancel();
  cursor = 0;
  recording.failed = false;
  setPlaying(false);
  guide('idle');
  if (inChallenge) verdict('改好代码后，点「验收」');
};
el('restore').onclick = () => {
  if (code.value === starter()) choose(active, true);
  else confirmEdit(inChallenge ? '重置本题的代码和挑战进度？' : '恢复示例并覆盖当前代码？',
    '恢复', () => choose(active, true));
};
el('save').onclick = () => download('g1-lab.py', code.value);
el('sensorCsv').onclick = () => {
  const waist = limits.findIndex((l) => l.name === 'waist_yaw');
  const elbow = limits.findIndex((l) => l.name === 'right_elbow');
  const rows = ['time_s,distance_m,reads,waist_yaw_deg,right_elbow_deg'];
  for (const [i, { ray, reads, q }] of recording.frames.entries()) {
    const metres = ray[4] < 0 ? '' : ray[4].toFixed(5);
    rows.push(
      [(i / sampleHz).toFixed(2), metres, reads, q[waist].toFixed(3), q[elbow].toFixed(3)].join(','),
    );
  }
  download('g1-range-' + scene() + '.csv', rows.join('\n') + '\n');
};
el('csv').onclick = () => {
  const rows = [['time_s', ...limits.map((_, i) => 'q' + i + '_rad')].join(',')];
  for (const [i, frame] of recording.frames.entries()) {
    const radians = Array.from(frame.q, (value) => ((value * Math.PI) / 180).toFixed(7));
    rows.push([(i / sampleHz).toFixed(2), ...radians].join(','));
  }
  download('g1-feedback.csv', rows.join('\n') + '\n');
};
el('open').onclick = () => el('file').click();
el('file').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  if (file.size > 64000) {
    expandCode(false);
    clearError();
    report('文件过大', '请选择 64 KB 以内的脚本。', true);
    return;
  }
  const index = active, mode = inChallenge;
  const text = await file.text();
  if (index !== active || mode !== inChallenge) return;
  function replace() {
    code.value = text;
    code.dispatchEvent(new Event('input'));
    code.focus();
  }
  if (code.value === starter()) replace();
  else confirmEdit('打开脚本并覆盖当前代码？', '打开', replace);
};
selector.onchange = () => {
  el('axisOptions').hidden = true;
  render(cursor);
};
function inspectJoint(index) {
  if (!ready || task) return;
  selector.value = String(index);
  setPlaying(false);
  const group = (name) => name.replace(/_(pitch|roll|yaw)$/, '');
  const part = group(limits[index].name);
  const menu = el('axisOptions');
  menu.replaceChildren();
  for (const [i, { name }] of limits.entries()) {
    if (i === index || group(name) !== part) continue;
    const option = document.createElement('button');
    option.textContent = label(name);
    option.onclick = () => {
      selector.value = String(i);
      selector.onchange();
    };
    menu.append(option);
  }
  menu.hidden = !menu.childElementCount;
}
document.addEventListener('pointerdown', (event) => {
  if (!el('axisOptions').contains(event.target)) el('axisOptions').hidden = true;
});
timeline.oninput = () => {
  steps.close();
  cursor = Number(timeline.value);
  setPlaying(false);
};
const chart = el('chart');
function seekChart(event) {
  if (timeline.disabled) return;
  steps.close();
  cursor = Math.round(chartPosition(event) * Number(timeline.max));
  setPlaying(false);
}
chart.onpointerdown = (event) => {
  if (event.button !== 0 || timeline.disabled) return;
  chart.setPointerCapture(event.pointerId);
  seekChart(event);
};
chart.onpointermove = (event) => {
  if (chart.hasPointerCapture(event.pointerId)) seekChart(event);
};
new ResizeObserver(() => {
  if (recording) plot(recording.frames, Number(selector.value), cursor);
}).observe(el('chart'));
document.addEventListener('visibilitychange', () => {
  if (document.hidden && playing) setPlaying(false);
});

function info(section) {
  const titles = { helpBody: '使用指南', refBody: '关节与指令', lessonBody: '本课提示', traceback: '错误详情' };
  el('infoTitle').textContent = titles[section];
  for (const key of Object.keys(titles)) el(key).hidden = key !== section;
  if (section === 'helpBody') {
    el('transferStatus').hidden = true;
    const count = study.progress.filter((p) => p.passed).length;
    const storage = el('storageNotice').dataset.state;
    el('studySummary').textContent = storage === 'unavailable'
      ? '无法保存到本机，请导出进度备份。'
      : storage === 'damaged'
        ? '部分记录无法读取，其他课程仍可使用。'
        : '跟练 ' + count + ' / ' + lessons.length + ' · 挑战 ' + attempts.filter((a) => a.passed).length + ' / ' + lessons.length;
  }
  el('info').showModal();
  document.querySelector('.details').scrollTop = 0;
}
el('help').onclick = () => info('helpBody');
el('storageNotice').onclick = () => info('helpBody');
setupBackup(lessons, study, () => ({ id: lessons[active].id, challenge: inChallenge }), (index, challenge) => {
  comparison.clear();
  expandCode(false);
  focusStage(false);
  choose(index, false, challenge, false);
  saveNotice('imported');
});
el('clearStudy').onclick = () => {
  confirmEdit('清除本浏览器中十节课的草稿、跟练和挑战进度？', '清除并重新开始', () => {
    if (study.clear()) location.reload();
    else el('studySummary').textContent = '未能清除全部记录，请检查浏览器存储设置。';
  });
};
el('reference').onclick = () => info('refBody');
el('hint').onclick = () => info('lessonBody');
el('errorDetails').onclick = () => info('traceback');
el('close').onclick = () => el('info').close();
el('info').onclick = (e) => {
  if (e.target === el('info')) el('info').close();
};

async function init() {
  choose(study.initial);
  code.readOnly = true;
  try {
    lab = await loadLab(BUNDLE);
    el('notice').textContent = lab.notice;
    show = createView(lab.visuals, inspectJoint);
    await run(true);
  } catch (error) {
    el('loading').textContent = '加载失败，请用新版 Chrome 或 Edge 打开。';
    report('初始化出错', error.message, true);
  } finally {
    code.readOnly = false;
  }
}
init();
