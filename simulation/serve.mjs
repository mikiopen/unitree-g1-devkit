// Local preview. Serve only the two lab files, never the workspace or its caches.
import { createServer } from 'node:http';
import { open } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';

const port = Number(process.env.PORT || 8765);
const files = new Map([
  ['/g1/', 'G1-Lab-Uncompressed.html'],
  ['/g1/lite/', 'G1-Lab.html'],
]);

const server = createServer(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  const path = req.url.split('?')[0];
  if (path === '/' || files.has(path + '/')) {
    res.writeHead(302, { Location: path === '/' ? '/g1/' : path + '/' }).end();
    return;
  }
  const download = path.endsWith('/download/');
  const file = files.get(download ? path.slice(0, -'download/'.length) : path);
  if (!file) {
    res.writeHead(404).end();
    return;
  }
  let handle;
  try {
    handle = await open(new URL('./dist/' + file, import.meta.url));
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Length', (await handle.stat()).size);
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // Give the standalone loopback page its own storage origin. Disallow framing.
    res.setHeader('Content-Security-Policy',
      "sandbox allow-scripts allow-downloads allow-same-origin; frame-ancestors 'none'");
    if (download) res.setHeader('Content-Disposition', 'attachment; filename="' + file + '"');
    if (req.method === 'HEAD') res.end();
    else await pipeline(handle.createReadStream(), res);
  } catch (error) {
    if (!res.headersSent && !res.destroyed) {
      res.writeHead(error.code === 'ENOENT' ? 404 : 500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('无法加载 ' + file + '，请按 simulation/README.md 构建对应版本。');
    }
  } finally {
    await handle?.close();
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log('G1 动作实验室 http://127.0.0.1:' + server.address().port + '/g1/');
});
