// Toasts, death screen and the auto-pause screen.
import { AWAKENING, TRIAL } from '../config.js';
import { echoName } from '../echoes/rules.js';

const BATCH_MS = 1000; // echo XP and level toasts inside this window merge into one

export function createOverlay(game, root) {
  const toasts = document.createElement('div'); toasts.className = 'toasts';
  const death = document.createElement('div'); death.className = 'death';
  death.innerHTML = '<h1>You fell</h1><p>Respawning in <b>3</b></p>';
  const pause = document.createElement('button'); pause.className = 'pause'; pause.dataset.a = 'resume';
  pause.innerHTML = 'Paused &ndash; tap to resume<small>The game stopped while the app was in the background.</small>';
  root.append(toasts, death, pause);
  const count = death.querySelector('b');
  let deathT = 0;

  pause.addEventListener('click', () => { game.resume?.(); pause.classList.remove('on'); });
  // a new service worker is waiting: a toast that stays until the player taps it
  game.on('updateReady', ({ apply }) => {
    const t = document.createElement('button'); t.className = 'toast upd'; t.innerHTML = 'Update ready &ndash; tap to restart';
    t.addEventListener('click', () => { t.disabled = true; apply(); });
    toasts.appendChild(t);
  });
  // save notices (progress.js): a newer version owns the save (stays until tapped), or progress from an old copy was added
  const readOnly = () => {
    if (toasts.querySelector('.ro')) return;
    const t = document.createElement('button'); t.className = 'toast upd ro';
    t.innerHTML = 'Progress is not saved<small>A newer version of the game saved this game. Close and reopen the app to update.</small>';
    t.addEventListener('click', () => t.remove()); toasts.appendChild(t);
  };
  game.on('saveReadOnly', readOnly);
  game.on('ready', () => {
    const p = game.progress;
    if (p?.readOnly) readOnly();
    if (p?.memOnly) api.toast('Test mode', 'Progress is not saved (?echotest).', 'warn');
    if (p?.oldAdded) api.toast('Progress restored', `An older copy of the game reached level ${p.oldAdded}: added to this save.`);
    if (p?.statsFreed) api.toast('Stats changed', 'Your points are free to place again (Stats panel).'); // C3-9: once, after the v6 save update
  });

  // ---- Rune Echoes (Batch C1)
  // New echo: one toast each. Duplicates (+XP) and echo level-ups merge for BATCH_MS so many kills do not spam.
  const batch = { xp: null, lv: null };
  const flush = (kind) => {
    const b = batch[kind]; batch[kind] = null; if (!b) return;
    const names = Object.keys(b.map);
    if (kind === 'xp') {
      if (names.length === 1) { const t = names[0], n = b.map[t]; api.toast(`+XP ${echoName(t)}${n > 1 ? ` x${n}` : ''}`, b.lv[t] ? `Lv ${b.lv[t]}` : '', 'echo'); }
      else api.toast(`+XP ${names.length} echoes`, names.map(echoName).join(', '), 'echo');
    } else if (names.length === 1) api.toast(`${echoName(names[0])} Lv ${b.map[names[0]]}`, 'Echo level up', 'echo');
    else api.toast(`${names.length} echoes level up`, names.map(t => `${echoName(t)} Lv ${b.map[t]}`).join(', '), 'echo');
  };
  const add = (kind, type, val, lv) => {
    const b = batch[kind] ||= { map: {}, lv: {} };
    b.map[type] = kind === 'xp' ? (b.map[type] || 0) + 1 : Math.max(b.map[type] || 0, val);
    if (lv) b.lv[type] = lv;
    if (!b.timer) b.timer = setTimeout(() => flush(kind), BATCH_MS);
  };
  game.on('echoExtracted', e => {
    if (!e?.type) return;
    if (e.isNew) api.toast(`${echoName(e.type)} extracted`, e.unlocked === false ? 'Opens at Rune Awakening' : 'Set it in the Echoes panel (E)', 'echo');
    else add('xp', e.type, 1, e.level);
  });
  game.on('echoLevel', e => { if (e?.type) add('lv', e.type, e.level); });
  // awakening stage reached: a larger banner in the middle, about 2.5 s
  const banner = document.createElement('div'); banner.className = 'awk'; root.appendChild(banner);
  game.on('awakening', e => {
    const info = e?.info || AWAKENING[e?.stage];
    if (!info) return;
    const sub = [info.echoes ? `${info.echoes} active echo${info.echoes > 1 ? 'es' : ''}` : '', e.stage === 1 ? 'Echo Call unlocked' : '', info.aura ? 'Sovereign aura' : ''].filter(Boolean).join(' &middot; ');
    banner.innerHTML = `<small>Awakening</small><b>${info.name}</b>${sub ? `<span>${sub}</span>` : ''}`;
    banner.classList.remove('on'); void banner.offsetWidth; banner.classList.add('on');
    clearTimeout(banner._t); banner._t = setTimeout(() => banner.classList.remove('on'), 2600);
  });
  game.on('trialStart', () => api.toast('Awakening Trial', `Defeat the ${TRIAL.name}`, 'boss'));
  game.on('trialEnd', e => { if (e?.won) api.toast('Trial complete', `The ${TRIAL.name} falls`, 'echo'); else api.toast('Trial failed', 'Try again from the Echoes panel (E)', 'warn'); });

  const api = {
    toast(title, sub = '', cls = '') {
      const t = document.createElement('div'); t.className = 'toast ' + cls;
      t.innerHTML = title + (sub ? `<small>${sub}</small>` : '');
      toasts.appendChild(t);
      while (toasts.children.length > 3) toasts.firstChild.remove();
      setTimeout(() => t.remove(), 3300);
    },
    showDeath() { deathT = 3; death.classList.add('on'); count.textContent = '3'; },
    showPause() { pause.classList.add('on'); },
    update(dt) {
      if (deathT > 0) {
        deathT -= dt; count.textContent = String(Math.max(1, Math.ceil(deathT)));
        if (deathT <= 0 || (deathT < 2.4 && game.hero?.alive !== false && game.hero?.hp > 0)) { deathT = 0; death.classList.remove('on'); }
      }
      if (pause.classList.contains('on') && !game.autoPaused) pause.classList.remove('on');
    },
  };
  return api;
}
