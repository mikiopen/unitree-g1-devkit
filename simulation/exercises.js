import { detectLamp, renderCamera } from './vision.js';
import { sampleHz } from './physics.js';

// Evaluate one finished recording, never the learner's printed text.
const joint = (data, name) => data.limits.findIndex((j) => j.name === name);
const near = (a, b) => Math.abs(a - b) < 0.01;
const shoulder = (data) => data.frames.at(-1).q[joint(data, 'right_shoulder_roll')].toFixed(1);

function waves(data) {
  const i = joint(data, 'right_elbow');
  return data.frames.filter((f, n, frames) =>
    n && near(f.target[i], 8) && !near(frames[n - 1].target[i], 8)).length;
}

export const exercises = {
  raise: {
    observe: '看右臂抬多高',
    goal: -90,
    edit: '把右肩角度改成 -90',
    predict: '手臂会抬得更高吗？',
    retry: '检查右肩是否保持在 -90°',
    baseline: shoulder,
    verify(data, scene, before) {
      const i = joint(data, 'right_shoulder_roll');
      const last = data.frames.at(-1);
      if (near(last.target[i], -90) && last.q[i] < -85) {
        const change = before ? before + '° → ' : '';
        return '右臂抬高了，实测 ' + change + shoulder(data) + '°';
      }
    },
  },
  wave: {
    observe: '数一数挥了几次手',
    goal: 3,
    edit: '把 range 里的次数改成 3',
    predict: '右肘曲线多了几个峰？',
    retry: '检查循环里的两次屈伸动作',
    baseline: waves,
    verify(data, scene, before) {
      if (waves(data) === 3)
        return before === 2 ? '挥手 2 次 → 3 次，右肘多了一个波峰' : '循环 3 次，右肘出现 3 个波峰';
    },
  },
  feedback: {
    observe: '看手臂到位后是否转腰',
    goal: 0.1,
    edit: '把允许误差改成 0.1',
    predict: '误差要求更严，还会转腰吗？',
    retry: '检查误差判断和等待循环',
    verify(data) {
      const waist = joint(data, 'waist_yaw');
      const arm = joint(data, 'right_shoulder_roll');
      const { frames } = data;
      const samples = frames.filter((f) => f.angleReads?.right_shoulder_roll);
      if (samples.length === 10 && near(samples[0].target[arm], -70) &&
          frames.every((f) => near(f.target[waist], 0)))
        return '检查了 10 次，始终没能连续达标';
    },
  },
  compose: {
    observe: '先看转腰动作',
    enable: 'move(0.6, left_shoulder_roll=60)',
    edit: '启用转腰后的抬臂动作',
    predict: '左臂会在什么时候抬起？',
    retry: '把抬臂放在转腰后、复位前',
    verify(data) {
      const arm = joint(data, 'left_shoulder_roll');
      const waist = joint(data, 'waist_yaw');
      const turn = data.frames.findIndex((f) => f.target[waist] > 10);
      const lift = data.frames.findIndex((f) => near(f.target[arm], 60));
      if (turn >= 0 && lift > turn && data.frames.some((f) => f.q[arm] > 50))
        return '先转腰再抬臂，新增的动作生效了';
    },
  },
  greet: {
    scene: 'pass',
    observe: '看路过时会不会挥手',
    goal: 1,
    edit: '把连续命中次数改成 1',
    predict: '只路过一次也会触发吗？',
    retry: '检查测距条件和 wave()',
    verify(data) {
      const elbow = joint(data, 'right_elbow');
      const hits = data.frames.filter((f) => f.reads && f.ray[4] >= 0);
      if (hits.length === 1 && data.frames.some((f) => f.q[elbow] < -40))
        return '只命中 1 次就挥手，路过也会误触发';
    },
  },
  search: {
    observe: '看能否找到左侧目标',
    goal: 40,
    edit: '把扫描步长改成 40',
    predict: '步长变大，还能找到目标吗？',
    retry: '检查扫描范围和取样位置',
    baseline: ({ frames }) => frames.filter((f) => f.reads).length,
    verify({ frames }, scene, before) {
      const reads = frames.filter((f) => f.reads);
      if (reads.length === 3 && reads.every((f) => f.ray[4] < 0) &&
          frames.some((f) => !f.reads && f.ray[4] >= 0))
        return before ? '取样 ' + before + ' 次 → 3 次，漏掉了目标' : '射线扫过目标，3 次取样却都错过了';
    },
  },
  camera: {
    observe: '看绿灯往哪边移',
    goal: -18,
    edit: '把转腰角度改成 -18',
    predict: '反向转腰，绿灯移到哪边？',
    retry: '转腰前后各拍一张照片',
    verify({ frames, events }, scene) {
      const photos = events.filter((e) => e.kind === 'capture');
      if (photos.length < 2) return;
      const lamp = ({ frame }) =>
        detectLamp(renderCamera(scene, frames[frame].vision.pose, frame / sampleHz));
      const first = lamp(photos[0]), last = lamp(photos.at(-1));
      if (first && last && last.cx < first.cx)
        return '向右转腰，绿灯向左移了 ' + (first.cx - last.cx) + ' 像素';
    },
  },
  detect: {
    scene: 'lamp-off',
    observe: '看熄灯时有没有识别框',
    goal: 5,
    edit: '把最小面积改成 5',
    predict: '主灯没亮，为什么会有框？',
    retry: '确认 detect 用了新的面积阈值',
    verify({ events }) {
      const spot = events.find((e) => e.kind === 'detect')?.result;
      if (spot?.color === 'red' && spot.area >= 5 && spot.area < 50)
        return spot.area + ' 像素的小红点被误认成了灯';
    },
  },
  retry: {
    observe: '看亮灯后能否重试成功',
    goal: 0.1,
    edit: '把重试间隔改成 0.1 秒',
    predict: '重试时灯亮了吗？',
    retry: '检查重试前的 hold(delay)',
    verify({ events }) {
      const samples = events.filter((e) => e.kind === 'detect');
      if (samples.length === 2 && samples[1].frame < 0.8 * sampleHz &&
          events.some((e) => e.state === 'retry') && events.some((e) => e.state === 'unknown'))
        return '两次拍照都早于亮灯，只能判为未知';
    },
  },
  patrol: {
    observe: '看 B 点告警后还去不去 C',
    enable: 'if result == "alert": break',
    edit: '启用 break，告警时提前返程',
    predict: 'B 点告警后会直接返回吗？',
    retry: '检查 break 的缩进和返程调用',
    verify({ events, frames }) {
      const visits = events.filter((e) => e.kind === 'state' && e.state === 'arrived');
      const alarm = events.findIndex((e) => e.station === 'B' && e.state === 'alert');
      if (visits.map((e) => e.station).join() === 'A,B' && alarm >= 0 &&
          events[alarm + 1]?.state === 'returning' && events.at(-1)?.state === 'done' &&
          near(frames.at(-1).vision.x, 0))
        return 'B 点告警后跳过 C，已返回起点';
    },
  },
};
