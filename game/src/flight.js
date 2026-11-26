// Crestline Courier — the flight model. An arcade model with real discipline:
// speed comes from the throttle, lift quits below stall speed, a banked wing
// turns the plane, and the ground is unforgiving about vertical speed.

// three.js r149 loads as a classic script in index.html and exposes window.THREE.
const THREE = window.THREE;
import { PLANE, WORLD } from './config.js';

import { groundHeight } from './noise.js';

// Rest height of the airframe: wheels touch the ground when the origin sits
// this far above it (gear leg 1.85m + wheel radius 0.42m, rounded up).
const GROUND_CLEARANCE = 2.3;

export function createFlightState(pose) {
  return {
    pos: new THREE.Vector3(pose.x, pose.y, pose.z),
    heading: pose.heading,          // degrees, 0 = north (-z), 90 = east (+x)
    pitch: 0,                       // radians, nose up positive
    roll: 0,                        // radians, right wing down positive
    speed: pose.speed,              // m/s along the nose
    verticalSpeed: 0,
    throttle: pose.throttle,
    gearDown: pose.gear,
    fuel: PLANE.fuelCapacity,
    damage: 0,
    engineOut: false,
    onGround: pose.speed === 0,
    crashed: false,
    landed: false,
    crashReason: '',
    airTime: 0,
  };
}

export function forwardVector(state) {
  const h = THREE.MathUtils.degToRad(state.heading);
  const p = state.pitch;
  // Forward: yaw around Y, then pitch. Roll does not change the nose direction.
  return new THREE.Vector3(
    Math.sin(h) * Math.cos(p),
    Math.sin(p),
    -Math.cos(h) * Math.cos(p)
  );
}

export function stepFlight(state, input, dt) {
  if (state.crashed) return;
  if (state.landed) {
    // Roll-out: bleed speed along the runway, stay planted.
    state.speed = Math.max(0, state.speed - 9 * dt);
    const fwd = forwardVector(state);
    state.pos.addScaledVector(fwd, state.speed * dt);
    state.pos.y = groundHeight(state.pos.x, state.pos.z) + GROUND_CLEARANCE;
    state.pitch = 0;
    state.roll *= Math.max(0, 1 - 3 * dt);
    return;
  }
  const P = PLANE;

  // --- Throttle ------------------------------------------------------------
  // throttleDelta is a rate per second (Shift holds it at +0.55/s), so it must
  // be scaled by dt: unscaled, one held keypress would slam to full power in
  // a couple of frames.
  const targetThrottle = THREE.MathUtils.clamp(state.throttle + input.throttleDelta * dt, 0, 1);
  state.throttle = targetThrottle;
  state.engineOut = state.fuel <= 0;
  const effectiveThrottle = state.engineOut ? 0 : state.throttle;

  // --- Fuel ----------------------------------------------------------------
  if (!state.onGround) {
    const burn = P.fuelBurnIdle + (P.fuelBurn - P.fuelBurnIdle) * effectiveThrottle;
    state.fuel = Math.max(0, state.fuel - burn * dt);
  }

  // --- Speed: throttle pulls toward a target, drag and gear hold it back ---
  const targetSpeed = effectiveThrottle * P.maxSpeed * (state.gearDown ? P.gearDrag : 1);
  const accelRate = effectiveThrottle > 0.05 ? 6.5 : 3.0;
  state.speed += THREE.MathUtils.clamp(targetSpeed - state.speed, -accelRate * dt, accelRate * dt);
  state.speed = Math.max(0, state.speed);

  // --- Attitude: stick inputs, with mushy controls near the stall ----------
  const authority = THREE.MathUtils.clamp((state.speed - 12) / 30, 0.25, 1);
  const pitchRate = input.pitch * P.maxPitchRate * authority;
  const rollRate = input.roll * P.maxRollRate * authority;
  state.pitch = THREE.MathUtils.clamp(state.pitch + pitchRate * dt, -0.6, 0.65);
  state.roll = THREE.MathUtils.clamp(state.roll + rollRate * dt, -P.maxBank, P.maxBank);
  // The wing wants to level itself when the stick is centred.
  if (Math.abs(input.roll) < 0.05) state.roll *= Math.max(0, 1 - 0.55 * dt);
  if (Math.abs(input.pitch) < 0.05) state.pitch *= Math.max(0, 1 - 0.35 * dt);
  // Coordinated turn: bank turns the nose.
  const turnRate = Math.tan(state.roll) * P.turnAuthority / Math.max(18, state.speed);
  state.heading = (state.heading + THREE.MathUtils.radToDeg(turnRate) * dt + 360) % 360;
  // Rudder yaws the nose a little on its own.
  state.heading = (state.heading + input.yaw * 14 * dt * authority + 360) % 360;

  // --- Vertical motion: lift from speed, gravity always ---------------------
  const stalled = state.speed < P.stallSpeed && !state.onGround;
  let climb = state.speed * Math.sin(state.pitch);
  if (stalled) climb -= (P.stallSpeed - state.speed) * 0.55; // the nose drops
  if (state.speed > P.stallSpeed && state.pitch > 0.05) {
    climb = Math.min(climb, P.climbRate * (state.speed / P.maxSpeed) + 2);
  }
  // Thin air up high: the climb fades toward the ceiling.
  const ceilingFactor = THREE.MathUtils.clamp(1 - (state.pos.y - 600) / 400, 0.25, 1);
  if (climb > 0) climb *= ceilingFactor;
  state.verticalSpeed = climb;
  const fwd = forwardVector(state);
  // Horizontal motion from the forward vector; vertical motion from climb alone
  // (the forward vector already carries sin(pitch), so adding climb again would
  // double the climb rate).
  state.pos.x += fwd.x * state.speed * dt;
  state.pos.z += fwd.z * state.speed * dt;
  state.pos.y += climb * dt;
  if (state.pos.y > WORLD.maxAltitude + 120) state.pos.y = WORLD.maxAltitude + 120;

  if (!state.onGround) state.airTime += dt;

  // --- Ground ----------------------------------------------------------------
  const ground = groundHeight(state.pos.x, state.pos.z);
  const clearance = state.pos.y - ground;
  // A 2 cm epsilon on the contact test: without it, (ground + 2.3) - ground
  // can round to just over 2.3, so a parked plane is read as airborne and the
  // stall penalty slams it into the strip on the next frame.
  if (clearance <= GROUND_CLEARANCE + 0.02) {
    state.pos.y = ground + GROUND_CLEARANCE;
    const onRunway = isOnRunway(state.pos.x, state.pos.z);
    const gentle = state.verticalSpeed > -3.5 && Math.abs(state.roll) < 0.35 && state.speed < 52;
    if (state.onGround) {
      // Rolling: light resistance at power, firm braking at idle.
      const resistance = effectiveThrottle > 0.1 ? 1.5 : 9;
      state.speed = Math.max(0, state.speed - resistance * dt);
      // Snap to a standstill only when braking at idle: snapping on every
      // frame also zeroes the first 0.25 m/s of a powered takeoff roll, so
      // the plane could never accelerate past 0.5 m/s from rest.
      if (state.speed < 0.5 && effectiveThrottle <= 0.1) state.speed = 0;
      // Rotation: below rotation speed the nose stays planted, so a nudge of
      // the stick at taxi speed cannot lift the wing below stall speed and
      // drop it back onto the strip. Once fast enough the pilot's pitch is
      // honoured and lift takes the plane off the runway.
      if (state.speed < P.rotationSpeed) state.pitch = 0;
      state.roll *= Math.max(0, 1 - 3 * dt);
    } else if (onRunway && state.gearDown && gentle) {
      state.onGround = true;
      state.landed = true;
      state.pitch = 0;
      state.roll = 0;
      state.verticalSpeed = 0;
    } else if (onRunway && state.gearDown && state.verticalSpeed > -6 && Math.abs(state.roll) < 0.5) {
      // Hard touchdown on the strip: survives, but the airframe remembers it.
      state.onGround = true;
      state.landed = true;
      state.damage = Math.min(100, state.damage + P.damageHardLanding);
      state.pitch = 0;
      state.roll = 0;
      state.verticalSpeed = 0;
    } else {
      state.crashed = true;
      if (!state.gearDown && onRunway) state.crashReason = 'Belly landing — gear was up';
      else if (!onRunway && Math.abs(state.roll) > 0.6) state.crashReason = 'Cartwheeled into the terrain';
      else if (state.verticalSpeed < -8) state.crashReason = 'Hit the ground too hard';
      else state.crashReason = 'Flew into the terrain';
      state.damage = 100;
    }
  } else if (state.onGround) {
    // Left the ground: airborne now (takeoff).
    state.onGround = false;
  }
}

export function isOnRunway(x, z) {
  const a = WORLD.airfield;
  return Math.abs(x - a.x) < a.runwayLength / 2 && Math.abs(z - a.z) < a.runwayWidth / 2;
}

export function runwayCentrelineError(z) {
  // Lateral distance from the runway centreline (z = airfield.z), not the
  // distance along the strip: a touchdown at the threshold is on centreline.
  return Math.abs(z - WORLD.airfield.z);
}

export function knots(speedMs) {
  return Math.round(speedMs * 1.94384);
}

export function headingText(heading) {
  return String(Math.round(heading) % 360).padStart(3, '0');
}
