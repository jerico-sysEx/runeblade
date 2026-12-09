// Bag panel (Batch B): 8 equipped slots, 30-slot bag, item details with compare and before -> after stats,
// equip / unequip / lock / salvage, bulk salvage of unlocked Common + Uncommon, sorting, Rune Shard balance.
// Used by ui/panels.js: html() builds the panel, act(a, el) handles its buttons (returns true when handled).
import { SLOTS, ITEM_RULES as IR, LOOT_TABLES, MONSTERS } from '../config.js';
import { derive } from '../stats.js';
import { gearMods, salvageValue, itemName, itemColor, rarityLabel, affixText, SLOT_KEYS } from '../items.js';
import { ico } from './icons.js';

const SORTS = [['rarity', 'rarity'], ['slot', 'slot'], ['level', 'level']]; // the button shows the sort it applies next
// key, label, decimals, unit (before -> after rows)
const ROWS = [['atk', 'ATK', 0, ''], ['aps', 'Attack speed', 2, '/s'], ['critChance', 'Crit chance', 1, '%'], ['critDmg', 'Crit damage', 0, '%'],
  ['maxHp', 'Max HP', 0, ''], ['dmgReduction', 'Defense', 1, '%'], ['moveSpeed', 'Move speed', 1, '%'], ['magic', 'Magic power', 1, '%'],
  ['lifesteal', 'Lifesteal', 1, '%'], ['healPower', 'Heal power', 1, '%']];
const fmt = (v, d) => (Math.round(v * 10 ** d) / 10 ** d).toFixed(d);
const bossOf = key => { const b = Object.keys(LOOT_TABLES).find(k => LOOT_TABLES[k].unique === key); return MONSTERS[b]?.name || ''; };
const LOW = ['common', 'uncommon'];

export function createBag(game) {
  const st = { sel: null, sort: 0, bulk: false, msg: '' }; // sel: { eq: slot } | { id }
  const pr = () => game.progress;

  function cell(it, attrs, sel) {
    if (!it) return '';
    return `<button class="cell${it.unique ? ' uq' : ''}${sel ? ' sel' : ''}" style="--rc:${itemColor(it)}" ${attrs} aria-label="${itemName(it)}">` +
      `${ico(it.slot, 26)}<i class="lv">${it.ilvl}</i>${it.locked ? `<i class="lk">${ico('lock', 12)}</i>` : ''}${it.isNew ? '<span class="nw"></span>' : ''}</button>`;
  }

  // Stat rows before -> after for a gear change (no combat buffs, as in the Stats panel).
  function changes(after) {
    const p = pr(), a = derive(p.alloc, p.level, gearMods(p.equipped())), b = derive(p.alloc, p.level, gearMods(after));
    const rows = ROWS.filter(([k, , d]) => fmt(b[k], d) !== fmt(a[k], d)).map(([k, l, d, u]) => {
      const x = +fmt(b[k], d) - +fmt(a[k], d); // the change between the shown (rounded) values
      return `<div class="crow"><span class="k">${l}</span><span>${fmt(a[k], d)}${u}</span><span class="ar">&rarr;</span><b class="${x > 0 ? 'up' : 'dn'}">${fmt(b[k], d)}${u}</b><em class="${x > 0 ? 'up' : 'dn'}">${x > 0 ? '+' : ''}${fmt(x, d)}</em></div>`;
    });
    return rows.length ? rows.join('') : '<div class="crow none">No stat change</div>';
  }

  function card(it) {
    const sub = it.unique ? `Unique ${SLOTS[it.slot].name} &middot; ${bossOf(it.unique)}` : `${rarityLabel(it)} ${SLOTS[it.slot].name}`;
    return `<div class="iname" style="color:${itemColor(it)}">${itemName(it)}</div><div class="isub">${sub} &middot; Item level ${it.ilvl}</div>` +
      `<div class="iline main">${affixText(it.main)}</div>${it.subs.map(a => `<div class="iline">${affixText(a)}</div>`).join('')}`;
  }

  function detail() {
    const p = pr(), eq = p.equipped();
    if (st.sel?.eq) {
      const it = eq[st.sel.eq];
      if (!it) return `<div class="hint"><b>${SLOTS[st.sel.eq].name}</b><br>Empty. Tap an item in the bag to see it, then Equip.</div>`;
      return `<div class="dscroll">${card(it)}<div class="cmp-h">If you take it off</div>${changes({ ...eq, [it.slot]: null })}</div>` +
        `<div class="dact"><button class="btn" data-a="unequip"${p.bagFull() ? ' disabled' : ''}>Unequip</button>` +
        `<button class="btn" data-a="lock">${it.locked ? 'Unlock' : 'Lock'}</button></div>` + (p.bagFull() ? '<div class="dmsg">Bag full: make room to unequip.</div>' : '');
    }
    const it = st.sel && p.bag().find(q => q.id === st.sel.id);
    if (it) {
      const cur = eq[it.slot];
      return `<div class="dscroll">${card(it)}<div class="cmp-h">Equipped: ${cur ? `<span style="color:${itemColor(cur)}">${itemName(cur)}</span> &middot; ${affixText(cur.main)}` : 'slot empty'}</div>${changes({ ...eq, [it.slot]: it })}</div>` +
        `<div class="dact"><button class="btn pri" data-a="equip">Equip</button><button class="btn" data-a="lock">${it.locked ? 'Unlock' : 'Lock'}</button>` +
        `<button class="btn warn" data-a="salv"${it.locked ? ' disabled' : ''}>Salvage +${salvageValue(it)}${ico('shard', 12)}</button></div>` +
        (it.locked ? '<div class="dmsg">Locked: unlock to salvage.</div>' : '');
    }
    const low = p.bag().filter(q => LOW.includes(q.rarity) && !q.unique && !q.locked), gain = low.reduce((a, q) => a + salvageValue(q), 0);
    return `<div class="hint">Tap an item to see it and compare.<br>Walk over loot to pick it up.${p.bagFull() ? '<br><span class="bad">Bag full: new loot waits on the ground.</span>' : ''}</div>` +
      `<div class="enh">${ico('shard', 16)}<span><b>Enhancement</b> uses Rune Shards. Not unlocked yet.</span></div>` +
      (st.bulk ? `<div class="sure2">Salvage ${low.length} unlocked Common and Uncommon items for +${gain} Rune Shards?<div class="dact"><button class="btn" data-a="bulkno">Keep</button><button class="btn pri" data-a="bulkyes">Salvage</button></div></div>`
        : `<div class="dact"><button class="btn warn" data-a="bulk"${low.length ? '' : ' disabled'}>Salvage Common + Uncommon (${low.length})</button></div>`) +
      (st.msg ? `<div class="dmsg">${st.msg}</div>` : '');
  }

  function html() {
    const p = pr(); if (!p?.bag) return '<div class="pan"><div class="ph"><h2>BAG</h2><span class="sp"></span><button class="btn" data-a="close">Close</button></div><div class="empty">Progress is not loaded.</div></div>';
    const eq = p.equipped(), bag = p.bag();
    const eqh = SLOT_KEYS.map(s => eq[s] ? cell(eq[s], `data-a="seleq" data-s="${s}"`, st.sel?.eq === s)
      : `<button class="cell empty${st.sel?.eq === s ? ' sel' : ''}" data-a="seleq" data-s="${s}" aria-label="${SLOTS[s].name} empty">${ico(s, 24)}</button>`).join('');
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
