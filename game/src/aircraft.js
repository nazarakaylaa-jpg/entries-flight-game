// Crestline Courier — the aircraft itself, built from primitives: a high-wing bush
// plane in courier orange and cream, with a spinning prop, nav lights and gear
// that actually retracts. Nothing here is a photo or a borrowed model.

// three.js r149 loads as a classic script in index.html and exposes window.THREE.
const THREE = window.THREE;

export function buildAircraft() {
  const plane = new THREE.Group();
  const cream = new THREE.MeshLambertMaterial({ color: 0xf2e8d5 });
  const orange = new THREE.MeshLambertMaterial({ color: 0xe8641a });
  const dark = new THREE.MeshLambertMaterial({ color: 0x2c3844 });
  const glass = new THREE.MeshPhongMaterial({ color: 0x1d3a52, shininess: 140, specular: 0xbfe0ff });
  const metal = new THREE.MeshLambertMaterial({ color: 0x9aa4ad });

  // Fuselage: a tapered tube, nose forward (-z is forward in plane space).
  // Courier orange, so the plane reads against green terrain from behind.
  const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 0.72, 6.4, 12), orange);
  fuselage.rotation.x = Math.PI / 2;
  fuselage.position.set(0, 0, 0.4);
  plane.add(fuselage);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(1.02, 1.6, 12), cream);
  nose.rotation.x = -Math.PI / 2;
  nose.position.set(0, 0, -3.4);
  plane.add(nose);
  // Tapered tail cone: the rear of the fuselage narrows to the tail.
  const tailCone = new THREE.Mesh(new THREE.ConeGeometry(0.72, 1.6, 12), orange);
  tailCone.rotation.x = Math.PI / 2;
  tailCone.position.set(0, 0.1, 4.3);
  plane.add(tailCone);
  // Cream cheatline stripe down the fuselage.
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.22, 5.6), cream);
  stripe.position.set(0, -0.12, 0.5);
  plane.add(stripe);

  // Canopy: a glasshouse over the cockpit.
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.95, 14, 10), glass);
  canopy.scale.set(0.9, 0.72, 1.5);
  canopy.position.set(0, 0.78, -0.9);
  plane.add(canopy);

  // High wing with a touch of dihedral, orange tips.
  const wing = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.22, 1.9), cream);
  wing.position.set(0, 0.72, -0.5);
  wing.rotation.z = 0.03;
  plane.add(wing);
  for (const side of [-1, 1]) {
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.26, 1.9), orange);
    tip.position.set(side * 5.3, 0.72 + Math.abs(side) * 0.16, -0.5);
    tip.rotation.z = 0.03 * side;
    plane.add(tip);
    // Nav light: red port, green starboard.
    const light = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 8, 6),
      new THREE.MeshBasicMaterial({ color: side < 0 ? 0xff2a1a : 0x2aff66 })
    );
    light.position.set(side * 5.75, 0.75, -0.5);
    plane.add(light);
  }
  // Wing struts.
  for (const side of [-1, 1]) {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.6, 6), metal);
    strut.position.set(side * 2.4, -0.1, -0.5);
    strut.rotation.z = side * 0.62;
    plane.add(strut);
  }

  // Tail: horizontal stabiliser and fin, both orange-tipped.
  const stab = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.16, 1.1), cream);
  stab.position.set(0, 0.3, 4.35);
  plane.add(stab);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.7, 1.5), orange);
  fin.position.set(0, 1.05, 4.35);
  plane.add(fin);

  // Propeller: hub + two blades, spins around the forward axis.
  const prop = new THREE.Group();
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.5, 10), dark);
  hub.rotation.x = Math.PI / 2;
  prop.add(hub);
  for (const a of [0, Math.PI]) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.34, 3.4, 0.1), dark);
    blade.position.y = 0;
    const holder = new THREE.Group();
    holder.rotation.z = a;
    const b = blade.clone();
    b.position.y = 1.55;
    holder.add(b);
    const b2 = blade.clone();
    b2.position.y = -1.55;
    holder.add(b2);
    prop.add(holder);
  }
  prop.position.set(0, 0, -4.35);
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(2.9, 24),
    new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.06, side: THREE.DoubleSide })
  );
  disc.position.set(0, 0, -4.3);
  plane.add(disc);
  plane.add(prop);

  // Landing gear: two mains + a tail wheel. The group hides when gear is up.
  const gear = new THREE.Group();
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.5, 6), metal);
    leg.position.set(side * 0.85, -1.15, -0.9);
    leg.rotation.z = side * 0.25;
    gear.add(leg);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 12), dark);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(side * 1.05, -1.85, -0.9);
    gear.add(wheel);
  }
  const tailWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.2, 10), dark);
  tailWheel.rotation.z = Math.PI / 2;
  tailWheel.position.set(0, -0.85, 4.2);
  gear.add(tailWheel);
  plane.add(gear);

  // Cargo crate, slung under the belly only while carrying.
  const crate = new THREE.Mesh(
    new THREE.BoxGeometry(1.3, 1.0, 1.3),
    new THREE.MeshLambertMaterial({ color: 0x8a6a35 })
  );
  crate.position.set(0, -1.7, 0.6);
  crate.visible = false;
  plane.add(crate);

  plane.userData.prop = prop;
  plane.userData.gear = gear;
  plane.userData.crate = crate;
  return plane;
}

export function updateAircraftVisuals(plane, dt, rpm) {
  plane.userData.prop.rotation.z += rpm * dt * 28;
  plane.userData.gear.visible = true; // visibility is set by gear state in main
}
