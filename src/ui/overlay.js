// Toasts, death screen and the auto-pause screen.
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
    if (p?.oldAdded) api.toast('Progress restored', `An older copy of the game reached level ${p.oldAdded}: added to this save.`);
  });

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
