// Orthographic plan view. World +X is forward (up) and +Y points to the robot's left.
const map = document.querySelector('#map');
const reading = document.querySelector('#reading');
const ctx = map.getContext('2d');
const scale = 32;
const px = (y) => 97.5 - y * scale;
const py = (x) => 101 - x * scale;

function dot(x, y, radius, color) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fillStyle = color;
  ctx.fill();
}

export function drawRange(ray) {
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  ctx.clearRect(0, 0, 195, 112);
  ctx.strokeStyle = '#d8e2f0';
  ctx.lineWidth = 1;
  ctx.fillStyle = '#7087a1';
  ctx.font = '11px sans-serif';
  for (let r = 1; r <= 3; r++) {
    ctx.beginPath();
    ctx.arc(px(0), py(0), scale * r, Math.PI, 2 * Math.PI);
    ctx.stroke();
  }
  ctx.fillText('俯视', 1, 16);
  ctx.fillText('1 m / 格', 151, 16);
  if (!ray) {
    reading.textContent = '待运行';
    return;
  }
  const [x, y, dx, dy, d, tx, ty, tz] = ray;
  const hit = d >= 0;
  reading.textContent = hit ? d.toFixed(2) + ' m' : '未命中';
  const end = hit ? d : 3;
  ctx.save();
  ctx.strokeStyle = '#2459e4';
  ctx.lineWidth = 1.8;
  if (!hit) ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(px(y), py(x));
  ctx.lineTo(px(y + end * dy), py(x + end * dx));
  ctx.stroke();
  ctx.restore();
  if (tz > 0) {
    dot(px(ty), py(tx), 8, '#ffe9cc');
    dot(px(ty), py(tx), scale * 0.18, '#e57916');
  }
  if (hit) dot(px(y + d * dy), py(x + d * dx), 2.3, '#2459e4');
  dot(px(0), py(0), 6.5, '#d0ddff');
  dot(px(0), py(0), 4, '#2459e4');
}
