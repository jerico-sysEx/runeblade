// Mini-map: north-up, centred on the hero. Terrain is drawn once to an offscreen canvas (1 px per metre).
import { SKULL_D, TENT_D } from './icons.js';
import { ECHO_LOOK } from '../config.js';

const COL = { meadow: [88, 150, 66], forest: [44, 98, 52], ruins: [96, 86, 100] };
const SIZE = 108; // drawing area in design px (112 minus the 2 px border)
const skull = new Path2D(SKULL_D), tent = new Path2D(TENT_D);
const hash = (x, z) => { const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return n - Math.floor(n); };

function buildTerrain(world) {
  const S = Math.round(world?.size || 300), c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  if (!world?.areaAt) { g.fillStyle = '#2f6b3a'; g.fillRect(0, 0, S, S); return c; }
  const img = g.createImageData(S, S);
  for (let iz = 0; iz < S; iz++) for (let ix = 0; ix < S; ix++) {
    const x = ix - S / 2 + 0.5, z = iz - S / 2 + 0.5;
    const col = COL[world.areaAt(x, z)] || COL.meadow, n = (hash(ix, iz) - 0.5) * 14, o = (iz * S + ix) * 4;
    img.data[o] = col[0] + n; img.data[o + 1] = col[1] + n; img.data[o + 2] = col[2] + n; img.data[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  g.lineCap = g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = 'rgba(214,190,130,.85)';
  for (const path of world.paths || []) {
    g.beginPath();
    path.forEach((p, i) => { const x = p.x + S / 2, z = p.z + S / 2; if (i) g.lineTo(x, z); else g.moveTo(x, z); });
    g.stroke();
  }
  return c;
}

export function createMinimap(game, canvas, ui) {
  const ctx = canvas.getContext('2d');
  let terrain = null, scale = 1, wsIcons = []; // scale: 0.5 .. 2.5 (zoom)
  const k0 = 0.9;
  const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  function ensure() {
    if (!terrain && game.world?.areaAt) terrain = buildTerrain(game.world);
    return terrain;
  }

  function draw() {
    const res = ui.scale * Math.min(window.devicePixelRatio || 1, 2);
    const px = Math.round(SIZE * res);
    if (canvas.width !== px) canvas.width = canvas.height = px;
    ctx.setTransform(res, 0, 0, res, 0, 0);
    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.fillStyle = '#10161f'; ctx.fillRect(0, 0, SIZE, SIZE);
    const hero = game.hero, hp = hero?.pos, cx = SIZE / 2, cy = SIZE / 2, k = k0 * scale;
    const hx = hp ? hp.x : 0, hz = hp ? hp.z : 0;
    const T = ensure(), S = T ? T.width : 300;
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, SIZE, SIZE); ctx.clip();
    if (T) { ctx.imageSmoothingEnabled = true; ctx.drawImage(T, cx - (hx + S / 2) * k, cy - (hz + S / 2) * k, S * k, S * k); }
    else { ctx.fillStyle = '#2f6b3a'; ctx.fillRect(0, 0, SIZE, SIZE); }
    const to = (x, z) => [cx + (x - hx) * k, cy + (z - hz) * k];
    // camp
    const camp = game.world?.camp;
    if (camp) {
      let [x, y] = to(camp.x, camp.z);
      x = Math.max(12, Math.min(SIZE - 12, x)); y = Math.max(12, Math.min(SIZE - 12, y));
      ctx.save(); ctx.translate(x - 9, y - 9); ctx.scale(0.75, 0.75);
      ctx.fillStyle = '#ffe08a'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.4; ctx.stroke(tent); ctx.fill(tent, 'evenodd'); ctx.restore();
    }
    // waystones (lit = unlocked)
    const unlocked = game.progress?.waystones?.() || [];
    wsIcons = [];
    for (const w of game.world?.waystones || []) {
      const [x, y] = to(w.x, w.z), lit = unlocked.includes(w.id);
      if (x < -6 || y < -6 || x > SIZE + 6 || y > SIZE + 6) continue;
      wsIcons.push({ x, y });
      ctx.beginPath(); ctx.moveTo(x, y - 7); ctx.lineTo(x + 5, y); ctx.lineTo(x, y + 7); ctx.lineTo(x - 5, y); ctx.closePath();
      ctx.fillStyle = lit ? '#ffe08a' : '#6a6f78'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.2;
      if (lit) { ctx.shadowColor = '#ffcf4a'; ctx.shadowBlur = 6; }
      ctx.fill(); ctx.shadowBlur = 0; ctx.stroke();
    }
    // monsters
    for (const m of game.monsters || []) {
      if (!m.alive || m.boss || !m.pos) continue;
      const [x, y] = to(m.pos.x, m.pos.z);
      if (x < 2 || y < 2 || x > SIZE - 2 || y > SIZE - 2) continue;
      ctx.beginPath(); ctx.arc(x, y, m.aggro ? 3.4 : 2.8, 0, 7);
      ctx.fillStyle = m.aggro ? '#ff3a2a' : '#e0705a'; ctx.fill();
      ctx.lineWidth = 1; ctx.strokeStyle = '#000a'; ctx.stroke();
    }
    // Rune Echo allies (called echoes, alive and drawn)
    for (const a of game.allies?.list || []) {
      if (!a.alive || a.state === 'waiting' || !a.pos) continue;
      const [x, y] = to(a.pos.x, a.pos.z);
      if (x < 2 || y < 2 || x > SIZE - 2 || y > SIZE - 2) continue;
      ctx.beginPath(); ctx.arc(x, y, 3.4, 0, 7);
      ctx.fillStyle = ECHO_LOOK.color; ctx.fill();
      ctx.lineWidth = 1; ctx.strokeStyle = '#000a'; ctx.stroke();
    }
    // bosses (alive or timer running), clamped to the edge
    const spots = game.world?.bossSpots || {}, timers = game.bossTimers || {};
    ctx.font = '800 11px system-ui, sans-serif'; ctx.textBaseline = 'middle';
    for (const key in spots) {
      const t = timers[key] || 0, bm = (game.monsters || []).find(m => m.boss && m.type === key && m.alive);
      if (!bm && !(t > 0) && game.bossTimers) continue;
      const label = t > 0 && !bm ? fmt(t) : '';
      const w = label ? 16 + ctx.measureText(label).width : 16;
      let [x, y] = bm?.pos ? to(bm.pos.x, bm.pos.z) : to(spots[key].x, spots[key].z);
      x = Math.max(w / 2 + 2, Math.min(SIZE - w / 2 - 2, x)); y = Math.max(10, Math.min(SIZE - 10, y));
      ctx.fillStyle = '#2a0d0d'; ctx.strokeStyle = '#ffcf4a'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.roundRect(x - w / 2, y - 8, w, 16, 6); ctx.fill(); ctx.stroke();
      ctx.save(); ctx.translate(x - w / 2 + 2, y - 6); ctx.scale(0.5, 0.5); ctx.fillStyle = '#ffcf4a'; ctx.fill(skull); ctx.restore();
      if (label) { ctx.fillStyle = '#ffcf4a'; ctx.textAlign = 'left'; ctx.fillText(label, x - w / 2 + 14, y + 0.5); }
    }
    // hero arrow (facing 0 = north = up; hero.obj.rotation.y = facing turns counter-clockwise seen from above)
    ctx.translate(cx, cy); ctx.rotate(-(hero?.facing || 0));
    ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(6, 8); ctx.lineTo(0, 4.5); ctx.lineTo(-6, 8); ctx.closePath();
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#4aa8ff'; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.stroke(); ctx.fill();
    ctx.restore();
  }

  return {
    draw,
    // (x, y) in map design px; true when a waystone icon is under the tap
    hitWaystone(x, y) { return wsIcons.some(i => Math.hypot(i.x - x, i.y - y) < 14); },
    zoomBy(d) { scale = Math.max(0.5, Math.min(2.5, +(scale + d).toFixed(2))); },
    get scale() { return scale; },
  };
}
