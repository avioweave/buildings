# AvioWeave Buildings

<img src="icon.svg" width="72" height="72" alt="icon" align="right">


Procedural buildings for three.js. Give it a footprint, a height, a roof, the zoning, a building type and the year
it was built, and it returns a building that looks like one — walls with windows and doors, a real roof (gable, hip,
gambrel, mansard, shed, arched, pyramid, sawtooth or flat with parapet), trims, porches, chimneys, signs and the
features that make a type recognizable (a church steeple, a barn with a silo, a fuel canopy, stadium stands and
light towers) — instead of a blank extruded block. Four levels of detail, PBR materials painted in code (zero texture
downloads), window lights that follow the time of day, and optional Christmas or Halloween decorations. A batched
path merges thousands of buildings into a single draw call.

Part of the AvioWeave family; the first user is AvioWeave Sim (the Warren County, Virginia sim). The library takes
parameters only: no addresses, names, network access or real-world data. Same input + same seed = the same building.

Status: **0.1.0**, public on GitHub.

![Every building type at LOD 0](docs/screenshots/types-lod0.jpg)

## Quick start

```html
<script type="importmap">{ "imports": { "three": "https://unpkg.com/three@0.170.0/build/three.module.js" } }</script>
<script type="module">
import * as THREE from 'three';
import { generateBuilding, setLighting } from './src/index.js';

const house = generateBuilding({
  footprint: [[-7, -5], [7, -5], [7, 5], [-7, 5]],   // local metres, x east, z south; may be concave / have holes
  height: 8, roof: { shape: 'auto' }, zoning: 'residential', type: 'house', yearBuilt: 1925, seed: 42,
  lod: 0, holiday: 'christmas', nightLights: true,
});
scene.add(house);
setLighting({ hour: 19.5 });                          // windows light up, porch lights on, string lights glow
</script>
```

Run the demo locally from the repo root: `python3 -m http.server 18731 --bind 127.0.0.1`, open
http://127.0.0.1:18731/docs/ (WebGL 2 needed). It has type, zoning, decade, footprint presets (rectangle, L, U, T,
irregular, courtyard, octagon), height, roof shape and pitch, LOD (or auto by distance), time of day, holiday, seed
and randomize, plus scenes: LOD 0–3 side by side, one footprint in every style band, every type, a mixed street
block, Christmas vs Halloween, a historic Main Street row facing a 2020s strip, and a 2,000-building stress test.

## API

### `generateBuilding(input) → THREE.Group`

| Field | Type | Default | Notes |
|---|---|---|---|
| `footprint` | `[[x, z], ...]`, or `[outer, hole, ...]` | 10 × 8 m box | Local metres. Any winding, concave allowed, holes allowed (courtyards). Duplicate/collinear points are cleaned; a self-intersecting ring falls back to its convex hull (with a warning). |
| `holes` | `[[[x, z], ...], ...]` | – | Alternative way to pass holes. |
| `baseY` | number | 0 | Ground height of the base (lowest ground under the outline). |
| `height` | m | from levels/type | Top of the main roof (ridge, or parapet top for flat roofs). Steeples, chimneys, masts and cupolas may go higher. |
| `eaveHeight` | m | derived | When known (e.g. lidar eave), the roof pitch is fitted between eave and `height`. |
| `levels` | integer | derived | Floors; otherwise from the eave height and the type's floor heights. |
| `roof.shape` | `flat` `gable` `hip` `shed` `gambrel` `mansard` `dome` `arched` `pyramid` `sawtooth` `auto` | `auto` | `auto` picks by type and era. Footprints with holes always get flat roofs; `arched` and `sawtooth` need a near-rectangular footprint. |
| `roof.pitchDeg` | degrees | by type/era | Lowered automatically if the roof would not fit in `height` (and flat when it can't fit at all). |
| `roof.ridgeDir` | degrees | long axis | Ridge direction, measured from +x toward +z. |
| `zoning` | `residential` `commercial` `industrial` `agricultural` `institutional` `mixed` `recreation` | from type | Used to pick a type when none is given; `mixed` gives storefronts. |
| `type` | catalog key or alias (below) | derived | Unknown or missing → derived from zoning + area + height. |
| `yearBuilt` / `decade` / `era` | 1967 / 1960 or `'1960s'` / `'1960s'` or `'pre1900'` | 1985 | Picks the style band ([docs/ERAS.md](docs/ERAS.md)). |
| `seed` | number or string | hash of footprint | Same seed = same choices. |
| `lod` | 0 1 2 3 | 0 | See "Levels of detail". |
| `holiday` (alias `season`) | `none` `christmas` `halloween` | `none` | Decorations on a seeded share of buildings (homes 70 % at Christmas, 50 % at Halloween, fewer for other classes); `decorationRate: 1` decorates every one. |
| `nightLights` | boolean | true | false = windows, porch lights and signs never light. |
| `frontEdge` | index into the input ring | longest edge | Which wall gets the door; or `front: [dx, dz]`, a direction the front should face. |
| `canopy`, `silo`, `mast`, `mastHeight` | | type defaults | Toggles for the gas-station canopy, barn silo and radio mast (turn the mast off when the sim already draws the real one). |
| `wallMaterial`, `wallColor`, `roofColor` | layer name / hex | by era | Overrides. |
| `sink` | m | 0.6 | How far walls continue below `baseY` to hide sloped ground. |
| `groundAt(x, z)` | function | – | Ground height for open types (park paths, headstones, fences) on uneven ground. |

The Group holds one Mesh (one draw call, shared material) and, when decorated, a `decorations` group of
InstancedMeshes. `userData` has `spec` (the resolved, data-only description: type, era, roof, eave, levels, materials,
warnings…), `triangles`, `roofTop` and `warnings`.

### Other entry points

- `generateBuildingLOD(input, [d1, d2, d3])` → `THREE.LOD` with all four levels (default switch distances 60, 220 and
  700 m).
- `createBuildingBatch(inputs, { lod, maxVertices })` → `{ group, stats }`: every building merged into one Mesh per
  ~4 M vertices plus one InstancedMesh per decoration kind. Inputs use world coordinates in their footprints.
- `resolveSpec(input)` (pure data) and `buildBuildingData(spec, lod)` (plain typed arrays, no three.js objects —
  usable in a Worker); `toGeometry(arrays)` and `mergeArrays(list)` turn them into BufferGeometry.
- `setLighting({ hour, night, windowGlow })` — global time of day for every building; `night` (0..1) can come from the
  sim's sun, otherwise it is derived from `hour`. `holidayForDate(date)` gives `christmas` from Thanksgiving to Jan 6
  and `halloween` through October.
- `fromSimRecord(record, opts)` / `fromSimTile(tile, opts)` — AvioWeave Sim bld records to inputs (see
  [docs/SIM-WIRING.md](docs/SIM-WIRING.md)).
- Data tables: `CATALOG`, `TYPE_ALIASES`, `ERAS`, `SCHEDULES`, `TEXTURE_LAYERS`, `ROOF_SHAPES`.

## Building types

Every type builds without errors on rectangles, L, U, concave, holed, triangular, tiny and rotated footprints at every
LOD (unit-tested). Features marked by type are added at LOD 0–1; the big ones (steeple, silo, canopies, towers) stay
down to LOD 2 or 3.

| `type` | What you get | Roofs | Features | Also accepts |
|---|---|---|---|---|
| `house` | House | by era (house styles) | chimney, porch, garage, shutters | detached, residential, bungalow, cabin |
| `townhouse` | Townhouse | gable, flat | stoop, chimney, shutters | terrace, rowhouse, row_house |
| `duplex` | Duplex (two doors) | by era (house styles) | two doors, porch, chimney, shutters | semidetached_house, semi |
| `apartment` | Apartment building | flat, gable, hip | balconies, entry canopy, roof mech | apartments, dormitory, condo |
| `highrise` | Highrise | flat | setback podium + tower, penthouse, roof mech, aviation lights, entry canopy | tower, skyscraper |
| `office` | Office building | flat | entry canopy, roof mech | |
| `small_business` | Small business / Main Street shop | flat, gable | storefront, awning, sign band, cornice, roof mech | commercial, retail, shop, store, business |
| `restaurant` | Restaurant | flat, gable, hip | awning, sign band, patio, roof mech | fast_food, cafe |
| `shopping_center` | Shopping center | flat | covered walk, sign bands, parapet towers, roof mech | mall, strip_mall |
| `grocery` | Grocery store | flat | entry vestibule, sign band, roof mech | supermarket |
| `big_box` | Big-box store | flat | entry vestibule, sign band, roof mech | |
| `bank` | Bank | flat, hip | portico (older), drive-through canopy (1960s+), roof mech | |
| `hotel` | Hotel | flat, hip | porte-cochère, roof mech | |
| `gas_station` | Gas station store + fuel canopy in front (`canopy: false` to skip) | flat | fuel canopy with pumps and lit underside, sign band | gas, fuel, petrol |
| `gas_canopy` | Gas station canopy (the footprint IS the canopy) | flat | posts, lit fascia and underside, pump islands | canopy, roof |
| `hospital` | Hospital | flat | taller centre block with lower wings, emergency canopy, helipad, penthouse, H sign | clinic |
| `school` | School | flat, hip | entry canopy, flagpole, roof mech | kindergarten |
| `college` | College hall | hip, gable, flat | portico, cupola, steps | university |
| `library` | Library | flat, hip | portico, steps | museum |
| `post_office` | Post office | flat, hip | flagpole, steps | |
| `courthouse` | Courthouse / government | hip, flat | portico, cupola, steps, flagpole | townhall, government, city_hall |
| `civic` | Civic building | flat, hip | entry canopy, flagpole | public |
| `fire_station` | Fire station | flat, gable | apparatus bay doors, hose tower, flagpole | fire, firehouse |
| `police` | Police station | flat | entry canopy, flagpole, roof mech | police_station |
| `jail` | Jail / detention center | flat, hip | narrow security-slit windows, perimeter fence with razor wire, corner watchtower | detention, correctional |
| `prison` | Prison (state through supermax — a size tier of `jail`, not a separate catalog key) | flat | same fence/watchtower/slit-window look at a larger scale | penitentiary, corrections, supermax |
| `church` | Church | steep gable | steeple at the gable end, tall windows, steps | chapel, cathedral, place_of_worship |
| `train_station` | Train station (depot) | hip, gable (deep eaves) | platform, platform canopies, chimney | depot, railway_station, station |
| `terminal` | Airport terminal | flat | curtain wall, curb canopy, roof mech | airport_terminal |
| `hangar` | Hangar | arched, gable | full-width door on the gable end, wall packs | |
| `warehouse` | Warehouse | flat, low gable | loading docks + dock canopy, wall packs | industrial, storage |
| `factory` | Factory | sawtooth, flat, gable | smokestack, clerestory glazing, wall packs | manufacture, mill |
| `radio_station` | Radio station (`mast: false` when the sim draws the real mast) | flat, gable | guyed lattice mast with red lights | broadcast, radio |
| `barn` | Farm barn | gambrel, gable | red boards, sliding X-braced doors, hay door, cupola, silo option | farm, stable, cowshed |
| `shed` | Garage / shed | gable, shed | garage door | garage, carport, hut |
| `winery` | Winery | gable, hip | covered terrace, barrels, chimney | vineyard |
| `golf_course` | Golf clubhouse (fairways belong to the terrain) | hip, gable | terrace, cart shed, chimney | clubhouse, golf |
| `gatehouse` | Park gatehouse / entrance booth (tiny, not a scaled-down version of another type) | hip, pyramid | glazed ticket window, striped boom gate | entrance_booth, tollbooth, gate_house |
| `gazebo` | Gazebo (octagonal, open) | pyramid | rails, octagonal roof, finial | bandstand |
| `picnic_pavilion` | Picnic pavilion (open-sided) | gable, hip | posts, open gables, picnic tables | pavilion, shelter |
| `park` | Park furniture in the footprint | – | path, benches, lamps, playground, restroom when it fits | playground |
| `cemetery` | Cemetery | – | rows of plain headstones (no text), obelisks, fence with gate | graveyard |
| `stadium` | Stadium | – | field with lines, grandstands, press box, four light towers | arena, grandstand |

Water towers are drawn by the sim's own tall-structure layer (`type: 'water_tower'` → warning, derived type).
With no type, zoning + area + height choose one (e.g. residential < 45 m² → shed, ≥ 28 m tall → highrise; industrial →
warehouse or factory; commercial by size → small business, shopping center, grocery, big box or office).

## Style bands

Lewis's rule: style goes by **decade** (the year with its last digit dropped), with broader bands for older work.

| Band | Years | Look (homes) |
|---|---|---|
| `pre1900` | before 1900 | clapboard or brick, tall narrow windows, steep slate / metal roofs, porches, Main Street brick with transoms and cornices |
| `1900-1929` | 1900–1929 | Craftsman, Foursquare, Colonial / Dutch Colonial Revival; asphalt shingles arrive |
| `1930-1949` | 1930–1949 | Minimal Traditional and Cape Cod; deco storefronts |
| `1950s` | 1950s | ranch: brick veneer, low roofs, wide eaves, picture windows |
| `1960s` | 1960s | ranch and split level, sliders, garages; curtain-wall offices |
| `1970s` | 1970s | earth-tone wood siding, bronze frames, shed roofs; concrete and bronze glass |
| `1980s` | 1980s | clapboard and early vinyl, white grids; EIFS and reflective glass |
| `1990s` | 1990s | vinyl siding dominant, hip-and-gable roofs, front garages |
| `2000s` | 2000s | vinyl with stone accents, steeper roofs |
| `2010s` | 2010s | fiber cement and board-and-batten, black frames, metal accents |
| `2020s` | 2020s+ | modern farmhouse: board-and-batten, big black-framed windows, standing-seam roofs |

Sources and which parts are approximations: [docs/ERAS.md](docs/ERAS.md).

One image per band, same footprint and seed (house, then Main Street shop):

![House in every style band](docs/screenshots/era-bands-house.jpg)
![Shop in every style band](docs/screenshots/era-bands-shop.jpg)

## Levels of detail

| LOD | Geometry | Typical triangles (house / Main Street shop / church / apartment) |
|---|---|---|
| 0 | Everything: walls, roof with overhang, fascia and soffit, parapets with coping, plinth, window sills/casings/lintels, shutters, door surrounds and steps, porches, chimneys, cornices, awnings, signs, rooftop units, balconies, corner boards, type features, decorations | 541 / 628 / 434 / 7,152 |
| 1 | Same massing and roof (with overhang), chimneys, porches, awnings, signs, big features; no per-window trim | 143 / 72 / 128 / 76 |
| 2 | Walls + roof without overhang on a footprint simplified to 0.5 m; big features only (steeple, silo, canopies) | 18 / 18 / 46 / 16 |
| 3 | Box (or simplified ≤ 8-point outline) with its roof; steeple/silo as simple solids | 18 / 10 / 28 / 16 |

Across all 40 types on their default sizes the mean is 719 / 316 / 125 / 53 triangles. Windows, doors, storefronts,
loading and hangar doors are drawn per pixel by the shared shader from per-vertex facade data, so even LOD 3 shows the
same window grid, and lights it at night. All LODs share one material and one texture array.

![LOD 0 to 3](docs/screenshots/lods-house.jpg)

## Materials, night and holidays

- **PBR textures painted in code** at start-up (~0.2–0.5 s): 24 tileable 256 px layers (brick, clapboard, vinyl,
  board-and-batten, fiber cement, stucco, block, stone, metal panel, shingle siding, concrete, asphalt shingles,
  standing seam, slate, clay tile, membrane, wood shake, corrugated metal, paint, dark metal, pavement, grass, asphalt,
  wood boards) with albedo, tint mask, tangent normals and roughness, plus per-layer metalness. Download size: zero.
- **Night**: windows light by occupancy schedule — homes in the evening, offices by day, retail until closing, schools
  dark at night, hospitals / hotels / gas stations all night — with a seeded share lit per window, warm or cool light,
  curtains and shades. Porch lights, canopy and entry lights, signs, wall packs, stadium lights and red obstruction
  lights come on at dusk. `setLighting({ hour })` drives it all.
- **Christmas**: string lights along eaves and gable rakes (warm white, multicolour or cool white), wreaths on doors,
  window candles on pre-1950 houses and storefronts. **Halloween**: pumpkins on the steps or porch (glowing at night)
  and orange/purple string lights. Instanced; points at LOD 2; none at LOD 3.
- No brand logos or readable business names: signs are plain lit panels.

![Christmas vs Halloween](docs/screenshots/holidays.jpg)

## Performance and size

- Library source: 240 KB (68 KB gzipped), ES modules, no build step; `three` is a peer dependency. Textures: 0 bytes.
- Batch of 2,000 buildings with LOD by distance (68 / 432 / 1,488 / 12 at LOD 0/1/2/3): 184,883 triangles in
  **1 draw call**, built in 0.8 s in the browser. All 2,000 at LOD 3: 57,854 triangles, 1 draw call.
- Building cost on this machine (single thread, Node): ~0.45 ms per building at LOD 3, ~2 ms at LOD 0. That is
  ~18 s for all ~40,000 county buildings at LOD 3 if done at once — build per tile, far tiles first, or in a Worker.
- Frame time on a real GPU (RTX 3080 Ti, Chromium + ANGLE/Vulkan, 1400 × 820, sun shadows off): **2.1 ms** for the
  2,000-building LOD mix and **1.2 ms** with all 2,000 at LOD 3; **40,000 buildings at LOD 3: 1.11 M triangles,
  1 draw call, 3.3 ms per frame** (built in 9.8 s on the main thread). SwiftShader (software) runs of the same scene
  take ~6.8 s per frame and only prove that it renders.

![2,000 buildings](docs/screenshots/stress-2000.jpg)

## Tests

```sh
npm test                                           # node --test: determinism, catalog x footprints x LODs, roof
                                                   # height bounds, roof coverage, triangle budgets, eras, holidays,
                                                   # schedules, sim adapters, textures, privacy
python3 -m http.server 18731 --bind 127.0.0.1 &    # then, with Playwright available:
NODE_PATH=/path/to/node_modules node test/browser-demo.mjs http://127.0.0.1:18731 docs/screenshots
```

The browser check loads the demo in headless Chromium (SwiftShader, or `--gpu` for Vulkan), renders every type and
scene, fails on any page error or a flat-colour frame, measures the stress scene and writes `results.json`.

## Interior layout rules

`src/layout.js` is a standalone, framework-agnostic room-graph engine (pure data, no `three`
dependency) for building types that have real interior rules: **residential** (`house`,
`duplex`, `townhouse`, `apartment`) and **church**. It takes a footprint size (plus a few knobs:
bedroom count, master suite, floors, basement) and returns `{ rooms, doors, entry }` — rooms are
rectangles in local (u, v) footprint metres with a `floor` index (-1 basement, 0 ground, 1
upper), doors are the adjacency graph (including a `null` endpoint for the front door).

```js
import { residentialLayout, churchLayout, layoutFromSpec, validateLayout } from '@avioweave/buildings';

const ranch = residentialLayout({ length: 14, width: 10, bedrooms: 3, masterSuite: true });
// ranch.rooms: living (the entry) + kitchen (adjacent) + hallway + 2 bedrooms +
// masterBedroom + ensuiteBath + walkInCloset + bathroom
validateLayout(ranch); // { ok: true, errors: [] } — every room reachable, no overlaps

const chapel = churchLayout({ length: 16, width: 28, bathrooms: 2, accessoryRooms: 1 });
// chapel.rooms: vestibule (entry) + nave (pews lead to a pulpit zone) + 2 bathrooms + 1 accessory
// room, all placed behind the pulpit

// or derive the input straight from a resolveSpec()-shaped object:
const { family, layout } = layoutFromSpec(resolveSpec({ type: 'house', footprint: myFootprint }));
```

Rules encoded (Lewis's own words, from `LAYOUT-RULES-ROADMAP.md`):
- **Residential**: living room as the entry, kitchen adjacent to it, a hallway leading to
  bedroom(s) and a bathroom; the master bedroom optionally gets its own ensuite bathroom and a
  walk-in closet (reachable **only** through the master bedroom, never directly from the
  hallway); stairs to a basement and/or 2nd floor are optional and carved out of the hallway
  without ever overlapping it.
- **Church**: one large nave filled with pews leading to a pulpit (a zone inside the nave, not a
  separate room), plus a vestibule at the entry, with bathrooms and accessory rooms placed
  behind the pulpit.

Every rule is unit-tested in `test/layout.test.mjs`: every room reachable from the entry (BFS over
the door graph), no two rooms on the same floor overlap, the bathroom/closet adjacency rules hold,
and the two worked examples from the roadmap (a 3-bed/2-bath ranch; a one-nave church with a
vestibule) produce the expected rooms. `windowHint(room)` is advisory per-room data (a church nave
wants windows along both long walls, not the standard per-wall spacing rule) for a future pass to
wire into `facade.js` — it is not yet consumed there.

**Scope decision for this pass**: the exterior/massing generator (`build.js`) only ever builds one
exterior shell per building — there is no floor/ceiling slab geometry, no separate interior wall
height profile, and no per-room material/UV handling to hook real interior walls and doors into.
Building actual 3D interior geometry is therefore a separate, larger task, not a drop-in addition
to this one. This pass ships the room-graph rules + real test coverage + the data API
(`layoutFromSpec`, exported from the package root for the sim/other repos to consume directly),
plus a 2D top-down **plan-view overlay** in the live demo (toggle "Show interior floor plan" under
Look) that renders the actual room graph per floor over the 3D exterior, so the capability is
visible and demonstrable without pretending the walls are real.

## Limitations (honest list)

- Roofs on irregular, non-orthogonal concave footprints use planes from the oriented bounding box, so some walls in
  notches rise to the roof plane; footprints with holes always get flat roofs. Orthogonal L/U/T shapes get proper
  cross gables, hips and valleys.
- Façades are per-pixel windows on flat walls: there is no real window recess or interior (see "Interior layout rules"
  below for the room-graph rules that are now implemented and tested, separately from this exterior rendering);
  trims add depth only at LOD 0.
- Windows are a regular grid per wall (centred); doors go on the front wall. There is no party-wall detection, so
  attached rows only lose side windows for townhouses and historic storefronts.
- Some neighbouring bands look alike on houses with the same seed (pre-1900 vs 1900–1929; 1980s / 1990s / 2000s):
  the differences are mostly trim, window grids and colour odds.
- Types are typical examples, not portraits of real buildings; era looks are approximations (see ERAS.md).
- Open types (park, cemetery, stadium) sit on `baseY` unless `groundAt` is passed.
- Building 40k buildings at once is CPU heavy (see above); there is no Worker wrapper yet.
- GPU timings were taken on one desktop GPU (RTX 3080 Ti); Lewis's Mac and lower-end GPUs are untested.

## Licence

MIT © 2026 Lewis Moten. three.js (MIT) is vendored for the demo only. See [docs/CREDITS.md](docs/CREDITS.md).
