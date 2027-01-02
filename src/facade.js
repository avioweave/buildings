// Facade layout shared by the shader (windows drawn per pixel) and the geometry trims (sills, shutters, candles).
// The GLSL in material.js implements exactly the same rules; test/facade.test.mjs checks the JS side.
import { WIN, GROUND } from './eras.js';

/**
 * Per-wall facade parameters.
 * wall: { len, role: 'front'|'side'|'rear', interior? }
 */
export function wallFacade(spec, wall, topV) {
  const T = spec.typeInfo;
  const w = spec.window;
  const len = wall.len;
  let style = w.style;
  let ground = GROUND.same;
  let doorC = 0, doorW = 0, garC = 0, garW = 0;
  let doorBase = spec.category === 'res' && spec.type !== 'shed' ? 0.45 : 0;
  const role = wall.role;
  const t = spec.type;
  const storefrontType = spec.groundStyle === GROUND.storefront;

  if (['warehouse', 'big_box', 'grocery', 'shopping_center'].includes(t) && role !== 'front') style = t === 'warehouse' && role === 'side' ? WIN.ribbon : WIN.none;
  if (t === 'gas_station' && role !== 'front') style = WIN.none;
  if (['big_box', 'grocery'].includes(t) && role === 'front') style = WIN.none;
  if (t === 'barn' && role !== 'front') style = len > 8 ? WIN.punched : WIN.none;
  if (t === 'hangar' && role === 'front') style = WIN.none;
  if (t === 'shed') style = role === 'side' && len > 3 ? WIN.punched : WIN.none;
  if (t === 'townhouse' && role === 'side') style = WIN.none; // party walls

  let target = t === 'barn' ? 5.5 : w.pitch;
  if (len < 1.7 || style === WIN.none) style = WIN.none;
  let count = style === WIN.none ? 0 : Math.max(1, Math.floor((len - 0.5) / target));
  if (style === WIN.ribbon || style === WIN.curtain) count = Math.max(1, Math.round(len / w.pitch));
  let pitch = count ? len / count : 0;
  if (!count && (role === 'front' || storefrontType)) { count = Math.max(1, Math.floor(len / Math.max(2.5, target))); pitch = len / count; }

  if (role === 'front') {
    if (storefrontType) {
      ground = T.groundFront === 'entry' ? 6 : GROUND.storefront;
      doorW = t === 'shopping_center' || T.groundFront === 'entry' ? 1.9 : 1.1;
      doorC = cellCenter(len, count, pitch, 0.5);
      if (T.groundFront === 'entry') { garC = doorC; garW = Math.min(len - 2, t === 'gas_station' ? Math.max(6, len * 0.6) : 14); }
      if (t === 'shopping_center') ground = GROUND.storefront;
    } else if (T.groundFront === 'hangarDoor') {
      ground = GROUND.hangarDoor; doorC = len / 2; doorW = Math.max(3, len - 1.4);
    } else if (T.groundFront === 'apparatus') {
      // Bay count/width is one fixed guess (~4.6 m pitch, 1 m shader "doorW" marker just for the door-blocking
      // logic below) for a standard engine/ladder. A real tiller or tractor-drawn aerial needs one bay noticeably
      // longer and taller for a straight pull-through; that's future work (per-bay size list), not done here.
      ground = GROUND.apparatus;
      const bays = Math.max(1, Math.min(4, Math.floor((len - 3) / 4.6)));
      count = bays + 1; pitch = len / count;
      doorC = cellCenter(len, count, pitch, 0); doorW = 1.0;
    } else if (t === 'barn') {
      ground = GROUND.same; doorC = len / 2; doorW = 0; // big sliding doors are geometry
      garC = len / 2; garW = Math.min(len * 0.42, 5.2);
    } else if (t === 'shed') {
      garC = len / 2; garW = Math.min(len - 1.0, len > 6.5 ? 5.0 : 2.75);
    } else {
      doorW = ['church', 'courthouse', 'library', 'college', 'school', 'hospital', 'civic', 'police', 'post_office', 'bank', 'train_station', 'terminal', 'hotel', 'office', 'highrise', 'apartment'].includes(t) ? 1.8 : 0.95;
      if (t === 'duplex') {
        doorC = cellCenter(len, count, pitch, 0.25); doorW = 0.95;
        garC = cellCenter(len, count, pitch, 0.75); if (Math.abs(garC - doorC) < 1.5) garC = Math.min(len - 0.8, doorC + 2.2);
        garW = 0.95;
      } else if (spec.featureFlags.garage && len >= 9) {
        garW = len >= 14 ? 4.9 : 2.75;
        const left = (spec.seed >> 3) & 1;
        garC = left ? 0.8 + garW / 2 : len - 0.8 - garW / 2;
        const rest0 = left ? garC + garW / 2 + 0.6 : 0.6, rest1 = left ? len - 0.6 : garC - garW / 2 - 0.6;
        doorC = Math.min(rest1, Math.max(rest0, (rest0 + rest1) / 2));
      } else {
        doorC = cellCenter(len, count, pitch, 0.5);
      }
    }
  } else if (role === 'rear') {
    if (T.groundSide === 'loading') { ground = GROUND.loading; count = Math.max(1, Math.floor(len / 6.5)); pitch = len / count; style = WIN.none; }
    else if (storefrontType || spec.category === 'com') { ground = GROUND.blank; doorC = Math.min(len - 0.8, 1.4); doorW = 0.95; }
  } else if (role === 'side') {
    if (storefrontType && spec.historic) ground = GROUND.blank;
  }
  if (wall.clerestory) { style = WIN.clerestory; count = Math.max(1, Math.round(len / 1.6)); pitch = len / count; ground = GROUND.blank; }
  if (wall.interior && style === WIN.none && spec.category !== 'ind') style = w.style;

  const code = style + 10 * (style === WIN.curtain || style === WIN.ribbon || style === WIN.clerestory ? 0 : w.muntin);
  return {
    len, role, pitch: style === WIN.none && ground === GROUND.same ? 0 : pitch, count, floorH: spec.upperH, groundH: spec.groundH,
    topV, style, code, ground, ww: Math.min(w.ww, Math.max(0.4, pitch - 0.45)), wh: wall.clerestory ? wall.clerestoryH : w.wh,
    doorC, doorW, garC, garW, doorBase,
  };
}

function cellCenter(len, count, pitch, frac) {
  if (!count) return len * frac;
  const c = Math.min(count - 1, Math.max(0, Math.floor(count * frac)));
  return (c + 0.5) * pitch;
}

/** Window sill height (metres above the floor base) — mirrors the shader. */
export function sillOf(f, fl, fh) {
  if (fl === 0) return f.doorBase + Math.max(0.7, (fh - f.doorBase - f.wh) * 0.6);
  return Math.max(0.5, (fh - f.wh) * 0.55);
}

/**
 * Window rectangles on a wall (punched-type styles only; curtain/ribbon/storefront return []), in wall (u, v) metres.
 * Mirrors the shader: skips windows overlapping the door/garage ranges on the ground floor and floors above topV.
 */
export function windowRects(f) {
  const out = [];
  if (!f.pitch || !f.count) return out;
  const s = f.style;
  if (![WIN.punched, WIN.tall, WIN.picture, WIN.modern].includes(s)) return out;
  for (let fl = 0; fl < 200; fl++) {
    const base = fl === 0 ? 0 : f.groundH + (fl - 1) * f.floorH;
    const fh = fl === 0 ? f.groundH : f.floorH;
    if (base + fh > f.topV + 0.35) break;
    if (fl === 0 && f.ground !== GROUND.same) continue;
    const sill = sillOf(f, fl, fh);
    for (let c = 0; c < f.count; c++) {
      const cu = (c + 0.5) * f.pitch;
      const u0 = cu - f.ww / 2, u1 = cu + f.ww / 2;
      if (fl === 0 && blocked(f, u0, u1)) continue;
      out.push({ u0, u1, v0: base + sill, v1: base + sill + f.wh, floor: fl, cell: c });
    }
  }
  return out;
}

export function blocked(f, u0, u1) {
  const hit = (c, w) => w > 0 && u1 > c - w / 2 - 0.3 && u0 < c + w / 2 + 0.3;
  return hit(f.doorC, f.doorW) || hit(f.garC, f.garW);
}
