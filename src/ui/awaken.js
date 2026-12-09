// Skills panel, "Awakening" view (Batch C1): the 5 awakening stages with what each unlocks and what is still missing, and the skill loadout.
// Used by ui/panels.js: html() builds the view, act(a, el) handles its buttons (returns true when handled).
// Nothing here locks an existing skill or fork: awakening only adds the 4th skill slot, Echo Call, Rune Mend and echo slots.
// Batch C2: 5 skills for 4 slots. Open skills that are not in the loadout show in a "Not equipped" row: tap a slot, then a skill there
// (or the other way round) to put it in that slot. Tap 2 slots to swap them.
import { AWAKENING, MONSTERS, SKILLS, DEFAULT_LOADOUT, SKILL_POOL, SKILL_STAGE } from '../config.js';
import { shownSkills, skillOpen } from '../echoes/rules.js';
import { ico } from './icons.js';

const ICON = { runeforge: 'forge', frenzy: 'frenzy', rupture: 'rupture', echoCall: 'echoCall', runeMend: 'runeMend' };

export function createAwaken(game, ui) {
  const st = { sel: null }; // first tap: { k } = a slot (index in the shown list) | { spare: id } = a skill not equipped
  const pr = () => game.progress;

  // Skills on the shown slots (echoes/rules.shownSkills) with their index in the full loadout, and the open skills not in the loadout.
  function shown() {
    const p = pr(), full = (p?.loadout?.() || DEFAULT_LOADOUT).slice(), stage = p?.stage?.() ?? 0, ids = shownSkills(full, stage);
    return { full, list: ids.map(id => ({ id, i: full.indexOf(id) })), spare: SKILL_POOL.filter(id => !full.includes(id) && skillOpen(id, stage)) };
  }

  const unlocks = (a, i) => {
    const prev = AWAKENING[i - 1], out = [];
    if (!prev) out.push(`${a.slots} skill slots`, 'Blink Step on its own button');
    else if (a.slots > prev.slots) out.push(`${a.slots}th skill slot`);
    for (const id of SKILL_POOL) if (SKILL_STAGE[id] === i) out.push(`${SKILLS[id].name} skill`);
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
    const stage = p.stage?.() ?? 0, { list, spare } = shown();
    const slots = list.map((s, k) => {
      const nm = SKILLS[s.id]?.name || s.id;
      return `<button class="los${st.sel?.k === k ? ' sel' : ''}" data-a="lo" data-k="${k}"><i class="n">${k + 1}</i>${ico(ICON[s.id] || 'node', 22)}<span>${nm}</span></button>`;
    }).join('');
    const spares = spare.map(id => `<button class="los spare${st.sel?.spare === id ? ' sel' : ''}" data-a="lospare" data-id="${id}"><i class="n">-</i>${ico(ICON[id] || 'node', 22)}<span>${SKILLS[id].name}</span></button>`).join('');
    const track = AWAKENING.map((a, i) => {
      const done = i < stage, cur = i === stage, rq = i > stage ? needs(a, p) : [];
      return `<div class="stg${cur ? ' cur' : done ? ' done' : ''}"><div class="sn">${done ? '&#10003; ' : ''}${a.name}</div>` +
        `<div class="ss">${cur ? 'Current' : done ? 'Reached' : i === stage + 1 ? 'Next' : 'Later'}</div>` +
        unlocks(a, i).map(u => `<div class="su">${u}</div>`).join('') +
        (rq.length ? '<div class="sm">Needs</div>' + rq.map(([t, ok]) => `<div class="sq${ok ? ' ok' : ''}">${ok ? '&#10003;' : '&#9675;'} ${t}</div>`).join('') : '') + '</div>';
    }).join('');
    return `<div class="awbody"><div class="awh">Loadout <span>Tap a slot, then another to swap${spares ? ', or a skill below to put it in' : ''}. Keys 1-${list.length}. Blink Step has its own button (key K).</span></div>` +
      `<div class="lo">${slots}</div>` + (spares ? `<div class="awh">Not equipped <span>Called echoes stay called without Echo Call.</span></div><div class="lo">${spares}</div>` : '') +
      `<div class="awh">Awakening <span>Each stage needs every stage before it. Your skills and upgrades stay as they are.</span></div><div class="trk">${track}</div></div>`;
  }

  function act(a, el) {
    if (a !== 'lo' && a !== 'lospare') return false;
    const p = pr(), { full, list, spare } = shown();
    if (!p?.setLoadout) return true;
    const tap = a === 'lo' ? (list[+el.dataset.k] ? { k: +el.dataset.k } : null) : (spare.includes(el.dataset.id) ? { spare: el.dataset.id } : null);
    if (!tap) return true;
    const sel = st.sel, same = sel && (sel.k === tap.k && sel.spare === tap.spare);
    if (!sel || same) { st.sel = same ? null : tap; return true; }
    if (sel.k != null && tap.k != null) { const i = list[sel.k].i, j = list[tap.k].i; [full[i], full[j]] = [full[j], full[i]]; } // swap 2 slots
    else if (sel.spare && tap.spare) { st.sel = tap; return true; }
    else full[list[sel.k ?? tap.k].i] = sel.spare || tap.spare; // a skill from the "Not equipped" row into the slot
    p.setLoadout(full); st.sel = null; ui.syncSkills?.();
    return true;
  }

  return { html, act, reset() { st.sel = null; } };
}
