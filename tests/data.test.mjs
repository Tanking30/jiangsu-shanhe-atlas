import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { containsPoint, placesForRegion, provinceHighlights } from '../src/lib/geo.mjs';
const regions = JSON.parse(await readFile(new URL('../public/data/regions.geojson', import.meta.url))).features;
const places = JSON.parse(await readFile(new URL('../public/data/places.json', import.meta.url)));
const manifest = JSON.parse(await readFile(new URL('../public/data/photo-sources.json', import.meta.url)));

test('行政数据覆盖 1 省、13 市、95 个县区，编码唯一且隶属完整', () => {
  assert.equal(regions.length, 109);
  assert.equal(new Set(regions.map(r => r.properties.code)).size, 109);
  const cities = regions.filter(r => r.properties.level === 'city');
  assert.equal(cities.length, 13);
  assert.equal(regions.filter(r => r.properties.level === 'district').length, 95);
  for (const r of regions.filter(r => r.properties.level === 'district')) assert.ok(cities.some(c => c.properties.code === r.properties.cityCode));
});
test('真实边界的所有环闭合、坐标合法，无空面', () => {
  for (const r of regions) {
    const polygons = r.geometry.type === 'Polygon' ? [r.geometry.coordinates] : r.geometry.coordinates;
    assert.ok(polygons.length);
    for (const polygon of polygons) for (const ring of polygon) {
      assert.ok(ring.length >= 4);
      assert.deepEqual(ring[0], ring.at(-1));
      assert.ok(ring.every(([x,y]) => Number.isFinite(x) && Number.isFinite(y) && x >= 116 && x <= 123 && y >= 30 && y <= 36));
    }
  }
});
test('每个市和县级行政区至少两个独立景点，县区筛选按真实边界核验', () => {
  const missing = regions.filter(r => r.properties.level !== 'province').map(r => {
    const group = placesForRegion(places, r);
    return { name: `${r.properties.cityName || ''}${r.properties.name}`, count: new Set(group.map(p => p.name)).size };
  }).filter(r => r.count < 2);
  assert.deepEqual(missing, [], `以下地区不足两处：${missing.map(r => `${r.name}(${r.count})`).join('、')}`);
});
test('全省标记按城市精选，扩充内容后不会密集堆叠或遗漏城市', () => {
  const pins = provinceHighlights(places);
  assert.equal(pins.length, 13);
  assert.equal(new Set(pins.map(p => p.cityCode)).size, 13);
  assert.deepEqual(placesForRegion(places, null), places);
});
test('景点隶属有依据，边界差异明确记录，其余点位必须落在声明县区', () => {
  assert.equal(new Set(places.map(p => p.id)).size, places.length);
  for (const city of regions.filter(r => r.properties.level === 'city')) {
    const group = places.filter(p => p.cityCode === city.properties.code);
    for (const p of group) {
      assert.ok(containsPoint(city.geometry, p.coordinates), p.name);
      const district = regions.find(r => r.properties.level === 'district' && r.properties.code === p.districtCode);
      assert.ok(district && district.properties.cityCode === p.cityCode && district.properties.name === p.districtName, `${p.name} 县区隶属`);
      if (p.boundaryNote) {
        assert.equal(p.name, '安国湖国家湿地公园');
        assert.equal(p.districtCode, '320322');
        assert.ok(p.boundaryNote.includes('铜山区') && p.sources.some(s => s.url.startsWith('https://www.cepf.org.cn/')));
        assert.equal(p.approximate, true);
      } else assert.ok(containsPoint(district.geometry, p.coordinates), `${p.name} 定位点必须位于声明县区`);
      assert.ok(p.sources.length && p.sources.every(s => s.url.startsWith('https://')));
      assert.ok(p.coordinatesSource, `${p.name} 缺少定位来源`);
      assert.ok(p.summary.length >= 60 && p.knowledge.length >= 100 && p.question.length);
      assert.equal(typeof p.approximate, 'boolean');
    }
  }
});
test('每张本地照片都真实存在且具备可追溯免费许可', async () => {
  assert.deepEqual(manifest.missing, places.filter(p => !p.image).map(p => p.name));
  for (const p of places.filter(p => p.image)) {
    const entry = manifest.photos.find(image => image.id === p.id);
    assert.ok(entry?.author && entry?.sourceURL && entry?.licenseURL, p.name);
    assert.match(entry.license, /^(CC BY(-SA)? [\d.]+|CC0|Public domain)$/i);
    assert.ok((await stat(new URL(`../public${p.image}`, import.meta.url))).size > 1000);
    const bytes = await readFile(new URL(`../public${p.image}`, import.meta.url));
    assert.ok(bytes[0] === 0xff && bytes[1] === 0xd8 || bytes[0] === 0x89 && bytes[1] === 0x50, p.name + ' 必须是图片而不是错误页');
  }
});
test('每处景点仅出现在一个县区，覆盖清单与网页筛选结果一致', async () => {
  const districts = regions.filter(r => r.properties.level === 'district');
  for (const place of places) {
    const owners = districts.filter(r => placesForRegion([place], r).length);
    assert.deepEqual(owners.map(r => r.properties.code), [place.districtCode], place.name);
  }
  const coverage = JSON.parse(await readFile(new URL('../public/data/coverage.json', import.meta.url)));
  assert.equal(coverage.totalPlaces, places.length);
  assert.equal(coverage.coveredDistricts, 95);
  assert.equal(coverage.coveredCities, 13);
  for (const record of coverage.regions) {
    const actual = placesForRegion(places, regions.find(r => r.properties.code === record.code));
    assert.equal(record.count, actual.length);
    assert.deepEqual(record.places.map(p => p.id), actual.map(p => p.id));
  }
});
