// Layout-rules engine tests: room graph correctness (reachability, no overlaps, bathroom/
// closet placement rules), not just "it doesn't crash". Pure data module, no three.js/DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  residentialLayout, churchLayout, resolveLayout, familyForType, layoutFromSpec,
  reachableIds, roomsOverlap, validateLayout, LAYOUT_FAMILIES, windowHint,
} from '../src/layout.js';

function doorPartnersOf(layout, roomId) {
  const out = [];
  for (const d of layout.doors) {
    if (d.a === roomId) out.push(d.b);
    if (d.b === roomId) out.push(d.a);
  }
  return out;
}
function assertNoOverlaps(layout) {
  for (let i = 0; i < layout.rooms.length; i++) {
    for (let j = i + 1; j < layout.rooms.length; j++) {
      assert.equal(roomsOverlap(layout.rooms[i], layout.rooms[j]), false,
        `${layout.rooms[i].name} (${layout.rooms[i].floor}) overlaps ${layout.rooms[j].name} (${layout.rooms[j].floor})`);
    }
  }
}
function assertFullyReachable(layout) {
  const reached = reachableIds(layout);
  for (const r of layout.rooms) assert.ok(reached.has(r.id), `${r.name} not reachable from the entry`);
  assert.equal(reached.size, layout.rooms.length);
}

test('LAYOUT_FAMILIES lists exactly residential and church', () => {
  assert.deepEqual([...LAYOUT_FAMILIES].sort(), ['church', 'residential']);
});

test('familyForType maps catalog keys to families', () => {
  assert.equal(familyForType('house'), 'residential');
  assert.equal(familyForType('duplex'), 'residential');
  assert.equal(familyForType('townhouse'), 'residential');
  assert.equal(familyForType('apartment'), 'residential');
  assert.equal(familyForType('church'), 'church');
  assert.equal(familyForType('warehouse'), null);
  assert.equal(familyForType('nonsense'), null);
});

test('resolveLayout dispatches by family and rejects unknown families', () => {
  const r = resolveLayout('residential', { length: 12, width: 9 });
  assert.ok(r.rooms.length > 0);
  const c = resolveLayout('church', { length: 14, width: 24 });
  assert.ok(c.rooms.some((x) => x.kind === 'nave'));
  assert.throws(() => resolveLayout('industrial', {}));
});

// ------------------------------------------------------------------ residential: known example

test('known example: 3-bed / 2-bath ranch is a sane, fully-connected graph', () => {
  const L = residentialLayout({ length: 14, width: 10, floors: 1, bedrooms: 3, masterSuite: true });
  assertFullyReachable(L);
  assertNoOverlaps(L);
  const byKind = (k) => L.rooms.filter((r) => r.kind === k);
  assert.equal(byKind('living').length, 1, 'living room as the entry');
  assert.equal(byKind('kitchen').length, 1);
  assert.equal(byKind('hallway').length, 1);
  assert.equal(byKind('bedroom').length, 3, 'master + 2 regular bedrooms');
  assert.equal(byKind('bathroom').length, 2, 'hall bath + ensuite = 2 baths');
  assert.equal(byKind('closet').length, 1, 'master gets a walk-in closet');

  // living room is literally the entry (has the outside door)
  const living = byKind('living')[0];
  assert.ok(L.doors.some((d) => d.a == null && d.b === living.id));
  // kitchen is adjacent to the living room
  const kitchen = byKind('kitchen')[0];
  assert.ok(L.doors.some((d) => (d.a === living.id && d.b === kitchen.id) || (d.b === living.id && d.a === kitchen.id)));
});

test('known example: one-nave church with vestibule is sane and fully connected', () => {
  const L = churchLayout({ length: 16, width: 28, bathrooms: 2, accessoryRooms: 1 });
  assertFullyReachable(L);
  assertNoOverlaps(L);
  const nave = L.rooms.find((r) => r.kind === 'nave');
  const vestibule = L.rooms.find((r) => r.kind === 'vestibule');
  assert.ok(nave && vestibule);
  // vestibule holds the entry door, and is the only room between the entry and the nave
  assert.ok(L.doors.some((d) => d.a == null && d.b === vestibule.id));
  assert.ok(L.doors.some((d) => (d.a === vestibule.id && d.b === nave.id) || (d.a === nave.id && d.b === vestibule.id)));
  assert.equal(L.rooms.filter((r) => r.kind === 'bathroom').length, 2);
  assert.equal(L.rooms.filter((r) => r.kind === 'accessory').length, 1);
  // bathrooms/accessory rooms sit behind the pulpit (v >= pulpit's far edge), never inside the nave
  for (const r of L.rooms) if (r.kind === 'bathroom' || r.kind === 'accessory') assert.ok(r.v0 >= nave.pulpit.v1 - 1e-6);
  // the pulpit and pew zones are metadata inside the nave's own bounds, not separate rooms
  assert.ok(nave.pulpit.u0 >= nave.u0 && nave.pulpit.u1 <= nave.u1 && nave.pulpit.v1 <= nave.v1);
  assert.ok(nave.pews.v1 <= nave.pulpit.v0 + 1e-6, 'pews lead up to the pulpit, not past it');
});

// ------------------------------------------------------------------ residential: property sweep

test('residential: every bedroom count 1-5, with/without a 2nd floor, with/without a basement, is valid', () => {
  for (const bedrooms of [1, 2, 3, 4, 5]) {
    for (const floors of [1, 2]) {
      for (const basement of [false, true]) {
        const L = residentialLayout({ length: 10 + bedrooms * 2.4, width: 9 + bedrooms, floors, basement, bedrooms, masterSuite: bedrooms >= 3 });
        const v = validateLayout(L);
        assert.ok(v.ok, `bedrooms=${bedrooms} floors=${floors} basement=${basement}: ${v.errors.join('; ')}`);
        assertFullyReachable(L);
        assertNoOverlaps(L);
      }
    }
  }
});

test('residential: a tiny footprint (e.g. a shed) degrades to a single valid room, not garbage geometry', () => {
  const L = residentialLayout({ length: 4, width: 3 });
  assertFullyReachable(L);
  assertNoOverlaps(L);
  assert.equal(L.rooms.length, 1);
});

// ------------------------------------------------------------------ bathroom / closet rules

test('residential: the ensuite bathroom and walk-in closet are reachable ONLY through the master bedroom', () => {
  const L = residentialLayout({ length: 15, width: 11, floors: 1, bedrooms: 3, masterSuite: true });
  const master = L.rooms.find((r) => r.name === 'masterBedroom');
  const ensuite = L.rooms.find((r) => r.name === 'ensuiteBath');
  const closet = L.rooms.find((r) => r.name === 'walkInCloset');
  assert.ok(master && ensuite && closet);
  assert.deepEqual(doorPartnersOf(L, ensuite.id), [master.id], 'ensuite only opens into the master bedroom');
  assert.deepEqual(doorPartnersOf(L, closet.id), [master.id], 'walk-in closet only opens into the master bedroom');
  // they are adjacent (share a wall) to the master bedroom, not floating detached rectangles
  assert.ok(!roomsOverlap(master, ensuite) && adjacent(master, ensuite));
  assert.ok(!roomsOverlap(master, closet) && adjacent(master, closet));
  // removing the master bedroom disconnects both from the rest of the house (true ensuite semantics)
  const withoutMaster = { ...L, doors: L.doors.filter((d) => d.a !== master.id && d.b !== master.id) };
  const reached = reachableIds(withoutMaster);
  assert.ok(!reached.has(ensuite.id) && !reached.has(closet.id));
});

test('residential: the hall bathroom hangs off the hallway, reachable without going through any bedroom', () => {
  const L = residentialLayout({ length: 15, width: 11, floors: 1, bedrooms: 3, masterSuite: true });
  const bath = L.rooms.find((r) => r.name === 'bathroom');
  const hallway = L.rooms.find((r) => r.kind === 'hallway');
  assert.ok(bath && hallway);
  assert.deepEqual(doorPartnersOf(L, bath.id), [hallway.id]);
});

test('residential: without masterSuite there is no ensuite bathroom or walk-in closet', () => {
  const L = residentialLayout({ length: 12, width: 9, floors: 1, bedrooms: 2, masterSuite: false });
  assert.equal(L.rooms.filter((r) => r.kind === 'closet').length, 0);
  assert.equal(L.rooms.filter((r) => r.name === 'ensuiteBath').length, 0);
  assert.equal(L.rooms.filter((r) => r.kind === 'bathroom').length, 1, 'just the one hall bathroom');
});

function adjacent(a, b, eps = 1e-6) {
  const touchesU = (Math.abs(a.u1 - b.u0) < eps || Math.abs(b.u1 - a.u0) < eps) && a.v0 < b.v1 - eps && b.v0 < a.v1 - eps;
  const touchesV = (Math.abs(a.v1 - b.v0) < eps || Math.abs(b.v1 - a.v0) < eps) && a.u0 < b.u1 - eps && b.u0 < a.u1 - eps;
  return touchesU || touchesV;
}

// ------------------------------------------------------------------ layoutFromSpec glue

test('layoutFromSpec derives a layout from a resolveSpec()-shaped object, or null for non-layout types', () => {
  const specHouse = { type: 'house', frame: { L: 12, W: 9 }, levels: 2 };
  const out = layoutFromSpec(specHouse);
  assert.equal(out.family, 'residential');
  assertFullyReachable(out.layout);
  assertNoOverlaps(out.layout);

  const specChurch = { type: 'church', frame: { L: 24, W: 13 }, levels: 1 };
  const outC = layoutFromSpec(specChurch);
  assert.equal(outC.family, 'church');

  const specWarehouse = { type: 'warehouse', frame: { L: 80, W: 45 }, levels: 1 };
  assert.equal(layoutFromSpec(specWarehouse), null);
});

// ------------------------------------------------------------------ window hint (advisory data only)

test('windowHint: church naves want both-long-walls, everything else is standard', () => {
  const L = residentialLayout({ length: 12, width: 9 });
  for (const r of L.rooms) assert.equal(windowHint(r), 'standard');
  const C = churchLayout({ length: 14, width: 24 });
  const nave = C.rooms.find((r) => r.kind === 'nave');
  assert.equal(windowHint(nave), 'both-long-walls');
  assert.equal(windowHint(C.rooms.find((r) => r.kind === 'vestibule')), 'standard');
});
