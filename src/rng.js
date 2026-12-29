// Deterministic random numbers: same seed, same sequence on every platform (32-bit integer maths only).

export function hashString(str) {
  let h = 0x811c9dc5;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Mix any number of integers/strings into one 32-bit seed. */
export function mixSeed(...parts) {
  let h = 0x9e3779b9;
  for (const p of parts) {
    const v = typeof p === 'number' && Number.isFinite(p) ? (Math.round(p * 1000) | 0) : hashString(p);
    h = Math.imul(h ^ v, 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
  }
  return h >>> 0;
}

/** mulberry32 generator with helpers. */
export function makeRng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const r = {
    next,
    range: (lo, hi) => lo + (hi - lo) * next(),
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    chance: (p) => next() < p,
    pick: (arr) => arr[Math.floor(next() * arr.length) % arr.length],
    /** pick from [[value, weight], ...] */
    weighted: (pairs) => {
      let tot = 0;
      for (const [, w] of pairs) tot += Math.max(0, w);
      let x = next() * tot;
      for (const [v, w] of pairs) { x -= Math.max(0, w); if (x <= 0) return v; }
      return pairs[pairs.length - 1][0];
    },
    /** an independent child stream (does not disturb this one's order beyond one draw) */
    fork: (tag) => makeRng(mixSeed(Math.floor(next() * 4294967296), tag)),
  };
  return r;
}

/** Stateless hash to [0, 1) for (seed, i): used where draw order must not matter. */
export function hash01(seed, i = 0, j = 0) {
  let h = Math.imul((seed >>> 0) ^ 0x27d4eb2d, 0x165667b1) ^ Math.imul(i | 0, 0x9e3779b1) ^ Math.imul(j | 0, 0x85ebca77);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
