/**
 * Fetch genuine Jiangsu boundaries from the OpenStreetMap read-only API.
 * No keys or npm dependencies. Output database: ODbL 1.0; keep attribution.
 * Run: node scripts/fetch-boundaries.mjs
 * Requests are sequential and cached in the system temp directory; --refresh
 * fetches a fresh snapshot. This is a build-time import, never a browser API.
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const run = promisify(execFile);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const output = join(root, 'public', 'data');
const cache = join(tmpdir(), 'jiangsu-boundaries-osm');
await mkdir(cache, { recursive: true });
await mkdir(output, { recursive: true });
const refresh = process.argv.includes('--refresh');
const api = 'https://www.openstreetmap.org/api/0.6';
const codesURL = 'https://mzt.jiangsu.gov.cn/art/2023/4/25/art_78635_10994579.html';
const checklistURL = 'https://www.jiangsu.gov.cn/col/col88749/index.html';

async function download(url) {
  const file = join(cache, createHash('sha256').update(url).digest('hex') + '.txt');
  if (!refresh) {
    try { return await readFile(file, 'utf8'); } catch { /* not cached */ }
  }
  try {
    await run(process.platform === 'win32' ? 'curl.exe' : 'curl', [
      '--location', '--fail', '--silent', '--show-error', '--max-time', '55',
      '--retry', '1', '--retry-delay', '2', '--header', 'Accept: application/json',
      '--output', file, url,
    ], { maxBuffer: 1024 * 1024 });
  } catch (error) {
    if (process.platform !== 'win32') throw error;
    // The system curl Schannel backend can fail TLS negotiation on Windows;
    // use the system .NET HTTP client as a bounded fallback, retaining TLS verification.
    const quote = value => `'${value.replaceAll("'", "''")}'`;
    await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      `$ErrorActionPreference = 'Stop'; Invoke-WebRequest -UseBasicParsing -Uri ${quote(url)} -OutFile ${quote(file)} -TimeoutSec 55`,
    ], { maxBuffer: 1024 * 1024 });
  }
  await new Promise(resolve => setTimeout(resolve, 200));
  return readFile(file, 'utf8');
}
const osm = async path => JSON.parse(await download(`${api}/${path}`));
const flattenHTML = text => text.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/\s+/g, ' ');
const codeText = flattenHTML(await download(codesURL));
const records = [...codeText.matchAll(/\b(32\d{4})\s+([\u4e00-\u9fff]+(?:省|市|区|县))/g)]
  .map(([, code, name]) => ({ code, name }));
if (records.length !== 109) throw new Error(`Official code list changed: ${records.length} records (expected 109).`);
const official = new Map(records.map(record => [record.code, record]));
const checklist = flattenHTML(await download(checklistURL)).replace(/\s/g, '');
if (!checklist.includes('95个县') || !records.every(record => checklist.includes(record.name))) {
  throw new Error('The current official checklist does not match the imported names; review before publishing.');
}
const province = (await osm('relation/913012.json')).elements[0];
const subIds = relation => relation.members.filter(m => m.type === 'relation' && m.role === 'subarea').map(m => m.ref);
const cities = (await osm(`relations.json?relations=${subIds(province).join(',')}`)).elements;
if (cities.length !== 13) throw new Error('Expected 13 city relations.');
const children = (await osm(`relations.json?relations=${cities.flatMap(subIds).join(',')}`)).elements;
const relations = new Map(children.map(r => [r.id, r]));
const plan = [{ relation: province, record: official.get('320000'), cityCode: '', cityName: '', level: 'province' }];
const excluded = [];
for (const city of cities) {
  const cityRecord = records.find(r => r.code.endsWith('00') && r.name === city.tags.name);
  if (!cityRecord) throw new Error(`Unknown city ${city.tags.name}`);
  const cityInfo = { cityCode: cityRecord.code, cityName: cityRecord.name };
  plan.push({ relation: city, record: cityRecord, ...cityInfo, level: 'city' });
  for (const id of subIds(city)) {
    const relation = relations.get(id);
    const record = records.find(r => r.code.slice(0, 4) === cityRecord.code.slice(0, 4) && r.name === relation.tags.name);
    if (!record) { excluded.push({ relationId: id, name: relation.tags.name, ...cityInfo }); continue; }
    plan.push({ relation, record, ...cityInfo, level: 'district' });
  }
}
if (plan.length !== 109 || new Set(plan.map(p => p.record.code)).size !== 109) {
  throw new Error('The OSM hierarchy does not cover the 109 distinct official province/city/county records.');
}

function signedArea(ring) {
  return ring.slice(1).reduce((area, p, i) => area + ring[i][0] * p[1] - p[0] * ring[i][1], 0) / 2;
}
function contains(point, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a[1] > point[1]) !== (b[1] > point[1]) && point[0] < (b[0] - a[0]) * (point[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
function assembleRings(members, ways, nodes, outer) {
  const pieces = members.map(m => {
    const way = ways.get(m.ref);
    if (!way) throw new Error(`Missing boundary way ${m.ref}`);
    return [...way.nodes];
  });
  const rings = [];
  while (pieces.length) {
    const chain = pieces.pop();
    while (chain[0] !== chain.at(-1)) {
      const end = chain.at(-1);
      const index = pieces.findIndex(p => p[0] === end || p.at(-1) === end);
      if (index < 0) throw new Error(`Unclosed boundary at node ${end}; no fabricated closing segment is allowed.`);
      const next = pieces.splice(index, 1)[0];
      if (next.at(-1) === end) next.reverse();
      chain.push(...next.slice(1));
    }
    const ring = chain.map(id => {
      const node = nodes.get(id);
      if (!node) throw new Error(`Missing node ${id}`);
      return [node.lon, node.lat];
    });
    if (ring.length < 4 || Math.abs(signedArea(ring)) < 1e-12) throw new Error('Degenerate polygon ring.');
    if ((signedArea(ring) > 0) !== outer) ring.reverse();
    rings.push(ring);
  }
  return rings;
}
function geometryFromOSM(json, id) {
  const relation = json.elements.find(e => e.type === 'relation' && e.id === id);
  const nodes = new Map(json.elements.filter(e => e.type === 'node').map(e => [e.id, e]));
  const ways = new Map(json.elements.filter(e => e.type === 'way').map(e => [e.id, e]));
  const boundaries = relation.members.filter(m => m.type === 'way' && (m.role === 'outer' || m.role === 'inner' || !m.role));
  const polygons = assembleRings(boundaries.filter(m => m.role !== 'inner'), ways, nodes, true).map(r => [r]);
  const holes = assembleRings(boundaries.filter(m => m.role === 'inner'), ways, nodes, false);
  for (const hole of holes) {
    const polygon = polygons.filter(p => contains(hole[0], p[0])).sort((a, b) => Math.abs(signedArea(a[0])) - Math.abs(signedArea(b[0])))[0];
    if (!polygon) throw new Error(`Unassigned inner ring for relation ${id}`);
    polygon.push(hole);
  }
  if (!polygons.length) throw new Error(`No outer boundary for relation ${id}`);
  const label = relation.members.find(m => m.type === 'node' && m.role === 'label');
  const labelNode = label && nodes.get(label.ref);
  const largest = [...polygons].sort((a, b) => Math.abs(signedArea(b[0])) - Math.abs(signedArea(a[0])))[0][0];
  const box = largest.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]);
  const center = labelNode ? [labelNode.lon, labelNode.lat] : [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
  return { geometry: polygons.length === 1 ? { type: 'Polygon', coordinates: polygons[0] } : { type: 'MultiPolygon', coordinates: polygons }, center };
}

const features = [];
const provenance = [];
for (const item of plan.sort((a, b) => a.record.code.localeCompare(b.record.code))) {
  const url = `${api}/relation/${item.relation.id}/full.json`;
  const full = JSON.parse(await download(url));
  const rawRelation = full.elements.find(element => element.type === 'relation' && element.id === item.relation.id);
  const cachedFile = join(cache, createHash('sha256').update(url).digest('hex') + '.txt');
  const downloadedAt = (await stat(cachedFile)).mtime.toISOString();
  const { geometry, center } = geometryFromOSM(full, item.relation.id);
  const properties = { ...item.record, cityCode: item.cityCode, cityName: item.cityName, level: item.level, center };
  features.push({ type: 'Feature', id: item.record.code, properties, geometry });
  const originalCode = item.relation.tags.division_code ?? item.relation.tags['ref:admin:CN'] ?? null;
  provenance.push({ code: item.record.code, name: item.record.name, osmRelationId: item.relation.id, osmRelationVersion: rawRelation.version, osmRelationTimestamp: rawRelation.timestamp, downloadedAt, url, originalCode, codeCorrected: originalCode !== null && originalCode !== item.record.code });
  console.log(`${features.length}/109 ${item.record.code} ${item.record.name}`);
}
const geojson = { type: 'FeatureCollection', attribution: '© OpenStreetMap contributors', license: 'ODbL-1.0', features };
let coordinateCount = 0;
function checkCoordinates(value) {
  if (typeof value[0] === 'number') {
    if (value.length !== 2 || !value.every(Number.isFinite) || value[0] < 116 || value[0] > 123 || value[1] < 30 || value[1] > 36) throw new Error(`Coordinate outside expected Jiangsu bounds: ${value}`);
    coordinateCount++;
  } else value.forEach(checkCoordinates);
}
features.forEach(f => checkCoordinates(f.geometry.coordinates));
const counts = Object.fromEntries(['province', 'city', 'district'].map(level => [level, features.filter(f => f.properties.level === level).length]));
if (counts.province !== 1 || counts.city !== 13 || counts.district !== 95) throw new Error('Unexpected feature counts.');
const source = {
  dataset: 'Jiangsu administrative boundaries derived from OpenStreetMap',
  generatedAt: new Date().toISOString(),
  downloadedAtRange: [provenance.map(p => p.downloadedAt).sort()[0], provenance.map(p => p.downloadedAt).sort().at(-1)],
  cachePolicy: 'Downloads are cached in the system temp directory. Run node scripts/fetch-boundaries.mjs --refresh to update the snapshot; generatedAt is the build time, downloadedAt records source acquisition time.',
  geometrySource: 'OpenStreetMap official API 0.6, current relation versions listed below',
  sourceURL: 'https://www.openstreetmap.org/relation/913012',
  license: 'ODbL-1.0',
  licenseURL: 'https://opendatacommons.org/licenses/odbl/1-0/',
  attribution: '© OpenStreetMap contributors',
  attributionURL: 'https://www.openstreetmap.org/copyright',
  redistribution: 'This derived GeoJSON database is distributed under ODbL 1.0; retain attribution and this source manifest.',
  coordinateSystem: 'WGS84 (EPSG:4326); longitude, latitude',
  coordinateConversion: 'None. OSM coordinates retained, no GCJ-02 or BD-09 conversion, no smoothing or invented boundary segments.',
  transformation: 'Join actual OSM way endpoint IDs into closed rings; associate inner rings; enforce RFC 7946 winding; add official codes/names and label or bounding-box centers.',
  officialNameChecklist: { url: checklistURL, referenceDate: '2025-12-31', publishedDate: '2026-05-12', matchingCities: 13, matchingDistricts: 95 },
  officialCodes: { url: codesURL, referenceDate: '2022-12-31', publishedDate: '2023-04-25', note: 'All 95 names and their city hierarchy match the 2025-12-31 list. Codes are explicitly from the dated 2022 official table, not claimed to be independently reissued in 2025.' },
  counts,
  validation: { distinctCodes: 109, coordinateCount, finiteCoordinates: true, closedRings: true, nonzeroRings: true, matchedHierarchy: true, geometryTypes: [...new Set(features.map(f => f.geometry.type))] },
  limitations: [
    'OSM is a community-maintained geographic database, not an authoritative cadastral or surveyed administrative boundary. Individual objects have different revision dates.',
    'The 95 official county-level records are all present, but OSM may map management-zone extents separately. The six excluded development zones below are not official county-level divisions and their polygons have not been silently merged into counties. This can leave gaps or differences from legal county jurisdiction.',
    'Do not use these visualization boundaries as evidence of legal jurisdiction. Coastal geometries can include sea areas, and detailed edges can differ from official maps.',
    'Centers are OSM label nodes where available, otherwise the largest polygon bounding-box midpoint; they are camera targets rather than administrative seats.',
  ],
  excludedManagementZones: excluded,
  codeCorrections: provenance.filter(p => p.codeCorrected),
  features: provenance,
};
await writeFile(join(output, 'regions.geojson'), JSON.stringify(geojson));
await writeFile(join(output, 'boundary-source.json'), JSON.stringify(source, null, 2) + '\n');
console.log(`Validated ${features.length} features / ${coordinateCount} coordinate positions. Output: ${output}`);
