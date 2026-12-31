# Buildings: formalizing the layout-rules engine

## Status: shipped (residential + church)
`src/layout.js` implements both families with real test coverage (`test/layout.test.mjs`, 12
tests: reachability, no-overlap, bathroom/closet adjacency rules, the two worked examples below).
Exported from the package root (`layoutFromSpec`, `residentialLayout`, `churchLayout`,
`validateLayout`, etc.) for other repos/the sim to consume directly. See the README's "Interior
layout rules" section for the API, the rules as implemented, and the scope decision on why this
pass stops at the room-graph + a 2D plan-view demo overlay rather than real 3D interior geometry
(the exterior/massing generator has no floor/ceiling-slab or per-room-material machinery to hook
into yet — that's a separate, larger task).

## Why this matters
Buildings already generates a real, recognizable procedural building from footprint/height/roof/
zoning/type/year (see README) — the exterior/massing side is strong. Lewis separately gave real
**interior layout rules** this session that are only partially reflected in the code so far
(check `buildings/src/facade.js` and any room/plan module first — don't assume they're missing,
confirm it):

- **Residential**: living room as the entry, kitchen adjacent to it, a hallway leading to
  bedroom(s) and a bathroom; the master bedroom optionally gets its own bathroom and a walk-in
  closet; stairs to a basement or 2nd floor are optional.
- **Churches/religious buildings**: one very large open room filled with pews leading to a pulpit,
  plus a vestibule at the entry, with bathrooms and accessory rooms placed behind the pulpit.

## What to build
A standalone **layout-rules module** (`src/layout.js` or similar) that takes a footprint + building
type and returns a room graph (room list + adjacency + door/hallway connections) — pure data, no
three.js — that the existing exterior/massing generator can optionally consume to:
1. Place real interior walls/doors consistent with the room graph (if the repo doesn't already
   render interiors at all, decide with a quick scope check whether this pass includes interior
   geometry or stays at "the rules exist and are tested" for now — don't silently skip interiors if
   the repo already has wall/floor rendering machinery to hook into).
2. Drive window placement sensibly (e.g., a church's single huge room gets windows along both long
   walls, not scattered per the residential window-spacing rule).
3. Expose the room-graph data standalone (not just baked into geometry) so other repos/the sim can
   query "what rooms does this building have" without re-deriving it from the mesh.

Encode each layout family (residential, church, and whatever other `type` values the generator
already accepts — check `README.md`'s building-type list) as its own named rule set, each with
real unit tests proving: every room is reachable, no overlapping rooms, bathroom/closet placement
rules hold when present, and the known examples (a 3-bed/2-bath ranch; a one-nave church with
vestibule) produce a sane graph.

## What to look at first (don't start from scratch)
- `buildings/src/facade.js` — grep hit for layout-adjacent terms; read this fully before writing
  anything, it may already have partial room logic worth extending rather than replacing.
- `buildings/README.md`'s building-type list and LOD system — the layout rules need to respect
  whatever LOD tiers already exist (don't add full interior detail at LOD 3 if that tier is meant
  to be a distant low-poly block).

## Repos to rework once this ships
- **`avioweave/parks`** — cabins and any built structures there should consume the same layout
  rules instead of inventing their own simplified room logic.
- **`avioweave/cemeteries`**, **`avioweave/religious-institutions`** (currently thin/`has_pages:
  false` stubs) — once the church layout family is real, these become much more tractable to build
  out for real, since the hard interior-logic problem is solved upstream.
- **`avioweave/sim`** — confirm the county sim is consuming `buildings` at the version/API level
  this change introduces, not pinned to an older shape that would break.

## Done means
- Real test coverage for the layout-rule engine (room graph correctness, not just "it doesn't
  crash").
- At least the residential and church rule families implemented and demonstrated (live demo shows
  both, even if only exterior + a simple interior wireframe/plan view toggle).
- Push to `main`, no PR. Commit as Lewis Moten with
  `Co-authored-by: Claude Sonnet 5 <noreply@anthropic.com>`.
