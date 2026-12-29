# Style bands (eras)

`yearBuilt` (or `decade`, or `era`) picks a **style band**. Lewis set the rule: style goes by **decade** — the year
with its last digit dropped (1967 → the 1960s). Older work is grouped into broader bands because fewer of those
buildings survive, styles changed more slowly, and a sim needs fewer distinct looks for them:

| Band key | Years | Decades it covers |
|---|---|---|
| `pre1900` | before 1900 | everything up to the 1890s |
| `1900-1929` | 1900–1929 | 1900s, 1910s, 1920s |
| `1930-1949` | 1930–1949 | 1930s, 1940s |
| `1950s` … `2020s` | one band per decade | 1950s, 1960s, 1970s, 1980s, 1990s, 2000s, 2010s, 2020s |

Inputs accepted: `yearBuilt: 1967`, `decade: 1960` or `decade: '1960s'`, `era: '1960s'` or `era: 'pre1900'`. Years after
2029 use the 2020s band. With no year at all the default is 1985 (except types with a historic default, e.g.
`train_station` and `college`).

Each band carries, per building class (homes; commercial and institutional; industrial and farm): weighted wall
materials and colours, roof materials and colours, house roof shapes and pitch range, window style and muntin
pattern, window-frame colours, eave overhang, and the odds of a chimney, porch, shutters, an attached garage and a
cornice. The tables live in [`src/eras.js`](../src/eras.js).

## What is sourced and what is a style choice

**Sourced (factual claims):**

- *Wall materials on new houses, 1973–2025.* The U.S. Census Bureau's *Characteristics of New Housing* table
  "Primary Type of Exterior Wall Material of New Single-Family Houses Completed" [1] gives national shares by year:
  brick 35 % and wood 30 % in 1973; wood the largest share through the late 1970s and 1980s (42–44 % in 1979–1984);
  vinyl siding tracked from 1992 (23 %), rising to 39–40 % in 1999–2002 and still about a quarter in 2020–2025; fiber
  cement tracked from 2005 (9 %), about 22–23 % in 2020–2025; stucco about 27 % in 2019–2023. The weights for the
  1970s–2020s bands follow these trends.
- *Asphalt shingles.* Asphalt shingles and roll roofing were in use in the 1890s [2]; the first mineral-surfaced
  asphalt shingles were made in 1901 [3]. They are therefore rare before 1900 here and common from the 1900–1929
  band on.
- *Slate and metal roofs.* Slate was popular on 19th-century roofs for durability and fire resistance, and remained in
  use into the 1920s (notably on Tudor Revival buildings) [2]. Standing-seam metal covered many early roofs [2].
- *Historic storefronts.* Cast-iron storefront parts were widely available after the 1840s; storefronts typically had
  display windows raised on bulkheads with transoms above, and the early 20th century added decorative transom lights;
  in the 1920s–1930s aluminium, stainless steel and structural glass arrived and transom and signboard were often
  combined [4]. The pre-1900 and 1900–1929 commercial looks (brick fronts, bulkheads, transom band, cornice) follow
  this; the 1930–1949 band uses a plainer "deco" front.
- *Ranch houses.* The suburban ranch house of the 1950s had a low, horizontal silhouette and a rambling plan; the type
  grew from 1930s California work and was promoted by *Sunset* magazine between 1946 and 1958 [5]. The 1950s and 1960s
  bands use low pitches (18–26°), wide eaves and picture windows.
- *Modern farmhouse.* Over the 2010s the modern farmhouse became a staple of new residential design [6]; the 2010s and
  2020s bands add board-and-batten and fiber-cement walls, black window frames and standing-seam roofs.

**Style choices (approximations, not data):** colour palettes, window sizes and spacing, pitch ranges, overhangs,
probabilities of chimneys, porches, shutters and garages, the commercial and industrial looks per band, and the night
light schedules in [`src/schedule.js`](../src/schedule.js). Census shares are national; this library down-weights
stucco (common in the South-West and Florida) because the first user is a Virginia county sim — that is a judgement,
not a measurement. Treat every look as a plausible typical example, not a survey of any real place.

## Band notes (what the generator draws)

| Band | Homes | Commercial / institutional |
|---|---|---|
| Before 1900 | Clapboard or brick, tall narrow 6-over-6 / 2-over-2 windows, steep gable / hip / mansard roofs (38–50°), slate, metal or wood shingles, shutters, chimneys, porches | Brick Main Street fronts with bulkheads, transoms and cornices with brackets; tall upper windows |
| 1900–1929 | Clapboard, brick, shingle siding; Foursquare hips, Craftsman gables, Dutch Colonial gambrels; asphalt shingles appear; deep porches | Brick fronts with transom band and cornice |
| 1930–1949 | Minimal Traditional / Cape Cod: smaller punched windows, shutters, asphalt roofs, few porches | Brick or stucco "deco" fronts, steel casements |
| 1950s | Ranch: brick veneer, low hips and gables, wide eaves, picture windows, early garages | Modernist ribbon windows, brick, concrete and metal panel |
| 1960s | Ranch and split level: brick, sliders, garages, aluminium frames | Curtain-wall offices, concrete |
| 1970s | Earth-tone wood siding (board-and-batten texture), bronze frames, some shed roofs | Concrete and brick, bronze glass, ribbon windows |
| 1980s | Clapboard and early vinyl, white frames, 6-over-6 grids | EIFS stucco, reflective (tinted) curtain walls |
| 1990s | Vinyl siding dominant, hip-and-gable roofs, front garages | Brick-veneer and stucco strips |
| 2000s | Vinyl with brick or stone accents, steeper roofs | EIFS with cultured stone |
| 2010s | Fiber cement and board-and-batten join vinyl; black-framed windows; some metal roofs | Metal panel, brick, large glazing |
| 2020s | Modern farmhouse: white or dark board-and-batten, big black-framed windows, standing-seam roofs, small overhangs | Metal panel and fiber cement, black frames |

## Sources

1. U.S. Census Bureau, *Characteristics of New Housing*, "Primary Type of Exterior Wall Material of New Single-Family
   Houses Completed" (exwallmat_cust.xls, retrieved 2026-12-29). https://www.census.gov/construction/chars/
2. Sarah M. Sweetser, *Preservation Brief 4: Roofing for Historic Buildings*, National Park Service.
   https://www.nps.gov/orgs/1739/upload/preservation-brief-04-roofing.pdf
3. National Bureau of Standards, *Asphalt-Prepared Roll Roofings and Shingles* (BMS 70).
   https://nvlpubs.nist.gov/nistpubs/Legacy/BMS/nbsbuildingmaterialsstructures70.pdf
4. H. Ward Jandl, *Preservation Brief 11: Rehabilitating Historic Storefronts*, National Park Service.
   https://www.nps.gov/orgs/1739/upload/preservation-brief-11-storefronts.pdf
5. David L. Ames and Linda Flint McClellan, *Historic Residential Suburbs* (National Register Bulletin 46), National
   Park Service, 2002. https://www.nps.gov/subjects/nationalregister/upload/NRB46_Suburbs_part1_508.pdf
6. Susan Bady, "The Current State of Modern Farmhouse", *Best In American Living* (NAHB), March 2020.
   https://bestinamericanliving.com/features/2020/03/the-current-state-of-modern-farmhouse/

## Screenshots

The browser test renders one image per band for a house and a Main Street shop (`era-house-<band>.png`,
`era-shop-<band>.png`); the sheets are `screenshots/era-bands-house.jpg` and `screenshots/era-bands-shop.jpg`.
