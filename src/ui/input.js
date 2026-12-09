// Touch (floating joystick, Attack hold / double-tap lock, skill buttons) and keyboard. Writes game.input.
const SKILL_KEYS = { Digit1: 'runeforge', Digit2: 'frenzy', Digit3: 'rupture', Digit4: 'blink', KeyK: 'blink' };
const MOVE_KEYS = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
const DEAD = 0.12, RADIUS = 46, DOUBLE_MS = 350;

// ctl: { toggle(name), closeAll(), isOpen() } filled by ui.js
export function createInput(game, root, hudEl, ui, ctl) {
  const input = game.input;
  input.attackLocked = input.attackLocked || false;
  const keys = new Set();
  let keyAttack = false, btnAttack = false, lastAtkDown = 0;
  const joy = { id: null, ox: 0, oy: 0, x: 0, z: 0 };
  const base = hudEl.querySelector('.joy'), knob = base.querySelector('i');
  const canvas = game.renderer?.domElement || document.getElementById('view');

  function apply() {
    if (game.paused) { input.move.x = 0; input.move.z = 0; input.attackHeld = false; return; }
    let x = 0, z = 0;
    if (joy.id !== null) { x = joy.x; z = joy.z; }
    else {
      for (const c of keys) { const m = MOVE_KEYS[c]; if (m) { x += m[0]; z += m[1]; } }
      const l = Math.hypot(x, z); if (l > 1) { x /= l; z /= l; }
    }
    input.move.x = x; input.move.z = z;
    input.attackHeld = keyAttack || btnAttack || input.attackLocked;
  }
  function releaseAll() {
    keys.clear(); keyAttack = false; btnAttack = false; joyEnd();
    hudEl.querySelector('.ab.atk')?.classList.remove('down');
    apply();
  }

  // ---- joystick: any touch / pen that lands on the canvas in the left half
  function toDesign(e) { const r = root.getBoundingClientRect(); return [(e.clientX - r.left) / ui.scale, (e.clientY - r.top) / ui.scale]; }
  function joyEnd() { joy.id = null; joy.x = joy.z = 0; base.classList.remove('on'); base.style.left = base.style.top = ''; knob.style.transform = ''; }
  canvas.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' || joy.id !== null || game.paused || e.clientX > window.innerWidth * 0.5) return;
    joy.id = e.pointerId; const [x, y] = toDesign(e); joy.ox = x; joy.oy = y; joy.x = joy.z = 0;
    base.classList.add('on'); base.style.left = (x - 62) + 'px'; base.style.top = (y - 62) + 'px';
    try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    apply();
  });
  canvas.addEventListener('pointermove', e => {
    if (e.pointerId !== joy.id) return;
    const [x, y] = toDesign(e); let dx = x - joy.ox, dy = y - joy.oy; const d = Math.hypot(dx, dy);
    if (d > RADIUS) { dx *= RADIUS / d; dy *= RADIUS / d; }
    knob.style.transform = `translate(${dx}px,${dy}px)`;
    const mag = Math.min(1, d / RADIUS);
    if (mag < DEAD) { joy.x = joy.z = 0; }
    else { const m = (mag - DEAD) / (1 - DEAD); joy.x = dx / Math.hypot(dx, dy) * m; joy.z = dy / Math.hypot(dx, dy) * m; }
    apply();
  });
  const up = e => { if (e.pointerId === joy.id) { joyEnd(); apply(); } };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);

  // ---- buttons
  const atk = hudEl.querySelector('.ab.atk');
  atk.addEventListener('pointerdown', e => {
    e.preventDefault();
    try { atk.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    const now = performance.now();
    if (game.paused) return;
    if (input.attackLocked) { input.attackLocked = false; lastAtkDown = 0; btnAttack = false; apply(); return; } // any tap unlocks
    btnAttack = true; atk.classList.add('down');
    if (now - lastAtkDown < DOUBLE_MS) { input.attackLocked = true; lastAtkDown = 0; } else lastAtkDown = now;
    apply();
  });
  const atkUp = () => { btnAttack = false; atk.classList.remove('down'); apply(); };
  atk.addEventListener('pointerup', atkUp); atk.addEventListener('pointercancel', atkUp);
  atk.addEventListener('contextmenu', e => e.preventDefault());
  hudEl.querySelectorAll('.ab[data-id]').forEach(b => {
    const id = b.dataset.id; if (id === 'attack') return;
    b.addEventListener('pointerdown', e => { e.preventDefault(); if (!game.paused) input.pressed.add(id); b.classList.add('down'); });
    const off = () => b.classList.remove('down');
    b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('pointerleave', off);
  });

  // ---- keyboard
  window.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const c = e.code, typing = e.target?.tagName === 'INPUT' && e.target.type !== 'range';
    if (typing) return;
    if (c === 'Escape') { if (ctl.isOpen()) ctl.closeAll(); else ctl.toggle('menu'); e.preventDefault(); return; }
    if (c === 'KeyM') { ctl.toggle('menu'); e.preventDefault(); return; }
    if (c === 'KeyC') { ctl.toggle('stats'); e.preventDefault(); return; }
    if (c === 'KeyV') { ctl.toggle('skills'); e.preventDefault(); return; }
    if (c === 'KeyB') { ctl.toggle('bag'); e.preventDefault(); return; }
    if (game.paused) return;
    if (MOVE_KEYS[c]) { keys.add(c); e.preventDefault(); apply(); }
    else if (c === 'KeyJ' || c === 'Space') { keyAttack = true; e.preventDefault(); apply(); }
    else if (c === 'KeyL') { if (!e.repeat) { input.attackLocked = !input.attackLocked; apply(); } e.preventDefault(); }
    else if (SKILL_KEYS[c]) { if (!e.repeat) input.pressed.add(SKILL_KEYS[c]); e.preventDefault(); }
  });
  window.addEventListener('keyup', e => {
    keys.delete(e.code);
    if (e.code === 'KeyJ' || e.code === 'Space') keyAttack = false;
    apply();
  });
  window.addEventListener('blur', releaseAll);

  // ---- no page scroll / zoom gestures (the camera pinch listens on the canvas and is not blocked)
  document.addEventListener('gesturestart', e => e.preventDefault());
  document.addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('touchmove', e => e.preventDefault(), { passive: false });

  return { apply, releaseAll, unlock() { input.attackLocked = false; apply(); } };
}
