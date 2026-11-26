// Crestline Courier — bootstrap and game loop. Builds the scene, runs the state
// machine (title -> flying -> paused -> debrief), drives the chase and cockpit
// cameras, and hosts the deterministic screenshot mode (?shot=...) the maker
// uses to take the entry's screenshots.

// three.js r149 loads as a classic script in index.html and exposes window.THREE.
const THREE = window.THREE;
import { WORLD, COLORS, MISSIONS, START_POSES } from './config.js';
import { buildTerrain } from './terrain.js';
import { buildAircraft } from './aircraft.js';
import { createFlightState, stepFlight, forwardVector } from './flight.js';
import { createInput } from './input.js';
import { createHud } from './hud.js';
import { createAudio } from './audio.js';
import { createMission, destroyMission, stepMission, gradeFor } from './missions.js';
import { setRingState } from './terrain.js';
import { groundHeight } from './noise.js';

const params = new URLSearchParams(window.location.search);
const SHOT = params.get('shot'); // cover | rings | landing | title | null
const SHOT_MISSION = { cover: 'rings', rings: 'rings', landing: 'landing', cargo: 'cargo' }[SHOT] || 'rings';
const SHOT_FULL = params.get('full') === '1'; // skip the staged pose, fly the whole sortie

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(COLORS.fog, 1500, 6800);

// Gradient sky dome: deep blue overhead, pale at the horizon.
{
  const skyGeo = new THREE.SphereGeometry(7500, 24, 16);
  const top = new THREE.Color(COLORS.skyTop);
  const horizon = new THREE.Color(COLORS.skyHorizon);
  const pos = skyGeo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const t = THREE.MathUtils.clamp(pos.getY(i) / 7500, 0, 1);
    tmp.copy(horizon).lerp(top, Math.pow(t, 0.7));
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  skyGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false }));
  scene.add(sky);
  // Sun disc.
  const sun = new THREE.Mesh(
    new THREE.CircleGeometry(180, 32),
    new THREE.MeshBasicMaterial({ color: COLORS.sun, fog: false })
  );
  sun.position.set(2600, 2600, -6200);
  sun.lookAt(0, 0, 0);
  scene.add(sun);
}

const hemi = new THREE.HemisphereLight(0xbfd9ff, 0x5d6b4a, 0.55);
scene.add(hemi);
const sunLight = new THREE.DirectionalLight(0xfff2cf, 0.9);
sunLight.position.set(1800, 2600, -1200);
scene.add(sunLight);
// Soft fill from the south so the tail of the plane is never a black disc.
const fillLight = new THREE.DirectionalLight(0xdceeff, 0.45);
fillLight.position.set(-600, 900, 2600);
scene.add(fillLight);

buildTerrain(scene);
const plane = buildAircraft();
scene.add(plane);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.5, 16000);
camera.position.set(0, 220, 1600);

const input = createInput();
const hud = createHud();
const audio = createAudio();

const game = {
  state: 'title', // title | playing | paused | ended
  missionKind: 'rings',
  mission: null,
  flight: null,
  cameraMode: 'chase',
  shotFrames: 0,
  shotReady: false,
  endTimer: 0,
  attractAngle: 0,
};
window.__game = game;

const titleScreen = document.getElementById('titleScreen');
const pauseScreen = document.getElementById('pauseScreen');
const endScreen = document.getElementById('endScreen');

function setScreen(which) {
  titleScreen.classList.toggle('hidden', which !== 'title');
  pauseScreen.classList.toggle('hidden', which !== 'paused');
  endScreen.classList.toggle('hidden', which !== 'ended');
  if (which === 'playing') hud.show();
  else hud.hide();
}

function startMission(kind) {
  if (game.mission) destroyMission(game.mission, scene);
  game.missionKind = kind;
  const pose = START_POSES[kind];
  game.flight = createFlightState(pose);
  game.mission = createMission(kind, scene);
  game.mission.startTime = performance.now();
  game.state = 'playing';
  game.endTimer = 0;
  game.shotFrames = 0;
  setScreen('playing');
  audio.start();
  hud.toast(MISSIONS[kind].name, MISSIONS[kind].briefing, 4);
  input.clearPressed();
}

function endMission(title, lines, grade) {
  game.state = 'ended';
  document.getElementById('endTitle').textContent = title;
  const stats = document.getElementById('debriefStats');
  const f = game.flight;
  const m = game.mission;
  const rows = [
    `<div class="grade">${grade || ''}</div>`,
    `<div><b>Score:</b> ${m.score} &nbsp;·&nbsp; <b>Time:</b> ${m.elapsed.toFixed(1)}s &nbsp;·&nbsp; <b>Fuel left:</b> ${Math.round(f.fuel)}% &nbsp;·&nbsp; <b>Damage:</b> ${Math.round(f.damage)}%</div>`,
    ...lines,
  ];
  if (m.message) rows.push(`<div>${m.message}</div>`);
  stats.innerHTML = rows.join('');
  setScreen('ended');
  audio.update(0, 0, true);
}

// --- Attract mode: the parked plane on the runway, camera slowly orbiting ---
function attractCamera(dt) {
  game.attractAngle += dt * 0.05;
  const a = WORLD.airfield;
  const r = 620;
  camera.position.set(
    a.x + Math.cos(game.attractAngle) * r,
    a.elevation + 190 + Math.sin(game.attractAngle * 0.7) * 40,
    a.z + Math.sin(game.attractAngle) * r
  );
  camera.lookAt(a.x, a.elevation + 10, a.z);
  // Park the plane on the runway, prop idling.
  plane.position.set(-260, a.elevation + 2.3, a.z);
  plane.rotation.set(0, -Math.PI / 2, 0);
  plane.userData.prop.rotation.z += dt * 3;
  plane.userData.gear.visible = true;
  plane.userData.crate.visible = false;
}

// --- Shot mode: a tiny autopilot flies the plane so the screenshot shows the
// game mid-flight, rings ahead, instruments lit, with no human at the keys. ---
function shotAutopilot() {
  const f = game.flight;
  const m = game.mission;
  // Cargo sortie: cruise high over the hills, then descend to a low release
  // just west of the pad so the east wind carries the crate onto the bullseye.
  // (Flying straight at the low pad from the pickup would thread the plane
  // through 113 m hills at ~100 m altitude.)
  let target = m.guideTarget;
  // NOTE (builder 4): a staging point 400 m south of the pad was tried and
  // REMOVED — the pad sits only 250 m north of the start pose, so the stage
  // lay behind the plane and the autopilot burned its whole first approach
  // turning around to reach it, then orbited the stage instead of the pad.
  // Direct pursuit is the right call here: the slow zone (below) already
  // holds the plane at ~39 m/s near the pad, and the first pass needs only
  // a ~20-degree left correction over 266 m, well inside the turn radius.
  if (SHOT === 'cargo' && m.carrying && !m.crate) {
    const dz = MISSIONS.cargo.dropZone;
    const hd = Math.hypot(dz.x - f.pos.x, dz.z - f.pos.z);
    if (hd > 500) {
      target = new THREE.Vector3(dz.x, dz.y + 150, dz.z);
    } else {
      target = new THREE.Vector3(dz.x - 25, dz.y + 35, dz.z);
      if (hd < 40 && f.pos.y - dz.y < 160) input.pressed.add('KeyC');
    }
  }
  if (!target) return { pitch: 0, roll: 0, yaw: 0, throttleDelta: 0 };
  // The stick is a rate control, so the autopilot drives it with a PD loop
  // toward a target bank and a target pitch (the line of sight to the target),
  // instead of holding a constant deflection and winding the bank up forever.
  const dx = target.x - f.pos.x;
  const dz = target.z - f.pos.z;
  const horizDist = Math.hypot(dx, dz);
  const desiredHeading = (Math.atan2(dx, -dz) * 180) / Math.PI;
  const err = ((desiredHeading - f.heading + 540) % 360) - 180;
  // Bank up to ~54°: a 160° reversal onto final needs a tight turn, or the
  // plane swings hundreds of metres off the centreline and runs out of
  // altitude before it can converge back onto the strip.
  const targetBank = THREE.MathUtils.clamp(err / 45, -0.95, 0.95);
  const roll = THREE.MathUtils.clamp((targetBank - f.roll) * 2.5, -1, 1);
  const dy = target.y - f.pos.y;
  const targetPitch = THREE.MathUtils.clamp(Math.atan2(dy, Math.max(50, horizDist)), -0.25, 0.3);
  const pitch = THREE.MathUtils.clamp((targetPitch - f.pitch) * 2.5, -1, 1);
  // The landing shot holds a gentle descent at approach power, not a climb.
  // throttleDelta is per second (see flight.js), so the autopilot asks for a
  // firm 0.8/s toward its target instead of a per-frame nudge.
  let throttleTarget = SHOT === 'landing' ? 0.45 : SHOT === 'cargo' ? 0.7 : 0.72;
  // Ease off near the target: at cruise speed the turn radius is ~450 m and
  // the nose sweeps past a 22 m ring before it can settle on it. Slower, the
  // turn tightens and the ring (or the pickup pad, or the drop zone) is met.
  // Landing keeps its verified 0.45 approach power; this is for rings/cargo.
  if (SHOT !== 'landing' && horizDist < 500) throttleTarget = Math.min(throttleTarget, 0.4);
  const throttleDelta = f.throttle < throttleTarget ? 0.8 : f.throttle > throttleTarget + 0.05 ? -0.8 : 0;
  return { pitch, roll, yaw: 0, throttleDelta };
}

function placeForShot() {
  // Poses chosen so each screenshot shows the game at its best. Every shot
  // pose is airborne, so onGround must be false even for the landing sortie,
  // whose real mission starts parked on the runway.
  if (SHOT === 'cover') {
    const f = game.flight;
    f.pos.set(-180, 160, 620);
    f.heading = 30;
    f.pitch = 0.02;
    f.roll = -0.1;
    f.speed = 58;
    f.throttle = 0.75;
    f.onGround = false;
  } else if (SHOT === 'rings') {
    const f = game.flight;
    f.pos.set(280, 180, -80);
    f.heading = 39;
    f.pitch = 0.0;
    f.roll = 0.1;
    f.speed = 55;
    f.throttle = 0.7;
    f.onGround = false;
    // Stage the sortie as if ring 1 was just threaded: ring 2 is next, close ahead.
    const m = game.mission;
    setRingState(m.rings[0], 'done');
    setRingState(m.rings[1], 'next');
    m.ringIndex = 1;
    m.ringsHit = 1;
    m.score = 100;
    m.objective = 'Thread ring 2 of 8';
    m.guideTarget = new THREE.Vector3(MISSIONS.rings.rings[1].x, MISSIONS.rings.rings[1].y, MISSIONS.rings.rings[1].z);
  } else if (SHOT === 'landing') {
    const f = game.flight;
    f.pos.set(-650, 95, 900);
    f.heading = 90;
    f.pitch = -0.05;
    f.roll = 0;
    f.speed = 46;
    f.throttle = 0.45;
    f.gearDown = true;
    f.onGround = false;
    // Aim the autopilot (and the guide arrow) at the runway threshold, unless
    // ?full=1 asks for the real circuit: gates first, then the runway.
    if (!SHOT_FULL) {
      game.mission.guideTarget = new THREE.Vector3(300, 55, 900);
      game.mission.objective = 'Final approach — runway 09 ahead, gear down';
    }
  }
}

function updateChaseCamera(dt) {
  const f = game.flight;
  const fwd = forwardVector(f);
  if (game.cameraMode === 'cockpit') {
    const up = new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(fwd, up).normalize();
    const camPos = f.pos.clone().addScaledVector(fwd, 0.4).addScaledVector(up, 1.15).addScaledVector(right, 0);
    camera.position.copy(camPos);
    camera.lookAt(f.pos.clone().addScaledVector(fwd, 120).addScaledVector(up, 1));
    camera.rotateZ(-f.roll * 0.15);
    plane.visible = false;
    return;
  }
  plane.visible = true;
  const desired = f.pos.clone().addScaledVector(fwd, -18).add(new THREE.Vector3(0, 3.4, 0));
  const k = 1 - Math.exp(-dt * 5);
  camera.position.lerp(desired, k);
  const look = f.pos.clone().addScaledVector(fwd, 42).add(new THREE.Vector3(0, 0.5, 0));
  camera.lookAt(look);
  camera.rotateZ(-f.roll * 0.15);
}

function syncPlaneMesh() {
  const f = game.flight;
  plane.position.copy(f.pos);
  plane.rotation.set(f.pitch, -THREE.MathUtils.degToRad(f.heading), -f.roll, 'YXZ');
  plane.userData.prop.rotation.z += (0.2 + f.throttle * 1.6) * 0.9;
  plane.userData.gear.visible = f.gearDown;
  plane.userData.crate.visible = game.mission ? game.mission.carrying : false;
}

const hooks = {
  scene,
  onRing: () => { audio.ring(); hud.toast('Ring!', '', 1.2); },
  onPickup: () => { audio.pickup(); hud.toast('Crate aboard', 'Now put it on the hut pad', 2.5); },
  onComplete: () => { audio.fanfare(); },
};

function stepGame(dt) {
  const f = game.flight;
  const m = game.mission;

  // One-off keys.
  if (input.consume('KeyG')) {
    f.gearDown = !f.gearDown;
    hud.toast(f.gearDown ? 'Gear down' : 'Gear up', '', 1.2);
    audio.blip(f.gearDown ? 440 : 330, 0.12, 'square', 0.15);
  }
  if (input.consume('KeyV')) {
    game.cameraMode = game.cameraMode === 'chase' ? 'cockpit' : 'chase';
    hud.toast(game.cameraMode === 'chase' ? 'Chase camera' : 'Cockpit camera', '', 1.2);
  }
  if (input.consume('KeyM')) {
    const muted = audio.toggleMute();
    hud.toast(muted ? 'Muted' : 'Sound on', '', 1);
  }
  if (input.consume('KeyP') || input.consume('Escape')) {
    game.state = 'paused';
    setScreen('paused');
    return;
  }
  if (input.consume('KeyR')) {
    startMission(game.missionKind);
    return;
  }
  // Mouse wheel throttle.
  if (input.consume('WheelUp')) f.throttle = Math.min(1, f.throttle + 0.08);
  if (input.consume('WheelDown')) f.throttle = Math.max(0, f.throttle - 0.08);
  // Click drops the cargo for mouse pilots.
  if (input.consume('MouseClick') && m.kind === 'cargo' && m.carrying) input.pressed.add('KeyC');

  let control = input;
  if (SHOT) control = { ...input, ...shotAutopilot() };
  stepFlight(f, control, dt);
  const event = stepMission(m, f, input, dt, hooks);
  audio.update(f.throttle, f.speed, f.engineOut);

  if (f.crashed) {
    audio.thud();
    game.endTimer += dt;
    if (game.endTimer > 1.1) {
      endMission('Crashed', [`<div><b>${f.crashReason}</b> — the valley wins this round.</div>`, `<div>Rings threaded: ${m.ringsHit} &nbsp;·&nbsp; Gates: ${m.gatesHit}</div>`], '');
    }
  } else if (m.state === 'done') {
    game.endTimer += dt;
    if (game.endTimer > 1.4) {
      const grade = gradeFor(m.score, m.kind);
      const lines = [];
      if (m.kind === 'rings') lines.push(`<div>Rings threaded: ${m.ringsHit} of 8 &nbsp;·&nbsp; Par ${MISSIONS.rings.parTime}s</div>`);
      if (m.kind === 'cargo' && m.dropResult) lines.push(`<div>Drop: ${m.dropResult.distance.toFixed(0)}m from the pad centre — +${m.dropResult.score}</div>`);
      if (m.kind === 'landing' && m.landingScore) {
        const l = m.landingScore;
        lines.push(`<div>Touchdown: softness +${l.softness}, centreline +${l.centreline}, speed +${l.speed}</div>`);
      }
      endMission('Sortie complete', lines, grade);
    }
  } else if (m.state === 'failed') {
    game.endTimer += dt;
    if (game.endTimer > 1.1) endMission('Sortie failed', [`<div>${m.failReason}</div>`], '');
  }

  hud.update(f, m, dt);
  syncPlaneMesh();
  updateChaseCamera(dt);

  // Shot mode: once the scene has settled, signal the screenshot script.
  if (SHOT && SHOT !== 'title') {
    game.shotFrames++;
    if (game.shotFrames === 90) {
      document.title = 'shot-ready';
      game.shotReady = true;
    }
  }
}

// --- Title screen wiring -----------------------------------------------------
document.querySelectorAll('.mission-card').forEach((card) => {
  card.addEventListener('click', () => {
    game.missionKind = card.dataset.mission;
    startMission(game.missionKind);
  });
});
document.getElementById('flyBtn').addEventListener('click', () => startMission(game.missionKind));
document.getElementById('resumeBtn').addEventListener('click', () => {
  game.state = 'playing';
  setScreen('playing');
});
document.getElementById('quitBtn').addEventListener('click', () => {
  game.state = 'title';
  setScreen('title');
});
document.getElementById('againBtn').addEventListener('click', () => startMission(game.missionKind));
document.getElementById('menuBtn').addEventListener('click', () => {
  game.state = 'title';
  setScreen('title');
});
document.getElementById('howBtn').addEventListener('click', () => {
  hud.toast('', '', 0);
  alert('Pitch with W/S or the mouse, roll with A/D, throttle with Shift/Ctrl or the wheel. Thread rings, drop cargo with C, land gear-down on runway 09.');
});
window.addEventListener('keydown', (e) => {
  if (game.state !== 'title') return;
  if (e.code === 'Digit1') startMission('rings');
  if (e.code === 'Digit2') startMission('cargo');
  if (e.code === 'Digit3') startMission('landing');
  if (e.code === 'Enter') startMission(game.missionKind);
});
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// --- Shot mode entry ---------------------------------------------------------
if (SHOT === 'title') {
  game.state = 'title';
  setScreen('title');
  document.title = 'shot-ready';
  game.shotReady = true;
} else if (SHOT) {
  startMission(SHOT_MISSION);
  // ?full=1 flies the whole sortie from the real start pose; the staged
  // poses are only for the marketing screenshots.
  if (!SHOT_FULL) placeForShot();
  hud.toast('', '', 0.01);
} else {
  game.state = 'title';
  setScreen('title');
}

// --- Main loop ---------------------------------------------------------------
let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (game.state === 'playing') {
    stepGame(dt);
  } else if (game.state === 'title') {
    attractCamera(dt);
    // Drift the clouds while we wait.
    scene.traverse((o) => {
      if (o.userData && o.userData.drift) {
        o.position.x += o.userData.drift * dt;
        if (o.position.x > 2800) o.position.x = -2800;
      }
    });
  } else if (game.state === 'ended') {
    // Hold the last frame; the debrief card is the star now.
    syncPlaneMesh();
  }
  renderer.render(scene, camera);
}
requestAnimationFrame(loop);
