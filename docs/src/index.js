// AvioWeave Buildings: procedural buildings for three.js from footprint + height + roof + zoning + type + year.
export const VERSION = '0.1.0';

export { generateBuilding, generateBuildingLOD, buildingFromSpec, createBuildingBatch, toGeometry, mergeArrays, buildDecorations, publicSpec } from './mesh.js';
export { resolveSpec, normalizeFootprint, HOLIDAYS } from './spec.js';
export { buildBuildingData } from './build.js';
export { getBuildingMaterial, getDecorationMaterials, getTextures, setLighting, getLighting } from './material.js';
export { CATALOG, TYPE_KEYS, TYPE_ALIASES, NOT_HERE, PROFILE, ZONINGS, normalizeType, normalizeZoning, deriveType } from './catalog.js';
export { ERAS, ERA_KEYS, resolveEra, eraForYear, decadeOf, L as MATERIAL_LAYERS, WIN, MUNTIN, GROUND, FRAME, FRAME_COLORS } from './eras.js';
export { ROOF_SHAPES } from './roof.js';
export { SCHEDULES, litShare, nightFactor, holidayForDate } from './schedule.js';
export { LAYERS as TEXTURE_LAYERS, generateTextures } from './textures.js';
export { fromSimRecord, fromSimTile, SIM_ARCHETYPES, SIM_ROOFS } from './sim.js';
export { makeRng, mixSeed, hashString } from './rng.js';
export {
  LAYOUT_FAMILIES, familyForType, residentialLayout, churchLayout, resolveLayout, layoutFromSpec,
  reachableIds, roomsOverlap, validateLayout, windowHint,
} from './layout.js';
