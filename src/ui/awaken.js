// Skills panel, "Awakening" view (Batch C1): the 5 awakening stages with what each unlocks and what is still missing, and the skill loadout.
// Used by ui/panels.js: html() builds the view, act(a, el) handles its buttons (returns true when handled).
// Nothing here locks an existing skill or fork: awakening only adds the 4th skill slot, Echo Call, Rune Mend and echo slots.
// Batch C2: 5 skills for 4 slots. Open skills that are not in the loadout show in a "Not equipped" row: tap a slot, then a skill there
// (or the other way round) to put it in that slot. Tap 2 slots to swap them.
// Skill pages (build 1 step 3): page 1 = the 3 or 4 slots as before, page 2 = 4 more slots from hero level SKILL_PAGE2_LEVEL (a slot can be empty). Slots of both pages
// swap with each other, a skill from "Not equipped" goes into any slot, "Remove" empties a page-2 slot. Page 1 always keeps 4 skills.
import { AWAKENING, MONSTERS, SKILLS, DEFAULT_LOADOUT, SKILL_POOL, SKILL_STAGE, SKILL_PAGE2_LEVEL, LOADOUT_SIZE } from '../config.js';
import { shownSkills, skillOpen } from '../echoes/rules.js';
import { ico } from './icons.js';

export function createAwaken(game, ui) {
  const st = { sel: null, msg: '' }; // first tap: { pg, i } = a slot (page, index in that page's list) | { spare: id } = a skill not equipped
  const pr = () => game.progress;

  // Page 1: the shown slots (echoes/rules.shownSkills) with their index in the full loadout. Page 2: its 4 slots (null = empty). spare: open skills on no page.
  function shown() {
    const p = pr(), full = (p?.loadout?.() || DEFAULT_LOADOUT).slice(), full2 = (p?.loadout2?.() || Array(LOADOUT_SIZE).fill(null)).slice();
    const stage = p?.stage?.() ?? 0, level = p?.level ?? 1, ids = shownSkills(full, stage, level), open2 = !!p?.page2Open?.();
    return { full, full2, open2, level, list: ids.map(id => ({ id, i: full.indexOf(id) })), list2: full2.map((id, i) => ({ id, i })),
      spare: SKILL_POOL.filter(id => !full.includes(id) && !full2.includes(id) && skillOpen(id, stage, level)) };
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
    const stage = p.stage?.() ?? 0, { list, list2, open2, level, spare } = shown();
    const isSel = (pg, i) => st.sel?.pg === pg && st.sel.i === i;
    const slot = (pg, s, k) => s.id
      ? `<button class="los${isSel(pg, s.i) ? ' sel' : ''}" data-a="lo" data-pg="${pg}" data-i="${s.i}"><i class="n">${k + 1}</i>${ico(SKILLS[s.id]?.icon || 'node', 22)}<span>${SKILLS[s.id]?.name || s.id}</span></button>`
      : `<button class="los empty${isSel(pg, s.i) ? ' sel' : ''}" data-a="lo" data-pg="${pg}" data-i="${s.i}"><i class="n">${k + 1}</i><span>Empty</span></button>`;
    const slots = list.map((s, k) => slot(1, s, k)).join('');
    const slots2 = list2.map((s, k) => slot(2, s, k)).join('');
    const clear = st.sel?.pg === 2 && list2[st.sel.i]?.id ? '<button class="btn mini" data-a="loclear">Remove</button>' : '';
    const spares = spare.map(id => `<button class="los spare${st.sel?.spare === id ? ' sel' : ''}" data-a="lospare" data-id="${id}"><i class="n">-</i>${ico(SKILLS[id].icon || 'node', 22)}<span>${SKILLS[id].name}</span></button>`).join('');
    const track = AWAKENING.map((a, i) => {
      const done = i < stage, cur = i === stage, rq = i > stage ? needs(a, p) : [];
      return `<div class="stg${cur ? ' cur' : done ? ' done' : ''}"><div class="sn">${done ? '&#10003; ' : ''}${a.name}</div>` +
        `<div class="ss">${cur ? 'Current' : done ? 'Reached' : i === stage + 1 ? 'Next' : 'Later'}</div>` +
        unlocks(a, i).map(u => `<div class="su">${u}</div>`).join('') +
        (rq.length ? '<div class="sm">Needs</div>' + rq.map(([t, ok]) => `<div class="sq${ok ? ' ok' : ''}">${ok ? '&#10003;' : '&#9675;'} ${t}</div>`).join('') : '') + '</div>';
    }).join('');
    return `<div class="awbody"><div class="awh">Page 1 <span>Tap a slot, then another to swap${spares ? ', or a skill below to put it in' : ''}. Keys 1-${list.length}. Blink Step has its own button (key K).</span></div>` +
      `<div class="lo">${slots}</div>` +
      (open2 ? `<div class="awh">Page 2 <span>The swap button on the screen (key Tab) shows it. Skills here keep their cooldown and AUTO uses them.</span>${clear}</div><div class="lo">${slots2}</div>`
        : `<div class="awh">Page 2 <span>Opens at level ${SKILL_PAGE2_LEVEL} (you are level ${level}): 4 more skill slots.</span></div>`) +
      (st.msg ? `<div class="awh"><span style="color:var(--bad);margin-left:0">${st.msg}</span></div>` : '') +
      (spares ? `<div class="awh">Not equipped <span>Called echoes stay called without Echo Call.</span></div><div class="lo">${spares}</div>` : '') +
      `<div class="awh">Awakening <span>Each stage needs every stage before it. Your skills and upgrades stay as they are.</span></div><div class="trk">${track}</div></div>`;
  }

  function act(a, el) {
    if (a !== 'lo' && a !== 'lospare' && a !== 'loclear') return false;
    const p = pr(), { full, full2, open2, list, spare } = shown();
    if (!p?.setLoadouts) return true;
    st.msg = '';
    const pages = { 1: full, 2: full2 };
    const commit = () => { if (!p.setLoadouts(full, full2)) st.msg = 'That change is not allowed.'; st.sel = null; ui.syncSkills?.(); };
    if (a === 'loclear') { const s = st.sel; if (s?.pg === 2 && open2 && full2[s.i]) { full2[s.i] = null; commit(); } return true; }
    const slotOk = (pg, i) => pg === 1 ? list.some(x => x.i === i) : open2 && i >= 0 && i < LOADOUT_SIZE;
    const tap = a === 'lo' ? (slotOk(+el.dataset.pg, +el.dataset.i) ? { pg: +el.dataset.pg, i: +el.dataset.i } : null) : (spare.includes(el.dataset.id) ? { spare: el.dataset.id } : null);
    if (!tap) return true;
    const sel = st.sel, same = sel && sel.pg === tap.pg && sel.i === tap.i && sel.spare === tap.spare;
    if (!sel || same) { st.sel = same ? null : tap; return true; }
    if (sel.pg && tap.pg) { // 2 slots (also across pages): swap them
      const x = pages[sel.pg][sel.i]; pages[sel.pg][sel.i] = pages[tap.pg][tap.i]; pages[tap.pg][tap.i] = x;
      if (full.some(k => !k)) { st.msg = 'Page 1 needs 4 skills.'; st.sel = null; return true; }
    } else if (sel.spare && tap.spare) { st.sel = tap; return true; }
    else { const s = sel.pg ? sel : tap; pages[s.pg][s.i] = sel.spare || tap.spare; } // a skill from the "Not equipped" row into the slot
    commit();
    return true;
  }

  return { html, act, reset() { st.sel = null; } };
}
