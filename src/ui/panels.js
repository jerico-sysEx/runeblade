// Stats panel, Skill tree, Menu and Travel list. Opening a panel pauses the game.
import { STAT_INFO, STAT_MAX, STAT_START, STAT_KEYS, STAT_RULES, UPGRADES, SKILLS, PASSIVES, HERO, AWAKENING } from '../config.js';
import { derive } from '../stats.js';
import { gearMods } from '../items.js';
import { ico } from './icons.js';
import { createBag } from './bag.js';
import { createAwaken } from './awaken.js';
import { createEchoes } from './echoes.js';

const KEYS = STAT_KEYS; // C3: str agi int dex luk vit
const TIERS = [10, 20, 30];
const SK = [['runeforge', 'Runeforge', 'forge'], ['frenzy', 'Frenzy', 'frenzy'], ['rupture', 'Rupture', 'rupture'], ['blink', 'Blink', 'blink']];
// Result rows (C3): key, label, decimals, unit. Two columns; tap a row for its breakdown (base / attributes / equipment / temporary).
const DR = [['atk', 'ATK', 0, ''], ['matk', 'MATK', 0, ''], ['maxHp', 'Max HP', 0, ''], ['aps', 'Atk speed', 2, '/s'], ['critChance', 'Crit chance', 1, '%'],
  ['critDmg', 'Crit damage', 0, '%'], ['hit', 'Accuracy', 1, '%'], ['flee', 'Evasion', 1, '%'], ['dmgReduction', 'Defense', 1, '%'], ['physSkill', 'Skill dmg', 1, '%'],
  ['healPower', 'Heal power', 1, '%'], ['lifesteal', 'Lifesteal', 1, '%'], ['echoPower', 'Echo power', 1, '%'], ['cdr', 'Cooldown', 1, '%'], ['moveSpeed', 'Move spd', 1, '%']];
const DR_NOTE = { hit: 'Lowers your miss chance (monster evasion).', flee: `Chance to evade a monster attack (cap 75 %, bosses 50 %).`, physSkill: 'Physical skill damage: Runeforge echo strike, Phantom Blade, Killing Step, Rune Trail.',
  dmgReduction: `Damage reduction from VIT and items (cap ${STAT_RULES.reductionCap} %).`, matk: 'Rune Rupture, Cleaving, Burning Glyph. Includes Magic power.', cdr: `Cooldown reduction: all skills except Blink and Echo Call (cap ${STAT_RULES.cdrCap} %).`, critChance: `Keen Edge +${PASSIVES.keenEdge.critChance} % from ${AWAKENING[PASSIVES.keenEdge.stage].name}.` };
const fmt = (v, d) => (Math.round(v * 10 ** d) / 10 ** d).toFixed(d);
const sum = o => KEYS.reduce((a, k) => a + (o[k] || 0), 0);
const S = SKILLS, P = PASSIVES;
const BASE = {
  runeforge: [`${S.runeforge.runes} Runes, ${S.runeforge.cd} s cd`, `${S.runeforge.duration} s: +${S.runeforge.atkBonus * 100}% normal attack damage, each hit strikes twice (second strike echoes at ${S.runeforge.echoPct * 100}%).`],
  frenzy: [`${S.frenzy.runes} Runes, ${S.frenzy.cd} s cd`, `${S.frenzy.duration} s: +${S.frenzy.critChance}% crit chance, +${S.frenzy.critDmg}% crit damage, +${S.frenzy.aps * 100}% attack speed.`],
  rupture: [`all Runes (min ${S.rupture.runesMin}), ${S.rupture.cd} s cd`, `Magic: uses MATK, never misses. Always crits. +${Math.round(S.rupture.perRune * 100)}% damage per Rune spent.`],
  blink: [`${S.blink.cd} s cd`, `Dash ${S.blink.distance} m. Invulnerable while dashing. Your next hit always crits.`],
};
const PASS = [ // C3: Keen Edge comes with Rune Awakening (4th item = the stage that opens it)
  ['keen', 'Keen Edge', `+${P.keenEdge.critChance}% crit chance, +${P.keenEdge.critDmg}% crit damage. Opens at ${AWAKENING[P.keenEdge.stage].name} (Lv ${AWAKENING[P.keenEdge.stage].level} + ${AWAKENING[P.keenEdge.stage].boss ? 'Mossback' : 'trial'}).`, P.keenEdge.stage],
  ['rush', 'Bloodrush', `Each crit gives +${P.bloodrush.apsPerStack * 100}% attack speed for ${P.bloodrush.duration} s. Max ${P.bloodrush.maxStacks} stacks.`],
  ['harvest', 'Rune Harvest', `Each crit gives +${P.runeHarvest.runesPerCrit} Rune. Every ${P.runeHarvest.hitsPerRune} swings that hit without a crit give +1 Rune. Max ${P.runeHarvest.maxRunes}.`],
  ['crimson', 'Crimson Edge', `Crits heal ${P.crimsonEdge.healPctOnCrit}% max HP. Other hits that land heal ${P.crimsonEdge.healPctOnHit}%.`],
];
const DMG = [['all', 'All'], ['crits', 'Crits only'], ['off', 'Off']];
const GFX = [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']];
const VOL = [['Off', 0], ['Low', 0.35], ['Med', 0.7], ['High', 1]];

export function createPanels(game, root, ui) {
  const st = { ad: Object.fromEntries(KEYS.map(k => [k, 0])), sure: false, tab: 0, sel: { b: 1 }, wipe: false, msg: '', skView: 0, dsel: null }; // skView: 0 = skill tree, 1 = awakening + loadout; dsel: result row with its breakdown open
  const open = {}; // name -> overlay element
  let current = null;
  const mk = name => { const o = document.createElement('div'); o.className = 'ov'; o.dataset.panel = name; o.innerHTML = '<div class="dimr" data-a="close"></div><div class="mount"></div>'; root.appendChild(o); open[name] = o; return o; };
  ['stats', 'skills', 'menu', 'travel', 'bag', 'echoes'].forEach(mk);
  const bag = createBag(game);
  const awaken = createAwaken(game, ui), echoes = createEchoes(game);
  const mount = n => open[n].querySelector('.mount');
  const noProg = '<div class="pan"><div class="ph"><h2>-</h2><span class="sp"></span><button class="btn" data-a="close">Close</button></div><div class="empty">Progress is not loaded.</div></div>';

  const pr = () => game.progress;
  const left = () => (pr() ? pr().pointsLeft() - sum(st.ad) : 0);
  const forkPending = () => { const p = pr(); if (!p) return false; const c = p.choices; return SK.some(s => TIERS.some(t => p.level >= t && c[`${s[0]}.${t}`] === undefined)); };
  const forkPendingFor = k => { const p = pr(); if (!p) return false; const c = p.choices; return TIERS.some(t => p.level >= t && c[`${k}.${t}`] === undefined); };

  function statsHTML() {
    const p = pr(); if (!p) return noProg;
    const al = p.alloc, nw = Object.fromEntries(KEYS.map(k => [k, al[k] + st.ad[k]]));
    const stg = p.stage?.() ?? 0, gm = p.gearMods ? p.gearMods() : gearMods({}), a = derive(al, p.level, gm, stg), b = derive(nw, p.level, gm, stg), lf = left(), changed = sum(st.ad) > 0;
    const rows = KEYS.map(k => {
      const v = nw[k];
      return `<div class="srow"><div class="nm">${STAT_INFO[k].label}</div><div class="ds">${STAT_INFO[k].per}</div><div class="ctl">` +
        `<button class="btn" data-a="dec" data-k="${k}"${st.ad[k] <= 0 ? ' disabled' : ''} aria-label="minus ${k}">&minus;</button>` +
        `<div class="v">${v}${st.ad[k] ? ` <em>+${st.ad[k]}</em>` : ''}</div>` +
        `<button class="btn" data-a="inc" data-k="${k}"${lf <= 0 || v >= STAT_MAX ? ' disabled' : ''} aria-label="plus ${k}">+</button></div></div>`;
    }).join('');
    const drows = DR.map(([key, label, dp, unit]) => {
      const x = a[key], y = b[key], d = y - x, ch = Math.abs(d) > 1e-9;
      return `<button class="drow${ch ? ' ch' : ''}${st.dsel === key ? ' sel' : ''}" data-a="dsel" data-k="${key}"><span class="k">${label}</span><span class="b">${fmt(y, dp)}${unit}</span><span class="d">${ch ? (d > 0 ? '+' : '') + fmt(d, dp) : ''}</span></button>`;
    }).join('');
    // breakdown of the tapped row: base (level, Keen Edge) / attributes (with the preview) / equipment / temporary (buffs now)
    let brk = '';
    const row = DR.find(r => r[0] === st.dsel);
    if (row) {
      const [key, label, dp, u] = row, base = derive({}, p.level, {}, stg)[key], attr = derive(nw, p.level, {}, stg)[key], all = b[key];
      const tmp = (game.stats?.[key] ?? a[key]) - a[key], f = v => (v >= 0 ? '+' : '') + fmt(v, dp) + u;
      brk = `<div class="dbrk"><b>${label} ${fmt(all + tmp, dp)}${u}</b><span>Base ${fmt(base, dp)}${u} &middot; Attributes ${f(attr - base)} &middot; Equipment ${f(all - attr)} &middot; Temporary ${f(tmp)}</span>${DR_NOTE[key] ? `<i>${DR_NOTE[key]}</i>` : ''}</div>`;
    }
    return `<div class="pan stats-root"><div class="ph"><h2>STATS</h2><span class="chip">Runeblade &middot; Lv <b>${p.level}</b></span><span class="sp"></span><span class="chip pts">Points left: <b>${lf}</b></span></div>` +
      `<div class="sbody"><div class="scol">${rows}</div><div class="dcol"><div class="dh">Result &middot; tap a row for its parts</div><div class="dgrid">${drows}</div>${brk}<div class="dnote">Includes equipped items${stg >= P.keenEdge.stage ? ' and Keen Edge' : ''}. Caps: speed ${HERO.apsCap.toFixed(1)}/s, crit ${HERO.critCap}%, damage reduction ${STAT_RULES.reductionCap}%.</div></div></div>` +
      `<div class="pf"><button class="btn warn" data-a="reset">Reset (free)</button><span class="msg">${changed ? 'Preview only. Press Confirm to save.' : 'Spend points with the + buttons.'}</span><span class="sp"></span><button class="btn" data-a="close">Close</button><button class="btn pri" data-a="confirm"${changed ? '' : ' disabled'}>Confirm</button>` +
      `<div class="sure${st.sure ? ' on' : ''}"><span>Reset all points to ${STAT_START}? You get all ${p.pointsTotal()} points back. This is free.</span><button class="btn" data-a="no">Keep</button><button class="btn pri" data-a="yes">Yes, reset</button></div></div></div>`;
  }

  function skillsHTML() {
    const p = pr(); if (!p) return noProg;
    const [key, name, icon] = SK[st.tab], ch = p.choices;
    const pass = PASS.map((q, i) => `<button class="pn${st.sel.p === i ? ' sel' : ''}" data-a="pass" data-i="${i}">${ico(q[0], 22)}${q[1]}</button>`).join('');
    const tabs = SK.map((s, i) => `<button class="tab${i === st.tab ? ' on' : ''}" data-a="tab" data-i="${i}">${ico(s[2], 20)}${s[1]}<span class="dot${forkPendingFor(s[0]) ? ' on' : ''}"></span></button>`).join('');
    let tree = `<div class="col"><div class="th">BASE</div><button class="nd base${st.sel.b ? ' sel' : ''}" data-a="base">${ico(icon, 26)}${name}</button></div>`;
    TIERS.forEach((L, ti) => {
      const open_ = p.level >= L, c = ch[`${key}.${L}`];
      tree += `<div class="link${open_ ? ' act' : ''}"><svg viewBox="0 0 24 100" preserveAspectRatio="none"><path d="M0 50H8M8 25V75M8 25H24M8 75H24" vector-effect="non-scaling-stroke"/></svg></div>`;
      tree += `<div class="col"><div class="th">Lv ${L}</div>` + UPGRADES[key][L].map((o, oi) => {
        const cls = !open_ ? 'locked' : c === oi ? 'chosen' : c !== undefined ? 'dim' : 'avail';
        const sel = st.sel.t === ti && st.sel.o === oi;
        return `<button class="nd ${cls}${sel ? ' sel' : ''}" data-a="opt" data-t="${ti}" data-o="${oi}">${ico('node', 22)}<span>${o.name}<span class="st">${!open_ ? 'Locked' : c === oi ? 'Chosen' : c !== undefined ? 'Not chosen' : 'Available'}</span></span></button>`;
      }).join('') + '</div>';
    });
    let d;
    if (st.sel.p !== undefined) { const q = PASS[st.sel.p], lock = q[3] !== undefined && (p.stage?.() ?? 0) < q[3]; d = `<b>${q[1]}<i>Passive, ${lock ? 'locked: ' + AWAKENING[q[3]].name : 'always on'}</i></b><span>${q[2]}</span>`; }
    else if (st.sel.b) d = `<b>${name}<i>Base skill &middot; ${BASE[key][0]}</i></b><span>${BASE[key][1]}</span>`;
    else {
      const L = TIERS[st.sel.t], o = UPGRADES[key][L][st.sel.o], op = p.level >= L, c = ch[`${key}.${L}`];
      d = `<b>${o.name}<i>${name} &middot; Lv ${L} &middot; ${!op ? 'locked, reach Lv ' + L : c === st.sel.o ? 'chosen' : c !== undefined ? 'not chosen, tap to swap' : 'tap to choose'}</i></b><span>${o.text}</span>`;
    }
    const views = `<span class="seg2"><button class="btn${st.skView ? '' : ' on'}" data-a="skview" data-v="0">Skill tree</button><button class="btn${st.skView ? ' on' : ''}" data-a="skview" data-v="1">Awakening</button></span>`;
    const head = `<div class="ph"><h2>SKILLS</h2><span class="chip">Hero Lv <b>${p.level}</b></span>${views}<span class="sp"></span><button class="btn" data-a="close">Close</button></div>`;
    if (st.skView) return `<div class="pan skills-root">${head}${awaken.html()}</div>`;
    return `<div class="pan skills-root">${head}` +
      `<div class="pass"><span class="t">Passives</span>${pass}</div><div class="kbody"><div class="tabs">${tabs}</div><div class="tree">${tree}</div></div><div class="det">${d}</div></div>`;
  }

  function menuHTML() {
    const z = Math.round((game.cam?.t ?? pr()?.zoom ?? 0.5) * 100), cur = game.settings.dmgNumbers, S = game.settings;
    const vi = VOL.reduce((b, v, i) => Math.abs(v[1] - S.volume) < Math.abs(VOL[b][1] - S.volume) ? i : b, 0);
    const seg = (items, on, a) => `<div class="seg">${items.map(([v, l]) => `<button class="btn${on === v ? ' on' : ''}" data-a="${a}" data-v="${v}">${l}</button>`).join('')}</div>`;
    return `<div class="pan small"><div class="ph"><h2>MENU</h2><span class="sp"></span><button class="btn" data-a="close">Resume</button></div>` +
      `<div class="mrow"><span class="l">Camera zoom</span><input type="range" min="0" max="100" value="${z}" data-a="zoom" aria-label="camera zoom"></div>` +
      `<div class="mrow"><span class="l">Damage numbers</span><div class="seg">${DMG.map(([v, l]) => `<button class="btn${cur === v ? ' on' : ''}" data-a="dmg" data-v="${v}">${l}</button>`).join('')}</div></div>` +
      `<div class="mrow"><span class="l">Auto skills</span><div class="seg"><button class="btn${game.settings.autoSkills ? ' on' : ''}" data-a="autoon">On</button><button class="btn${game.settings.autoSkills ? '' : ' on'}" data-a="autooff">Off</button></div></div>` +
      `<div class="mrow"><span class="l">Graphics</span>${seg(GFX.map(([v, l]) => [v, v === 'auto' && S.quality === 'auto' && game.gfx ? 'Auto: ' + game.gfx.level : l]), S.quality, 'gfx')}</div>` +
      `<div class="mrow"><span class="l">FPS</span>${seg([[30, '30'], [60, '60']], S.fpsCap, 'fps')}</div>` +
      `<div class="mrow"><span class="l">Volume</span>${seg(VOL.map(([l, v], i) => [i, l]), vi, 'vol')}</div>` +
      `<div class="mrow"><span class="l">Auto-salvage<small>Common + Uncommon on pickup</small></span>${seg([[1, 'On'], [0, 'Off']], S.autoSalvage ? 1 : 0, 'asalv')}</div>` +
      `<div class="mrow"><span class="l">Save file</span><div class="seg"><button class="btn" data-a="export">Export save</button><button class="btn" data-a="import">Import save</button></div></div>` +
      `<div class="mfoot"><button class="btn warn" data-a="wipe">Reset save</button><span class="msg">${st.wipe ? 'This erases level, stats, skills, items and Rune Shards.' : st.msg}</span>` +
      (st.wipe ? '<button class="btn" data-a="wipeno">Keep</button><button class="btn pri" data-a="wipeyes">Erase</button>' : '') + '</div></div>';
  }

  function travelHTML() {
    const ws = game.world?.waystones || [], un = pr()?.waystones?.() || [], boss = !!game.inBossFight;
    const rows = ws.filter(w => un.includes(w.id)).map(w => `<div class="trow"><span class="nm">${w.name}</span><button class="btn pri" data-a="go" data-id="${w.id}"${boss ? ' disabled' : ''}>Travel</button></div>`).join('');
    return `<div class="pan small"><div class="ph"><h2>TRAVEL</h2><span class="sp"></span><button class="btn" data-a="close">Close</button></div>${rows || '<div class="tnote" style="color:var(--mut)">No waystone is unlocked yet.</div>'}${boss ? '<div class="tnote">You cannot travel while a boss fights you.</div>' : ''}</div>`;
  }

  function exportSave() {
    pr()?.flush?.(); const s = pr()?.exportSave?.();
    if (!s) { st.msg = 'Export is not available.'; return; }
    const d = new Date(), ymd = '' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
    const url = URL.createObjectURL(new Blob([s], { type: 'application/json' })), a = document.createElement('a');
    a.href = url; a.download = `runeblade-save-${ymd}.json`; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000); st.msg = 'Save file exported.';
  }
  const file = document.createElement('input'); file.type = 'file'; file.accept = 'application/json'; file.hidden = true; root.appendChild(file);
  file.addEventListener('change', async () => {
    const f = file.files[0]; file.value = ''; if (!f) return;
    try {
      const r = pr()?.importSave?.(await f.text());
      if (r?.ok) return location.reload();
      st.msg = r?.error || 'Import is not available.';
    } catch { st.msg = 'Could not read the file.'; }
    if (current === 'menu') render('menu');
  });

  const HTML = { stats: statsHTML, skills: skillsHTML, menu: menuHTML, travel: travelHTML, bag: bag.html, echoes: echoes.html };
  function render(name = current) { if (name) mount(name).innerHTML = HTML[name](); }

  function openPanel(name) {
    if (current) closePanel();
    st.ad = Object.fromEntries(KEYS.map(k => [k, 0])); st.sure = false; st.wipe = false; st.msg = '';
    if (name === 'bag') bag.open();
    if (name === 'echoes') echoes.open();
    if (name === 'skills') awaken.reset();
    current = name; render(name); open[name].classList.add('on');
    game.paused = true; ui.onPause();
  }
  function closePanel() {
    if (!current) return;
    if (current === 'bag') bag.close();
    open[current].classList.remove('on'); current = null;
    if (!game.autoPaused) game.paused = false;
    ui.onPause();
  }
  const toggle = n => (current === n ? closePanel() : openPanel(n));

  root.addEventListener('click', e => {
    const el = e.target.closest('.ov [data-a]'); if (!el || el.disabled || !current) return;
    const a = el.dataset.a, k = el.dataset.k, p = pr();
    if (e.target.tagName === 'BUTTON') e.target.blur();
    if (a === 'close') return closePanel();
    if (current === 'bag') { if (bag.act(a, el)) { render(); ui.refreshDots(); } return; }
    if (current === 'echoes') { if (echoes.act(a, el, { close: closePanel })) { render(); ui.refreshDots(); } return; }
    if (current === 'skills' && st.skView && awaken.act(a, el)) { render(); return; }
    if (a === 'inc') { if (left() > 0 && p.alloc[k] + st.ad[k] < STAT_MAX) st.ad[k]++; }
    else if (a === 'dec') { if (st.ad[k] > 0) st.ad[k]--; }
    else if (a === 'confirm') { const n = Object.fromEntries(KEYS.map(q => [q, p.alloc[q] + st.ad[q]])); if (p.setAlloc(n)) { st.ad = Object.fromEntries(KEYS.map(q => [q, 0])); game.refreshStats?.(); } }
    else if (a === 'reset') st.sure = true;
    else if (a === 'no') st.sure = false;
    else if (a === 'yes') { p.resetStats(); game.refreshStats?.(); st.ad = Object.fromEntries(KEYS.map(q => [q, 0])); st.sure = false; }
    else if (a === 'skview') { st.skView = +el.dataset.v; awaken.reset(); }
    else if (a === 'dsel') st.dsel = st.dsel === k ? null : k;
    else if (a === 'tab') { st.tab = +el.dataset.i; st.sel = { b: 1 }; }
    else if (a === 'base') st.sel = { b: 1 };
    else if (a === 'pass') st.sel = { p: +el.dataset.i };
    else if (a === 'opt') { const ti = +el.dataset.t, oi = +el.dataset.o; st.sel = { t: ti, o: oi }; if (p.level >= TIERS[ti]) { p.choose(SK[st.tab][0], TIERS[ti], oi); game.refreshStats?.(); } }
    else if (a === 'dmg') ui.setSetting('dmgNumbers', el.dataset.v);
    else if (a === 'autoon') ui.setSetting('autoSkills', true);
    else if (a === 'autooff') ui.setSetting('autoSkills', false);
    else if (a === 'gfx') game.setSetting?.('quality', el.dataset.v);
    else if (a === 'fps') game.setSetting?.('fpsCap', +el.dataset.v);
    else if (a === 'vol') game.setSetting?.('volume', VOL[+el.dataset.v][1]);
    else if (a === 'asalv') game.setSetting?.('autoSalvage', el.dataset.v === '1');
    else if (a === 'export') exportSave();
    else if (a === 'import') file.click();
    else if (a === 'wipe') st.wipe = true;
    else if (a === 'wipeno') st.wipe = false;
    else if (a === 'wipeyes') { p.wipe(); game.refreshStats?.(); if (game.hero) game.hero.hp = Math.min(game.hero.hp, game.stats.maxHp); st.wipe = false; const z = p.zoom; game.cam?.setZoom?.(z); }
    else if (a === 'go') { const id = el.dataset.id; if (!game.inBossFight) { closePanel(); game.emit('travel', { id }); } return; }
    render(); ui.refreshDots();
  });
  root.addEventListener('input', e => {
    if (e.target.dataset?.a === 'zoom') game.cam?.setZoom?.(+e.target.value / 100);
  });
  game.on('bag', () => { if (current === 'bag') render(); ui.refreshDots(); });
  game.on('echoes', () => { if (current === 'echoes' || (current === 'skills' && st.skView)) render(); });
  game.on('awakening', () => { if (current === 'echoes' || current === 'skills') render(); });
  game.on('progress', () => { if (current === 'stats' || current === 'skills') { const lf = left(); if (lf < 0) st.ad = Object.fromEntries(KEYS.map(k => [k, 0])); render(); } ui.refreshDots(); });

  return {
    toggle, open: openPanel, close: closePanel, closeAll: closePanel, isOpen: () => !!current, current: () => current,
    render,
    dots: () => [!!pr() && pr().pointsLeft() > 0, forkPending(), !!pr()?.hasNew?.(), !!pr()?.bagFull?.()],
  };
}
