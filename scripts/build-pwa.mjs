import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../dist/', import.meta.url));
const files = [];
async function collect(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) await collect(path);
    else {
      const url = '/' + relative(root, path).split(sep).join('/');
      if (url !== '/sw.js' && !url.startsWith('/photos/') && !url.startsWith('/api/')) files.push({ url, path });
    }
  }
}
await collect(root);
files.sort((a, b) => a.url.localeCompare(b.url));
const hash = createHash('sha256');
for (const file of files) {
  hash.update(file.url);
  hash.update(await readFile(file.path));
}
const template = await readFile(join(root, 'sw.js'), 'utf8');
if (!template.includes('__CACHE_NAME__') || !template.includes('__PRECACHE__')) throw new Error('离线缓存模板缺少占位符');
const precache = files.map(file => file.url);
await writeFile(join(root, 'sw.js'), template.replace('__CACHE_NAME__', `jiangsu-atlas-${hash.digest('hex').slice(0, 12)}`).replace('__PRECACHE__', JSON.stringify(precache)));
console.log(`离线缓存已准备：${precache.length} 个本地文件（照片按需缓存）`);
