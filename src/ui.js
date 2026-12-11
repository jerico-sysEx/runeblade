// UI module: HUD, touch + keyboard input, mini-map, panels, toasts. See src/CONTRACT.md (ui.js).
import { AREAS, MONSTERS, SLOTS, DEFAULT_LOADOUT } from './config.js';
import { skillPages, pageView, swapPage } from './echoes/rules.js';
import { itemName, itemColor, rarityLabel } from './items.js';
import { createHud } from './ui/hud.js';
import { createMinimap } from './ui/minimap.js';
import { createInput } from './ui/input.js';
import { createPanels } from './ui/panels.js';
import { createOverlay } from './ui/overlay.js';

const DMG_VALUES = ['all', 'crits', 'off'];
const ui = { scale: 1 };
let G = null, root, probe, hud, mm, input, panels, overlay, area = null;

const load = (k, def) => { try { return localStorage.getItem(k) ?? def; } catch { return def; } };
const store = (k, v) => { try { localStorage.setItem(k, String(v)); } catch { /* blocked */ } };

let layoutKey = '', layoutT = 0;
function layout() {
  const w = window.innerWidth, h = window.innerHeight;
  const cs = getComputedStyle(probe), px = v => parseFloat(v) || 0, l = px(cs.paddingLeft), r = px(cs.paddingRight), b = px(cs.paddingBottom);
  const key = [w, h, l, r, b].join();
  if (key === layoutKey) return;
  layoutKey = key;
  const s = Math.max(0.75, Math.min(h / 390, w / 844));
  ui.scale = s;
  root.style.width = w / s + 'px'; root.style.height = h / s + 'px'; root.style.transform = `scale(${s})`;
  root.style.setProperty('--sl', Math.max(44, l) / s + 'px');
  root.style.setProperty('--sr', Math.max(44, r) / s + 'px');
  root.style.setProperty('--sb', Math.max(21, b) / s + 'px');
}

export async function init(game) {
  G = game;
  const link = document.createElement('link');
  link.rel = 'stylesheet'; link.href = new URL('./ui/ui.css', import.meta.url).href;
  document.head.appendChild(link);
  await new Promise(res => { link.onload = link.onerror = res; setTimeout(res, 1500); });

  const dm = load('runeblade.dmgNumbers', 'all');
  Object.assign(game.settings ||= {}, { dmgNumbers: DMG_VALUES.includes(dm) ? dm : 'all', autoSkills: load('runeblade.autoSkills', 'false') === 'true' }); // keeps quality, fpsCap, volume from settings.js
  game.input.attackLocked = false;

  const host = game.layer || document.body;
  root = document.createElement('div'); root.className = 'rbui';
  probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
  host.append(root, probe);
  layout(); window.addEventListener('resize', layout);

  hud = createHud(game); root.appendChild(hud.el);
  // skill buttons show one page of progress.loadout() / loadout2() (echoes/rules.skillPages: Echo Call from Rune Awakening, Rune Mend from Soul Awakening, page 2 from level 20);
  // ui.page (1 | 2) is not saved: the game starts on page 1. The swap button and Tab call ui.swapPage(). Chips follow the active echoes.
  ui.skillIds = []; ui.page = 1; ui.pages = { 1: [], 2: [], equipped: [], open2: false };
  ui.syncSkills = () => {
    const p = game.progress, stage = p?.stage?.() ?? 0, lo = p?.loadout?.() || DEFAULT_LOADOUT;
    ui.pages = skillPages(lo, p?.loadout2?.() || [], stage, p?.level ?? 1);
    const v = pageView(ui.page, ui.pages); ui.page = v.page; ui.hiddenIds = v.hidden;
    const key = v.page + ':' + v.shown.join();
    if (key !== ui._skKey) { ui._skKey = key; ui.skillIds = v.shown; hud.setSkills(v.shown); }
    hud.setSwap(v.canSwap, v.hidden.some(id => game.combat?.ready?.(id)), v.page); // the dot: a skill on the hidden page is ready
  };
  ui.swapPage = () => { ui.page = swapPage(ui.page, ui.pages); ui.syncSkills(); };
  ui.syncEchoes = () => {
    const a = game.progress?.activeEchoes?.() || [], key = a.join();
    if (key !== ui._ecKey) { ui._ecKey = key; hud.setEchoes(a); }
  };
  ui.syncSkills(); ui.syncEchoes();
  mm = createMinimap(game, hud.el.querySelector('.mmc'), ui);
  overlay = createOverlay(game, root);

  ui.setSetting = (k, v) => { game.settings[k] = v; store('runeblade.' + k, v); if (k === 'autoSkills') hud.setAuto(v); panels.render(); };
  ui.onPause = () => { input.releaseAll(); };
  ui.refreshDots = () => { const d = panels.dots(); hud.setDots(d[0], d[1], d[2], d[3]); };
  const ctl = { toggle: n => panels.toggle(n), closeAll: () => panels.close(), isOpen: () => panels.isOpen() };
  panels = createPanels(game, root, ui);
  input = createInput(game, root, hud.el, ui, ctl);
  hud.setAuto(game.settings.autoSkills);

  // HUD buttons
  hud.el.addEventListener('click', e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    if (b.blur) b.blur();
    const a = b.dataset.a;
    if (a === 'stats' || a === 'skills' || a === 'menu' || a === 'bag' || a === 'echoes') panels.toggle(a);
    else if (a === 'mmin') mm.zoomBy(0.25);
    else if (a === 'mmout') mm.zoomBy(-0.25);
    else if (a === 'auto') ui.setSetting('autoSkills', !game.settings.autoSkills);
    else if (a === 'swap') ui.swapPage();
    else if (a === 'travel') panels.open('travel');
  });
  // tap a lit waystone on the mini-map -> travel list
  hud.el.querySelector('.mm').addEventListener('click', e => {
    const r = e.currentTarget.getBoundingClientRect(), x = (e.clientX - r.left) / ui.scale - 2, y = (e.clientY - r.top) / ui.scale - 2;
    if (mm.hitWaystone(x, y)) panels.open('travel');
  });

  game.on('awakening', () => { ui.syncSkills(); ui.syncEchoes(); });
  game.on('echoes', () => { ui.syncSkills(); ui.syncEchoes(); });
  game.on('levelup', ({ level }) => { overlay.toast(`Level ${level}!`, '+5 stat points'); ui.refreshDots(); });
  game.on('echoAutoFilled', () => { overlay.toast('Echo ready', 'Tap Echo Call'); ui.refreshDots?.(); });
  game.on('bossSpawn', ({ type }) => overlay.toast(`${MONSTERS[type]?.name || 'A boss'} has appeared`, '', 'boss'));
  game.on('heroDeath', () => { input.unlock(); input.releaseAll(); overlay.showDeath(); });
  game.on('waystoneUnlocked', ({ id }) => { const w = (game.world?.waystones || []).find(q => q.id === id); overlay.toast('Waystone unlocked', w?.name || id); });
  game.on('autoPause', () => { panels.close(); input.releaseAll(); overlay.showPause(); });
  game.on('travel', () => input.unlock());
  // loot (loot.js)
  const nm = it => `<span style="color:${itemColor(it)}">${itemName(it)}</span>`;
  game.on('lootPickup', ({ item }) => { overlay.toast(nm(item), `${rarityLabel(item)} ${SLOTS[item.slot].name} &middot; Lv ${item.ilvl}`, 'loot'); ui.refreshDots(); });
  game.on('bagFull', () => { overlay.toast('Bag full', 'Salvage in the Bag to pick this up. It stays on the ground.', 'warn'); ui.refreshDots(); });
  game.on('lootSalvaged', ({ item, shards, auto }) => overlay.toast(auto ? `+${shards} Rune Shards` : 'Too many items on the ground', `${itemName(item)} ${auto ? 'auto-' : ''}salvaged${auto ? '' : `: +${shards} Rune Shards`}`, 'loot'));
  game.on('mythicDrop', ({ item }) => overlay.toast('Mythic!', `${nm(item)} &middot; ${SLOTS[item.slot].name} &middot; Lv ${item.ilvl}`, 'boss')); // Batch C2
  game.on('lootWaiting', ({ item }) => overlay.toast('Ground full', `${itemName(item)} is kept. It appears next to you when you pick up an item.`, 'warn'));
  ui.refreshDots();
}

export function render(dt) {
  if (!G || !root) return;
  // iPhone (home screen app): after a turn, the size and the safe-area insets can change after the resize event. Check twice a second, also while paused.
  const now = performance.now(); if (now - layoutT > 500) { layoutT = now; layout(); }
  input.apply();
  hud.update();
  mm.draw();
  overlay.update(dt);
  hud.setLocked(G.input.attackLocked);
  const p = G.hero?.pos;
  if (p && G.world?.areaAt) {
    const a = G.world.areaAt(p.x, p.z);
    if (a !== area) {
      if (area !== null && AREAS[a]) overlay.toast(AREAS[a].name, `Levels ${AREAS[a].levels[0]}-${AREAS[a].levels[1]}`, 'area');
      area = a; hud.setArea(a);
    }
  }
  if (p) hud.setTravel(!G.paused && (G.world?.waystones || []).some(w => Math.hypot(w.x - p.x, w.z - p.z) <= 2.5));
  if ((G.time * 4 | 0) !== ui._tick) { ui._tick = G.time * 4 | 0; ui.refreshDots(); ui.syncSkills(); ui.syncEchoes(); } // also catches a loadout or echo change that sent no event
}
