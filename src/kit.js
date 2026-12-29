// Geometry accumulator: one indexed triangle soup with all building attributes, no three.js needed (node-testable).
// Every surface of every building uses ONE shared material, so a whole batch can be one draw call.

export const KIND = { surface: 0, facade: 1, lamp: 2, glass: 3, sign: 4, beacon: 5, foliage: 6 };

class Grow {
  constructor(Type, n = 1024) { this.T = Type; this.a = new Type(n); this.n = 0; }
  push4(x, y, z, w) {
    if (this.n + 4 > this.a.length) this.grow();
    const a = this.a; a[this.n++] = x; a[this.n++] = y; a[this.n++] = z; a[this.n++] = w;
  }
  push3(x, y, z) {
    if (this.n + 3 > this.a.length) this.grow();
    const a = this.a; a[this.n++] = x; a[this.n++] = y; a[this.n++] = z;
  }
  push2(x, y) {
    if (this.n + 2 > this.a.length) this.grow();
    this.a[this.n++] = x; this.a[this.n++] = y;
  }
  push1(x) { if (this.n + 1 > this.a.length) this.grow(); this.a[this.n++] = x; }
  grow() { const b = new this.T(this.a.length * 2); b.set(this.a); this.a = b; }
  out() { return this.a.slice(0, this.n); }
}

const clampU8 = (v) => Math.max(0, Math.min(255, Math.round(v)));
const clampU16 = (v) => Math.max(0, Math.min(65535, Math.round(v)));

export function hexToRgb(hex) { return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255]; }

export class Kit {
  constructor() {
    this.pos = new Grow(Float32Array); this.nrm = new Grow(Int8Array); this.uv = new Grow(Float32Array);
    this.col = new Grow(Uint8Array); this.mat = new Grow(Uint8Array); this.win = new Grow(Uint16Array);
    this.win2 = new Grow(Uint8Array); this.door = new Grow(Uint16Array); this.wall = new Grow(Uint16Array); this.idx = new Grow(Uint32Array, 2048);
    this.vcount = 0;
    this.deco = [];          // decoration instances: { kind, p:[x,y,z], s, ry, color }
    this.reset();
    this.seed = 0; this.profile = 0; this.frame = 0;
  }

  /** Plain surface state: texture layer, tint (hex), kind. Clears facade data. */
  surface(layer, tint = 0xffffff, kind = KIND.surface) {
    this.layer = layer; this.tint = hexToRgb(tint); this.kind = kind;
    this.winA = [0, 0, 0, 0]; this.win2A = [0, 0, 0, 0]; this.doorA = [0, 0, 0, 0]; this.wallA = [0, 0];
    return this;
  }

  reset() { this.surface(17, 0xffffff, 0); }

  /** Facade state for walls: window grid (metres) and door/garage ranges (metres along the wall). */
  facade({ pitch = 0, floorH = 3, groundH = 3, topV = 3, code = 0, ground = 0, ww = 1, wh = 1.4, doorC = 0, doorW = 0, garC = 0, garW = 0, len = 0, doorBase = 0 }) {
    this.kind = KIND.facade;
    const style = code;
    this.wallA = [len * 100, doorBase * 100];
    this.winA = [pitch * 100, floorH * 100, groundH * 100, topV * 100];
    this.win2A = [style, ground, ww * 20, wh * 20];
    this.doorA = [doorC * 100, doorW * 100, garC * 100, garW * 100];
    return this;
  }

  vert(p, n, u, v) {
    this.pos.push3(p[0], p[1], p[2]);
    this.nrm.push3(Math.round(n[0] * 127), Math.round(n[1] * 127), Math.round(n[2] * 127));
    this.uv.push2(u, v);
    this.col.push3(this.tint[0], this.tint[1], this.tint[2]);
    this.mat.push4(this.layer, this.kind, this.seed & 255, clampU8((this.profile & 15) + 16 * this.frame));
    const w = this.winA, w2 = this.win2A, d = this.doorA;
    this.win.push4(clampU16(w[0]), clampU16(w[1]), clampU16(w[2]), clampU16(w[3]));
    this.win2.push4(clampU8(w2[0]), clampU8(w2[1]), clampU8(w2[2]), clampU8(w2[3]));
    this.door.push4(clampU16(d[0]), clampU16(d[1]), clampU16(d[2]), clampU16(d[3]));
    this.wall.push2(clampU16(this.wallA[0]), clampU16(this.wallA[1]));
    return this.vcount++;
  }

  get triangles() { return this.idx.n / 3; }

  /** Convex planar polygon (3D points, CCW seen from the front). uvs optional (else box projection). */
  poly(pts, uvs = null, nHint = null) {
    if (pts.length < 3) return;
    let n = polyNormal(pts);
    if (!n) return;
    if (nHint && n[0] * nHint[0] + n[1] * nHint[1] + n[2] * nHint[2] < 0) { pts = pts.slice().reverse(); if (uvs) uvs = uvs.slice().reverse(); n = [-n[0], -n[1], -n[2]]; }
    const base = this.vcount;
    for (let i = 0; i < pts.length; i++) {
      const uv = uvs ? uvs[i] : boxUv(pts[i], n);
      this.vert(pts[i], n, uv[0], uv[1]);
    }
    for (let i = 1; i < pts.length - 1; i++) this.idx.push3(base, base + i, base + i + 1);
  }

  quad(a, b, c, d, uvs = null, nHint = null) { this.poly([a, b, c, d], uvs, nHint); }
  tri(a, b, c, uvs = null, nHint = null) { this.poly([a, b, c], uvs, nHint); }

  /**
   * Oriented box: origin o (centre of the bottom face), unit axes ax (length dir) and az (depth dir) in the
   * horizontal plane, sizes sx, sy, sz. opts.bottom draws the bottom face, opts.skip = ['top', ...].
   */
  box(o, ax, az, sx, sy, sz, opts = {}) {
    const hx = sx / 2, hz = sz / 2;
    const P = (x, y, z) => [o[0] + ax[0] * x + az[0] * z, o[1] + y, o[2] + ax[2] * x + az[2] * z];
    const c = [P(-hx, 0, -hz), P(hx, 0, -hz), P(hx, 0, hz), P(-hx, 0, hz), P(-hx, sy, -hz), P(hx, sy, -hz), P(hx, sy, hz), P(-hx, sy, hz)];
    const skip = opts.skip || [];
    const out = (v) => v;
    const nX = out([ax[0], 0, ax[2]]), nZ = [az[0], 0, az[2]];
    if (!skip.includes('top')) this.poly([c[4], c[5], c[6], c[7]], null, [0, 1, 0]);
    if (opts.bottom) this.poly([c[0], c[1], c[2], c[3]], null, [0, -1, 0]);
    if (!skip.includes('front')) this.poly([c[0], c[1], c[5], c[4]], null, [-nZ[0], 0, -nZ[2]]);
    if (!skip.includes('back')) this.poly([c[2], c[3], c[7], c[6]], null, nZ);
    if (!skip.includes('right')) this.poly([c[1], c[2], c[6], c[5]], null, nX);
    if (!skip.includes('left')) this.poly([c[3], c[0], c[4], c[7]], null, [-nX[0], 0, -nX[2]]);
  }

  /** Axis-aligned convenience box (rotation ry about y). */
  boxAt(x, y, z, sx, sy, sz, ry = 0, opts = {}) {
    const c = Math.cos(ry), s = Math.sin(ry);
    this.box([x, y, z], [c, 0, -s], [s, 0, c], sx, sy, sz, opts);
  }

  /** Box spanning from point a to point b (a beam / post) with square section w. */
  beam(a, b, w, h = w) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) return;
    const d = [dx / len, dy / len, dz / len];
    let up = Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
    const s = norm(cross(d, up)); up = cross(s, d);
    const hw = w / 2, hh = h / 2;
    const C = (p, i, j) => [p[0] + s[0] * i + up[0] * j, p[1] + s[1] * i + up[1] * j, p[2] + s[2] * i + up[2] * j];
    const ring = (p) => [C(p, -hw, -hh), C(p, hw, -hh), C(p, hw, hh), C(p, -hw, hh)];
    const A = ring(a), B = ring(b);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      const mid = [(A[i][0] + A[j][0]) / 2 - a[0], (A[i][1] + A[j][1]) / 2 - a[1], (A[i][2] + A[j][2]) / 2 - a[2]];
      this.poly([A[i], A[j], B[j], B[i]], null, mid);
    }
    this.poly(B.slice(), null, d);
    this.poly(A.slice(), null, [-d[0], -d[1], -d[2]]);
  }

  /** Lathe around a vertical axis at c: profile [[r, y], ...] from bottom to top, seg sectors, phase rad. */
  lathe(c, profile, seg = 8, phase = 0, scaleX = 1, scaleZ = 1) {
    for (let k = 0; k < seg; k++) {
      const a0 = phase + (k / seg) * Math.PI * 2, a1 = phase + ((k + 1) / seg) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      for (let i = 0; i < profile.length - 1; i++) {
        const [r0, y0] = profile[i], [r1, y1] = profile[i + 1];
        const p00 = [c[0] + c0 * r0 * scaleX, c[1] + y0, c[2] + s0 * r0 * scaleZ];
        const p01 = [c[0] + c1 * r0 * scaleX, c[1] + y0, c[2] + s1 * r0 * scaleZ];
        const p10 = [c[0] + c0 * r1 * scaleX, c[1] + y1, c[2] + s0 * r1 * scaleZ];
        const p11 = [c[0] + c1 * r1 * scaleX, c[1] + y1, c[2] + s1 * r1 * scaleZ];
        const am = (a0 + a1) / 2;
        const out = [Math.cos(am), (r0 - r1) / Math.max(1e-3, Math.hypot(r0 - r1, y1 - y0)), Math.sin(am)];
        const L = Math.PI * 2 * Math.max(r0, r1) / seg;
        const uvs = [[k * L, y0], [(k + 1) * L, y0], [(k + 1) * L, y1], [k * L, y1]];
        if (r1 < 1e-4) this.poly([p00, p01, p10], [uvs[0], uvs[1], uvs[2]], out);
        else if (r0 < 1e-4) this.poly([p00, p11, p10], [uvs[0], uvs[2], uvs[3]], out);
        else this.poly([p00, p01, p11, p10], uvs, out);
      }
    }
  }

  /** Cylinder / prism with optional caps. */
  cylinder(c, r, h, seg = 8, { top = true, bottom = false, phase = 0, r2 = r } = {}) {
    this.lathe(c, [[r, 0], [r2, h]], seg, phase);
    const ring = (y, rr) => Array.from({ length: seg }, (_, k) => { const a = phase + (k / seg) * Math.PI * 2; return [c[0] + Math.cos(a) * rr, c[1] + y, c[2] + Math.sin(a) * rr]; });
    if (top && r2 > 1e-4) this.poly(ring(h, r2), null, [0, 1, 0]);
    if (bottom) this.poly(ring(0, r), null, [0, -1, 0]);
  }

  addDeco(kind, p, s = 1, color = 0xffffff, ry = 0) { this.deco.push({ kind, p, s, color, ry }); }

  toArrays() {
    return {
      position: this.pos.out(), normal: this.nrm.out(), uv: this.uv.out(), color: this.col.out(), aMat: this.mat.out(),
      aWin: this.win.out(), aWin2: this.win2.out(), aDoor: this.door.out(), aWall: this.wall.out(), index: this.idx.out(), deco: this.deco,
      vertices: this.vcount, triangles: this.triangles,
    };
  }
}

export function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
export function norm(a) { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }

export function polyNormal(pts) {
  // Newell's method (robust for slightly non-planar quads)
  let nx = 0, ny = 0, nz = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    nx += (a[1] - b[1]) * (a[2] + b[2]);
    ny += (a[2] - b[2]) * (a[0] + b[0]);
    nz += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const l = Math.hypot(nx, ny, nz);
  if (l < 1e-10) return null;
  return [nx / l, ny / l, nz / l];
}

/** World-metre box projection: tops use (x, z); sides use the horizontal tangent and height. */
export function boxUv(p, n) {
  if (Math.abs(n[1]) > 0.7) return [p[0], p[2]];
  const tx = n[2], tz = -n[0];
  const l = Math.hypot(tx, tz) || 1;
  return [(p[0] * tx + p[2] * tz) / l, p[1]];
}
