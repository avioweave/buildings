// three.js objects: one building (Group), a THREE.LOD of all four levels, and the merged batch path.
import * as THREE from 'three';
import { resolveSpec } from './spec.js';
import { buildBuildingData } from './build.js';
import { getBuildingMaterial, getDecorationMaterials } from './material.js';

/** BufferGeometry from build arrays (or merged arrays). */
export function toGeometry(a) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(a.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(a.normal, 3, true));
  g.setAttribute('uv', new THREE.BufferAttribute(a.uv, 2));
  g.setAttribute('aTint', new THREE.BufferAttribute(a.color, 3, true));
  g.setAttribute('aMat', new THREE.BufferAttribute(a.aMat, 4));
  g.setAttribute('aWin', new THREE.BufferAttribute(a.aWin, 4));
  g.setAttribute('aWin2', new THREE.BufferAttribute(a.aWin2, 4));
  g.setAttribute('aDoor', new THREE.BufferAttribute(a.aDoor, 4));
  g.setAttribute('aWall', new THREE.BufferAttribute(a.aWall, 2));
  g.setIndex(new THREE.BufferAttribute(a.index, 1));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

// ------------------------------------------------------------------ decoration meshes (shared geometries)
let decoGeo = null;
function decoGeometries() {
  if (decoGeo) return decoGeo;
  const bulb = new THREE.IcosahedronGeometry(0.065, 0);
  // wreath: torus + red bow, vertex coloured
  const torus = new THREE.TorusGeometry(0.24, 0.07, 6, 14);
  const bow = new THREE.BoxGeometry(0.16, 0.12, 0.05).translate(0, -0.24, 0.05);
  const wreath = mergeColored([[torus, 0x2f6a2f], [bow, 0xc0202a]]);
  wreath.rotateY(Math.PI / 2);
  const candleBody = new THREE.CylinderGeometry(0.025, 0.025, 0.22, 6).translate(0, 0.11, 0);
  const flame = new THREE.SphereGeometry(0.03, 6, 4).scale(1, 1.6, 1).translate(0, 0.26, 0);
  const candle = mergePlain([candleBody, flame]);
  const prof = [];
  for (let i = 0; i <= 8; i++) { const a = -Math.PI / 2 + (i / 8) * Math.PI; prof.push(new THREE.Vector2(Math.max(0.001, Math.cos(a) * 0.2), 0.16 + Math.sin(a) * 0.15)); }
  const body = new THREE.LatheGeometry(prof, 12);
  const pos = body.attributes.position;
  for (let i = 0; i < pos.count; i++) { // ribs
    const x = pos.getX(i), z = pos.getZ(i); const a = Math.atan2(z, x); const r = 1 + 0.07 * Math.cos(a * 8);
    pos.setX(i, x * r); pos.setZ(i, z * r);
  }
  body.computeVertexNormals();
  const stem = new THREE.CylinderGeometry(0.018, 0.025, 0.07, 5).translate(0, 0.33, 0);
  const pumpkin = mergePlain([body, stem]);
  decoGeo = { bulb, wreath, candle, pumpkin };
  return decoGeo;
}
function mergePlain(list) {
  const geos = list.map((g) => (g.index ? g.toNonIndexed() : g));
  let n = 0; for (const g of geos) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  let o = 0;
  for (const g of geos) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return out;
}
function mergeColored(list) {
  const g = mergePlain(list.map(([geo]) => geo));
  const col = new Float32Array(g.attributes.position.count * 3);
  let o = 0;
  for (const [geo, hex] of list) {
    const c = new THREE.Color(hex);
    const cnt = (geo.index ? geo.index.count : geo.attributes.position.count);
    for (let i = 0; i < cnt; i++) { col[(o + i) * 3] = c.r; col[(o + i) * 3 + 1] = c.g; col[(o + i) * 3 + 2] = c.b; }
    o += cnt;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** InstancedMeshes (or Points at far LODs) for decoration records. */
export function buildDecorations(deco, lod = 0) {
  const group = new THREE.Group();
  group.name = 'decorations';
  if (!deco.length) return group;
  const mats = getDecorationMaterials();
  const G = decoGeometries();
  const byKind = {};
  for (const d of deco) (byKind[d.kind] ||= []).push(d);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
  for (const [kind, list] of Object.entries(byKind)) {
    if (kind === 'bulb' && lod >= 2) {
      const pos = new Float32Array(list.length * 3), col = new Float32Array(list.length * 3);
      list.forEach((d, i) => { pos.set(d.p, i * 3); c.setHex(d.color); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const pts = new THREE.Points(g, mats.points); pts.name = 'deco:bulb-points';
      group.add(pts);
      continue;
    }
    const geo = G[kind];
    const mat = kind === 'bulb' ? mats.bulb : kind === 'wreath' ? mats.wreath : kind === 'candle' ? mats.candle : mats.pumpkin;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    im.name = 'deco:' + kind;
    list.forEach((d, i) => {
      p.set(d.p[0], d.p[1], d.p[2]); q.setFromAxisAngle(up, d.ry || 0); s.setScalar(d.s || 1);
      m4.compose(p, q, s); im.setMatrixAt(i, m4);
      if (kind !== 'wreath') im.setColorAt(i, c.setHex(d.color));
    });
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    group.add(im);
  }
  return group;
}

/**
 * Generate one building. Returns a THREE.Group with:
 *   children[0] = Mesh 'building' (one draw call), plus a 'decorations' group when decorated;
 *   userData: { spec (resolved, data only), lod, triangles, roofTop, warnings }.
 */
export function generateBuilding(input = {}) {
  const spec = resolveSpec(input);
  return buildingFromSpec(spec, spec.lod);
}

export function buildingFromSpec(spec, lod = spec.lod) {
  const data = buildBuildingData(spec, lod);
  const group = new THREE.Group();
  group.name = `building:${spec.type}`;
  const mesh = new THREE.Mesh(toGeometry(data), getBuildingMaterial());
  mesh.name = 'building';
  group.add(mesh);
  if (data.deco.length) group.add(buildDecorations(data.deco, lod));
  group.userData = { spec: publicSpec(spec), lod, triangles: data.triangles, vertices: data.vertices, roofTop: data.roofTop, decorations: data.deco.length, warnings: spec.warnings };
  return group;
}

/** All four LODs in a THREE.LOD (distances in metres for LOD1..3). */
export function generateBuildingLOD(input = {}, distances = [60, 220, 700]) {
  const spec = resolveSpec(input);
  const lod = new THREE.LOD();
  lod.name = `buildingLOD:${spec.type}`;
  for (let l = 0; l < 4; l++) lod.addLevel(buildingFromSpec(spec, l), l === 0 ? 0 : distances[l - 1]);
  lod.userData = { spec: publicSpec(spec) };
  return lod;
}

/** Spec without functions or large arrays, safe to log / JSON.stringify. */
export function publicSpec(s) {
  const { typeInfo, options, era, outer, holes, ...rest } = s;
  return { ...rest, era: era.key, eraLabel: era.label, footprintPoints: outer.length, holes: holes.length };
}

// ------------------------------------------------------------------ batch path

/**
 * Many buildings merged into as few draw calls as possible: one Mesh per chunk (all buildings share one material
 * and one texture array) plus one InstancedMesh per decoration kind.
 * inputs: array of generateBuilding inputs (each may carry its own lod; opts.lod overrides when set).
 * opts: { lod, maxVertices (per chunk, default 4M), onProgress(i, n) }
 * Returns { group, stats: { buildings, triangles, vertices, drawCalls, ms, byLod }, specs? }
 */
export function createBuildingBatch(inputs, opts = {}) {
  const t0 = performance.now();
  const maxV = opts.maxVertices || 4_000_000;
  const group = new THREE.Group();
  group.name = 'building-batch';
  const chunks = [];
  let cur = [];
  let curV = 0;
  const deco = [];
  const stats = { buildings: 0, triangles: 0, vertices: 0, drawCalls: 0, byLod: [0, 0, 0, 0], warnings: 0 };
  inputs.forEach((input, i) => {
    const spec = resolveSpec(opts.lod != null ? { ...input, lod: opts.lod } : input);
    const d = buildBuildingData(spec, spec.lod);
    if (curV + d.vertices > maxV && cur.length) { chunks.push(cur); cur = []; curV = 0; }
    cur.push(d); curV += d.vertices;
    for (const x of d.deco) deco.push({ ...x, lod: spec.lod });
    stats.buildings++; stats.triangles += d.triangles; stats.vertices += d.vertices; stats.byLod[spec.lod]++;
    if (spec.warnings.length) stats.warnings++;
    if (opts.onProgress) opts.onProgress(i + 1, inputs.length);
  });
  if (cur.length) chunks.push(cur);
  const mat = getBuildingMaterial();
  for (const ch of chunks) {
    const mesh = new THREE.Mesh(toGeometry(mergeArrays(ch)), mat);
    mesh.name = 'buildings';
    group.add(mesh);
    stats.drawCalls++;
  }
  const near = deco.filter((d) => d.lod <= 1), far = deco.filter((d) => d.lod >= 2);
  if (near.length) { const g = buildDecorations(near, 0); group.add(g); stats.drawCalls += g.children.length; }
  if (far.length) { const g = buildDecorations(far, 2); group.add(g); stats.drawCalls += g.children.length; }
  stats.decorations = deco.length;
  stats.ms = Math.round(performance.now() - t0);
  group.userData.stats = stats;
  return { group, stats };
}

/** Concatenate build arrays (offsets the index). */
export function mergeArrays(list) {
  let V = 0, I = 0;
  for (const d of list) { V += d.vertices; I += d.index.length; }
  const out = {
    position: new Float32Array(V * 3), normal: new Int8Array(V * 3), uv: new Float32Array(V * 2), color: new Uint8Array(V * 3),
    aMat: new Uint8Array(V * 4), aWin: new Uint16Array(V * 4), aWin2: new Uint8Array(V * 4), aDoor: new Uint16Array(V * 4), aWall: new Uint16Array(V * 2),
    index: new Uint32Array(I), vertices: V, triangles: I / 3,
  };
  let v = 0, ii = 0;
  for (const d of list) {
    out.position.set(d.position, v * 3); out.normal.set(d.normal, v * 3); out.uv.set(d.uv, v * 2); out.color.set(d.color, v * 3);
    out.aMat.set(d.aMat, v * 4); out.aWin.set(d.aWin, v * 4); out.aWin2.set(d.aWin2, v * 4); out.aDoor.set(d.aDoor, v * 4); out.aWall.set(d.aWall, v * 2);
    for (let k = 0; k < d.index.length; k++) out.index[ii + k] = d.index[k] + v;
    v += d.vertices; ii += d.index.length;
  }
  return out;
}
