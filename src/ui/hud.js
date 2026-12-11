// HUD: level badge, HP / Rune / XP bars, buffs, skill buttons with cooldown rings, top buttons, area name.
import { PASSIVES, AREAS, MONSTERS, SKILLS } from '../config.js';
import { ico, P } from './icons.js';

// id, label, icon, size, right/bottom offset of the centre from the safe-area edge (px), rune cost badge
// Attack and Blink are fixed. The 4 skill slots show one skill page (setSkills): slot 0 is the top button. The swap button (setSwap) shows the other page.
const AB = [
  ['attack', '', 'attack', 88, 52, 54, ''],
  ['blink', 'Blink', 'blink', 54, 192, 44, ''],
];
const SLOTS = [[33, 193], [113, 180], [173, 124], [240, 120]]; // right / bottom offsets of the 4 skill slots (the 4th opens at Rune Awakening)
// skill id -> label, icon, rune cost badge: from the SKILLS registry (config.js: short, icon, cost); Blink has its own button
const SK = Object.fromEntries(Object.entries(SKILLS).filter(([, s]) => !s.own).map(([id, s]) => [id, [s.short, s.icon, s.cost]]));
const BUFFS = [
  ['runeforge', 'forge', 'var(--acc)'], ['frenzy', 'frenzy', '#ffb02a'], ['bloodrush', 'rush', '#ffd84a'],
  ['shield', 'shield', '#6ac8ff'], ['tailwind', 'wind', '#7be0b0'],
  ['mend', 'runeMend', '#5cf0b4'], ['hunger', 'hunger', '#ffd65a'], // Batch C2: Rune Mend heal time, Grave Hunger stacks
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
  h += `<div class="top-btns"><button class="btn" data-a="bag">Bag<span class="dot"></span></button><button class="btn" data-a="echoes" aria-label="echoes" style="min-width:48px;padding:0 10px">${ico('echoes', 22)}</button><button class="btn" data-a="stats">Stats<span class="dot"></span></button><button class="btn" data-a="skills">Skills<span class="dot"></span></button><button class="btn" data-a="menu" aria-label="menu" style="min-width:48px;padding:0 10px">${ico('menu', 22)}</button></div>`;
  h += '<button class="btn travel" data-a="travel">Travel</button>';
  h += '<button class="autob" data-a="auto" aria-label="auto skills">AUTO</button>';
  h += '<div class="zoom"><button class="btn" data-a="mmin" aria-label="map zoom in">+</button><button class="btn" data-a="mmout" aria-label="map zoom out">&minus;</button></div>';
  h += '<div class="mm-wrap"><div class="mm"><canvas class="mmc"></canvas><span class="n">N</span></div><div class="mm-name">-</div></div>';
  h += '<div class="joy"><i></i></div>';
  const btn = (id, label, icon, size, r, b, cost, extra = '') => {
    const rad = size / 2 - 2, c = 2 * Math.PI * rad;
    return `<button class="ab${id === 'attack' ? ' atk' : ''}${extra}" data-id="${id}" aria-label="${id}" style="right:calc(var(--sr) + ${r}px);bottom:calc(var(--sb) + ${b}px);width:${size}px;height:${size}px">` +
      (id === 'attack' ? '' : `<svg class="ring" width="${size}" height="${size}"><circle class="tr" cx="${size / 2}" cy="${size / 2}" r="${rad}"/><circle class="pg" cx="${size / 2}" cy="${size / 2}" r="${rad}" stroke-dasharray="${c}" stroke-dashoffset="0" data-c="${c}"/></svg>`) +
      ico(icon, id === 'attack' ? 36 : 24) + (id === 'attack' ? '' : `<span class="cap">${label}</span><span class="cost">${cost}</span>`) + '<span class="cdn"></span></button>';
  };
  for (const a of AB) h += btn(...a);
  SLOTS.forEach(([r, b], i) => { h += btn('runeforge', '', 'forge', 54, r, b, '', ' slot hid'); });
  h += `<button class="swapb" data-a="swap" aria-label="swap skill page">${ico('swap', 24)}<i class="pgn">1</i><span class="dot"></span></button>`; // skill pages: shown only when page 2 holds a skill
  h += '<div class="echips"></div>';
  el.innerHTML = h;

  const $ = s => el.querySelector(s);
  const lvlB = $('.lvl b'), hpI = $('.hp i'), hpT = $('.hp span'), xpI = $('.xp i'), pips = [...el.querySelectorAll('.pip')];
  const buffEls = Object.fromEntries([...el.querySelectorAll('.bf')].map(b => [b.dataset.b, { el: b, u: b.querySelector('u'), em: b.querySelector('em') }]));
  const abs = [...el.querySelectorAll('.ab:not(.atk)')].map(b => ({ b, pg: b.querySelector('.pg'), cdn: b.querySelector('.cdn') })); // the skill id is read from b.dataset.id (slots change)
  const slotEls = [...el.querySelectorAll('.ab.slot')];
  const chipsEl = $('.echips'); let chips = []; // [{ type, el, ei, en, bar, fill }]
  const dotStats = $('[data-a=stats] .dot'), dotSkills = $('[data-a=skills] .dot'), dotBag = $('[data-a=bag] .dot');
  const swapB = $('.swapb'), swapDot = swapB.querySelector('.dot'), swapPg = swapB.querySelector('.pgn');
  const areaName = $('.mm-name'), autoB = $('.autob'), travelB = $('.travel'), atkB = $('.ab.atk');
  const secs = s => (s >= 10 ? Math.ceil(s) : Math.ceil(s * 10) / 10) + 's';

  return {
    el,
    setDots(stats, skills, bagNew, bagFull) { setCls(dotStats, 'on', !!stats); setCls(dotSkills, 'on', !!skills); setCls(dotBag, 'on', !!(bagNew || bagFull)); setCls(dotBag, 'full', !!bagFull); },
    setAuto(on) { setCls(autoB, 'on', !!on); },
    // show = page 2 is open and holds a skill; ready = a skill on the hidden page can be cast now (the dot); page = the page shown (1 or 2)
    setSwap(show, ready, page) { setCls(swapB, 'on', !!show); setCls(swapDot, 'on', !!ready); setText(swapPg, String(page)); },
    setTravel(on) { setCls(travelB, 'on', !!on); },
    setLocked(on) { setCls(atkB, 'locked', !!on); },
    setArea(a) { setText(areaName, AREAS[a]?.name || '-'); },
    // ids = the skills shown on the 3 or 4 skill slots, top button first
    setSkills(ids) {
      slotEls.forEach((b, i) => {
        const id = ids[i], on = !!SK[id];
        b.classList.toggle('hid', !on);
        if (!on) return;
        const [label, icon, cost] = SK[id];
        b.dataset.id = id; b.setAttribute('aria-label', id);
        b.querySelector('svg.ico').innerHTML = P[icon] || '';
        const cap = b.querySelector('.cap'); cap.textContent = label; cap._t = undefined; b.querySelector('.cost').textContent = cost;
      });
    },
    // one chip per active echo (types in slot order)
    setEchoes(types) {
      chipsEl.textContent = ''; chips = [];
      for (const type of types) {
        const c = document.createElement('div'); c.className = 'ec idle';
        c.innerHTML = `<i class="ei">${(MONSTERS[type]?.name || type).slice(0, 2)}</i><span class="en">-</span><u class="eb"><b></b></u>`;
        chipsEl.appendChild(c);
        chips.push({ type, el: c, en: c.querySelector('.en'), fill: c.querySelector('.eb b') });
      }
    },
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
      const val = { runeforge: [bf.runeforge, 0], frenzy: [bf.frenzy, 0], bloodrush: [br?.stacks > 0 ? br.timeLeft : 0, br?.stacks || 0], shield: [bf.shield, 0], tailwind: [bf.tailwind, 0],
        mend: [bf.mend, 0], hunger: [cb?.hunger?.stacks > 0 ? cb.hunger.timeLeft : 0, cb?.hunger?.stacks || 0] };
      for (const k in buffEls) {
        const b = buffEls[k], v = val[k], on = v[0] > 0;
        setCls(b.el, 'on', on);
        if (!on) continue;
        setText(b.em, k === 'shield' ? String(Math.round(v[0])) : secs(v[0]));
        setText(b.u, v[1] ? 'x' + v[1] : '');
        setStyle(b.u, 'display', v[1] ? '' : 'none');
      }
      // echo chips: HP bar, downed countdown, waiting (not drawn: no rig free), not called (dim)
      if (chips.length) {
        const list = game.allies?.list || [], called = !!game.echoes?.called?.();
        for (const c of chips) {
          const al = called ? list.find(a => a.type === c.type) : null;
          if (!al) { setCls(c.el, 'idle', true); setCls(c.el, 'wait', false); setCls(c.el, 'down', false); setText(c.en, 'Lv' + (pr?.echo?.(c.type)?.level ?? 1)); setStyle(c.fill, 'width', '0%'); continue; }
          setCls(c.el, 'idle', false);
          const down = al.state === 'downed' || !al.alive;
          setCls(c.el, 'down', down); setCls(c.el, 'wait', !down && al.state === 'waiting');
          setText(c.en, down ? Math.ceil(Math.max(0, al.recoverT || 0)) + 's' : al.state === 'waiting' ? 'Wait' : 'Lv' + al.level);
          const f = down || !al.maxHp ? 0 : Math.max(0, Math.min(1, al.hp / al.maxHp));
          setStyle(c.fill, 'width', (f * 100).toFixed(0) + '%'); setCls(c.fill, 'low', f < 0.3);
        }
      }
      // skill buttons
      for (const a of abs) {
        const id = a.b.dataset.id;
        if (a.b.classList.contains('hid')) continue;
        const left = cb?.cooldowns?.[id] || 0, max = cb?.cooldownMax?.[id] || 0;
        const frac = left > 0 && max > 0 ? Math.min(1, left / max) : 0;
        setStyle(a.pg, 'strokeDashoffset', String((+a.pg.dataset.c * frac).toFixed(1)));
        setCls(a.b, 'cd', left > 0);
        setText(a.cdn, left > 0 ? String(Math.ceil(left)) : '');
        let usable = false;
        try { usable = !!cb?.canUse?.(id); } catch { usable = false; }
        setCls(a.b, 'off', left <= 0 && !usable);
        if (id === 'echoCall') { const on = !!game.echoes?.called?.(); setCls(a.b, 'called', on); setText(a.b.querySelector('.cap'), on ? 'Recall' : 'Echo'); }
      }
    },
  };
}
