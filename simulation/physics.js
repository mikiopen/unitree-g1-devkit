import { placeTarget } from './scenes.js';
import { inspection } from './inspection.js';
import { isVision } from './vision.js';

// The MJCF has one direct position actuator per hinge, in joint order.
const RAD = Math.PI / 180;
export const sampleHz = 50;
const maxSamples = 30 * sampleHz;

export function simulate(mj, source, scene = 'empty') {
  const model = mj.MjModel.from_xml_string(source.xml);
  const data = new mj.MjData(model);
  const names = source.joints.map((j) => j.replace(/_joint$/, ''));
  const limits = names.map((name, i) => ({
    name,
    min: Math.ceil((model.jnt_range[2 * i] / RAD) * 10) / 10,
    max: Math.floor((model.jnt_range[2 * i + 1] / RAD) * 10) / 10,
  }));
  const options = model.opt;
  const substeps = Math.round(1 / (sampleHz * options.timestep));
  const frames = [];
  const logs = [];
  mj.mj_resetDataKeyframe(model, data, 0);
  const home = data.ctrl.slice();
  const beam = mj.mj_name2id(model, mj.mjtObj.mjOBJ_SITE.value, 'lab_beam');
  const sensor = mj.mj_name2id(model, mj.mjtObj.mjOBJ_SENSOR.value, 'lab_range');
  if (beam < 0 || sensor < 0) throw Error('模型缺少测距传感器，请先运行 prepare.py 再打包。');
  const rangeAddress = model.sensor_adr[sensor];
  const mission = isVision(scene) ? inspection(scene, frames, sampleHz, motion) : null;
  const torso = model.site_bodyid[beam];

  function record() {
    placeTarget(data.mocap_pos, scene, frames.length / sampleHz);
    mj.mj_forward(model, data);
    const pos = data.site_xpos,
      mat = data.site_xmat;
    const ray = new Float32Array([
      pos[beam * 3],
      pos[beam * 3 + 1],
      mat[beam * 9 + 2],
      mat[beam * 9 + 5],
      data.sensordata[rangeAddress],
      ...data.mocap_pos,
    ]);
    const degrees = (v) => Float32Array.from(v, (a) => a / RAD);
    if (!data.qpos.every(Number.isFinite)) throw Error('计算不稳定，请放慢动作。');
    frames.push({
      ...(mission && {
        vision: mission.record(
          pos.subarray(beam * 3, beam * 3 + 3),
          data.xmat.subarray(torso * 9, torso * 9 + 9),
        ),
      }),
      ray,
      reads: 0,
      q: degrees(data.qpos),
      target: degrees(data.ctrl),
      pos: Float32Array.from(data.xpos),
      rot: Float32Array.from(data.xquat),
      anchors: Float32Array.from(data.xanchor),
    });
  }
  record();

  function motion(duration, json, advance) {
    if (!Number.isFinite(duration) || duration < 0.02 || duration > 30)
      return '动作时长应在 0.02 到 30 秒之间。';
    const count = Math.round(duration * sampleHz);
    if (frames.length + count > maxSamples + 1) return '总时长超过 30 秒，请减少循环次数或缩短动作。';
    const start = data.ctrl.slice();
    const end = json === 'home' ? home : start.slice();
    const commands = json === 'home' ? {} : JSON.parse(json);
    for (const [name, value] of Object.entries(commands)) {
      const i = names.indexOf(name);
      if (i === -1) return '找不到关节 ' + name + '，请对照关节表。';
      const { min, max } = limits[i];
      if (!Number.isFinite(value) || value < min || value > max)
        return name + ' 的目标角度应在 ' + min + '° 到 ' + max + '° 之间。';
      end[i] = value * RAD;
    }
    for (let frame = 1; frame <= count; frame++) {
      const u = frame / count;
      const blend = u * u * (3 - 2 * u);
      const ctrl = data.ctrl;
      for (let j = 0; j < start.length; j++) ctrl[j] = start[j] + (end[j] - start[j]) * blend;
      for (let n = 0; n < substeps; n++) mj.mj_step(model, data);
      if (advance) advance(u);
      record();
    }
    return '';
  }

  function write(line) {
    if (logs.length < 200) logs.push({ at: frames.length - 1, text: line.slice(0, 500) });
    else if (logs.length === 200) logs.push({ at: frames.length - 1, text: '仅显示前 200 行输出。' });
  }

  return {
    frames,
    events: mission?.events ?? [],
    logs,
    limits,
    write,
    api: {
      ...mission?.api,
      hasCamera: () => !!mission,
      motion,
      distance: () => {
        const frame = frames.at(-1);
        frame.reads++;
        const value = frame.ray[4];
        return value < 0 ? null : value;
      },
      angle: (name) => {
        const i = names.indexOf(name);
        if (i < 0) return null;
        const frame = frames.at(-1);
        // Track sampled joints once per frame, even if the code reads one repeatedly.
        (frame.angleReads ??= {})[name] = true;
        return frame.q[i];
      },
      gyro: (axis) => data.sensordata[axis] / RAD,
    },
    close() {
      data.delete();
      model.delete();
    },
  };
}
