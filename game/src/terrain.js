// Crestline Courier — the valley itself: terrain mesh, runway, lake, trees, houses,
// clouds, and the glowing mission markers (rings, gates, pads) the pilot flies to.

// three.js r149 loads as a classic script in index.html and exposes window.THREE.
const THREE = window.THREE;
import { WORLD, COLORS, MISSIONS } from './config.js';
import { terrainHeight, groundHeight, slopeAt, fbm, hash2, riverPathX } from './noise.js';

function makeRunwayTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#3a3f45';
  g.fillRect(0, 0, 512, 64);
  g.fillStyle = '#565d66';
  g.fillRect(0, 0, 512, 3);
  g.fillRect(0, 61, 512, 3);
  // Centreline dashes.
  g.fillStyle = '#f5f7f8';
  for (let x = 16; x < 512; x += 48) g.fillRect(x, 30, 26, 4);
  // Threshold bars and the "09" numerals, drawn as plain blocks.
  g.fillRect(8, 10, 6, 44);
  g.fillRect(498, 10, 6, 44);
  g.font = 'bold 34px sans-serif';
  g.textAlign = 'center';
  g.fillText('09', 52, 44);
  g.fillText('27', 460, 44);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

export function buildTerrain(scene) {
  const { size, segments, airfield, lake } = WORLD;
  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const grass = new THREE.Color(COLORS.grass);
  const meadow = new THREE.Color(COLORS.meadow);
  const rock = new THREE.Color(COLORS.rock);
  const snow = new THREE.Color(COLORS.snow);
  const sand = new THREE.Color(COLORS.sand);
  const dryField = new THREE.Color(0x9aa050);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = terrainHeight(x, z);
    pos.setY(i, h);
    const slope = slopeAt(x, z);
    const patch = fbm(x / 420 + 3.1, z / 420 + 9.7, 31, 3);
    tmp.copy(grass).lerp(meadow, patch * patch);
    // Dry-field patches: a second noise field yellows whole meadows.
    const dry = fbm(x / 700 + 5.5, z / 700 + 1.2, 37, 2);
    if (dry > 0.62) tmp.lerp(dryField, (dry - 0.62) * 1.8);
    if (h > 210) tmp.lerp(rock, Math.min(1, (h - 210) / 120));
    if (slope > 0.55) tmp.lerp(rock, Math.min(1, (slope - 0.55) * 1.6));
    if (h > 340) tmp.lerp(snow, Math.min(1, (h - 340) / 70));
    // Sandy shore ring around the lake.
    const dl = Math.hypot(x - lake.x, z - lake.z);
    if (dl > lake.radius * 0.8 && dl < lake.radius * 1.15) tmp.lerp(sand, 0.7);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = false;
  scene.add(mesh);

  // Lake: a flat disc just above the basin floor.
  const lakeGeo = new THREE.CircleGeometry(lake.radius, 48);
  lakeGeo.rotateX(-Math.PI / 2);
  const lakeMesh = new THREE.Mesh(
    lakeGeo,
    new THREE.MeshPhongMaterial({ color: COLORS.water, shininess: 120, specular: 0x99ccff })
  );
  lakeMesh.position.set(lake.x, 31.5, lake.z);
  scene.add(lakeMesh);

  buildRiver(scene);

  // Runway: asphalt strip with painted markings, level with the shelf.
  const rwGeo = new THREE.PlaneGeometry(airfield.runwayLength, airfield.runwayWidth);
  rwGeo.rotateX(-Math.PI / 2);
  const runway = new THREE.Mesh(
    rwGeo,
    new THREE.MeshLambertMaterial({ map: makeRunwayTexture() })
  );
  runway.position.set(airfield.x, airfield.elevation + 0.25, airfield.z);
  scene.add(runway);

  // Taxiway pad west of the runway: the cargo pickup pad.
  const padGeo = new THREE.CircleGeometry(16, 24);
  padGeo.rotateX(-Math.PI / 2);
  const pad = new THREE.Mesh(
    padGeo,
    new THREE.MeshLambertMaterial({ color: 0xd8c26a, emissive: 0x554411 })
  );
  pad.position.set(MISSIONS.cargo.pickup.x, airfield.elevation + 0.3, MISSIONS.cargo.pickup.z);
  scene.add(pad);

  buildTrees(scene);
  buildVillage(scene);
  buildClouds(scene);
  return { runway };
}

function buildRiver(scene) {
  // A flat water ribbon following the carved channel, north of the airfield.
  const z0 = -1600;
  const z1 = 250;
  const step = 50;
  const n = Math.floor((z1 - z0) / step);
  const positions = [];
  const indices = [];
  for (let i = 0; i <= n; i++) {
    const z = z0 + i * step;
    const x = riverPathX(z);
    positions.push(x - 23, 32.5, z, x + 23, 32.5, z);
    if (i < n) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const river = new THREE.Mesh(
    geo,
    new THREE.MeshPhongMaterial({ color: COLORS.water, shininess: 120, specular: 0x99ccff })
  );
  scene.add(river);
}

function scatterPoint(seed, tries) {
  // Rejection-sample a point on land: gentle slope, mid height, off the runway and lake.
  for (let i = 0; i < tries; i++) {
    const x = (hash2(seed, i * 2 + 1, 41) - 0.5) * (WORLD.size - 400);
    const z = (hash2(seed, i * 2 + 2, 41) - 0.5) * (WORLD.size - 400);
    const h = terrainHeight(x, z);
    if (h < 55 || h > 230) continue;
    if (slopeAt(x, z) > 0.5) continue;
    const dl = Math.hypot(x - WORLD.lake.x, z - WORLD.lake.z);
    if (dl < WORLD.lake.radius * 1.1) continue;
    const da = Math.hypot(x - WORLD.airfield.x, z - WORLD.airfield.z);
    if (da < 480) continue;
    return { x, z, h };
  }
  return null;
}

function buildTrees(scene) {
  const count = 420;
  const trunkGeo = new THREE.CylinderGeometry(0.7, 1.1, 7, 5);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x6b4a2f });
  const coneGeo = new THREE.ConeGeometry(5.5, 18, 6);
  const coneMat = new THREE.MeshLambertMaterial({ color: 0x2f5d33 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
  const cones = new THREE.InstancedMesh(coneGeo, coneMat, count);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  let placed = 0;
  for (let i = 0; i < count * 2 && placed < count; i++) {
    const spot = scatterPoint(i, 8);
    if (!spot) continue;
    const scale = 0.8 + hash2(i, 7, 53) * 0.9;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), hash2(i, 9, 53) * Math.PI * 2);
    s.set(scale, scale, scale);
    p.set(spot.x, spot.h + 3 * scale, spot.z);
    m.compose(p, q, s);
    trunks.setMatrixAt(placed, m);
    p.set(spot.x, spot.h + (7 + 8) * scale, spot.z);
    m.compose(p, q, s);
    cones.setMatrixAt(placed, m);
    placed++;
  }
  trunks.count = placed;
  cones.count = placed;
  scene.add(trunks);
  scene.add(cones);
}

function buildVillage(scene) {
  // A dozen little houses with pitched roofs, clustered east of the airfield.
  const wallMat = new THREE.MeshLambertMaterial({ color: 0xe8dcc0 });
  const roofMat = new THREE.MeshLambertMaterial({ color: 0xa44a35 });
  const wallGeo = new THREE.BoxGeometry(12, 7, 10);
  const roofGeo = new THREE.ConeGeometry(9.5, 5, 4);
  for (let i = 0; i < 12; i++) {
    const x = 420 + hash2(i, 3, 61) * 320;
    const z = 1080 + hash2(i, 5, 61) * 260;
    const h = groundHeight(x, z);
    const house = new THREE.Group();
    const walls = new THREE.Mesh(wallGeo, wallMat);
    walls.position.y = 3.5;
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.y = 9.5;
    roof.rotation.y = Math.PI / 4;
    house.add(walls);
    house.add(roof);
    house.position.set(x, h, z);
    house.rotation.y = hash2(i, 11, 61) * Math.PI;
    scene.add(house);
  }
}

function buildClouds(scene) {
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 });
  const clouds = [];
  for (let i = 0; i < 20; i++) {
    const g = new THREE.Group();
    const puffs = 3 + Math.floor(hash2(i, 1, 71) * 3);
    for (let j = 0; j < puffs; j++) {
      const r = 26 + hash2(i, j + 3, 71) * 30;
      const s = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), mat);
      s.position.set((j - puffs / 2) * 34, hash2(i, j + 5, 71) * 8, hash2(i, j + 7, 71) * 20 - 10);
      s.scale.y = 0.42;
      g.add(s);
    }
    g.position.set(
      (hash2(i, 13, 71) - 0.5) * 5200,
      430 + hash2(i, 15, 71) * 160,
      (hash2(i, 17, 71) - 0.5) * 5200
    );
    g.userData.drift = 1.5 + hash2(i, 19, 71) * 2.5;
    scene.add(g);
    clouds.push(g);
  }
  return clouds;
}

// A glowing torus the pilot flies through. The next one is green, the rest amber.
export function makeRing(radius) {
  const group = new THREE.Group();
  const torus = new THREE.Mesh(
    new THREE.TorusGeometry(radius, 2.4, 12, 40),
    new THREE.MeshBasicMaterial({ color: COLORS.ring })
  );
  group.add(torus);
  const inner = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 0.55, 0.5, 8, 32),
    new THREE.MeshBasicMaterial({ color: COLORS.ring, transparent: true, opacity: 0.5 })
  );
  group.add(inner);
  // A small beacon light on top so the ring reads from far away.
  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(2.2, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xffffff })
  );
  beacon.position.y = radius + 4;
  group.add(beacon);
  group.userData.torus = torus;
  group.userData.inner = inner;
  group.userData.beacon = beacon;
  return group;
}

export function setRingState(ring, state) {
  // state: 'next' | 'done' | 'idle'
  const color = state === 'next' ? COLORS.ringNext : state === 'done' ? 0x5a7a8a : COLORS.ring;
  ring.userData.torus.material.color.setHex(color);
  ring.userData.inner.material.color.setHex(color);
  ring.visible = state !== 'done';
}

// Bullseye painted on the ground at the cargo drop zone.
export function makeDropZone(x, z) {
  const group = new THREE.Group();
  const y = groundHeight(x, z);
  const rings = [
    { r: 26, color: 0xffe9a8 },
    { r: 16, color: 0xff9a2e },
    { r: 7, color: 0xff5d47 },
  ];
  for (const { r, color } of rings) {
    const geo = new THREE.RingGeometry(r - 1.6, r, 40);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
    mesh.position.y = 0.4;
    group.add(mesh);
  }
  const hut = new THREE.Group();
  const walls = new THREE.Mesh(
    new THREE.BoxGeometry(14, 8, 11),
    new THREE.MeshLambertMaterial({ color: 0x8a5a3a })
  );
  walls.position.y = 4;
  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(10.5, 5.5, 4),
    new THREE.MeshLambertMaterial({ color: 0x5d3a28 })
  );
  roof.position.y = 10.5;
  roof.rotation.y = Math.PI / 4;
  hut.add(walls);
  hut.add(roof);
  hut.position.set(34, 0, -18);
  group.add(hut);
  group.position.set(x, y, z);
  return group;
}
