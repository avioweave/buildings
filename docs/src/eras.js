// Style bands by decade (Lewis, 2026-12-29): yearBuilt -> decade (last digit dropped) -> style band.
// Older work gets broader bands. See docs/ERAS.md for the reasoning, sources and what is an approximation.

/** Texture-array layers (must match textures.js LAYERS order). */
export const L = {
  brick: 0, clapboard: 1, vinyl: 2, boardBatten: 3, stucco: 4, cmu: 5, stone: 6, metalPanel: 7, shingleSiding: 8,
  concrete: 9, asphaltShingle: 10, standingSeam: 11, slate: 12, clayTile: 13, membrane: 14, woodShake: 15,
  corrugated: 16, paint: 17, metalDark: 18, pavement: 19, grass: 20, asphalt: 21, wood: 22, fiberCement: 23,
};

/** Window frame colours (index is stored per vertex). */
export const FRAME_COLORS = [0xf2f0ea, 0x1d1f21, 0x4a3a2a, 0x6b4a2e, 0xa9adb1, 0x24402f, 0xe8dcc0];
export const FRAME = { white: 0, black: 1, bronze: 2, wood: 3, aluminum: 4, green: 5, cream: 6 };

/** Window style codes: style + 10 * muntin pattern. */
export const WIN = { none: 0, punched: 1, tall: 2, picture: 3, ribbon: 4, curtain: 5, modern: 6, clerestory: 7 };
export const MUNTIN = { none: 0, sixOverSix: 1, oneOverOne: 2, casement: 3, prairie: 4, slider: 5 };
/** Ground-floor modes. */
export const GROUND = { same: 0, storefront: 1, blank: 2, loading: 3, hangarDoor: 4, apparatus: 5 };

const W = (pairs) => pairs; // readability: [[value, weight], ...]

// Shared palettes
const BRICK_REDS = [0x8e3b2c, 0x9a4a33, 0x7d3427, 0xa25a3e, 0x874031];
const BRICK_MIXED = [0x8e3b2c, 0xa77b5a, 0x9c6b4f, 0x6e4a3a, 0xb59a7a, 0x8a5a44];
const HISTORIC_PAINT = [0xf1ede2, 0xe8dcc0, 0xd9c9a3, 0xa9b8a0, 0x9fb3c2, 0xc9a27e, 0xb8b4a8, 0x8c9a86];
const MIDCENTURY_PAINT = [0xe9e4d6, 0xd7e2d9, 0xf0e2c2, 0xc8d6df, 0xb9c4b0, 0xe6d3c1, 0xf2f0ea];
const SEVENTIES_PAINT = [0x8a6a4a, 0x6f5a3f, 0xa58d68, 0x7c7353, 0xc2a878, 0x9b7b56];
const VINYL = [0xe9e6dd, 0xd8d2c3, 0xc9c3b2, 0xb9bfb8, 0xa7b2b6, 0xdcd3bd, 0x9aa49c, 0xc2b8a3];
const MODERN = [0xf4f3ef, 0xeeeeea, 0x2b2d2f, 0x5c6266, 0x8e9599, 0xd9d6cf, 0x3e4a45];
const ROOF_DARK = [0x3b3c3e, 0x4a4743, 0x2f3134, 0x55504a, 0x5b5f63];
const ROOF_WARM = [0x5a4a3c, 0x6b5848, 0x4c3f35, 0x7a6a58];
const METAL_ROOF = [0x2c2f33, 0x5d6266, 0x8d969c, 0x7a2e26, 0x3d4f45];
const SLATE = [0x4a4f57, 0x565a60, 0x3f444b, 0x5a5560];

/**
 * Each band: key, label, from/to years (inclusive), decades it covers, and per building class:
 * walls [[layer, weight]], wallTints, roofs [[layer, weight]], roofTints, roofShapes [[shape, weight]] for
 * residential, pitch [lo, hi] degrees, window style/muntin, frame colours, overhang (m), and small feature odds.
 */
export const ERAS = [
  {
    key: 'pre1900', label: 'Before 1900', from: 0, to: 1899, sample: 1885,
    res: {
      walls: W([[L.clapboard, 5], [L.brick, 4], [L.stone, 0.5]]), wallTints: HISTORIC_PAINT, brickTints: BRICK_REDS,
      roofs: W([[L.standingSeam, 3], [L.slate, 4], [L.woodShake, 2]]), roofTints: [...SLATE, 0x6a3a2e, 0x3f4a44],
      roofShapes: W([['gable', 5], ['hip', 2], ['mansard', 1]]), pitch: [38, 50],
      win: WIN.tall, muntin: [[MUNTIN.sixOverSix, 3], [MUNTIN.oneOverOne, 2]], frames: [FRAME.white, FRAME.cream, FRAME.green],
      overhang: 0.35, shutters: 0.6, chimney: 0.95, porch: 0.75, garage: 0, cornice: 0.5,
    },
    com: { walls: W([[L.brick, 8], [L.stone, 1], [L.clapboard, 1]]), wallTints: BRICK_REDS, storefront: 'historic', cornice: 1, win: WIN.tall, muntin: [[MUNTIN.oneOverOne, 3], [MUNTIN.sixOverSix, 1]], frames: [FRAME.white, FRAME.green, FRAME.wood], roofs: W([[L.membrane, 1]]) },
    ind: { walls: W([[L.brick, 1]]), wallTints: BRICK_REDS, win: WIN.tall, muntin: [[MUNTIN.sixOverSix, 1]], frames: [FRAME.green, FRAME.black], roofs: W([[L.standingSeam, 1], [L.membrane, 1]]) },
    note: 'Victorian, Italianate and Greek Revival: tall narrow windows, steep roofs, slate or metal, brick downtown',
  },
  {
    key: '1900-1929', label: '1900-1929', from: 1900, to: 1929, sample: 1915,
    res: {
      walls: W([[L.clapboard, 4], [L.brick, 3], [L.shingleSiding, 1.5], [L.stucco, 0.3]]), wallTints: HISTORIC_PAINT, brickTints: BRICK_MIXED,
      roofs: W([[L.asphaltShingle, 4], [L.slate, 2], [L.standingSeam, 2], [L.woodShake, 1]]), roofTints: [...ROOF_DARK, ...SLATE, 0x6a3a2e],
      roofShapes: W([['gable', 5], ['hip', 3], ['gambrel', 1]]), pitch: [30, 45],
      win: WIN.tall, muntin: [[MUNTIN.oneOverOne, 3], [MUNTIN.prairie, 2], [MUNTIN.sixOverSix, 1]], frames: [FRAME.white, FRAME.cream, FRAME.wood],
      overhang: 0.5, shutters: 0.35, chimney: 0.9, porch: 0.8, garage: 0.05, cornice: 0.2,
    },
    com: { walls: W([[L.brick, 9], [L.stone, 1]]), wallTints: BRICK_MIXED, storefront: 'historic', cornice: 1, win: WIN.tall, muntin: [[MUNTIN.oneOverOne, 3]], frames: [FRAME.white, FRAME.wood], roofs: W([[L.membrane, 1]]) },
    ind: { walls: W([[L.brick, 1]]), wallTints: BRICK_REDS, win: WIN.tall, muntin: [[MUNTIN.sixOverSix, 1]], frames: [FRAME.green, FRAME.black], roofs: W([[L.membrane, 1]]) },
    note: 'Craftsman bungalow, American Foursquare, Colonial and Dutch Colonial Revival; Main Street brick with transoms',
  },
  {
    key: '1930-1949', label: '1930-1949', from: 1930, to: 1949, sample: 1940,
    res: {
      walls: W([[L.clapboard, 3], [L.brick, 3], [L.shingleSiding, 2], [L.vinyl, 1]]), wallTints: MIDCENTURY_PAINT, brickTints: BRICK_REDS,
      roofs: W([[L.asphaltShingle, 8], [L.slate, 0.5], [L.standingSeam, 1]]), roofTints: ROOF_DARK,
      roofShapes: W([['gable', 7], ['hip', 2]]), pitch: [30, 42],
      win: WIN.punched, muntin: [[MUNTIN.sixOverSix, 2], [MUNTIN.oneOverOne, 2], [MUNTIN.casement, 1]], frames: [FRAME.white],
      overhang: 0.3, shutters: 0.5, chimney: 0.8, porch: 0.35, garage: 0.15, cornice: 0,
    },
    com: { walls: W([[L.brick, 7], [L.stucco, 1], [L.stone, 1]]), wallTints: BRICK_MIXED, storefront: 'deco', cornice: 0.5, win: WIN.punched, muntin: [[MUNTIN.casement, 1], [MUNTIN.oneOverOne, 2]], frames: [FRAME.aluminum, FRAME.white], roofs: W([[L.membrane, 1]]) },
    ind: { walls: W([[L.brick, 2], [L.concrete, 1]]), wallTints: BRICK_REDS, win: WIN.ribbon, muntin: [[MUNTIN.sixOverSix, 1]], frames: [FRAME.green, FRAME.black], roofs: W([[L.membrane, 1]]) },
    note: 'Minimal Traditional and Cape Cod houses; Art Deco / Streamline storefronts; steel industrial sash',
  },
  {
    key: '1950s', label: '1950s', from: 1950, to: 1959, sample: 1955,
    res: {
      walls: W([[L.brick, 4.5], [L.clapboard, 2], [L.vinyl, 2.5], [L.stone, 0.4]]), wallTints: MIDCENTURY_PAINT, brickTints: BRICK_MIXED,
      roofs: W([[L.asphaltShingle, 10]]), roofTints: [...ROOF_DARK, ...ROOF_WARM],
      roofShapes: W([['gable', 6], ['hip', 4]]), pitch: [18, 26],
      win: WIN.picture, muntin: [[MUNTIN.oneOverOne, 2], [MUNTIN.none, 1], [MUNTIN.casement, 1]], frames: [FRAME.white, FRAME.aluminum],
      overhang: 0.6, shutters: 0.35, chimney: 0.65, porch: 0.2, garage: 0.45, cornice: 0,
    },
    com: { walls: W([[L.brick, 4], [L.metalPanel, 1], [L.concrete, 2], [L.stone, 1]]), wallTints: BRICK_MIXED, storefront: 'modern', cornice: 0, win: WIN.ribbon, muntin: [[MUNTIN.none, 1]], frames: [FRAME.aluminum], roofs: W([[L.membrane, 1]]) },
    ind: { walls: W([[L.cmu, 2], [L.metalPanel, 1], [L.brick, 1]]), wallTints: [0xcfcac0, 0xb8b4aa, 0xd8d3c6], win: WIN.ribbon, muntin: [[MUNTIN.none, 1]], frames: [FRAME.aluminum], roofs: W([[L.membrane, 1]]) },
    note: 'Ranch houses: long and low, low-pitched roofs, wide eaves, picture windows, brick veneer',
  },
  {
    key: '1960s', label: '1960s', from: 1960, to: 1969, sample: 1965,
    res: {
      walls: W([[L.brick, 4.5], [L.clapboard, 2], [L.vinyl, 2], [L.boardBatten, 0.8], [L.stone, 0.5]]), wallTints: MIDCENTURY_PAINT, brickTints: BRICK_MIXED,
      roofs: W([[L.asphaltShingle, 10]]), roofTints: [...ROOF_DARK, ...ROOF_WARM],
      roofShapes: W([['gable', 6], ['hip', 4]]), pitch: [18, 26],
      win: WIN.picture, muntin: [[MUNTIN.slider, 2], [MUNTIN.oneOverOne, 2], [MUNTIN.none, 1]], frames: [FRAME.aluminum, FRAME.white],
      overhang: 0.6, shutters: 0.4, chimney: 0.55, porch: 0.15, garage: 0.6, cornice: 0,
    },
    com: { walls: W([[L.brick, 3], [L.metalPanel, 1], [L.concrete, 2]]), wallTints: BRICK_MIXED, storefront: 'modern', cornice: 0, win: WIN.curtain, muntin: [[MUNTIN.none, 1]], frames: [FRAME.aluminum, FRAME.black], roofs: W([[L.membrane, 1]]) },
    ind: { walls: W([[L.cmu, 2], [L.metalPanel, 2]]), wallTints: [0xcfcac0, 0xb8b4aa, 0x9aa3a6], win: WIN.ribbon, muntin: [[MUNTIN.none, 1]], frames: [FRAME.aluminum], roofs: W([[L.membrane, 1]]) },
    note: 'Ranch and split-level houses, brick veneer, sliding windows, carports; modernist curtain-wall offices',
  },
  {
    key: '1970s', label: '1970s', from: 1970, to: 1979, sample: 1975,
    res: {
      walls: W([[L.boardBatten, 3], [L.clapboard, 2], [L.brick, 3], [L.stucco, 0.5], [L.vinyl, 0.5]]), wallTints: SEVENTIES_PAINT, brickTints: [0x6e4a3a, 0x7a5442, 0x8a6a52, 0x5c4033],
      roofs: W([[L.asphaltShingle, 9], [L.woodShake, 1]]), roofTints: [...ROOF_WARM, 0x4a4743],
      roofShapes: W([['gable', 6], ['hip', 2.5], ['shed', 1]]), pitch: [20, 32],
      win: WIN.punched, muntin: [[MUNTIN.slider, 2], [MUNTIN.oneOverOne, 2], [MUNTIN.casement, 1]], frames: [FRAME.bronze, FRAME.wood],
      overhang: 0.5, shutters: 0.3, chimney: 0.6, porch: 0.1, garage: 0.65, cornice: 0,
    },
    com: { walls: W([[L.concrete, 3], [L.brick, 3], [L.stucco, 1]]), wallTints: [0xb9ab95, 0xa99b85, 0x8a6a52, 0xcbbfa8], storefront: 'modern', cornice: 0, mansardFascia: 0.35, win: WIN.ribbon, muntin: [[MUNTIN.none, 1]], frames: [FRAME.bronze], roofs: W([[L.membrane, 1]]) },
    ind: { walls: W([[L.metalPanel, 3], [L.cmu, 1]]), wallTints: [0xc2b49a, 0x9aa3a6, 0xb8b4aa], win: WIN.ribbon, muntin: [[MUNTIN.none, 1]], frames: [FRAME.bronze], roofs: W([[L.membrane, 1]]) },
    note: 'Earth tones, wood siding, bronze aluminium windows, contemporary shed roofs; concrete and bronze glass downtown',
  },
  {
    key: '1980s', label: '1980s', from: 1980, to: 1989, sample: 1985,
    res: {
      walls: W([[L.clapboard, 3.5], [L.vinyl, 2.5], [L.brick, 2], [L.stucco, 1]]), wallTints: [...VINYL, 0xd6c6a8, 0xb7a99a], brickTints: BRICK_MIXED,
      roofs: W([[L.asphaltShingle, 10]]), roofTints: ROOF_DARK,
      roofShapes: W([['gable', 6], ['hip', 3]]), pitch: [26, 40],
      win: WIN.punched, muntin: [[MUNTIN.sixOverSix, 2], [MUNTIN.oneOverOne, 2]], frames: [FRAME.white, FRAME.bronze],
      overhang: 0.4, shutters: 0.5, chimney: 0.55, porch: 0.25, garage: 0.75, cornice: 0,
    },
    com: { walls: W([[L.stucco, 3], [L.brick, 2], [L.concrete, 1]]), wallTints: [0xe2d6c2, 0xd8c8b0, 0xc9b8a0, 0xeee6d8], storefront: 'modern', cornice: 0, win: WIN.curtain, muntin: [[MUNTIN.none, 1]], frames: [FRAME.bronze, FRAME.white], roofs: W([[L.membrane, 1]]), glassTint: 0x2c4a52 },
    ind: { walls: W([[L.metalPanel, 3], [L.concrete, 1]]), wallTints: [0xd9d6cf, 0xb8b4aa, 0x9aa3a6], win: WIN.ribbon, muntin: [[MUNTIN.none, 1]], frames: [FRAME.aluminum], roofs: W([[L.membrane, 1]]) },
    note: 'Neo-eclectic houses, wood and early vinyl siding, white frames; EIFS stucco and reflective glass offices',
  },
  {
    key: '1990s', label: '1990s', from: 1990, to: 1999, sample: 1995,
    res: {
      walls: W([[L.vinyl, 3], [L.clapboard, 2.5], [L.brick, 2], [L.stucco, 1]]), wallTints: VINYL, brickTints: BRICK_MIXED,
      roofs: W([[L.asphaltShingle, 10]]), roofTints: ROOF_DARK,
      roofShapes: W([['gable', 5], ['hip', 4]]), pitch: [30, 42],
      win: WIN.punched, muntin: [[MUNTIN.sixOverSix, 3], [MUNTIN.oneOverOne, 2]], frames: [FRAME.white],
      overhang: 0.35, shutters: 0.55, chimney: 0.45, porch: 0.35, garage: 0.85, cornice: 0,
    },
    com: { walls: W([[L.stucco, 2], [L.brick, 3], [L.cmu, 1]]), wallTints: [0xdcd0bc, 0xc9b8a0, 0x9a6a4f, 0xe8e0d0], storefront: 'modern', cornice: 0.3, win: WIN.punched, muntin: [[MUNTIN.none, 1]], frames: [FRAME.aluminum, FRAME.green], roofs: W([[L.membrane, 1]]) },
    ind: { walls: W([[L.metalPanel, 2], [L.concrete, 2]]), wallTints: [0xd9d6cf, 0xc8c4bb], win: WIN.ribbon, muntin: [[MUNTIN.none, 1]], frames: [FRAME.aluminum], roofs: W([[L.membrane, 1]]) },
    note: 'Vinyl siding becomes the most common wall on new houses; brick-veneer and stucco strip centers',
  },
  {
    key: '2000s', label: '2000s', from: 2000, to: 2009, sample: 2005,
    res: {
      walls: W([[L.vinyl, 4], [L.brick, 2], [L.stucco, 1], [L.fiberCement, 1], [L.stone, 0.4]]), wallTints: VINYL, brickTints: BRICK_MIXED,
      roofs: W([[L.asphaltShingle, 10]]), roofTints: ROOF_DARK,
      roofShapes: W([['gable', 5], ['hip', 4]]), pitch: [32, 45],
      win: WIN.punched, muntin: [[MUNTIN.sixOverSix, 2], [MUNTIN.oneOverOne, 2]], frames: [FRAME.white, FRAME.cream],
      overhang: 0.35, shutters: 0.45, chimney: 0.3, porch: 0.4, garage: 0.9, cornice: 0,
    },
    com: { walls: W([[L.stucco, 3], [L.brick, 2], [L.stone, 1]]), wallTints: [0xd8c8ae, 0xc8b496, 0xe6dccb, 0xa58668], storefront: 'modern', cornice: 0.4, win: WIN.punched, muntin: [[MUNTIN.none, 1]], frames: [FRAME.aluminum, FRAME.bronze], roofs: W([[L.membrane, 1]]) },
    ind: { walls: W([[L.concrete, 2], [L.metalPanel, 2]]), wallTints: [0xd9d6cf, 0xc8c4bb], win: WIN.ribbon, muntin: [[MUNTIN.none, 1]], frames: [FRAME.aluminum], roofs: W([[L.membrane, 1]]) },
    note: 'Larger vinyl houses with stone-veneer accents and complex roofs; EIFS and cultured-stone retail',
  },
  {
    key: '2010s', label: '2010s', from: 2010, to: 2019, sample: 2015,
    res: {
      walls: W([[L.vinyl, 3], [L.fiberCement, 2], [L.boardBatten, 1.5], [L.brick, 2], [L.stucco, 0.8], [L.stone, 0.4]]), wallTints: [...VINYL, ...MODERN], brickTints: BRICK_MIXED,
      roofs: W([[L.asphaltShingle, 7], [L.standingSeam, 2]]), roofTints: [...ROOF_DARK, 0x2c2f33],
      roofShapes: W([['gable', 7], ['hip', 2], ['shed', 0.5]]), pitch: [30, 45],
      win: WIN.modern, muntin: [[MUNTIN.none, 2], [MUNTIN.oneOverOne, 2], [MUNTIN.prairie, 1]], frames: [FRAME.black, FRAME.white],
      overhang: 0.3, shutters: 0.2, chimney: 0.15, porch: 0.55, garage: 0.85, cornice: 0,
    },
    com: { walls: W([[L.metalPanel, 3], [L.brick, 2], [L.fiberCement, 1]]), wallTints: [0x5c6266, 0x8e9599, 0xd9d6cf, 0x3e4a45, 0x9a6a4f], storefront: 'modern', cornice: 0, win: WIN.curtain, muntin: [[MUNTIN.none, 1]], frames: [FRAME.black, FRAME.aluminum], roofs: W([[L.membrane, 1]]) },
    ind: { walls: W([[L.metalPanel, 2], [L.concrete, 2]]), wallTints: [0xd9d6cf, 0x8e9599, 0xc8c4bb], win: WIN.ribbon, muntin: [[MUNTIN.none, 1]], frames: [FRAME.black], roofs: W([[L.membrane, 1]]) },
    note: 'Modern farmhouse arrives: board-and-batten, fiber cement, black-framed windows, metal roof accents',
  },
  {
    key: '2020s', label: '2020s', from: 2020, to: 9999, sample: 2024,
    res: {
      walls: W([[L.boardBatten, 3], [L.fiberCement, 2.5], [L.vinyl, 2.5], [L.brick, 1.2], [L.stucco, 0.5]]), wallTints: MODERN, brickTints: [0xe8e4dc, 0x8e3b2c, 0x5c6266],
      roofs: W([[L.standingSeam, 4], [L.asphaltShingle, 6]]), roofTints: METAL_ROOF,
      roofShapes: W([['gable', 8], ['hip', 1], ['shed', 1]]), pitch: [32, 48],
      win: WIN.modern, muntin: [[MUNTIN.none, 3], [MUNTIN.prairie, 1]], frames: [FRAME.black],
      overhang: 0.25, shutters: 0.05, chimney: 0.1, porch: 0.6, garage: 0.85, cornice: 0,
    },
    com: { walls: W([[L.metalPanel, 3], [L.fiberCement, 2], [L.brick, 1]]), wallTints: [0x2b2d2f, 0x5c6266, 0xeeeeea, 0x8e9599, 0x6b4a2e], storefront: 'modern', cornice: 0, win: WIN.curtain, muntin: [[MUNTIN.none, 1]], frames: [FRAME.black], roofs: W([[L.membrane, 1]]) },
    ind: { walls: W([[L.metalPanel, 2], [L.concrete, 2]]), wallTints: [0xeeeeea, 0x5c6266, 0xd9d6cf], win: WIN.ribbon, muntin: [[MUNTIN.none, 1]], frames: [FRAME.black], roofs: W([[L.membrane, 1]]) },
    note: 'Modern farmhouse at its peak: white or black board-and-batten, large black-framed windows, standing-seam roofs',
  },
];

export const ERA_KEYS = ERAS.map((e) => e.key);
export const DEFAULT_YEAR = 1985;

/** Decade of a year (last digit dropped): 1967 -> 1960. */
export const decadeOf = (year) => Math.floor(year / 10) * 10;

/**
 * Resolve a style band from any of: era key ('1960s', 'pre1900'), a decade ('1960s', 1960) or a year (1967).
 * Returns the ERAS entry. Unknown input falls back to the year (or DEFAULT_YEAR).
 */
export function resolveEra({ era, decade, yearBuilt } = {}) {
  if (typeof era === 'string') {
    const hit = ERAS.find((e) => e.key === era);
    if (hit) return hit;
    const m = /^(\d{4})s?$/.exec(era.trim());
    if (m) return eraForYear(Number(m[1]));
  }
  if (decade != null) {
    const d = typeof decade === 'string' ? Number(decade.replace(/s$/, '')) : Number(decade);
    if (Number.isFinite(d)) return eraForYear(decadeOf(d));
  }
  const y = Number(yearBuilt);
  return eraForYear(Number.isFinite(y) && y > 0 ? y : DEFAULT_YEAR);
}

export function eraForYear(year) {
  const d = decadeOf(year);
  return ERAS.find((e) => d >= e.from && d <= e.to) || ERAS[ERAS.length - 1];
}
