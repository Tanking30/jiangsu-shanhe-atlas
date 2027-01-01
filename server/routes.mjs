export function validateQuery(query) {
  const mode = query.get('mode');
  if (!['car', 'foot', 'bike'].includes(mode)) throw new Error('不支持的出行方式');
  const coordinate = value => {
    const parts = (value || '').split(',');
    const point = parts.map(Number);
    if (parts.length !== 2 || parts.some(p => !p.trim()) || point.some(n => !Number.isFinite(n)) || point[0] < 115 || point[0] > 123 || point[1] < 29 || point[1] > 36) throw new Error('坐标须在江苏及周边范围内');
    return point;
  };
  const from = coordinate(query.get('from')), to = coordinate(query.get('to'));
  if (from.every((v, i) => v === to[i])) throw new Error('请选择两个不同的景点');
  return { mode, from, to };
}
export function normalizeRoute(body) {
  if (body.code !== 'Ok' || !body.routes?.length) throw new Error('道路数据中没有可通行的路线');
  const route = body.routes[0], waypoints = body.waypoints;
  if (!Array.isArray(waypoints) || waypoints.length !== 2 || waypoints.some(w => !Number.isFinite(w.distance) || w.distance > 500)) throw new Error('景点离可通行道路太远，无法可靠计算到达路线');
  if (!Number.isFinite(route.distance) || !Number.isFinite(route.duration) || route.distance < 0 || route.duration < 0 || route.geometry?.type !== 'LineString' || route.geometry.coordinates?.length < 2) throw new Error('路线服务返回的数据不完整');
  return { distance: route.distance, duration: route.duration, geometry: route.geometry, snapDistances: waypoints.map(w => Math.round(w.distance)), endpoints: waypoints.map(w => w.location), source: 'FOSSGIS / OSRM · © OpenStreetMap contributors', fetchedAt: new Date().toISOString() };
}

// 全进程串行队列满足公共服务每秒最多一次请求；缓存避免反复查询。
const cache = new Map();
let tail = Promise.resolve(), nextStart = 0, pending = 0;
export async function getRoute(query) {
  const { mode, from, to } = validateQuery(query);
  const key = `${mode}:${from.join(',')};${to.join(',')}`;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.time < 30 * 60 * 1000) return cached.result;
  if (pending >= 12) throw new Error('路线查询较多，请稍后重试');
  pending++;
  const work = tail.then(async () => {
    await new Promise(resolve => setTimeout(resolve, Math.max(0, nextStart - Date.now())));
    nextStart = Date.now() + 1100;
    const coordinates = `${from.join(',')};${to.join(',')}`;
    const url = `https://routing.openstreetmap.de/routed-${mode}/route/v1/driving/${coordinates}?overview=full&geometries=geojson&steps=false&generate_hints=false`;
    const response = await fetch(url, { signal: AbortSignal.timeout(16000), headers: { 'User-Agent': 'JiangsuShanheAtlas/0.1 (non-commercial educational local demo)', Accept: 'application/json' } });
    if (!response.ok) throw new Error('免费路线服务暂时不可用，请稍后重试');
    const result = normalizeRoute(await response.json());
    if (cache.size >= 100) cache.delete(cache.keys().next().value);
    cache.set(key, { time: Date.now(), result });
    return result;
  });
  tail = work.catch(() => {});
  try { return await work; } finally { pending--; }
}
