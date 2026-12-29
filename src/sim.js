// Adapters from AvioWeave Sim (county-sim) building tile records to generateBuilding() input.
// The library never reads tiles itself; the sim passes records in. No addresses, names or other real-world data
// are needed or stored: only shape, heights and coarse class codes.
//
// Sim frame: ENU metres, east = +x, north = -z (three.js), y up. Footprints in tiles are flat [e0, n0, e1, n1, ...].

/** Sim archetype codes (feature/buildings build/archetypes.py) -> catalog type (+ a year hint for historic ones). */
export const SIM_ARCHETYPES = [
  { type: 'house' },                          // 0 HOUSE
  { type: 'townhouse' },                      // 1 TOWNHOUSE
  { type: 'small_business', yearBuilt: 1905 }, // 2 HIST_COMMERCIAL
  { type: 'house', yearBuilt: 1895 },          // 3 HIST_HOUSE
  { type: 'shopping_center' },                // 4 SHOPPING
  { type: 'big_box' },                        // 5 BIGBOX
  { type: 'warehouse' },                      // 6 WAREHOUSE
  { type: 'church' },                         // 7 CHURCH
  { type: 'school' },                         // 8 SCHOOL
  { type: 'civic' },                          // 9 CIVIC
  { type: 'barn' },                           // 10 BARN
  { type: 'shed' },                           // 11 SHED
  { type: 'apartment' },                      // 12 APARTMENTS
  { type: 'small_business' },                 // 13 COMMERCIAL
];
/** Sim roof codes (build/roofs.py). */
export const SIM_ROOFS = ['flat', 'gable', 'hip', 'shed'];

/**
 * Convert one sim bld record.
 *  v2 (master today):      [base, height, heightSource, flat]
 *  v3 (feature/buildings): [base, eave, heightSource, flat, roofType, rise, angleDeg, cx, cy, fpSrc, cls, door, garage, fl, floors, parapet]
 * opts: { exag = 1, href = 0, local = true (footprint relative to its centroid), yearBuilt, zoning, holiday,
 *         nightLights, lod, seedSalt }
 * Returns { input, offset: [x, z] } — add `offset` to the generated group's position (x, z) when local is true.
 */
export function fromSimRecord(rec, opts = {}) {
  const exag = opts.exag ?? 1, href = opts.href ?? 0;
  const v3 = rec.length >= 11;
  const flat = rec[3];
  const pts = [];
  for (let i = 0; i + 1 < flat.length; i += 2) pts.push([flat[i], -flat[i + 1]]); // x = east, z = -north
  let ox = 0, oz = 0;
  if (opts.local !== false && pts.length) {
    for (const p of pts) { ox += p[0]; oz += p[1]; }
    ox /= pts.length; oz /= pts.length;
    for (const p of pts) { p[0] -= ox; p[1] -= oz; }
  }
  // stable seed from the rounded footprint (same building -> same look every session)
  let seed = 2166136261;
  for (let i = 0; i < flat.length; i++) { seed ^= Math.round(flat[i] * 10); seed = Math.imul(seed, 16777619) >>> 0; }
  if (opts.seedSalt) seed = (seed ^ Math.imul(opts.seedSalt | 0, 0x9e3779b1)) >>> 0;
  const base = rec[0];
  const input = {
    footprint: pts, baseY: href + (base - href) * exag, seed,
    holiday: opts.holiday, nightLights: opts.nightLights, lod: opts.lod, zoning: opts.zoning,
  };
  if (!v3) {
    input.height = rec[1];
    input.heightSource = rec[2];
  } else {
    const eave = rec[1], rise = rec[5] || 0;
    const roof = SIM_ROOFS[rec[4]] || 'auto';
    input.eaveHeight = eave;
    input.height = eave + (roof === 'flat' ? (rec[15] || 0) : rise);
    input.roof = { shape: roof, ridgeDir: -(rec[6] || 0) };
    const a = SIM_ARCHETYPES[rec[10]];
    if (a) { input.type = a.type; if (a.yearBuilt && opts.yearBuilt == null) input.yearBuilt = a.yearBuilt; }
    if (Number.isInteger(rec[11]) && rec[11] >= 0) input.frontEdge = rec[11];
    if (Number.isInteger(rec[14]) && rec[14] > 0) input.levels = rec[14];
    input.heightSource = rec[2];
  }
  if (opts.yearBuilt != null) input.yearBuilt = opts.yearBuilt;
  return { input, offset: [ox, oz] };
}

/** Convert a whole bld tile JSON ({ z, x, y, b: [records] }) to inputs (local footprints + offsets). */
export function fromSimTile(tile, opts = {}) {
  return (tile.b || []).map((rec) => fromSimRecord(rec, opts));
}
