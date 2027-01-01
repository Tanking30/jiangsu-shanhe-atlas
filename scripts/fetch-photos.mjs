import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const exec = promisify(execFile);
const places = JSON.parse(await readFile('public/data/places.json', 'utf8'));
await mkdir('public/photos', { recursive: true });
const photos = JSON.parse(await readFile('public/data/photo-sources.json', 'utf8').catch(() => '{"photos":[]}')).photos;
const plain = value => (value || '').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
for (const place of places) {
  if (!place.photoTitle || place.image) continue;
  try {
    const params = new URLSearchParams({ action: 'query', titles: `File:${place.photoTitle}`, prop: 'imageinfo', iiprop: 'url|extmetadata', iiurlwidth: '1000', format: 'json' });
    const { stdout } = await exec('curl.exe', ['-L', '--fail', '--silent', '--show-error', '--max-time', '30', `https://zh.wikipedia.org/w/api.php?${params}`], { maxBuffer: 2 * 1024 * 1024 });
    const page = Object.values(JSON.parse(stdout).query.pages)[0];
    const info = page.imageinfo?.[0];
    if (!info) throw new Error('No photo metadata');
    const meta = info.extmetadata, license = plain(meta.LicenseShortName?.value);
    if (!/^(CC BY(-SA)? [\d.]+|CC0|Public domain)$/i.test(license)) throw new Error(`未使用许可 ${license}`);
    if (!plain(meta.Artist?.value)) throw new Error('缺少机器可读作者，请人工核实后补充');
    const url = info.thumburl || info.url;
    const extension = /\.png(?:\?|$)/i.test(url) ? 'png' : 'jpg';
    const path = `public/photos/${place.id}.${extension}`;
    await exec('curl.exe', ['-L', '--fail', '--silent', '--show-error', '--max-time', '35', '-o', path, url]);
    place.image = `/photos/${place.id}.${extension}`;
    place.imageCredit = `${plain(meta.Artist?.value)} · ${license}`;
    photos.push({ id: place.id, file: place.image, title: place.photoTitle, author: plain(meta.Artist?.value), license, licenseURL: meta.LicenseUrl?.value || 'https://commons.wikimedia.org/wiki/Commons:Licensing', sourceURL: info.descriptionurl, downloadedURL: url, changes: 'Wikimedia thumbnail; cropped with CSS only', acquiredAt: new Date().toISOString() });
    console.log(`${place.name}: ${license}`);
  } catch (error) {
    console.log(`${place.name}: ${error.message}`);
    if (String(error.stderr).includes('429')) { console.log('来源站点限流，本次导入停止；遵循 Retry-After 后再手动运行。'); break; }
  }
  await writeFile('public/data/places.json', JSON.stringify(places, null, 2));
  await writeFile('public/data/photo-sources.json', JSON.stringify({ photos, missing: places.filter(p => !p.image).map(p => p.name) }, null, 2));
  await new Promise(resolve => setTimeout(resolve, 2000));
}
