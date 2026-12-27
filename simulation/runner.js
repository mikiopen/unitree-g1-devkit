import { loadAssets } from './assets.js';

export async function loadLab(data) {
  const { model, worker, visuals, notice, mjWasm, pyWasm } = await loadAssets(data);
  const workerURL = URL.createObjectURL(new Blob([worker], { type: 'text/javascript' }));

  function run(code, signal, scene) {
    return new Promise((resolve, reject) => {
      const w = new Worker(workerURL);
      const timeout = setTimeout(() => finish(null, '计算超时，请检查循环是否能结束。'), 8000);
      const abort = () => finish(null, '已停止计算');
      function finish(result, message) {
        clearTimeout(timeout);
        signal.removeEventListener('abort', abort);
        w.terminate();
        if (message) reject(Error(message));
        else resolve(result);
      }
      w.onerror = (e) => finish(null, e.message || '浏览器无法启动仿真线程。');
      w.onmessage = (e) => finish(e.data, e.data.error);
      signal.addEventListener('abort', abort, { once: true });
      w.postMessage({ model, mjWasm, pyWasm: code === null ? null : pyWasm, code, scene });
    });
  }
  return { visuals, notice, run };
}
