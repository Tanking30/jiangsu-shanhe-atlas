import { spawn } from 'node:child_process';
const children = [
  spawn(process.execPath, ['server/index.mjs', '--demo'], { stdio: 'inherit', windowsHide: true, env: { ...process.env, PORT: '5174' } }),
  spawn(process.execPath, ['node_modules/vite/bin/vite.js'], { stdio: 'inherit', windowsHide: true })
];
const stop = () => { for (const child of children) child.kill(); };
for (const child of children) child.on('exit', code => { stop(); process.exit(code || 0); });
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
