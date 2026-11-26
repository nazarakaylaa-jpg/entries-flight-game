// Crestline Courier — shared constants and mission definitions.
// One valley, one prop plane, three sorties. All distances in metres, speeds in m/s,
// headings in degrees (0 = north, 90 = east). Knots shown on the HUD are m/s * 1.94384.

export const WORLD = {
  size: 6000,          // terrain spans -3000..3000 on x and z
  segments: 180,       // terrain mesh resolution
  airfield: { x: 0, z: 900, elevation: 42, runwayHeading: 90, runwayLength: 700, runwayWidth: 34 },
  lake: { x: -1150, z: -1250, radius: 330 },
  maxAltitude: 900,    // soft ceiling; the plane can climb past it but the air gets thin
};

export const PLANE = {
  maxSpeed: 92,        // m/s at full throttle, level flight
  cruiseSpeed: 55,
  stallSpeed: 26,      // below this the wing quits and the nose drops
  climbRate: 9,        // m/s at full throttle, best climb
  rotationSpeed: 30,   // m/s: below this the nose stays planted on the roll
  maxPitchRate: 0.55,  // rad/s
  maxRollRate: 1.5,    // rad/s
  maxBank: 1.15,       // rad, about 66 degrees
  turnAuthority: 9.81, // coordinated-turn gravity term
  fuelCapacity: 100,   // percent
  fuelBurn: 0.55,      // percent per second at full throttle
  fuelBurnIdle: 0.08,  // percent per second at idle
  damageHardLanding: 34, // damage from a bad touchdown
  gearDrag: 0.9,       // speed factor with gear down
};

export const MISSIONS = {
  rings: {
    id: 'rings',
    name: 'Ring Run',
    briefing: 'Thread all 8 rings in order, down the valley and back over the lake.',
    // Rings form a course: out along the valley, a turn over the lake, back past the field.
    rings: [
      { x: 0,    z: 350,  y: 150 },
      { x: 420,  z: -250, y: 170 },
      { x: 780,  z: -900, y: 210 },
      { x: 300,  z: -1500, y: 240 },
      { x: -650, z: -1350, y: 220 },
      { x: -1150, z: -700, y: 190 },
      { x: -900, z: 100,  y: 160 },
      { x: -350, z: 700,  y: 140 },
    ],
    ringRadius: 30,
    parTime: 150, // seconds for a full time bonus
  },
  cargo: {
    id: 'cargo',
    name: 'Cargo Drop',
    briefing: 'Pick up the crate at the field pad, then drop it on the hut pad in the hills.',
    pickup: { x: -90, z: 900, y: 95 },   // low gate over the pad, west of the runway
    dropZone: { x: 1250, z: -1750, y: null }, // y filled from terrain at build time
    dropRadius: 26,   // bullseye radius for full marks
    scoreRadius: 90,  // outside this the drop scores nothing
  },
  landing: {
    id: 'landing',
    name: 'Runway Landing',
    briefing: 'Take off from runway 09, fly the circuit through both gates, land back on 09.',
    gates: [
      { x: 1100, z: 900, y: 200 },
      { x: 1250, z: 300, y: 190 },
    ],
    gateRadius: 30,
  },
};

// Start poses: each sortie begins somewhere sensible, already flying (or on the runway).
export const START_POSES = {
  rings:   { x: 0,    z: 1150, y: 150, heading: 0, speed: 52, throttle: 0.72, gear: false },
  cargo:   { x: 0,    z: 1150, y: 120, heading: 0, speed: 48, throttle: 0.7,  gear: false },
  landing: { x: -330, z: 900,  y: 44.3, heading: 90,  speed: 0,  throttle: 0,    gear: true },
};

export const COLORS = {
  skyTop: 0x2f6fb4,
  skyHorizon: 0xbfe0f2,
  fog: 0xa8c8de,
  sun: 0xfff2cf,
  grass: 0x2e5c24,
  meadow: 0x467a2e,
  rock: 0x8a7f74,
  snow: 0xf2f6f8,
  sand: 0xc9b489,
  water: 0x3f7fb5,
  runway: 0x3a3f45,
  ring: 0xff7a00,
  ringNext: 0x7dffb0,
};
