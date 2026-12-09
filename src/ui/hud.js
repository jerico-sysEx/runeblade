// HUD: level badge, HP / Rune / XP bars, buffs, skill buttons with cooldown rings, top buttons, area name.
import { PASSIVES, AREAS } from '../config.js';
import { ico } from './icons.js';

// id, label, icon, size, right/bottom offset of the centre from the safe-area edge (px), rune cost badge
const AB = [
  ['attack', '', 'attack', 88, 52, 54, ''],
  ['blink', 'Blink', 'blink', 54, 192, 44, ''],
  ['rupture', 'Rupture', 'rupture', 54, 173, 124, '1+'],
  ['frenzy', 'Frenzy', 'frenzy', 54, 113, 180, '3'],
  ['runeforge', 'Forge', 'forge', 54, 33, 193, '2'],
];
const BUFFS = [
  ['runeforge', 'forge', 'var(--acc)'], ['frenzy', 'frenzy', '#ffb02a'], ['bloodrush', 'rush', '#ffd84a'],
  ['shield', 'shield', '#6ac8ff'], ['tailwind', 'wind', '#7be0b0'],
];
const MAX_RUNES = PASSIVES.runeHarvest.maxRunes;

const setText = (el, v) => { if (el._t !== v) { el._t = v; el.textContent = v; } };
const setStyle = (el, p, v) => { const k = '_' + p; if (el[k] !== v) { el[k] = v; el.style[p] = v; } };
const setCls = (el, c, on) => { const k = '_c' + c; if (el[k] !== on) { el[k] = on; el.classList.toggle(c, on); } };

export function createHud(game) {
  const el = document.createElement('div');
  el.className = 'hud';
  let h = `<div class="lvl"><b>1</b>LV</div><div class="bars"><div class="bar hp"><i></i><span>-</span></div><div class="pips">${'<div class="pip"></div>'.repeat(MAX_RUNES)}</div><div class="bar xp"><i></i></div></div>`;
  h += '<div class="buffs">' + BUFFS.map(b => `<div class="bf" data-b="${b[0]}" style="--bc:${b[2]}">${ico(b[1], 22)}<u></u><em></em></div>`).join('') + '</div>';
  h += `<div class="top-btns"><button class="btn" data-a="bag">Bag<span class="dot"></span></button><button class="btn" data-a="stats">Stats<span class="dot"></span></button><button class="btn" data-a="skills">Skills<span class="dot"></span></button><button class="btn" data-a="menu" aria-label="menu" style="min-width:48px;padding:0 10px">${ico('menu', 22)}</button></div>`;
  h += '<button class="btn travel" data-a="travel">Travel</button>';
  h += '<button class="autob" data-a="auto" aria-label="auto skills">AUTO</button>';
  h += '<div class="zoom"><button class="btn" data-a="mmin" aria-label="map zoom in">+</button><button class="btn" data-a="mmout" aria-label="map zoom out">&minus;</button></div>';
  h += '<div class="mm-wrap"><div class="mm"><canvas class="mmc"></canvas><span class="n">N</span></div><div class="mm-name">-</div></div>';
  h += '<div class="joy"><i></i></div>';
  for (const a of AB) {
    const [id, label, icon, size, r, b, cost] = a;
    const rad = size / 2 - 2, c = 2 * Math.PI * rad;
    h += `<button class="ab${id === 'attack' ? ' atk' : ''}" data-id="${id}" aria-label="${id}" style="right:calc(var(--sr) + ${r}px);bottom:calc(var(--sb) + ${b}px);width:${size}px;height:${size}px">` +
      (id === 'attack' ? '' : `<svg class="ring" width="${size}" height="${size}"><circle class="tr" cx="${size / 2}" cy="${size / 2}" r="${rad}"/><circle class="pg" cx="${size / 2}" cy="${size / 2}" r="${rad}" stroke-dasharray="${c}" stroke-dashoffset="0" data-c="${c}"/></svg>`) +
      ico(icon, id === 'attack' ? 36 : 24) + (label ? `<span class="cap">${label}</span>` : '') + (cost ? `<span class="cost">${cost}</span>` : '') + '<span class="cdn"></span></button>';
  }
  el.innerHTML = h;

  const $ = s => el.querySelector(s);
  const lvlB = $('.lvl b'), hpI = $('.hp i'), hpT = $('.hp span'), xpI = $('.xp i'), pips = [...el.querySelectorAll('.pip')];
  const buffEls = Object.fromEntries([...el.querySelectorAll('.bf')].map(b => [b.dataset.b, { el: b, u: b.querySelector('u'), em: b.querySelector('em') }]));
  const abs = AB.slice(1).map(a => {
    const b = el.querySelector(`.ab[data-id="${a[0]}"]`);
    return { id: a[0], b, pg: b.querySelector('.pg'), cdn: b.querySelector('.cdn') };
  });
  const dotStats = $('[data-a=stats] .dot'), dotSkills = $('[data-a=skills] .dot'), dotBag = $('[data-a=bag] .dot');
  const areaName = $('.mm-name'), autoB = $('.autob'), travelB = $('.travel'), atkB = $('.ab.atk');
  const secs = s => (s >= 10 ? Math.ceil(s) : Math.ceil(s * 10) / 10) + 's';

  return {
    el,
    setDots(stats, skills, bagNew, bagFull) { setCls(dotStats, 'on', !!stats); setCls(dotSkills, 'on', !!skills); setCls(dotBag, 'on', !!(bagNew || bagFull)); setCls(dotBag, 'full', !!bagFull); },
    setAuto(on) { setCls(autoB, 'on', !!on); },
    setTravel(on) { setCls(travelB, 'on', !!on); },
    setLocked(on) { setCls(atkB, 'locked', !!on); },
    setArea(a) { setText(areaName, AREAS[a]?.name || '-'); },
    update() {
      const pr = game.progress, hero = game.hero, st = game.stats, cb = game.combat;
      setText(lvlB, pr ? String(pr.level) : '-');
      const maxHp = st?.maxHp || 0, hp = hero ? Math.max(0, hero.hp) : 0;
      setStyle(hpI, 'width', maxHp ? Math.min(100, hp / maxHp * 100).toFixed(1) + '%' : '0%');
      setText(hpT, maxHp && hero ? `${Math.ceil(hp)} / ${Math.round(maxHp)}` : '- / -');
      const need = pr ? pr.xpToNext() : 0;
      setStyle(xpI, 'width', pr ? (pr.level >= 40 ? '100%' : Math.min(100, pr.xp / need * 100).toFixed(1) + '%') : '0%');
      const runes = Math.floor(cb?.runes || 0);
      pips.forEach((p, i) => setCls(p, 'on', i < runes));
      // buffs
      const bf = cb?.buffs || {}, br = cb?.bloodrush;
      const val = { runeforge: [bf.runeforge, 0], frenzy: [bf.frenzy, 0], bloodrush: [br?.stacks > 0 ? br.timeLeft : 0, br?.stacks || 0], shield: [bf.shield, 0], tailwind: [bf.tailwind, 0] };
      for (const k in buffEls) {
        const b = buffEls[k], v = val[k], on = v[0] > 0;
        setCls(b.el, 'on', on);
        if (!on) continue;
        setText(b.em, k === 'shield' ? String(Math.round(v[0])) : secs(v[0]));
        setText(b.u, v[1] ? 'x' + v[1] : '');
        setStyle(b.u, 'display', v[1] ? '' : 'none');
      }
      // skill buttons
      for (const a of abs) {
        const left = cb?.cooldowns?.[a.id] || 0, max = cb?.cooldownMax?.[a.id] || 0;
        const frac = left > 0 && max > 0 ? Math.min(1, left / max) : 0;
        setStyle(a.pg, 'strokeDashoffset', String((+a.pg.dataset.c * frac).toFixed(1)));
        setCls(a.b, 'cd', left > 0);
        setText(a.cdn, left > 0 ? String(Math.ceil(left)) : '');
        let usable = false;
        try { usable = !!cb?.canUse?.(a.id); } catch { usable = false; }
        setCls(a.b, 'off', left <= 0 && !usable);
      }
    },
  };
}
