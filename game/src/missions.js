// Crestline Courier — the three sorties. Each mission is a small state machine
// driven by where the plane is and what the pilot does: rings to thread, a crate
// to pick up and put down, a circuit to fly and a runway to land on.

// three.js r149 loads as a classic script in index.html and exposes window.THREE.
const THREE = window.THREE;
import { MISSIONS, WORLD } from './config.js';
import { groundHeight } from './noise.js';
import { makeRing, setRingState, makeDropZone } from './terrain.js';
import { isOnRunway, runwayCentrelineError } from './flight.js';

export function createMission(kind, scene) {
  const def = MISSIONS[kind];
  const mission = {
    kind,
    def,
    name: def.name,
    state: 'active',       // active | done | failed
    score: 0,
    startTime: 0,
    elapsed: 0,
    rings: [],
    ringIndex: 0,
    ringsHit: 0,
    carrying: false,
    crate: null,           // falling crate {pos, vel} once dropped
    dropResult: null,      // {distance, score} once the crate lands
    gatesHit: 0,
    onFinal: false,
    landed: false,
    landingScore: null,    // {softness, centreline, speed, total}
    message: '',
    objective: '',
    guideText: '',
    guideTarget: null,     // Vector3 the HUD arrow points at
    dropZoneGroup: null,
    pickupRing: null,
    failReason: '',
  };

  if (kind === 'rings') {
    for (const r of def.rings) {
      const ring = makeRing(def.ringRadius);
      ring.position.set(r.x, r.y, r.z);
      scene.add(ring);
      mission.rings.push(ring);
    }
    mission.rings.forEach((r, i) => setRingState(r, i === 0 ? 'next' : 'idle'));
    mission.objective = 'Thread ring 1 of 8';
    mission.guideTarget = new THREE.Vector3(def.rings[0].x, def.rings[0].y, def.rings[0].z);
  }

  if (kind === 'cargo') {
    const p = def.pickup;
    mission.pickupRing = makeRing(22);
    mission.pickupRing.position.set(p.x, p.y, p.z);
    scene.add(mission.pickupRing);
    setRingState(mission.pickupRing, 'next');
    const dz = def.dropZone;
    dz.y = groundHeight(dz.x, dz.z);
    mission.dropZoneGroup = makeDropZone(dz.x, dz.z);
    scene.add(mission.dropZoneGroup);
    mission.objective = 'Fly through the gold ring over the pickup pad';
    mission.guideTarget = new THREE.Vector3(p.x, p.y, p.z);
  }

  if (kind === 'landing') {
    for (const g of def.gates) {
      const ring = makeRing(def.gateRadius);
      ring.position.set(g.x, g.y, g.z);
      scene.add(ring);
      mission.rings.push(ring);
    }
    mission.rings.forEach((r, i) => setRingState(r, i === 0 ? 'next' : 'idle'));
    mission.objective = 'Take off, then fly gate 1 of 2';
    mission.guideTarget = new THREE.Vector3(def.gates[0].x, def.gates[0].y, def.gates[0].z);
  }

  return mission;
}

export function destroyMission(mission, scene) {
  for (const ring of mission.rings) scene.remove(ring);
  if (mission.pickupRing) scene.remove(mission.pickupRing);
  if (mission.dropZoneGroup) scene.remove(mission.dropZoneGroup);
  if (mission.crateMesh) scene.remove(mission.crateMesh);
}

function distanceToRing(planePos, ringPos) {
  return planePos.distanceTo(ringPos);
}

// Returns an event string when something notable happened, else ''.
export function stepMission(mission, flight, input, dt, hooks) {
  if (mission.state !== 'active') return '';
  mission.elapsed += dt;
  const pos = flight.pos;

  if (mission.kind === 'rings') {
    const def = mission.def;
    if (mission.ringIndex < mission.rings.length) {
      const target = def.rings[mission.ringIndex];
      const d = distanceToRing(pos, new THREE.Vector3(target.x, target.y, target.z));
      if (d < def.ringRadius * 0.72) {
        mission.ringsHit++;
        mission.score += 100;
        const ring = mission.rings[mission.ringIndex];
        setRingState(ring, 'done');
        mission.ringIndex++;
        hooks.onRing();
        if (mission.ringIndex >= mission.rings.length) {
          mission.state = 'done';
          const timeBonus = Math.max(0, Math.round((def.parTime - mission.elapsed) * 4));
          mission.score += timeBonus;
          mission.message = `All 8 rings in ${mission.elapsed.toFixed(1)}s — time bonus +${timeBonus}`;
          hooks.onComplete();
          return 'rings-done';
        }
        setRingState(mission.rings[mission.ringIndex], 'next');
        const next = def.rings[mission.ringIndex];
        mission.objective = `Thread ring ${mission.ringIndex + 1} of 8`;
        mission.guideTarget = new THREE.Vector3(next.x, next.y, next.z);
        return 'ring';
      }
      // Flying past a ring without threading it still counts as a miss.
      const ringPos = new THREE.Vector3(target.x, target.y, target.z);
      const toRing = ringPos.clone().sub(pos);
      const ahead = toRing.dot(new THREE.Vector3(Math.sin(THREE.MathUtils.degToRad(flight.heading)), 0, -Math.cos(THREE.MathUtils.degToRad(flight.heading))));
      if (ahead < -60) {
        // Behind us now: mark it missed and move on, no points.
        setRingState(mission.rings[mission.ringIndex], 'done');
        mission.ringIndex++;
        if (mission.ringIndex >= mission.rings.length) {
          mission.state = 'done';
          mission.message = `Course finished — ${mission.ringsHit} of 8 rings threaded`;
          hooks.onComplete();
          return 'rings-done';
        }
        setRingState(mission.rings[mission.ringIndex], 'next');
        const next = def.rings[mission.ringIndex];
        mission.objective = `Thread ring ${mission.ringIndex + 1} of 8 (missed one)`;
        mission.guideTarget = new THREE.Vector3(next.x, next.y, next.z);
        return 'ring-missed';
      }
    }
  }

  if (mission.kind === 'cargo') {
    const def = mission.def;
    if (!mission.carrying && !mission.crate) {
      const p = def.pickup;
      const d = distanceToRing(pos, new THREE.Vector3(p.x, p.y, p.z));
      if (d < 20) {
        mission.carrying = true;
        setRingState(mission.pickupRing, 'done');
        hooks.onPickup();
        mission.objective = 'Crate aboard — drop it on the hut pad (press C over the bullseye)';
        mission.guideTarget = new THREE.Vector3(def.dropZone.x, def.dropZone.y + 30, def.dropZone.z);
        return 'pickup';
      }
    }
    if (mission.carrying && input.consume('KeyC')) {
      mission.carrying = false;
      mission.crate = { pos: pos.clone(), vel: new THREE.Vector3(0, flight.verticalSpeed, 0) };
      const crateMesh = new THREE.Mesh(
        new THREE.BoxGeometry(1.3, 1.0, 1.3),
        new THREE.MeshLambertMaterial({ color: 0x8a6a35 })
      );
      crateMesh.position.copy(mission.crate.pos);
      mission.crateMesh = crateMesh;
      hooks.scene.add(crateMesh);
      mission.objective = 'Crate away — watch where it lands';
      return 'drop';
    }
    if (mission.crate) {
      const c = mission.crate;
      c.vel.y -= 9.81 * dt;
      // Wind pushes the falling crate east, so the pilot must lead the drop.
      c.vel.x += 1.6 * dt;
      c.pos.addScaledVector(c.vel, dt);
      mission.crateMesh.position.copy(c.pos);
      const ground = groundHeight(c.pos.x, c.pos.z);
      if (c.pos.y <= ground + 0.6) {
        const dz = def.dropZone;
        const dist = Math.hypot(c.pos.x - dz.x, c.pos.z - dz.z);
        const points = dist <= def.dropRadius ? 500
          : dist <= def.scoreRadius ? Math.round(500 * (1 - (dist - def.dropRadius) / (def.scoreRadius - def.dropRadius)))
          : 0;
        mission.score += points;
        mission.dropResult = { distance: dist, score: points };
        mission.state = 'done';
        mission.message = points >= 500 ? `Bullseye! Crate landed ${dist.toFixed(0)}m from the pad centre`
          : points > 0 ? `Crate down ${dist.toFixed(0)}m off — +${points}`
          : `Crate missed the pad by ${dist.toFixed(0)}m`;
        hooks.onComplete();
        return 'drop-done';
      }
    }
  }

  if (mission.kind === 'landing') {
    const def = mission.def;
    if (mission.gatesHit >= mission.rings.length && !mission.onFinal) {
      // Both gates flown: join a proper final. First the fix west of the field
      // (over flat corridor ground, never a diagonal over the southern hills),
      // then the threshold itself once established on final. The fix sits
      // 1100 m out so the reversal onto final has room to tighten and the
      // plane is on the centreline before it gets low.
      const fix = new THREE.Vector3(-1100, 95, WORLD.airfield.z);
      if (pos.distanceTo(fix) < 220) mission.onFinal = true;
      // The final target sits just below strip level at mid-runway, so the
      // autopilot keeps descending into the runway instead of levelling off
      // at 55 m and circling the threshold forever.
      mission.guideTarget = mission.onFinal
        ? new THREE.Vector3(100, 40, WORLD.airfield.z)
        : fix;
      mission.objective = mission.onFinal
        ? 'Final approach — runway 09 ahead, gear down'
        : 'Turn onto final — runway 09 ahead';
    }
    if (mission.gatesHit < mission.rings.length && !flight.onGround) {
      const target = def.gates[mission.gatesHit];
      const d = distanceToRing(pos, new THREE.Vector3(target.x, target.y, target.z));
      if (d < def.gateRadius * 0.8) {
        mission.gatesHit++;
        mission.score += 100;
        setRingState(mission.rings[mission.gatesHit - 1], 'done');
        hooks.onRing();
        if (mission.gatesHit >= mission.rings.length) {
          mission.objective = 'Circuit flown — land on runway 09, gear down, gently';
          mission.guideTarget = new THREE.Vector3(WORLD.airfield.x, WORLD.airfield.elevation + 20, WORLD.airfield.z);
        } else {
          setRingState(mission.rings[mission.gatesHit], 'next');
          const next = def.gates[mission.gatesHit];
          mission.objective = `Fly gate ${mission.gatesHit + 1} of 2`;
          mission.guideTarget = new THREE.Vector3(next.x, next.y, next.z);
        }
        return 'ring';
      }
    }
    if (flight.landed && !mission.landed) {
      mission.landed = true;
      if (mission.gatesHit < mission.rings.length) {
        mission.state = 'done';
        mission.message = 'Down on the runway — but the circuit gates were skipped';
        mission.score += 50;
        hooks.onComplete();
        return 'landed-early';
      }
      const vs = Math.abs(flight.verticalSpeed);
      const centre = runwayCentrelineError(pos.z);
      const softness = Math.max(0, Math.round(300 - vs * 60));
      const centrePts = Math.max(0, Math.round(200 - centre * 6));
      const speedPts = flight.speed < 45 ? 100 : Math.max(0, Math.round(100 - (flight.speed - 45) * 8));
      const total = softness + centrePts + speedPts;
      mission.score += total;
      mission.landingScore = { softness, centreline: centrePts, speed: speedPts, total };
      mission.state = 'done';
      mission.message = `Greased it: touchdown ${vs.toFixed(1)} m/s, ${centre.toFixed(0)}m off centreline`;
      hooks.onComplete();
      return 'landed';
    }
  }

  // Out of fuel with no engine and no runway under you ends the sortie.
  if (flight.fuel <= 0 && flight.speed < 8 && !flight.onGround && flight.pos.y - groundHeight(flight.pos.x, flight.pos.z) < 40) {
    mission.state = 'failed';
    mission.failReason = 'Ran out of fuel over the valley';
    return 'failed';
  }
  return '';
}

export function gradeFor(score, kind) {
  if (kind === 'rings') return score >= 1000 ? 'S' : score >= 800 ? 'A' : score >= 600 ? 'B' : 'C';
  if (kind === 'cargo') return score >= 500 ? 'S' : score >= 300 ? 'A' : score >= 100 ? 'B' : 'C';
  return score >= 700 ? 'S' : score >= 500 ? 'A' : score >= 300 ? 'B' : 'C';
}
