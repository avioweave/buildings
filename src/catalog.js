// Catalog of known building types. Every entry is data; build.js and features.js read it.
// category: res | com | ind | ins | agr | open   (picks the era table: res uses era.res, com/ins use era.com,
// ind/agr use era.ind unless the type overrides walls/roofs).
import { L, WIN, MUNTIN, GROUND } from './eras.js';

/** Night-light occupancy profiles (index into the schedule table in schedule.js). */
export const PROFILE = { none: 0, residential: 1, office: 2, retail: 3, industrial: 4, h24: 5, school: 6, worship: 7, hotel: 8, farm: 9, restaurant: 10 };

const F = (g, u, max) => ({ g, u, max });

export const CATALOG = {
  house: { label: 'House', category: 'res', zoning: 'residential', floors: F(2.9, 2.8, 3), profile: PROFILE.residential, features: ['chimney', 'porch', 'garage', 'shutters'], size: [12, 9, 8] },
  townhouse: { label: 'Townhouse', category: 'res', zoning: 'residential', floors: F(2.9, 2.8, 4), roof: [['gable', 3], ['flat', 2]], profile: PROFILE.residential, features: ['stoop', 'chimney', 'shutters'], size: [7, 12, 10] },
  duplex: { label: 'Duplex', category: 'res', zoning: 'residential', floors: F(2.9, 2.8, 3), profile: PROFILE.residential, features: ['twoDoors', 'porch', 'chimney', 'shutters'], size: [16, 10, 8.5] },
  apartment: { label: 'Apartment building', category: 'res', zoning: 'residential', floors: F(3.0, 2.9, 8), roof: [['flat', 3], ['gable', 2], ['hip', 1]], profile: PROFILE.residential, features: ['balconies', 'entryCanopy', 'roofMech'], size: [40, 16, 13] },
  highrise: { label: 'Highrise', category: 'com', zoning: 'commercial', floors: F(4.8, 3.6, 80), roof: [['flat', 1]], profile: PROFILE.office, features: ['setback', 'penthouse', 'roofMech', 'aviationLight', 'entryCanopy'], size: [32, 26, 70], parapet: 0.9 },
  office: { label: 'Office building', category: 'com', zoning: 'commercial', floors: F(4.2, 3.7, 12), roof: [['flat', 1]], profile: PROFILE.office, features: ['entryCanopy', 'roofMech'], size: [36, 20, 12], parapet: 0.8 },
  small_business: { label: 'Small business', category: 'com', zoning: 'commercial', floors: F(4.3, 3.5, 3), roof: [['flat', 4], ['gable', 1]], ground: GROUND.storefront, profile: PROFILE.retail, features: ['awning', 'signBand', 'cornice', 'roofMech'], size: [10, 20, 8], parapet: 0.9 },
  restaurant: { label: 'Restaurant', category: 'com', zoning: 'commercial', floors: F(4.2, 3.4, 2), roof: [['flat', 2], ['gable', 2], ['hip', 1]], ground: GROUND.storefront, profile: PROFILE.restaurant, features: ['awning', 'signBand', 'patio', 'roofMech'], size: [18, 14, 6] , parapet: 0.8 },
  shopping_center: { label: 'Shopping center', category: 'com', zoning: 'commercial', floors: F(5.6, 0, 1), roof: [['flat', 1]], ground: GROUND.storefront, profile: PROFILE.retail, features: ['walkCanopy', 'signBand', 'parapetSteps', 'roofMech'], size: [90, 24, 7], parapet: 1.4 },
  grocery: { label: 'Grocery store', category: 'com', zoning: 'commercial', floors: F(7.0, 0, 1), roof: [['flat', 1]], ground: GROUND.storefront, groundFront: 'entry', profile: PROFILE.retail, features: ['entryVestibule', 'signBand', 'roofMech', 'cartCorral'], size: [70, 50, 8.5], parapet: 1.2 },
  big_box: { label: 'Big-box store', category: 'com', zoning: 'commercial', floors: F(8.5, 0, 1), roof: [['flat', 1]], ground: GROUND.storefront, groundFront: 'entry', profile: PROFILE.retail, features: ['entryVestibule', 'signBand', 'roofMech'], size: [110, 80, 10], parapet: 1.2 },
  bank: { label: 'Bank', category: 'com', zoning: 'commercial', floors: F(4.4, 3.6, 3), roof: [['flat', 2], ['hip', 2]], profile: PROFILE.office, features: ['portico', 'driveThru', 'roofMech'], size: [20, 14, 7], parapet: 0.8 },
  hotel: { label: 'Hotel', category: 'com', zoning: 'commercial', floors: F(4.0, 3.0, 20), roof: [['flat', 3], ['hip', 1]], profile: PROFILE.hotel, features: ['porteCochere', 'roofMech'], size: [60, 18, 16], parapet: 0.6 },
  gas_station: { label: 'Gas station', category: 'com', zoning: 'commercial', floors: F(4.2, 0, 1), roof: [['flat', 1]], ground: GROUND.storefront, groundFront: 'entry', profile: PROFILE.h24, features: ['fuelCanopy', 'signBand', 'roofMech'], size: [18, 12, 5], parapet: 0.8, note: 'the store; a fuel canopy is added in front of the entry wall (canopy: false to skip)' },
  gas_canopy: { label: 'Gas station canopy', category: 'open', zoning: 'commercial', floors: F(5.2, 0, 1), roof: [['flat', 1]], profile: PROFILE.h24, features: ['canopyOnly'], open: true, size: [28, 12, 5.6], note: 'the footprint IS the canopy (posts, fascia, lit underside, pump islands)' },
  hospital: { label: 'Hospital', category: 'ins', zoning: 'institutional', floors: F(4.6, 4.0, 14), roof: [['flat', 1]], win: WIN.ribbon, profile: PROFILE.h24, features: ['emergencyCanopy', 'helipad', 'penthouse', 'roofMech', 'hSign', 'wings'], size: [70, 40, 24], parapet: 0.9 },
  school: { label: 'School', category: 'ins', zoning: 'institutional', floors: F(4.0, 3.8, 3), roof: [['flat', 3], ['hip', 1]], profile: PROFILE.school, features: ['entryCanopy', 'flagpole', 'roofMech'], size: [80, 22, 5], parapet: 0.6 },
  college: { label: 'College hall', category: 'ins', zoning: 'institutional', floors: F(4.4, 3.9, 6), roof: [['hip', 2], ['gable', 2], ['flat', 1]], walls: [[L.brick, 4], [L.stone, 1]], profile: PROFILE.school, features: ['portico', 'cupola', 'steps'], size: [46, 18, 16], eraFloor: 1900 },
  library: { label: 'Library', category: 'ins', zoning: 'institutional', floors: F(4.6, 4.0, 3), roof: [['flat', 2], ['hip', 2]], profile: PROFILE.office, features: ['portico', 'steps'], size: [30, 20, 9], parapet: 0.8 },
  post_office: { label: 'Post office', category: 'ins', zoning: 'institutional', floors: F(4.6, 3.8, 2), roof: [['flat', 2], ['hip', 1]], profile: PROFILE.office, features: ['flagpole', 'steps'], size: [26, 18, 7], parapet: 0.8 },
  courthouse: { label: 'Courthouse / government', category: 'ins', zoning: 'institutional', floors: F(4.8, 4.2, 5), roof: [['hip', 2], ['flat', 1]], walls: [[L.brick, 3], [L.stone, 2]], profile: PROFILE.office, features: ['portico', 'cupola', 'steps', 'flagpole'], size: [34, 24, 15] },
  civic: { label: 'Civic building', category: 'ins', zoning: 'institutional', floors: F(4.2, 3.8, 4), roof: [['flat', 2], ['hip', 1]], profile: PROFILE.office, features: ['entryCanopy', 'flagpole'], size: [30, 20, 9], parapet: 0.7 },
  fire_station: { label: 'Fire station', category: 'ins', zoning: 'institutional', floors: F(4.8, 3.5, 2), roof: [['flat', 3], ['gable', 1]], groundFront: 'apparatus', profile: PROFILE.h24, features: ['hoseTower', 'flagpole'], size: [26, 20, 8], parapet: 0.7 },
  police: { label: 'Police station', category: 'ins', zoning: 'institutional', floors: F(4.2, 3.7, 3), roof: [['flat', 1]], profile: PROFILE.h24, features: ['entryCanopy', 'flagpole', 'roofMech'], size: [30, 18, 8], parapet: 0.7 },
  // Jail and prison are a small size/security tier (like house -> apartment -> highrise): same features, bigger and
  // more closed off. Security *level* has no home in PROFILE (night-light occupancy) or ZONING (land use), so a
  // supermax is just 'prison' at the large end of its size range rather than a third catalog key -- it reads the
  // same perimeter fence + watchtower + minimal glazing, only taller/longer, which doesn't earn its own type.
  jail: { label: 'Jail / detention center', category: 'ins', zoning: 'institutional', floors: F(4.4, 3.8, 2), roof: [['flat', 3], ['hip', 1]], win: WIN.punched, profile: PROFILE.h24, features: ['secureFence', 'guardTower', 'roofMech'], size: [40, 24, 8], parapet: 0.6, note: 'narrow punched windows, perimeter security fence with razor wire and a corner watchtower' },
  prison: { label: 'Prison (state through supermax)', category: 'ins', zoning: 'institutional', floors: F(4.6, 4.0, 4), roof: [['flat', 1]], win: WIN.punched, profile: PROFILE.h24, features: ['secureFence', 'guardTower', 'roofMech'], size: [100, 60, 12], parapet: 0.5, note: 'the larger/higher-security tier of jail: bigger footprint, taller fence and towers, same minimal-glazing look' },
  church: { label: 'Church', category: 'ins', zoning: 'institutional', floors: F(7.0, 0, 1), roof: [['gable', 1]], pitch: [45, 55], frontEnd: true, win: WIN.tall, muntin: MUNTIN.sixOverSix, walls: [[L.brick, 4], [L.stone, 2], [L.clapboard, 2]], profile: PROFILE.worship, features: ['steeple', 'steps'], size: [24, 13, 14] },
  train_station: { label: 'Train station', category: 'ins', zoning: 'institutional', floors: F(4.4, 3.6, 2), roof: [['hip', 3], ['gable', 1]], pitch: [26, 36], overhang: 1.6, profile: PROFILE.office, features: ['platform', 'platformCanopy', 'chimney'], size: [36, 10, 9], eraFloor: 1880 },
  terminal: { label: 'Airport terminal', category: 'com', zoning: 'commercial', floors: F(6.0, 4.5, 3), roof: [['flat', 1]], win: WIN.curtain, profile: PROFILE.h24, features: ['curbCanopy', 'roofMech'], size: [80, 30, 12], parapet: 0.8 },
  hangar: { label: 'Hangar', category: 'ind', zoning: 'industrial', floors: F(9.0, 0, 1), roof: [['arched', 2], ['gable', 3]], pitch: [10, 16], walls: [[L.metalPanel, 1]], roofs: [[L.standingSeam, 1]], groundFront: 'hangarDoor', frontEnd: true, win: WIN.ribbon, profile: PROFILE.industrial, features: ['wallPacks'], size: [36, 30, 11] },
  warehouse: { label: 'Warehouse', category: 'ind', zoning: 'industrial', floors: F(9.0, 0, 1), roof: [['flat', 3], ['gable', 1]], pitch: [5, 8], groundSide: 'loading', profile: PROFILE.industrial, features: ['dockCanopy', 'wallPacks'], size: [80, 45, 10], parapet: 0.5 },
  factory: { label: 'Factory', category: 'ind', zoning: 'industrial', floors: F(6.5, 5.0, 3), roof: [['sawtooth', 2], ['flat', 2], ['gable', 1]], pitch: [22, 30], profile: PROFILE.industrial, features: ['smokestack', 'wallPacks', 'roofMech'], size: [70, 40, 12], parapet: 0.5 },
  radio_station: { label: 'Radio station', category: 'com', zoning: 'commercial', floors: F(3.8, 0, 1), roof: [['flat', 2], ['gable', 1]], profile: PROFILE.h24, features: ['mast', 'roofMech'], size: [16, 10, 4.5], parapet: 0.6, note: 'adds a guyed lattice mast beside the building (mast: false when the sim already draws the real one)' },
  barn: { label: 'Farm barn', category: 'agr', zoning: 'agricultural', floors: F(5.5, 0, 1), roof: [['gambrel', 4], ['gable', 1.5]], pitch: [35, 45], walls: [[L.wood, 1]], wallTints: [0x8b2b22, 0x7a2a20, 0x9a3a2a, 0x8b2b22, 0x7a2a20, 0x7d7b74, 0xe9e4d6], roofs: [[L.standingSeam, 2], [L.corrugated, 2], [L.asphaltShingle, 1]], win: WIN.punched, muntin: MUNTIN.sixOverSix, profile: PROFILE.farm, features: ['barnDoors', 'hayDoor', 'cupola', 'silo'], size: [30, 16, 11], frontEnd: true },
  shed: { label: 'Garage / shed', category: 'res', zoning: 'residential', floors: F(2.7, 0, 1), roof: [['gable', 3], ['shed', 1]], pitch: [18, 30], profile: PROFILE.none, features: ['garageDoor'], size: [7, 6, 4] },
  winery: { label: 'Winery', category: 'agr', zoning: 'agricultural', floors: F(4.5, 3.4, 2), roof: [['gable', 3], ['hip', 1]], pitch: [30, 40], walls: [[L.stone, 2], [L.wood, 2], [L.boardBatten, 1]], wallTints: [0xcfc4ae, 0x8a6a4a, 0x6b5848, 0xe9e4d6], roofs: [[L.standingSeam, 2], [L.clayTile, 1]], win: WIN.modern, profile: PROFILE.restaurant, features: ['terrace', 'barrels', 'chimney'], size: [30, 14, 9] },
  golf_course: { label: 'Golf clubhouse', category: 'com', zoning: 'recreation', floors: F(3.6, 3.2, 2), roof: [['hip', 3], ['gable', 1]], pitch: [26, 34], win: WIN.modern, profile: PROFILE.restaurant, features: ['terrace', 'cartCanopy', 'chimney', 'flagGreen'], size: [32, 18, 9], note: 'the clubhouse; fairways and greens belong to the terrain layer' },
  gatehouse: { label: 'Park gatehouse / entrance booth', category: 'com', zoning: 'recreation', floors: F(2.6, 0, 1), roof: [['hip', 2], ['pyramid', 1]], pitch: [22, 32], profile: PROFILE.retail, features: ['tollWindow', 'boomGate'], size: [4, 3, 3], note: 'small walk-up booth at a park/lot entrance: glazed ticket window + a striped boom gate, not a scaled-down version of any other type' },
  gazebo: { label: 'Gazebo', category: 'open', zoning: 'recreation', floors: F(2.6, 0, 1), roof: [['pyramid', 1]], profile: PROFILE.none, features: ['gazebo'], open: true, size: [5, 5, 5] },
  picnic_pavilion: { label: 'Picnic pavilion', category: 'open', zoning: 'recreation', floors: F(3.0, 0, 1), roof: [['gable', 2], ['hip', 1]], pitch: [22, 30], profile: PROFILE.none, features: ['pavilion'], open: true, size: [14, 9, 5.5] },
  park: { label: 'Park', category: 'open', zoning: 'recreation', floors: F(2.8, 0, 1), roof: [['flat', 1]], profile: PROFILE.none, features: ['parkProps'], open: true, size: [60, 40, 3], note: 'park furniture in the footprint (paths, benches, playground, lamps, a small restroom when it fits)' },
  cemetery: { label: 'Cemetery', category: 'open', zoning: 'institutional', floors: F(1, 0, 1), roof: [['flat', 1]], profile: PROFILE.none, features: ['headstones', 'fence'], open: true, size: [60, 40, 2], note: 'plain headstones in rows (no text), fence and gate' },
  stadium: { label: 'Stadium', category: 'open', zoning: 'recreation', floors: F(3.5, 0, 1), roof: [['flat', 1]], profile: PROFILE.none, features: ['stadium'], open: true, size: [130, 90, 14], note: 'field, two grandstands, press box and four light towers' },
};

/** Alternative names (OSM building/amenity values and plain-English synonyms) -> catalog key. */
export const TYPE_ALIASES = {
  detached: 'house', residential: 'house', bungalow: 'house', cabin: 'house', semidetached_house: 'duplex', semi: 'duplex',
  terrace: 'townhouse', rowhouse: 'townhouse', row_house: 'townhouse', apartments: 'apartment', dormitory: 'apartment', condo: 'apartment',
  tower: 'highrise', skyscraper: 'highrise', commercial: 'small_business', retail: 'small_business', shop: 'small_business', store: 'small_business',
  business: 'small_business', supermarket: 'grocery', mall: 'shopping_center', strip_mall: 'shopping_center', fast_food: 'restaurant', cafe: 'restaurant',
  gas: 'gas_station', fuel: 'gas_station', petrol: 'gas_station', canopy: 'gas_canopy', roof: 'gas_canopy',
  clinic: 'hospital', kindergarten: 'school', university: 'college', townhall: 'courthouse', government: 'courthouse', city_hall: 'courthouse',
  public: 'civic', museum: 'library', fire: 'fire_station', firehouse: 'fire_station', police_station: 'police',
  detention: 'jail', correctional: 'jail', jail_cell: 'jail', penitentiary: 'prison', corrections: 'prison', supermax: 'prison', prison_yard: 'prison',
  entrance_booth: 'gatehouse', tollbooth: 'gatehouse', toll_booth: 'gatehouse', gate_house: 'gatehouse', ranger_station: 'gatehouse',
  chapel: 'church', cathedral: 'church', place_of_worship: 'church', religious: 'church', depot: 'train_station', railway_station: 'train_station', station: 'train_station',
  airport_terminal: 'terminal', aerodrome_terminal: 'terminal', industrial: 'warehouse', storage: 'warehouse', manufacture: 'factory', mill: 'factory',
  farm: 'barn', farm_auxiliary: 'barn', stable: 'barn', cowshed: 'barn', garage: 'shed', garages: 'shed', carport: 'shed', hut: 'shed',
  vineyard: 'winery', clubhouse: 'golf_course', golf: 'golf_course', pavilion: 'picnic_pavilion', shelter: 'picnic_pavilion', bandstand: 'gazebo',
  playground: 'park', graveyard: 'cemetery', grave_yard: 'cemetery', arena: 'stadium', grandstand: 'stadium', broadcast: 'radio_station', radio: 'radio_station',
};

/** Types that this library does not draw (another layer does). */
export const NOT_HERE = { water_tower: 'water towers are drawn by the sim\'s own tall-structure layer', silo: 'silos come with barns (silo option)' };

export const TYPE_KEYS = Object.keys(CATALOG);

export function normalizeType(type) {
  if (type == null || type === '' || type === 'auto') return null;
  const k = String(type).trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (Object.prototype.hasOwnProperty.call(CATALOG, k)) return k;
  if (Object.prototype.hasOwnProperty.call(TYPE_ALIASES, k)) return TYPE_ALIASES[k];
  return null;
}

export const ZONINGS = ['residential', 'commercial', 'industrial', 'agricultural', 'institutional', 'mixed', 'recreation'];
const ZONING_ALIASES = { res: 'residential', r: 'residential', com: 'commercial', c: 'commercial', retail: 'commercial', office: 'commercial', ind: 'industrial', i: 'industrial', ag: 'agricultural', agr: 'agricultural', farm: 'agricultural', rural: 'agricultural', ins: 'institutional', civic: 'institutional', public: 'institutional', mixed_use: 'mixed', park: 'recreation', open: 'recreation', open_space: 'recreation' };
export function normalizeZoning(z) {
  if (!z) return null;
  const k = String(z).trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (ZONINGS.includes(k)) return k;
  return ZONING_ALIASES[k] || null;
}

/**
 * Pick a type when none was given, from zoning + footprint area + height (+ a seeded draw for ties).
 * Returns a catalog key.
 */
export function deriveType({ zoning, area, height, rng }) {
  const h = height || 0;
  const z = zoning || (area < 300 && h < 12 ? 'residential' : 'commercial');
  const r = () => rng.next();
  switch (z) {
    case 'residential':
      if (area < 45) return 'shed';
      if (h >= 28) return 'highrise';
      if (area >= 650 || h >= 13) return 'apartment';
      if (area < 300 && area > 150 && r() < 0.12) return 'duplex';
      return 'house';
    case 'mixed':
      if (h >= 28) return 'highrise';
      if (area < 700) return 'small_business';
      return area < 3000 ? 'office' : 'shopping_center';
    case 'industrial':
      if (area < 60) return 'shed';
      if (h > 13 && r() < 0.5) return 'factory';
      return 'warehouse';
    case 'agricultural':
      if (area < 45) return 'shed';
      if (area < 260 && h < 10) return 'house';
      return 'barn';
    case 'institutional':
      if (area < 60) return 'shed';
      if (h >= 18) return 'hospital';
      if (area > 2500) return 'school';
      return 'civic';
    case 'recreation':
      if (area > 1500) return 'park';
      if (area < 60) return 'gazebo';
      return 'picnic_pavilion';
    default: // commercial
      if (h >= 28) return 'highrise';
      if (area < 45) return 'shed';
      if (area < 450) return r() < 0.25 ? 'restaurant' : 'small_business';
      if (area < 3000) return h > 10 ? 'office' : 'shopping_center';
      if (area < 9000) return h > 10 ? 'office' : 'grocery';
      return h > 12 ? 'office' : 'big_box';
  }
}
