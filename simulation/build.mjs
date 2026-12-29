// Maintainer build only. Either output is a standalone offline HTML file.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { MeshoptSimplifier } from 'meshoptimizer';

const read = (path) => readFileSync(path, 'utf8');
const uncompressed = process.argv.includes('--uncompressed');
const output = uncompressed ? 'dist/G1-Lab-Uncompressed.html' : 'dist/G1-Lab.html';
const source = JSON.parse(read('.cache/model.json'));
const base = '.cache/' + source.revision;
const pack = (bytes) => gzipSync(bytes, { level: 9 }).toString('base64');

// Weld STL vertices, simplify and store local coordinates at 0.01 mm resolution.
// Only the renderer uses this mesh. Dynamics use the MJCF inertial tensors.
if (!uncompressed) await MeshoptSimplifier.ready;
function mesh(file) {
  const raw = readFileSync(base + '/assets/' + file);
  if (uncompressed) return { file, stl: raw.toString('base64'), faces: raw.readUInt32LE(80) };
  const points = [],
    seen = new Map();
  const indices = new Uint32Array(raw.readUInt32LE(80) * 3);
  for (let i = 0; i < indices.length; i++) {
    const offset = 84 + Math.floor(i / 3) * 50 + 12 + (i % 3) * 12;
    const xyz = [0, 4, 8].map((n) => Math.round(raw.readFloatLE(offset + n) * 1e5));
    const key = xyz.join(',');
    if (!seen.has(key)) {
      seen.set(key, points.length / 3);
      points.push(...xyz);
    }
    indices[i] = seen.get(key);
  }
  const budget = /head|torso/.test(file) ? 4800 : /hand|ankle_roll/.test(file) ? 2200 : 1250;
  const [triangles] = MeshoptSimplifier.simplify(
    indices,
    new Float32Array(points),
    3,
    Math.min(indices.length, budget * 3),
    0.015,
    ['Prune'],
  );
  const [remap, count] = MeshoptSimplifier.compactMesh(triangles);
  const positions = new Int32Array(count * 3);
  if (count >= 65536 || !count) throw Error('Invalid mesh ' + file);
  remap.forEach((next, prev) => {
    if (next >= count) return;
    for (let k = 0; k < 3; k++) {
      const coord = points[prev * 3 + k];
      positions[next * 3 + k] = coord;
    }
  });
  return { vertices: Array.from(positions), indices: Array.from(triangles) };
}

const visuals = source.visuals.map(({ file, body, ...rest }) => ({
  ...rest,
  body: 1 + source.bodies.indexOf(body),
  visor: file === 'head_link.STL',
  ...mesh(file),
}));
console.log(
  visuals.reduce((n, v) => n + (v.faces ?? v.indices.length / 3), 0),
  'triangles',
);

async function bundle(entry) {
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    loader: { '.py': 'text' },
    minify: !uncompressed,
    charset: uncompressed ? 'utf8' : 'ascii',
    write: false,
    target: 'es2022',
    // Emscripten resolves a base URL even with embedded bytes. A blob URL has no base.
    external: ['node:*', 'fs', 'path', 'url', 'module'],
    define: {
      process: 'undefined',
      'import.meta.url': '"file:///embedded.js"',
      LAB_UNCOMPRESSED: String(uncompressed),
    },
  });
  return result.outputFiles[0].text;
}
const payload = {
  model: { xml: source.xml, joints: source.joints },
  worker: await bundle('worker.js'),
  visuals,
  notice: [
    'G1 模型 · MuJoCo Menagerie\n' +
      source.source +
      '\n本教学版固定骨盆、去除碰撞与地面接触，' +
      (uncompressed ? '保留原始 STL 渲染网格' : '简化渲染网格') +
      '并补充示意面罩、虚拟测距传感器和圆柱目标。\n' +
      read(base + '/LICENSE'),
    'MicroPython WebAssembly 1.29.0-6\n' + read('.cache/micropython-1.29.0-LICENSE'),
    'Three.js r180\n' + read('node_modules/three/LICENSE'),
    ...['python', 'lr', 'common', 'highlight'].map((name) =>
      '@lezer/' + name + '\n' + read('node_modules/@lezer/' + name + '/LICENSE')),
    'MuJoCo 4.2.0 · Google DeepMind / G1 Lab\n' + read('../LICENSE'),
  ].join('\n\n'),
};
function wasm(path) {
  const bytes = readFileSync('node_modules/' + path);
  return uncompressed ? bytes.toString('base64') : pack(bytes);
}
const data = {
  scene: uncompressed ? payload : pack(JSON.stringify(payload)),
  mj: wasm('@mujoco/mujoco/mujoco.wasm'),
  py: wasm('@micropython/micropython-webassembly-pyscript/micropython.wasm'),
};
const app = await bundle('app.js');
let template = read('index.html');
if (uncompressed) {
  // Keep worker source readable as a separate, inert script in the same file.
  const worker = payload.worker;
  delete payload.worker;
  template = template
    .replace('实验室</title>', '实验室 · 未压缩版</title>')
    .replace('加载模型…</div>', `加载模型…<a hidden href="./lite/">切换轻量版</a></div>
      <script>
        if (/^https?:$/.test(location.protocol) && location.pathname.endsWith('/g1/')) {
          setTimeout(() => { document.querySelector('#loading a').hidden = false; }, 5000);
        }
      </script>`)
    .replace('<script>/* APP */', () =>
      '<script type="text/plain" id="lab-worker">\n' + worker + '</script>\n<script>/* APP */');
}
// Escaping '<' prevents an embedded literal from terminating the HTML script.
const json = JSON.stringify(data, null, uncompressed ? 2 : 0).replaceAll('<', '\\u003c');
const html = template
  .replace('/* STYLE */', () => read('style.css') + '\n' + read('vision.css'))
  .replace('/* APP */', () => 'const BUNDLE=' + json + ';\n' + app);
mkdirSync('dist', { recursive: true });
writeFileSync(output, html);
console.log(output, (Buffer.byteLength(html) / 1048576).toFixed(2), 'MiB');
