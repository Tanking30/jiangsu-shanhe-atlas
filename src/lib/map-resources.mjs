// MapLibre 的瓦片 error/data 事件共享 sourceId 与 tileID，可据此确认恢复。
export function resourceKey(event) {
  return `${event.sourceId || 'style'}:${event.tile?.tileID?.key ?? 'resource'}`;
}

export function mapResourceIssue(event) {
  if (event.error?.name === 'AbortError') return null;
  const detail = `${event.error?.url || ''} ${event.error?.message || ''}`;
  return event.sourceId === 'elevation' || detail.includes('elevation-tiles-prod') ? 'terrain' : 'basemap';
}
