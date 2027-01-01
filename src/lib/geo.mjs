export function distanceKm(a, b) {
  const radians = Math.PI / 180;
  const dLat = (b[1] - a[1]) * radians, dLon = (b[0] - a[0]) * radians;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * radians) * Math.cos(b[1] * radians) * Math.sin(dLon / 2) ** 2;
  return 6371.0088 * 2 * Math.asin(Math.sqrt(Math.min(1, h)));
}
export function boundsOf(geometry) {
  const pairs = geometry.type === 'Polygon' ? geometry.coordinates.flat() : geometry.coordinates.flat(2);
  return pairs.reduce((box, [x, y]) => [[Math.min(box[0][0], x), Math.min(box[0][1], y)], [Math.max(box[1][0], x), Math.max(box[1][1], y)]], [[Infinity, Infinity], [-Infinity, -Infinity]]);
}
function inRing(ring, point) {
  const [x, y] = point;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}
export function containsPoint(geometry, point) {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  return polygons.some(rings => inRing(rings[0], point) && !rings.slice(1).some(ring => inRing(ring, point)));
}
export function placesForRegion(places, region) {
  if (!region || region.properties.level === 'province') return places;
  return places.filter(p => region.properties.level === 'city'
    ? p.cityCode === region.properties.code
    : p.cityCode === region.properties.cityCode && (p.boundaryNote
      ? p.districtCode === region.properties.code
      : containsPoint(region.geometry, p.coordinates)));
}
export function provinceHighlights(places) {
  const cities = new Set();
  return places.filter(p => {
    if (cities.has(p.cityCode)) return false;
    cities.add(p.cityCode);
    return true;
  });
}
export function formatDuration(seconds) {
  const minutes = Math.ceil(seconds / 60);
  return minutes < 60 ? `${minutes} 分钟` : `${Math.floor(minutes / 60)} 小时${minutes % 60 ? ` ${minutes % 60} 分钟` : ''}`;
}
