import loadMujoco from '@mujoco/mujoco';
import { loadMicroPython } from '@micropython/micropython-webassembly-pyscript';
import api from './api.py';
import { simulate } from './physics.js';

// One fresh worker per run, including the interpreter. The page enforces a wall-time limit.
self.onmessage = async ({ data: { mjWasm, pyWasm, model, code, scene } }) => {
  let sim, url;
  try {
    const mj = await loadMujoco({ wasmBinary: mjWasm });
    sim = simulate(mj, model, scene);
    if (code !== null) {
      url = URL.createObjectURL(new Blob([pyWasm], { type: 'application/wasm' }));
      const py = await loadMicroPython({ url, stdout: sim.write, stderr: sim.write });
      py.registerJsModule('_g1', sim.api);
      // Keep library frames distinct from the learner's <stdin> traceback.
      py.runPython('exec(compile(' + JSON.stringify(api) + ', "g1_lab.py", "exec"))');
      py.runPython(code);
    }
    const { frames, logs, limits, events } = sim;
    self.postMessage(
      { frames, logs, limits, events },
      frames.flatMap((f) =>
        Object.values(f)
          .filter(ArrayBuffer.isView)
          .map((v) => v.buffer),
      ),
    );
  } catch (error) {
    self.postMessage({ error: String(error.message || error).slice(-1500) });
  } finally {
    if (url) URL.revokeObjectURL(url);
    sim?.close();
  }
};
