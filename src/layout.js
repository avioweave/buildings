// Interior layout-rules engine: pure data, no three.js, no dependency on spec.js/build.js.
// Takes a footprint size (+ a few knobs) for a building family and returns a room graph:
// a list of rooms (each a rectangle in local (u, v) footprint metres, u = along the front
// wall, v = depth from the front/entry wall at v=0 toward the rear) plus a door list that
// defines the adjacency/connectivity graph. Framework-agnostic: the exterior/massing
// generator (build.js) does not consume this yet — see README "Interior layout rules" for
// the scope decision on why this pass stops at rules + tests rather than real geometry.
//
// Families implemented: 'residential' (house / duplex / townhouse / apartment-unit shape)
// and 'church' (one-nave religious building). Lewis's rules, verbatim from the roadmap:
//   Residential: living room as the entry, kitchen adjacent to it, a hallway leading to
//   bedroom(s) and a bathroom; the master bedroom optionally gets its own bathroom and a
//   walk-in closet; stairs to a basement or 2nd floor are optional.
//   Church: one very large open room filled with pews leading to a pulpit, plus a
//   vestibule at the entry, with bathrooms and accessory rooms placed behind the pulpit.

export const LAYOUT_FAMILIES = ['residential', 'church'];

/** Catalog building-type key -> layout family, or null if no layout rules apply yet. */
const FAMILY_BY_TYPE = {
  house: 'residential', duplex: 'residential', townhouse: 'residential', apartment: 'residential',
  church: 'church',
};
export function familyForType(type) { return FAMILY_BY_TYPE[type] || null; }

let seq = 0;
function room(name, kind, u0, u1, v0, v1, floor = 0) {
  return { id: `${name}#${seq++}`, name, kind, floor, u0, u1, v0, v1 };
}
function door(a, b, u, v) { return { a, b, u, v }; }

// ------------------------------------------------------------------ residential

/**
 * @param {object} o
 * @param {number} o.length  footprint width along the front wall (u), metres
 * @param {number} o.width   footprint depth from the front/entry wall (v), metres
 * @param {number} [o.floors=1]      1 = everything on the ground floor; 2 = bedrooms/bath upstairs
 * @param {boolean} [o.basement=false]
 * @param {number} [o.bedrooms]      defaults from floor area, clamped 1..5
 * @param {boolean} [o.masterSuite]  defaults to true when bedrooms >= 3
 */
export function residentialLayout(o = {}) {
  seq = 0;
  const L = Math.max(3, o.length ?? 10), W = Math.max(3, o.width ?? 9);
  const floors = Math.max(1, Math.round(o.floors ?? 1));
  const basement = !!o.basement;
  const area = L * W;
  const bedrooms = Math.min(5, Math.max(1, Math.round(o.bedrooms ?? Math.max(1, Math.round(area / 28)))));
  const masterSuite = o.masterSuite ?? bedrooms >= 3;

  const rooms = [], doors = [];
  // Too small for a real plan (e.g. a shed): one undivided room, still a valid graph.
  if (L < 5 || W < 5 || area < 24) {
    const r = room('main', 'living', 0, L, 0, W, 0);
    rooms.push(r);
    doors.push(door(null, r.id, L / 2, 0));
    return finish(rooms, doors, r.id);
  }

  const entryDepth = clamp(W * 0.1, 1.0, 1.8); // the front door opens straight into the living room
  const remaining = W - entryDepth;
  const hallDepth = clamp(remaining * 0.14, 1.1, 1.8);
  const frontDepth = entryDepth + (remaining - hallDepth) * 0.5;
  const rearDepth = W - frontDepth - hallDepth;

  // front band: living room (entry) + kitchen, adjacent, sharing a wall
  const livingW = L * 0.56;
  const living = room('living', 'living', 0, livingW, 0, frontDepth, 0);
  const kitchen = room('kitchen', 'kitchen', livingW, L, 0, frontDepth, 0);
  rooms.push(living, kitchen);
  doors.push(door(null, living.id, L / 2, 0)); // front door = the entry, into the living room
  doors.push(door(living.id, kitchen.id, livingW, frontDepth / 2)); // adjacent

  // hallway band: full width corridor between the living area and the bedrooms/bath
  const hallway = room('hallway', 'hallway', 0, L, frontDepth, frontDepth + hallDepth, 0);
  rooms.push(hallway);

  // rear band: N bedrooms + 1 bathroom, OR upstairs if floors >= 2
  const rearFloor = floors >= 2 ? 1 : 0;
  const rearV0 = floors >= 2 ? 0 : frontDepth + hallDepth;
  const rearV1 = floors >= 2 ? W : W;
  const rearHallway = floors >= 2 ? room('upperHallway', 'hallway', 0, L, 0, clamp(W * 0.18, 1.1, 1.8), rearFloor) : hallway;
  if (floors >= 2) rooms.push(rearHallway);
  const bedBandV0 = floors >= 2 ? rearHallway.v1 : rearV0;
  layoutBedroomRow({ rooms, doors, hallway: rearHallway, L, v0: bedBandV0, v1: rearV1, floor: rearFloor, bedrooms, masterSuite });

  // stairs: a slice carved out of the ground-floor and upper-floor hallways (side by side, never
  // overlapping the hallway rectangle itself), connecting the floors directly.
  let nextSlot = 0;
  if (floors >= 2) {
    const sw = Math.min(2.2, L * 0.16);
    hallway.u0 = nextSlot + sw; rearHallway.u0 = nextSlot + sw; // shrink both hallways to make room
    const stairsDown = room('stairs', 'stairs', nextSlot, nextSlot + sw, hallway.v0, hallway.v1, 0);
    const stairsUp = room('stairs', 'stairs', nextSlot, nextSlot + sw, rearHallway.v0, rearHallway.v1, rearFloor);
    rooms.push(stairsDown, stairsUp);
    doors.push(door(hallway.id, stairsDown.id, hallway.u0, (hallway.v0 + hallway.v1) / 2));
    doors.push(door(stairsDown.id, stairsUp.id, nextSlot + sw / 2, 0)); // the stair run, floor to floor
    doors.push(door(stairsUp.id, rearHallway.id, rearHallway.u0, (rearHallway.v0 + rearHallway.v1) / 2));
    nextSlot += sw;
  }
  if (basement) {
    const bw = Math.min(2.2, L * 0.16);
    hallway.u0 = Math.max(hallway.u0, nextSlot + bw);
    const stairsB0 = room('stairsB', 'stairs', nextSlot, nextSlot + bw, hallway.v0, hallway.v1, 0);
    const basementRoom = room('basement', 'basement', 0, L, 0, W, -1);
    rooms.push(stairsB0, basementRoom);
    doors.push(door(hallway.id, stairsB0.id, hallway.u0, (hallway.v0 + hallway.v1) / 2));
    doors.push(door(stairsB0.id, basementRoom.id, nextSlot + bw / 2, 0));
  }

  doors.push(door(living.id, hallway.id, clamp(livingW * 0.4, hallway.u0 + 0.1, livingW - 0.1), frontDepth));
  return finish(rooms, doors, living.id);
}

function layoutBedroomRow({ rooms, doors, hallway, L, v0, v1, floor, bedrooms, masterSuite }) {
  const bathW = clamp(L * 0.16, 1.8, 2.6);
  // The master bedroom is 1.3x a normal cell wide (see below). Size every cell off that
  // inflated total so the row's width sums to exactly L - bathW: using plain `bedrooms` as
  // the divisor here under-counts the master's extra 0.3 cell, which pushed the last
  // bedroom/bathroom past the footprint's far wall (u1 > L) whenever masterSuite is on.
  const masterExtra = masterSuite ? 0.3 : 0;
  const bedW = (L - bathW) / (bedrooms + masterExtra);
  let u = 0;
  const hallV = floor === hallway.floor ? (hallway.v1 === v0 ? hallway.v1 : hallway.v0) : hallway.v1;
  for (let i = 0; i < bedrooms; i++) {
    const isMaster = masterSuite && i === 0;
    const u0 = u;
    const bu1 = isMaster ? u0 + bedW * 1.3 : u0 + bedW;
    u += bedW;
    if (isMaster) {
      // master bedroom + its own ensuite bathroom + walk-in closet, carved from its own cell
      const bedDepth = (v1 - v0) * 0.62;
      const master = room('masterBedroom', 'bedroom', u0, bu1, v0, v0 + bedDepth, floor);
      const ensuiteW = (bu1 - u0) * 0.5;
      const ensuite = room('ensuiteBath', 'bathroom', u0, u0 + ensuiteW, v0 + bedDepth, v1, floor);
      const closet = room('walkInCloset', 'closet', u0 + ensuiteW, bu1, v0 + bedDepth, v1, floor);
      rooms.push(master, ensuite, closet);
      doors.push(door(hallway.id, master.id, (u0 + bu1) / 2, hallV));
      doors.push(door(master.id, ensuite.id, u0 + ensuiteW / 2, v0 + bedDepth));
      doors.push(door(master.id, closet.id, u0 + ensuiteW + (bu1 - u0 - ensuiteW) / 2, v0 + bedDepth));
      u = bu1;
    } else {
      const bed = room('bedroom', 'bedroom', u0, bu1, v0, v1, floor);
      rooms.push(bed);
      doors.push(door(hallway.id, bed.id, (u0 + bu1) / 2, hallV));
    }
  }
  const bath = room('bathroom', 'bathroom', u, u + bathW, v0, v1, floor);
  rooms.push(bath);
  doors.push(door(hallway.id, bath.id, u + bathW / 2, hallV));
}

// ------------------------------------------------------------------ church

/**
 * @param {object} o
 * @param {number} o.length  footprint width (u)
 * @param {number} o.width   footprint depth, entry to rear wall (v)
 * @param {number} [o.accessoryRooms=2]  rooms behind the pulpit besides the bathroom(s)
 * @param {number} [o.bathrooms=2]
 */
export function churchLayout(o = {}) {
  seq = 0;
  const L = Math.max(4, o.length ?? 14), W = Math.max(6, o.width ?? 24);
  const accessoryRooms = Math.max(0, o.accessoryRooms ?? 2);
  const bathrooms = Math.max(1, o.bathrooms ?? 2);
  const rooms = [], doors = [];

  const vestibuleDepth = clamp(W * 0.08, 1.2, 2.5);
  const rearDepth = clamp(W * 0.13, 1.8, 4.5);
  const naveV0 = vestibuleDepth, naveV1 = W - rearDepth;

  const vestibule = room('vestibule', 'vestibule', 0, L, 0, vestibuleDepth, 0);
  const nave = room('nave', 'nave', 0, L, naveV0, naveV1, 0);
  // the pulpit is a zone inside the nave (pews lead up to it), not a separate walled room
  nave.pulpit = { u0: L * 0.3, u1: L * 0.7, v0: naveV1 - Math.min(2.5, (naveV1 - naveV0) * 0.18), v1: naveV1 };
  nave.pews = { u0: 0.5, u1: L - 0.5, v0: naveV0 + 0.5, v1: nave.pulpit.v0 - 0.3 };
  rooms.push(vestibule, nave);
  doors.push(door(null, vestibule.id, L / 2, 0));
  doors.push(door(vestibule.id, nave.id, L / 2, naveV0));

  // behind the pulpit: bathroom(s) + accessory room(s) (sacristy / office), side by side
  const cells = bathrooms + accessoryRooms;
  const cellW = L / Math.max(1, cells);
  let u = 0;
  for (let i = 0; i < bathrooms; i++) {
    const r = room('bathroom', 'bathroom', u, u + cellW, naveV1, W, 0);
    rooms.push(r);
    doors.push(door(nave.id, r.id, u + cellW / 2, naveV1));
    u += cellW;
  }
  for (let i = 0; i < accessoryRooms; i++) {
    const r = room('accessory', 'accessory', u, u + cellW, naveV1, W, 0);
    rooms.push(r);
    doors.push(door(nave.id, r.id, u + cellW / 2, naveV1));
    u += cellW;
  }

  return finish(rooms, doors, vestibule.id);
}

// ------------------------------------------------------------------ dispatch + helpers

export function resolveLayout(family, opts) {
  if (family === 'residential') return residentialLayout(opts);
  if (family === 'church') return churchLayout(opts);
  throw new Error(`no layout rules for family "${family}"`);
}

/** Derive layout input from a resolved building spec (spec.js's resolveSpec output). */
export function layoutFromSpec(spec, opts = {}) {
  const family = familyForType(spec.type);
  if (!family) return null;
  const b = spec.outer ? boundsOf(spec.outer) : null;
  const L = spec.frame?.L ?? b?.L, W = spec.frame?.W ?? b?.W;
  const floors = (spec.levels ?? 1) >= 2 ? 2 : 1;
  if (family === 'church') return { family, layout: churchLayout({ length: L, width: W, ...opts }) };
  return { family, layout: residentialLayout({ length: L, width: W, floors, basement: !!opts.basement, ...opts }) };
}
function boundsOf(ring) {
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const [x, z] of ring) { if (x < u0) u0 = x; if (x > u1) u1 = x; if (z < v0) v0 = z; if (z > v1) v1 = z; }
  return { L: u1 - u0, W: v1 - v0 };
}

function finish(rooms, doors, entry) {
  return { rooms, doors, entry };
}
function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }

/** BFS over the door graph (room ids as nodes, doors as edges; a null endpoint is the outside/entry edge). */
export function reachableIds(layout) {
  const adj = new Map();
  for (const r of layout.rooms) adj.set(r.id, []);
  for (const d of layout.doors) {
    if (d.a == null || d.b == null) continue;
    adj.get(d.a).push(d.b); adj.get(d.b).push(d.a);
  }
  const seen = new Set([layout.entry]);
  const queue = [layout.entry];
  while (queue.length) {
    const id = queue.shift();
    for (const n of adj.get(id) || []) if (!seen.has(n)) { seen.add(n); queue.push(n); }
  }
  return seen;
}

/** Axis-aligned rectangle overlap test (same floor only); touching edges (sharing a wall) are not an overlap. */
export function roomsOverlap(a, b, eps = 1e-6) {
  if (a.floor !== b.floor) return false;
  return a.u0 < b.u1 - eps && b.u0 < a.u1 - eps && a.v0 < b.v1 - eps && b.v0 < a.v1 - eps;
}

/**
 * Validate a room graph: every room reachable, no two rooms on the same floor overlap, and
 * every room stays inside the building's own footprint (0..L along u, 0..W along v) — a room
 * with u1 > L or v1 > W would stick out through the exterior wall, which is just as invalid
 * as an overlap even though it never collides with another room rectangle.
 */
export function validateLayout(layout, bounds) {
  const errors = [];
  const reachable = reachableIds(layout);
  for (const r of layout.rooms) if (!reachable.has(r.id)) errors.push(`room ${r.name} (${r.id}) is not reachable from the entry`);
  for (let i = 0; i < layout.rooms.length; i++) {
    for (let j = i + 1; j < layout.rooms.length; j++) {
      if (roomsOverlap(layout.rooms[i], layout.rooms[j])) errors.push(`rooms ${layout.rooms[i].name} and ${layout.rooms[j].name} overlap on floor ${layout.rooms[i].floor}`);
    }
  }
  if (bounds) {
    const eps = 1e-6;
    for (const r of layout.rooms) {
      if (r.kind === 'basement') continue; // basement is its own floor plate, sized off the footprint directly
      if (r.u0 < -eps || r.v0 < -eps || r.u1 > bounds.L + eps || r.v1 > bounds.W + eps) {
        errors.push(`room ${r.name} (${r.id}) extends outside the footprint (u ${r.u0.toFixed(3)}..${r.u1.toFixed(3)} of 0..${bounds.L}, v ${r.v0.toFixed(3)}..${r.v1.toFixed(3)} of 0..${bounds.W})`);
      }
    }
  }
  return { ok: errors.length === 0, errors };
}

/**
 * Advisory window-placement hint per room (data only — not yet wired into facade.js/material.js).
 * Church naves want windows along both long side walls rather than the residential per-wall
 * spacing rule; everything else uses the standard rule.
 */
export function windowHint(room) {
  if (room.kind === 'nave') return 'both-long-walls';
  return 'standard';
}
