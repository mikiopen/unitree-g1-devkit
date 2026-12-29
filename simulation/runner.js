import { loadAssets } from './assets.js';

export async function loadLab(data) {
  const { model, worker, visuals, notice, mjWasm, pyWasm } = await loadAssets(data);
  const workerURL = URL.createObjectURL(new Blob([worker], { type: 'text/javascript' }));

  function run(code, signal, scene, onPause) {
    return new Promise((resolve, reject) => {
      const w = new Worker(workerURL);
      const watch = () => setTimeout(() => finish(null, '计算超时，请检查循环是否能结束。'), 8000);
      let timeout = watch();
      const abort = () => finish(null, '已停止计算');
      function finish(result, message) {
        clearTimeout(timeout);
        signal.removeEventListener('abort', abort);
        w.terminate();
        if (message) reject(Error(message));
        else resolve(result);
      }
      w.onerror = (e) => finish(null, e.message || '浏览器无法启动仿真线程。');
      const snapshot = { partial: true, frames: [], logs: [], events: [], trace: { steps: [] } };
      w.onmessage = ({ data }) => {
        if (!data.partial || !onPause) return finish(data, data.error);
        clearTimeout(timeout);
        snapshot.frames = snapshot.frames.slice(0, data.from).concat(data.frames);
        snapshot.logs.push(...data.logs);
        snapshot.events.push(...data.events);
        snapshot.trace.steps.push(...data.steps);
        onPause({ ...snapshot }, (continueAll) => {
          timeout = watch();
          w.postMessage({ continueAll });
        });
      };
      signal.addEventListener('abort', abort, { once: true });
      w.postMessage({ model, mjWasm, pyWasm: code === null ? null : pyWasm, code, scene, live: !!onPause });
    });
  }
  return { visuals, notice, run };
}
