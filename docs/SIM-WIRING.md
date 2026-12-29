# Wiring AvioWeave Buildings into AvioWeave Sim

Notes for whoever replaces the sim's extruded blocks (`web/js/features.js` `BuildingLayer.build`). The library is
pure: it takes parameters and returns three.js objects or plain arrays; it never fetches tiles or reads files.

## 1. Record → input

`fromSimRecord(record, opts)` handles both bld tile formats:

| Sim record field | v2 (master today) | v3 (`feature/buildings`) | Library input |
|---|---|---|---|
| `[0]` base (m, lowest DEM under the outline) | ✓ | ✓ | `baseY = href + (base - href) * exag` (pass `opts.exag`, `opts.href` from `ctx.terrain`) |
| `[1]` | height (lidar 90th percentile / Overture / estimate) | eave height | v2 → `height` (top of roof); v3 → `eaveHeight` |
| `[2]` height source code (0 lidar, 1 estimate, 2 Overture ML, 3 Overture OSM) | ✓ | ✓ | `heightSource` (informational) |
| `[3]` flat ring `[e0, n0, e1, n1, ...]` | ✓ | ✓ | `footprint` as `[x, z]` with **x = east, z = −north**, relative to its centroid; add the returned `offset` to the group position |
| `[4]` roof type 0 flat 1 gable 2 hip 3 shed | | ✓ | `roof.shape` |
| `[5]` ridge rise | | ✓ | `height = eave + rise` (flat: `eave + parapet`) |
| `[6]` ridge angle (deg, ENU from east) | | ✓ | `roof.ridgeDir = -angle` (library frame) |
| `[10]` archetype code | | ✓ | `type` via `SIM_ARCHETYPES` (historic codes also set `yearBuilt` 1895 / 1905) |
| `[11]` door edge index | | ✓ | `frontEdge` |
| `[14]` floors | | ✓ | `levels` |

Seeds come from the rounded footprint, so a building looks the same every session and on every machine.
Override `yearBuilt`, `zoning`, `type` when the sim has better data (e.g. the historic-district test →
`yearBuilt: 1905`). Zoning is held in the sim (licence gate), so leave it out and let type/size decide.

The sim sinks walls 1 m into the ground for slopes: pass `sink: 1.0` in the input (default 0.6).

Gas canopies: `build/gas_canopies.py` already knows which footprints are canopies — give those `type: 'gas_canopy'`
(the footprint IS the canopy) and the matching store `type: 'gas_station', canopy: false`.

Water towers are not drawn here (`type: 'water_tower'` falls back to zoning with a warning).

## 2. Per tile

```js
import { fromSimTile, createBuildingBatch, setLighting, holidayForDate } from 'avioweave-buildings';
const items = fromSimTile(tile.data, { exag: ctx.terrain.exag, href: ctx.terrain.href, holiday: holidayForDate(simDate) });
// world-space footprints for the batch (no per-building group transforms):
const inputs = items.map(({ input, offset }) => ({ ...input, sink: 1, lod,
  footprint: input.footprint.map(([x, z]) => [x + offset[0], z + offset[1]]) }));
const { group, stats } = createBuildingBatch(inputs);   // 1 draw call per ~4M vertices + 1 per decoration kind
```

Build one batch per tile per LOD band and swap by camera distance (the ring layer already knows tile distance):
LOD0 < ~150 m, LOD1 < ~400 m, LOD2 < ~900 m, LOD3 beyond. LOD3 is a box with a roof (12–40 triangles) and still
shows the window grid and night lights, so it is safe for the whole county ring. Build far tiles first and near
tiles in idle time; `buildBuildingData(spec, lod)` returns plain arrays, so the work can move to a Worker
(`mergeArrays` + `toGeometry` on the main thread).

## 3. Lighting

All buildings share one material. Call once per frame (or when the clock changes):

```js
setLighting({ hour: simHour, night: simNightFactor });  // night 0..1 from the sim's sun; omit to derive from hour
```

Windows light by occupancy schedule (homes in the evening, offices by day, schools dark at night, hospitals and gas
stations all night), porch lights and signs come on at dusk. The material is `MeshStandardMaterial`, so it uses the
sim's existing directional + hemisphere lights; an environment map is optional (it adds window reflections).

## 4. Things to keep

- The sim's per-building colours hash from the item index; this library hashes from the footprint instead.
- `generateBuilding` output has `userData.spec` (data only, safe to log) and `userData.warnings`.
- No addresses, names or other real-world identifiers are needed or stored.
