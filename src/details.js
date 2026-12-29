// LOD0 (and some LOD1) facade details: window trims and shutters, doors and stoops, porches, chimneys, cornices,
// awnings, sign bands, rooftop units, entry canopies, balconies, corner boards.
import { L, WIN, GROUND } from './eras.js';
import { KIND } from './kit.js';
import { windowRects } from './facade.js';
import { wallTop, partHeight } from './roof.js';
import { pointInPolygon, distToRing, fromFrame } from './polygon.js';

const SHUTTER_COLORS = [0x1f2f22, 0x1d1f21, 0x1f2a3a, 0x4a1f1f, 0x2f3f4f, 0x3a4a3a];
const AWNING_COLORS = [0x1f4a2e, 0x6a1f24, 0x1f2f4a, 0x2b2d2f, 0x8a6a2a, 0x3d5a6b, 0x7a3a1f];
export const SIGN_COLORS = [0xd94a3a, 0x3a6ad9, 0x3aa86a, 0xf2e6c8, 0xffffff, 0xe0a030, 0x9a4ad9, 0x30b0c0];

/** World point on a wall: u along it, v height above the building base, out = distance outward. */
export function wp(ctx, wf, u, v, out = 0) {
  return [wf.a[0] + wf.t[0] * u + wf.n[0] * out, ctx.y0 + v, wf.a[1] + wf.t[1] * u + wf.n[1] * out];
}
/** Box on a wall: centre u, bottom v, size along wall sx, height sy, depth sz (from the wall face outward). */
export function wallBox(ctx, wf, u, v, sx, sy, sz, out0 = 0, opts = {}) {
  const o = wp(ctx, wf, u, v, out0 + sz / 2);
  ctx.kit.box(o, [wf.t[0], 0, wf.t[1]], [wf.n[0], 0, wf.n[1]], sx, sy, sz, opts);
}

export function addDetails(ctx) {
  const { spec, kit } = ctx;
  const front = ctx.wallFacades.find((w) => w.role === 'front');
  windowTrims(ctx);
  if (front) {
    if (spec.featureFlags.porch) porch(ctx, front);
    else doorStoop(ctx, front);
    if (spec.featureFlags.cornice || (spec.historic && spec.category === 'com' && ctx.flat)) cornice(ctx, front);
    if (spec.featureFlags.awning && front.f.ground === GROUND.storefront) awnings(ctx, front);
    if (spec.typeInfo.features.includes('signBand')) signBands(ctx, front);
    if (spec.typeInfo.features.includes('entryCanopy')) entryCanopy(ctx, front);
    if (spec.typeInfo.features.includes('balconies') && spec.era.from >= 1950) balconies(ctx);
    if (spec.typeInfo.features.includes('stoop')) stoop(ctx, front);
  }
  if ([L.clapboard, L.vinyl, L.fiberCement, L.shingleSiding].includes(spec.walls.layer)) cornerBoards(ctx);
  void kit;
}

/** Details that also appear at LOD1 (big silhouettes). Called from features.js. */
export function addMidDetails(ctx) {
  const { spec } = ctx;
  const front = ctx.wallFacades.find((w) => w.role === 'front');
  if (spec.featureFlags.chimney) chimney(ctx);
  if (spec.typeInfo.features.includes('roofMech') && ctx.flat) roofUnits(ctx);
  if (ctx.lod === 1 && front) {
    if (spec.featureFlags.porch) porch(ctx, front, true);
    if (spec.featureFlags.awning && front.f.ground === GROUND.storefront) awnings(ctx, front);
    if (spec.typeInfo.features.includes('signBand')) signBands(ctx, front);
    if (spec.typeInfo.features.includes('entryCanopy')) entryCanopy(ctx, front);
  }
}

function windowTrims(ctx) {
  const { spec, kit } = ctx;
  const brick = spec.walls.layer === L.brick || spec.walls.layer === L.stone;
  const modern = spec.window.style === WIN.modern;
  const shutters = spec.featureFlags.shutters;
  const shutterTint = SHUTTER_COLORS[(spec.seed >> 5) % SHUTTER_COLORS.length];
  let total = 0;
  for (const wf of ctx.wallFacades) total += windowRects(wf.f).length;
  if (total > 220) return; // big facades: shader windows only
  for (const wf of ctx.wallFacades) {
    for (const r of windowRects(wf.f)) {
      const w = r.u1 - r.u0, h = r.v1 - r.v0, cu = (r.u0 + r.u1) / 2;
      // sill
      kit.surface(brick ? L.stone : L.paint, brick ? 0xcfc6b2 : spec.trimTint);
      wallBox(ctx, wf, cu, r.v0 - 0.06, w + 0.14, 0.06, modern ? 0.05 : 0.09, 0, { skip: ['back'] });
      if (brick) {
        // lintel
        wallBox(ctx, wf, cu, r.v1 + 0.02, w + 0.24, 0.16, 0.035, 0, { skip: ['back'] });
      } else if (!modern) {
        kit.surface(L.paint, spec.trimTint);
        wallBox(ctx, wf, cu, r.v1, w + 0.2, 0.12, 0.03, 0, { skip: ['back'] });
        wallBox(ctx, wf, r.u0 - 0.05, r.v0, 0.1, h, 0.025, 0, { skip: ['back', 'top'] });
        wallBox(ctx, wf, r.u1 + 0.05, r.v0, 0.1, h, 0.025, 0, { skip: ['back', 'top'] });
      }
      if (shutters && (wf.role === 'front' || ((spec.seed >> 2) & 1))) {
        kit.surface(L.paint, shutterTint);
        const sw = Math.min(0.55, w * 0.5);
        wallBox(ctx, wf, r.u0 - 0.12 - sw / 2, r.v0, sw, h, 0.035, 0, { skip: ['back'] });
        wallBox(ctx, wf, r.u1 + 0.12 + sw / 2, r.v0, sw, h, 0.035, 0, { skip: ['back'] });
      }
    }
  }
}

function lamp(ctx, p, size = 0.18, tint = 0xffd9a0) {
  const k = ctx.kit;
  const prof = k.profile;
  if (!k.profile && ctx.spec.nightLights) k.profile = 5;
  k.surface(L.paint, tint, KIND.lamp);
  k.boxAt(p[0], p[1], p[2], size, size * 1.4, size, 0);
  k.profile = prof;
}

function doorStoop(ctx, wf) {
  const { spec, kit } = ctx;
  const f = wf.f;
  const doors = [];
  if (f.doorW > 0) doors.push([f.doorC, f.doorW]);
  if (f.garW > 0 && f.garW < 2) doors.push([f.garC, f.garW]);
  for (const [c, w] of doors) {
    // surround
    kit.surface(L.paint, spec.trimTint);
    const dh = f.ground === GROUND.storefront || f.ground === 6 ? 2.45 : 2.15;
    wallBox(ctx, wf, c - w / 2 - 0.07, f.doorBase, 0.14, dh + 0.08, 0.05, 0, { skip: ['back'] });
    wallBox(ctx, wf, c + w / 2 + 0.07, f.doorBase, 0.14, dh + 0.08, 0.05, 0, { skip: ['back'] });
    wallBox(ctx, wf, c, f.doorBase + dh, w + 0.36, 0.16, 0.07, 0, { skip: ['back'] });
    // steps up to a raised floor
    if (f.doorBase > 0.1) {
      kit.surface(spec.historic && spec.walls.layer === L.brick ? L.brick : L.concrete, spec.historic && spec.walls.layer === L.brick ? spec.walls.tint : 0xb5b1a8);
      const steps = Math.max(1, Math.round(f.doorBase / 0.17));
      for (let s = 0; s < steps; s++) {
        const top = f.doorBase * (1 - s / steps);
        wallBox(ctx, wf, c, -spec.sink, w + 0.9, top + spec.sink, 0.3 * (s + 1) + 0.6, 0, { skip: ['back'] });
      }
      // small hood over the door
      kit.surface(spec.roof.layer === L.membrane ? L.standingSeam : spec.roof.layer, spec.roof.tint);
      wallBox(ctx, wf, c, f.doorBase + dh + 0.25, w + 0.9, 0.1, 0.9, 0);
    }
    if (spec.nightLights) lamp(ctx, wp(ctx, wf, c + w / 2 + 0.35, f.doorBase + 1.75, 0.1));
  }
}

function porch(ctx, wf, simple = false) {
  const { spec, kit } = ctx;
  const f = wf.f;
  const width = Math.min(wf.len - 0.8, Math.max(3.6, wf.len * 0.6));
  let c = f.doorC || wf.len / 2;
  c = Math.min(wf.len - width / 2 - 0.4, Math.max(width / 2 + 0.4, c));
  const depth = 2.3;
  const deck = Math.max(0.3, f.doorBase || 0.45);
  const wallH = Math.min(spec.groundH + 0.25, spec.E - 0.35);
  const outerH = wallH - depth * Math.tan(14 * Math.PI / 180);
  // deck
  kit.surface(L.wood, 0x8a7a66);
  wallBox(ctx, wf, c, -spec.sink, width, deck + spec.sink, depth, 0, { skip: ['back'] });
  // posts
  kit.surface(L.paint, spec.trimTint);
  const n = Math.max(2, Math.ceil(width / 2.6) + 1);
  for (let i = 0; i < n; i++) {
    const u = c - width / 2 + 0.12 + (width - 0.24) * i / (n - 1);
    const p = wp(ctx, wf, u, deck, depth - 0.15);
    kit.boxAt(p[0], p[1], p[2], 0.16, outerH - deck, 0.16, Math.atan2(wf.t[1], wf.t[0]) * -1);
    if (!simple && i < n - 1) {
      const u2 = c - width / 2 + 0.12 + (width - 0.24) * (i + 1) / (n - 1);
      if (Math.abs((u + u2) / 2 - c) > 0.9 || f.doorC === 0) {
        kit.beam(wp(ctx, wf, u, deck + 0.9, depth - 0.15), wp(ctx, wf, u2, deck + 0.9, depth - 0.15), 0.07);
        kit.beam(wp(ctx, wf, u, deck + 0.12, depth - 0.15), wp(ctx, wf, u2, deck + 0.12, depth - 0.15), 0.06);
      }
    }
  }
  // roof (sloped slab): top, underside ceiling, front fascia
  const A = wp(ctx, wf, c - width / 2 - 0.15, wallH, 0), B = wp(ctx, wf, c + width / 2 + 0.15, wallH, 0);
  const C = wp(ctx, wf, c + width / 2 + 0.15, outerH, depth + 0.2), D = wp(ctx, wf, c - width / 2 - 0.15, outerH, depth + 0.2);
  kit.surface(spec.roof.layer === L.membrane ? L.standingSeam : spec.roof.layer, spec.roof.tint);
  const up = (p, d) => [p[0], p[1] + d, p[2]];
  kit.quad(up(A, 0.12), up(D, 0.12), up(C, 0.12), up(B, 0.12), null, [0, 1, 0]);
  kit.surface(L.paint, spec.trimTint);
  kit.quad(A, B, C, D, null, [0, -1, 0]);
  kit.quad(D, up(D, 0.12), up(C, 0.12), C, null, [wf.n[0], 0, wf.n[1]]);
  kit.tri(A, up(A, 0.12), up(D, 0.12), null, [-wf.t[0], 0, -wf.t[1]]); kit.tri(A, up(D, 0.12), D, null, [-wf.t[0], 0, -wf.t[1]]);
  kit.tri(B, C, up(C, 0.12), null, [wf.t[0], 0, wf.t[1]]); kit.tri(B, up(C, 0.12), up(B, 0.12), null, [wf.t[0], 0, wf.t[1]]);
  // steps
  if (!simple) {
    kit.surface(L.wood, 0x8a7a66);
    const steps = Math.max(1, Math.round(deck / 0.18));
    for (let s = 0; s < steps; s++) wallBox(ctx, wf, c, -spec.sink, 1.4, deck * (1 - (s + 1) / (steps + 1)) + spec.sink, 0.3, depth + s * 0.3, { skip: ['back'] });
    if (spec.nightLights) lamp(ctx, wp(ctx, wf, c, outerH - 0.25, depth * 0.5), 0.2);
  }
  ctx.porch = { c, width, depth, deck, wf };
}

function stoop(ctx, wf) {
  const { kit } = ctx;
  const f = wf.f;
  if (!f.doorW) return;
  kit.surface(L.metalDark, 0x1d1f21);
  for (const s of [-1, 1]) {
    const u = f.doorC + s * (f.doorW / 2 + 0.5);
    kit.beam(wp(ctx, wf, u, f.doorBase + 0.9, 0.1), wp(ctx, wf, u, 0.9, 1.2), 0.05);
  }
}

function chimney(ctx) {
  const { spec, kit, parts } = ctx;
  const sides = ctx.wallFacades.filter((w) => w.outer && w.role !== 'front' && w.len > 2.5);
  if (!sides.length) return;
  const wf = sides[(spec.seed >> 7) % sides.length];
  const u = wf.len * (0.3 + 0.4 * (((spec.seed >> 11) & 15) / 15));
  const inset = 0.55;
  const p = [wf.a[0] + wf.t[0] * u - wf.n[0] * inset, wf.a[1] + wf.t[1] * u - wf.n[1] * inset];
  const h = wallTop(parts, p, spec.E);
  const top = Math.max(h + 0.9, Math.min(ctx.roofTop + 0.6, h + 2.6));
  kit.surface(spec.walls.layer === L.stone ? L.stone : L.brick, spec.walls.layer === L.brick ? spec.walls.tint : 0x8e4a36);
  const ry = -Math.atan2(wf.t[1], wf.t[0]);
  const base = Math.min(h, spec.E) - 0.6;
  kit.boxAt(p[0], ctx.y0 + base, p[1], 0.75, top - base, 0.6, ry);
  kit.surface(L.concrete, 0x8e8a82);
  kit.boxAt(p[0], ctx.y0 + top, p[1], 0.85, 0.1, 0.7, ry);
}

function cornice(ctx, wf) {
  const { spec, kit } = ctx;
  const top = spec.E + (ctx.parapet || 0);
  kit.surface(L.paint, spec.historic ? 0xe6dcc6 : spec.trimTint);
  wallBox(ctx, wf, wf.len / 2, top - 0.32, wf.len + 0.3, 0.32, 0.32, 0);
  wallBox(ctx, wf, wf.len / 2, top - 0.55, wf.len + 0.1, 0.16, 0.16, 0, { skip: ['back'] });
  if (spec.historic && ctx.lod === 0) {
    const n = Math.max(2, Math.round(wf.len / 1.3));
    for (let i = 0; i <= n; i++) wallBox(ctx, wf, 0.15 + (wf.len - 0.3) * i / n, top - 0.62, 0.14, 0.3, 0.26, 0, { skip: ['back'] });
  }
  // storefront cornice between the shop and the upper floors
  if (spec.levels > 1) wallBox(ctx, wf, wf.len / 2, spec.groundH - 0.05, wf.len, 0.22, 0.2, 0, { skip: ['back'] });
}

function awnings(ctx, wf) {
  const { spec, kit } = ctx;
  const f = wf.f;
  const color = spec.era.from >= 2000 ? [0x2b2d2f, 0x3b3d3f, 0x5c6266][(spec.seed >> 9) % 3] : AWNING_COLORS[(spec.seed >> 9) % AWNING_COLORS.length];
  const y1 = Math.min(spec.groundH - 0.3, 3.4), drop = 0.75, proj = 1.4;
  const cells = Math.max(1, f.count);
  const continuous = spec.type === 'restaurant' || cells > 6;
  const spans = continuous ? [[0.3, wf.len - 0.3]] : Array.from({ length: cells }, (_, i) => [i * f.pitch + 0.25, (i + 1) * f.pitch - 0.25]);
  kit.surface(L.paint, color);
  for (const [u0, u1] of spans) {
    const A = wp(ctx, wf, u0, y1, 0), B = wp(ctx, wf, u1, y1, 0), C = wp(ctx, wf, u1, y1 - drop, proj), D = wp(ctx, wf, u0, y1 - drop, proj);
    kit.quad(A, D, C, B, null, [wf.n[0], 1, wf.n[1]]);
    kit.quad(A, B, C, D, null, [-wf.n[0], -1, -wf.n[1]]);
    const C2 = [C[0], C[1] - 0.28, C[2]], D2 = [D[0], D[1] - 0.28, D[2]];
    kit.quad(D2, C2, C, D, null, [wf.n[0], 0, wf.n[1]]);
    kit.quad(D, C, C2, D2, null, [-wf.n[0], 0, -wf.n[1]]);
    kit.tri(A, D, D2, null, [-wf.t[0], 0, -wf.t[1]]); kit.tri(B, C2, C, null, [wf.t[0], 0, wf.t[1]]);
  }
}

function signPanel(ctx, wf, u, v, w, h, color) {
  const { kit } = ctx;
  kit.surface(L.metalDark, 0x2b2d2f);
  wallBox(ctx, wf, u, v, w, h, 0.14, 0, { skip: ['back'] });
  kit.surface(L.paint, color, KIND.sign);
  const iw = w * 0.86, ih = h * 0.62;
  const o = wp(ctx, wf, u - iw / 2, v + (h - ih) / 2, 0.145), o2 = wp(ctx, wf, u + iw / 2, v + (h - ih) / 2, 0.145);
  kit.quad(o, o2, [o2[0], o2[1] + ih, o2[2]], [o[0], o[1] + ih, o[2]], null, [wf.n[0], 0, wf.n[1]]);
}

function signBands(ctx, wf) {
  const { spec } = ctx;
  const f = wf.f;
  const c = (i) => SIGN_COLORS[(spec.seed + i * 7) % SIGN_COLORS.length];
  const oneStory = spec.levels === 1;
  const v = oneStory ? spec.E - 0.55 : spec.groundH + 0.12;
  if (spec.type === 'shopping_center') {
    const bays = Math.max(1, Math.round(wf.len / 8));
    for (let i = 0; i < bays; i++) signPanel(ctx, wf, (i + 0.5) * wf.len / bays, v, Math.min(6, wf.len / bays - 1.2), 0.9, c(i));
  } else if (spec.type === 'grocery' || spec.type === 'big_box') {
    signPanel(ctx, wf, f.doorC || wf.len / 2, spec.E - 1.2, Math.min(16, wf.len * 0.3), 1.8, c(0));
  } else if (spec.type === 'gas_station') {
    signPanel(ctx, wf, wf.len / 2, spec.E - 0.6, Math.min(9, wf.len * 0.6), 0.8, c(0));
  } else {
    signPanel(ctx, wf, f.doorC || wf.len / 2, v, Math.min(wf.len * 0.7, 8), 0.75, c(0));
  }
}

function entryCanopy(ctx, wf) {
  const { spec, kit } = ctx;
  const f = wf.f;
  if (!f.doorW) return;
  const w = Math.max(3.6, f.doorW + 2.2), proj = spec.type === 'apartment' ? 1.8 : 2.6;
  const y = Math.min(spec.groundH - 0.25, 3.3) + f.doorBase;
  kit.surface(L.metalDark, spec.era.from >= 2000 ? 0x2b2d2f : 0xcfcac0);
  wallBox(ctx, wf, f.doorC, y, w, 0.3, proj, 0);
  if (proj > 2) {
    kit.surface(L.metalDark, 0x3b3d3f);
    for (const s of [-1, 1]) { const p = wp(ctx, wf, f.doorC + s * (w / 2 - 0.2), 0, proj - 0.2); kit.boxAt(p[0], p[1] - ctx.spec.sink, p[2], 0.18, y + ctx.spec.sink, 0.18, -Math.atan2(wf.t[1], wf.t[0])); }
  }
  if (spec.nightLights) lamp(ctx, wp(ctx, wf, f.doorC, y - 0.08, proj * 0.5), 0.3, 0xfff1d8);
}

function balconies(ctx) {
  const { spec, kit } = ctx;
  for (const wf of ctx.wallFacades) {
    if (wf.role === 'side' || !wf.f.count) continue;
    for (let fl = 1; fl < spec.levels; fl++) {
      const v = spec.groundH + (fl - 1) * spec.upperH;
      for (let c = 0; c < wf.f.count; c += 2) {
        const u = (c + 0.5) * wf.f.pitch;
        kit.surface(L.concrete, 0xc9c6bf);
        wallBox(ctx, wf, u, v - 0.15, Math.min(wf.f.pitch * 0.9, 3.2), 0.15, 1.3, 0);
        if (ctx.lod === 0) {
          kit.surface(L.metalDark, 0x2b2d2f);
          const w = Math.min(wf.f.pitch * 0.9, 3.2) / 2 - 0.05;
          const a = wp(ctx, wf, u - w, v + 1.0, 1.25), b = wp(ctx, wf, u + w, v + 1.0, 1.25);
          kit.beam(a, b, 0.05);
          kit.beam(wp(ctx, wf, u - w, v + 1.0, 0.05), a, 0.05); kit.beam(wp(ctx, wf, u + w, v + 1.0, 0.05), b, 0.05);
          kit.beam(wp(ctx, wf, u - w, v, 1.25), a, 0.04); kit.beam(wp(ctx, wf, u + w, v, 1.25), b, 0.04);
        }
      }
    }
  }
}

function cornerBoards(ctx) {
  const { spec, kit } = ctx;
  kit.surface(L.paint, spec.trimTint);
  const ring = ctx.wallRing;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[(i - 1 + ring.length) % ring.length], b = ring[i], c = ring[(i + 1) % ring.length];
    const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (cr <= 0) continue; // reflex corner
    const h = wallTop(ctx.parts, b, spec.E) - 0.05;
    const d1 = [b[0] - a[0], b[1] - a[1]], l1 = Math.hypot(...d1);
    const d2 = [c[0] - b[0], c[1] - b[1]], l2 = Math.hypot(...d2);
    const n1 = [d1[1] / l1, -d1[0] / l1], n2 = [d2[1] / l2, -d2[0] / l2];
    const o = 0.02;
    // two thin boards, one on each face
    const p1 = [b[0] + n1[0] * o - d1[0] / l1 * 0.07, b[1] + n1[1] * o - d1[1] / l1 * 0.07];
    const p2 = [b[0] + n2[0] * o + d2[0] / l2 * 0.07, b[1] + n2[1] * o + d2[1] / l2 * 0.07];
    kit.box([p1[0], ctx.y0, p1[1]], [d1[0] / l1, 0, d1[1] / l1], [n1[0], 0, n1[1]], 0.14, h, 0.03, { skip: ['top'] });
    kit.box([p2[0], ctx.y0, p2[1]], [d2[0] / l2, 0, d2[1] / l2], [n2[0], 0, n2[1]], 0.14, h, 0.03, { skip: ['top'] });
  }
}

function roofUnits(ctx) {
  const { spec, kit } = ctx;
  const r = ctx.R('rooftop');
  const n = Math.min(6, 1 + Math.floor(spec.area / 450));
  const f = spec.frame;
  kit.surface(L.metalPanel, 0xb8bcbf);
  let placed = 0;
  for (let tries = 0; tries < 40 && placed < n; tries++) {
    const p = fromFrame(f, r.range(-f.L / 2 + 2, f.L / 2 - 2), r.range(-f.W / 2 + 2, f.W / 2 - 2));
    if (!pointInPolygon(p, ctx.wallRing, ctx.holes) || distToRing(p, ctx.wallRing) < 2.2) continue;
    const h = wallTop(ctx.parts, p, spec.E) - (ctx.parapet || 0);
    const big = spec.area > 2500 && r.chance(0.4);
    kit.boxAt(p[0], ctx.y0 + h, p[1], big ? 3.6 : 2.2, big ? 1.8 : 1.3, big ? 2.2 : 1.3, -f.angle);
    placed++;
  }
  void partHeight;
}
