// buildBuildingData(spec, lod): geometry arrays for one building at one level of detail (pure; no three.js objects).
import { Kit, KIND } from './kit.js';
import { L, GROUND, WIN } from './eras.js';
import { analyseFootprint, buildParts, roofPieces, partHeight, wallTop, breakpoints, simplifyProfile, evalPlane, PITCHED } from './roof.js';
import { simplifyRing, area, orient, offsetRing, dist, fromFrame, distToRing, convexDifference, pointInPolygon, frameExtent, makeFrame } from './polygon.js';
import { wallFacade, windowRects } from './facade.js';
import { addDetails } from './details.js';
import { addFeatures, buildOpenType } from './features.js';
import { addDecorations } from './decorations.js';
import { makeRng, mixSeed } from './rng.js';

const FASCIA = 0.2;

export function buildBuildingData(spec, lod = spec.lod) {
  const kit = new Kit();
  kit.seed = spec.seed & 255; kit.profile = spec.profile; kit.frame = spec.window.frame;
  const ctx = { spec, lod, kit, y0: spec.baseY, rng: (tag) => makeRng(mixSeed(spec.seed, tag, lod > 1 ? 'far' : 'near')) };
  ctx.R = (tag) => makeRng(mixSeed(spec.seed, tag)); // LOD-independent draws
  if (spec.typeInfo.open) {
    buildOpenType(ctx);
  } else {
    massing(ctx);
    walls(ctx);
    roofs(ctx);
    if (lod <= 1) overhangs(ctx);
    parapets(ctx);
    if (lod <= 1) plinth(ctx);
    if (lod === 0) addDetails(ctx);
    addFeatures(ctx);
  }
  if (spec.decorate && lod <= 2) addDecorations(ctx);
  const a = kit.toArrays();
  return { ...a, lod, roofTop: ctx.roofTop ?? spec.H, parts: ctx.parts?.length || 0, mode: ctx.mode || 'open' };
}

// ------------------------------------------------------------------ massing

function massing(ctx) {
  const { spec, lod } = ctx;
  let outer = spec.outer, holes = spec.holes;
  let allowParts = true;
  if (lod === 2) {
    outer = orient(simplifyRing(outer, 0.5), true);
    holes = holes.filter((h) => area(h) > 10).map((h) => orient(simplifyRing(h, 0.5), false));
  } else if (lod === 3) {
    allowParts = simplifyRing(outer, 1.5).length <= 8;
    holes = holes.filter((h) => area(h) > 0.15 * area(outer)).map((h) => orient(simplifyRing(h, 1.5), false));
    if (spec.frame && (area(outer) / (spec.frame.L * spec.frame.W) > 0.72 || outer.length > 10) && !holes.length) {
      const f = spec.frame;
      outer = orient([fromFrame(f, -f.L / 2, -f.W / 2), fromFrame(f, f.L / 2, -f.W / 2), fromFrame(f, f.L / 2, f.W / 2), fromFrame(f, -f.L / 2, f.W / 2)], true);
    } else outer = orient(simplifyRing(outer, 1.5), true);
  }
  const an = analyseFootprint(outer, holes, { ridgeDeg: spec.ridgeDir, allowParts });
  let shape = spec.roofShape;
  if (shape === 'arched' && an.mode !== 'rect') shape = 'gable';
  if (shape === 'sawtooth' && (an.mode !== 'rect' || lod === 3)) shape = lod === 3 ? 'flat' : 'flat';
  if (shape === 'sawtooth' && lod === 3) shape = 'flat';
  const parts = buildParts(an, {
    shape, E: spec.E, k: spec.k, overhang: lod <= 1 ? spec.overhang : 0, mansardRise: spec.mansardRise,
    archRise: spec.archRise,
  });
  parts.forEach((p) => { p.E = spec.E; p.flat = p.planes.every((pl) => Math.abs(pl.a) < 1e-9 && Math.abs(pl.b) < 1e-9); });
  // stepped massing for flat institutional / highrise buildings
  const f = an.frame;
  const T = spec.typeInfo;
  const flat = !PITCHED.includes(shape);
  if (flat && lod <= 2) {
    const extra = [];
    if (T.features.includes('setback') && spec.levels >= 12 && f.L > 20 && f.W > 16) {
      const podE = spec.groundH + 2 * spec.upperH + 0.3;
      parts.forEach((p) => { p.planes = [{ a: 0, b: 0, c: podE }]; p.E = podE; });
      const inset = Math.min(f.L, f.W) * 0.17;
      extra.push({ u0: -f.L / 2 + inset, u1: f.L / 2 - inset, v0: -f.W / 2 + inset, v1: f.W / 2 - inset, E: spec.E - spec.parapet });
      ctx.setback = true;
    } else if (T.features.includes('wings') && spec.levels >= 3 && f.L > 36) {
      const lowLevels = Math.max(2, Math.round(spec.levels * 0.55));
      const lowE = spec.groundH + (lowLevels - 1) * spec.upperH + 0.3;
      if (lowE < spec.E - 2) {
        parts.forEach((p) => { p.planes = [{ a: 0, b: 0, c: lowE }]; p.E = lowE; });
        extra.push({ u0: -f.L * 0.17, u1: f.L * 0.17, v0: -f.W / 2, v1: f.W / 2, E: spec.E - spec.parapet });
      }
    }
    for (const r of extra) {
      const poly = orient([fromFrame(f, r.u0, r.v0), fromFrame(f, r.u1, r.v0), fromFrame(f, r.u1, r.v1), fromFrame(f, r.u0, r.v1)], true);
      // keep only if inside the footprint (corners)
      if (!poly.every((p) => pointInPolygon(p, outer, holes) || distToRing(p, outer) < 0.1)) continue;
      parts.push({ poly, ext: poly, planes: [{ a: 0, b: 0, c: r.E }], convex: true, pieces: [poly], E: r.E, flat: true, tower: true });
    }
  } else if (flat) {
    // LOD3: flat roof at the real eave
  }
  if (flat) parts.forEach((p) => { if (!p.tower) { const c = p.planes[0].c; if (Math.abs(c - spec.E) < 1e-6) p.planes = [{ a: 0, b: 0, c: spec.E }]; } });
  ctx.an = an; ctx.parts = parts; ctx.shape = shape; ctx.flat = flat; ctx.mode = an.mode;
  ctx.wallRing = an.wallRing; ctx.holes = holes;
  ctx.parapet = flat && lod <= 2 ? spec.parapet : 0;
  ctx.frontIdx = mapFront(spec, an.wallRing);
  ctx.roofTop = Math.max(...parts.map((p) => Math.max(...p.planes.map((pl) => pl.c)))) ;
}

function mapFront(spec, ring) {
  const o = spec.outer, i = spec.frontEdge;
  const m = [(o[i][0] + o[(i + 1) % o.length][0]) / 2, (o[i][1] + o[(i + 1) % o.length][1]) / 2];
  const a = o[i], b = o[(i + 1) % o.length];
  const nx = b[1] - a[1], nz = -(b[0] - a[0]);
  let best = 0, bs = -Infinity;
  for (let j = 0; j < ring.length; j++) {
    const p = ring[j], q = ring[(j + 1) % ring.length];
    const mm = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const len = dist(p, q);
    const qnx = q[1] - p[1], qnz = -(q[0] - p[0]);
    const align = (nx * qnx + nz * qnz) / ((Math.hypot(nx, nz) * Math.hypot(qnx, qnz)) || 1);
    const s = align * 10 - dist(mm, m) + Math.min(len, 6) * 0.2;
    if (s > bs) { bs = s; best = j; }
  }
  return best;
}

// ------------------------------------------------------------------ walls

function edgeInfo(ring, i) {
  const a = ring[i], b = ring[(i + 1) % ring.length];
  const len = dist(a, b);
  const t = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  const n = [t[1], -t[0]];
  return { a, b, len, t, n };
}

function eaveAt(ctx, p) {
  let e = -Infinity;
  for (const part of ctx.parts) if (pointInPolygon(p, part.poly) || distToRing(p, part.poly) < 0.08) e = Math.max(e, part.E);
  return Number.isFinite(e) ? e : ctx.spec.E;
}

function walls(ctx) {
  const { spec, kit, parts } = ctx;
  const y0 = ctx.y0, yb = y0 - spec.sink;
  const rings = [{ ring: ctx.wallRing, outer: true }, ...ctx.holes.map((h) => ({ ring: h, outer: false }))];
  const front = edgeInfo(ctx.wallRing, ctx.frontIdx);
  ctx.front = front;
  ctx.wallFacades = [];
  for (const { ring, outer } of rings) {
    for (let i = 0; i < ring.length; i++) {
      const e = edgeInfo(ring, i);
      if (e.len < 0.05) continue;
      let role = 'side';
      if (outer && i === ctx.frontIdx) role = 'front';
      else {
        const d = e.n[0] * front.n[0] + e.n[1] * front.n[1];
        if (d < -0.7) role = 'rear';
      }
      const mid = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2];
      const topV = eaveAt(ctx, mid);
      const f = wallFacade(spec, { len: e.len, role }, topV);
      if (ctx.lod === 3 && f.ground !== GROUND.same) { /* keep doors/storefronts at all LODs */ }
      ctx.wallFacades.push({ ...e, f, role, ring, i, outer });
      kit.surface(spec.walls.layer, spec.walls.tint).facade({ ...f, len: e.len });
      const ts = breakpoints(e.a, e.b, parts);
      let prof = ts.map((t) => {
        const p = [e.a[0] + (e.b[0] - e.a[0]) * t, e.a[1] + (e.b[1] - e.a[1]) * t];
        return { t, h: wallTop(parts, p, spec.E) + ctx.parapet };
      });
      prof = simplifyProfile(prof);
      emitWall(kit, e, prof, y0, yb);
    }
  }
  // interior part walls (exposed gable ends above lower roofs, towers, sawtooth glazing)
  if (parts.length > 1) {
    parts.forEach((part, pi) => {
      const ring = part.poly;
      for (let i = 0; i < ring.length; i++) {
        const e = edgeInfo(ring, i);
        if (e.len < 0.3) continue;
        const others = parts.filter((_, j) => j !== pi);
        const ts = breakpoints(e.a, e.b, parts);
        const prof = [];
        let anyExposed = false;
        for (const t of ts) {
          const p = [e.a[0] + (e.b[0] - e.a[0]) * t, e.a[1] + (e.b[1] - e.a[1]) * t];
          const own = partHeight(part, p[0], p[1]) + (part.flat ? ctx.parapet : 0);
          const oth = wallTop(others, p, -Infinity);
          const onB = distToRing(p, ctx.wallRing) < 0.06;
          prof.push({ t, h: own, exposed: own > oth + 0.05, onB });
        }
        // drop segments whose midpoint lies on the footprint boundary (already walled) or is hidden
        for (let k = 0; k < prof.length - 1; k++) {
          const tm = (prof[k].t + prof[k + 1].t) / 2;
          const pm = [e.a[0] + (e.b[0] - e.a[0]) * tm, e.a[1] + (e.b[1] - e.a[1]) * tm];
          const onB = distToRing(pm, ctx.wallRing) < 0.06;
          const ownM = partHeight(part, pm[0], pm[1]) + (part.flat ? ctx.parapet : 0);
          const othM = wallTop(others, pm, -Infinity);
          prof[k].draw = !onB && (prof[k].exposed || prof[k + 1].exposed || ownM > othM + 0.05);
          if (prof[k].draw) anyExposed = true;
        }
        if (!anyExposed) continue;
        const saw = part.saw && e.n[0] * -ctx.an.frame.ux + e.n[1] * -ctx.an.frame.uz > 0.9;
        const topV = part.E;
        const f = wallFacade(spec, { len: e.len, role: 'side', interior: true, clerestory: saw, clerestoryH: Math.max(0.6, spec.E * 0 + (partHeight(part, e.a[0], e.a[1]) - spec.E) - 0.6) }, topV);
        kit.surface(spec.walls.layer, spec.walls.tint).facade({ ...f, len: e.len });
        for (let k = 0; k < prof.length - 1; k++) {
          if (!prof[k].draw) continue;
          emitWall(kit, e, [prof[k], prof[k + 1]], y0, saw ? y0 + spec.E - 0.3 : y0 + 0.2);
        }
      }
    });
  }
}

function emitWall(kit, e, prof, y0, yb) {
  for (let k = 0; k < prof.length - 1; k++) {
    const p = prof[k], q = prof[k + 1];
    const A = [e.a[0] + (e.b[0] - e.a[0]) * p.t, e.a[1] + (e.b[1] - e.a[1]) * p.t];
    const B = [e.a[0] + (e.b[0] - e.a[0]) * q.t, e.a[1] + (e.b[1] - e.a[1]) * q.t];
    const ua = p.t * e.len, ub = q.t * e.len;
    const ha = y0 + p.h, hb = y0 + q.h;
    if (ha <= yb + 1e-3 && hb <= yb + 1e-3) continue;
    kit.quad([A[0], yb, A[1]], [B[0], yb, B[1]], [B[0], hb, B[1]], [A[0], ha, A[1]],
      [[ua, yb - y0], [ub, yb - y0], [ub, hb - y0], [ua, ha - y0]], [e.n[0], 0, e.n[1]]);
  }
}

// ------------------------------------------------------------------ roofs

export function roofUv(pl, x, z) {
  const g = Math.hypot(pl.a, pl.b);
  if (g < 1e-6) return [x, z];
  const dx = -pl.a / g, dz = -pl.b / g; // downslope
  const across = [-dz, dx];
  const s = Math.sqrt(1 + g * g);
  return [x * across[0] + z * across[1], -(x * dx + z * dz) * s];
}

function roofs(ctx) {
  const { spec, kit } = ctx;
  const pieces = roofPieces(ctx.parts);
  ctx.roofPieces = pieces;
  let top = -Infinity;
  for (const pc of pieces) {
    const pl = pc.plane;
    const flatPl = Math.abs(pl.a) < 1e-9 && Math.abs(pl.b) < 1e-9;
    const membrane = flatPl && (ctx.flat || ctx.parts[pc.part].flat || ctx.shape === 'mansard' || ctx.parts[pc.part].tower);
    if (membrane) kit.surface(L.membrane, ctx.flat ? spec.roof.tint : 0xa9aaa5); else kit.surface(spec.roof.layer, spec.roof.tint);
    const pts = pc.poly.map(([x, z]) => { const h = evalPlane(pl, x, z); top = Math.max(top, h); return [x, ctx.y0 + h, z]; });
    const uvs = pc.poly.map(([x, z]) => roofUv(pl, x, z));
    kit.poly(pts, uvs, [-pl.a, 1, -pl.b]);
  }
  ctx.roofTop = top;
}

function overhangs(ctx) {
  const { spec, kit } = ctx;
  if (!(spec.overhang > 0) || ctx.flat) return;
  for (let pi = 0; pi < ctx.parts.length; pi++) {
    const part = ctx.parts[pi];
    if (part.ext === part.poly || part.flat) continue;
    // soffit: roof pieces of this part outside its wall polygon, lowered by the fascia depth
    kit.surface(L.paint, spec.trimTint);
    for (const pc of ctx.roofPieces) {
      if (pc.part !== pi) continue;
      for (const d of convexDifference(pc.poly, part.poly)) {
        const pts = d.map(([x, z]) => [x, ctx.y0 + evalPlane(pc.plane, x, z) - FASCIA, z]);
        kit.poly(pts, null, [0, -1, 0]);
      }
    }
    // fascia along the extended outline where the roof overhangs
    const ring = part.ext;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const len = dist(a, b);
      if (len < 0.05) continue;
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      if (distToRing(mid, part.poly) < 0.02) continue; // no overhang on this side
      const t = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      const n = [t[1], -t[0]];
      const ts = breakpoints(a, b, [part]);
      const prof = simplifyProfile(ts.map((s) => ({ t: s, h: partHeight(part, a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s) })));
      for (let k = 0; k < prof.length - 1; k++) {
        const p = prof[k], q = prof[k + 1];
        const A = [a[0] + (b[0] - a[0]) * p.t, a[1] + (b[1] - a[1]) * p.t], B = [a[0] + (b[0] - a[0]) * q.t, a[1] + (b[1] - a[1]) * q.t];
        const ya = ctx.y0 + p.h, yb = ctx.y0 + q.h;
        kit.quad([A[0], ya - FASCIA - 0.02, A[1]], [B[0], yb - FASCIA - 0.02, B[1]], [B[0], yb + 0.01, B[1]], [A[0], ya + 0.01, A[1]], null, [n[0], 0, n[1]]);
      }
    }
  }
}

function parapets(ctx) {
  const { spec, kit, lod } = ctx;
  if (!ctx.parapet) return;
  const P = ctx.parapet;
  const th = 0.22;
  const rings = [ctx.wallRing, ...ctx.holes];
  for (const ring of rings) {
    const inner = lod <= 1 ? offsetRing(ring, th) : ring;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const ia = inner[i], ib = inner[(i + 1) % ring.length];
      const ha = wallTop(ctx.parts, a, spec.E), hb = wallTop(ctx.parts, b, spec.E);
      const midTop = wallTop(ctx.parts, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], spec.E);
      if (Math.abs(ha - midTop) > 0.05 || Math.abs(hb - midTop) > 0.05) continue; // steps: skip the inner face
      const len = dist(a, b);
      const t = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      const nIn = [-t[1], t[0]];
      kit.surface(spec.walls.layer, spec.walls.tint);
      const y1 = ctx.y0 + midTop, y2 = y1 + P;
      kit.quad([ia[0], y1, ia[1]], [ib[0], y1, ib[1]], [ib[0], y2, ib[1]], [ia[0], y2, ia[1]], null, [nIn[0], 0, nIn[1]]);
      if (lod <= 1) {
        kit.surface(L.concrete, spec.historic ? 0xd9d2c0 : 0xb9b6ae);
        kit.quad([a[0], y2, a[1]], [b[0], y2, b[1]], [ib[0], y2, ib[1]], [ia[0], y2, ia[1]], null, [0, 1, 0]);
      }
    }
  }
  // towers / upper parts: inner parapet faces (zero thickness)
  for (const part of ctx.parts) {
    if (!part.tower) continue;
    const ring = part.poly;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const len = dist(a, b), t = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      const y1 = ctx.y0 + part.E, y2 = y1 + P;
      kit.surface(spec.walls.layer, spec.walls.tint);
      kit.quad([a[0], y1, a[1]], [b[0], y1, b[1]], [b[0], y2, b[1]], [a[0], y2, a[1]], null, [-t[1], 0, t[0]]);
    }
  }
}

function plinth(ctx) {
  const { spec, kit } = ctx;
  const h = spec.category === 'res' ? 0.45 : 0.3;
  const brickish = spec.walls.layer === L.brick || spec.walls.layer === L.stone;
  kit.surface(brickish && spec.historic ? L.stone : L.concrete, brickish ? 0x9c9488 : 0xa9a59c);
  const y0 = ctx.y0 - spec.sink, y1 = ctx.y0 + h;
  for (const wf of ctx.wallFacades) {
    const f = wf.f;
    if (f.ground === GROUND.storefront || f.ground === GROUND.loading || f.ground === GROUND.hangarDoor || f.ground === GROUND.apparatus || f.ground === 6) continue;
    const ring = wf.ring;
    const grown = offsetRing(ring, -0.035);
    const A = grown[wf.i], B = grown[(wf.i + 1) % ring.length];
    // skip openings that reach the ground (garages, commercial doors)
    const gaps = [];
    if (f.garW >= 2) gaps.push([f.garC - f.garW / 2 - 0.05, f.garC + f.garW / 2 + 0.05]);
    if (f.doorW > 0 && f.doorBase === 0) gaps.push([f.doorC - f.doorW / 2 - 0.1, f.doorC + f.doorW / 2 + 0.1]);
    if (spec.type === 'barn' && wf.role === 'front') gaps.push([f.garC - f.garW / 2 - 0.2, f.garC + f.garW / 2 + 0.2]);
    const segs = subtractRanges([[0, wf.len]], gaps);
    for (const [u0, u1] of segs) {
      const ta = u0 / wf.len, tb = u1 / wf.len;
      const P = [A[0] + (B[0] - A[0]) * ta, A[1] + (B[1] - A[1]) * ta], Q = [A[0] + (B[0] - A[0]) * tb, A[1] + (B[1] - A[1]) * tb];
      kit.quad([P[0], y0, P[1]], [Q[0], y0, Q[1]], [Q[0], y1, Q[1]], [P[0], y1, P[1]], null, [wf.n[0], 0, wf.n[1]]);
      kit.quad([P[0], y1, P[1]], [Q[0], y1, Q[1]], [wf.b[0] + (wf.a[0] - wf.b[0]) * (1 - tb), y1, wf.b[1] + (wf.a[1] - wf.b[1]) * (1 - tb)], [wf.a[0] + (wf.b[0] - wf.a[0]) * ta, y1, wf.a[1] + (wf.b[1] - wf.a[1]) * ta], null, [0, 1, 0]);
    }
  }
}

export function subtractRanges(ranges, gaps) {
  let out = ranges;
  for (const [g0, g1] of gaps) {
    const next = [];
    for (const [a, b] of out) {
      if (g1 <= a || g0 >= b) { next.push([a, b]); continue; }
      if (g0 > a) next.push([a, g0]);
      if (g1 < b) next.push([g1, b]);
    }
    out = next;
  }
  return out.filter(([a, b]) => b - a > 0.05);
}

export { windowRects, wallFacade, frameExtent, makeFrame, KIND, WIN };
