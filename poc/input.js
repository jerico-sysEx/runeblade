// Keyboard (WASD / arrows, J attack, 1 skill) merged with the HUD joystick, plus wheel / pinch zoom on the canvas.
export function createInput({ canvas, onAttack, onSkill, onZoom }) {
  const keys = new Set();
  const stick = { x: 0, y: 0 };  // from the HUD: x right, y up (forward), length ≤ 1
  let enabled = true;

  const MOVE = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };

  addEventListener('keydown', (e) => {
    if (e.repeat) { if (MOVE[e.code]) e.preventDefault(); return; }
    if (MOVE[e.code]) { keys.add(e.code); e.preventDefault(); return; }
    if (!enabled) return;
    if (e.code === 'KeyJ') onAttack?.();
    else if (e.code === 'Digit1' || e.code === 'Numpad1') onSkill?.('rupture');
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  canvas.addEventListener('wheel', (e) => { e.preventDefault(); onZoom?.(e.deltaY > 0 ? 1.08 : 1 / 1.08); }, { passive: false });

  // Pinch: two pointers on the canvas (the HUD sits above and takes its own touches).
  const pts = new Map(); let pinchD = 0;
  const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  canvas.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') { pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 2) pinchD = dist(); } });
  canvas.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) { const d = dist(); if (pinchD > 0 && d > 0) onZoom?.(pinchD / d); pinchD = d; }
  });
  const up = (e) => { pts.delete(e.pointerId); pinchD = pts.size === 2 ? dist() : 0; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);

  return {
    setStick(x, y) { stick.x = x; stick.y = y; },
    set enabled(v) { enabled = v; if (!v) { keys.clear(); stick.x = stick.y = 0; } },
    get enabled() { return enabled; },
    // Returns screen-space move {x: right, y: up}, length ≤ 1.
    move(out = { x: 0, y: 0 }) {
      out.x = 0; out.y = 0;
      if (!enabled) return out;
      for (const k of keys) { const m = MOVE[k]; if (m) { out.x += m[0]; out.y += m[1]; } }
      out.x += stick.x; out.y += stick.y;
      const l = Math.hypot(out.x, out.y);
      if (l > 1) { out.x /= l; out.y /= l; }
      return out;
    },
  };
}
