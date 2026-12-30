// Plain 2D polygon helpers (pure, no three.js). Points are [x, z] in local metres.
// Orientation convention: a ring with positive signedArea() is the outer ring; holes are negative.
// For any ring edge a->b the outward normal (away from the solid) is (dz, -dx) normalised.

export const EPS = 1e-9;

export function signedArea(ring) {
  let s = 0;
  for (let i = 0, n = ring.length; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}

export const area = (ring) => Math.abs(signedArea(ring));

export function centroid(ring) {
  let cx = 0, cz = 0, a = 0;
  for (let i = 0, n = ring.length; i < n; i++) {
    const p = ring[i], q = ring[(i + 1) % n];
    const c = p[0] * q[1] - q[0] * p[1];
    a += c; cx += (p[0] + q[0]) * c; cz += (p[1] + q[1]) * c;
  }
  if (Math.abs(a) < EPS) {
    let sx = 0, sz = 0;
    for (const p of ring) { sx += p[0]; sz += p[1]; }
    return [sx / ring.length, sz / ring.length];
  }
  return [cx / (3 * a), cz / (3 * a)];
}

export const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** Remove repeated points (< minEdge apart), the closing duplicate and nearly collinear vertices. */
export function cleanRing(ring, minEdge = 0.05, collinearDeg = 1.5) {
  let pts = [];
  for (const p of ring) {
    const q = [Number(p[0]), Number(p[1])];
    if (!Number.isFinite(q[0]) || !Number.isFinite(q[1])) continue;
    if (pts.length && dist(pts[pts.length - 1], q) < minEdge) continue;
    pts.push(q);
  }
  while (pts.length > 2 && dist(pts[0], pts[pts.length - 1]) < minEdge) pts.pop();
  const sinTol = Math.sin(collinearDeg * Math.PI / 180);
  let changed = true;
  while (changed && pts.length > 3) {
    changed = false;
    for (let i = 0; i < pts.length && pts.length > 3; i++) {
      const a = pts[(i - 1 + pts.length) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length];
      const ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - b[0], vz = c[1] - b[1];
      const lu = Math.hypot(ux, uz), lv = Math.hypot(vx, vz);
      if (lu < minEdge || lv < minEdge) { pts.splice(i, 1); changed = true; i--; continue; }
      const cr = (ux * vz - uz * vx) / (lu * lv);
      const dt = (ux * vx + uz * vz) / (lu * lv);
      if (Math.abs(cr) < sinTol && dt > 0) { pts.splice(i, 1); changed = true; i--; }
    }
  }
  return pts;
}

export function orient(ring, positive = true) {
  const s = signedArea(ring);
  return (s > 0) === positive ? ring.slice() : ring.slice().reverse();
}

export function pointInRing(p, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

export function pointInPolygon(p, outer, holes = []) {
  if (!pointInRing(p, outer)) return false;
  for (const h of holes) if (pointInRing(p, h)) return false;
  return true;
}

export function distToSegment(p, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const l2 = dx * dx + dz * dz;
  let t = l2 > 0 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz);
}

export function distToRing(p, ring) {
  let d = Infinity;
  for (let i = 0; i < ring.length; i++) d = Math.min(d, distToSegment(p, ring[i], ring[(i + 1) % ring.length]));
  return d;
}

export function convexHull(points) {
  const pts = points.map((p) => [p[0], p[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length < 3) return pts;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const p of pts) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p); }
  upper.pop(); lower.pop();
  return lower.concat(upper);
}

/** Minimum-area oriented bounding box: { cx, cz, angle (rad, long axis from +x toward +z), L, W, ux, uz, vx, vz }. */
export function obb(ring) {
  const hull = convexHull(ring);
  let best = null;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i], b = hull[(i + 1) % hull.length];
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const r = frameExtent(hull, ang);
    const ar = (r.u1 - r.u0) * (r.v1 - r.v0);
    if (!best || ar < best.ar - 1e-9) best = { ar, ang, ...r };
  }
  if (!best) best = { ang: 0, ...frameExtent(ring, 0) };
  let { ang, u0, u1, v0, v1 } = best;
  if (v1 - v0 > u1 - u0) { // make u the long axis
    ang += Math.PI / 2;
    const r = frameExtent(ring, ang); u0 = r.u0; u1 = r.u1; v0 = r.v0; v1 = r.v1;
  }
  return makeFrame(ang, u0, u1, v0, v1);
}

/** Bounding box of a ring in a frame rotated by ang (u along ang). */
export function frameExtent(ring, ang) {
  const c = Math.cos(ang), s = Math.sin(ang);
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const p of ring) {
    const u = p[0] * c + p[1] * s, v = -p[0] * s + p[1] * c;
    if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
  }
  return { u0, u1, v0, v1 };
}

export function makeFrame(ang, u0, u1, v0, v1) {
  const c = Math.cos(ang), s = Math.sin(ang);
  const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
  return {
    angle: ang, ux: c, uz: s, vx: -s, vz: c,
    cx: um * c - vm * s, cz: um * s + vm * c,
    L: u1 - u0, W: v1 - v0,
  };
}

/** Local (u, v) of a world point in a frame centred at (cx, cz). */
export const toFrame = (f, p) => {
  const dx = p[0] - f.cx, dz = p[1] - f.cz;
  return [dx * f.ux + dz * f.uz, dx * f.vx + dz * f.vz];
};
export const fromFrame = (f, u, v) => [f.cx + u * f.ux + v * f.vx, f.cz + u * f.uz + v * f.vz];

/** Corners (positive orientation) of a frame rectangle with half sizes hu, hv around frame-local (cu, cv). */
export function frameRect(f, cu, cv, hu, hv) {
  const r = [fromFrame(f, cu - hu, cv - hv), fromFrame(f, cu + hu, cv - hv), fromFrame(f, cu + hu, cv + hv), fromFrame(f, cu - hu, cv + hv)];
  return orient(r, true);
}

/** Clip a convex polygon by the half plane a*x + b*z + c >= 0 (Sutherland-Hodgman). */
export function clipHalfPlane(poly, a, b, c) {
  const out = [];
  const n = poly.length;
  if (!n) return out;
  for (let i = 0; i < n; i++) {
    const p = poly[i], q = poly[(i + 1) % n];
    const dp = a * p[0] + b * p[1] + c, dq = a * q[0] + b * q[1] + c;
    if (dp >= 0) out.push(p);
    if ((dp >= 0) !== (dq >= 0)) {
      const t = dp / (dp - dq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out.length >= 3 && area(out) > 1e-6 ? out : [];
}

/** Convex polygon P minus convex polygon C -> list of convex pieces. */
export function convexDifference(P, C) {
  if (!P.length) return [];
  if (!C.length) return [P];
  const Cc = orient(C, true);
  const pieces = [];
  let rest = P;
  for (let i = 0; i < Cc.length && rest.length; i++) {
    const a = Cc[i], b = Cc[(i + 1) % Cc.length];
    // inside of edge a->b for a positive ring: left side: (b-a) x (p-a) >= 0
    const ea = -(b[1] - a[1]), eb = (b[0] - a[0]), ec = -(ea * a[0] + eb * a[1]);
    const outside = clipHalfPlane(rest, -ea, -eb, -ec);
    if (outside.length) pieces.push(outside);
    rest = clipHalfPlane(rest, ea, eb, ec);
  }
  return pieces;
}

/** Douglas-Peucker on a closed ring. */
export function simplifyRing(ring, tol) {
  if (ring.length <= 4 || tol <= 0) return ring.slice();
  // start from the two farthest-apart points
  let i0 = 0, i1 = 0, dmax = -1;
  for (let i = 0; i < ring.length; i++) { const d = dist(ring[0], ring[i]); if (d > dmax) { dmax = d; i1 = i; } }
  const keep = new Uint8Array(ring.length);
  keep[i0] = keep[i1] = 1;
  const rec = (a, b) => {
    const n = ring.length;
    let best = -1, bd = tol;
    for (let k = (a + 1) % n; k !== b; k = (k + 1) % n) {
      const d = distToSegment(ring[k], ring[a], ring[b]);
      if (d > bd) { bd = d; best = k; }
    }
    if (best >= 0) { keep[best] = 1; rec(a, best); rec(best, b); }
  };
  rec(i0, i1); rec(i1, i0);
  const out = ring.filter((_, i) => keep[i]);
  return out.length >= 3 && area(out) > 0.5 * area(ring) ? out : ring.slice();
}

/** Intersections of segment p->q with segment a->b: parameter t on p->q or null. */
export function segIntersectT(p, q, a, b) {
  const rx = q[0] - p[0], rz = q[1] - p[1], sx = b[0] - a[0], sz = b[1] - a[1];
  const den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((a[0] - p[0]) * sz - (a[1] - p[1]) * sx) / den;
  const u = ((a[0] - p[0]) * rz - (a[1] - p[1]) * rx) / den;
  if (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9) return null;
  return t;
}

/** True when any two non-adjacent edges cross. */
export function selfIntersects(ring) {
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const t = segIntersectT(ring[i], ring[(i + 1) % n], ring[j], ring[(j + 1) % n]);
      if (t !== null && t > 1e-6 && t < 1 - 1e-6) return true;
    }
  }
  return false;
}

/** Mitered inward offset by d (positive d shrinks a positive ring). Miter length is clamped. */
export function offsetRing(ring, d, maxMiter = 3) {
  const n = ring.length, out = [];
  for (let i = 0; i < n; i++) {
    const a = ring[(i - 1 + n) % n], b = ring[i], c = ring[(i + 1) % n];
    const n1 = edgeNormalIn(a, b), n2 = edgeNormalIn(b, c);
    let mx = n1[0] + n2[0], mz = n1[1] + n2[1];
    const ml = Math.hypot(mx, mz);
    if (ml < 1e-9) { mx = n1[0]; mz = n1[1]; } else { mx /= ml; mz /= ml; }
    const cosHalf = Math.max(1 / maxMiter, mx * n1[0] + mz * n1[1]);
    out.push([b[0] + mx * d / cosHalf, b[1] + mz * d / cosHalf]);
  }
  return out;
}

/** Inward unit normal of edge a->b on a positive ring. */
export function edgeNormalIn(a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
  return [-dz / l, dx / l];
}

export function ringLength(ring) {
  let s = 0;
  for (let i = 0; i < ring.length; i++) s += dist(ring[i], ring[(i + 1) % ring.length]);
  return s;
}

export function isConvex(ring) {
  let sign = 0;
  for (let i = 0, n = ring.length; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n], c = ring[(i + 2) % n];
    const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cr) < 1e-9) continue;
    if (!sign) sign = Math.sign(cr); else if (Math.sign(cr) !== sign) return false;
  }
  return true;
}

/** Ear-clipping-free triangulation is delegated to three's earcut by callers; this is a tiny fan for convex rings. */
export function fan(poly) {
  const tris = [];
  for (let i = 1; i < poly.length - 1; i++) tris.push([poly[0], poly[i], poly[i + 1]]);
  return tris;
}
