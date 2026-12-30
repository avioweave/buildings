// Holiday decorations as instance records (drawn with a few InstancedMeshes by mesh.js / batch.js).
// Christmas: string lights along the roofline (following gables), wreaths on doors, window candles on historic
// houses. Halloween: pumpkins by the door, orange/purple string lights.
import { windowRects } from './facade.js';
import { wallTop, partHeight, partContains } from './roof.js';
import { dist } from './polygon.js';

export const DECO_KINDS = ['bulb', 'wreath', 'candle', 'pumpkin'];
const MULTI = [0xff3030, 0x30ff50, 0x3070ff, 0xffd030, 0xff8020];
const WARM = [0xffd9a0];
const COOL = [0xd8ecff, 0xa8c8ff];
const HALLOWEEN = [0xff7a10, 0x9a40ff];

export function addDecorations(ctx) {
  const { spec, kit, lod } = ctx;
  const r = ctx.R('decorations');
  const xmas = spec.holiday === 'christmas';
  const colors = xmas ? (spec.lightScheme === 'multi' ? MULTI : spec.lightScheme === 'cool' ? COOL : WARM) : HALLOWEEN;
  const spacing = lod === 0 ? 0.32 : lod === 1 ? 0.6 : 1.0;
  bulbScale = lod === 0 ? 1 : 1.7;
  const front = (ctx.wallFacades || []).find((w) => w.role === 'front');
  const doLights = xmas ? true : r.chance(0.55);

  // roofline lights
  if (doLights) {
    if (ctx.eaveRing) {
      stringAlong(kit, ctx.eaveRing, spacing, colors, true);
    } else if (ctx.wallFacades && ctx.parts) {
      const all = r.chance(xmas ? 0.45 : 0.15);
      for (const wf of ctx.wallFacades) {
        if (!wf.outer) continue;
        if (!(wf.role === 'front' || all)) continue;
        const pts = [];
        const n = Math.max(2, Math.ceil(wf.len / 0.5));
        const oh = ctx.flat ? 0.04 : Math.max(0.05, ctx.lod <= 1 ? spec.overhang : 0.05);
        for (let i = 0; i <= n; i++) {
          const t = i / n;
          const p = [wf.a[0] + (wf.b[0] - wf.a[0]) * t, wf.a[1] + (wf.b[1] - wf.a[1]) * t];
          const q = [p[0] + wf.n[0] * oh, p[1] + wf.n[1] * oh];
          let h;
          if (ctx.flat) h = wallTop(ctx.parts, p, spec.E) + (ctx.parapet || 0) + 0.05;
          else {
            h = -Infinity;
            for (const part of ctx.parts) if (partContains(part, p)) h = Math.max(h, partHeight(part, q[0], q[1]));
            if (!Number.isFinite(h)) h = spec.E;
            h -= 0.27;
          }
          pts.push([q[0], ctx.y0 + h, q[1]]);
        }
        stringAlong(kit, pts, spacing, colors, false);
      }
    }
  }
  if (lod > 1 || !front) return;
  const f = front.f;
  const P = (u, v, out) => [front.a[0] + front.t[0] * u + front.n[0] * out, ctx.y0 + v, front.a[1] + front.t[1] * u + front.n[1] * out];
  const ry = -Math.atan2(front.n[1], front.n[0]);
  if (xmas) {
    if (f.doorW > 0) kit.addDeco('wreath', P(f.doorC, f.doorBase + 1.65, 0.1), f.doorW > 1.5 ? 1.3 : 1, 0x2f6a2f, ry);
    if (f.garW > 0 && f.garW < 2) kit.addDeco('wreath', P(f.garC, f.doorBase + 1.65, 0.1), 1, 0x2f6a2f, ry);
    const historic = spec.historic && (spec.category === 'res' || spec.category === 'com');
    for (const w of windowRects(f)) {
      const cu = (w.u0 + w.u1) / 2;
      if (historic) kit.addDeco('candle', P(cu, w.v0 + 0.02, 0.06), 1, 0xffc070, ry);
      else if (w.floor === 0 && r.chance(0.35)) kit.addDeco('wreath', P(cu, (w.v0 + w.v1) / 2 + 0.2, 0.08), 0.8, 0x2f6a2f, ry);
    }
  } else {
    const n = 1 + Math.floor(r.next() * 4);
    const baseU = f.doorW > 0 ? f.doorC : front.len / 2;
    const porch = ctx.porch;
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 1 : -1;
      const u = baseU + side * (0.8 + 0.45 * Math.floor(i / 2) + r.range(0, 0.2));
      const onPorch = porch && Math.abs(u - porch.c) < porch.width / 2 - 0.3;
      const out = onPorch ? r.range(0.6, porch.depth - 0.5) : r.range(0.9, 1.6) + (f.doorBase > 0.1 ? 0.6 : 0);
      const v = onPorch ? porch.deck : 0;
      const s = r.range(0.75, 1.3);
      const col = r.chance(0.12) ? 0xe8e4d6 : r.chance(0.1) ? 0x6a8a3a : 0xe8761a;
      kit.addDeco('pumpkin', P(u, v, out), s, col, r.range(0, 6.28));
    }
  }
}

let bulbScale = 1;
function stringAlong(kit, pts, spacing, colors, closed) {
  const list = closed ? [...pts, pts[0]] : pts;
  let ci = 0, carry = 0;
  for (let i = 0; i < list.length - 1; i++) {
    const a = list[i], b = list[i + 1];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    let s = carry;
    while (s < len) {
      const t = s / len;
      kit.addDeco('bulb', [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], bulbScale, colors[ci++ % colors.length], 0);
      s += spacing;
    }
    carry = s - len;
  }
  void dist;
}
