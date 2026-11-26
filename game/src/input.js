// Crestline Courier — keyboard and mouse input. The mouse is a stick: where the
// pointer sits relative to screen centre is where the plane wants to go. The
// wheel is the throttle. Keys mirror everything the mouse does.

export function createInput() {
  const keys = new Set();
  const input = {
    pitch: 0,          // -1..1, nose down .. nose up (positive = pull)
    roll: 0,           // -1..1, left .. right
    yaw: 0,            // -1..1, rudder
    throttleDelta: 0,  // per-second throttle change requested this frame
    mouseActive: false,
    mouseX: 0,         // -1..1 relative to centre
    mouseY: 0,
    pressed: new Set(), // edge-triggered actions, consumed by the game loop
  };

  function recompute() {
    let pitch = 0;
    let roll = 0;
    let yaw = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) pitch += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) pitch -= 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) roll -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) roll += 1;
    if (keys.has('KeyQ')) yaw -= 1;
    if (keys.has('KeyE')) yaw += 1;
    if (input.mouseActive) {
      // Mouse stick: pointer above centre pulls up, right of centre banks right.
      pitch += -input.mouseY * 0.9;
      roll += input.mouseX * 0.9;
    }
    input.pitch = Math.max(-1, Math.min(1, pitch));
    input.roll = Math.max(-1, Math.min(1, roll));
    input.yaw = Math.max(-1, Math.min(1, yaw));
    let thr = 0;
    if (keys.has('ShiftLeft') || keys.has('ShiftRight')) thr += 0.55;
    if (keys.has('ControlLeft') || keys.has('ControlRight')) thr -= 0.55;
    input.throttleDelta = thr;
  }

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!e.repeat) input.pressed.add(e.code);
    keys.add(e.code);
    recompute();
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    recompute();
  });
  window.addEventListener('blur', () => {
    keys.clear();
    input.mouseActive = false;
    recompute();
  });
  window.addEventListener('mousemove', (e) => {
    input.mouseActive = true;
    input.mouseX = (e.clientX / window.innerWidth) * 2 - 1;
    input.mouseY = (e.clientY / window.innerHeight) * 2 - 1;
    recompute();
  });
  window.addEventListener('wheel', (e) => {
    e.preventDefault();
    input.pressed.add(e.deltaY < 0 ? 'WheelUp' : 'WheelDown');
  }, { passive: false });
  window.addEventListener('mousedown', (e) => {
    if (e.button === 0) input.pressed.add('MouseClick');
  });

  input.consume = (code) => {
    if (input.pressed.has(code)) {
      input.pressed.delete(code);
      return true;
    }
    return false;
  };
  input.clearPressed = () => input.pressed.clear();
  input.setThrottleDelta = (d) => { input.throttleDelta = d; };
  return input;
}
