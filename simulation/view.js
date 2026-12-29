import * as T from 'three';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { decode } from './assets.js';

function compactGeometry(item) {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      item.vertices.map((n) => n / 1e5),
      3,
    ),
  );
  geometry.setIndex(item.indices);
  geometry.computeVertexNormals();
  return geometry;
}

// Parse the original triangles and normals only after WebGL is available.
const geometryFor = LAB_UNCOMPRESSED
  ? (item) => new STLLoader().parse(decode(item.stl).buffer)
  : compactGeometry;

function makeScene(canvas, visuals) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, powerPreference: 'low-power' });
  if (!gl) return null;
  const renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true });
  const scene = new T.Scene();
  const metal = new T.MeshStandardMaterial({ color: 0xb1bdca, metalness: 0.24, roughness: 0.49 });
  const dark = new T.MeshStandardMaterial({ color: 0x222933, metalness: 0.26, roughness: 0.33 });
  const root = new T.Group();
  const parts = Array.from({ length: 31 }, () => new T.Group());
  root.add(...parts);
  scene.add(root);
  for (const item of visuals) {
    const geometry = geometryFor(item);
    const mesh = new T.Mesh(geometry, item.dark ? dark : metal);
    mesh.position.fromArray(item.offset);
    const [w, x, y, z] = item.quat;
    mesh.quaternion.set(x, y, z, w).normalize();
    parts[item.body].add(mesh);
    if (item.visor) {
      // The mesh leaves an opening for the faceplate. This insert is visual only.
      const visor = new T.Mesh(
        new T.SphereGeometry(1, 24, 16),
        new T.MeshStandardMaterial({ color: 0x101826, metalness: 0.35, roughness: 0.21 }),
      );
      visor.position.set(0.009, 0, 0.439);
      visor.scale.set(0.055, 0.049, 0.065);
      mesh.add(visor);
    }
  }
  const sky = new T.HemisphereLight(0xf4f9ff, 0x8894ac, 1.45);
  sky.position.set(0, 0, 1);
  scene.add(sky);
  for (const [x, y, z, intensity, color] of [
    [2, -3, 5, 2.45, 0xfff9ef],
    [1, 4, 1, 1.2, 0xe2eeff],
    [-3, 1, 3, 3.2, 0xf4fbff],
  ]) {
    const light = new T.DirectionalLight(color, intensity);
    light.position.set(x, y, z);
    scene.add(light);
  }

  // A fading grid and soft footprint marks, purely visual (no contact solver).
  const ground = document.createElement('canvas');
  ground.width = ground.height = 1024;
  const ctx = ground.getContext('2d');
  ctx.scale(0.5, 0.5);
  ctx.strokeStyle = '#7a94b650';
  ctx.lineWidth = 1.6;
  for (let i = 0; i <= 2048; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 2048);
    ctx.moveTo(0, i);
    ctx.lineTo(2048, i);
    ctx.stroke();
  }
  ctx.save();
  ctx.translate(1024, 1024);
  ctx.beginPath();
  ctx.arc(0, 0, 164, 0, Math.PI * 2);
  ctx.fillStyle = '#d8e6fc70';
  ctx.fill();
  ctx.strokeStyle = '#678cceaa';
  ctx.lineWidth = 2.6;
  ctx.stroke();
  for (let i = 0; i < 72; i++) {
    ctx.beginPath();
    ctx.moveTo(171, 0);
    ctx.lineTo(i % 6 === 0 ? 190 : 178, 0);
    ctx.lineWidth = i % 6 === 0 ? 3.5 : 2;
    ctx.stroke();
    ctx.rotate(Math.PI / 36);
  }
  ctx.restore();
  ctx.globalCompositeOperation = 'destination-in';
  const fade = ctx.createRadialGradient(1024, 1024, 172, 1024, 1024, 975);
  fade.addColorStop(0, 'black');
  fade.addColorStop(1, 'transparent');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 2048, 2048);
  const grid = new T.Mesh(
    new T.PlaneGeometry(6.4, 6.4),
    new T.MeshBasicMaterial({ map: new T.CanvasTexture(ground), transparent: true, depthWrite: false }),
  );
  scene.add(grid);

  function shadow(x, y, w, h, opacity) {
    const mark = document.createElement('canvas');
    mark.width = mark.height = 128;
    const ctx = mark.getContext('2d');
    const gradient = ctx.createRadialGradient(64, 64, 1, 64, 64, 64);
    gradient.addColorStop(0, '#213555');
    gradient.addColorStop(1, '#21355500');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
    const obj = new T.Mesh(
      new T.PlaneGeometry(w, h),
      new T.MeshBasicMaterial({
        map: new T.CanvasTexture(mark),
        transparent: true,
        opacity,
        depthWrite: false,
      }),
    );
    obj.position.set(x, y, 0.001);
    scene.add(obj);
  }
  shadow(-0.06, 0, 0.85, 0.92, 0.18);
  for (const side of [-1, 1]) shadow(0.04, side * 0.118, 0.38, 0.145, 0.4);
  return (camera, frame, width, height, ratio) => {
    if (canvas.width !== Math.floor(width * ratio) || canvas.height !== Math.floor(height * ratio)) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
    }
    parts.forEach((group, i) => {
      group.position.fromArray(frame.pos, i * 3);
      const q = frame.rot,
        j = i * 4;
      group.quaternion.set(q[j + 1], q[j + 2], q[j + 3], q[j]);
    });
    renderer.render(scene, camera);
  };
}

// No WebGL required for the link view. Each segment uses simulated body coordinates.
export function skeleton(canvas, frame, project, w, h, joint) {
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const point = (i) => project(new T.Vector3().fromArray(frame.pos, 3 * i));
  const local = (i, x, y, z) => {
    const q = frame.rot,
      k = i * 4;
    return project(
      new T.Vector3(x, y, z)
        .applyQuaternion(new T.Quaternion(q[k + 1], q[k + 2], q[k + 3], q[k]))
        .add(new T.Vector3().fromArray(frame.pos, 3 * i)),
    );
  };
  ctx.lineCap = 'round';
  function line(a, b, r, c) {
    ctx.lineWidth = Math.max(2, r * h);
    ctx.strokeStyle = c;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  const end = [7, 13, 23, 30];
  const parent = (i) => ([8, 14].includes(i) ? 1 : i === 24 ? 16 : i - 1);
  for (let i = 2; i <= 30; i++) {
    line(point(parent(i)), point(i), 0.022, i === joint + 2 ? '#265aef' : '#7287a3');
  }
  line(point(16), local(16, 0, 0, 0.36), 0.085, '#7287a3');
  line(local(16, 0, 0, 0.385), local(16, 0, 0, 0.455), 0.093, '#24384f');
  for (const i of end) line(point(i), local(i, 0.14, 0, i < 16 ? -0.034 : 0), 0.035, '#24384f');
  for (let i = 2; i <= 30; i++) {
    if (i >= 14 && i <= 16) continue;
    line(point(i), point(i), 0.032, '#1d344b');
  }
}

export function createView(visuals, inspectJoint) {
  const canvas = document.querySelector('#robot');
  const simple = document.querySelector('#skeleton');
  const stage = canvas.parentElement;
  const label = document.querySelector('#marker');
  const hover = document.querySelector('#jointHover');
  const options = document.querySelector('#axisOptions');
  const mode = document.querySelector('#lite');
  const camera = new T.PerspectiveCamera(29, 1, 0.05, 30);
  camera.up.set(0, 0, 1);
  let renderer;
  try {
    renderer = makeScene(canvas, visuals);
  } catch {
    renderer = null;
  }
  let lite = !renderer;
  let yaw, pitch, scale, frame, joint, drag, project;
  const axes = document.querySelector('#axes').getContext('2d');
  function drawAxes() {
    axes.clearRect(0, 0, 144, 144);
    axes.textAlign = 'center';
    axes.textBaseline = 'middle';
    axes.font = '600 20px Arial';
    axes.lineWidth = 3;
    for (const [i, color] of ['#cd5653', '#108577', '#3366e2'].entries()) {
      const axis = new T.Vector3().setComponent(i, 1).transformDirection(camera.matrixWorldInverse);
      axes.strokeStyle = axes.fillStyle = color;
      axes.beginPath();
      axes.moveTo(72, 72);
      axes.lineTo(72 + axis.x * 40, 72 - axis.y * 40);
      axes.stroke();
      axes.fillText('XYZ'[i], 72 + axis.x * 56, 72 - axis.y * 56);
    }
  }
  const clamp = (x, low, high) => Math.min(high, Math.max(low, x));
  function draw(orient = false) {
    if (!frame || stage.hidden) return;
    const w = stage.clientWidth,
      h = stage.clientHeight;
    if (!w || !h) return;
    const distance = Math.max(3.31, (2.93 * h) / w) / scale;
    camera.aspect = w / h;
    camera.position.set(
      Math.cos(yaw) * Math.cos(pitch),
      Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
    );
    camera.position.multiplyScalar(distance);
    camera.position.z += 0.615;
    camera.lookAt(0, 0, 0.615);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    if (orient) drawAxes();
    project = (p) => {
      p.project(camera);
      return { x: ((p.x + 1) * w) / 2, y: ((1 - p.y) * h) / 2, depth: p.z };
    };
    if (lite) skeleton(simple, frame, project, w, h, joint);
    else renderer(camera, frame, w, h, Math.min(devicePixelRatio, 1.5));
    const p = project(new T.Vector3().fromArray(frame.anchors, 3 * joint));
    label.style.left = p.x + 'px';
    label.style.top = p.y + 'px';
    // Dock the readout away from the arm on narrow screens.
    label.style.setProperty('--dock-left', 18 - p.x + 'px');
    label.style.setProperty('--dock-bottom', p.y - h + 10 + 'px');
    // Keep the axis picker reachable when a wrist approaches the viewport edge.
    const margin = Math.min(p.x, w - p.x);
    label.classList.toggle('near', margin < 230);
    label.classList.toggle('flip', margin < 174 ? p.x < w / 2 : p.x > w / 2);
    label.classList.toggle('below', p.y < 84);
    label.classList.toggle('above', p.y > h - 110);
    label.hidden = p.x < 16 || p.x > w - 16 || p.y < 8 || p.y > h - 8;
  }
  function reset() {
    options.hidden = true;
    clearHover();
    yaw = -0.49;
    pitch = 0.18;
    scale = 1;
    draw(true);
  }
  function chooseMode() {
    options.hidden = true;
    clearHover();
    canvas.hidden = lite;
    simple.hidden = !lite;
    mode.querySelector('span').textContent = lite ? '骨架视图' : '实体视图';
    mode.setAttribute('aria-pressed', String(lite));
    mode.disabled = !renderer;
    draw();
  }
  mode.onclick = () => {
    lite = !lite;
    chooseMode();
  };
  canvas.addEventListener('webglcontextlost', () => {
    renderer = null;
    lite = true;
    chooseMode();
  });
  document.querySelector('#camera').onclick = reset;
  stage.ondblclick = (event) => {
    if (!event.target.closest('button') && !hit(event)) reset();
  };
  function zoom(factor) {
    options.hidden = true;
    clearHover();
    scale = clamp(scale * factor, 0.65, 1.75);
    draw();
  }
  document.querySelector('#zoomIn').onclick = () => zoom(1.12);
  document.querySelector('#zoomOut').onclick = () => zoom(1 / 1.12);
  stage.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      zoom(Math.exp(-e.deltaY * 0.001));
    },
    { passive: false },
  );
  // Project the 29 MuJoCo joint anchors only on pointer input. Both the
  // skeleton and the full STL view use the same hit test, with no mesh scan.
  const anchor = new T.Vector3();
  function hit(event) {
    if (!frame || !project || stage.hidden || event.target.closest('button, a')) return;
    const rect = stage.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const radius = event.pointerType === 'touch' ? 26 : clamp(rect.height * scale * 0.037, 14, 30);
    let best = radius * radius, nearest;
    for (let i = 0; i < frame.q.length; i++) {
      const p = project(anchor.fromArray(frame.anchors, 3 * i));
      if (p.depth < -1 || p.depth > 1 || p.x < 0 || p.x > rect.width || p.y < 0 || p.y > rect.height) continue;
      const distance = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (distance < best || (distance === best && nearest && p.depth < nearest.depth)) {
        best = distance;
        nearest = { ...p, index: i };
      }
    }
    return nearest;
  }
  function clearHover() {
    hover.hidden = true;
    stage.classList.remove('pointing');
  }
  stage.onpointerleave = clearHover;
  stage.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0 || e.target.closest('button, a')) return;
    clearHover();
    stage.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, yaw, pitch, id: e.pointerId, moved: false };
  };
  stage.onpointermove = (e) => {
    if (!drag) {
      if (e.pointerType !== 'mouse') return;
      const p = hit(e);
      if (!p) return clearHover();
      stage.classList.add('pointing');
      hover.hidden = p.index === joint;
      hover.style.left = p.x + 'px';
      hover.style.top = p.y + 'px';
      return;
    }
    if (drag.id !== e.pointerId) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
    drag.moved = true;
    yaw = drag.yaw - (e.clientX - drag.x) * 0.009;
    pitch = clamp(drag.pitch + (e.clientY - drag.y) * 0.006, -0.5, 1.2);
    draw(true);
  };
  stage.onpointerup = (e) => {
    if (drag?.id !== e.pointerId) return;
    const tap = !drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5;
    drag = null;
    const p = tap && hit(e);
    if (p) inspectJoint(p.index);
  };
  stage.onlostpointercapture = stage.onpointercancel = (e) => {
    if (drag?.id === e.pointerId) drag = null;
  };
  new ResizeObserver(draw).observe(stage);
  reset();
  chooseMode();
  return (f, idx, text, angle) => {
    const initial = !frame;
    if (frame !== f) clearHover();
    frame = f;
    joint = idx;
    label.querySelector('b').textContent = text;
    label.querySelector('em').textContent = angle;
    draw(initial);
  };
}
