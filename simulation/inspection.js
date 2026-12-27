import { barrier, cameraPose, detectLamp, renderCamera, routes, stations } from './vision.js';

export const stateNames = {
  ready: '就绪',
  moving: '前往',
  arrived: '已到达',
  inspect: '检查',
  retry: '等待重试',
  ok: '正常',
  alert: '告警',
  unknown: '无法确认',
  blocked: '通道受阻',
  returning: '返程',
  done: '已结束',
  aborted: '中止后返回',
};

const outcome = ['ok', 'alert', 'unknown'];
const transitions = {
  ready: ['moving', 'inspect'],
  moving: ['arrived', 'blocked'],
  arrived: ['inspect'],
  inspect: ['retry', ...outcome],
  retry: ['inspect'],
  ok: ['moving', 'returning', 'done'],
  alert: ['moving', 'returning', 'done'],
  unknown: ['moving', 'returning', 'done'],
  blocked: ['returning'],
  returning: ['done', 'aborted'],
  done: [],
  aborted: [],
};

export function inspection(scene, frames, sampleHz, motion) {
  const patrol = routes.includes(scene);
  const events = [];
  let x = patrol ? 0 : stations.A;
  let station = patrol ? '起点' : 'A';
  let state = 'ready',
    retries = 0,
    lastIndex = -1,
    pixels;
  const current = () => frames.at(-1).vision;
  const tick = () => frames.length - 1;

  function record(origin, rotation) {
    return { x, station, state, pose: cameraPose(origin, rotation, x, !patrol) };
  }
  function log(kind, details = {}) {
    if (events.length >= 500) throw Error('任务记录超过 500 条，请减少循环次数。');
    events.push({ frame: tick(), station, x, state, kind, ...details });
  }
  function enter(next) {
    if (!transitions[state].includes(next))
      return '不能从「' + stateNames[state] + '」直接进入「' + (stateNames[next] || next) + '」。';
    if (next === 'retry' && ++retries > 3) return '单点最多重试 3 次。';
    state = next;
    Object.assign(current(), { state, station });
    log('state');
    return '';
  }
  function change(next) {
    if (!['inspect', 'retry', ...outcome].includes(next))
      return '请选择 inspect、retry、ok、alert 或 unknown。';
    if (state === 'ready' && patrol) return '巡检前请先调用 task.go() 到达检查点。';
    return enter(next);
  }
  function drive(name, speed) {
    const returning = name === '起点';
    if (!patrol) return '只有第 10 课有移动路线。';
    if (!returning && !Object.hasOwn(stations, name)) return '检查点可选 A、B 或 C。';
    const aborted = state === 'blocked';
    const previous = station;
    station = name;
    const error = enter(returning ? 'returning' : 'moving');
    if (error) {
      station = previous;
      return error;
    }
    retries = 0;
    const stop = barrier - 0.4;
    const blocked = scene === 'route-block' && !returning && stations[name] > stop;
    const goal = returning ? 0 : blocked ? stop : stations[name];
    const start = x;
    const seconds = Math.max(0.02, Math.ceil((Math.abs(goal - x) * sampleHz) / speed) / sampleHz);
    const failed = motion(seconds, '{}', (fraction) => {
      x = start + (goal - start) * fraction;
    });
    if (failed) return failed;
    return enter(returning ? (aborted ? 'aborted' : 'done') : blocked ? 'blocked' : 'arrived');
  }
  function image(index) {
    if (index !== lastIndex) {
      pixels = renderCamera(scene, frames[index].vision.pose, index / sampleHz);
      lastIndex = index;
    }
    return pixels;
  }
  return {
    record,
    events,
    api: {
      capture: () => {
        current().shot = true;
        log('capture');
        return tick();
      },
      pixel: (index, i) => image(index)[i],
      detect: (index, area, contrast) => {
        const result = detectLamp(image(index), area, contrast);
        log('detect', { source: index, result });
        return JSON.stringify(result);
      },
      state: () => state,
      change,
      drive,
      finish: () => (patrol ? drive('起点', 1) : enter('done')),
    },
  };
}
