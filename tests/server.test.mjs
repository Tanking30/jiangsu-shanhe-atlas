import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { connect } from 'node:net';

test('商业运行关闭公共路线，畸形 URL 返回400且服务继续运行', async t => {
  const server = spawn(process.execPath, ['server/index.mjs'], { cwd: new URL('..', import.meta.url), env: { ...process.env, PORT: '0' }, windowsHide: true, stdio: ['ignore','pipe','pipe'] });
  t.after(() => server.kill());
  const port = await new Promise((resolve, reject) => {
    server.stdout.on('data', chunk => { const match = String(chunk).match(/127\.0\.0\.1:(\d+)/); if (match) resolve(Number(match[1])); });
    server.on('error', reject); server.on('exit', code => reject(new Error(`Server exited ${code}`)));
  });
  const base = `http://127.0.0.1:${port}`;
  assert.equal((await (await fetch(base + '/api/status')).json()).routingEnabled, false);
  assert.equal((await fetch(base + '/api/route?mode=car&from=118,32&to=119,32')).status, 403);
  const response = await new Promise((resolve, reject) => {
    const client = connect(port, '127.0.0.1', () => client.write('GET //% HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n'));
    let text = ''; client.on('data', chunk => text += chunk); client.on('end', () => resolve(text)); client.on('error', reject);
  });
  assert.match(response, /400/);
  assert.equal((await fetch(base + '/api/status')).status, 200);
});
