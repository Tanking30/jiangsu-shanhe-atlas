import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownUp, ArrowLeft, ArrowRight, BookOpen, Check, ChevronDown, ChevronRight, ExternalLink, Footprints, Bike, CarFront, Info, Leaf, MapPin, Mountain, Route, Search, Sparkles, Trees, X, Landmark, Map as MapIcon } from 'lucide-react';
import type { Mode, Place, Region, RouteResult } from './types';
import { distanceKm, formatDuration, placesForRegion } from './lib/geo.mjs';
const MapView = lazy(() => import('./MapView'));
const categories = ['全部', '人文古迹', '自然山水', '城市记忆'];
const modes: { id: Mode; name: string; icon: typeof CarFront }[] = [{ id: 'car', name: '驾车', icon: CarFront }, { id: 'foot', name: '步行', icon: Footprints }, { id: 'bike', name: '骑行', icon: Bike }];
type ModeState = { status: 'loading' | 'success' | 'error'; data?: RouteResult; error?: string };
const cityNotes: Record<string, string> = {
  '320100': '六朝古都，山水城林', '320200': '太湖明珠，江南水乡', '320300': '两汉文脉，彭城山水', '320400': '运河之畔，古今相遇', '320500': '咫尺园林，千年水城', '320600': '江海交汇，近代回响', '320700': '山海相拥，西游故里', '320800': '运河之都，淮上人家', '320900': '黄海湿地，万物共生', '321000': '诗意运河，园林入画', '321100': '三山一渡，江河相逢', '321200': '水城慢游，湿地寻踪', '321300': '西楚记忆，湖畔春秋'
};

function PlacePhoto({ place, className = '' }: { place: Place; className?: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [place.image]);
  return place.image && !failed ? <img className={className} src={place.image} alt={`${place.name}实景`} onError={() => setFailed(true)} loading="lazy"/> : <div className={`photo-placeholder ${className}`} style={{ backgroundColor: place.color }}><Mountain size={42}/><span>{place.name}</span><small>实景照片待补充</small></div>;
}

export default function App() {
  const [regions, setRegions] = useState<Region[]>([]), [places, setPlaces] = useState<Place[]>([]), [loadError, setLoadError] = useState('');
  const [region, setRegion] = useState<Region | null>(null), [selected, setSelected] = useState<Place | null>(null), [category, setCategory] = useState('全部'), [query, setQuery] = useState('');
  const [tab, setTab] = useState<'regions' | 'places'>('regions'), [modal, setModal] = useState(false), [mobilePanel, setMobilePanel] = useState<'map' | 'explore' | 'detail'>('map');
  const [endpoints, setEndpoints] = useState<Place[]>([]), [routeStates, setRouteStates] = useState<Partial<Record<Mode, ModeState>>>({}), [mode, setMode] = useState<Mode>('car'), [routingEnabled, setRoutingEnabled] = useState(false), [resetKey, setResetKey] = useState(0);
  const [sources, setSources] = useState<{photos?: {id: string;sourceURL: string;licenseURL: string}[]}>({});
  const controller = useRef<AbortController | null>(null);
  const detailRef = useRef<HTMLElement>(null), modalRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const abort = new AbortController();
    Promise.all(['/data/regions.geojson', '/data/places.json'].map(async url => { const response = await fetch(url, { signal: abort.signal }); if (!response.ok) throw new Error('地区或景点数据未能加载，请重新加载页面。'); return response.json(); })).then(([geo, points]) => { setRegions(geo.features); setPlaces(points); }).catch(error => { if (error.name !== 'AbortError') setLoadError(error.message); });
    fetch('/api/status', { signal: abort.signal }).then(r => r.json()).then(status => setRoutingEnabled(!!status.routingEnabled)).catch(() => {});
    fetch('/data/photo-sources.json', { signal: abort.signal }).then(r => r.json()).then(setSources).catch(() => {});
    return () => { abort.abort(); controller.current?.abort(); };
  }, []);
  useEffect(() => { if (modal) modalRef.current?.showModal(); else modalRef.current?.close(); }, [modal]);
  const cities = useMemo(() => regions.filter(r => r.properties.level === 'city').sort((a,b) => a.properties.code.localeCompare(b.properties.code)), [regions]);
  const city = region?.properties.level === 'city' ? region : cities.find(c => c.properties.code === region?.properties.cityCode);
  const districts = useMemo(() => regions.filter(r => r.properties.level === 'district' && r.properties.cityCode === city?.properties.code), [regions, city]);
  const regionalPlaces = useMemo<Place[]>(() => placesForRegion(places, region), [places, region]);
  const regionCounts = useMemo(() => new Map(regions.map(r => [r.properties.code, placesForRegion(places, r).length])), [places, regions]);
  const filteredPlaces = useMemo(() => regionalPlaces.filter(p => category === '全部' || p.category === category), [regionalPlaces, category]);
  const searchResults = query.trim() ? [...regions.filter(r => r.properties.level !== 'province' && r.properties.name.includes(query.trim())).map(r => ({ key: r.properties.code, name: r.properties.name, sub: r.properties.cityName || '江苏省', region: r })), ...places.filter(p => `${p.name}${p.cityName}${p.districtName}${p.category}`.includes(query.trim())).map(p => ({ key: p.id, name: p.name, sub: p.cityName + ' · ' + p.districtName, place: p }))].slice(0, 12) : [];
  const cancelRoute = () => { controller.current?.abort(); controller.current = null; setRouteStates({}); };
  const navigate = (next: Region | null) => { cancelRoute(); setRegion(next); setSelected(null); setQuery(''); setCategory('全部'); setMobilePanel('map'); setResetKey(v => v + 1); };
  const openPlace = (place: Place) => {
    cancelRoute();
    if (!region || (region.properties.level === 'city' ? region.properties.code !== place.cityCode : !placesForRegion([place], region).length)) setRegion(cities.find(c => c.properties.code === place.cityCode) || null);
    setCategory('全部'); setSelected(place); setQuery(''); setMobilePanel('detail'); detailRef.current?.scrollTo({ top: 0 });
  };
  const changeEndpoints = (next: Place[]) => { controller.current?.abort(); controller.current = null; setRouteStates({}); setEndpoints(next); };
  const addEndpoint = (place: Place) => {
    if (endpoints.some(p => p.id === place.id)) changeEndpoints(endpoints.filter(p => p.id !== place.id));
    else changeEndpoints(endpoints.length === 2 ? [endpoints[0], place] : [...endpoints, place]);
  };
  const calculateRoutes = async () => {
    if (endpoints.length !== 2 || !routingEnabled) return;
    controller.current?.abort();
    const abort = new AbortController(); controller.current = abort;
    setRouteStates({ car: { status: 'loading' }, foot: { status: 'loading' }, bike: { status: 'loading' } });
    const [from, to] = endpoints;
    await Promise.all(modes.map(async ({ id }) => {
      try {
        const params = new URLSearchParams({ mode: id, from: from.coordinates.join(','), to: to.coordinates.join(',') });
        const response = await fetch(`/api/route?${params}`, { signal: abort.signal });
        const data = await response.json(); if (!response.ok) throw new Error(data.error || '暂时无法查询');
        if (!abort.signal.aborted) setRouteStates(previous => ({ ...previous, [id]: { status: 'success', data } }));
      } catch (error) { if (!abort.signal.aborted) setRouteStates(previous => ({ ...previous, [id]: { status: 'error', error: error instanceof Error ? error.message : '网络连接失败' } })); }
    }));
  };
  const activeRoute = routeStates[mode]?.data || null;
  const waiting = Object.values(routeStates).some(r => r.status === 'loading');
  const preview = selected || regionalPlaces[0];
  const currentPhoto = sources.photos?.find(p => p.id === preview?.id);

  return <div className="atlas-app">
    <header className="site-header">
      <button className="brand" onClick={() => navigate(null)} aria-label="江苏山河漫游首页"><span className="brand-mark"><Mountain size={27}/></span><div><strong>江苏<span>·</span>山河漫游</strong><small>JIANGSU EXPLORER</small></div></button>
      <nav className="main-nav" aria-label="主要导航"><button className={tab === 'regions' ? 'current' : ''} onClick={() => { setTab('regions'); setMobilePanel('explore'); }}>山河图志</button><button className={tab === 'places' ? 'current' : ''} onClick={() => { setTab('places'); setCategory('全部'); setMobilePanel('explore'); }}>文化寻踪</button></nav>
      <div className="global-search"><Search size={17}/><input aria-label="搜索城市、县区或景点" placeholder="寻找一座城，一处风景" value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') setQuery(''); }}/><span className="search-hint">探索江苏</span>
        {query && <div className="search-results" role="region" aria-label="搜索结果">{searchResults.length ? searchResults.map(result => <button key={result.key} onClick={() => 'region' in result ? navigate(result.region!) : openPlace(result.place!)}><MapPin size={15}/><span>{result.name}<small>{result.sub}</small></span><ChevronRight size={15}/></button>) : <p>没有找到“{query}”，试试城市或景点名称。</p>}</div>}
      </div>
      <button className="about-button" aria-label="关于图志" onClick={() => setModal(true)}><BookOpen size={17}/><span>关于图志</span></button>
    </header>

    <main className={`workspace mobile-${mobilePanel}`}>
      <aside className="explore-panel">
        <div className="intro"><div className="eyebrow"><span/> 一省山河，万千故事</div><h1>{region ? region.properties.name : <>在山水之间，<br/>读懂江苏。</>}</h1><p>{region ? cityNotes[city?.properties.code || ''] : '从一座城出发，让地理与历史在眼前交汇。'}</p></div>
        <div className="explore-tabs"><button className={tab === 'regions' ? 'active' : ''} onClick={() => setTab('regions')}>地区探索</button><button className={tab === 'places' ? 'active' : ''} onClick={() => setTab('places')}>景点寻踪 <span>{regionalPlaces.length}</span></button></div>
        <div className="explore-scroll">
          {tab === 'regions' ? <>
            <div className="list-heading"><span>{city ? `${city.properties.name} · 县区` : '十三座城，各有风骨'}</span><span>{city ? districts.length : cities.length} 地区</span></div>
            {city && <button className="back-link" onClick={() => navigate(null)}><ArrowLeft size={14}/>返回全省</button>}
            <div className="region-list">{(city ? districts : cities).map((item, index) => <button key={item.properties.code} className={region?.properties.code === item.properties.code ? 'selected' : ''} onClick={() => navigate(item)}><span className="region-number">{String(index + 1).padStart(2,'0')}</span><div><strong>{item.properties.name}</strong><small>{!city && `${cityNotes[item.properties.code]} · `}{regionCounts.get(item.properties.code) || 0} 处景点</small></div><ChevronRight size={16}/></button>)}</div>
            {region?.properties.level === 'district' && <div className="district-info"><MapPin size={17}/><div>已进入{region.properties.name}<p>切换“景点寻踪”查看收录内容。县区归属结合来源资料与开放边界核对，已知差异在知识卡中注明。</p></div></div>}
          </> : <>
            <div className="category-filters">{categories.map(c => <button className={category === c ? 'active' : ''} key={c} onClick={() => setCategory(c)}>{c}</button>)}</div>
            <div className="place-list">{filteredPlaces.map(p => <button key={p.id} className={selected?.id === p.id ? 'selected' : ''} onClick={() => openPlace(p)}><PlacePhoto place={p}/><div><small>{p.districtName} / {p.category}</small><strong>{p.name}</strong><span>{p.era}</span></div><ChevronRight size={15}/></button>)}</div>
            {!filteredPlaces.length && <div className="empty-state"><Trees size={35}/><h3>当前主题暂无收录</h3><p>本地区已收录 {regionalPlaces.length} 处景点，可以切换“全部”继续探索。</p><button onClick={() => setCategory('全部')}>查看全部景点</button></div>}
          </>}
        </div>
        <div className="explore-footer"><span><Leaf size={15}/> 自主探索 · 大学与公众通识</span><button onClick={() => setModal(true)} aria-label="数据说明"><Info size={17}/></button></div>
      </aside>

      <section className="map-column">
        <div className="breadcrumb"><button onClick={() => navigate(null)}><MapIcon size={14}/>江苏省</button>{city && <><ChevronRight size={14}/><button onClick={() => navigate(city)}>{city.properties.name}</button></>}{region?.properties.level === 'district' && <><ChevronRight size={14}/><span>{region.properties.name}</span></>}{selected && <><ChevronRight size={14}/><span>{selected.name}</span></>}<span className="view-badge">3D 地理图册</span></div>
        {loadError ? <div className="data-error" role="alert"><h2>图册暂未展开</h2><p>{loadError}</p><button onClick={() => location.reload()}>重新加载</button></div> : regions.length ? <Suspense fallback={<div className="map-loading">正在准备三维图册…</div>}><MapView regions={regions} region={region} places={filteredPlaces} selected={selected} onRegion={navigate} onPlace={openPlace} route={activeRoute} resetKey={resetKey}/></Suspense> : <div className="map-loading"><span className="loading-ring"/>正在读取地区与景点资料…</div>}

        <div className={`journey-panel ${endpoints.length ? 'expanded' : ''}`}>
          {!endpoints.length ? <><span className="journey-icon"><Route size={22}/></span><div><h3>把两处风景，连成一段旅程</h3><p>在景点知识卡中加入两点，比较距离与出行方式。</p></div><button className="round-arrow" aria-label="开始选择景点" onClick={() => { setTab('places'); setMobilePanel('explore'); }}><ArrowRight size={19}/></button></> : <>
            <div className="journey-title"><span><Route size={16}/> 两点之间</span><button className="text-button" onClick={() => changeEndpoints([])}>清空 <X size={13}/></button></div>
            <div className="endpoints"><div><i>A</i><strong>{endpoints[0].name}</strong></div><button aria-label="交换起终点" disabled={endpoints.length !== 2} onClick={() => changeEndpoints([...endpoints].reverse())}><ArrowDownUp size={16}/></button><div><i>B</i>{endpoints[1] ? <strong>{endpoints[1].name}</strong> : <span>再加入一个景点</span>}</div><button className="primary" disabled={endpoints.length !== 2 || waiting || !routingEnabled || endpoints.some(p => p.approximate)} onClick={calculateRoutes}>{waiting ? '正在查询…' : '比较路线'}</button></div>
            {endpoints.length === 2 && <div className="straight-distance">两点直线距离 <strong>{distanceKm(endpoints[0].coordinates, endpoints[1].coordinates).toFixed(1)} km</strong><span>景区定位点，未核验为入口</span></div>}
            {endpoints.some(p => p.approximate) && <p className="route-note">有景点仅提供近似位置，已停用道路路线查询；直线距离仅供地理学习。</p>}
            {!routingEnabled && <p className="route-note">此运行模式未启用公共路线服务，仍可比较直线距离。</p>}
            {!!Object.keys(routeStates).length && <div className="route-modes">{modes.map(({ id, name, icon: Icon }) => { const result = routeStates[id]; return <button key={id} className={mode === id ? 'active' : ''} onClick={() => setMode(id)} aria-pressed={mode === id}><span><Icon size={16}/>{name}</span>{result?.status === 'success' ? <><strong>{formatDuration(result.data!.duration)}</strong><small>道路 {(result.data!.distance / 1000).toFixed(1)} km</small></> : <small>{result?.status === 'loading' ? '查询中…' : '暂不可用'}</small>}</button>; })}</div>}
            {routeStates[mode]?.error && <p role="status" className="route-error">{routeStates[mode]?.error}</p>}
            {activeRoute && <p className="route-note">预计时间不含实时路况。起/终点距道路 {activeRoute.snapDistances.join(' / ')} 米；未含景区内步行。<a href="https://routing.openstreetmap.de/about.html" target="_blank" rel="noreferrer">OSRM</a> · <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noreferrer">纠正地图</a></p>}
            <p className="transit-note">免费教学演示 · 公交、地铁与铁路班次暂未接入</p>
          </>}
        </div>
      </section>

      <aside className="knowledge-panel" ref={detailRef}>
        {!preview && regions.length > 0 && <div className="empty-state"><BookOpen size={36}/><h3>这片地区，等待你的发现</h3><p>本期精选景点尚未覆盖{region?.properties.name}，可在地图上探索地理，或返回所属城市查看已收录故事。</p><button onClick={() => navigate(city || null)}>查看城市图志</button></div>}
        {preview && <>
          <div className="knowledge-heading"><span><BookOpen size={15}/>{selected ? '景点知识卡' : '今日，从这里出发'}</span>{selected ? <button onClick={() => { setSelected(null); setResetKey(v => v + 1); }} aria-label="关闭景点介绍"><X size={18}/></button> : <span className="tiny-label">EDITOR’S PICK</span>}</div>
          <div className="feature-photo"><PlacePhoto key={preview.id} place={preview}/><div className="photo-overlay"><span>{preview.category}</span><small>{preview.cityName} · {preview.districtName}</small></div></div>
          <div className="knowledge-body"><div className="place-eyebrow"><span>{preview.era}</span><span>{String(regionalPlaces.indexOf(preview) + 1).padStart(2, '0')}</span></div><h2>{preview.name}</h2><p className="place-summary">{preview.summary}</p>
            <div className="place-actions"><button className="primary" onClick={() => selected ? addEndpoint(preview) : openPlace(preview)}>{selected ? endpoints.some(p => p.id === preview.id) ? <><Check size={16}/>已加入两点比较</> : <><Route size={16}/>加入两点比较</> : <><MapPin size={16}/>在地图中探索</>}</button>{selected && <button className="icon-button" aria-label={`定位${preview.name}所在城市`} title="查看所在城市" onClick={() => navigate(cities.find(c => c.properties.code === preview.cityCode) || null)}><MapIcon size={18}/></button>}</div>
            <section className="reading"><div className="section-label"><span/> 读懂这片风景</div><p>{preview.knowledge}</p></section>
            <div className="thinking"><Sparkles size={18}/><div><strong>带着一个问题出发</strong><p>{preview.question}</p></div></div>
            {selected && <div className="place-accuracy"><Info size={14}/><p>{preview.approximate ? '地图使用近似定位点，道路路线已停用。' : '定位点用于认识景区位置，尚未核验为游客入口。'}{preview.model === 'none' ? '此景点尚未制作三维地标，地图展示开放底图与地形。' : '建筑类地标为原创概化模型，建筑细节请参照实景照片。'}</p></div>}
            <details className="source-details"><summary>资料与图像来源 <ChevronDown size={14}/></summary><div>{preview.sources.map(s => <a key={s.url} href={s.url} target="_blank" rel="noreferrer">{s.title}<ExternalLink size={11}/></a>)}<p>{preview.coordinatesSource}</p>{preview.boundaryNote && <p>{preview.boundaryNote}</p>}<p>{preview.imageCredit}</p>{currentPhoto && <><a href={currentPhoto.sourceURL} target="_blank" rel="noreferrer">原图与作者页面<ExternalLink size={11}/></a><a href={currentPhoto.licenseURL} target="_blank" rel="noreferrer">图像使用许可<ExternalLink size={11}/></a></>}</div></details>
            {!selected && <div className="more-places"><div className="section-label"><span/> 下一站，遇见</div>{places.filter(p => p.id !== preview.id && ['zhuozheng','slender-west-lake','yunlong'].some(id => p.id.includes(id))).slice(0,2).map(p => <button key={p.id} onClick={() => openPlace(p)}><Landmark size={19}/><div><strong>{p.name}</strong><small>{p.cityName}</small></div><ArrowRight size={16}/></button>)}</div>}
          </div>
        </>}
      </aside>
    </main>

    <footer className="site-footer"><span><span className="live-dot"/> 开放地理 · 自由探索</span><span>{cities.length} 座城市 <i/> {regions.filter(r => r.properties.level === 'district').length} 个县区 <i/> {places.length} 处精选景点</span><button onClick={() => setModal(true)}>数据来源与使用说明 <ExternalLink size={11}/></button></footer>
    <nav className="mobile-nav" aria-label="小屏导航"><button className={mobilePanel === 'explore' ? 'active' : ''} onClick={() => setMobilePanel('explore')}><Search size={18}/>探索</button><button className={mobilePanel === 'map' ? 'active' : ''} onClick={() => setMobilePanel('map')}><MapIcon size={18}/>地图</button><button className={mobilePanel === 'detail' ? 'active' : ''} onClick={() => setMobilePanel('detail')}><BookOpen size={18}/>知识卡</button></nav>

    <dialog ref={modalRef} className="about-dialog" onCancel={() => setModal(false)} onClick={e => { if (e.target === e.currentTarget) setModal(false); }}><div className="dialog-inner"><button className="dialog-close" onClick={() => setModal(false)} aria-label="关闭关于图志"><X size={22}/></button><div className="eyebrow">ABOUT THE ATLAS</div><h2>让地图，成为一本打开的书。</h2><p>江苏·山河漫游面向大学与公众通识学习，连接真实地理位置、历史文化介绍和自主探索问题。</p><h3>地图与内容</h3><p>13 市、95 个县区的边界来自 OpenStreetMap 开放数据。名称与隶属对照江苏省 2025 年末名录，代码来自 2022 年末官方表；OSM 的部分开发区单独绘制，县区面可能存在空隙。边界用于地理可视化，不作为法定界线。</p><p>道路与建筑来自 OpenFreeMap / OpenMapTiles / OpenStreetMap；地形来自 Mapzen / USGS / NOAA。楼房在有数据的位置显示，部分高度由数据源估计。地标为原创概化模型，不是实景扫描。已收录 {places.length} 处景点，覆盖全部 95 个县级行政区，每区至少两处；各地区目录显示实际收录数量。</p><h3>距离与出行</h3><p>直线距离按景区定位点计算。步行、骑行与驾车在非商业教学演示中使用 FOSSGIS / OSRM 免费公共服务；每秒最多一次，预计时间不含交通拥堵。定位点未核验为入口，较远的道路吸附与近似定位点不提供路线。</p><p>公交、地铁、普速及高铁尚未取得符合本项目免费用途的可用班次数据，首版未实现。商业运行模式关闭公共路线接口；地图与已核实授权的照片可按各自开放许可使用。</p><h3>查阅开放来源</h3><div className="source-links"><a href="/data/boundary-source.json" target="_blank">行政边界版本与许可 ↗</a><a href="/data/photo-sources.json" target="_blank">实景照片作者与许可 ↗</a><a href="/data/catalog-source.json" target="_blank">景点坐标来源与资源缺口 ↗</a><a href="/data/coverage.json" target="_blank">逐县景点覆盖清单 ↗</a><a href="https://openfreemap.org/" target="_blank" rel="noreferrer">OpenFreeMap ↗</a><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap · ODbL ↗</a><a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noreferrer">地形数据署名 ↗</a><a href="https://github.com/Project-OSRM/osrm-backend/wiki/Demo-server" target="_blank" rel="noreferrer">公共路线服务使用范围 ↗</a></div><p className="small-print">教学原型 · 2026.09 ｜ 地图与在线路线需要网络连接。查询的景点坐标会发送给路线服务；本站无账号、无行为分析埋点。照片若采用 CC BY-SA，衍生图像继续遵循同许可。</p></div></dialog>
  </div>;
}
