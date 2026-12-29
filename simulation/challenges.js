import { detectLamp, renderCamera } from './vision.js';
import { sampleHz } from './physics.js';

// Judge the recorded motion and sensor evidence. The script and stdout are
// deliberately not inputs: a different implementation can solve the same task.
const joint = (data, name) => data.limits.findIndex((j) => j.name === name);
const final = (data) => data.frames.at(-1);
const detections = (data) => data.events.filter((e) => e.kind === 'detect');
function atHome(data) {
  const start = data.frames[0].target;
  return final(data).q.every((v, i) => Math.abs(v - start[i]) < 6);
}

function waveCount(data) {
  const arm = joint(data, 'right_shoulder_roll');
  const elbow = joint(data, 'right_elbow');
  let bent = false, extended = false, count = 0;
  for (const f of data.frames) {
    if (f.q[arm] > -30) {
      bent = extended = false;
    } else if (f.q[elbow] < -25) {
      if (extended) count++;
      bent = true;
      extended = false;
    } else if (bent && f.q[elbow] > -8) extended = true;
  }
  return count;
}

export const challenges = {
  raise: {
    goal: '双臂同时向外抬起，左右各至少 50°',
    hint: '把两个肩关节写在同一次 move 里。右肩为负，左肩 left_shoulder_roll 为正。留一点时间让手臂跟上目标。',
    starter: `# 还差左臂，试着让它一起动
move(1, right_shoulder_roll=-60)
hold(0.5)`,
    verify(data) {
      const l = joint(data, 'left_shoulder_roll'), r = joint(data, 'right_shoulder_roll');
      const together = data.frames.some((f, i, a) => i &&
        f.target[l] > a[i - 1].target[l] && f.target[r] < a[i - 1].target[r]);
      if (!together) return '让两个肩关节同时向外运动';
      if (!data.frames.some((f) => f.q[l] >= 48 && f.q[r] <= -48 && f.target[l] >= 50 && f.target[r] <= -50))
        return '两侧目标都要达到 50°，再保持一会儿';
    },
  },
  wave: {
    goal: '用右手挥 3 次，最后回到初始姿势',
    hint: '一次挥手包括屈肘、伸肘、再屈肘。可循环调用 wave()，也可以自己写 move，最后用 home() 复位。',
    starter: `# 改变次数，观察右肘曲线
for i in range(1):
    wave()
home()
hold(0.3)`,
    verify(data) {
      const n = waveCount(data);
      if (n !== 3) return '数到 ' + n + ' 次完整挥手，目标是 3 次';
      if (!atHome(data)) return '让关节回到初始位置再结束';
    },
  },
  feedback: {
    goal: '读到右肩距 −70° 不足 3° 后，再转腰至少 20°',
    hint: '在循环里用 abs(goal - angle(arm)) 计算误差。误差太大就 hold(0.1) 再读，达标后转腰并 break。',
    starter: `arm = "right_shoulder_roll"
goal = -70
move(0.6, right_shoulder_roll=goal)
for i in range(10):
    error = abs(goal - angle(arm))
    print("误差", round(error, 2))
    # 误差足够小时再转腰
    hold(0.1)`,
    verify(data) {
      const arm = joint(data, 'right_shoulder_roll'), yaw = joint(data, 'waist_yaw');
      const turn = data.frames.findIndex((f) => Math.abs(f.target[yaw]) > 0.01);
      if (turn < 0) return '在误差达标的分支里转腰';
      const last = data.frames.slice(0, turn).findLast((f) => f.angleReads?.right_shoulder_roll);
      if (!last || Math.abs(last.q[arm] + 70) >= 3 || Math.abs(data.frames[turn - 1].q[arm] + 70) >= 3)
        return '转腰前先用 angle 读到肩部到位';
      if (!data.frames.some((f) => Math.abs(f.target[yaw]) >= 20 && Math.abs(f.q[yaw]) >= 18))
        return '转腰至少 20°，留时间到位';
    },
  },
  compose: {
    goal: '编一段迎宾动作，先转腰再抬臂，最后复位',
    hint: '先向任一侧转腰至少 15°，再向外抬起任一手臂至少 40°。最后调用 home()，可用 hold 让姿势稳定。',
    starter: `move(0.8, waist_yaw=25)
# 在这里加上你的招手动作
home()
hold(0.3)`,
    verify(data) {
      const yaw = joint(data, 'waist_yaw');
      const l = joint(data, 'left_shoulder_roll'), r = joint(data, 'right_shoulder_roll');
      const turn = data.frames.findIndex((f) => Math.abs(f.q[yaw]) >= 14);
      const lift = data.frames.findIndex((f) => f.q[l] >= 38 || f.q[r] <= -38);
      if (turn < 0 || lift <= turn) return '先转腰 15° 以上，再向外抬臂 40° 以上';
      if (!atHome(data)) return '动作完成后用 home() 复位';
    },
  },
  greet: {
    goal: '连续 3 次测到 1.2 米内的目标才挥手，忽略路人',
    cases: ['approach', 'pass', 'far'],
    hint: '每隔 0.1 秒测一次。没测到或距离太远时清零计数，连续命中 3 次再挥手。验收还会换成路过和远处的目标。',
    starter: `count = 0
for i in range(30):
    d = distance()
    if d is not None and d < 1.2:
        # 现在只要命中一次就挥手
        wave()
        break
    hold(0.1)`,
    verify(data, scene) {
      const elbow = joint(data, 'right_elbow');
      const first = data.frames.findIndex((f) => Math.abs(f.target[elbow] - data.frames[0].target[elbow]) > 0.1);
      const samples = data.frames.slice(0, first < 0 ? undefined : first).filter((f) => f.reads);
      if (scene !== 'approach' && first >= 0) return '路过或远处的目标不应触发挥手';
      if (samples.length < 3) return '分时测距，至少取 3 次样';
      if (scene !== 'approach') return;
      if (!waveCount(data)) return '目标持续靠近后要挥手';
      if (!samples.slice(-3).every((f) => f.ray[4] >= 0 && f.ray[4] < 1.2))
        return '等最近 3 次测距都小于 1.2 米';
    },
  },
  search: {
    goal: '从左右两侧找到目标，最后正对目标停下',
    cases: ['left', 'right'],
    hint: '用小步长扫描。距离不为 None 时，记下最短距离对应的腰角。循环结束后转到这个角度，误差控制在 5° 以内。',
    starter: `best = None
direction = 0
for yaw in range(-40, 41, 5):
    move(0.25, waist_yaw=yaw)
    hold(0.1)
    d = distance()
    # 在这里更新 best 和 direction
move(1, waist_yaw=direction)
hold(0.4)`,
    verify(data, scene) {
      if (!data.frames.some((f) => f.reads && f.ray[4] >= 0)) return '减小扫描步长，每次转动后测距';
      const target = scene === 'left' ? 25 : -25;
      if (Math.abs(final(data).q[joint(data, 'waist_yaw')] - target) > 5 || final(data).ray[4] < 0)
        return '最后转回测得最短距离时的方向';
    },
  },
  camera: {
    goal: '先拍偏离中心的绿灯，再转腰让灯回到画面中央',
    cases: ['lamp-green'],
    hint: '先拍一张偏离中心至少 15 像素的照片。改变腰角再拍一张，看看 detect() 返回的 cx 能否落在 80 ± 5 像素内。',
    starter: `move(1, waist_yaw=18)
hold(0.3)
before = camera()
print(before.detect())
# 调整腰角，再拍一张
after = camera()
print(after.detect())`,
    verify(data, scene) {
      const shots = data.events.filter((e) => e.kind === 'capture');
      const offset = ({ frame }) => {
        const pixels = renderCamera(scene, data.frames[frame].vision.pose, frame / sampleHz);
        const lamp = detectLamp(pixels);
        return lamp && Math.abs(lamp.cx - 80);
      };
      if (shots.length < 2 || !(offset(shots[0]) >= 15)) return '先拍偏离中心的绿灯，再拍第二张';
      if ((offset(shots.at(-1)) ?? Infinity) > 5) return '调整腰角，让最后一张的 cx 接近 80';
    },
  },
  detect: {
    goal: '滤掉小红点，正确识别绿灯、红灯和暗红灯',
    cases: ['lamp-off', 'lamp-green', 'lamp-red', 'lamp-dim'],
    hint: 'min_area 过滤小亮点，contrast 控制颜色差异。先提高最小面积排除小红点，再降低颜色阈值找出暗红灯。',
    starter: `area = 5
contrast = 65
photo = camera()
lamp = photo.detect(area, contrast)
print(lamp)
hold(0.5)`,
    verify(data, scene) {
      const sample = detections(data).at(-1);
      if (!sample) return '拍照后用 detect() 识别';
      if (scene === 'lamp-off') return sample.result ? '增大最小面积，滤掉小红点' : undefined;
      const color = scene === 'lamp-green' ? 'green' : 'red';
      if (sample.result?.color !== color || sample.result.area < 50)
        return scene === 'lamp-dim' ? '降低颜色阈值，试试暗红灯' : '调整阈值，识别主灯';
    },
  },
  retry: {
    goal: '漏检后重拍，最多重试 2 次，仍未亮就以未知结束',
    cases: ['lamp-blink', 'lamp-off'],
    hint: 'task.check(retries=…) 会在漏检后等待再拍。也可自己切换 inspect 和 retry。延迟灯在 0.8 秒后亮起，熄灯时应进入 unknown，再 finish()。',
    starter: `task = Task()
# 目前只检查一次
result = task.check(retries=0)
print(result)
task.finish()`,
    verify(data, scene) {
      const shots = detections(data);
      const retries = data.events.filter((e) => e.kind === 'state' && e.state === 'retry');
      if (!shots.length || shots[0].result || !retries.length || shots.length < 2)
        return '第一次漏检后进入 retry，再拍一次';
      if (retries.length > 2 || shots.length !== retries.length + 1) return '最多重试 2 次，每次识别一张';
      if (retries.some((e, i) => shots[i].result || shots[i].frame > e.frame ||
          e.frame > shots[i + 1].source || shots[i + 1].source <= shots[i].source))
        return '漏检后等待一会儿，再拍新照片';
      const lit = scene === 'lamp-blink';
      if (lit && shots.at(-1).result?.color !== 'green') return '等到 0.8 秒后再拍';
      const expected = lit ? 'ok' : 'unknown';
      if (!data.events.some((e) => e.kind === 'state' && e.state === expected))
        return lit ? '亮灯后标为正常' : '重试后仍熄灯，标为未知';
      if (final(data).vision.state !== 'done') return '用 finish() 结束任务';
    },
  },
  patrol: {
    goal: '依次巡检 A、B、C，红灯告警，遇阻提前返程',
    cases: ['route-red', 'route-block', 'route-ok'],
    hint: '按顺序调用 go。到站转腰 90° 后用 check() 识别，红灯记为告警后继续。go 返回 False 时跳出循环，最后统一 finish() 返程。',
    starter: `task = Task()
for point in ("A",):
    if not task.go(point):
        break
    move(0.8, waist_yaw=90)
    print(point, task.check())
    move(0.8, waist_yaw=0)
task.finish()`,
    verify(data, scene) {
      const blocked = scene === 'route-block';
      const visits = data.events.filter((e) => e.kind === 'state' && e.state === 'arrived');
      if (visits.map((e) => e.station).join('') !== (blocked ? 'A' : 'ABC'))
        return '按 A、B、C 顺序到站，遇阻才中止';
      for (const visit of visits) {
        const point = visit.station, red = point === 'B' && scene === 'route-red';
        const shot = detections(data).find((e) => e.station === point && e.source >= visit.frame &&
          e.result?.color === (red ? 'red' : 'green') && e.result.area >= 50);
        if (!shot) return '到 ' + point + ' 点后转向主灯并识别';
        if (!data.events.some((e) => e.kind === 'state' && e.station === point &&
            e.frame >= shot.frame && e.state === (red ? 'alert' : 'ok')))
          return point + ' 点应标记为' + (red ? '告警' : '正常');
      }
      const end = final(data).vision;
      if (end.x !== 0 || end.state !== (blocked ? 'aborted' : 'done'))
        return '在循环结束或遇阻后返回起点';
    },
  },
};
