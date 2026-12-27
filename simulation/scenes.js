export const scenarios = {
  'lamp-green': '正常绿灯',
  'lamp-red': '异常红灯',
  'lamp-dim': '暗红灯',
  'lamp-off': '主灯熄灭',
  'lamp-blink': '延迟亮灯',
  'route-ok': '全部正常',
  'route-red': 'B 点红灯',
  'route-lost': 'B 点熄灯',
  'route-block': '通道受阻',
  approach: '逐渐靠近',
  pass: '短暂经过',
  far: '停在远处',
  left: '左侧目标',
  right: '右侧目标',
  front: '正前方',
  empty: '没有目标',
};

// Only target motion is scripted. MuJoCo computes hits from the actual torso pose.
export function placeTarget(position, scene, seconds) {
  const side = scene === 'left' ? 1 : -1;
  const bearing = (25 * Math.PI) / 180;
  switch (scene) {
    case 'approach':
      position.set([2.6 - Math.min(seconds, 1.6), 0, 1]);
      break;
    case 'pass':
      position.set([1, Math.max(-1.6, Math.min(1.6, 2.4 * (seconds - 1))), 1]);
      break;
    case 'far':
      position.set([2.6, 0, 1]);
      break;
    case 'left':
    case 'right':
      position.set([1.7 * Math.cos(bearing), side * 1.7 * Math.sin(bearing), 1]);
      break;
    case 'front':
      position.set([1.7, 0, 1]);
      break;
    default:
      position.set([0, 0, -10]);
  }
}
