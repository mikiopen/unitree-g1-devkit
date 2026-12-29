import loadMujoco from '@mujoco/mujoco';
import { loadMicroPython } from '@micropython/micropython-webassembly-pyscript';
import api from './api.py';
import { simulate } from './physics.js';
import { instrument, recorder } from './trace.js';

// One fresh worker per run, including the interpreter. The page enforces a wall-time limit.
self.onmessage = async ({ data: { mjWasm, pyWasm, model, code, scene, live } }) => {
  let sim, url, trace;
  try {
    const mj = await loadMujoco({ wasmBinary: mjWasm });
    sim = simulate(mj, model, scene);
    if (code !== null) {
      url = URL.createObjectURL(new Blob([pyWasm], { type: 'application/wasm' }));
      const py = await loadMicroPython({ url, stdout: sim.write, stderr: sim.write });
      const script = instrument(code, live);
      const monitor = recorder(sim, script.sites);
      let sent = 0, from = 0, logs = 0, events = 0;
      async function pause() {
        if (!live) return null;
        const { steps, truncated } = monitor.finish();
        if (sent === steps.length || truncated) return null;
        // Keep both WASM instances in this worker while the learner inspects
        // the result. Only send new frames and the mutable last sample.
        self.postMessage({
          partial: true, from, frames: sim.frames.slice(from), steps: steps.slice(sent),
          logs: sim.logs.slice(logs), events: sim.events.slice(events),
        });
        sent = steps.length;
        from = sim.frames.length - 1;
        logs = sim.logs.length;
        events = sim.events.length;
        return new Promise((resolve) => {
          self.onmessage = ({ data }) => {
            live = !data.continueAll;
            resolve(null);
          };
        });
      }
      py.registerJsModule('_g1', { ...sim.api, mark: monitor.mark, value: monitor.value, pause });
      // Keep library frames distinct from the learner's <stdin> traceback.
      py.runPython('exec(compile(' + JSON.stringify(api) + ', "g1_lab.py", "exec"))');
      if (live && script.sites.length) await py.runPythonAsync(script.code);
      else py.runPython(script.code);
      trace = monitor.finish();
    }
    const { frames, logs, limits, events } = sim;
    self.postMessage(
      { frames, logs, limits, events, trace },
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
