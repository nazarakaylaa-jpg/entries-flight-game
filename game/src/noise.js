// Crestline Courier — deterministic value noise and the valley height function.
// One seeded noise field drives the terrain mesh, the trees, the lake shore and the
// flight model's ground collisions, so the picture and the physics always agree.

import { WORLD } from './config.js';

// Integer hash -> [0, 1). Deterministic across runs and machines.
export function hash2(ix, iz, seed) {
  let h = (ix * 374761393 + iz * 668265263 + seed * 974634211) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  h = (h ^ (h >> 16)) >>> 0;
  return h / 4294967295;
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

export function valueNoise(x, z, seed) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);
  const u = smooth(fx);
  const v = smooth(fz);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm(x, z, seed, octaves) {
  let sum = 0;
  let amp = 1;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x * freq, z * freq, seed + i * 101);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

function dist2(ax, az, bx, bz) {
  const dx = ax - bx;
  const dz = az - bz;
  return Math.sqrt(dx * dx + dz * dz);
}

// The valley: a ridge ring around the map, a flat airfield shelf, a lake basin.
export function terrainHeight(x, z) {
  const { size, airfield, lake } = WORLD;
  const half = size / 2;
  const edge = Math.max(Math.abs(x), Math.abs(z)) / half; // 0 centre .. 1 edge
  const ridge = Math.pow(Math.max(0, edge - 0.55) / 0.45, 2) * 520;
  const hills = fbm(x / 900 + 7.3, z / 900 + 2.1, 11, 4);
  const detail = fbm(x / 260 + 1.7, z / 260 + 8.4, 23, 3);
  let h = 40 + hills * 240 + detail * 26 + ridge;
  // Carve the lake basin.
  const dl = dist2(x, z, lake.x, lake.z);
  if (dl < lake.radius * 1.6) {
    const t = smooth(Math.min(1, Math.max(0, (dl - lake.radius * 0.55) / (lake.radius * 1.05))));
    h = h * t + 26 * (1 - t);
  }
  // River channel: a winding course down the valley floor, carved toward water
  // level. The airfield shelf (below) wins near the field, so the river ends
  // where the shelf begins.
  const riverX = riverPathX(z);
  const dr = Math.abs(x - riverX);
  if (dr < 90) {
    const t = smooth(1 - dr / 90);
    h = h * (1 - t) + 30 * t;
  }
  // Flatten the airfield shelf so the runway sits on honest ground. The shelf
  // is a corridor along the runway (east-west): dead flat for 900 m past each
  // threshold and 60 m either side of the centreline, blending into the hills
  // beyond, so both approaches are flyable and no one lands into a hillside.
  const corridor = Math.max(Math.abs(z - airfield.z) - 60, 0) / 700;
  const along = Math.max(Math.abs(x - airfield.x) - 900, 0) / 900;
  const d = Math.max(corridor, along);
  if (d < 1) {
    const t = smooth(d);
    h = airfield.elevation * (1 - t) + h * t;
  }
  // The runway strip itself is dead level, in the mesh as well as the physics:
  // without this the strip's own paint sat buried under the hills.
  if (Math.abs(x - airfield.x) < airfield.runwayLength / 2 + 20 &&
      Math.abs(z - airfield.z) < airfield.runwayWidth / 2 + 20) {
    return airfield.elevation;
  }
  return h;
}

// Height of the ground under a point. terrainHeight already levels the runway
// strip, so this is just the one name the flight model calls.
export function groundHeight(x, z) {
  return terrainHeight(x, z);
}

// Centreline of the river, shared by the terrain carve and the water ribbon.
export function riverPathX(z) {
  return 250 * Math.sin(z / 800) - 100;
}

export function slopeAt(x, z) {
  const e = 6;
  const hx = terrainHeight(x + e, z) - terrainHeight(x - e, z);
  const hz = terrainHeight(x, z + e) - terrainHeight(x, z - e);
  return Math.sqrt(hx * hx + hz * hz) / (2 * e);
}
