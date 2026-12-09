// Echoes panel (Batch C1, key E): active slots, roster (name, role, level, XP bar), call state and the Awakening Trial.
// Used by ui/panels.js: html() builds the panel, act(a, el, ctl) handles its buttons (returns true when handled).
import { AWAKENING, ECHO_RULES as ER, ECHO_ROLES, MONSTERS, TRIAL } from '../config.js';
import { echoName, echoRole, xpNeed } from '../echoes/rules.js';

const MAX_SLOTS = Math.max(...AWAKENING.map(a => a.echoes));
const initials = type => (MONSTERS[type]?.name || type).slice(0, 2);

export function createEchoes(game) {
  const st = { msg: '' };
  const pr = () => game.progress;
  const stageOf = () => pr()?.stage?.() ?? 0;
  const maxSlots = () => AWAKENING[Math.min(AWAKENING.length - 1, stageOf())].echoes;
  // the first stage that opens slot k (0-based)
  const opensAt = k => AWAKENING.find(a => a.echoes > k)?.name || '-';
  const bossName = a => MONSTERS[a.boss]?.name || a.boss;

  function slotsHTML(active, open) {
    let h = '';
    for (let k = 0; k < MAX_SLOTS; k++) {
      const t = active[k];
      if (k >= open) h += `<div class="eslot lock"><i class="n">${k + 1}</i><span class="t">Locked<small>Opens at ${opensAt(k)}</small></span></div>`;
      else if (t) h += `<button class="eslot on" data-a="unslot" data-t="${t}"><i class="n">${k + 1}</i><i class="ei">${initials(t)}</i><span class="t">${echoName(t)}<small>Lv ${pr().echo(t)?.level ?? 1} &middot; tap to remove</small></span></button>`;
      else h += `<div class="eslot"><i class="n">${k + 1}</i><span class="t">Empty<small>Tap an echo in the list</small></span></div>`;
    }
    return h;
  }

  function rosterHTML(roster, active) {
    if (!roster.length) return '<div class="hint" style="padding:10px">No echoes yet. Defeated monsters can leave an echo behind (bosses always do).</div>';
    return roster.map(e => {
      const slot = active.indexOf(e.type), role = ECHO_ROLES[echoRole(e.type)]?.name || '', max = e.level >= ER.maxLevel;
      const pct = max ? 100 : Math.min(100, e.xp / xpNeed(e.level) * 100);
      return `<button class="erow${slot >= 0 ? ' on' : ''}" data-a="pick" data-t="${e.type}"><i class="ei">${initials(e.type)}</i>` +
        `<span class="t">${echoName(e.type)}<small>${role}${slot >= 0 ? ` &middot; slot ${slot + 1}` : ''}</small></span>` +
        `<span class="lv"><b>${max ? 'MAX' : 'Lv ' + e.level}</b><u><i style="width:${pct.toFixed(0)}%"></i></u></span></button>`;
    }).join('');
  }

  function trialHTML(p, stage) {
    const tr = game.echoes?.trial, hero = game.hero, camp = game.world?.camp;
    if (stage >= 4 || p.trialDone) return `<div class="etr"><div class="dh">Awakening Trial</div><div class="hint">Complete. You are a Rune Sovereign.</div></div>`;
    const lvl = p.level >= TRIAL.level, far = hero?.pos && camp ? Math.hypot(hero.pos.x - camp.x, hero.pos.z - camp.z) > TRIAL.campDist : false, boss = !!game.inBossFight;
    const req = (ok, t) => `<div class="sq${ok ? ' ok' : ''}">${ok ? '&#10003;' : '&#9675;'} ${t}</div>`;
    const running = tr?.state === 'running', can = !!tr?.canStart?.();
    return `<div class="etr"><div class="dh">Awakening Trial</div>` +
      `<div class="hint">Face the ${TRIAL.name} to become a Rune Sovereign (4th echo and aura).</div>` +
      req(lvl, `Level ${TRIAL.level}`) + req(far, `More than ${TRIAL.campDist} m from the camp`) + req(!boss, 'Not in a boss fight') +
      (running ? '<div class="dmsg">Trial in progress.</div>' : '') +
      `<button class="btn pri" data-a="trial"${can ? '' : ' disabled'}>Begin Awakening Trial</button></div>`;
  }

  function html() {
    const p = pr(); if (!p?.echoes) return '<div class="pan"><div class="ph"><h2>ECHOES</h2><span class="sp"></span><button class="btn" data-a="close">Close</button></div><div class="empty">Progress is not loaded.</div></div>';
    const stage = stageOf(), open = maxSlots(), roster = p.echoes(), active = (p.activeEchoes?.() || []).slice(0, open);
    const called = !!game.echoes?.called?.(), a1 = AWAKENING[1];
    const info = stage < 1
      ? `<div class="enote">Summoning opens at ${a1.name} (level ${a1.level} + defeat ${bossName(a1)}). Echoes you find now are kept.</div>` : '';
    const state = stage < 1 ? '' : `<span class="chip${called ? ' called' : ''}">${called ? 'Called' : 'Resting'}</span>`;
    return `<div class="pan echoes-root"><div class="ph"><h2>ECHOES</h2><span class="chip">${AWAKENING[stage].name}</span>${state}<span class="sp"></span><button class="btn" data-a="close">Close</button></div>${info}` +
      `<div class="ebody"><div class="ecol"><div class="bh">Active echoes (${active.length}/${open})</div>${slotsHTML(active, open)}` +
      (stage >= 1 ? '<div class="hint">Use the Echo Call button to call them to your side or recall them.</div>' : '') +
      (stage >= 3 ? trialHTML(p, stage) : '') + (st.msg ? `<div class="dmsg">${st.msg}</div>` : '') + '</div>' +
      `<div class="ecol roster"><div class="bh">Roster (${roster.length})</div>${rosterHTML(roster, active)}</div></div></div>`;
  }

  function act(a, el, ctl) {
    const p = pr(); st.msg = '';
    if (a === 'pick') {
      const t = el.dataset.t, open = maxSlots(), cur = (p.activeEchoes?.() || []).slice();
      if (open < 1) st.msg = 'Slots open at Rune Awakening.';
      else if (cur.includes(t)) p.setActiveEchoes(cur.filter(x => x !== t));
      else if (cur.length < open) p.setActiveEchoes([...cur, t]);
      else st.msg = 'All slots are full. Tap an active echo to remove it first.';
    } else if (a === 'unslot') p.setActiveEchoes((p.activeEchoes?.() || []).filter(x => x !== el.dataset.t));
    else if (a === 'trial') {
      if (!game.echoes?.trial?.canStart?.()) return true;
      ctl.close(); game.echoes.trial.start(); return true;
    } else return false;
    return true;
  }

  return { html, act, open() { st.msg = ''; } };
}
