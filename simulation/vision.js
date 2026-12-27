// Pinhole camera for a straight teaching corridor. No WebGL or browser camera API.
// Coordinates are in metres. RGB is packed as 0xRRGGBB in row-major order.
export const width = 160,
  height = 96,
  focal = 106;
export const stations = { A: 1.2, B: 3, C: 4.8 };
export const barrier = 2.55;
export const routes = ['route-ok', 'route-red', 'route-lost', 'route-block'];
export const isVision = (scene) => scene?.startsWith('lamp-') || routes.includes(scene);

const letters = [
  [14, 17, 17, 31, 17, 17, 17],
  [30, 17, 17, 30, 17, 17, 30],
  [15, 16, 16, 16, 16, 16, 15],
];

function lampColor(scene, station, seconds) {
  if (scene === 'route-red' && station === 1) return 0xf43f42;
  if (scene === 'route-lost' && station === 1) return 0x495468;
  if (scene === 'lamp-red') return 0xf43f42;
  if (scene === 'lamp-dim') return 0x7d5251;
  if (scene === 'lamp-off' || (scene === 'lamp-blink' && seconds < 0.8)) return 0x495468;
  return 0x23df87;
}

function cabinet(x, z, index, rgb) {
  const u = Math.abs(x),
    v = z - 1.04;
  if (u > 0.5 || z < 0.18 || z > 1.92) return 0x536479;
  if (u > 0.47 || z < 0.21 || z > 1.89) return 0xa5b5c3;
  if (z > 1.315 && z < 1.55 && u < 0.39) {
    const col = Math.floor(x / 0.027 + 2.5);
    const row = Math.floor((1.527 - z) / 0.027);
    if (col >= 0 && col < 5 && letters[index][row] & (16 >> col)) return 0xf7fbfd;
    return 0x293f59;
  }
  if (u < 0.39 && Math.abs(v) < 0.23) {
    const r2 = x * x + v * v;
    if (r2 < 0.115 ** 2) return rgb;
    if (r2 < 0.14 ** 2) return 0x182733;
    if (r2 < 0.152 ** 2) return 0x8699ab;
    // A small red indicator to demonstrate why a minimum area is useful.
    if ((x - 0.29) ** 2 + (v - 0.13) ** 2 < 0.022 ** 2) return 0xef4551;
    if ((u - 0.355) ** 2 + (Math.abs(v) - 0.19) ** 2 < 0.013 ** 2) return 0x9cb2c4;
    if (u > 0.372 || Math.abs(v) > 0.212) return 0x273545;
    return 0x344456;
  }
  if (z < 0.64 && z > 0.31 && u < 0.33 && (z * 16) % 1 < 0.42) return 0x65778b;
  if (u > 0.425 && Math.abs(v) < 0.06) return 0x455668;
  return x < -0.39 ? 0xbccad5 : 0xdce6eb;
}

// Camera axes follow the MuJoCo torso. The corridor position is an independent
// kinematic offset. A stationary lab faces the wall and the patrol starts along +X.
export function cameraPose(origin, rotation, offset, atWall) {
  const pose = new Float32Array(12);
  for (let k = 0; k < 3; k++) {
    const axis = atWall && k < 2 ? 1 - k : k;
    const sign = atWall && k === 0 ? -1 : 1;
    pose[k] = sign * origin[axis] + (k === 0 ? offset : 0);
    for (let col = 0; col < 3; col++) pose[3 + col * 3 + k] = sign * rotation[3 * axis + col];
  }
  return pose;
}

export function renderCamera(scene, pose, seconds) {
  const pixels = new Uint32Array(width * height);
  const [ox, oy, oz, fx, fy, fz, lx, ly, lz, ux, uy, uz] = pose;
  const closed = scene === 'route-block';
  const end = closed ? barrier : 6.4;
  const colors = [0, 1, 2].map((i) => lampColor(scene, i, seconds));
  for (let row = 0; row < height; row++) {
    const v = (height / 2 - row - 0.5) / focal;
    for (let col = 0; col < width; col++) {
      const u = (width / 2 - col - 0.5) / focal;
      const dx = fx + lx * u + ux * v,
        dy = fy + ly * u + uy * v,
        dz = fz + lz * u + uz * v;
      const tx = ((dx > 0 ? end : -1.1) - ox) / dx;
      const ty = ((dy > 0 ? 1.3 : -1.3) - oy) / dy;
      const tz = ((dz > 0 ? 2.45 : 0) - oz) / dz;
      const depth = Math.min(
        dx === 0 ? Infinity : tx,
        dy === 0 ? Infinity : ty,
        dz === 0 ? Infinity : tz,
      );
      const x = ox + depth * dx,
        y = oy + depth * dy,
        z = oz + depth * dz;
      let color;
      if (depth === tz) {
        if (dz > 0) color = Math.abs(y) < 0.21 && (x + 2) % 1.8 < 1.2 ? 0xfafdfd : 0xb5c7d4;
        else if (Math.abs(Math.abs(y) - 0.42) < 0.034) color = 0xe3b14b;
        else
          color =
            Math.abs(x * 2 - Math.round(x * 2)) < 0.025 || Math.abs(y * 2 - Math.round(y * 2)) < 0.025
              ? 0x637688
              : 0x788c9f;
      } else if (depth === ty) {
        const i = Math.round((x - stations.A) / 1.8);
        const local = x - stations.A - i * 1.8;
        if (dy > 0 && i >= 0 && i < 3 && Math.abs(local) <= 0.52 && z >= 0.15 && z <= 1.96)
          color = cabinet(local, z, i, colors[i]);
        else if (z < 0.14) color = 0x34495e;
        else if (z > 1.23 && z < 1.44) color = 0x557595;
        else if (Math.abs(x - Math.round(x)) < 0.013) color = 0x92a6b7;
        else color = z < 1.23 ? 0x9eb3c4 : 0xc1d1dc;
      } else if (closed && dx > 0) {
        color =
          Math.abs(z - 1) < 0.21 ? (Math.floor((y + z + 5) * 4) % 2 ? 0x283641 : 0xf5bb47) : 0x8392a4;
      } else {
        color =
          Math.abs(y) < 0.64 && z < 2.1
            ? Math.abs(y) < 0.015 || z > 2.04
              ? 0x394b5b
              : 0x647e99
            : 0xadc1d0;
      }
      pixels[row * width + col] = color;
    }
  }
  return pixels;
}

// The detector only sees the pixels. Connected components prevent scattered
// red specks from being added to the area of the actual lamp.
export function detectLamp(pixels, minArea = 50, contrast = 65) {
  const mask = new Uint8Array(pixels.length);
  const queue = new Uint16Array(pixels.length);
  for (let i = 0; i < pixels.length; i++) {
    const p = pixels[i],
      r = p >>> 16,
      g = (p >> 8) & 255,
      b = p & 255;
    if (r - Math.max(g, b) >= contrast) mask[i] = 1;
    else if (g - Math.max(r, b) >= contrast) mask[i] = 2;
  }
  let best = null;
  for (let start = 0; start < mask.length; start++) {
    const label = mask[start];
    if (!label) continue;
    let head = 0,
      area = 0,
      sx = 0,
      sy = 0,
      x0 = width,
      y0 = height,
      x1 = 0,
      y1 = 0;
    function push(i) {
      if (mask[i] === label) {
        queue[area++] = i;
        mask[i] = 0;
      }
    }
    push(start);
    while (head < area) {
      const i = queue[head++],
        x = i % width,
        y = Math.floor(i / width);
      sx += x;
      sy += y;
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
      if (x > 0) push(i - 1);
      if (x + 1 < width) push(i + 1);
      if (y > 0) push(i - width);
      if (y + 1 < height) push(i + width);
    }
    if (area >= minArea && (!best || area > best.area)) {
      best = {
        color: label === 1 ? 'red' : 'green',
        area,
        cx: Math.round(sx / area),
        cy: Math.round(sy / area),
        box: [x0, y0, x1, y1],
      };
    }
  }
  return best;
}
