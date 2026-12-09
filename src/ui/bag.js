// Bag panel (Batch B): 8 equipped slots, 30-slot bag, item details with compare and before -> after stats,
// equip / unequip / lock / salvage, bulk salvage of unlocked Common + Uncommon, sorting, Rune Shard balance.
// Batch C2: Rune Shard Enhancement per equipped slot (tap a slot: cost, main stat before -> after, Enhance), "+N" on the slot cells,
// unique passive lines, Mythic items.
// Batch C3: roll quality bar on each rolled stat, per-stat compare (+/-) with the equipped item, Enhancement milestones and +15 slot mastery.
// Used by ui/panels.js: html() builds the panel, act(a, el) handles its buttons (returns true when handled).
import { SLOTS, ITEM_RULES as IR, LOOT_TABLES, MONSTERS, ENHANCE, AFFIXES } from '../config.js';
import { derive } from '../stats.js';
import { gearMods, salvageValue, itemName, itemColor, rarityLabel, affixText, SLOT_KEYS, enhanceCost, enhancedMain, passiveOf, rollQuality, nextMilestone, milestoneMult } from '../items.js';
import { ico } from './icons.js';

const SORTS = [['rarity', 'rarity'], ['slot', 'slot'], ['level', 'level']]; // the button shows the sort it applies next
// key, label, decimals, unit (before -> after rows)
const ROWS = [['atk', 'ATK', 0, ''], ['matk', 'MATK', 0, ''], ['aps', 'Attack speed', 2, '/s'], ['critChance', 'Crit chance', 1, '%'], ['critDmg', 'Crit damage', 0, '%'],
  ['maxHp', 'Max HP', 0, ''], ['dmgReduction', 'Defense', 1, '%'], ['hit', 'Accuracy', 1, '%'], ['flee', 'Evasion', 1, '%'], ['moveSpeed', 'Move speed', 1, '%'],
  ['lifesteal', 'Lifesteal', 1, '%'], ['healPower', 'Heal power', 1, '%'], ['echoPower', 'Echo power', 1, '%'], ['cdr', 'Cooldown reduction', 1, '%'], ['physSkill', 'Phys. skill dmg', 1, '%']];
// +15 slot mastery text (ENHANCE.mastery; atkPct and aps in percent points like the item lines)
const MASTERY_LABEL = { atkPct: 'Attack', magic: 'Magic power', dmgReduction: 'Defense', hpPct: 'Max HP', aps: 'Attack speed', flee: 'Evasion', critChance: 'Crit chance', critDmg: 'Crit damage' };
const masteryText = slot => Object.entries(ENHANCE.mastery[slot] || {}).map(([k, v]) => `+${v}% ${MASTERY_LABEL[k] || k}`).join(', ');
const fmt = (v, d) => (Math.round(v * 10 ** d) / 10 ** d).toFixed(d);
const bossOf = key => { const b = Object.keys(LOOT_TABLES).find(k => LOOT_TABLES[k].unique === key); return MONSTERS[b]?.name || ''; };
const LOW = ['common', 'uncommon'];

export function createBag(game) {
  const st = { sel: null, sort: 0, bulk: false, msg: '' }; // sel: { eq: slot } | { id }
  const pr = () => game.progress;

  const enhTag = n => (n > 0 ? `<i class="enl">+${n}</i>` : ''); // slot enhancement level on an equipped cell
  function cell(it, attrs, sel, enh = 0) {
    if (!it) return '';
    return `<button class="cell${it.unique ? ' uq' : ''}${sel ? ' sel' : ''}" style="--rc:${itemColor(it)}" ${attrs} aria-label="${itemName(it)}">` +
      `${ico(it.slot, 26)}<i class="lv">${it.ilvl}</i>${it.locked ? `<i class="lk">${ico('lock', 12)}</i>` : ''}${it.isNew ? '<span class="nw"></span>' : ''}${enhTag(enh)}</button>`;
  }

  // Stat rows before -> after for a gear change (no combat buffs, as in the Stats panel).
  function changes(after) {
    const p = pr(), en = p.enhanceLevels?.(), sg = p.stage?.() ?? 0, a = derive(p.alloc, p.level, gearMods(p.equipped(), en), sg), b = derive(p.alloc, p.level, gearMods(after, en), sg);
    const rows = ROWS.filter(([k, , d]) => fmt(b[k], d) !== fmt(a[k], d)).map(([k, l, d, u]) => {
      const x = +fmt(b[k], d) - +fmt(a[k], d); // the change between the shown (rounded) values
      return `<div class="crow"><span class="k">${l}</span><span>${fmt(a[k], d)}${u}</span><span class="ar">&rarr;</span><b class="${x > 0 ? 'up' : 'dn'}">${fmt(b[k], d)}${u}</b><em class="${x > 0 ? 'up' : 'dn'}">${x > 0 ? '+' : ''}${fmt(x, d)}</em></div>`;
    });
    return rows.length ? rows.join('') : '<div class="crow none">No stat change</div>';
  }

  // Roll quality of a rolled stat: a small bar and the percent (uniques have fixed values: none).
  const rq = (it, a) => { const q = rollQuality(it, a); return q == null ? '' : `<span class="rq" title="roll quality"><i style="--q:${Math.round(q * 100)}%"></i></span><span class="rqn">${Math.round(q * 100)}%</span>`; };
  // Per-stat compare with the equipped item cmp (same key on cmp, main + secondary, item values): "+x" / "-x".
  const total = (x, k) => (x ? [x.main, ...x.subs].filter(a => a.k === k).reduce((s, a) => s + a.v, 0) : 0);
  const cv = (it, a, cmp) => { if (!cmp) return ''; const d = Math.round((total(it, a.k) - total(cmp, a.k)) * 10) / 10; return d ? `<span class="cv ${d > 0 ? 'up' : 'dn'}">${d > 0 ? '+' : ''}${d}</span>` : ''; };
  // enh = the slot's enhancement level: the main line shows the value with it (the item's own value in brackets); secondary lines with the milestone factor.
  // cmp = the equipped item of that slot (bag items): each line shows the change, and stats only on cmp show as lost.
  function card(it, enh = 0, cmp = null) {
    const sub = it.unique ? `Unique ${SLOTS[it.slot].name} &middot; ${bossOf(it.unique)}` : `${rarityLabel(it)} ${SLOTS[it.slot].name}`;
    const ps = passiveOf(it), ms = milestoneMult(enh);
    const main = enh > 0 ? `${affixText({ k: it.main.k, v: enhancedMain(it, enh) })} <span class="env">(+${enh} slot &middot; item ${it.main.v}${AFFIXES[it.main.k].unit})</span>` : affixText(it.main);
    const subLine = a => (ms > 1 ? `${affixText({ k: a.k, v: Math.round(a.v * ms * 10) / 10 })} <span class="env">(x${ms})</span>` : affixText(a));
    const lost = cmp ? [cmp.main, ...cmp.subs].filter(a => !total(it, a.k)).map(a => `<div class="iline lost">-${a.v}${AFFIXES[a.k].unit} ${AFFIXES[a.k].label}</div>`).join('') : '';
    return `<div class="iname" style="color:${itemColor(it)}">${itemName(it)}</div><div class="isub">${sub} &middot; Item level ${it.ilvl}</div>` +
      `<div class="iline main">${main}${rq(it, it.main)}${cv(it, it.main, cmp)}</div>${it.subs.map(a => `<div class="iline">${subLine(a)}${rq(it, a)}${cv(it, a, cmp)}</div>`).join('')}${lost}` +
      (ps ? `<div class="iline psv" style="color:${IR.uniqueColor}"><b>${ps.name}:</b> ${ps.text}</div>` : '');
  }

  // Enhancement block of an equipped slot (the level stays with the slot when the item changes). The Enhance button is in the
  // fixed action row (enhBtn), not in the scrolling part, so it is always in view on a short screen.
  function enhBtn(slot) {
    const p = pr(), lv = p.enhanceLevel?.(slot) ?? 0, cost = enhanceCost(lv + 1);
    return lv >= ENHANCE.max ? '' : `<button class="btn pri enhbtn" data-a="enh" aria-label="Enhance to +${lv + 1} for ${cost} Rune Shards"${p.shards < cost ? ' disabled' : ''}>Enhance ${cost}${ico('shard', 12)}</button>`;
  }
  function enhBlock(slot, it) {
    const p = pr(), lv = p.enhanceLevel?.(slot) ?? 0, max = lv >= ENHANCE.max, cost = enhanceCost(lv + 1), short = p.shards < cost;
    const pct = n => Math.round(n * ENHANCE.perLevel * 100);
    const eff = it ? `${affixText({ k: it.main.k, v: enhancedMain(it, lv) })} &rarr; <b class="up">${affixText({ k: it.main.k, v: enhancedMain(it, lv + 1) })}</b>`
      : `Main stat +${pct(lv)}% &rarr; <b class="up">+${pct(lv + 1)}%</b> (any item in this slot)`;
    // C3 milestones: secondary stats x1.04 / 1.08 / 1.12 at +5 / +10 / +15; +15 adds the slot mastery
    const nm = nextMilestone(lv), ms = milestoneMult(lv);
    const mile = `<br>${ms > 1 ? `Secondary stats x${ms}${lv >= ENHANCE.max ? ` &middot; Mastery: ${masteryText(slot)}` : ''}. ` : ''}` +
      (nm ? `At +${nm.level}: secondary stats x${nm.mult}${nm.mastery ? ` and Mastery: ${masteryText(slot)}` : ''}.` : '');
    return `<div class="enhb"><div class="enh">${ico('shard', 16)}<span><b>Enhance ${SLOTS[slot].name} +${lv}</b>${max ? ' &middot; max level' : ` &rarr; +${lv + 1}`}` +
      `<br>${max ? `Main stat +${pct(lv)}%.` : `${eff}<br>Cost ${cost} Rune Shards (you have ${p.shards}). Never fails; stays with the slot.`}${mile}</span></div>` +
      (!max && short ? `<div class="dmsg">Need ${cost - p.shards} more Rune Shards: salvage items you do not use.</div>` : '') + '</div>';
  }

  function detail() {
    const p = pr(), eq = p.equipped();
    if (st.sel?.eq) {
      const it = eq[st.sel.eq];
      if (!it) return `<div class="dscroll"><div class="hint"><b>${SLOTS[st.sel.eq].name}</b><br>Empty. Tap an item in the bag to see it, then Equip.</div>${enhBlock(st.sel.eq, null)}</div>` + `<div class="dact">${enhBtn(st.sel.eq)}</div>` + (st.msg ? `<div class="dmsg">${st.msg}</div>` : '');
      return `<div class="dscroll">${card(it, p.enhanceLevel?.(it.slot) ?? 0)}${enhBlock(it.slot, it)}<div class="cmp-h">If you take it off</div>${changes({ ...eq, [it.slot]: null })}</div>` +
        `<div class="dact">${enhBtn(it.slot)}<button class="btn" data-a="unequip"${p.bagFull() ? ' disabled' : ''}>Unequip</button>` +
        `<button class="btn" data-a="lock">${it.locked ? 'Unlock' : 'Lock'}</button></div>` + (p.bagFull() ? '<div class="dmsg">Bag full: make room to unequip.</div>' : '') + (st.msg ? `<div class="dmsg">${st.msg}</div>` : '');
    }
    const it = st.sel && p.bag().find(q => q.id === st.sel.id);
    if (it) {
      const cur = eq[it.slot];
      return `<div class="dscroll">${card(it, 0, cur)}<div class="cmp-h">Equipped: ${cur ? `<span style="color:${itemColor(cur)}">${itemName(cur)}</span> &middot; ${affixText(cur.main)}` : 'slot empty'}</div>${changes({ ...eq, [it.slot]: it })}</div>` +
        `<div class="dact"><button class="btn pri" data-a="equip">Equip</button><button class="btn" data-a="lock">${it.locked ? 'Unlock' : 'Lock'}</button>` +
        `<button class="btn warn" data-a="salv"${it.locked ? ' disabled' : ''}>Salvage +${salvageValue(it)}${ico('shard', 12)}</button></div>` +
        (it.locked ? '<div class="dmsg">Locked: unlock to salvage.</div>' : '');
    }
    const low = p.bag().filter(q => LOW.includes(q.rarity) && !q.unique && !q.locked), gain = low.reduce((a, q) => a + salvageValue(q), 0);
    return `<div class="hint">Tap an item to see it and compare.<br>Walk over loot to pick it up.${p.bagFull() ? '<br><span class="bad">Bag full: new loot waits on the ground.</span>' : ''}</div>` +
      `<div class="enh">${ico('shard', 16)}<span><b>Enhancement</b>: tap an equipped slot to enhance it with Rune Shards (+${ENHANCE.max} max). It never fails and stays with the slot.</span></div>` +
      (st.bulk ? `<div class="sure2">Salvage ${low.length} unlocked Common and Uncommon items for +${gain} Rune Shards?<div class="dact"><button class="btn" data-a="bulkno">Keep</button><button class="btn pri" data-a="bulkyes">Salvage</button></div></div>`
        : `<div class="dact"><button class="btn warn" data-a="bulk"${low.length ? '' : ' disabled'}>Salvage Common + Uncommon (${low.length})</button></div>`) +
      (st.msg ? `<div class="dmsg">${st.msg}</div>` : '');
  }

  function html() {
    const p = pr(); if (!p?.bag) return '<div class="pan"><div class="ph"><h2>BAG</h2><span class="sp"></span><button class="btn" data-a="close">Close</button></div><div class="empty">Progress is not loaded.</div></div>';
    const eq = p.equipped(), bag = p.bag();
    const enl = s => p.enhanceLevel?.(s) ?? 0;
    const eqh = SLOT_KEYS.map(s => eq[s] ? cell(eq[s], `data-a="seleq" data-s="${s}"`, st.sel?.eq === s, enl(s))
      : `<button class="cell empty${st.sel?.eq === s ? ' sel' : ''}" data-a="seleq" data-s="${s}" aria-label="${SLOTS[s].name} empty">${ico(s, 24)}${enhTag(enl(s))}</button>`).join('');
    let bh = bag.map(it => cell(it, `data-a="sel" data-id="${it.id}"`, st.sel?.id === it.id)).join('');
    for (let i = bag.length; i < IR.bagSize; i++) bh += '<div class="cell free"></div>';
    return `<div class="pan bag-root"><div class="ph"><h2>BAG</h2><span class="chip shards">${ico('shard', 14)}<b>${p.shards}</b> Rune Shards</span>` +
      `<span class="chip${p.bagFull() ? ' full' : ''}"><b>${bag.length}</b>/${IR.bagSize}</span><span class="sp"></span>` +
      `<button class="btn" data-a="sort">Sort by ${SORTS[st.sort][1]}</button><button class="btn" data-a="close">Close</button></div>` +
      `<div class="bbody"><div class="eqc"><div class="bh">Equipped</div><div class="eqg">${eqh}</div></div>` +
      `<div class="bagc"><div class="bh">Bag</div><div class="bagg">${bh}</div></div><div class="bdet">${detail()}</div></div></div>`;
  }

  function act(a, el) {
    const p = pr(); st.msg = '';
    if (a === 'sel') { st.sel = st.sel?.id === el.dataset.id ? null : { id: el.dataset.id }; st.bulk = false; } // tap again = deselect
    else if (a === 'seleq') { st.sel = st.sel?.eq === el.dataset.s ? null : { eq: el.dataset.s }; st.bulk = false; }
    else if (a === 'equip') { const id = st.sel?.id, it = p.bag().find(q => q.id === id); if (it && p.equip(id)) st.sel = { eq: it.slot }; }
    else if (a === 'unequip') { const s = st.sel?.eq, it = p.equipped()[s]; if (it && p.unequip(s)) st.sel = { id: it.id }; }
    else if (a === 'lock') { const id = st.sel?.id || p.equipped()[st.sel?.eq]?.id; if (id) p.toggleLock(id); }
    else if (a === 'salv') { const n = p.salvage(st.sel?.id); if (n) { st.sel = null; st.msg = `Salvaged: +${n} Rune Shards.`; } }
    else if (a === 'enh') { const s = st.sel?.eq, r = s && p.enhance?.(s); if (r?.ok) { st.msg = `${SLOTS[s].name} is now +${r.level} (-${r.cost} Rune Shards).`; game.audio?.play?.('levelUp'); } else if (r) st.msg = r.error; }
    else if (a === 'bulk') st.bulk = true;
    else if (a === 'bulkno') st.bulk = false;
    else if (a === 'bulkyes') {
      const ids = p.bag().filter(q => LOW.includes(q.rarity) && !q.unique && !q.locked).map(q => q.id), n = p.salvage(ids);
      st.bulk = false; st.sel = null; st.msg = n ? `Salvaged ${ids.length} items: +${n} Rune Shards.` : '';
    }
    else if (a === 'sort') { p.sortBag(SORTS[st.sort][0]); st.sort = (st.sort + 1) % SORTS.length; }
    else return false;
    return true;
  }

  return { html, act, open() { st.sel = null; st.bulk = false; st.msg = ''; }, close() { pr()?.markSeen?.(); } };
}
