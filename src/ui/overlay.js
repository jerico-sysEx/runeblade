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

  return {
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
}
