// Skills panel, "Awakening" view (Batch C1): the 5 awakening stages with what each unlocks and what is still missing, and the skill loadout.
// Used by ui/panels.js: html() builds the view, act(a, el) handles its buttons (returns true when handled).
// Nothing here locks an existing skill or fork: awakening only adds the 4th skill slot, Echo Call and echo slots.
import { AWAKENING, MONSTERS, SKILLS, SKILL_POOL } from '../config.js';
import { ico } from './icons.js';

const ICON = { runeforge: 'forge', frenzy: 'frenzy', rupture: 'rupture', echoCall: 'echoCall' };

export function createAwaken(game, ui) {
  const st = { sel: null }; // first tapped slot (index in the shown list)
  const pr = () => game.progress;

  // Skills on the shown slots (Echo Call only from Rune Awakening) and their index in the full loadout.
  function shown() {
    const p = pr(), full = (p?.loadout?.() || SKILL_POOL).slice(), stage = p?.stage?.() ?? 0;
    return { full, list: full.map((id, i) => ({ id, i })).filter(s => stage >= 1 || s.id !== 'echoCall') };
  }

  const unlocks = (a, i) => {
    const prev = AWAKENING[i - 1], out = [];
    if (!prev) out.push(`${a.slots} skill slots`, 'Blink Step on its own button');
    else if (a.slots > prev.slots) out.push(`${a.slots}th skill slot`, 'Echo Call skill');
    if (a.echoes > 0) out.push(`${a.echoes} active echo${a.echoes > 1 ? 'es' : ''}`);
    if (a.aura) out.push('Sovereign aura');
    return out;
  };
  const needs = (a, p) => {
    const out = [];
    if (a.level > 1) out.push([`Level ${a.level}`, p.level >= a.level]);
    if (a.boss) out.push([`Defeat ${MONSTERS[a.boss]?.name || a.boss}`, !!p.bossKills?.()?.includes(a.boss)]);
    if (a.trial) out.push(['Awakening Trial (Echoes panel)', !!p.trialDone]);
    return out;
  };

  function html() {
    const p = pr(); if (!p) return '';
    const stage = p.stage?.() ?? 0, { full, list } = shown();
    const slots = list.map((s, k) => {
      const nm = SKILLS[s.id]?.name || s.id;
      return `<button class="los${st.sel === k ? ' sel' : ''}" data-a="lo" data-k="${k}"><i class="n">${k + 1}</i>${ico(ICON[s.id] || 'node', 22)}<span>${nm}</span></button>`;
    }).join('');
    const track = AWAKENING.map((a, i) => {
      const done = i < stage, cur = i === stage, rq = i > stage ? needs(a, p) : [];
      return `<div class="stg${cur ? ' cur' : done ? ' done' : ''}"><div class="sn">${done ? '&#10003; ' : ''}${a.name}</div>` +
        `<div class="ss">${cur ? 'Current' : done ? 'Reached' : i === stage + 1 ? 'Next' : 'Later'}</div>` +
        unlocks(a, i).map(u => `<div class="su">${u}</div>`).join('') +
        (rq.length ? '<div class="sm">Needs</div>' + rq.map(([t, ok]) => `<div class="sq${ok ? ' ok' : ''}">${ok ? '&#10003;' : '&#9675;'} ${t}</div>`).join('') : '') + '</div>';
    }).join('');
    return `<div class="awbody"><div class="awh">Loadout <span>Tap a slot, then another to swap. Keys 1-${list.length}. Blink Step has its own button (key K).</span></div>` +
      `<div class="lo">${slots}</div><div class="awh">Awakening <span>Each stage needs every stage before it. Your skills and upgrades stay as they are.</span></div><div class="trk">${track}</div></div>`;
  }

  function act(a, el) {
    if (a !== 'lo') return false;
    const p = pr(), k = +el.dataset.k, { full, list } = shown();
    if (!p?.setLoadout || !list[k]) return true;
    if (st.sel === null) st.sel = k;
    else if (st.sel === k) st.sel = null;
    else {
      const i = list[st.sel].i, j = list[k].i;
      [full[i], full[j]] = [full[j], full[i]];
      p.setLoadout(full); st.sel = null; ui.syncSkills?.();
    }
    return true;
  }

  return { html, act, reset() { st.sel = null; } };
}
