import test from 'node:test';
import assert from 'node:assert/strict';
import { distanceKm, boundsOf, containsPoint, formatDuration } from '../src/lib/geo.mjs';

test('球面距离对称，零距离为零，南京到苏州约190公里', () => {
  const a = [118.7969, 32.0603], b = [120.5853, 31.2989];
  assert.equal(distanceKm(a, a), 0);
  assert.equal(distanceKm(a, b), distanceKm(b, a));
  assert.ok(distanceKm(a, b) > 180 && distanceKm(a, b) < 195);
});
test('MultiPolygon 包含离岛，孔洞不属于地区', () => {
  const geometry = { type: 'MultiPolygon', coordinates: [[[[0,0],[4,0],[4,4],[0,4],[0,0]],[[1,1],[2,1],[2,2],[1,2],[1,1]]], [[[7,7],[8,7],[8,8],[7,8],[7,7]]]] };
  assert.deepEqual(boundsOf(geometry), [[0,0],[8,8]]);
  assert.equal(containsPoint(geometry, [1.5,1.5]), false);
  assert.equal(containsPoint(geometry, [3,3]), true);
  assert.equal(containsPoint(geometry, [7.5,7.5]), true);
});
test('预计时间向上取整，长途时间不截断', () => {
  assert.equal(formatDuration(61), '2 分钟');
  assert.equal(formatDuration(7200), '2 小时');
  assert.equal(formatDuration(90061), '25 小时 2 分钟');
});
