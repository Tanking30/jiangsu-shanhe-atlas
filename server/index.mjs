import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getRoute, validateQuery } from './routes.mjs';

const root = fileURLToPath(new URL('../dist/', import.meta.url));
const demo = process.argv.includes('--demo');
const port = Number(process.env.PORT || 4173);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.geojson': 'application/geo+json', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => {
  const json = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); };
  let url;
  try { url = new URL(req.url, 'http://localhost'); } catch { return json(400, { error: '无效请求地址' }); }
  if (req.method !== 'GET') return json(405, { error: '仅支持 GET' });
  if (url.pathname === '/api/status') return json(200, { appId: 'jiangsu-shanhe-atlas', routingEnabled: demo, routingScope: demo ? '非商业教学演示' : '未启用商业路线服务' });
  if (url.pathname === '/api/route') {
    if (!demo) return json(403, { error: '公共路线接口限非商业教学演示。商业版本未启用此服务。' });
    try { validateQuery(url.searchParams); } catch (error) { return json(400, { error: error.message }); }
    try { return json(200, await getRoute(url.searchParams)); } catch (error) { return json(502, { error: error.name === 'TimeoutError' ? '路线查询超时，请稍后重试' : error.message === 'fetch failed' ? '路线服务连接失败，请稍后重试' : error.message }); }
  }
  if (url.pathname.startsWith('/api/')) return json(404, { error: '接口不存在' });
  try {
    let file = resolve(root, '.' + decodeURIComponent(url.pathname));
    if (file !== resolve(root) && !file.startsWith(resolve(root) + sep)) return json(403, { error: '无效路径' });
    if (url.pathname === '/') file = resolve(root, 'index.html');
    if (!(await stat(file)).isFile()) return json(404, { error: '文件不存在' });
    const content = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' });
    res.end(content);
  } catch { json(404, { error: '文件不存在，请先运行 npm run build' }); }
});
server.on('error', error => {
  console.error(error.code === 'EADDRINUSE' ? `端口 ${port} 已被使用。如果网页已经启动，直接打开 http://127.0.0.1:${port}；否则请停止占用该端口的服务。` : error.message);
  process.exitCode = 1;
});
server.listen(port, '127.0.0.1', () => console.log(`江苏 · 山河漫游 http://127.0.0.1:${server.address().port} · ${demo ? '非商业教学演示' : '路线服务关闭'}`));
