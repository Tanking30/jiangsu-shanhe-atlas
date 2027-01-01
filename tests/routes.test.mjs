import test from 'node:test';
import assert from 'node:assert/strict';
import { validateQuery, normalizeRoute } from '../server/routes.mjs';

test('拒绝不支持模式、无效坐标和相同端点', () => {
  for (const q of ['mode=train&from=118,32&to=120,31', 'mode=car&from=x,32&to=120,31', 'mode=car&from=118,32&to=118,32', 'mode=car&from=0,0&to=120,31', 'mode=car&from=118,32,4&to=120,31']) {
    assert.throws(() => validateQuery(new URLSearchParams(q)));
  }
  assert.equal(validateQuery(new URLSearchParams('mode=foot&from=118,32&to=120,31')).mode, 'foot');
});
test('空路线不生成虚构距离，远距离吸附不冒充到达', () => {
  assert.throws(() => normalizeRoute({ code: 'NoRoute' }), /没有可通行/);
  const body = { code: 'Ok', routes: [{ distance: 1000, duration: 900, geometry: { type: 'LineString', coordinates: [[118,32],[119,32]] } }], waypoints: [{distance: 40, location:[118,32]},{distance:800,location:[119,32]}] };
  assert.throws(() => normalizeRoute(body), /远/);
  body.waypoints[1].distance = 120;
  assert.equal(normalizeRoute(body).distance, 1000);
  assert.equal(normalizeRoute(body).snapDistances[1], 120);
});
