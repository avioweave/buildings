// resolveSpec: turn loose input into a complete, deterministic building description (pure data).
import { cleanRing, orient, area, obb, signedArea, dist, selfIntersects, convexHull } from './polygon.js';
import { makeRng, mixSeed, hashString } from './rng.js';
import { CATALOG, PROFILE, normalizeType, normalizeZoning, deriveType, NOT_HERE } from './catalog.js';
import { resolveEra, decadeOf, L, WIN, MUNTIN, GROUND, FRAME } from './eras.js';
import { analyseFootprint, buildParts, maxRoofHeight, ROOF_SHAPES, PITCHED } from './roof.js';

const D2R = Math.PI / 180;
export const HOLIDAYS = ['none', 'christmas', 'halloween'];
const MEMBRANE_TINTS = [0xbdbeb9, 0x9a9b96, 0xd8d8d2, 0x7a7b76, 0xa8a49a];
const STONE_TINTS = [0xc8bfae, 0xb5ab98, 0xa89f90, 0xd6cfc0, 0x9c9488];
const CONCRETE_TINTS = [0xc9c6bf, 0xd6d3cc, 0xb8b5ae, 0xe0ddd5];
const DOOR_ACCENTS = [0x7a1f1f, 0x1f2f4a, 0x1d1f21, 0x2a4a35, 0x6b4a2e, 0xf2f0ea, 0x8a6a2a, 0x3b5a6b];

function pickWeighted(rng, pairs) { return rng.weighted(pairs); }

/** Normalise a footprint (array of [x, z] or {x, z}); returns { outer, holes, warnings }. */
export function normalizeFootprint(footprint, holesIn = []) {
  const warnings = [];
  const toPts = (r) => (r || []).map((p) => (Array.isArray(p) ? [p[0], p[1]] : [p.x, p.z ?? p.y]));
  let rings = [];
  if (Array.isArray(footprint) && footprint.length && Array.isArray(footprint[0]) && Array.isArray(footprint[0][0])) {
    rings = footprint.map(toPts);            // [outer, hole, hole...]
  } else rings = [toPts(footprint)];
  for (const h of holesIn || []) rings.push(toPts(h));
  let outer = cleanRing(rings[0] || []);
  if (outer.length < 3 || area(outer) < 1) {
    warnings.push('footprint too small or invalid; using a 6 x 6 m square');
    outer = [[-3, -3], [3, -3], [3, 3], [-3, 3]];
  }
  if (selfIntersects(outer)) {
    warnings.push('self-intersecting footprint; using its convex hull');
    outer = convexHull(outer);
  }
  outer = orient(outer, true);
  const holes = [];
  for (const h of rings.slice(1)) {
    let r = cleanRing(h);
    if (r.length < 3 || area(r) < 2) continue;
    if (selfIntersects(r)) continue;
    holes.push(orient(r, false));
  }
  return { outer, holes, warnings };
}

/**
 * Resolve input into a full spec. See README "Input" for every field.
 */
export function resolveSpec(input = {}) {
  const warnings = [];
  const fp = normalizeFootprint(input.footprint || [[-5, -4], [5, -4], [5, 4], [-5, 4]], input.holes);
  warnings.push(...fp.warnings);
  const { outer, holes } = fp;
  const fa = area(outer) - holes.reduce((s, h) => s + area(h), 0);
  const seed = input.seed == null
    ? mixSeed(...outer.flat().map((v) => Math.round(v * 10)))
    : (typeof input.seed === 'number' ? (input.seed >>> 0) : hashString(input.seed));
  const R = (tag) => makeRng(mixSeed(seed, tag));

  // ---- type and zoning
  let zoning = normalizeZoning(input.zoning);
  if (input.zoning && !zoning) warnings.push(`unknown zoning "${input.zoning}"`);
  let type = normalizeType(input.type);
  let typeSource = 'given';
  if (input.type && !type) {
    const k = String(input.type).toLowerCase().replace(/[\s-]+/g, '_');
    warnings.push(NOT_HERE[k] ? `type "${input.type}": ${NOT_HERE[k]}; derived from zoning instead` : `unknown type "${input.type}"; derived from zoning`);
  }
  const heightIn = Number.isFinite(Number(input.height)) && Number(input.height) > 0 ? Number(input.height) : null;
  if (!type) { type = deriveType({ zoning, area: fa, height: heightIn, rng: R('type') }); typeSource = 'derived'; }
  const T = CATALOG[type];
  zoning = zoning || T.zoning;

  // ---- era
  let era = resolveEra({ era: input.era, decade: input.decade, yearBuilt: input.yearBuilt });
  const eraGiven = input.era != null || input.decade != null || input.yearBuilt != null;
  if (!eraGiven && T.eraFloor) era = resolveEra({ yearBuilt: T.eraFloor + 20 });
  const yearBuilt = Number.isFinite(Number(input.yearBuilt)) ? Number(input.yearBuilt) : era.sample;
  const cat = T.category;
  const eraTable = cat === 'res' ? era.res : (cat === 'ind' || cat === 'agr') ? era.ind : era.com;
  const historic = era.to < 1950;

  // ---- floors / heights
  const fl = { ...T.floors };
  if (cat === 'res' && historic) { fl.g += 0.35; fl.u += 0.35; }
  let levels = Number.isFinite(Number(input.levels)) && Number(input.levels) > 0 ? Math.round(Number(input.levels)) : null;

  // ---- roof shape
  const shapeIn = input.roof && input.roof.shape ? String(input.roof.shape).toLowerCase() : 'auto';
  if (!ROOF_SHAPES.includes(shapeIn)) warnings.push(`unknown roof shape "${shapeIn}"; using auto`);
  let shape = ROOF_SHAPES.includes(shapeIn) ? shapeIn : 'auto';
  const rr = R('roof');
  const an0 = analyseFootprint(outer, holes, { ridgeDeg: input.roof && input.roof.ridgeDir != null ? Number(input.roof.ridgeDir) : null });
  if (shape === 'auto') {
    const choices = T.roof || (cat === 'res' ? era.res.roofShapes : [['flat', 1]]);
    shape = pickWeighted(rr, choices);
    if (cat === 'res' && T.roof && rr.next() < 0.5 && !['townhouse', 'apartment'].includes(type)) shape = pickWeighted(rr, era.res.roofShapes);
    if (type === 'apartment' && era.from >= 1950 && era.from < 1990 && rr.next() < 0.5) shape = 'flat';
    if (an0.mode === 'concave' && cat !== 'res' && !T.open) shape = 'flat';
    if (fa > 2500 && cat === 'res' && type !== 'apartment') shape = 'hip';
  }
  if (an0.mode === 'holes' && PITCHED.includes(shape)) { warnings.push('footprint has holes: roof drawn flat'); shape = 'flat'; }
  if (shape === 'arched' && an0.mode !== 'rect') { warnings.push('arched roof needs a rectangular footprint: using gable'); shape = 'gable'; }
  if (shape === 'sawtooth' && an0.mode !== 'rect') shape = 'flat';

  let pitchDeg = input.roof && Number.isFinite(Number(input.roof.pitchDeg)) ? Number(input.roof.pitchDeg) : null;
  if (pitchDeg == null) {
    const range = T.pitch || (cat === 'res' ? era.res.pitch : [18, 26]);
    pitchDeg = rr.range(range[0], range[1]);
    if (shape === 'shed') pitchDeg = Math.min(pitchDeg, 18);
  }
  pitchDeg = Math.max(3, Math.min(70, pitchDeg));
  let k = Math.tan(pitchDeg * D2R);
  const parapet = shape === 'flat' && !T.open ? (T.parapet != null ? T.parapet : (cat === 'res' ? 0.3 : 0.6)) : 0;
  let overhang = T.overhang != null ? T.overhang : (cat === 'res' ? era.res.overhang : cat === 'agr' ? 0.35 : 0.3);
  if (shape === 'flat' || shape === 'mansard') overhang = shape === 'mansard' ? 0.15 : 0;

  // ---- eave and total height
  const minE = Math.max(2.3, Math.min(fl.g, 3.0));
  let H = heightIn;
  const eaveIn = Number.isFinite(Number(input.eaveHeight)) && Number(input.eaveHeight) > 0 ? Number(input.eaveHeight) : null;
  if (!levels && !H && !eaveIn) {
    const rl = R('levels');
    if (cat === 'res') levels = type === 'apartment' ? rl.int(3, 4) : type === 'shed' ? 1 : (rl.chance(historic ? 0.7 : era.from >= 1950 && era.from < 1980 ? 0.3 : 0.55) ? 2 : 1);
    else if (type === 'highrise') levels = rl.int(14, 26);
    else if (type === 'office' || type === 'hotel' || type === 'hospital') levels = rl.int(3, 6);
    else if (type === 'college' || type === 'courthouse') levels = rl.int(2, 3);
    else levels = 1;
    if (type === 'small_business' && historic) levels = rl.int(2, 3);
  }
  const wallForLevels = (n) => fl.g + fl.u * Math.max(0, n - 1) + (fl.u ? 0.3 : 0);
  let E;
  let mansardRise = Math.min(3.2, Math.max(1.6, (fl.u || 3) * 0.95));
  let archRise = Math.min(an0.frame.W / 2 * 0.85, Math.max(1, k * an0.frame.W / 2 * 1.4));
  const archRiseFor = () => archRise;
  const fixedRise = () => shape === 'mansard' || shape === 'arched';
  const roofRiseFor = (EE, kk) => {
    if (!PITCHED.includes(shape)) return 0;
    const parts = buildParts(an0, { shape, E: EE, k: kk, overhang: 0, mansardRise, archRise: shape === 'arched' ? archRiseFor(an0.frame.W / 2) : null });
    return maxRoofHeight(parts) - EE;
  };
  if (eaveIn) {
    E = eaveIn;
    if (H && H > E + 0.3 && PITCHED.includes(shape) && shape !== 'mansard') {
      const r1 = roofRiseFor(0, 1);
      if (r1 > 0) k = Math.min(Math.tan(65 * D2R), (H - E) / r1);
    }
    if (H && H <= E + 0.3 && PITCHED.includes(shape)) shape = 'flat';
  } else if (H) {
    let rise = roofRiseFor(0, k);
    if (shape === 'flat' || !PITCHED.includes(shape)) rise = 0;
    E = H - rise - (shape === 'flat' ? parapet : 0);
    if (PITCHED.includes(shape) && E < minE) {
      const avail = H - minE;
      if (fixedRise() && avail >= 0.8) {
        if (shape === 'mansard') mansardRise = Math.min(mansardRise, avail); else archRise = Math.min(archRise, avail);
        E = H - Math.min(rise, avail);
      } else if (avail < 0.8) {
        if (avail < 0.8) { warnings.push('too low for a pitched roof at this width: drawn flat'); shape = 'flat'; overhang = 0; }
        E = shape === 'flat' ? H - parapet : minE;
      } else {
        const r1 = roofRiseFor(0, 1);
        k = avail / r1;
        if (k < Math.tan(6 * D2R)) { shape = 'flat'; overhang = 0; E = H; } else E = minE;
      }
    }
  } else {
    E = wallForLevels(levels);
    H = E + roofRiseFor(0, k) + (shape === 'flat' ? parapet : 0);
  }
  if (H && PITCHED.includes(shape) && !eaveIn) E = H - roofRiseFor(0, k);
  if (!H) H = E + roofRiseFor(0, k) + (shape === 'flat' ? parapet : 0);
  E = Math.max(1, E);
  pitchDeg = Math.atan(k) / D2R;

  if (!levels) {
    levels = fl.u ? Math.max(1, Math.min(fl.max, 1 + Math.floor((E - fl.g - 0.2) / fl.u + 0.35))) : 1;
  } else levels = Math.max(1, Math.min(levels, fl.u ? 200 : 1));
  let groundH = fl.g, upperH = fl.u || fl.g;
  if (levels === 1) groundH = Math.min(fl.g, E - 0.2) > 2 ? Math.min(Math.max(fl.g, 2.4), E - 0.25) : Math.max(2, E - 0.2);
  else {
    groundH = Math.min(fl.g, E * 0.45);
    upperH = (E - groundH - 0.3) / (levels - 1);
    if (upperH < 2.5) { levels = Math.max(1, 1 + Math.floor((E - groundH - 0.3) / 2.6)); upperH = levels > 1 ? (E - groundH - 0.3) / (levels - 1) : upperH; }
  }

  // ---- materials
  const rm = R('materials');
  let wallLayer = input.wallMaterial != null && L[input.wallMaterial] != null ? L[input.wallMaterial] : pickWeighted(rm, T.walls || eraTable.walls);
  if (type === 'shed' && rm.next() < 0.5) wallLayer = rm.pick([L.vinyl, L.wood, L.metalPanel, L.clapboard]);
  let wallTint;
  if (T.wallTints) wallTint = rm.pick(T.wallTints);
  else if (wallLayer === L.brick) wallTint = rm.pick((eraTable.brickTints || eraTable.wallTints));
  else if (wallLayer === L.stone) wallTint = rm.pick(STONE_TINTS);
  else if (wallLayer === L.concrete || wallLayer === L.cmu) wallTint = rm.pick(CONCRETE_TINTS);
  else wallTint = rm.pick(eraTable.wallTints);
  if (Number.isFinite(input.wallColor)) wallTint = input.wallColor;
  const pitched = PITCHED.includes(shape);
  let roofLayer, roofTint;
  if (!pitched) { roofLayer = L.membrane; roofTint = rm.pick(MEMBRANE_TINTS); }
  else {
    roofLayer = pickWeighted(rm, T.roofs || (cat === 'res' ? era.res.roofs : (historic ? era.res.roofs : [[L.standingSeam, 2], [L.asphaltShingle, 2]])));
    const tints = roofLayer === L.slate ? [0x4a4f57, 0x565a60, 0x3f444b] : roofLayer === L.clayTile ? [0xa8553a, 0xb86a48, 0x9a4a30] : (cat === 'res' ? era.res.roofTints : [0x3b3c3e, 0x5d6266, 0x2c2f33, 0x7a2e26]);
    roofTint = rm.pick(tints);
  }
  if (Number.isFinite(input.roofColor)) roofTint = input.roofColor;

  // windows
  const rw = R('windows');
  let winStyle = T.win != null ? T.win : eraTable.win;
  if (cat === 'res' && (type === 'apartment') && era.from >= 1950 && winStyle === WIN.picture) winStyle = WIN.punched;
  if ((type === 'highrise' || type === 'office') && era.to < 1950) winStyle = WIN.tall;
  if ((type === 'highrise' || type === 'office') && era.from >= 1950) winStyle = rw.chance(0.75) ? WIN.curtain : WIN.ribbon;
  if (type === 'hospital' && era.from >= 1990) winStyle = WIN.curtain;
  if (type === 'school' && era.to < 1950) winStyle = WIN.tall;
  if (type === 'church') winStyle = WIN.tall;
  if (['hangar', 'warehouse'].includes(type)) winStyle = WIN.ribbon;
  const muntin = T.muntin != null ? T.muntin : pickWeighted(rw, eraTable.muntin || [[MUNTIN.none, 1]]);
  let frame = rw.pick(eraTable.frames || [FRAME.white]);
  const accent = rw.pick(DOOR_ACCENTS);
  const floorRef = levels > 1 ? upperH : groundH;
  let ww, wh, wpitch;
  switch (winStyle) {
    case WIN.tall: ww = type === 'church' ? 1.2 : 0.9; wh = type === 'church' ? Math.min(groundH - 1.6, 4.6) : Math.min(floorRef * 0.62, 2.1); wpitch = type === 'church' ? 3.4 : 2.5; break;
    case WIN.picture: ww = 1.7; wh = 1.35; wpitch = 3.7; break;
    case WIN.ribbon: ww = 1.4; wh = type === 'hangar' || type === 'warehouse' ? 0.9 : Math.min(floorRef * 0.42, 1.6); wpitch = 1.5; break;
    case WIN.curtain: ww = 1.45; wh = floorRef - 0.9; wpitch = 1.5; break;
    case WIN.modern: ww = 1.3; wh = Math.min(floorRef * 0.66, 2.05); wpitch = 3.1; break;
    default: ww = 0.95; wh = Math.min(floorRef * 0.5, 1.45); wpitch = cat === 'res' ? 3.0 : 2.8;
  }
  if (cat !== 'res' && winStyle === WIN.punched) { ww = 1.2; wh = Math.min(floorRef * 0.55, 1.9); }
  if (type === 'jail' || type === 'prison') { ww = 0.5; wh = 1.3; wpitch = Math.max(1.6, wpitch * 0.55); } // narrow security slits, not a normal punched grid
  let groundStyle = T.ground != null ? T.ground : GROUND.same;
  if (zoning === 'mixed' && cat === 'com') groundStyle = GROUND.storefront;
  const storefront = eraTable.storefront || 'modern';

  // ---- front edge (door wall)
  const frontEdge = chooseFrontEdge(outer, input, T, an0.frame, R('front'));

  // ---- features
  const rf = R('features');
  const resT = era.res;
  const has = new Set(T.features);
  const feat = {
    chimney: has.has('chimney') && rf.chance(cat === 'res' ? resT.chimney : 0.7) && pitched,
    porch: has.has('porch') && rf.chance(resT.porch),
    shutters: has.has('shutters') && rf.chance(resT.shutters) && [WIN.punched, WIN.tall].includes(winStyle) && [L.clapboard, L.brick, L.vinyl, L.fiberCement].includes(wallLayer),
    garage: has.has('garage') && fa > 95 && rf.chance(resT.garage),
    cornice: has.has('cornice') && (historic || rf.chance(eraTable.cornice || 0)),
    silo: has.has('silo') && (input.silo != null ? !!input.silo : rf.chance(0.5)),
    mast: has.has('mast') && (input.mast != null ? !!input.mast : true),
    canopy: has.has('fuelCanopy') && (input.canopy != null ? !!input.canopy : true),
    awning: has.has('awning') && rf.chance(historic ? 0.85 : 0.5),
    portico: has.has('portico') && (era.to < 1960 || rf.chance(0.35)),
    driveThru: has.has('driveThru') && era.from >= 1960,
  };
  const list = T.features.filter((f) => feat[f] !== false);

  // ---- holiday and lights
  let holiday = input.holiday ?? input.season ?? 'none';
  if (!HOLIDAYS.includes(holiday)) holiday = 'none';
  const rd = R('decor');
  const rate = Number.isFinite(input.decorationRate) ? input.decorationRate
    : holiday === 'christmas' ? ({ res: 0.7, com: 0.5, ins: 0.5, ind: 0.12, agr: 0.35, open: 0.6 })[cat]
      : holiday === 'halloween' ? ({ res: 0.5, com: 0.25, ins: 0.08, ind: 0.03, agr: 0.3, open: 0.1 })[cat] : 0;
  const decorate = holiday !== 'none' && rd.next() < rate;
  const lightScheme = rd.weighted([['warm', 4], ['multi', 4.5], ['cool', 1.5]]);
  const nightLights = input.nightLights !== false;
  const profile = nightLights ? T.profile : PROFILE.none;

  const lod = [0, 1, 2, 3].includes(Number(input.lod)) ? Number(input.lod) : 0;
  const baseY = Number.isFinite(Number(input.baseY)) ? Number(input.baseY) : 0;

  return {
    seed, type, typeSource, typeInfo: T, label: T.label, zoning, category: cat, era, eraKey: era.key, decade: decadeOf(yearBuilt), yearBuilt,
    historic, outer, holes, area: fa, frame: an0.frame, footprintMode: an0.mode, baseY, sink: Number.isFinite(input.sink) ? input.sink : 0.6,
    H, E, roofShape: shape, pitchDeg, k, overhang, parapet, mansardRise, archRise: shape === 'arched' ? archRise : null,
    levels, groundH, upperH,
    walls: { layer: wallLayer, tint: wallTint }, roof: { layer: roofLayer, tint: roofTint },
    trimTint: wallLayer === L.brick || wallLayer === L.stone ? (historic ? 0xe9e2d0 : 0xd8d2c4) : (era.key === '2020s' || era.key === '2010s') && frame === FRAME.black ? 0x2b2d2f : 0xf2f0ea,
    window: { style: winStyle, muntin, frame, ww, wh, pitch: wpitch }, groundStyle, storefront, accent,
    frontEdge, features: list, featureFlags: feat, profile, nightLights,
    holiday, decorate, lightScheme, lod, glassTint: eraTable.glassTint || 0x1a2630,
    ridgeDir: input.roof && input.roof.ridgeDir != null ? Number(input.roof.ridgeDir) : null,
    options: { canopy: feat.canopy, silo: feat.silo, mast: feat.mast, groundAt: typeof input.groundAt === 'function' ? input.groundAt : null },
    warnings,
  };
}

/** Front (door) edge index on the outer ring: from input.frontEdge (index into the input ring) or derived. */
function chooseFrontEdge(outer, input, T, frame, rng) {
  const n = outer.length;
  const mid = (i) => [(outer[i][0] + outer[(i + 1) % n][0]) / 2, (outer[i][1] + outer[(i + 1) % n][1]) / 2];
  if (Number.isInteger(input.frontEdge) && Array.isArray(input.footprint)) {
    const ring = input.footprint;
    const i = ((input.frontEdge % ring.length) + ring.length) % ring.length;
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let best = 0, bd = Infinity;
    for (let j = 0; j < n; j++) { const d = dist(mid(j), m); if (d < bd) { bd = d; best = j; } }
    return best;
  }
  if (input.front && Array.isArray(input.front)) {
    // a direction [dx, dz] the front should face
    let best = 0, bs = -Infinity;
    for (let j = 0; j < n; j++) {
      const a = outer[j], b = outer[(j + 1) % n];
      const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
      let s = (dz * input.front[0] - dx * input.front[1]) / (l || 1) * Math.min(1, l / 4);
      if (T.frontEnd) s -= 2 * Math.abs((dx * frame.ux + dz * frame.uz) / (l || 1)); // gable-end types: prefer short ends
      if (s > bs) { bs = s; best = j; }
    }
    return best;
  }
  // longest edge (or the longest edge across the frame's long axis for gable-end types)
  let best = 0, bl = -1;
  for (let j = 0; j < n; j++) {
    const a = outer[j], b = outer[(j + 1) % n];
    let l = dist(a, b);
    if (T.frontEnd) {
      const dx = (b[0] - a[0]) / (l || 1), dz = (b[1] - a[1]) / (l || 1);
      const along = Math.abs(dx * frame.ux + dz * frame.uz);
      l *= (1.05 - along);
    }
    l *= 1 + rng.next() * 0.02;
    if (l > bl) { bl = l; best = j; }
  }
  return best;
}

export { signedArea, obb };
