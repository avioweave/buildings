// Type features (steeples, canopies, silos, masts, ...) and the open types (gazebo, pavilion, park, cemetery,
// stadium, gas canopy). Everything sits on the building base (or options.groundAt) and is attached to real walls
// or roof heights, never at guessed offsets.
import { L, WIN } from './eras.js';
import { KIND } from './kit.js';
import { wp, wallBox, addMidDetails, SIGN_COLORS } from './details.js';
import { wallTop, partHeight, buildParts, analyseFootprint, roofPieces, evalPlane, breakpoints, simplifyProfile } from './roof.js';
import { fromFrame, toFrame, orient, pointInPolygon, distToRing, offsetRing, area, dist, centroid } from './polygon.js';
import { roofUv } from './build.js';

const D2R = Math.PI / 180;

function ground(ctx, x, z) {
  const g = ctx.spec.options.groundAt;
  if (g) { const v = g(x, z); if (Number.isFinite(v)) return v; }
  return ctx.y0;
}

function withProfile(ctx, prof, fn) { const k = ctx.kit; const old = k.profile; k.profile = ctx.spec.nightLights ? prof : 0; fn(); k.profile = old; }
function lampBox(ctx, p, sx, sy, sz, ry = 0, tint = 0xfff1d8, prof = 5) {
  withProfile(ctx, prof, () => { ctx.kit.surface(L.paint, tint, KIND.lamp); ctx.kit.boxAt(p[0], p[1], p[2], sx, sy, sz, ry); });
}
const ryOf = (t) => -Math.atan2(t[1], t[0]);

export function addFeatures(ctx) {
  const { spec, lod } = ctx;
  if (lod <= 1) addMidDetails(ctx);
  const front = ctx.wallFacades.find((w) => w.role === 'front');
  const rear = ctx.wallFacades.filter((w) => w.role === 'rear' && w.outer).sort((a, b) => b.len - a.len)[0];
  const sides = ctx.wallFacades.filter((w) => w.role === 'side' && w.outer).sort((a, b) => b.len - a.len);
  const F = new Set(spec.features);
  const has = (k) => F.has(k);
  if (spec.roofShape === 'dome') dome(ctx);
  if (has('steeple') && front) steeple(ctx, front);
  if (has('fuelCanopy') && spec.featureFlags.canopy && front) fuelCanopy(ctx, front);
  if (has('portico') && spec.featureFlags.portico && front) portico(ctx, front);
  if (has('cupola') && lod <= 2) cupola(ctx);
  if (has('hoseTower') && rear) hoseTower(ctx, rear);
  if (has('smokestack')) smokestack(ctx, rear || sides[0]);
  if (has('mast') && spec.featureFlags.mast) mast(ctx, rear || sides[0] || front);
  if (has('silo') && spec.featureFlags.silo && (sides[0] || rear)) silo(ctx, sides[0] || rear);
  if (has('secureFence') && lod <= 2) secureFence(ctx);
  if (has('guardTower')) guardTower(ctx, rear || sides[0] || front);
  if (has('barnDoors') && front && lod <= 2) barnDoors(ctx, front);
  if (has('penthouse') && ctx.flat) penthouse(ctx);
  if (has('helipad') && ctx.flat && lod <= 2) helipad(ctx);
  if (has('aviationLight') && spec.H > 45) aviation(ctx);
  if (lod <= 2) {
    if (has('platform') && (rear || sides[0])) platform(ctx, rear || sides[0]);
    if (has('curbCanopy') && front) canopyAlong(ctx, front, { proj: 8, h: Math.min(5.2, spec.groundH - 0.4), frac: 0.8, posts: true, lit: true });
    if (has('walkCanopy') && front) canopyAlong(ctx, front, { proj: 2.8, h: Math.min(spec.groundH - 0.4, 3.6), frac: 1, posts: true, lit: true });
    if (has('dockCanopy') && rear) canopyAlong(ctx, rear, { proj: 2.2, h: Math.min(spec.groundH - 0.6, 4.6), frac: 0.9, posts: false });
    if (has('emergencyCanopy') && sides[0]) canopyAlong(ctx, sides[0], { proj: 9, h: 4.6, frac: Math.min(0.5, 12 / sides[0].len), posts: true, lit: true, sign: 0xd94a3a });
    if (has('porteCochere') && front) canopyAlong(ctx, front, { proj: 9, h: 4.4, frac: Math.min(0.5, 12 / front.len), posts: true, lit: true });
    if (has('driveThru') && spec.featureFlags.driveThru && sides[0]) canopyAlong(ctx, sides[0], { proj: 7, h: 4.2, frac: Math.min(0.6, 8 / sides[0].len), posts: true, lit: true });
    if (has('entryVestibule') && front) vestibule(ctx, front);
    if (has('parapetSteps') && front) parapetSteps(ctx, front);
    if (has('terrace')) terrace(ctx, spec.type === 'golf_course' ? (rear || front) : front);
    if (has('cartCanopy') && sides[0]) cartShed(ctx, sides[0]);
  }
  if (lod <= 1) {
    if (has('wallPacks')) wallPacks(ctx);
    if (has('flagpole') && front) flagpole(ctx, front);
    if (has('hSign') && front) hSign(ctx, front);
    if (has('steps') && front && !(has('portico') && spec.featureFlags.portico)) steps(ctx, front);
    if (has('hayDoor') && front) hayDoor(ctx, front);
    if (has('barrels') && front && lod === 0) barrels(ctx, front);
    if (has('patio') && front && lod === 0) patio(ctx, front);
    if (has('tollWindow') && front) tollWindow(ctx, front);
    if (has('boomGate') && front) boomGate(ctx, front);
  }
}

// ------------------------------------------------------------------ helpers

/** Pyramid / spire: base centre c (3D), half size hs (square, rotated ry), height h, n sides. */
function spire(kit, c, hs, h, ry = 0, n = 4) {
  const apex = [c[0], c[1] + h, c[2]];
  const r = n === 4 ? hs * Math.SQRT2 : hs / Math.cos(Math.PI / n);
  const ph = ry + (n === 4 ? Math.PI / 4 : Math.PI / n);
  for (let i = 0; i < n; i++) {
    const a0 = -ph - (i / n) * Math.PI * 2, a1 = -ph - ((i + 1) / n) * Math.PI * 2;
    const p0 = [c[0] + Math.cos(a0) * r, c[1], c[2] + Math.sin(a0) * r];
    const p1 = [c[0] + Math.cos(a1) * r, c[1], c[2] + Math.sin(a1) * r];
    const am = (a0 + a1) / 2;
    kit.tri(p0, p1, apex, null, [Math.cos(am), 0.3, Math.sin(am)]);
  }
}

function gableBox(ctx, c, ax, az, len, wid, wallH, rise, wallTint, roofTint, roofLayer = L.standingSeam) {
  const { kit } = ctx;
  kit.surface(L.paint, wallTint);
  kit.box(c, ax, az, len, wallH, wid, { skip: ['top'] });
  const P = (x, y, z) => [c[0] + ax[0] * x + az[0] * z, c[1] + y, c[2] + ax[2] * x + az[2] * z];
  const hl = len / 2 + 0.25, hw = wid / 2 + 0.25;
  kit.surface(roofLayer, roofTint);
  kit.quad(P(-hl, wallH - 0.1, -hw), P(hl, wallH - 0.1, -hw), P(hl, wallH + rise, 0), P(-hl, wallH + rise, 0), null, [-az[0], 1, -az[2]]);
  kit.quad(P(hl, wallH - 0.1, hw), P(-hl, wallH - 0.1, hw), P(-hl, wallH + rise, 0), P(hl, wallH + rise, 0), null, [az[0], 1, az[2]]);
  kit.surface(L.paint, wallTint);
  kit.tri(P(len / 2, wallH, -wid / 2), P(len / 2, wallH, wid / 2), P(len / 2, wallH + rise - 0.05, 0), null, [ax[0], 0, ax[2]]);
  kit.tri(P(-len / 2, wallH, wid / 2), P(-len / 2, wallH, -wid / 2), P(-len / 2, wallH + rise - 0.05, 0), null, [-ax[0], 0, -ax[2]]);
}

// ------------------------------------------------------------------ building features

function dome(ctx) {
  const { spec, kit, lod } = ctx;
  const f = spec.frame;
  const c = [f.cx, ctx.y0 + spec.E, f.cz];
  const r = Math.min(f.L, f.W) * 0.33;
  const seg = lod <= 1 ? 16 : lod === 2 ? 10 : 8;
  kit.surface(spec.walls.layer, spec.walls.tint);
  kit.cylinder(c, r, r * 0.45, seg, { top: false });
  kit.surface(L.standingSeam, spec.era.to < 1950 ? 0x5f8a78 : 0x8d969c);
  const prof = [];
  const n = lod <= 1 ? 7 : 4;
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI / 2; prof.push([r * 1.02 * Math.cos(a), r * 0.45 + r * 0.9 * Math.sin(a)]); }
  kit.lathe(c, prof, seg);
  ctx.roofTop = Math.max(ctx.roofTop, spec.E + r * 1.35);
}

function steeple(ctx, wf) {
  const { spec, kit, lod } = ctx;
  const s = Math.max(2.6, Math.min(5, wf.len * 0.32));
  const towerTop = Math.max(spec.E + 4, ctx.roofTop + 2.2);
  const o = wp(ctx, wf, wf.len / 2, -spec.sink, s * 0.5 - 0.6);
  const ax = [wf.t[0], 0, wf.t[1]], az = [wf.n[0], 0, wf.n[1]];
  kit.surface(spec.walls.layer, spec.walls.tint);
  kit.box(o, ax, az, s, towerTop + spec.sink, s, { skip: ['top'] });
  // belfry openings (dark louvers) on each face
  if (lod <= 2) {
    kit.surface(L.metalDark, 0x1d1f21);
    const bh = Math.min(2.4, s * 0.7), by = ctx.y0 + towerTop - bh - 0.5;
    for (let k = 0; k < 4; k++) {
      const ang = Math.atan2(wf.n[1], wf.n[0]) + k * Math.PI / 2;
      const n = [Math.cos(ang), Math.sin(ang)], t = [-n[1], n[0]];
      const cc = [o[0] + n[0] * (s / 2 + 0.01), o[2] + n[1] * (s / 2 + 0.01)];
      const w = s * 0.32;
      kit.quad([cc[0] - t[0] * w, by, cc[1] - t[1] * w], [cc[0] + t[0] * w, by, cc[1] + t[1] * w], [cc[0] + t[0] * w, by + bh, cc[1] + t[1] * w], [cc[0] - t[0] * w, by + bh, cc[1] - t[1] * w], null, [n[0], 0, n[1]]);
    }
    kit.surface(L.paint, spec.trimTint);
    kit.box([o[0], ctx.y0 + towerTop - 0.2, o[2]], ax, az, s + 0.3, 0.3, s + 0.3);
  }
  kit.surface(spec.roof.layer === L.membrane ? L.slate : spec.roof.layer, spec.roof.layer === L.membrane ? 0x4a4f57 : spec.roof.tint);
  const sh = s * (spec.era.to < 1950 ? 2.6 : 1.8);
  spire(kit, [o[0], ctx.y0 + towerTop + 0.1, o[2]], s / 2 + 0.15, sh, ryOf(wf.t), lod <= 1 ? 8 : 4);
  if (lod <= 1) { kit.surface(L.metalDark, 0xc8a850); kit.cylinder([o[0], ctx.y0 + towerTop + sh, o[2]], 0.06, 1.4, 4); }
  ctx.roofTop = Math.max(ctx.roofTop, towerTop + sh);
}

function fuelCanopy(ctx, wf) {
  const { spec } = ctx;
  const len = Math.max(14, Math.min(34, wf.len * 1.3)), depth = 10;
  const c = wp(ctx, wf, wf.len / 2, 0, 4.5 + depth / 2);
  canopySlab(ctx, [c[0], c[2]], [wf.t[0], wf.t[1]], len, depth, 5.2, true);
  void spec;
}

/** Free-standing fuel canopy centred at c2 with axis t (along its length). */
function canopySlab(ctx, c2, t, len, depth, clear, pumps) {
  const { kit, lod, spec } = ctx;
  const n = [t[1], -t[0]];
  const ax = [t[0], 0, t[1]], az = [n[0], 0, n[1]];
  const gy = ground(ctx, c2[0], c2[1]);
  // posts: 2 rows when deep
  const rows = depth > 9 ? [-depth * 0.22, depth * 0.22] : [0];
  const cols = Math.max(2, Math.round(len / 8));
  kit.surface(L.paint, 0xe9e9e4);
  for (const rz of rows) for (let i = 0; i < cols; i++) {
    const x = -len / 2 + len * (i + 0.5) / cols;
    const p = [c2[0] + t[0] * x + n[0] * rz, c2[1] + t[1] * x + n[1] * rz];
    kit.box([p[0], gy - 0.3, p[1]], ax, az, 0.45, clear + 0.3, 0.45, { skip: ['top', 'bottom'] });
    if (pumps && lod <= 2) {
      kit.surface(L.concrete, 0xc9c6bf);
      kit.box([p[0], gy, p[1]], ax, az, 3.6, 0.2, 1.1);
      if (lod <= 1) {
        kit.surface(L.metalDark, 0x5c6266);
        for (const sx of [-1.1, 1.1]) kit.box([p[0] + t[0] * sx, gy + 0.2, p[1] + t[1] * sx], ax, az, 0.7, 1.7, 0.45);
      }
      kit.surface(L.paint, 0xe9e9e4);
    }
  }
  // slab body (fascia band lit as a sign)
  const o = [c2[0], gy + clear, c2[1]];
  kit.surface(L.paint, 0xf2f2ee);
  kit.box(o, ax, az, len, 1.1, depth, { bottom: false, skip: ['front', 'back', 'left', 'right'] });
  kit.surface(L.paint, SIGN_COLORS[(spec.seed >> 4) % SIGN_COLORS.length], KIND.sign);
  withProfile(ctx, 5, () => kit.box(o, ax, az, len, 1.1, depth, { skip: ['top'] }));
  // lit underside panels
  withProfile(ctx, 5, () => {
    kit.surface(L.paint, 0xfff6e8, KIND.lamp);
    const nx = Math.max(2, Math.round(len / 4)), nz = Math.max(1, Math.round(depth / 4));
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x = -len / 2 + len * (i + 0.5) / nx, z = -depth / 2 + depth * (j + 0.5) / nz;
      const p = [c2[0] + t[0] * x + n[0] * z, gy + clear - 0.02, c2[1] + t[1] * x + n[1] * z];
      kit.box(p, ax, az, 1.2, 0.03, 0.6);
    }
  });
}

function portico(ctx, wf) {
  const { spec, kit, lod } = ctx;
  const width = Math.min(wf.len * 0.55, 16);
  const nCol = width > 10 ? 6 : 4;
  const depth = 3.2;
  const h = Math.min(spec.E - 0.4, spec.levels > 1 ? spec.groundH + spec.upperH : spec.groundH + 0.8);
  const base = 0.9;
  const c = wf.f.doorC || wf.len / 2;
  kit.surface(L.stone, 0xd6cfc0);
  for (let s = 0; s < 3; s++) wallBox(ctx, wf, c, -spec.sink, width + 1.2 + s * 0.0, base * (1 - s / 3) + spec.sink, depth + 0.6 + s * 0.45, 0, { skip: ['back'] });
  kit.surface(L.paint, 0xefe9dc);
  const seg = lod <= 1 ? 10 : 6;
  for (let i = 0; i < nCol; i++) {
    const u = c - width / 2 + 0.4 + (width - 0.8) * i / (nCol - 1);
    const p = wp(ctx, wf, u, base, depth - 0.4);
    kit.cylinder(p, 0.36, h - base - 0.5, seg, { top: false, r2: 0.3 });
  }
  // entablature + pediment
  wallBox(ctx, wf, c, h - 0.5, width + 0.4, 0.7, depth + 0.1, 0);
  const rise = (width + 0.4) / 2 * Math.tan(18 * D2R);
  const A = wp(ctx, wf, c - width / 2 - 0.3, h + 0.2, depth + 0.15), B = wp(ctx, wf, c + width / 2 + 0.3, h + 0.2, depth + 0.15), T = wp(ctx, wf, c, h + 0.2 + rise, depth + 0.15);
  const A0 = wp(ctx, wf, c - width / 2 - 0.3, h + 0.2, 0), B0 = wp(ctx, wf, c + width / 2 + 0.3, h + 0.2, 0), T0 = wp(ctx, wf, c, h + 0.2 + rise, 0);
  kit.tri(A, B, T, null, [wf.n[0], 0, wf.n[1]]);
  kit.surface(spec.roof.layer === L.membrane ? L.standingSeam : spec.roof.layer, spec.roof.layer === L.membrane ? 0x5d6266 : spec.roof.tint);
  kit.quad(A0, A, T, T0, null, [-wf.t[0], 1, -wf.t[1]]);
  kit.quad(B, B0, T0, T, null, [wf.t[0], 1, wf.t[1]]);
}

function cupola(ctx) {
  const { spec, kit, lod } = ctx;
  const f = spec.frame;
  const p = [f.cx, f.cz];
  const h = Math.max(...ctx.parts.map((pt) => (pointInPolygon(p, pt.poly) ? partHeight(pt, p[0], p[1]) : -Infinity)));
  if (!Number.isFinite(h)) return;
  const s = spec.type === 'barn' ? 1.6 : Math.max(1.8, Math.min(3.5, f.W * 0.16));
  const y = ctx.y0 + h - 0.4;
  const ax = [f.ux, 0, f.uz], az = [f.vx, 0, f.vz];
  kit.surface(L.paint, spec.type === 'barn' ? 0xf2f0ea : spec.trimTint);
  kit.box([p[0], y, p[1]], ax, az, s, s * 0.9 + 0.4, s);
  kit.surface(L.metalDark, 0x1d1f21);
  for (const [nx, nz] of [[f.vx, f.vz], [-f.vx, -f.vz], [f.ux, f.uz], [-f.ux, -f.uz]]) {
    const cc = [p[0] + nx * (s / 2 + 0.01), p[1] + nz * (s / 2 + 0.01)], t = [-nz, nx];
    const w = s * 0.3, y0 = y + 0.55, y1 = y + s * 0.9 + 0.2;
    kit.quad([cc[0] - t[0] * w, y0, cc[1] - t[1] * w], [cc[0] + t[0] * w, y0, cc[1] + t[1] * w], [cc[0] + t[0] * w, y1, cc[1] + t[1] * w], [cc[0] - t[0] * w, y1, cc[1] - t[1] * w], null, [nx, 0, nz]);
  }
  kit.surface(L.standingSeam, spec.type === 'barn' ? 0x5d6266 : spec.era.to < 1950 ? 0x5f8a78 : 0x5d6266);
  spire(kit, [p[0], y + s * 0.9 + 0.4, p[1]], s / 2 + 0.12, s * 1.1, -f.angle, lod <= 1 ? 8 : 4);
  ctx.roofTop = Math.max(ctx.roofTop, h + s * 2.4);
}

function hoseTower(ctx, wf) {
  const { spec, kit } = ctx;
  const s = 3.2, top = Math.max(spec.E + 6, 13);
  const o = wp(ctx, wf, Math.min(wf.len - s / 2 - 0.3, s), -spec.sink, -s / 2 + 0.01);
  kit.surface(spec.walls.layer, spec.walls.tint);
  kit.box(o, [wf.t[0], 0, wf.t[1]], [wf.n[0], 0, wf.n[1]], s, top + spec.sink, s, { skip: ['top'] });
  kit.surface(spec.roof.layer === L.membrane ? L.standingSeam : spec.roof.layer, 0x5d6266);
  spire(kit, [o[0], ctx.y0 + top, o[2]], s / 2 + 0.2, 1.4, ryOf(wf.t), 4);
  ctx.roofTop = Math.max(ctx.roofTop, top + 1.4);
}

function smokestack(ctx, wf) {
  if (!wf) return;
  const { spec, kit, lod } = ctx;
  const h = Math.max(24, spec.H * 2.4);
  const p = wp(ctx, wf, wf.len * 0.8, -spec.sink, 2.2);
  kit.surface(L.brick, 0x8e4a36);
  kit.cylinder(p, 1.4, h + spec.sink, lod <= 1 ? 12 : 8, { r2: 0.9, top: true });
  if (lod <= 1) { kit.surface(L.metalDark, 0x2b2d2f); kit.cylinder([p[0], p[1] + h + spec.sink - 1.2, p[2]], 1.0, 1.2, 12, { top: false }); }
  ctx.roofTop = Math.max(ctx.roofTop, h);
}

function mast(ctx, wf) {
  if (!wf) return;
  const { spec, kit, lod } = ctx;
  const H = Number.isFinite(spec.options.mastHeight) ? spec.options.mastHeight : 46;
  const c = wp(ctx, wf, wf.len / 2, 0, 9);
  const gy = ground(ctx, c[0], c[2]);
  const r = 0.55;
  const leg = (k) => { const a = k * Math.PI * 2 / 3; return [Math.cos(a) * r, Math.sin(a) * r]; };
  kit.surface(L.paint, 0xd94a3a);
  if (lod >= 2) {
    kit.beam([c[0], gy, c[2]], [c[0], gy + H, c[2]], 0.5);
  } else {
    const step = lod === 0 ? 2.2 : 6;
    for (let k = 0; k < 3; k++) { const a = leg(k); kit.beam([c[0] + a[0], gy, c[2] + a[1]], [c[0] + a[0], gy + H, c[2] + a[1]], 0.07); }
    let band = 0;
    for (let y = step; y < H; y += step, band++) {
      kit.surface(L.paint, Math.floor(y / (H / 7)) % 2 ? 0xf2f2ee : 0xd94a3a);
      for (let k = 0; k < 3; k++) {
        const a = leg(k), b = leg((k + 1) % 3);
        kit.beam([c[0] + a[0], gy + y - step, c[2] + a[1]], [c[0] + b[0], gy + y, c[2] + b[1]], 0.04);
        if (lod === 0) kit.beam([c[0] + a[0], gy + y, c[2] + a[1]], [c[0] + b[0], gy + y, c[2] + b[1]], 0.04);
      }
    }
    // guy wires
    kit.surface(L.metalDark, 0x8d969c);
    for (let k = 0; k < 3; k++) {
      const a = (k + 0.5) * Math.PI * 2 / 3, d = H * 0.55;
      const g = [c[0] + Math.cos(a) * d, c[2] + Math.sin(a) * d];
      for (const fr of [0.45, 0.85]) kit.beam([g[0], ground(ctx, g[0], g[1]), g[1]], [c[0], gy + H * fr, c[2]], 0.025);
    }
  }
  withProfile(ctx, 5, () => {
    kit.surface(L.paint, 0xff2a1a, KIND.beacon);
    for (const fr of [0.5, 1]) kit.boxAt(c[0], gy + H * fr, c[2], 0.35, 0.35, 0.35);
  });
  ctx.roofTop = Math.max(ctx.roofTop, gy - ctx.y0 + H);
}

function silo(ctx, wf) {
  const { spec, kit, lod } = ctx;
  const r = Math.max(2.4, Math.min(3.6, spec.frame.W * 0.2));
  const h = Math.max(12, spec.H * 1.55);
  const p = wp(ctx, wf, wf.len * 0.3, 0, r + 0.6);
  const gy = ground(ctx, p[0], p[2]) - spec.sink;
  const seg = lod <= 1 ? 16 : lod === 2 ? 10 : 8;
  const metal = ((spec.seed >> 13) & 3) === 0;
  kit.surface(metal ? L.corrugated : L.concrete, metal ? 0xb8bcbf : 0xc9c3b4);
  kit.cylinder([p[0], gy, p[2]], r, h + spec.sink, seg, { top: false });
  kit.surface(L.standingSeam, metal ? 0xb8bcbf : 0x5d6266);
  const prof = [];
  const n = lod <= 1 ? 5 : 3;
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI / 2; prof.push([r * 1.03 * Math.cos(a), h + spec.sink + r * 0.7 * Math.sin(a)]); }
  kit.lathe([p[0], gy, p[2]], prof, seg);
}

/** Perimeter security fence (jail/prison): posts, two rails, and a razor-wire silhouette on top, with a gap at
 * the front edge for the entrance drive. Mirrors the cemetery fence's structure but taller and barbed. */
function secureFence(ctx) {
  const { spec, kit, lod } = ctx;
  const margin = Math.max(5, Math.sqrt(spec.area) * 0.18);
  const ring = offsetRing(spec.outer, -margin); // negative d = outward (offsetRing shrinks on positive d)
  if (!ring || ring.length < 3) return;
  const postH = 3.4;
  const fe = spec.frontEdge < ring.length ? spec.frontEdge : 0;
  kit.surface(L.metalDark, 0x2b2d2f);
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const len = dist(a, b);
    if (len < 0.5) continue;
    const t = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const segs = i === fe ? [[0, Math.max(0, len / 2 - 3.5)], [Math.min(len, len / 2 + 3.5), len]] : [[0, len]];
    for (const [s0, s1] of segs) {
      if (s1 - s0 < 0.4) continue;
      const P = (s, y) => [a[0] + t[0] * s, ground(ctx, a[0] + t[0] * s, a[1] + t[1] * s) + y, a[1] + t[1] * s];
      kit.surface(L.metalDark, 0x2b2d2f);
      kit.beam(P(s0, postH), P(s1, postH), 0.04);
      kit.beam(P(s0, postH * 0.5), P(s1, postH * 0.5), 0.04);
      kit.beam(P(s0, 0), P(s1, 0), 0.04);
      const np = Math.max(1, Math.round((s1 - s0) / 3));
      for (let k = 0; k <= np; k++) { const s = s0 + (s1 - s0) * k / np; kit.beam(P(s, -0.1), P(s, postH + 0.05), 0.06); }
      if (lod <= 1) {
        // razor-wire coil silhouette (zigzag stand-in, not a real helix) riding the top rail
        kit.surface(L.metalDark, 0x8d969c);
        const coils = Math.max(2, Math.round((s1 - s0) / 1.4));
        for (let c = 0; c < coils; c++) {
          const sc = s0 + (s1 - s0) * (c + 0.5) / coils;
          const p0 = P(sc - 0.45, postH + 0.05), p1 = P(sc, postH + 0.42), p2 = P(sc + 0.45, postH + 0.05);
          kit.beam(p0, p1, 0.02); kit.beam(p1, p2, 0.02);
        }
      }
    }
  }
}

/** Corner watchtower (jail/prison): a concrete/steel shaft with a cantilevered glazed cab and a spotlight. */
function guardTower(ctx, wf) {
  if (!wf) return;
  const { spec, kit, lod } = ctx;
  const s = 2.2;
  const shaftTop = Math.max(spec.E + 5, 10);
  const o = wp(ctx, wf, Math.min(wf.len - s, s * 1.3), -spec.sink, s * 1.8); // stand-off from the wall, not flush
  kit.surface(L.concrete, 0xb5b1a8);
  kit.cylinder(o, s * 0.32, shaftTop + spec.sink, lod <= 1 ? 8 : 6);
  const cabY = ctx.y0 + shaftTop;
  const ry = ryOf(wf.t);
  kit.surface(L.metalPanel, 0x7a828a);
  kit.boxAt(o[0], cabY + 1.0, o[2], s * 1.5, 2.0, s * 1.5, ry);
  if (lod <= 2) {
    kit.surface(L.paint, 0x2a3a44, KIND.glass);
    kit.boxAt(o[0], cabY + 1.1, o[2], s * 1.3, 0.8, s * 1.3 + 0.02, ry);
  }
  kit.surface(spec.roof.layer === L.membrane ? L.standingSeam : spec.roof.layer, 0x5d6266);
  spire(kit, [o[0], cabY + 2.0, o[2]], s * 0.95, 1.1, ry, 4);
  withProfile(ctx, 5, () => { kit.surface(L.paint, 0xf4f8ff, KIND.lamp); kit.boxAt(o[0], cabY + 2.15, o[2], 0.3, 0.2, 0.3, ry); });
  ctx.roofTop = Math.max(ctx.roofTop, shaftTop + 3.2);
}

/** Small glazed walk-up window with an awning (park gatehouse / toll booth). */
function tollWindow(ctx, wf) {
  const { spec, kit } = ctx;
  const w = Math.min(1.4, wf.len * 0.55), h = 1.0, v = 1.0;
  kit.surface(L.paint, 0x2a3a44, KIND.glass);
  wallBox(ctx, wf, wf.len / 2, v, w, h, 0.04, 0.02, { skip: ['back'] });
  kit.surface(L.metalDark, 0xcfcac0);
  wallBox(ctx, wf, wf.len / 2, v + h + 0.05, w + 0.4, 0.08, 0.5, 0.3, { skip: ['back'] });
  void spec;
}

/** Striped boom gate beside the booth (park gatehouse / toll booth), raised as if waving a car through. */
function boomGate(ctx, wf) {
  const { kit } = ctx;
  const post = wp(ctx, wf, -1.2, 0, 2.2);
  const gy = ground(ctx, post[0], post[2]);
  kit.surface(L.paint, 0xf2f2ee);
  kit.boxAt(post[0], gy + 0.55, post[2], 0.2, 1.1, 0.2, ryOf(wf.t));
  const pivot = [post[0], gy + 1.02, post[2]];
  const ang = 40 * D2R, armLen = 3.0;
  const tip = [pivot[0] + wf.n[0] * armLen * Math.cos(ang), pivot[1] + armLen * Math.sin(ang), pivot[2] + wf.n[1] * armLen * Math.cos(ang)];
  for (let i = 0; i < 6; i++) {
    const t0 = i / 6, t1 = (i + 1) / 6;
    kit.surface(L.paint, i % 2 ? 0xd94a3a : 0xf2f2ee);
    kit.beam(
      [pivot[0] + (tip[0] - pivot[0]) * t0, pivot[1] + (tip[1] - pivot[1]) * t0, pivot[2] + (tip[2] - pivot[2]) * t0],
      [pivot[0] + (tip[0] - pivot[0]) * t1, pivot[1] + (tip[1] - pivot[1]) * t1, pivot[2] + (tip[2] - pivot[2]) * t1],
      0.06,
    );
  }
}

function barnDoors(ctx, wf) {
  const { spec, kit, lod } = ctx;
  const f = wf.f;
  const w = f.garW || Math.min(wf.len * 0.42, 5.2), h = Math.min(spec.E - 0.6, 4.2);
  kit.surface(L.wood, spec.walls.tint);
  for (const s of [-1, 1]) wallBox(ctx, wf, f.garC + s * w / 4, 0, w / 2 - 0.04, h, 0.08, 0.02, { skip: ['back'] });
  kit.surface(L.paint, 0xf2f0ea);
  const fr = (u0, v0, u1, v1) => kit.beam(wp(ctx, wf, u0, v0, 0.13), wp(ctx, wf, u1, v1, 0.13), 0.12, 0.05);
  for (const s of [-1, 1]) {
    const u0 = f.garC + (s < 0 ? -w / 2 : 0), u1 = u0 + w / 2;
    fr(u0, 0.06, u1, 0.06); fr(u0, h - 0.06, u1, h - 0.06); fr(u0 + 0.06, 0, u0 + 0.06, h); fr(u1 - 0.06, 0, u1 - 0.06, h);
    if (lod <= 1) { fr(u0 + 0.1, 0.1, u1 - 0.1, h - 0.1); fr(u1 - 0.1, 0.1, u0 + 0.1, h - 0.1); }
  }
  kit.surface(L.metalDark, 0x2b2d2f);
  wallBox(ctx, wf, f.garC, h + 0.05, w * 2.1, 0.12, 0.12, 0);
}

function hayDoor(ctx, wf) {
  const { spec, kit } = ctx;
  if (ctx.flat) return;
  const top = wallTop(ctx.parts, [(wf.a[0] + wf.b[0]) / 2, (wf.a[1] + wf.b[1]) / 2], spec.E);
  if (top - spec.E < 2.6) return;
  const v = spec.E + 0.5, h = Math.min(1.8, top - spec.E - 1.4);
  kit.surface(L.wood, spec.walls.tint);
  wallBox(ctx, wf, wf.len / 2, v, 1.5, h, 0.07, 0.01, { skip: ['back'] });
  kit.surface(L.paint, 0xf2f0ea);
  kit.beam(wp(ctx, wf, wf.len / 2 - 0.75, v, 0.1), wp(ctx, wf, wf.len / 2 + 0.75, v + h, 0.1), 0.1, 0.04);
  kit.beam(wp(ctx, wf, wf.len / 2 + 0.75, v, 0.1), wp(ctx, wf, wf.len / 2 - 0.75, v + h, 0.1), 0.1, 0.04);
  kit.surface(L.wood, 0x6b5848);
  kit.beam(wp(ctx, wf, wf.len / 2, top - 0.5, 0), wp(ctx, wf, wf.len / 2, top - 0.5, 1.3), 0.25);
}

function penthouse(ctx) {
  const { spec, kit } = ctx;
  const top = ctx.parts.reduce((b, p) => (p.E > b.E ? p : b), ctx.parts[0]);
  const f = spec.frame;
  const c = top.tower ? centroid(top.poly) : [f.cx, f.cz];
  const sx = Math.min(10, f.L * 0.28), sz = Math.min(7, f.W * 0.3);
  kit.surface(L.metalPanel, 0x9aa3a6);
  kit.boxAt(c[0], ctx.y0 + top.E, c[1], sx, 3.6, sz, -f.angle);
  ctx.roofTop = Math.max(ctx.roofTop, top.E + 3.6);
  ctx.penthouse = { c, sx, sz };
}

function helipad(ctx) {
  const { spec, kit } = ctx;
  if (spec.area < 900) return;
  const top = ctx.parts.reduce((b, p) => (p.E > b.E ? p : b), ctx.parts[0]);
  const f = spec.frame;
  let c = top.tower ? centroid(top.poly) : [f.cx + f.ux * f.L * 0.25, f.cz + f.uz * f.L * 0.25];
  if (ctx.penthouse && dist(c, ctx.penthouse.c) < 9) c = [c[0] - f.ux * 9, c[1] - f.uz * 9];
  if (!pointInPolygon(c, top.poly) || distToRing(c, top.poly) < 6.5) return;
  const y = ctx.y0 + top.E;
  kit.surface(L.concrete, 0x6f706b);
  kit.cylinder([c[0], y, c[1]], 6, 0.25, 12, { top: true });
  kit.surface(L.paint, 0xf2f2ee);
  const ax = [f.ux, 0, f.uz], az = [f.vx, 0, f.vz];
  const P = (u, v) => [c[0] + f.ux * u + f.vx * v, y + 0.26, c[1] + f.uz * u + f.vz * v];
  kit.box(P(-1.3, 0), ax, az, 0.5, 0.02, 4); kit.box(P(1.3, 0), ax, az, 0.5, 0.02, 4); kit.box(P(0, 0), ax, az, 2.6, 0.02, 0.5);
  withProfile(ctx, 5, () => {
    kit.surface(L.paint, 0x3aff6a, KIND.lamp);
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; kit.boxAt(c[0] + Math.cos(a) * 5.8, y + 0.25, c[1] + Math.sin(a) * 5.8, 0.18, 0.12, 0.18); }
  });
}

function aviation(ctx) {
  const f = ctx.spec.frame;
  const top = ctx.roofTop;
  withProfile(ctx, 5, () => {
    ctx.kit.surface(L.paint, 0xff2a1a, KIND.beacon);
    for (const [u, v] of [[-1, -1], [1, 1]]) {
      const p = fromFrame(f, u * (f.L / 2 - 1.5) * 0.6, v * (f.W / 2 - 1.5) * 0.6);
      ctx.kit.boxAt(p[0], ctx.y0 + top + 0.3, p[1], 0.4, 0.4, 0.4);
    }
  });
}

function platform(ctx, wf) {
  const { spec, kit } = ctx;
  const ext = wf.len * 0.45;
  const depth = 4.2, h = 0.9;
  kit.surface(L.pavement, 0xb5b1a8);
  wallBox(ctx, wf, wf.len / 2, -spec.sink, wf.len + ext * 2, h + spec.sink, depth, 0);
  kit.surface(L.paint, 0xe0c040);
  wallBox(ctx, wf, wf.len / 2, h, wf.len + ext * 2, 0.01, 0.5, depth - 0.6);
  // canopies beyond the building ends
  for (const s of [-1, 1]) {
    const u = s < 0 ? -ext / 2 : wf.len + ext / 2;
    kit.surface(L.paint, spec.trimTint);
    const n = Math.max(2, Math.round(ext / 4.5));
    for (let i = 0; i < n; i++) { const uu = u - ext / 2 + 0.6 + (ext - 1.2) * i / Math.max(1, n - 1); const p = wp(ctx, wf, uu, h, depth - 0.8); kit.boxAt(p[0], p[1], p[2], 0.2, 3.0, 0.2, ryOf(wf.t)); }
    kit.surface(spec.roof.layer === L.membrane ? L.standingSeam : spec.roof.layer, spec.roof.tint);
    wallBox(ctx, wf, u, h + 3.0, ext, 0.15, depth + 0.4, -0.3);
  }
}

function canopyAlong(ctx, wf, { proj, h, frac, posts, lit, sign }) {
  const { kit, spec } = ctx;
  const len = wf.len * frac;
  const c = wf.f.doorC && frac < 0.99 ? Math.min(wf.len - len / 2, Math.max(len / 2, wf.f.doorC)) : wf.len / 2;
  kit.surface(L.metalDark, spec.era.from >= 2000 ? 0x3b3d3f : 0xcfcac0);
  wallBox(ctx, wf, c, h, len, 0.45, proj, 0);
  if (sign) { kit.surface(L.paint, sign, KIND.sign); withProfile(ctx, 5, () => wallBox(ctx, wf, c, h + 0.06, len * 0.98, 0.33, 0.02, proj)); }
  if (posts) {
    kit.surface(L.metalDark, 0x5c6266);
    const n = Math.max(2, Math.round(len / 6) + 1);
    for (let i = 0; i < n; i++) { const p = wp(ctx, wf, c - len / 2 + 0.3 + (len - 0.6) * i / (n - 1), -spec.sink, proj - 0.3); kit.boxAt(p[0], p[1], p[2], 0.25, h + spec.sink, 0.25, ryOf(wf.t)); }
  }
  if (lit) withProfile(ctx, 5, () => {
    kit.surface(L.paint, 0xfff1d8, KIND.lamp);
    const n = Math.max(1, Math.round(len / 5));
    for (let i = 0; i < n; i++) { const p = wp(ctx, wf, c - len / 2 + len * (i + 0.5) / n, h - 0.02, proj / 2); kit.boxAt(p[0], p[1], p[2], 0.8, 0.03, 0.8, ryOf(wf.t)); }
  });
}

function vestibule(ctx, wf) {
  const { spec, kit } = ctx;
  const w = Math.min(14, wf.len * 0.3), d = 3.2, h = Math.min(spec.E - 1, 5);
  const c = wf.f.doorC || wf.len / 2;
  kit.surface(spec.walls.layer, spec.walls.tint);
  wallBox(ctx, wf, c, -spec.sink, w, h + spec.sink, d, 0, { skip: ['back', 'front'] });
  kit.surface(L.paint, 0x2a3a44, KIND.glass);
  const a = wp(ctx, wf, c - w / 2 + 0.4, 0, d + 0.01), b = wp(ctx, wf, c + w / 2 - 0.4, 0, d + 0.01);
  kit.quad(a, b, [b[0], b[1] + h - 0.9, b[2]], [a[0], a[1] + h - 0.9, a[2]], null, [wf.n[0], 0, wf.n[1]]);
  kit.surface(spec.walls.layer, spec.walls.tint);
  const a2 = [a[0], a[1] + h - 0.9, a[2]], b2 = [b[0], b[1] + h - 0.9, b[2]];
  const A = wp(ctx, wf, c - w / 2, h, d + 0.01), B = wp(ctx, wf, c + w / 2, h, d + 0.01);
  const A0 = wp(ctx, wf, c - w / 2, -spec.sink, d + 0.01), B0 = wp(ctx, wf, c + w / 2, -spec.sink, d + 0.01);
  kit.quad(a2, b2, B, A, null, [wf.n[0], 0, wf.n[1]]);
  kit.quad(A0, a, a2, A, null, [wf.n[0], 0, wf.n[1]]); kit.quad(b, B0, B, b2, null, [wf.n[0], 0, wf.n[1]]);
}

function parapetSteps(ctx, wf) {
  const { spec, kit } = ctx;
  const top = spec.E + (ctx.parapet || 0);
  const spots = wf.len > 50 ? [0.12, 0.5, 0.88] : [0.5];
  kit.surface(spec.walls.layer, spec.walls.tint);
  for (const s of spots) wallBox(ctx, wf, wf.len * s, top - 1.0, Math.min(9, wf.len * 0.15), 2.6, 1.6, -1.2);
  ctx.roofTop = Math.max(ctx.roofTop, top + 1.6);
}

function terrace(ctx, wf) {
  if (!wf) return;
  const { spec, kit } = ctx;
  const width = Math.min(wf.len * 0.7, 16), depth = 3.6, deck = 0.35;
  const wallH = Math.min(spec.groundH + 0.3, spec.E - 0.3);
  const outerH = wallH - depth * Math.tan(10 * D2R);
  kit.surface(L.wood, 0x8a7a66);
  wallBox(ctx, wf, wf.len / 2, -spec.sink, width, deck + spec.sink, depth, 0, { skip: ['back'] });
  kit.surface(L.wood, 0x6b5848);
  const n = Math.max(2, Math.round(width / 3) + 1);
  for (let i = 0; i < n; i++) { const p = wp(ctx, wf, wf.len / 2 - width / 2 + 0.15 + (width - 0.3) * i / (n - 1), deck, depth - 0.2); kit.boxAt(p[0], p[1], p[2], 0.22, outerH - deck, 0.22, ryOf(wf.t)); }
  kit.surface(spec.roof.layer === L.membrane ? L.standingSeam : spec.roof.layer, spec.roof.tint);
  const A = wp(ctx, wf, wf.len / 2 - width / 2 - 0.2, wallH + 0.1, 0), B = wp(ctx, wf, wf.len / 2 + width / 2 + 0.2, wallH + 0.1, 0);
  const C = wp(ctx, wf, wf.len / 2 + width / 2 + 0.2, outerH + 0.1, depth + 0.2), D = wp(ctx, wf, wf.len / 2 - width / 2 - 0.2, outerH + 0.1, depth + 0.2);
  kit.quad(A, D, C, B, null, [0, 1, 0]);
  kit.surface(L.wood, 0x9a8a76);
  kit.quad(A, B, C, D, null, [0, -1, 0]);
}

function cartShed(ctx, wf) {
  const { kit, spec } = ctx;
  const p = wp(ctx, wf, wf.len / 2, 0, 9);
  const ax = [wf.t[0], 0, wf.t[1]], az = [wf.n[0], 0, wf.n[1]];
  kit.surface(L.wood, 0x6b5848);
  for (const sx of [-4.5, 4.5]) for (const sz of [-2, 2]) kit.box([p[0] + ax[0] * sx + az[0] * sz, ground(ctx, p[0], p[2]), p[2] + ax[2] * sx + az[2] * sz], ax, az, 0.2, 2.7, 0.2);
  kit.surface(L.standingSeam, spec.roof.tint);
  kit.box([p[0], ground(ctx, p[0], p[2]) + 2.7, p[2]], ax, az, 10, 0.15, 5);
}

function wallPacks(ctx) {
  for (const wf of ctx.wallFacades) {
    if (!wf.outer || wf.role === 'side' && wf.len < 20) continue;
    const n = Math.max(1, Math.floor(wf.len / 16));
    for (let i = 0; i < n; i++) {
      const p = wp(ctx, wf, wf.len * (i + 0.5) / n, Math.min(ctx.spec.E - 1, 5), 0.12);
      lampBox(ctx, p, 0.4, 0.25, 0.22, ryOf(wf.t), 0xe8f0ff, 5);
    }
  }
}

function flagpole(ctx, wf) {
  const { kit, spec } = ctx;
  const p = wp(ctx, wf, wf.len * 0.15, 0, 7);
  const gy = ground(ctx, p[0], p[2]);
  const h = spec.type === 'school' || spec.type === 'courthouse' ? 11 : 9;
  kit.surface(L.metalDark, 0xd0d4d8);
  kit.cylinder([p[0], gy - 0.3, p[2]], 0.07, h + 0.3, 6, { r2: 0.045 });
  kit.surface(L.metalDark, 0xc8a850);
  kit.boxAt(p[0], gy + h, p[2], 0.14, 0.14, 0.14);
  // a plain banner in navy/red/white bands (no emblem)
  const t = [wf.t[0], wf.t[1]];
  const bands = [0xb22234, 0xf2f2ee, 0x1f2f5a];
  for (let i = 0; i < 3; i++) {
    kit.surface(L.paint, bands[i]);
    const y1 = gy + h - 0.15 - i * 0.32, y0 = y1 - 0.32;
    const a = [p[0] + t[0] * 0.08, p[2] + t[1] * 0.08], b = [p[0] + t[0] * 1.6, p[2] + t[1] * 1.6];
    kit.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], null, [wf.n[0], 0, wf.n[1]]);
    kit.quad([b[0], y0, b[1]], [a[0], y0, a[1]], [a[0], y1, a[1]], [b[0], y1, b[1]], null, [-wf.n[0], 0, -wf.n[1]]);
  }
}

function hSign(ctx, wf) {
  const { kit, spec } = ctx;
  const v = Math.min(spec.E - 2.2, spec.groundH + 0.6);
  const u = wf.len * 0.8;
  kit.surface(L.paint, 0x1f4a9a, KIND.sign);
  withProfile(ctx, 5, () => wallBox(ctx, wf, u, v, 1.6, 1.6, 0.15, 0));
  kit.surface(L.paint, 0xffffff, KIND.sign);
  withProfile(ctx, 5, () => {
    wallBox(ctx, wf, u - 0.4, v + 0.3, 0.22, 1.0, 0.02, 0.15);
    wallBox(ctx, wf, u + 0.4, v + 0.3, 0.22, 1.0, 0.02, 0.15);
    wallBox(ctx, wf, u, v + 0.7, 0.6, 0.2, 0.02, 0.15);
  });
}

function steps(ctx, wf) {
  const { kit, spec } = ctx;
  if (!wf.f.doorW) return;
  kit.surface(L.stone, 0xd6cfc0);
  for (let s = 0; s < 3; s++) wallBox(ctx, wf, wf.f.doorC, -spec.sink, wf.f.doorW + 3 - s * 0.4, 0.17 * (3 - s) + spec.sink, 0.35 * (s + 1), 0, { skip: ['back'] });
}

function barrels(ctx, wf) {
  const { kit } = ctx;
  kit.surface(L.wood, 0x7a5a3a);
  for (let i = 0; i < 3; i++) {
    const p = wp(ctx, wf, wf.len * 0.2 + i * 0.85, 0, 1.0);
    kit.cylinder([p[0], ground(ctx, p[0], p[2]), p[2]], 0.33, 0.9, 8, { top: true, r2: 0.3 });
  }
}

function patio(ctx, wf) {
  const { kit } = ctx;
  const u = wf.len * 0.75, w = Math.min(7, wf.len * 0.4);
  kit.surface(L.metalDark, 0x2b2d2f);
  const a = wp(ctx, wf, u - w / 2, 0.9, 0), b = wp(ctx, wf, u - w / 2, 0.9, 3), c = wp(ctx, wf, u + w / 2, 0.9, 3), d = wp(ctx, wf, u + w / 2, 0.9, 0);
  kit.beam(a, b, 0.05); kit.beam(b, c, 0.05); kit.beam(c, d, 0.05);
  for (let i = 0; i < 3; i++) {
    const p = wp(ctx, wf, u - w / 2 + w * (i + 0.5) / 3, 0, 1.6);
    kit.surface(L.metalDark, 0x3b3d3f); kit.cylinder(p, 0.4, 0.75, 8, { top: true });
    kit.surface(L.paint, 0xe9e2d0); kit.cylinder([p[0], p[1] + 2.0, p[2]], 1.3, 0.35, 8, { top: false, r2: 0.05 });
    kit.surface(L.metalDark, 0x3b3d3f); kit.beam([p[0], p[1] + 0.75, p[2]], [p[0], p[1] + 2.3, p[2]], 0.04);
  }
}

// ------------------------------------------------------------------ open types

export function buildOpenType(ctx) {
  const t = ctx.spec.type;
  ctx.wallFacades = [];
  ctx.roofTop = ctx.spec.H;
  if (t === 'gazebo') gazebo(ctx);
  else if (t === 'picnic_pavilion') pavilion(ctx);
  else if (t === 'gas_canopy') gasCanopy(ctx);
  else if (t === 'park') park(ctx);
  else if (t === 'cemetery') cemetery(ctx);
  else if (t === 'stadium') stadium(ctx);
}

function gazebo(ctx) {
  const { spec, kit, lod } = ctx;
  const f = spec.frame;
  const r = Math.max(1.8, Math.min(f.L, f.W) / 2 - 0.2);
  const c = [f.cx, ground(ctx, f.cx, f.cz), f.cz];
  const n = 8, ph = -f.angle + Math.PI / 8;
  const deck = 0.5, postH = Math.max(2.4, Math.min(spec.H * 0.5, 2.8));
  kit.surface(L.wood, 0x8a7a66);
  kit.cylinder([c[0], c[1] - spec.sink, c[2]], r, deck + spec.sink, n, { phase: ph, top: true });
  kit.surface(L.paint, 0xf2f0ea);
  const P = (i, rr, y) => { const a = ph + i * Math.PI * 2 / n; return [c[0] + Math.cos(a) * rr, c[1] + y, c[2] + Math.sin(a) * rr]; };
  for (let i = 0; i < n; i++) {
    const p = P(i, r - 0.15, deck);
    kit.boxAt(p[0], p[1], p[2], 0.14, postH, 0.14, 0);
    if (lod <= 1 && i !== 0) {
      kit.beam(P(i, r - 0.15, deck + 0.9), P(i - 1, r - 0.15, deck + 0.9), 0.07);
      kit.beam(P(i, r - 0.15, deck + 0.1), P(i - 1, r - 0.15, deck + 0.1), 0.06);
    }
    if (lod <= 1) kit.beam(P(i, r - 0.15, deck + postH - 0.1), P(i + 1, r - 0.15, deck + postH - 0.1), 0.1, 0.18);
  }
  const roofH = Math.max(1.4, spec.H - deck - postH);
  kit.surface(spec.roof.layer === L.membrane ? L.asphaltShingle : spec.roof.layer, spec.roof.tint);
  const base = [c[0], c[1] + deck + postH, c[2]];
  spire(kit, base, (r + 0.45) * Math.cos(Math.PI / 8), roofH, -ph + Math.PI / 8 - Math.PI / 4 + Math.PI / 8, 8);
  // underside
  kit.surface(L.wood, 0xb09a80);
  const ring = Array.from({ length: n }, (_, i) => P(n - i, (r + 0.45), deck + postH));
  kit.poly(ring, null, [0, -1, 0]);
  if (lod <= 1) { kit.surface(L.paint, 0xf2f0ea); kit.cylinder([c[0], base[1] + roofH - 0.2, c[2]], 0.12, 0.8, 6); }
  ctx.roofTop = deck + postH + roofH;
  ctx.eaveRing = Array.from({ length: n }, (_, i) => P(i, r + 0.45, deck + postH - 0.05));
}

function pavilion(ctx) {
  const { spec, kit, lod } = ctx;
  const f = spec.frame;
  const gy = ground(ctx, f.cx, f.cz);
  const yb = gy;
  const clear = 2.9;
  const ring = orient([fromFrame(f, -f.L / 2, -f.W / 2), fromFrame(f, f.L / 2, -f.W / 2), fromFrame(f, f.L / 2, f.W / 2), fromFrame(f, -f.L / 2, f.W / 2)], true);
  kit.surface(L.concrete, 0xc9c6bf);
  kit.box([f.cx, yb - spec.sink, f.cz], [f.ux, 0, f.uz], [f.vx, 0, f.vz], f.L + 0.6, 0.15 + spec.sink, f.W + 0.6);
  kit.surface(L.wood, 0x6b5848);
  const nx = Math.max(2, Math.round(f.L / 3.6) + 1), nz = f.W > 8 ? 3 : 2;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    if (j > 0 && j < nz - 1 && i > 0 && i < nx - 1) continue;
    const p = fromFrame(f, -f.L / 2 + 0.3 + (f.L - 0.6) * i / (nx - 1), -f.W / 2 + 0.3 + (f.W - 0.6) * j / (nz - 1));
    kit.boxAt(p[0], yb + 0.15, p[1], 0.25, clear, 0.25, -f.angle);
  }
  const an = analyseFootprint(ring, []);
  const shape = spec.roofShape === 'hip' ? 'hip' : 'gable';
  const k = spec.k;
  const parts = buildParts(an, { shape, E: clear + 0.15, k, overhang: 0.5 });
  const pieces = roofPieces(parts);
  for (const pc of pieces) {
    kit.surface(spec.roof.layer === L.membrane ? L.standingSeam : spec.roof.layer, spec.roof.tint);
    kit.poly(pc.poly.map(([x, z]) => [x, yb + evalPlane(pc.plane, x, z), z]), pc.poly.map(([x, z]) => roofUv(pc.plane, x, z)), [-pc.plane.a, 1, -pc.plane.b]);
    kit.surface(L.wood, 0xa08a70);
    kit.poly(pc.poly.map(([x, z]) => [x, yb + evalPlane(pc.plane, x, z) - 0.14, z]), null, [0, -1, 0]);
  }
  // gable-end triangles stay open (real pavilions), fascia all round
  kit.surface(L.wood, 0x6b5848);
  for (const part of parts) {
    const e = part.ext;
    for (let i = 0; i < e.length; i++) {
      const a = e[i], b = e[(i + 1) % e.length];
      const ts = breakpoints(a, b, [part]);
      const prof = simplifyProfile(ts.map((s) => ({ t: s, h: partHeight(part, a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s) })));
      const len = dist(a, b), n = [(b[1] - a[1]) / len, -(b[0] - a[0]) / len];
      for (let q = 0; q < prof.length - 1; q++) {
        const A = [a[0] + (b[0] - a[0]) * prof[q].t, a[1] + (b[1] - a[1]) * prof[q].t], B = [a[0] + (b[0] - a[0]) * prof[q + 1].t, a[1] + (b[1] - a[1]) * prof[q + 1].t];
        kit.quad([A[0], yb + prof[q].h - 0.2, A[1]], [B[0], yb + prof[q + 1].h - 0.2, B[1]], [B[0], yb + prof[q + 1].h + 0.01, B[1]], [A[0], yb + prof[q].h + 0.01, A[1]], null, [n[0], 0, n[1]]);
      }
    }
    // tie beams along the top of the posts
    for (const v of [-f.W / 2 + 0.3, f.W / 2 - 0.3]) kit.beam([...fromFrame(f, -f.L / 2, v)].flatMap((x, i) => (i === 0 ? [x, yb + clear + 0.05] : [x])), [...fromFrame(f, f.L / 2, v)].flatMap((x, i) => (i === 0 ? [x, yb + clear + 0.05] : [x])), 0.2, 0.25);
  }
  if (lod <= 1) {
    kit.surface(L.wood, 0x8a6a4a);
    const tables = Math.max(1, Math.floor((f.L - 1) / 2.8));
    for (let i = 0; i < tables; i++) {
      const p = fromFrame(f, -f.L / 2 + (f.L) * (i + 0.5) / tables, 0);
      kit.boxAt(p[0], yb + 0.15 + 0.72, p[1], 0.8, 0.06, 1.8, -f.angle + Math.PI / 2);
      for (const s of [-0.62, 0.62]) { const q = [p[0] + f.ux * s, p[1] + f.uz * s]; kit.boxAt(q[0], yb + 0.15 + 0.43, q[1], 0.28, 0.05, 1.8, -f.angle + Math.PI / 2); }
      kit.boxAt(p[0], yb + 0.15, p[1], 0.5, 0.72, 0.1, -f.angle + Math.PI / 2);
    }
  }
  ctx.roofTop = clear + 0.15 + (Math.max(...pieces.flatMap((pc) => pc.poly.map(([x, z]) => evalPlane(pc.plane, x, z)))) - clear - 0.15);
  ctx.eaveRing = parts[0].ext.map(([x, z]) => [x, yb + partHeight(parts[0], x, z) - 0.1, z]);
}

function gasCanopy(ctx) {
  const { spec } = ctx;
  const f = spec.frame;
  canopySlab(ctx, [f.cx, f.cz], [f.ux, f.uz], f.L, f.W, Math.max(4.2, spec.H - 1.1), true);
  ctx.roofTop = spec.H;
}

function park(ctx) {
  const { spec, kit, lod } = ctx;
  const outer = spec.outer;
  const r = ctx.R('park');
  // perimeter path (offset inward) draped on the ground
  const inset = Math.min(5, Math.sqrt(spec.area) * 0.12);
  const path = offsetRing(outer, inset), path2 = offsetRing(outer, inset + 2);
  if (area(path2) > 30 && lod <= 2) {
    kit.surface(L.pavement, 0xc9c3b4);
    for (let i = 0; i < path.length; i++) {
      const j = (i + 1) % path.length;
      const P = (p) => [p[0], ground(ctx, p[0], p[1]) + 0.05, p[1]];
      kit.quad(P(path[i]), P(path2[i]), P(path2[j]), P(path[j]), null, [0, 1, 0]);
    }
  }
  if (lod > 1) return;
  // benches and lamps along the path
  let acc = 0;
  for (let i = 0; i < path.length; i++) {
    const a = path[i], b = path[(i + 1) % path.length];
    const len = dist(a, b);
    const t = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], n = [-t[1], t[0]];
    for (let s = (12 - acc % 12); s < len; s += 12) {
      const p = [a[0] + t[0] * s, a[1] + t[1] * s];
      const k2 = Math.round((acc + s) / 12);
      if (k2 % 2 === 0) {
        const q = [p[0] - n[0] * 0.8, p[1] - n[1] * 0.8];
        kit.surface(L.wood, 0x6b4a2e);
        kit.boxAt(q[0], ground(ctx, q[0], q[1]) + 0.42, q[1], 1.6, 0.06, 0.45, ryOf(t));
        kit.boxAt(q[0] - n[0] * 0.22, ground(ctx, q[0], q[1]) + 0.45, q[1] - n[1] * 0.22, 1.6, 0.4, 0.05, ryOf(t));
        kit.surface(L.metalDark, 0x2b2d2f);
        for (const sx of [-0.7, 0.7]) kit.boxAt(q[0] + t[0] * sx, ground(ctx, q[0], q[1]), q[1] + t[1] * sx, 0.06, 0.42, 0.45, ryOf(t));
      } else {
        const q = [p[0] + n[0] * 1.6, p[1] + n[1] * 1.6];
        const gy = ground(ctx, q[0], q[1]);
        kit.surface(L.metalDark, 0x24302a);
        kit.cylinder([q[0], gy, q[1]], 0.06, 3.6, 6);
        lampBox(ctx, [q[0], gy + 3.6, q[1]], 0.35, 0.4, 0.35, 0, 0xfff1d8, 5);
      }
    }
    acc += len;
  }
  // playground near the middle
  if (spec.area > 1200) {
    const c = centroid(outer);
    const gy = ground(ctx, c[0], c[1]);
    const f = spec.frame;
    kit.surface(L.paint, 0x3a6ad9);
    const P = (u, v) => [c[0] + f.ux * u + f.vx * v, c[1] + f.uz * u + f.vz * v];
    for (const s of [-1.6, 1.6]) {
      const a = P(s, -1.2), b = P(s, 1.2), m = P(s, 0);
      kit.beam([a[0], gy, a[1]], [m[0], gy + 2.4, m[1]], 0.08); kit.beam([b[0], gy, b[1]], [m[0], gy + 2.4, m[1]], 0.08);
    }
    const m0 = P(-1.6, 0), m1 = P(1.6, 0);
    kit.beam([m0[0], gy + 2.4, m0[1]], [m1[0], gy + 2.4, m1[1]], 0.1);
    kit.surface(L.metalDark, 0x2b2d2f);
    for (const s of [-0.6, 0.6]) { const q = P(s, 0); kit.beam([q[0] - 0.2 * f.ux, gy + 2.4, q[1] - 0.2 * f.uz], [q[0] - 0.2 * f.ux, gy + 0.5, q[1] - 0.2 * f.uz], 0.02); kit.beam([q[0] + 0.2 * f.ux, gy + 2.4, q[1] + 0.2 * f.uz], [q[0] + 0.2 * f.ux, gy + 0.5, q[1] + 0.2 * f.uz], 0.02); kit.boxAt(q[0], gy + 0.45, q[1], 0.5, 0.05, 0.22, -f.angle); }
    // slide
    kit.surface(L.paint, 0xe0a030);
    const s0 = P(4, -1), s1 = P(4, 2.6);
    kit.boxAt(s0[0], gy, s0[1], 1.2, 1.8, 1.2, -f.angle);
    kit.beam([s0[0], gy + 1.8, s0[1]], [s1[0], gy + 0.3, s1[1]], 0.6, 0.06);
  }
  if (spec.area > 4000) {
    // small restroom building
    const f = spec.frame;
    const c = fromFrame(f, f.L * 0.25, 0);
    if (pointInPolygon(c, outer)) gableBox(ctx, [c[0], ground(ctx, c[0], c[1]), c[1]], [f.ux, 0, f.uz], [f.vx, 0, f.vz], 6, 4, 2.8, 1.2, 0xb5ab98, 0x5d6266);
  }
  void r;
}

function cemetery(ctx) {
  const { spec, kit, lod } = ctx;
  const f = spec.frame;
  const r = ctx.R('cemetery');
  const outer = spec.outer;
  if (lod <= 2) {
    const du = 2.2, dv = 3.4;
    const tints = [0x9a9c9e, 0xb5b3ad, 0x7f8285, 0xc9c6bf, 0x8a8478, 0x5c5f63];
    let count = 0;
    for (let u = -f.L / 2 + 2; u < f.L / 2 - 1.5; u += du) {
      for (let v = -f.W / 2 + 2.5; v < f.W / 2 - 1.5; v += dv) {
        const p = fromFrame(f, u + r.range(-0.15, 0.15), v + r.range(-0.1, 0.1));
        if (!pointInPolygon(p, outer) || distToRing(p, outer) < 1.5) continue;
        if (r.chance(0.18)) continue;
        if (lod === 2 && count++ % 2) continue;
        const gy = ground(ctx, p[0], p[1]);
        kit.surface(L.stone, r.pick(tints));
        const kind = r.next();
        const ry = -f.angle + Math.PI / 2 + r.range(-0.05, 0.05);
        if (kind < 0.08 && lod <= 1) {
          kit.boxAt(p[0], gy - 0.1, p[1], 0.7, 0.5, 0.7, ry);
          kit.boxAt(p[0], gy + 0.4, p[1], 0.38, 1.6, 0.38, ry);
          spire(kit, [p[0], gy + 2.0, p[1]], 0.19, 0.45, ry, 4);
        } else if (kind < 0.55 || lod > 1) {
          kit.boxAt(p[0], gy - 0.1, p[1], 0.15, r.range(0.6, 1.0), r.range(0.5, 0.8), ry);
        } else {
          const h = r.range(0.45, 0.7), w = r.range(0.5, 0.7);
          kit.boxAt(p[0], gy - 0.1, p[1], 0.16, h, w, ry);
          if (lod === 0) { const pts = 6; const cc = [p[0], gy - 0.1 + h, p[1]]; for (let i = 0; i < pts; i++) { const a0 = Math.PI * i / pts, a1 = Math.PI * (i + 1) / pts; const ax = [Math.cos(ry) * 0 + -Math.sin(ry), 0, -Math.cos(ry)]; void ax; } kit.boxAt(cc[0], cc[1], cc[2], 0.16, w * 0.18, w * 0.8, ry); }
        }
      }
    }
  }
  // fence with a gate on the front edge
  if (lod <= 1) {
    kit.surface(L.metalDark, 0x1d1f21);
    const ring = outer;
    const fe = spec.frontEdge;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const len = dist(a, b);
      const t = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      const segs = i === fe ? [[0, len / 2 - 2], [len / 2 + 2, len]] : [[0, len]];
      for (const [s0, s1] of segs) {
        if (s1 - s0 < 0.3) continue;
        const P = (s, y) => [a[0] + t[0] * s, ground(ctx, a[0] + t[0] * s, a[1] + t[1] * s) + y, a[1] + t[1] * s];
        kit.beam(P(s0, 1.2), P(s1, 1.2), 0.05); kit.beam(P(s0, 0.25), P(s1, 0.25), 0.05);
        const np = Math.max(1, Math.round((s1 - s0) / 2.5));
        for (let k = 0; k <= np; k++) { const s = s0 + (s1 - s0) * k / np; kit.beam(P(s, -0.2), P(s, 1.35), 0.07); }
      }
      if (i === fe) {
        kit.surface(L.brick, 0x8e4a36);
        for (const s of [len / 2 - 2.3, len / 2 + 2.3]) { const p = [a[0] + t[0] * s, a[1] + t[1] * s]; kit.boxAt(p[0], ground(ctx, p[0], p[1]) - 0.2, p[1], 0.6, 2.1, 0.6, ryOf(t)); }
        kit.surface(L.metalDark, 0x1d1f21);
      }
    }
  }
}

function stadium(ctx) {
  const { spec, kit, lod } = ctx;
  const f = spec.frame;
  const gy = ground(ctx, f.cx, f.cz);
  const fieldL = Math.min(110, f.L * 0.78), fieldW = Math.min(55, f.W * 0.5);
  kit.surface(L.grass, 0x4a8a3a);
  kit.box([f.cx, gy - spec.sink, f.cz], [f.ux, 0, f.uz], [f.vx, 0, f.vz], fieldL + 6, 0.08 + spec.sink, fieldW + 6);
  if (lod <= 1) {
    kit.surface(L.paint, 0xf2f2ee);
    const P = (u, v) => [f.cx + f.ux * u + f.vx * v, gy + 0.09, f.cz + f.uz * u + f.vz * v];
    const line = (u0, v0, u1, v1) => { const a = P(u0, v0), b = P(u1, v1); const d = [b[0] - a[0], b[2] - a[2]]; const l = Math.hypot(...d); const n = [-d[1] / l * 0.06, d[0] / l * 0.06]; kit.quad([a[0] - n[0], a[1], a[2] - n[1]], [a[0] + n[0], a[1], a[2] + n[1]], [b[0] + n[0], b[1], b[2] + n[1]], [b[0] - n[0], b[1], b[2] - n[1]], null, [0, 1, 0]); };
    const hl = fieldL / 2, hw = fieldW / 2;
    line(-hl, -hw, hl, -hw); line(-hl, hw, hl, hw); line(-hl, -hw, -hl, hw); line(hl, -hw, hl, hw);
    for (let i = 1; i < 10; i++) line(-hl + fieldL * i / 10, -hw, -hl + fieldL * i / 10, hw);
  }
  // grandstands on both long sides: stepped rows
  const rows = Math.max(4, Math.min(24, Math.floor((spec.H - 1) / 0.42)));
  const standL = fieldL * 0.8;
  for (const side of [-1, 1]) {
    if (side > 0 && f.W < 60 && ((spec.seed >> 3) & 1)) continue; // small stadiums: one side
    const v0 = side * (fieldW / 2 + 4);
    kit.surface(L.concrete, 0xb5b1a8);
    for (let rI = 0; rI < rows; rI++) {
      const y = gy + 0.5 + rI * 0.42;
      const v = v0 + side * rI * 0.8;
      const P = (u, vv, yy) => [f.cx + f.ux * u + f.vx * vv, yy, f.cz + f.uz * u + f.vz * vv];
      const nOut = [-side * f.vx, 0, -side * f.vz];
      kit.quad(P(-standL / 2, v, y - 0.42), P(standL / 2, v, y - 0.42), P(standL / 2, v, y), P(-standL / 2, v, y), null, nOut);
      kit.surface(L.paint, rI % 2 ? 0x8d969c : 0x7a828a);
      kit.quad(P(-standL / 2, v, y), P(standL / 2, v, y), P(standL / 2, v + side * 0.8, y), P(-standL / 2, v + side * 0.8, y), null, [0, 1, 0]);
      kit.surface(L.concrete, 0xb5b1a8);
    }
    // back wall and end walls
    const vb = v0 + side * rows * 0.8, ytop = gy + 0.5 + rows * 0.42;
    const P = (u, vv, yy) => [f.cx + f.ux * u + f.vx * vv, yy, f.cz + f.uz * u + f.vz * vv];
    kit.quad(P(-standL / 2, vb, gy - spec.sink), P(standL / 2, vb, gy - spec.sink), P(standL / 2, vb, ytop), P(-standL / 2, vb, ytop), null, [side * f.vx, 0, side * f.vz]);
    for (const e of [-1, 1]) kit.poly([P(e * standL / 2, v0, gy - spec.sink), P(e * standL / 2, vb, gy - spec.sink), P(e * standL / 2, vb, ytop), P(e * standL / 2, v0, gy + 0.5)], null, [e * f.ux, 0, e * f.uz]);
    if (side < 0 && lod <= 2) {
      // press box on top
      const c = P(0, vb - side * 2, ytop);
      kit.surface(L.metalPanel, 0xd9d6cf);
      kit.box(c, [f.ux, 0, f.uz], [f.vx, 0, f.vz], Math.min(24, standL * 0.3), 3.2, 4);
      kit.surface(L.paint, 0x2a3a44, KIND.glass);
      const g0 = P(-Math.min(24, standL * 0.3) / 2 + 0.3, vb - side * 0.01 - side * 0 + side * 0, ytop + 1.2);
      void g0;
      const gc = P(0, vb - side * 2 - side * 2.01, ytop + 1.0);
      kit.box(gc, [f.ux, 0, f.uz], [f.vx, 0, f.vz], Math.min(24, standL * 0.3) - 0.6, 1.6, 0.02);
    }
  }
  // light towers at the corners
  const towerH = Math.max(24, spec.H * 2);
  for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const p = fromFrame(f, su * (fieldL / 2 + 2), sv * (fieldW / 2 + 2));
    const g = ground(ctx, p[0], p[1]);
    kit.surface(L.metalDark, 0x8d969c);
    kit.cylinder([p[0], g - 0.3, p[1]], 0.35, towerH + 0.3, lod <= 1 ? 8 : 6, { r2: 0.22 });
    const toC = Math.atan2(f.cz - p[1], f.cx - p[0]);
    kit.surface(L.metalDark, 0x3b3d3f);
    kit.boxAt(p[0], g + towerH, p[1], 0.4, 2.2, 3.6, -toC);
    withProfile(ctx, 5, () => {
      kit.surface(L.paint, 0xf4f8ff, KIND.lamp);
      kit.boxAt(p[0] + Math.cos(toC) * 0.22, g + towerH + 0.15, p[1] + Math.sin(toC) * 0.22, 0.05, 1.9, 3.3, -toC);
    });
  }
  ctx.roofTop = towerH + 2.2;
  void WIN; void toFrame;
}
