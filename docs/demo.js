// AvioWeave Buildings demo. window.demo exposes a small API for the headless tests and screenshots.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/RoomEnvironment.js';
import {
  VERSION, CATALOG, TYPE_KEYS, ZONINGS, ROOF_SHAPES, ERAS, eraForYear, generateBuilding, generateBuildingLOD, createBuildingBatch,
  setLighting, getTextures, resolveSpec, publicSpec, makeRng, layoutFromSpec, validateLayout, windowHint,
} from './src/index.js';

const $ = (id) => document.getElementById(id);
const canvas = $('scene');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
} catch (e) { $('scene').hidden = true; document.querySelector('.nogl').hidden = false; throw e; }
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.info.autoReset = false;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, 0.3, 6000);
camera.position.set(24, 14, 26);
const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 4, 0);
controls.enableDamping = false;
controls.maxPolarAngle = Math.PI * 0.495;

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
const sun = new THREE.DirectionalLight(0xfff4e0, 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.12;
scene.add(sun, sun.target);
const hemi = new THREE.HemisphereLight(0xbcd6ff, 0x5a5040, 0.9);
scene.add(hemi);
const groundMat = new THREE.MeshStandardMaterial({ color: 0x6f8a52, roughness: 0.95 });
const ground = new THREE.Mesh(new THREE.PlaneGeometry(8000, 8000), groundMat);
ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; ground.receiveShadow = true;
scene.add(ground);
const roadMat = new THREE.MeshStandardMaterial({ color: 0x3a3c3e, roughness: 0.9 });
const walkMat = new THREE.MeshStandardMaterial({ color: 0xa9a59c, roughness: 0.9 });

const content = new THREE.Group();
scene.add(content);
const labels = [];

// ------------------------------------------------------------------ UI setup
for (const k of ['auto', ...TYPE_KEYS]) { const o = document.createElement('option'); o.value = k; o.textContent = k === 'auto' ? 'Auto (from zoning + size)' : CATALOG[k].label; $('type').append(o); }
for (const z of ['auto', ...ZONINGS]) { const o = document.createElement('option'); o.value = z; o.textContent = z === 'auto' ? 'Auto (type default)' : z; $('zoning').append(o); }
for (const r of ROOF_SHAPES) { const o = document.createElement('option'); o.value = r; o.textContent = r; $('roof').append(o); }
$('roof').value = 'auto';
$('type').value = 'house';

const FOOTPRINTS = {
  rect: () => [[-7, -5], [7, -5], [7, 5], [-7, 5]],
  L: () => [[-8, -6], [8, -6], [8, 1], [-1, 1], [-1, 9], [-8, 9]],
  U: () => [[-12, -7], [12, -7], [12, 7], [6, 7], [6, -1], [-6, -1], [-6, 7], [-12, 7]],
  T: () => [[-10, -6], [10, -6], [10, 1], [3, 1], [3, 9], [-3, 9], [-3, 1], [-10, 1]],
  irregular: () => [[-9, -6], [6, -7.5], [10, 2], [3, 1], [1.5, 8], [-8, 6]],
  courtyard: () => [[[-15, -12], [15, -12], [15, 12], [-15, 12]], [[-6, -4], [6, -4], [6, 4], [-6, 4]]],
  octagon: () => Array.from({ length: 8 }, (_, i) => [6 * Math.cos(i * Math.PI / 4 + Math.PI / 8), 6 * Math.sin(i * Math.PI / 4 + Math.PI / 8)]),
  wide: () => [[-20, -10], [20, -10], [20, 10], [-20, 10]],
};
const rectOf = (L, W) => [[-L / 2, -W / 2], [L / 2, -W / 2], [L / 2, W / 2], [-L / 2, W / 2]];

const state = {
  view: 'single', type: 'house', zoning: 'auto', decade: 1950, footprint: 'rect', height: 0, roof: 'auto', pitch: 0,
  lod: '0', hour: 14, holiday: 'none', nightLights: true, seed: 7, stressCount: 2000, planView: false,
};
function readUI() {
  state.view = $('viewSel').value; state.type = $('type').value; state.zoning = $('zoning').value;
  state.decade = Number($('decade').value); state.footprint = $('footprint').value; state.height = Number($('height').value);
  state.roof = $('roof').value; state.pitch = Number($('pitch').value); state.lod = $('lod').value; state.hour = Number($('hour').value);
  state.holiday = $('holiday').value; state.nightLights = $('nightLights').checked; state.seed = Number($('seed').value) || 0;
  state.planView = $('planViewToggle').checked;
}
function writeUI() {
  $('viewSel').value = state.view; $('type').value = state.type; $('zoning').value = state.zoning; $('decade').value = state.decade;
  $('footprint').value = state.footprint; $('height').value = state.height; $('roof').value = state.roof; $('pitch').value = state.pitch;
  $('lod').value = state.lod; $('hour').value = state.hour; $('holiday').value = state.holiday; $('nightLights').checked = state.nightLights; $('seed').value = state.seed;
  $('planViewToggle').checked = state.planView;
  labelsUI();
}
function decadeLabel(d) { const e = eraForYear(d); return `${d < 1900 ? 'pre-1900' : d + 's'} (${e.label})`; }
function labelsUI() {
  $('decadeOut').textContent = decadeLabel(state.decade);
  $('heightOut').textContent = state.height ? state.height + ' m' : 'auto';
  $('pitchOut').textContent = state.pitch ? state.pitch + '°' : 'auto';
  const h = Math.floor(state.hour), m = Math.round((state.hour - h) * 60);
  $('hourOut').textContent = `${String(h % 24).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function inputFromState(extra = {}) {
  const t = state.type === 'auto' ? null : state.type;
  let fp = state.footprint === 'type' && t ? rectOf(CATALOG[t].size[0], CATALOG[t].size[1]) : (FOOTPRINTS[state.footprint] || FOOTPRINTS.rect)();
  return {
    footprint: fp, type: t, zoning: state.zoning === 'auto' ? undefined : state.zoning, yearBuilt: state.decade + 5,
    height: state.height || undefined, roof: { shape: state.roof, pitchDeg: state.pitch || undefined },
    holiday: state.holiday, nightLights: state.nightLights, seed: state.seed, lod: state.lod === 'auto' ? 0 : Number(state.lod), front: [0.3, 1], decorationRate: state.holiday !== 'none' ? 1 : undefined, ...extra,
  };
}

// ------------------------------------------------------------------ scene building
function clear() {
  content.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  content.clear();
  labels.length = 0;
  $('labels').innerHTML = '';
}
function addLabel(text, pos) {
  const el = document.createElement('span'); el.textContent = text; $('labels').append(el);
  labels.push({ el, pos: pos.clone() });
}
function place(obj, x, z, ry = 0) { obj.position.set(x, 0, z); obj.rotation.y = ry; content.add(obj); return obj; }
function shadowsOn(obj, on = true) { obj.traverse((o) => { if (o.isMesh && !o.isInstancedMesh) { o.castShadow = on; o.receiveShadow = on; } }); }
function road(x, z, L, W, ry = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(L, W), roadMat); m.rotation.set(-Math.PI / 2, 0, ry); m.position.set(x, 0.01, z); m.receiveShadow = true; content.add(m);
}
function walk(x, z, L, W, ry = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(L, 0.15, W), walkMat); m.rotation.y = ry; m.position.set(x, 0.07, z); m.receiveShadow = true; content.add(m);
}

let lastSpec = null;
let stats = {};
function build() {
  clear();
  const t0 = performance.now();
  const v = state.view;
  if (v === 'single') {
    const inp = inputFromState();
    const obj = state.lod === 'auto' ? generateBuildingLOD(inp) : generateBuilding(inp);
    shadowsOn(obj); place(obj, 0, 0);
    lastSpec = obj.userData.spec || obj.levels?.[0]?.object.userData.spec;
    const tris = obj.userData.triangles ?? obj.levels.map((l) => l.object.userData.triangles).join('/');
    stats.building = `${lastSpec.label} · ${lastSpec.eraLabel} · ${lastSpec.roofShape} · ${tris} tris`;
    frame(obj);
  } else if (v === 'lods') {
    const inp = inputFromState();
    const spec = resolveSpec(inp);
    const span = spec.frame.L + 12;
    const tri = [];
    for (let l = 0; l < 4; l++) {
      const o = generateBuilding({ ...inp, lod: l }); shadowsOn(o);
      place(o, (l - 1.5) * span, 0);
      tri.push(o.userData.triangles);
      addLabel(`LOD ${l}: ${o.userData.triangles} tris`, new THREE.Vector3((l - 1.5) * span, spec.H + 2, 0));
    }
    lastSpec = publicSpec(spec);
    stats.building = `${spec.label}: ${tri.join(' / ')} triangles`;
    frameBox(new THREE.Box3(new THREE.Vector3(-2.1 * span, 0, -span / 2), new THREE.Vector3(2.1 * span, spec.H, span / 2)), 0.66, new THREE.Vector3(0.12, 0.42, 1));
  } else if (v === 'eras') {
    const bands = ERAS.map((e) => e.sample);
    const inp = inputFromState();
    const spec0 = resolveSpec(inp);
    const span = spec0.frame.L + 5;
    const cols = Math.ceil(bands.length / 2);
    bands.forEach((y, i) => {
      const r = Math.floor(i / cols), c = i % cols;
      const o = generateBuilding({ ...inp, yearBuilt: y, seed: state.seed }); shadowsOn(o);
      const x = (c - (cols - 1) / 2) * span, z = r * (spec0.frame.W + 12) - 6;
      place(o, x, z);
      addLabel(ERAS[i].label, new THREE.Vector3(x, o.userData.roofTop + 1.5, z));
    });
    lastSpec = publicSpec(spec0);
    stats.building = `${spec0.label}: the same footprint in ${bands.length} style bands`;
    frameBox(new THREE.Box3(new THREE.Vector3(-cols * span / 2, 0, -spec0.frame.W - 6), new THREE.Vector3(cols * span / 2, 8, spec0.frame.W + 12)), 0.62, new THREE.Vector3(0.15, 0.55, 1));
  } else if (v === 'catalog') {
    const keys = TYPE_KEYS;
    const cols = 7, cell = 60;
    keys.forEach((k, i) => {
      const r = Math.floor(i / cols), c = i % cols;
      const T = CATALOG[k];
      const [L, W] = T.size;
      const sc = Math.min(1, 52 / Math.max(L, W));
      const o = generateBuilding({ footprint: rectOf(L * sc, W * sc), type: k, front: [0.3, 1], height: k === 'highrise' ? 48 : undefined, yearBuilt: state.decade + 5, seed: state.seed + i, holiday: state.holiday, nightLights: state.nightLights, lod: Number(state.lod === 'auto' ? 0 : state.lod) });
      shadowsOn(o);
      const x = (c - (cols - 1) / 2) * cell, z = r * cell;
      place(o, x, z);
      addLabel(T.label, new THREE.Vector3(x, Math.min(o.userData.roofTop, 40) + 2, z));
    });
    stats.building = `${keys.length} catalog types`;
    lastSpec = null;
    const rows = Math.ceil(keys.length / cols);
    frameBox(new THREE.Box3(new THREE.Vector3(-cols * cell / 2, 0, -cell / 2), new THREE.Vector3(cols * cell / 2, 20, rows * cell - cell / 2)), 0.62);
  } else if (v === 'holidays') {
    const inp = inputFromState({ front: [0, 1], decorationRate: 1 });
    const spec = resolveSpec(inp);
    const gap = spec.frame.L + 6;
    [['christmas', -gap / 2], ['halloween', gap / 2]].forEach(([h, x]) => {
      const o = generateBuilding({ ...inp, holiday: h }); shadowsOn(o); place(o, x, 0);
      addLabel(h === 'christmas' ? 'Christmas' : 'Halloween', new THREE.Vector3(x, o.userData.roofTop + 1.5, 0));
    });
    lastSpec = publicSpec(spec);
    stats.building = `${spec.label}: Christmas vs Halloween`;
    frameBox(new THREE.Box3(new THREE.Vector3(-gap, 0, -spec.frame.W / 2), new THREE.Vector3(gap, spec.H, spec.frame.W / 2 + 3)), 0.62, new THREE.Vector3(0.15, 0.32, 1));
  } else if (v === 'street') {
    streetBlock();
  } else if (v === 'mainstreet') {
    mainStreet();
  } else if (v === 'stress') {
    stress(state.stressCount || 2000);
  }
  stats.buildMs = Math.round(performance.now() - t0);
  $('specOut').textContent = lastSpec ? JSON.stringify(trimSpec(lastSpec), null, 1) : '';
  applyLighting();
  updatePlanView();
}
function trimSpec(s) {
  const { type, typeSource, zoning, eraLabel, decade, roofShape, pitchDeg, H, E, levels, groundH, upperH, area, footprintMode, features, holiday, decorate, warnings, seed } = s;
  const r = (x) => Math.round(x * 100) / 100;
  return { type, typeSource, zoning, era: eraLabel, decade, roofShape, pitchDeg: r(pitchDeg), height: r(H), eave: r(E), levels, groundH: r(groundH), upperH: r(upperH), area: r(area), footprintMode, features, holiday, decorate, seed, warnings };
}

function frame(obj, k = 1) { frameBox(new THREE.Box3().setFromObject(obj), k); }
function frameBox(box, k = 1, dirIn = null) {
  const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
  const r = Math.max(s.x, s.y * 1.4, s.z) * 0.5 + 2;
  const d = r / Math.tan(camera.fov * Math.PI / 360) * 1.05 * k;
  const dir = (dirIn || new THREE.Vector3(0.78, 0.5, 0.95)).clone().normalize();
  controls.target.copy(c).setY(Math.max(1.5, c.y * 0.7));
  camera.position.copy(controls.target).addScaledVector(dir, d);
  camera.near = Math.max(0.2, d / 400); camera.far = Math.max(2000, d * 12); camera.updateProjectionMatrix();
  controls.update();
}

// a block of mixed buildings along two streets
function streetBlock() {
  const r = makeRng(state.seed * 31 + 5);
  road(0, 0, 260, 10); road(0, 70, 260, 10); road(-80, 35, 10, 80 + 10, 0);
  for (const z of [-7, 7, 63, 77]) walk(0, z, 260, 3);
  const lots = [];
  for (let i = 0; i < 9; i++) lots.push({ x: -60 + i * 18, z: 24, ry: 0, row: 'a' });      // facing street at z=0 (front faces -z)
  for (let i = 0; i < 9; i++) lots.push({ x: -60 + i * 18, z: 46, ry: Math.PI, row: 'b' }); // facing z=70
  for (let i = 0; i < 9; i++) lots.push({ x: -60 + i * 18, z: -22, ry: Math.PI, row: 'c' });
  const kinds = ['house', 'house', 'house', 'duplex', 'house', 'church', 'small_business', 'restaurant', 'house', 'townhouse', 'gas_station', 'house', 'school', 'house', 'apartment', 'house', 'bank', 'house', 'post_office', 'house', 'barn', 'house', 'house', 'fire_station', 'house', 'library', 'house'];
  lots.forEach((lot, i) => {
    const type = kinds[i % kinds.length];
    const T = CATALOG[type];
    let [L, W] = T.size;
    const sc = Math.min(1, 15 / L, 17 / W);
    L *= sc; W *= sc;
    const year = r.pick(ERAS).sample;
    const fpShape = type === 'house' && r.chance(0.35) ? [[-L / 2, -W / 2], [L / 2, -W / 2], [L / 2, W / 6], [L / 8, W / 6], [L / 8, W / 2], [-L / 2, W / 2]] : rectOf(L, W);
    const o = generateBuilding({ footprint: fpShape, type, yearBuilt: year, seed: state.seed * 100 + i, front: [0, -1], holiday: state.holiday, nightLights: state.nightLights, lod: state.lod === 'auto' ? 0 : Number(state.lod) });
    shadowsOn(o);
    place(o, lot.x, lot.z, lot.ry);
  });
  lastSpec = null;
  stats.building = `street block: ${lots.length} buildings`;
  frameBox(new THREE.Box3(new THREE.Vector3(-80, 0, -40), new THREE.Vector3(90, 10, 80)), 0.8);
}

// historic Main Street row (1900s) facing a 2020s strip across the road
function mainStreet() {
  road(0, 0, 240, 12); walk(0, -8, 240, 4); walk(0, 8, 240, 4);
  const r = makeRng(state.seed * 7 + 1);
  let x = -95;
  let n = 0;
  while (x < 95) {
    const w = r.pick([7.5, 8, 9, 10, 12]);
    const year = r.pick([1885, 1895, 1905, 1912, 1920, 1926]);
    const h = r.pick([8.5, 10, 11.5, 13, 9]);
    const o = generateBuilding({ footprint: [[0, 0], [w, 0], [w, 22], [0, 22]], type: 'small_business', yearBuilt: year, height: h, seed: state.seed * 50 + n, frontEdge: 2, holiday: state.holiday, nightLights: state.nightLights, lod: state.lod === 'auto' ? 0 : Number(state.lod) });
    shadowsOn(o);
    place(o, x, -10.0 - 22, 0);
    x += w; n++;
  }
  addLabel('Main Street, 1885-1926', new THREE.Vector3(0, 16, -22));
  // 2020s strip on the other side
  const strip = [
    { type: 'shopping_center', L: 70, W: 22, x: -60 },
    { type: 'gas_station', L: 18, W: 12, x: 0 },
    { type: 'restaurant', L: 18, W: 14, x: 32 },
    { type: 'bank', L: 18, W: 14, x: 58 },
    { type: 'small_business', L: 16, W: 18, x: 84 },
  ];
  strip.forEach((s, i) => {
    const o = generateBuilding({ footprint: rectOf(s.L, s.W), type: s.type, yearBuilt: 2023, seed: state.seed * 70 + i, front: [0, -1], canopy: true, holiday: state.holiday, nightLights: state.nightLights, lod: state.lod === 'auto' ? 0 : Number(state.lod) });
    shadowsOn(o);
    place(o, s.x, 10 + (s.type === 'gas_station' ? 20 : 4) + s.W / 2, 0);
  });
  addLabel('2020s strip', new THREE.Vector3(0, 14, 34));
  lastSpec = null;
  stats.building = 'Main Street 1900s vs 2020s strip';
  frameBox(new THREE.Box3(new THREE.Vector3(-100, 0, -34), new THREE.Vector3(100, 12, 50)), 0.62, new THREE.Vector3(0.25, 0.5, 1));
}

// 2,000 buildings with LOD by distance (or one LOD for all)
function stress(n) {
  const r = makeRng(state.seed + 2000);
  const side = Math.ceil(Math.sqrt(n));
  const pitch = 30;
  const inputs = [];
  const types = ['house', 'house', 'house', 'house', 'duplex', 'townhouse', 'apartment', 'small_business', 'shopping_center', 'warehouse', 'church', 'school', 'barn', 'office', 'restaurant', 'gas_station'];
  const lodOf = (d) => (state.lod !== 'auto' ? Number(state.lod) : d < 140 ? 0 : d < 380 ? 1 : d < 900 ? 2 : 3);
  for (let i = 0; i < n; i++) {
    const gx = i % side, gz = Math.floor(i / side);
    const cx = (gx - side / 2) * pitch, cz = (gz - side / 2) * pitch;
    const type = r.pick(types);
    const big = ['shopping_center', 'warehouse', 'school', 'office'].includes(type);
    const L = big ? r.range(22, 28) : r.range(9, 16), W = big ? r.range(14, 22) : r.range(7, 12);
    const fp = rectOf(L, W).map(([x, z]) => [x + cx, z + cz]);
    inputs.push({ footprint: fp, type, yearBuilt: r.int(1880, 2025), seed: i, holiday: state.holiday, nightLights: state.nightLights, lod: lodOf(Math.hypot(cx, cz)) });
  }
  const { group, stats: st } = createBuildingBatch(inputs);
  content.add(group);
  stats.building = `${st.buildings} buildings · ${st.triangles.toLocaleString()} tris · ${st.drawCalls} draw calls · LODs ${st.byLod.join('/')} · built in ${st.ms} ms`;
  stats.batch = st;
  lastSpec = null;
  controls.target.set(0, 0, 0);
  camera.position.set(260, 210, 300); camera.near = 1; camera.far = 5000; camera.updateProjectionMatrix(); controls.update();
}

// ------------------------------------------------------------------ interior floor-plan view
// Top-down 2D render of the layout-rules room graph (src/layout.js), for building types that
// have layout rules (residential, church). Separate from the 3D scene: the exterior/massing
// generator does not build real interior geometry yet (see README "Interior layout rules").
const ROOM_COLORS = {
  living: '#4a90d9', kitchen: '#d9a24a', hallway: '#8a97a3', bedroom: '#6fb79a', bathroom: '#c77dc7',
  closet: '#b0a070', stairs: '#5a6672', basement: '#45586b', vestibule: '#9aa5ad', nave: '#5a8c5a', accessory: '#aa8f55',
};
function updatePlanView() {
  const el = $('planView');
  if (!state.planView || state.view !== 'single' || !lastSpec) { el.hidden = true; return; }
  const out = layoutFromSpec(lastSpec);
  if (!out) { el.hidden = true; return; }
  el.hidden = false;
  const bounds = lastSpec.frame ? { L: lastSpec.frame.L, W: lastSpec.frame.W } : null;
  drawPlan(el, out, bounds);
}
function drawPlan(canvas, { family, layout }, bounds) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const cw = canvas.clientWidth || 300, ch = canvas.clientHeight || 260;
  canvas.width = cw * dpr; canvas.height = ch * dpr;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cw, ch);
  const floors = [...new Set(layout.rooms.map((r) => r.floor))].sort((a, b) => a - b);
  // Use the building's real footprint (from the spec, not the max room edge) so a room that
  // sticks out past the exterior wall is visible as drawing outside the footprint outline
  // rather than silently rescaling the canvas to fit it.
  const L = bounds?.L ?? Math.max(...layout.rooms.map((r) => r.u1)), W = bounds?.W ?? Math.max(...layout.rooms.map((r) => r.v1));
  const pad = 10, gap = 8, labelH = 16;
  const panelW = (cw - pad * 2 - gap * (floors.length - 1)) / floors.length;
  const scale = Math.min(panelW / L, (ch - pad * 2 - labelH) / W);
  const v = validateLayout(layout, bounds);
  ctx.font = '11px ui-monospace, monospace';
  floors.forEach((floor, fi) => {
    const ox = pad + fi * (panelW + gap), oy = pad + labelH;
    ctx.fillStyle = '#cdd8e0';
    ctx.fillText(floor === 0 ? 'Ground floor' : floor < 0 ? `Basement ${floor}` : `Floor ${floor}`, ox, pad + 10);
    if (bounds && floor >= 0) { ctx.strokeStyle = '#ffd24a'; ctx.lineWidth = 1.5; ctx.strokeRect(ox, oy, L * scale, W * scale); }
    for (const r of layout.rooms.filter((x) => x.floor === floor)) {
      const x = ox + r.u0 * scale, y = oy + r.v0 * scale, w = (r.u1 - r.u0) * scale, h = (r.v1 - r.v0) * scale;
      ctx.fillStyle = ROOM_COLORS[r.kind] || '#777'; ctx.globalAlpha = 0.85; ctx.fillRect(x, y, w, h);
      ctx.globalAlpha = 1; ctx.strokeStyle = '#0f1a24'; ctx.lineWidth = 1; ctx.strokeRect(x, y, w, h);
      if (r.pulpit) { const p = r.pulpit; ctx.strokeStyle = '#2d4a2d'; ctx.lineWidth = 2; ctx.strokeRect(ox + p.u0 * scale, oy + p.v0 * scale, (p.u1 - p.u0) * scale, (p.v1 - p.v0) * scale); }
      if (w > 30 && h > 12) { ctx.fillStyle = '#0f1a24'; ctx.font = `${Math.min(11, h * 0.35)}px ui-monospace, monospace`; ctx.fillText(r.name, x + 3, y + 12); }
    }
    for (const d of layout.doors) {
      if (d.a == null || d.b == null) continue;
      const ra = layout.rooms.find((x) => x.id === d.a), rb = layout.rooms.find((x) => x.id === d.b);
      if (!ra || !rb || ra.floor !== floor || rb.floor !== floor) continue;
      ctx.fillStyle = '#ffe08a'; ctx.beginPath(); ctx.arc(ox + d.u * scale, oy + d.v * scale, 2.5, 0, Math.PI * 2); ctx.fill();
    }
  });
  ctx.fillStyle = v.ok ? '#7fd89a' : '#e08a8a';
  ctx.fillText(`${family} layout: ${layout.rooms.length} rooms, ${v.ok ? 'valid (reachable, no overlaps)' : 'INVALID: ' + v.errors[0]}`, pad, ch - 4);
}

// ------------------------------------------------------------------ lighting by time of day
function applyLighting() {
  const L = setLighting({ hour: state.hour });
  const n = L.night;
  const day = 1 - n;
  const h = state.hour;
  const elev = Math.sin(Math.max(0, Math.min(1, (h - 6) / 13)) * Math.PI);
  const az = (h - 12) / 12 * Math.PI;
  sun.position.set(Math.sin(az) * 120, 20 + elev * 140, Math.cos(az) * 60 + 80);
  sun.intensity = 0.1 + 2.6 * day * Math.max(0.15, elev);
  sun.color.setHSL(0.09, 0.6 * (1 - elev), 0.75 + 0.2 * elev);
  hemi.intensity = 0.22 + 0.33 * day;
  if (n > 0.6) { sun.color.setHex(0x9fb4ff); sun.intensity = 0.35; sun.position.set(-80, 120, 60); }
  hemi.color.setHSL(0.6, 0.5, 0.4 + 0.35 * day);
  scene.environmentIntensity = 0.12 + 0.5 * day;
  const sky = new THREE.Color().setHSL(0.58, 0.55, 0.06 + 0.62 * day);
  const dusk = Math.max(0, 1 - Math.abs(n - 0.5) * 2.2);
  sky.lerp(new THREE.Color(0xd4825a), dusk * 0.5);
  scene.background = sky;
  scene.fog = new THREE.Fog(sky, 400, state.view === 'stress' ? 2600 : 1800);
  groundMat.color.setHex(0x6f8a52).multiplyScalar(0.35 + 0.65 * day);
  renderer.shadowMap.enabled = state.view !== 'stress';
  const span = state.view === 'single' || state.view === 'lods' ? 60 : 140;
  const cam = sun.shadow.camera; cam.left = -span; cam.right = span; cam.top = span; cam.bottom = -span; cam.near = 1; cam.far = 600; cam.updateProjectionMatrix();
  sun.target.position.copy(controls.target);
}

// ------------------------------------------------------------------ render loop
let running = true;
function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) {
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
}
const v3 = new THREE.Vector3();
function updateLabels() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  for (const l of labels) {
    v3.copy(l.pos).project(camera);
    const vis = v3.z < 1 && Math.abs(v3.x) < 1.1 && Math.abs(v3.y) < 1.1;
    l.el.style.display = vis ? '' : 'none';
    l.el.style.left = ((v3.x + 1) / 2 * w) + 'px'; l.el.style.top = ((1 - v3.y) / 2 * h) + 'px';
  }
}
function render() {
  resize();
  renderer.info.reset();
  content.traverse((o) => { if (o.isLOD) o.update(camera); });
  renderer.render(scene, camera);
  updateLabels();
  const i = renderer.info;
  $('stats').textContent = `${stats.building || ''}\ndraw calls ${i.render.calls} · triangles ${i.render.triangles.toLocaleString()}${stats.frameMs ? ` · frame ${stats.frameMs} ms` : ''}`;
}
function loop() { if (running) render(); requestAnimationFrame(loop); }

// ------------------------------------------------------------------ events
for (const id of ['viewSel', 'type', 'zoning', 'decade', 'footprint', 'height', 'roof', 'pitch', 'lod', 'holiday', 'nightLights', 'seed', 'planViewToggle']) {
  $(id).addEventListener('input', () => { readUI(); labelsUI(); build(); });
}
$('hour').addEventListener('input', () => { readUI(); labelsUI(); applyLighting(); });
$('randomize').addEventListener('click', () => { state.seed = Math.floor(Math.random() * 1e6); writeUI(); build(); });
window.addEventListener('resize', resize);

// ------------------------------------------------------------------ test API
window.demo = {
  VERSION, THREE, scene, camera, controls, renderer, types: TYPE_KEYS, eras: ERAS.map((e) => ({ key: e.key, label: e.label, sample: e.sample })),
  set(patch = {}) { Object.assign(state, patch); writeUI(); build(); render(); return this.info(); },
  hour(h) { state.hour = h; writeUI(); applyLighting(); render(); },
  pause() { running = false; }, resume() { running = true; },
  render,
  look(pos, target) { camera.position.set(...pos); controls.target.set(...target); controls.update(); render(); },
  info() { return { state: { ...state }, stats: { ...stats, batch: stats.batch }, spec: lastSpec ? trimSpec(lastSpec) : null, info: { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles } }; },
  /** time n frames (gl.finish via readPixels) and return the mean ms */
  frameTime(n = 20) {
    const gl = renderer.getContext(); const px = new Uint8Array(4);
    render(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const t0 = performance.now();
    for (let i = 0; i < n; i++) { renderer.info.reset(); renderer.render(scene, camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
    const ms = (performance.now() - t0) / n;
    stats.frameMs = ms.toFixed(1);
    render();
    return { ms, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
  },
  gpu() { const gl = renderer.getContext(); const e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); },
  textures: () => { const t = getTextures(); return { size: t.size, layers: t.layers, ms: Math.round(t.ms) }; },
};

const params = new URLSearchParams(location.search);
for (const [k, v] of params) if (k in state) state[k] = typeof state[k] === 'number' ? Number(v) : typeof state[k] === 'boolean' ? v !== '0' && v !== 'false' : v;
writeUI();
build();
requestAnimationFrame(loop);
