import * as THREE from 'three';
import { MercatorCoordinate, type CustomLayerInterface, type Map as MapGL } from 'maplibre-gl';
import type { Place } from './types';

// 原创教学概化模型：表达建筑类型和代表色，不作为测绘或实景扫描成果。
function modelFor(place: Place) {
  const group = new THREE.Group();
  const materials = new Map<string, THREE.MeshStandardMaterial>();
  const material = (color: string) => {
    if (!materials.has(color)) materials.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.85 }));
    return materials.get(color)!;
  };
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: string) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material(color)); mesh.position.set(x, y + h / 2, z); group.add(mesh); return mesh;
  };
  const roof = (w: number, y: number, x = 0, z = 0, color = '#565e56', sides = 4) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.1, w * 0.72, w * 0.28, sides), material(color));
    mesh.rotation.y = Math.PI / 4; mesh.position.set(x, y, z); group.add(mesh);
  };
  const hall = (x: number, z: number, w: number, y: number, color: string) => {
    box(w, 10, w * 0.7, x, y, z, '#e9dec6');
    for (const dx of [-0.36, 0.36]) for (const dz of [-0.22, 0.22]) box(1.5, 11, 1.5, x + dx * w, y, z + dz * w, '#923e31');
    roof(w * 1.15, y + 12, x, z, color);
  };
  if (place.model === 'mausoleum') {
    for (let i = 0; i < 12; i++) box(24, 0.7, 3.5, 0, i * 0.7, 52 - i * 3.5, '#d9d5c9');
    box(40, 9, 32, 0, 0, 0, '#e4ddd0'); hall(0, 0, 34, 9, '#3e728a');
    roof(22, 26, 0, 0, '#34627d');
  } else if (place.model === 'pagoda') {
    const tiers = place.name.includes('天宁') ? 13 : 7;
    for (let i = 0; i < tiers; i++) { const w = 24 - i * 1.15; box(w * 0.72, 7, w * 0.72, 0, i * 8, 0, '#ba9770'); roof(w, i * 8 + 7, 0, 0, '#695746', 8); }
    roof(4, tiers * 8 + 4, 0, 0, '#ad8847', 8);
  } else if (place.model === 'garden' || place.model === 'oldtown') {
    for (let i = 0; i < 4; i++) hall((i % 2) * 35 - 18, Math.floor(i / 2) * 32 - 16, 20, 0, '#505b55');
    box(70, 3, 2, 0, 0, -34, '#eee4cf'); box(2, 3, 70, -35, 0, 0, '#eee4cf');
  } else if (place.model === 'bridge') {
    box(90, 3, 13, 0, 6, 0, '#c7b99f');
    for (const x of [-32,-16,0,16,32]) { box(3, 7, 10, x, 0, 0, '#cec5b5'); hall(x, 0, x === 0 ? 19 : 14, 9, '#b99549'); }
  } else if (place.model === 'buddha') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(17, 21, 7, 24), material('#c0a678')); base.position.y = 3.5; group.add(base);
    const body = new THREE.Mesh(new THREE.ConeGeometry(15, 55, 24), material('#b89958')); body.position.y = 35; group.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(7.5, 20, 16), material('#b89958')); head.position.y = 66; group.add(head);
    box(4, 28, 4, 12, 30, 0, '#b89958');
  } else if (['memorial', 'palace'].includes(place.model)) {
    box(50, 5, 40, 0, 0, 0, '#dad7cc'); hall(0, 0, 38, 5, place.model === 'memorial' ? '#758b93' : '#65594d');
  } else return null; // 自然景观由真实地形表达，不补造模型。
  return group;
}

export function landmarkLayer(place: Place): CustomLayerInterface | null {
  const model = modelFor(place);
  if (!model) return null;
  let renderer: THREE.WebGLRenderer, map: MapGL;
  const camera = new THREE.Camera(), scene = new THREE.Scene();
  scene.add(model, new THREE.AmbientLight(0xffffff, 2));
  const light = new THREE.DirectionalLight(0xfff7e7, 3); light.position.set(-50, 100, 60); scene.add(light);
  return {
    id: 'selected-landmark', type: 'custom', renderingMode: '3d',
    onAdd(mapInstance, gl) { map = mapInstance; renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl as WebGL2RenderingContext, antialias: true }); renderer.autoClear = false; },
    render(_gl, args) {
      if (map.getZoom() < 14) return;
      const altitude = map.queryTerrainElevation(place.coordinates) || 0;
      const coord = MercatorCoordinate.fromLngLat(place.coordinates, altitude);
      const scale = coord.meterInMercatorCoordinateUnits();
      const transform = new THREE.Matrix4().makeTranslation(coord.x, coord.y, coord.z).scale(new THREE.Vector3(scale, -scale, scale)).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
      camera.projectionMatrix = new THREE.Matrix4().fromArray(args.defaultProjectionData.mainMatrix).multiply(transform);
      renderer.resetState(); renderer.render(scene, camera); renderer.resetState();
    },
    onRemove() { model.traverse(object => { if (object instanceof THREE.Mesh) { object.geometry.dispose(); const mats = Array.isArray(object.material) ? object.material : [object.material]; mats.forEach(m => m.dispose()); } }); renderer?.dispose(); }
  };
}
