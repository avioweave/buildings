// Massing and roofs.
//
// A building is a set of PARTS. Each part has a polygon (a frame-aligned rectangle, or the footprint itself) and a
// roof made of planes h = a*x + b*z + c; the part's roof surface is the LOWER envelope (min) of its planes, which
// covers gable, hip, shed, gambrel, mansard, arched (tangent planes) and pyramid roofs with one piece of code.
// Where parts overlap, the visible roof is the UPPER envelope (max) of the parts, computed exactly by convex
// clipping, so cross gables meet in clean valleys and coplanar faces never z-fight.
//
// Footprints: rectangles get one part; orthogonal L/U/T/stepped footprints are split into rectangles (wings are
// extended to the main ridge); convex polygons use one edge plane per side (an exact straight-skeleton hip);
// other concave shapes use planes from their oriented bounding box; footprints with holes get flat roofs.
import { ShapeUtils, Vector2 } from 'three';
import {
  area, signedArea, orient, obb, toFrame, fromFrame, makeFrame, frameExtent, frameRect, clipHalfPlane, convexDifference,
  pointInRing, distToRing, segIntersectT, isConvex, offsetRing, selfIntersects, convexHull, dist,
} from './polygon.js';

const D2R = Math.PI / 180;
export const PITCHED = ['gable', 'hip', 'shed', 'gambrel', 'mansard', 'arched', 'pyramid', 'sawtooth'];
export const ROOF_SHAPES = ['flat', 'gable', 'hip', 'shed', 'gambrel', 'mansard', 'dome', 'arched', 'pyramid', 'sawtooth', 'auto'];

/** Plane through an eave line point p0 with outward normal n (unit, horizontal), rising inward with slope k. */
export function planeFromEdge(p0, n, E, k) {
  return { a: -k * n[0], b: -k * n[1], c: E + k * (p0[0] * n[0] + p0[1] * n[1]) };
}
const flatPlane = (E) => ({ a: 0, b: 0, c: E });
export const evalPlane = (pl, x, z) => pl.a * x + pl.b * z + pl.c;

// ------------------------------------------------------------------ footprint analysis and decomposition

/**
 * Analyse a cleaned footprint and choose how to build it.
 * Returns { mode: 'rect'|'parts'|'convex'|'concave'|'holes', frame, wallRing, parts:[{ u0,u1,v0,v1, ridge:'u'|'v' }] }
 */
export function analyseFootprint(outer, holes, { ridgeDeg = null, allowParts = true } = {}) {
  let frame = obb(outer);
  if (ridgeDeg != null && Number.isFinite(ridgeDeg)) {
    const ang = ridgeDeg * D2R;
    const r = frameExtent(outer, ang);
    frame = makeFrame(ang, r.u0, r.u1, r.v0, r.v1);
  }
  const fa = area(outer);
  const rectArea = frame.L * frame.W;
  const fill = fa / Math.max(1e-6, rectArea);
  if (holes.length) return { mode: 'holes', frame, wallRing: outer, fill, holes };
  if (fill >= 0.9) return { mode: 'rect', frame, wallRing: outer, fill, parts: [{ u0: -frame.L / 2, u1: frame.L / 2, v0: -frame.W / 2, v1: frame.W / 2 }] };
  if (allowParts) {
    const dec = decomposeOrthogonal(outer, frame);
    if (dec) return { mode: 'parts', frame, wallRing: dec.ring, fill, parts: dec.parts };
  }
  const hull = convexHull(outer);
  if (fa / area(hull) > 0.97 && isConvex(outer)) return { mode: 'convex', frame, wallRing: outer, fill };
  return { mode: 'concave', frame, wallRing: outer, fill };
}

function cluster(values, tol) {
  const s = [...values].sort((a, b) => a - b);
  const groups = [];
  for (const v of s) {
    const g = groups[groups.length - 1];
    if (g && v - g[g.length - 1] <= tol) g.push(v); else groups.push([v]);
  }
  return groups.map((g) => g.reduce((x, y) => x + y, 0) / g.length);
}
const snapTo = (reps, v) => reps.reduce((best, r) => (Math.abs(r - v) < Math.abs(best - v) ? r : best), reps[0]);

/** Split an orthogonal-ish footprint into up to 5 rectangles (frame-local). Returns null if not suitable. */
export function decomposeOrthogonal(outer, frame) {
  const loc = outer.map((p) => toFrame(frame, p));
  for (let i = 0; i < loc.length; i++) {
    const a = loc[i], b = loc[(i + 1) % loc.length];
    const len = dist(a, b);
    if (len < 0.25) continue;
    const ang = Math.abs(Math.atan2(b[1] - a[1], b[0] - a[0])) % (Math.PI / 2);
    const off = Math.min(ang, Math.PI / 2 - ang);
    if (off > 10 * D2R) return null;
  }
  const us = cluster(loc.map((p) => p[0]), 0.35), vs = cluster(loc.map((p) => p[1]), 0.35);
  if (us.length > 12 || vs.length > 12) return null;
  let ring = loc.map((p) => [snapTo(us, p[0]), snapTo(vs, p[1])]);
  ring = ring.filter((p, i) => { const q = ring[(i + 1) % ring.length]; return Math.abs(p[0] - q[0]) > 1e-6 || Math.abs(p[1] - q[1]) > 1e-6; });
  // drop collinear points
  ring = ring.filter((p, i) => {
    const a = ring[(i - 1 + ring.length) % ring.length], c = ring[(i + 1) % ring.length];
    return !((Math.abs(a[0] - p[0]) < 1e-6 && Math.abs(p[0] - c[0]) < 1e-6) || (Math.abs(a[1] - p[1]) < 1e-6 && Math.abs(p[1] - c[1]) < 1e-6));
  });
  if (ring.length < 4 || selfIntersects(ring)) return null;
  const ra = Math.abs(signedArea(ring));
  if (Math.abs(ra - area(loc)) / area(loc) > 0.06) return null;
  ring = orient(ring, true);
  const xs = [...new Set(ring.map((p) => p[0]))].sort((a, b) => a - b);
  const ys = [...new Set(ring.map((p) => p[1]))].sort((a, b) => a - b);
  const nx = xs.length - 1, ny = ys.length - 1;
  const inside = [];
  for (let i = 0; i < nx; i++) {
    inside.push([]);
    for (let j = 0; j < ny; j++) inside[i].push(pointInRing([(xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2], ring));
  }
  const covered = inside.map((r) => r.map(() => false));
  const rects = [];
  for (let iter = 0; iter < 6; iter++) {
    let best = null;
    for (let i0 = 0; i0 < nx; i0++) for (let j0 = 0; j0 < ny; j0++) {
      if (!inside[i0][j0] || covered[i0][j0]) continue;
      for (let i1 = i0; i1 < nx; i1++) {
        if (!inside[i1][j0] || covered[i1][j0]) break;
        for (let j1 = j0; j1 < ny; j1++) {
          let ok = true;
          for (let i = i0; i <= i1 && ok; i++) if (!inside[i][j1] || covered[i][j1]) ok = false;
          if (!ok) break;
          const ar = (xs[i1 + 1] - xs[i0]) * (ys[j1 + 1] - ys[j0]);
          if (!best || ar > best.ar + 1e-9) best = { ar, i0, i1, j0, j1 };
        }
      }
    }
    if (!best) break;
    for (let i = best.i0; i <= best.i1; i++) for (let j = best.j0; j <= best.j1; j++) covered[i][j] = true;
    rects.push({ u0: xs[best.i0], u1: xs[best.i1 + 1], v0: ys[best.j0], v1: ys[best.j1 + 1] });
  }
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) if (inside[i][j] && !covered[i][j]) return null;
  if (rects.length > 5) return null;
  // world-space wall ring (snapped)
  const wring = orient(ring.map((p) => fromFrame(frame, p[0], p[1])), true);
  return { ring: wring, parts: rects };
}

// ------------------------------------------------------------------ parts with planes

const rectCorners = (frame, r) => orient([fromFrame(frame, r.u0, r.v0), fromFrame(frame, r.u1, r.v0), fromFrame(frame, r.u1, r.v1), fromFrame(frame, r.u0, r.v1)], true);

/**
 * Build roof parts for a footprint analysis.
 * opts: { shape, E (eave), k (slope = tan pitch), overhang, minor: shape for small bump-outs }
 * Returns parts: [{ poly (world ring), ext (extended ring for the roof), planes, convex: bool, pieces: [convex rings] }]
 */
export function buildParts(an, { shape, E, k, overhang = 0, mansardRise = 2.5, archRise = null, sawCount = 4 }) {
  const f = an.frame;
  const parts = [];
  const wall = an.wallRing;
  const onBoundary = (p) => distToRing(p, wall) < 0.06;
  const edgeExterior = (a, b) => {
    let on = 0;
    for (let i = 0; i <= 6; i++) { const t = i / 6; if (onBoundary([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])) on++; }
    return on / 7;
  };

  if (shape === 'flat' || an.mode === 'holes' || shape === 'dome') {
    parts.push(singlePart(an, wall, [flatPlane(E)], false, an.holes));
    return parts;
  }

  if (an.mode === 'rect' || an.mode === 'parts') {
    let rects = an.parts.map((r) => ({ ...r }));
    if (shape === 'sawtooth') {
      // strips across the long axis, each a shed rising toward +u (glazed vertical faces face -u... north-ish lights)
      const r = rects[0];
      const n = Math.max(2, Math.min(12, Math.round((r.u1 - r.u0) / 9)));
      rects = Array.from({ length: n }, (_, i) => ({ u0: r.u0 + (r.u1 - r.u0) * i / n, u1: r.u0 + (r.u1 - r.u0) * (i + 1) / n, v0: r.v0, v1: r.v1, saw: true }));
    } else {
      assignRidges(rects);
    }
    rects.forEach((r, idx) => {
      // edges in order: 0: v0 side (normal -v), 1: u1 side (+u), 2: v1 side (+v), 3: u0 side (-u)
      const c = rectCorners(f, r);
      const P = (u, v) => fromFrame(f, u, v);
      const sides = [[P(r.u0, r.v0), P(r.u1, r.v0)], [P(r.u1, r.v0), P(r.u1, r.v1)], [P(r.u1, r.v1), P(r.u0, r.v1)], [P(r.u0, r.v1), P(r.u0, r.v0)]];
      const ext = sides.map(([a, b]) => edgeExterior(a, b));
      const N = [[-f.vx, -f.vz], [f.ux, f.uz], [f.vx, f.vz], [-f.ux, -f.uz]];
      const planes = [];
      const minor = (r.u1 - r.u0) < 2.4 || (r.v1 - r.v0) < 2.4;
      const ridgeU = r.ridge !== 'v';
      const longSides = ridgeU ? [0, 2] : [1, 3];
      const endSides = ridgeU ? [1, 3] : [0, 2];
      const halfW = ridgeU ? (r.v1 - r.v0) / 2 : (r.u1 - r.u0) / 2;
      if (r.saw) {
        planes.push(planeFromEdge(sides[3][0], N[3], E, k));
      } else if (minor && idx > 0) {
        planes.push(flatPlane(E));
      } else {
        addShapePlanes(planes, shape, { sides, N, longSides, endSides, ext, E, k, halfW, mansardRise, archRise });
      }
      const oh = (s) => (ext[s] > 0.3 ? overhang : 0);
      const er = { u0: r.u0 - oh(3), u1: r.u1 + oh(1), v0: r.v0 - oh(0), v1: r.v1 + oh(2) };
      parts.push({ poly: c, ext: rectCorners(f, er), planes, convex: true, pieces: [rectCorners(f, er)], rect: r, extFrac: ext, saw: !!r.saw, sideNormals: N, sides });
    });
    return parts;
  }

  if (an.mode === 'convex') {
    const ring = orient(wall, true);
    const planes = [];
    const n = ring.length;
    const useEdges = ['hip', 'mansard', 'pyramid'].includes(shape);
    if (useEdges) {
      for (let i = 0; i < n; i++) {
        const a = ring[i], b = ring[(i + 1) % n];
        const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
        planes.push(planeFromEdge(a, [dz / l, -dx / l], E, shape === 'mansard' ? Math.tan(70 * D2R) : k));
      }
      if (shape === 'mansard') planes.push(flatPlane(E + mansardRise));
    } else {
      obbPlanes(planes, f, shape, E, k, mansardRise, archRise);
    }
    const ext = overhang > 0 ? orient(offsetRing(ring, -overhang), true) : ring;
    parts.push({ poly: ring, ext, planes, convex: true, pieces: [ext] });
    return parts;
  }

  // concave irregular: OBB-based planes over the actual footprint (no overhang)
  const planes = [];
  obbPlanes(planes, f, shape, E, k, mansardRise, archRise);
  parts.push(singlePart(an, wall, planes, true));
  return parts;
}

function singlePart(an, ring, planes, concave, holes = null) {
  const hs = holes || an.holes || [];
  const pieces = triangulate(ring, hs);
  return { poly: ring, ext: ring, planes, convex: !concave && !hs.length && isConvex(ring), pieces, holes: hs };
}

/** Planes for a rectangle frame part described by its sides. */
function addShapePlanes(planes, shape, { sides, N, longSides, endSides, ext, E, k, halfW, mansardRise, archRise }) {
  const edgePlane = (s, EE, kk) => planes.push(planeFromEdge(sides[s][0], N[s], EE, kk));
  switch (shape) {
    case 'shed':
      edgePlane(longSides[0], E, k);
      break;
    case 'hip': case 'pyramid':
      for (const s of longSides) edgePlane(s, E, k);
      for (const s of endSides) if (ext[s] > 0.5) edgePlane(s, E, k);
      break;
    case 'gambrel': {
      const k1 = Math.tan(62 * D2R), k2 = Math.tan(26 * D2R);
      const d1 = 0.38 * halfW;
      const R0 = k1 * d1 + k2 * (halfW - d1);
      const R = k * halfW;                      // target rise from the requested pitch
      const sc = R / R0;
      for (const s of longSides) { edgePlane(s, E, k1 * sc); edgePlane(s, E + (k1 - k2) * sc * d1, k2 * sc); }
      break;
    }
    case 'mansard': {
      const k1 = Math.tan(72 * D2R);
      for (const s of [...longSides, ...endSides]) if (ext[s] > 0.5 || longSides.includes(s)) edgePlane(s, E, k1);
      planes.push(flatPlane(E + mansardRise));
      break;
    }
    case 'arched': {
      const R = archRise != null ? archRise : Math.min(halfW * 0.9, k * halfW);
      for (const s of longSides) for (const pl of arcPlanes(sides[s][0], N[s], E, halfW, R)) planes.push(pl);
      break;
    }
    default: // gable
      for (const s of longSides) edgePlane(s, E, k);
  }
}

function arcPlanes(p0, n, E, hw, R) {
  R = Math.max(0.2, Math.min(R, hw));
  const rr = (hw * hw + R * R) / (2 * R);
  const zc = E + R - rr;
  const tmax = Math.min(Math.asin(Math.min(1, hw / rr)), 78 * D2R);
  const out = [];
  const segs = 6;
  for (let i = 0; i <= segs; i++) {
    const th = tmax * i / segs;
    const kk = Math.tan(th);
    const EE = zc + rr * Math.cos(th) - kk * (hw - rr * Math.sin(th));
    out.push(planeFromEdge(p0, n, EE, kk));
  }
  return out;
}

function obbPlanes(planes, f, shape, E, k, mansardRise, archRise) {
  const hu = f.L / 2, hv = f.W / 2;
  const P = (u, v) => fromFrame(f, u, v);
  const sides = [[P(-hu, -hv), P(hu, -hv)], [P(hu, -hv), P(hu, hv)], [P(hu, hv), P(-hu, hv)], [P(-hu, hv), P(-hu, -hv)]];
  const N = [[-f.vx, -f.vz], [f.ux, f.uz], [f.vx, f.vz], [-f.ux, -f.uz]];
  addShapePlanes(planes, shape === 'sawtooth' ? 'gable' : shape, { sides, N, longSides: [0, 2], endSides: [1, 3], ext: [1, 1, 1, 1], E, k, halfW: hv, mansardRise, archRise });
}

/** Choose ridge direction per rectangle and extend wings to the main ridge. Mutates rects. */
function assignRidges(rects) {
  rects.forEach((r) => { r.ridge = (r.u1 - r.u0) >= (r.v1 - r.v0) ? 'u' : 'v'; });
  if (rects.length < 2) return;
  const main = rects[0];
  for (let i = 1; i < rects.length; i++) {
    const r = rects[i];
    // find the neighbour (an earlier rect) sharing the longest edge
    let best = null;
    for (let j = 0; j < i; j++) {
      const q = rects[j];
      const shareV = overlap(r.u0, r.u1, q.u0, q.u1), shareU = overlap(r.v0, r.v1, q.v0, q.v1);
      if ((Math.abs(r.v0 - q.v1) < 1e-6 || Math.abs(r.v1 - q.v0) < 1e-6) && shareV > 0.1) { if (!best || shareV > best.len) best = { q, len: shareV, axis: 'v' }; }
      if ((Math.abs(r.u0 - q.u1) < 1e-6 || Math.abs(r.u1 - q.u0) < 1e-6) && shareU > 0.1) { if (!best || shareU > best.len) best = { q, len: shareU, axis: 'u' }; }
    }
    if (!best) continue;
    const q = best.q;
    // the shared edge is perpendicular to `axis`; a wing projects along `axis`
    const qRidgeAlongShared = (best.axis === 'v' && q.ridge === 'u') || (best.axis === 'u' && q.ridge === 'v');
    const wingSpan = best.axis === 'v' ? (r.u1 - r.u0) : (r.v1 - r.v0);
    const qWidth = q.ridge === 'u' ? (q.v1 - q.v0) : (q.u1 - q.u0);
    if (qRidgeAlongShared && wingSpan <= qWidth * 1.25) {
      r.ridge = best.axis; // perpendicular wing
      const ext = qWidth / 2;
      if (best.axis === 'v') { if (Math.abs(r.v0 - q.v1) < 1e-6) r.v0 -= ext; else r.v1 += ext; }
      else { if (Math.abs(r.u0 - q.u1) < 1e-6) r.u0 -= ext; else r.u1 += ext; }
    } else {
      r.ridge = q.ridge;
    }
  }
  void main;
}
const overlap = (a0, a1, b0, b1) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));

// ------------------------------------------------------------------ regions (envelopes)

/** Triangulate a ring with holes into convex pieces (triangles). */
export function triangulate(ring, holes = []) {
  const c = ring.map((p) => new Vector2(p[0], p[1]));
  const hs = holes.map((h) => h.map((p) => new Vector2(p[0], p[1])));
  let tris;
  try { tris = ShapeUtils.triangulateShape(c, hs); } catch { tris = []; }
  const all = [...ring, ...holes.flat()];
  return tris.map((t) => orient([all[t[0]], all[t[1]], all[t[2]]], true)).filter((t) => area(t) > 1e-6);
}

/** Regions of one part where each plane is the minimum (lower envelope). */
export function partRegions(part, eps = 1e-5) {
  const out = [];
  const pls = part.planes;
  for (const piece of part.pieces) {
    for (let i = 0; i < pls.length; i++) {
      let poly = piece;
      const pi = pls[i];
      for (let j = 0; j < pls.length && poly.length; j++) {
        if (j === i) continue;
        const pj = pls[j];
        // keep where pj - pi >= 0 (pi is lower); ties go to the lower index
        const t = j < i ? eps : -eps;
        poly = clipHalfPlane(poly, pj.a - pi.a, pj.b - pi.b, pj.c - pi.c - t);
      }
      if (poly.length) out.push({ poly, plane: pi });
    }
  }
  return out;
}

/** Lower envelope height of a part at (x, z). */
export function partHeight(part, x, z) {
  let h = Infinity;
  for (const pl of part.planes) h = Math.min(h, evalPlane(pl, x, z));
  return h;
}

/** Visible roof pieces: upper envelope over parts. Returns [{ poly, plane, part }]. */
export function roofPieces(parts, eps = 1e-4) {
  const regs = parts.map((p) => partRegions(p));
  const out = [];
  for (let i = 0; i < parts.length; i++) {
    for (const r of regs[i]) {
      let pieces = [r.poly];
      for (let j = 0; j < parts.length && pieces.length; j++) {
        if (j === i) continue;
        for (const s of regs[j]) {
          const P = r.plane, Q = s.plane;
          const t = j < i ? -eps : eps; // ties: the lower index wins
          const C = clipHalfPlane(s.poly, Q.a - P.a, Q.b - P.b, Q.c - P.c - t);
          if (!C.length) continue;
          const next = [];
          for (const pc of pieces) for (const d of convexDifference(pc, C)) next.push(d);
          pieces = next;
          if (!pieces.length) break;
        }
      }
      for (const pc of pieces) out.push({ poly: pc, plane: r.plane, part: i });
    }
  }
  return out;
}

/** Highest roof point over all parts (evaluated on region vertices). */
export function maxRoofHeight(parts) {
  let m = -Infinity;
  for (const part of parts) for (const r of partRegions(part)) for (const p of r.poly) m = Math.max(m, evalPlane(r.plane, p[0], p[1]));
  return m;
}

/** Point inside (or on) a part's wall polygon. */
export function partContains(part, p, eps = 0.06) {
  if (pointInRing(p, part.poly)) {
    if (part.holes) for (const h of part.holes) if (pointInRing(p, h) && distToRing(p, h) > eps) return false;
    return true;
  }
  return distToRing(p, part.poly) < eps;
}

/** Wall-top height at a point on the footprint boundary: max over parts containing it. */
export function wallTop(parts, p, fallback) {
  let h = -Infinity;
  for (const part of parts) if (partContains(part, p)) h = Math.max(h, partHeight(part, p[0], p[1]));
  return Number.isFinite(h) ? h : fallback;
}

/** Sorted parameters t in [0, 1] along segment a->b where any roof plane boundary or part edge crosses it. */
export function breakpoints(a, b, parts, regions = null) {
  const ts = [0, 1];
  const addRing = (ring) => {
    for (let i = 0; i < ring.length; i++) {
      const t = segIntersectT(a, b, ring[i], ring[(i + 1) % ring.length]);
      if (t !== null) ts.push(Math.max(0, Math.min(1, t)));
    }
  };
  const pl = [];
  for (const part of parts) { addRing(part.poly); for (const q of part.planes) pl.push(q); }
  {
    // plane-plane intersection lines (within and across parts)
    for (let i = 0; i < pl.length; i++) for (let j = i + 1; j < pl.length; j++) {
      // (pi - pj)(x, z) = 0 along the segment: linear in t
      const da = pl[i].a - pl[j].a, db = pl[i].b - pl[j].b, dc = pl[i].c - pl[j].c;
      const f0 = da * a[0] + db * a[1] + dc, f1 = da * b[0] + db * b[1] + dc;
      if ((f0 > 0) !== (f1 > 0) && Math.abs(f0 - f1) > 1e-12) ts.push(f0 / (f0 - f1));
    }
  }
  if (regions) for (const r of regions) addRing(r.poly);
  ts.sort((x, y) => x - y);
  const out = [];
  for (const t of ts) if (!out.length || t - out[out.length - 1] > 1e-4) out.push(t);
  if (out[out.length - 1] < 1) out[out.length - 1] = 1;
  return out;
}

/** Remove interior profile points that lie on a straight line (fewer wall quads). */
export function simplifyProfile(pts) {
  if (pts.length <= 2) return pts;
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = out[out.length - 1], b = pts[i], c = pts[i + 1];
    const s1 = (b.h - a.h) / Math.max(1e-9, b.t - a.t), s2 = (c.h - b.h) / Math.max(1e-9, c.t - b.t);
    if (Math.abs(s1 - s2) * Math.max(1, c.t - a.t) > 1e-4) out.push(b);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

export { frameRect };
