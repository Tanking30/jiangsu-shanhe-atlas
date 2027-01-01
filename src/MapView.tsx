import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import { type GeoJSONSource, type Map as MapGL, type StyleSpecification } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { Plus, Minus, Compass, Layers3, RotateCcw, Mountain, Maximize2 } from 'lucide-react';
import type { Place, Region, RouteResult } from './types';
import { boundsOf, provinceHighlights } from './lib/geo.mjs';
import { mapResourceIssue, resourceKey } from './lib/map-resources.mjs';
import { landmarkLayer } from './LandmarkLayer';
maplibregl.setWorkerUrl(workerUrl);

type Props = { regions: Region[]; region: Region | null; places: Place[]; selected: Place | null; route: RouteResult | null; onRegion: (region: Region | null) => void; onPlace: (place: Place) => void; resetKey: number };
const empty = { type: 'FeatureCollection' as const, features: [] };
export default function MapView(props: Props) {
  const container = useRef<HTMLDivElement>(null), mapRef = useRef<MapGL | null>(null), current = useRef(props);
  current.current = props;
  const [ready, setReady] = useState(false), [pitch, setPitch] = useState(true), [terrain, setTerrain] = useState(true), [failure, setFailure] = useState(''), [zoom, setZoom] = useState(6.4), [basemapWarning, setBasemapWarning] = useState(''), [terrainUnavailable, setTerrainUnavailable] = useState(false);
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const duration = reduce ? 0 : 1400;

  useEffect(() => {
    let disposed = false, map: MapGL | undefined;
    (async () => {
      try {
        const offline = !navigator.onLine;
        const response = offline ? null : await fetch('/map-style.json');
        if (response && !response.ok) throw new Error('底图样式加载失败');
        const style: StyleSpecification = offline
          ? { version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#ecede0' } }] }
          : await response!.json();
        if (offline) {
          setTerrain(false);
          setTerrainUnavailable(true);
          setBasemapWarning('当前离线：仍可探索地区、景点与知识卡；道路、建筑和地形需要联网。');
        }
        style.layers.forEach(layer => {
          if (layer.type === 'symbol' && layer.layout?.['text-field']) layer.layout['text-field'] = ['coalesce', ['get', 'name:zh'], ['get', 'name'], ['get', 'name:en']];
          if (layer.type === 'symbol' && 'source-layer' in layer && layer['source-layer'] === 'place') layer.paint = { ...layer.paint, 'text-opacity': ['interpolate', ['linear'], ['zoom'], 7.5, 0, 9, 1] };
          if (layer.id === 'water' && layer.type === 'fill') layer.paint = { ...layer.paint, 'fill-color': '#b6d6cf' };
          if (layer.id === 'background' && layer.type === 'background') layer.paint = { 'background-color': '#ecede0' };
        });
        if (disposed || !container.current) return;
        map = new maplibregl.Map({ container: container.current, style, center: [119.3, 32.85], zoom: 6.4, pitch: 35, bearing: -8, maxPitch: 75, minZoom: 5.3, maxZoom: 18.5, maxBounds: [[114,28], [126,38]], attributionControl: false, canvasContextAttributes: { antialias: true } });
        mapRef.current = map;
        map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: '<a href="https://www.openstreetmap.org/copyright" target="_blank">行政边界 © OSM</a>' }), 'bottom-right');
        map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');
        map.on('zoomend', () => setZoom(map!.getZoom()));
        map.on('pitchend', () => setPitch(map!.getPitch() > 5));
        const failedResources = new Map<string, string>();
        const updateWarning = () => {
          const issues = new Set(failedResources.values());
          setBasemapWarning([
            issues.has('terrain') ? '地形服务连接失败，已关闭地形起伏；可继续查看道路、建筑和地区。' : '',
            issues.has('basemap') ? '底图或文字资源加载失败，可能有缺块；地区目录与知识卡仍可使用。' : '',
          ].filter(Boolean).join(' '));
        };
        map.on('error', event => {
          if (disposed) return;
          const issue = mapResourceIssue(event);
          if (!issue) return;
          console.warn('地图资源加载异常', { source: 'sourceId' in event ? event.sourceId : 'style', message: event.error?.message });
          failedResources.set(resourceKey(event), issue);
          if (issue === 'terrain') {
            if (map!.getTerrain()) map!.setTerrain(null);
            setTerrain(false);
            setTerrainUnavailable(true);
          }
          updateWarning();
        });
        map.on('sourcedata', event => {
          // 只有报错瓦片自身成功加载才撤销提示，避免被其他瓦片的成功事件掩盖。
          if (disposed || event.tile?.state !== 'loaded') return;
          const key = resourceKey(event);
          if (failedResources.get(key) === 'basemap') {
            failedResources.delete(key);
            updateWarning();
          }
        });
        map.on('load', () => {
          if (disposed) return;
          if (!offline) {
            map!.addSource('elevation', { type: 'raster-dem', tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], tileSize: 256, encoding: 'terrarium', maxzoom: 14, attribution: 'Terrain © Mapzen / USGS / NOAA' });
            map!.setTerrain({ source: 'elevation', exaggeration: 1 });
          }
          map!.addSource('regions', { type: 'geojson', data: { type: 'FeatureCollection', features: current.current.regions } });
          const province = current.current.regions.find(r => r.properties.level === 'province');
          if (province) {
            const polygons = province.geometry.type === 'Polygon' ? [province.geometry.coordinates] : province.geometry.coordinates;
            map!.addSource('outside', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[110,25],[130,25],[130,42],[110,42],[110,25]], ...polygons.map(p => [...p[0]].reverse())] } } });
            map!.addLayer({ id: 'outside-mask', type: 'fill', source: 'outside', paint: { 'fill-color': '#f6f5e9', 'fill-opacity': 0.65 } });
          }
          map!.addSource('selection', { type: 'geojson', data: empty });
          map!.addSource('route', { type: 'geojson', data: empty });
          map!.addLayer({ id: 'province-fill', type: 'fill', source: 'regions', filter: ['==', ['get','level'], 'province'], paint: { 'fill-color': '#548c68', 'fill-opacity': 0.11 } });
          map!.addLayer({ id: 'region-hit', type: 'fill', source: 'regions', filter: ['==', ['get','level'], 'city'], paint: { 'fill-color': '#43674d', 'fill-opacity': 0.035 } });
          map!.addLayer({ id: 'province-outline', type: 'line', source: 'regions', filter: ['==', ['get','level'], 'province'], paint: { 'line-color': '#315b47', 'line-width': 2.4, 'line-opacity': 0.85 } });
          map!.addLayer({ id: 'region-outline', type: 'line', source: 'regions', filter: ['==', ['get','level'], 'city'], paint: { 'line-color': '#668a66', 'line-width': 1, 'line-dasharray': [4,3], 'line-opacity': 0.75 } });
          map!.addLayer({ id: 'selection-fill', type: 'fill', source: 'selection', paint: { 'fill-color': '#e7b776', 'fill-opacity': 0.10 } });
          map!.addLayer({ id: 'selection-outline', type: 'line', source: 'selection', paint: { 'line-color': '#b68e48', 'line-width': 2.5 } });
          map!.addLayer({ id: 'route-casing', type: 'line', source: 'route', paint: { 'line-color': '#fffaf0', 'line-width': 8 } });
          map!.addLayer({ id: 'route-line', type: 'line', source: 'route', paint: { 'line-color': '#bd6649', 'line-width': 4 } });
          map!.on('click', 'region-hit', e => {
            const code = e.features?.[0]?.properties?.code;
            const next = current.current.regions.find(r => r.properties.code === code);
            if (next) current.current.onRegion(next);
          });
          map!.on('mouseenter', 'region-hit', () => { map!.getCanvas().style.cursor = 'pointer'; });
          map!.on('mouseleave', 'region-hit', () => { map!.getCanvas().style.cursor = ''; });
          setReady(true);
        });
        map.getCanvas().addEventListener('webglcontextlost', () => setFailure('图形环境已中断，请刷新页面。仍可使用地区目录与景点知识卡。'));
      } catch { if (!disposed) setFailure('此浏览器无法启用三维地图。仍可使用地区目录、知识卡与两点比较。'); }
    })();
    return () => { disposed = true; map?.remove(); mapRef.current = null; };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const region = props.region;
    map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
    const filter: maplibregl.FilterSpecification = region ? ['all', ['==', ['get','level'], 'district'], ['==', ['get','cityCode'], region.properties.level === 'city' ? region.properties.code : region.properties.cityCode]] : ['==', ['get','level'], 'city'];
    map.setFilter('region-hit', filter); map.setFilter('region-outline', filter);
    (map.getSource('selection') as GeoJSONSource).setData(region || empty);
    if (region) map.fitBounds(boundsOf(region.geometry) as [[number,number],[number,number]], { padding: { top: 130, bottom: 160, left: 80, right: 80 }, duration, pitch: 42, bearing: -8, maxZoom: region.properties.level === 'city' ? 10.8 : 13 });
    else {
      const province = props.regions.find(r => r.properties.level === 'province');
      if (province) map.fitBounds(boundsOf(province.geometry) as [[number,number],[number,number]], { padding: { top: 95, bottom: 125, left: 30, right: 45 }, pitch: 20, bearing: -8, duration });
    }
  }, [ready, props.region, props.resetKey]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const labels: maplibregl.Marker[] = [];
    if (!props.region && !props.selected) {
      for (const region of props.regions.filter(r => r.properties.level === 'city')) {
        const button = document.createElement('button'); button.className = 'city-label'; button.textContent = region.properties.name.replace(/市$/, ''); button.title = `探索${region.properties.name}`;
        button.addEventListener('click', e => { e.stopPropagation(); current.current.onRegion(region); });
        labels.push(new maplibregl.Marker({ element: button }).setLngLat(region.properties.center).addTo(map));
      }
    }
    const visible = props.region || props.selected ? props.places : provinceHighlights(props.places);
    for (const place of visible) {
      const button = document.createElement('button'); button.className = `place-pin ${props.selected?.id === place.id ? 'selected' : ''} ${props.region ? 'detail' : ''}`; button.setAttribute('aria-label', `查看${place.name}`); button.title = place.name;
      const dot = document.createElement('span'); dot.className = 'pin-dot'; dot.textContent = place.category === '自然山水' ? '山' : place.category === '城市记忆' ? '城' : '文'; button.append(dot);
      if (props.region || props.selected?.id === place.id) { const label = document.createElement('span'); label.className = 'pin-name'; label.textContent = place.name; button.append(label); }
      button.addEventListener('click', e => { e.stopPropagation(); current.current.onPlace(place); });
      labels.push(new maplibregl.Marker({ element: button, anchor: 'bottom' }).setLngLat(place.coordinates).addTo(map));
    }
    return () => labels.forEach(marker => marker.remove());
  }, [ready, props.places, props.region, props.selected, props.regions]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    if (map.getLayer('selected-landmark')) map.removeLayer('selected-landmark');
    if (props.selected) {
      const layer = landmarkLayer(props.selected); if (layer) map.addLayer(layer);
      map.flyTo({ center: props.selected.coordinates, zoom: 16.6, pitch: 62, bearing: -25, duration, offset: [-20, -65] });
    }
  }, [ready, props.selected]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    (map.getSource('route') as GeoJSONSource).setData(props.route ? { type: 'Feature', properties: {}, geometry: props.route.geometry } : empty);
    if (props.route) {
      const box = new maplibregl.LngLatBounds(); props.route.geometry.coordinates.forEach(p => box.extend(p as [number, number]));
      map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
      map.fitBounds(box, { padding: { top: 110, bottom: 260, left: 70, right: 70 }, duration, pitch: 35, maxZoom: 14 });
    }
  }, [ready, props.route]);

  const reset = () => current.current.onRegion(null);
  return <div className="map-stage" aria-label="江苏三维交互地图">
    <div ref={container} className="map-canvas" />
    {!ready && !failure && <div className="map-loading"><span className="loading-ring"/>正在展开江苏山河…</div>}
    {failure && <div className="map-failure"><Mountain size={48}/><h2>地图暂不可用</h2><p>{failure}</p><button onClick={() => location.reload()}>重新加载</button></div>}
    <div className="map-kicker"><span className="live-dot"/> {props.selected ? '走近地标' : props.region ? '地方图志' : '江苏全景'} <i/> {props.selected ? (props.selected.model === 'none' ? '开放底图 · 景点资料见知识卡' : '地标概化 · 实景照片见知识卡') : props.region ? '长江下游 · 黄海之滨' : '行政范围含海域'}</div>
    <div className="map-tools" aria-label="地图操作">
      <button title="放大" aria-label="放大" disabled={!ready} onClick={() => mapRef.current?.zoomIn({ duration: 350 })}><Plus/></button>
      <button title="缩小" aria-label="缩小" disabled={!ready} onClick={() => mapRef.current?.zoomOut({ duration: 350 })}><Minus/></button>
      <span/>
      <button title="正北朝上" aria-label="正北朝上" disabled={!ready} onClick={() => mapRef.current?.easeTo({ bearing: 0, duration })}><Compass/></button>
      <button className={pitch ? 'active' : ''} title="切换平面与立体视角" aria-label="切换立体视角" aria-pressed={pitch} disabled={!ready} onClick={() => mapRef.current?.easeTo({ pitch: pitch ? 0 : 55, duration })}><Layers3/></button>
      <button className={terrain ? 'active' : ''} title={terrainUnavailable ? '地形服务不可用，请重新加载页面重试' : '切换真实地形起伏'} aria-label="切换地形" aria-pressed={terrain} disabled={!ready || terrainUnavailable} onClick={() => { mapRef.current?.setTerrain(terrain ? null : { source: 'elevation', exaggeration: 1 }); setTerrain(!terrain); }}><Mountain/></button>
      <button title="回到全省" aria-label="回到全省" onClick={reset}><RotateCcw/></button>
      <button title="放大地图窗口" aria-label="全屏地图" onClick={() => document.fullscreenElement ? document.exitFullscreen() : container.current?.parentElement?.requestFullscreen()}><Maximize2/></button>
    </div>
    {basemapWarning && <div className="map-warning" role="status"><span>{basemapWarning}</span><button onClick={() => location.reload()} aria-label="重新加载页面以重试地图资源">重新加载</button><button onClick={() => setBasemapWarning('')} aria-label="收起地图提示">×</button></div>}
    <div className="map-gesture">{window.matchMedia('(pointer: coarse)').matches ? <><span>单指拖动</span><span>双指缩放 / 旋转</span></> : <><span>左键拖动</span><span>滚轮缩放</span><span>右键倾斜 / 旋转</span></>}<strong>{zoom.toFixed(1)} Z</strong></div>
    {!props.region && !props.selected && <div className="map-watermark">江苏<span>JIANGSU · CHINA</span></div>}
  </div>;
}
