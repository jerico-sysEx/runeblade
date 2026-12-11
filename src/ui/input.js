// Touch (floating joystick, Attack hold / double-tap lock, skill buttons) and keyboard. Writes game.input.
const SKILL_KEYS = { KeyK: 'blink' };
const SLOT_KEYS = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3 }; // keys 1-4 = the skill slots of the shown page (ui.skillIds); Tab swaps the page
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
    if (b.classList.contains('atk')) return;
    b.addEventListener('pointerdown', e => { e.preventDefault(); if (!game.paused) input.pressed.add(b.dataset.id); b.classList.add('down'); }); // the id can change (loadout)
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
    if (c === 'KeyE') { ctl.toggle('echoes'); e.preventDefault(); return; }
    if (game.paused) return;
    if (MOVE_KEYS[c]) { keys.add(c); e.preventDefault(); apply(); }
    else if (c === 'KeyJ' || c === 'Space') { keyAttack = true; e.preventDefault(); apply(); }
    else if (c === 'KeyL') { if (!e.repeat) { input.attackLocked = !input.attackLocked; apply(); } e.preventDefault(); }
    else if (SKILL_KEYS[c]) { if (!e.repeat) input.pressed.add(SKILL_KEYS[c]); e.preventDefault(); }
    else if (c === 'Tab') { if (!e.repeat) ui.swapPage?.(); e.preventDefault(); }
    else if (c in SLOT_KEYS) { const id = ui.skillIds?.[SLOT_KEYS[c]]; if (id && !e.repeat) input.pressed.add(id); e.preventDefault(); }
  });
  window.addEventListener('keyup', e => {
    keys.delete(e.code);
    if (e.code === 'KeyJ' || e.code === 'Space') keyAttack = false;
    apply();
  });
  window.addEventListener('blur', releaseAll);

  // ---- no page scroll / zoom gestures (the camera pinch listens on the canvas and is not blocked)
  // A touch that starts in a panel list that can scroll (Bag, Echoes, Awakening, Menu, Stats) keeps its native scroll;
  // every other touchmove is blocked. Before, all touchmoves were blocked, so no panel scrolled on iPhone.
  let scrollTouch = false;
  const inScroller = el => {
    for (; el && el !== root; el = el.parentElement) {
      const o = getComputedStyle(el).overflowY;
      if ((o === 'auto' || o === 'scroll') && el.scrollHeight > el.clientHeight + 1) return true;
    }
    return false;
  };
  document.addEventListener('touchstart', e => { scrollTouch = e.touches.length === 1 && !!e.target.closest?.('.ov.on') && inScroller(e.target); }, { passive: true });
  document.addEventListener('gesturestart', e => e.preventDefault());
  document.addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('touchmove', e => { if (!scrollTouch) e.preventDefault(); }, { passive: false });

  // ---- one tap = one action (touch and pen). iPhone sends "click" only for a tap that hardly moves, and can drop it;
  // pointer events come for every touch. A button that a finger pressed and released (still on it, moved < TAP_SLOP px)
  // gets its click at once, and the browser's own click that follows is skipped. Mouse keeps the normal click.
  // Not here: skill and Attack buttons (they act on pointerdown), Export / Import save (the file dialogs need the browser's click).
  const TAP_SLOP = 24, tap = { id: null, el: null, x: 0, y: 0, skipUntil: 0 };
  const tapTarget = t => { const el = t?.closest?.('button, [data-a]'); return el && root.contains(el) && !el.matches('.ab[data-id], [data-a=export], [data-a=import]') ? el : null; };
  root.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' || !e.isPrimary) return;
    const el = tapTarget(e.target); tap.id = el ? e.pointerId : null; tap.el = el; tap.x = e.clientX; tap.y = e.clientY;
  });
  root.addEventListener('pointercancel', e => { if (e.pointerId === tap.id) tap.id = null; }); // the list scrolled: not a tap
  root.addEventListener('pointerup', e => {
    if (e.pointerId !== tap.id) return;
    const el = tap.el; tap.id = null;
    if (Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > TAP_SLOP * ui.scale || el.disabled || !el.isConnected) return;
    if (tapTarget(document.elementFromPoint(e.clientX, e.clientY)) !== el) return; // the finger left the button
    tap.skipUntil = performance.now() + 700;
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY }));
  });
  // the browser's click after a handled tap (it can land on a panel that the tap just opened)
  window.addEventListener('click', e => { if (e.isTrusted && performance.now() < tap.skipUntil) { tap.skipUntil = 0; e.stopPropagation(); e.preventDefault(); } }, true);

  return { apply, releaseAll, unlock() { input.attackLocked = false; apply(); } };
}
