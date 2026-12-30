// Procedural PBR textures, generated in plain JS at start-up (no image downloads).
// One RGBA albedo array (rgb = base colour, a = how much the per-building tint applies) and one RGBA normal array
// (rgb = tangent-space normal, a = roughness), one layer per material, tileable.
// Order must match eras.js L.

export const LAYERS = [
  // key, metres per tile, metalness, normal strength
  ['brick', 1.6, 0, 2.2], ['clapboard', 1.6, 0, 2.5], ['vinyl', 1.6, 0, 2.0], ['boardBatten', 1.6, 0, 2.5], ['stucco', 2.0, 0, 1.6],
  ['cmu', 1.6, 0, 1.8], ['stone', 2.0, 0, 2.6], ['metalPanel', 1.2, 0.55, 2.6], ['shingleSiding', 1.6, 0, 2.6], ['concrete', 2.4, 0, 1.0],
  ['asphaltShingle', 1.6, 0, 2.4], ['standingSeam', 1.6, 0.6, 2.4], ['slate', 1.8, 0, 2.4], ['clayTile', 1.8, 0, 3.0], ['membrane', 3.0, 0, 0.8],
  ['woodShake', 1.6, 0, 3.0], ['corrugated', 1.6, 0.6, 2.8], ['paint', 2.0, 0, 0.4], ['metalDark', 1.0, 0.7, 0.4], ['pavement', 3.0, 0, 1.0],
  ['grass', 4.0, 0, 1.5], ['asphalt', 4.0, 0, 1.0], ['wood', 1.6, 0, 2.6], ['fiberCement', 1.6, 0, 2.3],
];
export const LAYER_INDEX = Object.fromEntries(LAYERS.map((l, i) => [l[0], i]));

// ------------------------------------------------------------------ noise helpers (lattice tables, tileable)

function makeNoise(seed) {
  const P = new Uint8Array(512);
  let s = seed >>> 0;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const perm = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
  for (let i = 0; i < 512; i++) P[i] = perm[i & 255];
  const V = new Float32Array(256);
  for (let i = 0; i < 256; i++) V[i] = rnd();
  const lat = (x, y, period) => V[P[P[((x % period) + period) % period] + (((y % period) + period) % period)] & 255];
  /** value noise in [0,1], period in lattice cells */
  const value = (x, y, period) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const a = lat(xi, yi, period), b = lat(xi + 1, yi, period), c = lat(xi, yi + 1, period), d = lat(xi + 1, yi + 1, period);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
  const fbm = (u, v, base, oct = 4) => {
    let s2 = 0, amp = 0.5, tot = 0, per = base;
    for (let o = 0; o < oct; o++) { s2 += amp * value(u * per, v * per, per); tot += amp; amp *= 0.5; per *= 2; }
    return s2 / tot;
  };
  const hash2 = (x, y) => V[P[P[x & 255] + (y & 255)] & 255];
  return { value, fbm, hash2 };
}

// ------------------------------------------------------------------ layer painters
// Each painter gets (u, v) in [0,1) and returns [height 0..1, r, g, b (0..1), tintMask 0..1, roughness 0..1].

function painters(N) {
  const { fbm, hash2 } = N;
  const fract = (x) => x - Math.floor(x);
  const sat = (x) => Math.max(0, Math.min(1, x));
  const smooth = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const grey = (g, mask, rough, h) => [h, g, g, g, mask, rough];
  const lap = (v, n, profile = 1) => {
    // horizontal lap siding: n boards per tile; each board thicker at the bottom
    const f = fract(v * n);
    const shadow = smooth(0, 0.06, f);
    return { h: f * 0.6 + 0.2 * shadow, shade: 0.72 + 0.28 * shadow * profile, row: Math.floor(v * n) };
  };
  return {
    brick(u, v) {
      const rows = 22, cols = 8;
      const row = Math.floor(v * rows);
      const off = (row & 1) * 0.5;
      const x = u * cols + off, col = Math.floor(x);
      const fx = fract(x), fy = fract(v * rows);
      const mx = 0.055, my = 0.16;
      const inBrick = fx > mx && fy > my;
      const id = hash2(((col % cols) + cols) % cols, row);
      const n = fbm(u, v, 32, 3);
      if (!inBrick) return [0.15 + n * 0.1, 0.74 + n * 0.06, 0.72 + n * 0.06, 0.68 + n * 0.06, 0.0, 0.95];
      const b = 0.62 + id * 0.3 + (n - 0.5) * 0.22;
      return [0.75 + n * 0.25, b, b * 0.97, b * 0.95, 1, 0.88];
    },
    clapboard(u, v) { const l = lap(v, 13); const g = fbm(u * 4, v * 0.3, 8, 3); const s = l.shade * (0.94 + g * 0.08); return [l.h, s, s, s, 1, 0.75]; },
    vinyl(u, v) { const l = lap(v, 16, 0.8); const s = l.shade * 0.98 + fbm(u, v, 16, 2) * 0.03; return [l.h * 0.8, s, s, s, 1, 0.5]; },
    fiberCement(u, v) { const l = lap(v, 9); const g = fbm(u * 3, v * 0.25, 16, 4); const s = l.shade * (0.93 + g * 0.1); return [l.h + g * 0.05, s, s, s, 1, 0.7]; },
    boardBatten(u, v) {
      const n = 6, f = fract(u * n);
      const batten = f < 0.17;
      const g = fbm(u * 0.4, v * 3, 8, 3);
      const s = (batten ? 1.0 : 0.9) * (0.95 + g * 0.08) * (batten ? 1 : 0.97 + 0.03 * smooth(0.17, 0.3, f));
      return [batten ? 0.9 : 0.4 + g * 0.05, s, s, s, 1, 0.72];
    },
    stucco(u, v) { const n = fbm(u, v, 16, 5); const s = 0.86 + n * 0.16; return [n, s, s, s, 1, 0.92]; },
    cmu(u, v) {
      const fx = fract(u * 4 + (Math.floor(v * 8) & 1) * 0.5), fy = fract(v * 8);
      const joint = fx < 0.03 || fy < 0.06;
      const n = fbm(u, v, 48, 3);
      const s = joint ? 0.7 : 0.86 + n * 0.14;
      return [joint ? 0.2 : 0.7 + n * 0.3, s, s, s, joint ? 0.3 : 1, 0.95];
    },
    stone(u, v) {
      const rows = 8, row = Math.floor(v * rows);
      const widths = 3 + Math.floor(hash2(row, 7) * 3);
      const x = u * widths + hash2(row, 3), col = Math.floor(x);
      const fx = fract(x), fy = fract(v * rows);
      const joint = fx < 0.04 || fy < 0.08;
      const id = hash2(((col % widths) + widths) % widths, row + 11);
      const n = fbm(u, v, 16, 4);
      if (joint) return [0.1, 0.62, 0.6, 0.56, 0, 0.95];
      const edge = Math.min(fx, 1 - fx, fy, 1 - fy) * 4;
      const b = 0.75 + id * 0.35 + (n - 0.5) * 0.3;
      return [0.5 + 0.5 * sat(edge) * (0.6 + n * 0.4), b * 1.02, b, b * 0.95, 0.45, 0.9];
    },
    metalPanel(u, v) {
      const f = fract(u * 4);
      const rib = f < 0.12 ? smooth(0, 0.04, f) * (1 - smooth(0.08, 0.12, f)) : 0;
      const n = fbm(u, v, 8, 2);
      const s = 0.9 + n * 0.06 - rib * 0.04;
      return [rib + 0.2 * (f > 0.5 && f < 0.56 ? 1 : 0), s, s, s, 1, 0.42];
    },
    shingleSiding(u, v) {
      const rows = 9, row = Math.floor(v * rows), fy = fract(v * rows);
      const x = u * 7 + hash2(row, 1) * 3, col = Math.floor(x), fx = fract(x);
      const id = hash2(((col % 7) + 7) % 7, row);
      const gap = fx < 0.04;
      const g = fbm(u * 2, v * 0.4, 16, 3);
      const s = (0.82 + id * 0.2) * (0.8 + 0.2 * smooth(0, 0.1, fy)) * (gap ? 0.6 : 1) * (0.95 + g * 0.1);
      return [fy * 0.6 + (gap ? 0 : 0.2), s, s, s, 1, 0.85];
    },
    concrete(u, v) {
      const n = fbm(u, v, 12, 5);
      const fx = fract(u * 2), fy = fract(v * 2);
      const line = fx < 0.008 || fy < 0.008;
      const hole = Math.hypot(fract(u * 4) - 0.5, fract(v * 4) - 0.5) < 0.025;
      const s = 0.82 + n * 0.14 - (line ? 0.12 : 0) - (hole ? 0.25 : 0);
      return [n * 0.5 + (line || hole ? -0.3 : 0) + 0.3, s, s, s, 1, 0.9];
    },
    asphaltShingle(u, v) {
      const rows = 12, row = Math.floor(v * rows), fy = fract(v * rows);
      const x = u * 5 + (row & 1) * 0.5 + (row % 3) * 0.17, fx = fract(x), col = Math.floor(x);
      const slot = fx < 0.025 && fy > 0.45;
      const id = hash2(((col % 5) + 5) % 5, row);
      const gran = hash2(Math.floor(u * 256), Math.floor(v * 256));
      const shadow = 0.7 + 0.3 * smooth(0, 0.14, fy);
      const s = (0.78 + id * 0.18 + (gran - 0.5) * 0.28) * shadow * (slot ? 0.5 : 1);
      return [fy * 0.7 + gran * 0.15 - (slot ? 0.3 : 0), s, s, s, 1, 0.92];
    },
    standingSeam(u, v) {
      const f = fract(u * 4);
      const seam = Math.max(0, 1 - Math.abs(f - 0.5) / 0.02);
      const n = fbm(u, v, 4, 2);
      const s = 0.9 + n * 0.06 + seam * 0.06;
      return [seam + 0.05 * Math.sin(f * Math.PI * 2), s, s, s, 1, 0.38];
    },
    slate(u, v) {
      const rows = 10, row = Math.floor(v * rows), fy = fract(v * rows);
      const x = u * 6 + (row & 1) * 0.5, col = Math.floor(x), fx = fract(x);
      const id = hash2(((col % 6) + 6) % 6, row);
      const gap = fx < 0.03;
      const n = fbm(u, v, 32, 3);
      const s = (0.72 + id * 0.36) * (0.75 + 0.25 * smooth(0, 0.12, fy)) * (gap ? 0.55 : 1) + (n - 0.5) * 0.08;
      return [fy * 0.6 - (gap ? 0.2 : 0), s, s, s * 1.03, 0.85, 0.7];
    },
    clayTile(u, v) {
      const rows = 6, fy = fract(v * rows), row = Math.floor(v * rows);
      const f = fract(u * 6 + (row & 1) * 0.5);
      const barrel = Math.sin(f * Math.PI);
      const id = hash2(Math.floor(u * 6 + (row & 1) * 0.5) & 7, row);
      const s = (0.7 + 0.3 * barrel) * (0.8 + 0.2 * smooth(0, 0.1, fy)) * (0.88 + id * 0.2);
      return [barrel * 0.8 + fy * 0.2, s, s, s, 1, 0.75];
    },
    membrane(u, v) {
      const n = fbm(u, v, 8, 4);
      const seam = fract(v * 2) < 0.006;
      const gran = hash2(Math.floor(u * 256), Math.floor(v * 256));
      const s = 0.85 + n * 0.12 + (gran - 0.5) * 0.06 - (seam ? 0.08 : 0);
      return [n * 0.4 + (seam ? 0.3 : 0), s, s, s, 1, 0.85];
    },
    woodShake(u, v) {
      const rows = 8, row = Math.floor(v * rows), fy = fract(v * rows);
      const x = u * 6 + hash2(row, 5) * 2, col = Math.floor(x), fx = fract(x);
      const id = hash2(((col % 6) + 6) % 6, row + 3);
      const g = fbm(u * 6, v * 0.5, 8, 3);
      const gap = fx < 0.05;
      const s = (0.7 + id * 0.3) * (0.7 + 0.3 * smooth(0, 0.15, fy)) * (gap ? 0.5 : 1) * (0.9 + g * 0.2);
      return [fy * 0.7 + g * 0.2, s, s * 0.97, s * 0.93, 1, 0.9];
    },
    corrugated(u, v) {
      const w = Math.sin(u * 20 * Math.PI * 2) * 0.5 + 0.5;
      const n = fbm(u, v, 8, 3);
      const s = 0.82 + w * 0.12 + n * 0.06;
      return [w, s, s, s, 1, 0.45];
    },
    paint(u, v) { const n = fbm(u, v, 16, 3); const s = 0.92 + n * 0.06; return [n * 0.3, s, s, s, 1, 0.6]; },
    metalDark(u, v) { const n = fbm(u * 0.2, v * 6, 16, 3); const s = 0.9 + n * 0.08; return [n * 0.2, s, s, s, 1, 0.35]; },
    pavement(u, v) {
      const n = fbm(u, v, 16, 4);
      const joint = fract(u * 2) < 0.01 || fract(v * 2) < 0.01;
      const s = 0.8 + n * 0.15 - (joint ? 0.2 : 0);
      return [n * 0.4 + (joint ? -0.3 : 0.2), s, s, s * 0.98, 0.3, 0.9];
    },
    grass(u, v) {
      const n = fbm(u, v, 32, 5), m = fbm(u + 0.3, v + 0.7, 4, 3);
      const blade = hash2(Math.floor(u * 256), Math.floor(v * 256));
      return [n * 0.5 + blade * 0.3, 0.22 + m * 0.1 + blade * 0.05, 0.42 + n * 0.15 + blade * 0.08, 0.16 + m * 0.06, 0.25, 0.95];
    },
    asphalt(u, v) {
      const g = hash2(Math.floor(u * 256), Math.floor(v * 256)), n = fbm(u, v, 8, 4);
      const s = 0.18 + g * 0.08 + n * 0.06;
      return [g * 0.5 + n * 0.3, s, s, s, 0.2, 0.92];
    },
    wood(u, v) {
      const n = 8, f = fract(u * n), board = Math.floor(u * n);
      const gap = f < 0.035;
      const grain = fbm(u * 0.5 + board * 0.13, v * 6, 8, 4);
      const id = hash2(board & 7, 9);
      const s = (0.78 + id * 0.18) * (0.88 + grain * 0.2) * (gap ? 0.45 : 1);
      return [gap ? 0 : 0.5 + grain * 0.4, s, s * 0.97, s * 0.93, 1, 0.85];
    },
  };
}

/**
 * Generate both arrays. size: texels per side (power of two). Deterministic.
 * Returns { size, layers, albedo: Uint8Array(size*size*4*layers), normal: Uint8Array(...) }.
 */
export function generateTextures(size = 256) {
  const N = makeNoise(0x5eed1234);
  const P = painters(N);
  const n = LAYERS.length;
  const albedo = new Uint8Array(size * size * 4 * n);
  const normal = new Uint8Array(size * size * 4 * n);
  const H = new Float32Array(size * size);
  const to8 = (x) => Math.max(0, Math.min(255, Math.round(x * 255)));
  for (let l = 0; l < n; l++) {
    const [key, , , strength] = LAYERS[l];
    const paint = P[key];
    const off = l * size * size * 4;
    const rough = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      const v = (y + 0.5) / size;
      for (let x = 0; x < size; x++) {
        const u = (x + 0.5) / size;
        const [h, r, g, b, m, ro] = paint(u, v);
        const i = y * size + x, o = off + i * 4;
        H[i] = h;
        albedo[o] = to8(r); albedo[o + 1] = to8(g); albedo[o + 2] = to8(b); albedo[o + 3] = to8(m);
        rough[i] = ro;
      }
    }
    // Sobel normal from height (wrapping), scaled per layer
    const s = strength * size / 256;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const xm = (x - 1 + size) % size, xp = (x + 1) % size, ym = (y - 1 + size) % size, yp = (y + 1) % size;
        const h = (xx, yy) => H[yy * size + xx];
        const dx = (h(xp, ym) + 2 * h(xp, y) + h(xp, yp)) - (h(xm, ym) + 2 * h(xm, y) + h(xm, yp));
        const dy = (h(xm, yp) + 2 * h(x, yp) + h(xp, yp)) - (h(xm, ym) + 2 * h(x, ym) + h(xp, ym));
        let nx = -dx * s * 0.25, ny = -dy * s * 0.25, nz = 1;
        const l2 = Math.hypot(nx, ny, nz);
        nx /= l2; ny /= l2; nz /= l2;
        const o = off + (y * size + x) * 4;
        normal[o] = to8(nx * 0.5 + 0.5); normal[o + 1] = to8(ny * 0.5 + 0.5); normal[o + 2] = to8(nz * 0.5 + 0.5); normal[o + 3] = to8(rough[y * size + x]);
      }
    }
  }
  return { size, layers: n, albedo, normal };
}
