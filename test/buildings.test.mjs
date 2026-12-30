// Unit tests: determinism, catalog coverage over awkward footprints, roof height bounds, triangle budgets.
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveSpec, buildBuildingData, CATALOG, TYPE_KEYS, ERAS, resolveEra, eraForYear, decadeOf, fromSimRecord, holidayForDate, litShare, generateTextures, normalizeType, VERSION } from '../src/index.js';
import { analyseFootprint, buildParts, roofPieces, maxRoofHeight } from '../src/roof.js';
import { area, orient } from '../src/polygon.js';
import fs from 'node:fs';

const FP = {
  rect: [[-8, -5], [8, -5], [8, 5], [-8, 5]],
  L: [[0, 0], [20, 0], [20, 8], [8, 8], [8, 16], [0, 16]],
  U: [[-12, -7], [12, -7], [12, 7], [6, 7], [6, -1], [-6, -1], [-6, 7], [-12, 7]],
  concave: [[0, 0], [15, 2], [18, 10], [9, 7], [3, 13]],
  holed: [[[0, 0], [30, 0], [30, 30], [0, 30]], [[10, 10], [20, 10], [20, 20], [10, 20]]],
  triangle: [[0, 0], [14, 0], [5, 9]],
  tiny: [[0, 0], [2.5, 0], [2.5, 2], [0, 2]],
  rotated: [[0, 0], [10, 6], [4, 16], [-6, 10]],
};

const sum = (a) => { let s = 0; for (let i = 0; i < a.length; i++) s = (s * 31 + Math.round(a[i] * 1000)) | 0; return s; };

test('version matches package.json', () => {
  const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url)));
  assert.equal(VERSION, pkg.version);
});

test('deterministic: same input + seed = identical geometry, different seed differs', () => {
  for (const type of ['house', 'church', 'small_business', 'barn', 'park']) {
    const inp = { footprint: FP.L, type, seed: 42, yearBuilt: 1925, holiday: 'christmas', decorationRate: 1 };
    const a = buildBuildingData(resolveSpec(inp), 0), b = buildBuildingData(resolveSpec(structuredClone(inp)), 0);
    assert.equal(a.triangles, b.triangles);
    assert.equal(sum(a.position), sum(b.position));
    assert.equal(sum(a.color), sum(b.color));
    assert.equal(a.deco.length, b.deco.length);
  }
  const x = buildBuildingData(resolveSpec({ footprint: FP.rect, type: 'house', seed: 1 }), 0);
  const y = buildBuildingData(resolveSpec({ footprint: FP.rect, type: 'house', seed: 2 }), 0);
  assert.notEqual(sum(x.position) ^ sum(x.color), sum(y.position) ^ sum(y.color));
});

test('every catalog type builds at every LOD for rectangle, L, U, concave, holed, triangle, tiny and rotated footprints', () => {
  let n = 0;
  for (const type of TYPE_KEYS) for (const [name, fp] of Object.entries(FP)) for (const lod of [0, 1, 2, 3]) {
    const spec = resolveSpec({ footprint: fp, type, seed: 9, yearBuilt: 1960, holiday: 'halloween', decorationRate: 1 });
    const d = buildBuildingData(spec, lod);
    assert.ok(d.triangles > 0 || type === 'park' || type === 'cemetery', `${type}/${name}/LOD${lod} has triangles`);
    for (let i = 0; i < d.position.length; i++) assert.ok(Number.isFinite(d.position[i]), `${type}/${name}/LOD${lod} finite`);
    for (let i = 0; i < d.index.length; i++) assert.ok(d.index[i] < d.vertices);
    n++;
  }
  assert.equal(n, TYPE_KEYS.length * Object.keys(FP).length * 4);
});

test('roof stays within the requested height (walls + roof surfaces, not steeples/masts)', () => {
  for (const type of TYPE_KEYS) {
    if (CATALOG[type].open) continue;
    for (const [name, fp] of Object.entries(FP)) for (const H of [4, 7.5, 12, 30]) {
      const spec = resolveSpec({ footprint: fp, type, seed: 3, height: H, yearBuilt: 1990 });
      const an = analyseFootprint(spec.outer, spec.holes);
      const parts = buildParts(an, { shape: spec.roofShape, E: spec.E, k: spec.k, overhang: spec.overhang, mansardRise: spec.mansardRise, archRise: spec.archRise });
      const top = maxRoofHeight(parts) + (spec.roofShape === 'flat' ? spec.parapet : 0);
      assert.ok(top <= H + 0.02, `${type}/${name} H=${H}: roof top ${top.toFixed(2)} (${spec.roofShape})`);
      assert.ok(spec.E >= 1, `${type}/${name}: eave ${spec.E}`);
    }
  }
});

test('roof pieces cover the footprint without overlaps (L, U, octagon, concave)', () => {
  const oct = orient(Array.from({ length: 8 }, (_, i) => [6 * Math.cos(i * Math.PI / 4), 6 * Math.sin(i * Math.PI / 4)]), true);
  for (const fp of [FP.L, FP.U, oct, FP.concave, FP.rect]) {
    const ring = orient(fp, true);
    const an = analyseFootprint(ring, []);
    for (const shape of ['gable', 'hip', 'gambrel', 'mansard']) {
      const parts = buildParts(an, { shape, E: 5, k: 0.7, overhang: 0 });
      let a = 0; for (const p of roofPieces(parts)) a += area(p.poly);
      // union of part polygons (no overhang) must equal the footprint area for decomposed shapes
      assert.ok(Math.abs(a - area(an.wallRing)) / area(an.wallRing) < 0.03 || an.mode === 'rect', `${shape} ${an.mode}: roof ${a.toFixed(1)} vs ${area(an.wallRing).toFixed(1)}`);
    }
  }
});

test('triangle budgets per LOD', () => {
  // [lod0, lod1, lod2, lod3] maxima on a 16 x 10 m rectangle
  const budget = [12000, 2500, 900, 450];
  const tight = { house: [4000, 600, 80, 60], warehouse: [3000, 600, 120, 60], shopping_center: [6000, 1200, 400, 60] };
  for (const type of TYPE_KEYS) {
    const spec = resolveSpec({ footprint: FP.rect, type, seed: 5, yearBuilt: 1950, holiday: 'none' });
    const tris = [0, 1, 2, 3].map((l) => buildBuildingData(spec, l).triangles);
    const b = tight[type] || budget;
    tris.forEach((t, l) => assert.ok(t <= b[l], `${type} LOD${l}: ${t} > ${b[l]}`));
    assert.ok(tris[3] <= tris[0], `${type}: LOD3 <= LOD0`);
  }
  // plain boxes are tiny at LOD3
  for (const type of ['house', 'warehouse', 'office', 'small_business', 'apartment']) {
    const t = buildBuildingData(resolveSpec({ footprint: FP.rect, type, seed: 5 }), 3).triangles;
    assert.ok(t <= 40, `${type} LOD3 ${t}`);
  }
});

test('era bands by decade', () => {
  assert.equal(ERAS.length, 11);
  assert.equal(decadeOf(1967), 1960);
  assert.equal(eraForYear(1967).key, '1960s');
  assert.equal(eraForYear(1899).key, 'pre1900');
  assert.equal(eraForYear(1905).key, '1900-1929');
  assert.equal(eraForYear(1929).key, '1900-1929');
  assert.equal(eraForYear(1930).key, '1930-1949');
  assert.equal(eraForYear(2024).key, '2020s');
  assert.equal(resolveEra({ era: '1970s' }).key, '1970s');
  assert.equal(resolveEra({ decade: '1980s' }).key, '1980s');
  assert.equal(resolveEra({ decade: 1940 }).key, '1930-1949');
  assert.equal(resolveEra({ yearBuilt: 1955 }).key, '1950s');
  // every band has the tables the generator needs
  for (const e of ERAS) for (const k of ['res', 'com', 'ind']) assert.ok(e[k].walls.length && e[k].wallTints.length, `${e.key}.${k}`);
});

test('year changes materials (1890 vs 2024 house)', () => {
  const a = resolveSpec({ footprint: FP.rect, type: 'house', seed: 11, yearBuilt: 1890 });
  const b = resolveSpec({ footprint: FP.rect, type: 'house', seed: 11, yearBuilt: 2024 });
  assert.notDeepEqual([a.walls, a.window.style, a.window.frame], [b.walls, b.window.style, b.window.frame]);
  assert.ok(a.pitchDeg >= 38);
});

test('unknown type derives from zoning + size; aliases resolve', () => {
  assert.equal(resolveSpec({ footprint: FP.rect, zoning: 'residential', seed: 1 }).type, 'house');
  assert.equal(resolveSpec({ footprint: [[0, 0], [90, 0], [90, 60], [0, 60]], zoning: 'industrial', height: 9, seed: 1 }).type, 'warehouse');
  assert.equal(resolveSpec({ footprint: FP.rect, zoning: 'residential', height: 60, seed: 1 }).type, 'highrise');
  assert.equal(normalizeType('farm'), 'barn');
  assert.equal(normalizeType('Gas Station'), 'gas_station');
  const w = resolveSpec({ footprint: FP.rect, type: 'water_tower', seed: 1 });
  assert.ok(w.warnings.some((s) => /water tower/.test(s)));
});

test('holes force flat roofs and keep courtyard walls', () => {
  const s = resolveSpec({ footprint: FP.holed, type: 'office', seed: 2, roof: { shape: 'hip' } });
  assert.equal(s.roofShape, 'flat');
  assert.equal(s.holes.length, 1);
});

test('decorations: christmas bulbs/wreaths, halloween pumpkins, none when off', () => {
  const x = buildBuildingData(resolveSpec({ footprint: FP.rect, type: 'house', seed: 4, yearBuilt: 1900, holiday: 'christmas', decorationRate: 1 }), 0);
  assert.ok(x.deco.filter((d) => d.kind === 'bulb').length > 20);
  assert.ok(x.deco.some((d) => d.kind === 'wreath'));
  assert.ok(x.deco.some((d) => d.kind === 'candle'), 'historic houses get window candles');
  const h = buildBuildingData(resolveSpec({ footprint: FP.rect, type: 'house', seed: 4, holiday: 'halloween', decorationRate: 1 }), 0);
  assert.ok(h.deco.some((d) => d.kind === 'pumpkin'));
  const n = buildBuildingData(resolveSpec({ footprint: FP.rect, type: 'house', seed: 4 }), 0);
  assert.equal(n.deco.length, 0);
  assert.equal(buildBuildingData(resolveSpec({ footprint: FP.rect, type: 'house', seed: 4, holiday: 'christmas', decorationRate: 1 }), 3).deco.length, 0);
});

test('night schedule: homes lit in the evening, offices by day, schools dark at night', () => {
  assert.ok(litShare(1, 20) > litShare(1, 3));
  assert.ok(litShare(2, 10) > 0.7 && litShare(2, 23) < 0.1);
  assert.ok(litShare(6, 23) < 0.05);
  assert.equal(holidayForDate(new Date(2026, 9, 31)), 'halloween');
  assert.equal(holidayForDate(new Date(2026, 11, 20)), 'christmas');
  assert.equal(holidayForDate(new Date(2026, 6, 4)), 'none');
});

test('sim adapters: v2 and v3 records', () => {
  const v2 = fromSimRecord([210.3, 8.2, 0, [100, 200, 110, 200, 110, 208, 100, 208]]);
  assert.equal(v2.input.height, 8.2);
  assert.equal(v2.input.footprint.length, 4);
  assert.deepEqual(v2.offset, [105, -204]);
  const v3 = fromSimRecord([210.3, 5.1, 0, [0, 0, 12, 0, 12, 9, 0, 9], 1, 2.4, 0, 6, 4.5, 3, 3, 0, -1, 2, 2, 0]);
  assert.equal(v3.input.roof.shape, 'gable');
  assert.equal(v3.input.type, 'house');
  assert.equal(v3.input.yearBuilt, 1895);
  assert.ok(Math.abs(v3.input.height - 7.5) < 1e-9);
  const s = resolveSpec(v3.input);
  assert.ok(Math.abs(s.E - 5.1) < 0.01 && Math.abs(s.H - 7.5) < 0.01);
  assert.equal(fromSimRecord([0, 8, 0, [0, 0, 5, 0, 5, 5]]).input.seed, fromSimRecord([0, 8, 0, [0, 0, 5, 0, 5, 5]]).input.seed);
});

test('procedural textures are deterministic and small to generate', () => {
  const a = generateTextures(32), b = generateTextures(32);
  assert.equal(a.layers, 24);
  assert.equal(sum(a.albedo), sum(b.albedo));
  assert.equal(sum(a.normal), sum(b.normal));
});

test('privacy: specs carry no addresses or names, only parameters', () => {
  const s = resolveSpec({ footprint: FP.rect, type: 'house', seed: 1, address: '123 Main St', name: 'Smith' });
  const json = JSON.stringify({ ...s, typeInfo: undefined, options: undefined });
  assert.ok(!/Main St|Smith/.test(json));
});

test('security/emergency/civic types render distinguishing features, not a blank box', () => {
  const fpFor = (type) => { const [l, w] = CATALOG[type].size; return [[-l / 2, -w / 2], [l / 2, -w / 2], [l / 2, w / 2], [-l / 2, w / 2]]; };
  const box = (type, opts = {}) => buildBuildingData(resolveSpec({ footprint: fpFor(type), type, seed: 7, yearBuilt: 2005, ...opts }), 0);

  // fire_station: apparatus bay ground mode + hose tower (already shipped; confirm it still renders both)
  {
    const spec = resolveSpec({ footprint: fpFor('fire_station'), type: 'fire_station', seed: 7, yearBuilt: 2005 });
    assert.equal(CATALOG.fire_station.groundFront, 'apparatus', 'fire station front wall uses the apparatus-bay ground mode');
    const d = buildBuildingData(spec, 0);
    assert.ok(d.roofTop > spec.H + 1, 'hose tower rises above the main roof');
    assert.ok(d.triangles > 200, 'fire station has real geometry, not a blank box');
  }

  // police: entry canopy + flagpole (already shipped; confirm features list and non-trivial geometry)
  {
    const d = box('police');
    assert.deepEqual(CATALOG.police.features, ['entryCanopy', 'flagpole', 'roofMech']);
    assert.ok(d.triangles > 150);
  }

  // hospital: flat roof always gets a penthouse, so roofTop must exceed the requested height
  {
    const spec = resolveSpec({ footprint: fpFor('hospital'), type: 'hospital', seed: 7, yearBuilt: 2005 });
    const d = buildBuildingData(spec, 0);
    assert.ok(d.roofTop > spec.H + 1, 'hospital penthouse/helipad rise above the main roof');
  }

  // jail / prison: narrow slit windows, perimeter fence + watchtower (new)
  for (const type of ['jail', 'prison']) {
    const spec = resolveSpec({ footprint: fpFor(type), type, seed: 7, yearBuilt: 2005 });
    assert.ok(spec.window.ww < 0.7, `${type} windows are narrow security slits, not a normal grid`);
    const d = buildBuildingData(spec, 0);
    assert.ok(d.roofTop > spec.H + 1, `${type} watchtower rises above the main roof`);
    const plain = buildBuildingData({ ...spec, features: [] }, 0);
    assert.ok(d.triangles > plain.triangles, `${type} fence/tower add real geometry beyond the box`);
  }
  assert.ok(CATALOG.prison.size[0] > CATALOG.jail.size[0], 'prison is the larger tier of jail, not a smaller copy');

  // gatehouse: tiny scale, ticket window + boom gate, distinct from every other type
  {
    const spec = resolveSpec({ footprint: fpFor('gatehouse'), type: 'gatehouse', seed: 7, yearBuilt: 2015 });
    const d = buildBuildingData(spec, 0);
    const plain = buildBuildingData({ ...spec, features: [] }, 0);
    assert.ok(d.triangles > plain.triangles, 'gatehouse window + boom gate add geometry beyond a blank booth');
    assert.ok(spec.area < 20, 'gatehouse footprint is much smaller than the other new types');
  }
});

test('README lists every catalog type and every style band', () => {
  const readme = fs.readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  for (const k of TYPE_KEYS) assert.ok(readme.includes('`' + k + '`'), `README row for ${k}`);
  for (const e of ERAS) assert.ok(readme.includes('`' + e.key + '`'), `README band ${e.key}`);
});
