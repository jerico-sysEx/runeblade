// Runeblade PoC HUD - transparent DOM overlay. See ../../ART.md for the module contract.
import { DEFS, ICONS } from './icons.js';

const RARITY = { common: '#cfd5cf', magic: '#8fd0ff', rare: '#ffd04a', epic: '#c58cff', legendary: '#ff9a3d' };
const SKILLS = [ // id, element colour, rune cost, arc angle (deg from the left, going up) around the attack button
  { id: 'rupture', e: '#ff7a2a', cost: 1, a: 4 },
  { id: 'runeforge', e: '#ffb347', cost: 1, a: 40 },
  { id: 'frenzy', e: '#ff4a3a', cost: 2, a: 76 },
  { id: 'mend', e: '#4cff8a', cost: 2, a: 112 },
];
const MAX_DN = 6, MAX_TOASTS = 3;

const h = (html) => { const t = document.createElement('div'); t.innerHTML = html.trim(); return t.firstElementChild; };
const pipSvg = (i) => `<svg viewBox="0 0 18 22"><defs><linearGradient id="hdp${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff1cf"/><stop offset=".45" stop-color="#f2c14e"/><stop offset="1" stop-color="#b3122e"/></linearGradient><clipPath id="hdc${i}"><rect class="clip" x="0" y="22" width="18" height="22"/></clipPath></defs>
<path d="M9 1 L16 11 L9 21 L2 11Z" fill="#14070a" stroke="#000" stroke-width="2"/><path d="M9 1 L16 11 L9 21 L2 11Z" fill="none" stroke="rgba(242,193,78,.35)"/>
<g clip-path="url(#hdc${i})"><path d="M9 1 L16 11 L9 21 L2 11Z" fill="#e0462a" opacity=".7" style="filter:blur(1.5px)"/><path d="M9 3 L14.2 11 L9 19 L3.8 11Z" fill="url(#hdp${i})"/><path d="M9 4 V18" stroke="#fff" stroke-width=".6" opacity=".6"/></g></svg>`;
const badge = (n, col) => `<div class="badge"><svg viewBox="0 0 26 22"><path d="M13 0 L25 11 L13 22 L1 11Z" fill="#000"/><path d="M13 2 L23 11 L13 20 L3 11Z" fill="${col}"/><path d="M13 2 L23 11 L13 11Z" fill="#fff" opacity=".35"/></svg><span>${n}</span></div>`;

function press(el, down) {
  el.classList.add('hit', 'press');
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); el.classList.add('on'); down(e); });
  const off = () => el.classList.remove('on');
  el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off); el.addEventListener('pointerleave', off);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
}

export function createHud(root, cb = {}) {
  const { onAttack, onSkill, onMove, onButton } = cb;
  if (!document.getElementById('hd-css')) {
    const l = document.createElement('link'); l.id = 'hd-css'; l.rel = 'stylesheet'; l.href = new URL('./hud.css', import.meta.url).href; document.head.appendChild(l);
  }
  const el = h(`<div class="hd">${DEFS}
    <div class="abs lvl stone"><i>LV</i><b>1</b></div>
    <div class="abs hp"><div class="lag"></div><div class="fill"></div><div class="tick"></div></div>
    <div class="abs hpt"><span>0</span><small>/ 0</small></div>
    <div class="abs runes"></div>
    <div class="abs tb"></div>
    <div class="abs boss"><h2></h2><div class="bar"><u></u><i></i><b style="left:25%"></b><b style="left:50%"></b><b style="left:75%"></b></div></div>
    <div class="abs toasts"></div>
    <div class="abs jz hit"></div>
    <div class="abs jb"><div class="abs jk stone disc"></div></div>
    <div class="abs rc"></div>
    <div class="abs dnl" style="inset:0"></div>
  </div>`);
  root.appendChild(el);
  const $ = (s) => el.querySelector(s);

  /* ---- top buttons ---- */
  const tb = $('.tb');
  ['bag', 'echoes', 'stats', 'skills', 'menu'].forEach((k) => {
    const b = h(`<div class="tbn stone disc">${ICONS[k]}</div>`);
    press(b, () => onButton && onButton(k)); tb.appendChild(b);
  });

  /* ---- runes ---- */
  const runesEl = $('.runes'); const pips = [];
  for (let i = 0; i < 5; i++) { const p = h(`<div class="rn">${pipSvg(i)}</div>`); runesEl.appendChild(p); pips.push({ el: p, clip: p.querySelector('.clip'), v: 0 }); }
  function setRunes(n) {
    pips.forEach((p, i) => {
      const f = Math.max(0, Math.min(1, n - i));
      p.clip.setAttribute('y', String(22 * (1 - f)));
      if (f >= 1 && p.v < 1) { p.el.classList.remove('pop'); void p.el.offsetWidth; p.el.classList.add('pop'); }
      p.v = f;
    });
  }
  setRunes(0);

  /* ---- hp ---- */
  const hpEl = $('.hp'), fill = $('.hp .fill'), lag = $('.hp .lag'), hpt = $('.hpt');
  let lastHp = null;
  function setHp(cur, max) {
    const f = max > 0 ? Math.max(0, Math.min(1, cur / max)) : 0;
    fill.style.transform = `scaleX(${f})`;
    if (lastHp === null || f >= lastHp) { lag.style.transition = 'none'; lag.style.transform = `scaleX(${f})`; void lag.offsetWidth; lag.style.transition = ''; }
    else { lag.style.transform = `scaleX(${lastHp})`; void lag.offsetWidth; lag.style.transform = `scaleX(${f})`; hpEl.classList.add('flash'); setTimeout(() => hpEl.classList.remove('flash'), 90); }
    lastHp = f;
    hpt.firstElementChild.textContent = Math.round(cur).toLocaleString('en-US');
    hpt.lastElementChild.textContent = '/ ' + Math.round(max).toLocaleString('en-US');
  }
  setHp(1, 1);

  /* ---- right cluster ---- */
  const rc = $('.rc'); const AX = 276, AY = 258, R = 108;
  const atk = h(`<div class="abs atk stone disc" style="left:${AX - 44}px;top:${AY - 44}px">${ICONS.attack}</div>`);
  press(atk, () => onAttack && onAttack());
  rc.appendChild(atk);
  const lock = h(`<div class="abs lock" style="left:${AX}px;top:${AY - 60}px;display:none">LOCK</div>`);
  rc.appendChild(lock);
  const sk = {};
  const mk = (id, x, y, e, cost, size = 52) => {
    const d = h(`<div class="sk ready" style="left:${x - size / 2}px;top:${y - size / 2}px;width:${size}px;height:${size}px;--e:${e}">
      <div class="glowr"></div><div class="st stone disc"></div><div class="ring"></div><div class="ico">${ICONS[id]}</div><div class="cd"></div><div class="cdl"></div><div class="sec"></div>${cost ? badge(cost, '#f2c14e') : ''}</div>`);
    press(d, () => onSkill && onSkill(id));
    rc.appendChild(d);
    sk[id] = { el: d, sec: d.querySelector('.sec'), anim: null, end: 0, total: 0, secv: '', cost };
  };
  SKILLS.forEach((s) => { const r = s.a * Math.PI / 180; mk(s.id, AX - R * Math.cos(r), AY - R * Math.sin(r), s.e, s.cost); });
  const rup = SKILLS[0], rr = rup.a * Math.PI / 180;
  const rx = AX - R * Math.cos(rr), ry = AY - R * Math.sin(rr);
  mk('blink', rx - 70, ry + 14, '#5fe3f0', 0, 52);       // left of Rupture, 18 px gap
  const auto = h(`<div class="abs auto stone disc on" style="left:${rx - 140}px;top:${ry + 14 - 21}px"><i></i><span>AUTO</span></div>`);
  press(auto, () => { auto.classList.toggle('on'); onButton && onButton('auto', auto.classList.contains('on')); });
  rc.appendChild(auto);

  /* ---- cooldowns: WAAPI sweep on --a, text updated by one 100 ms timer while anything cools ---- */
  let timer = 0;
  function tickSecs() {
    const now = performance.now(); let any = false;
    for (const k in sk) {
      const s = sk[k]; if (!s.end) continue;
      const left = (s.end - now) / 1000;
      if (left <= 0) continue;
      any = true;
      const t = left >= 10 ? String(Math.ceil(left)) : left.toFixed(1);
      if (t !== s.secv) { s.sec.textContent = t; s.secv = t; }
    }
    if (!any && timer) { clearInterval(timer); timer = 0; }
  }
  function setCooldown(id, left, total) {
    const s = sk[id]; if (!s) return;
    const now = performance.now();
    if (left > 0.02 && total > 0) {
      const end = now + left * 1000;
      if (!s.end || Math.abs(end - s.end) > 160) {
        s.anim && s.anim.cancel();
        const from = Math.min(360, (left / total) * 360);
        s.anim = s.el.animate([{ '--a': from + 'deg' }, { '--a': '0deg' }], { duration: left * 1000, easing: 'linear', fill: 'forwards' });
      }
      s.end = end; s.el.classList.add('cool'); s.el.classList.remove('ready');
      if (!timer) timer = setInterval(tickSecs, 100);
      tickSecs();
    } else if (s.end) {
      s.end = 0; s.secv = ''; s.anim && s.anim.cancel(); s.anim = null;
      s.el.classList.remove('cool'); s.el.classList.add('ready', 'flash');
      setTimeout(() => s.el.classList.remove('flash'), 480);
    }
  }
  function setSkillAvailable(id, ok) { sk[id] && sk[id].el.classList.toggle('lack', !ok); }

  /* ---- damage numbers (max MAX_DN alive) ---- */
  const dnl = $('.dnl'); const live = [];
  function damage(x, y, value, kind = 'normal') {
    while (live.length >= MAX_DN) { const o = live.shift(); o.a && o.a.cancel(); o.n.remove(); }
    const k = ['normal', 'crit', 'magic', 'heal', 'miss', 'evade'].includes(kind) ? kind : 'normal';
    let txt = typeof value === 'number' ? Math.round(value).toLocaleString('en-US') : String(value);
    if (k === 'heal') txt = '+' + txt; if (k === 'miss') txt = 'MISS'; if (k === 'evade') txt = 'EVADE';
    const n = h(`<div class="dn n-${k}" style="left:${x}px;top:${y}px">${k === 'crit' ? '<small>CRITICAL</small>' : ''}${txt}</div>`);
    dnl.appendChild(n);
    const dx = (Math.random() - .5) * 30, rise = k === 'crit' ? 52 : 40, T = k === 'crit' ? 1150 : 900;
    const frames = k === 'crit' ? [
      { opacity: 0, transform: 'translate(-50%,-50%) scale(.3)', offset: 0 },
      { opacity: 1, transform: 'translate(-50%,-50%) scale(1.28) rotate(-3deg)', offset: .1 },
      { transform: 'translate(-48%,-51%) scale(1.08) rotate(2deg)', offset: .16 },
      { transform: 'translate(-52%,-50%) scale(1.14) rotate(-1deg)', offset: .22 },
      { transform: `translate(calc(-50% + ${dx * .3}px),calc(-50% - 8px)) scale(1)`, offset: .32 },
      { opacity: 1, offset: .7 },
      { opacity: 0, transform: `translate(calc(-50% + ${dx}px),calc(-50% - ${rise}px)) scale(.92)`, offset: 1 }]
      : [{ opacity: 0, transform: 'translate(-50%,-50%) scale(.4)', offset: 0 },
        { opacity: 1, transform: 'translate(-50%,-60%) scale(1.18)', offset: .14 },
        { transform: `translate(calc(-50% + ${dx * .3}px),calc(-50% - 14px)) scale(1)`, offset: .28 },
        { opacity: 1, offset: .65 },
        { opacity: 0, transform: `translate(calc(-50% + ${dx}px),calc(-50% - ${rise}px)) scale(.95)`, offset: 1 }];
    const o = { n, a: n.animate(frames, { duration: T, easing: 'ease-out', fill: 'forwards' }) };
    live.push(o);
    o.a.onfinish = () => { n.remove(); const i = live.indexOf(o); if (i >= 0) live.splice(i, 1); };
  }

  /* ---- toasts ---- */
  const toasts = $('.toasts');
  function toast(text, rarity = 'common') {
    const c = RARITY[rarity] || RARITY.common;
    while (toasts.children.length >= MAX_TOASTS) toasts.firstElementChild.remove();
    const t = h(`<div class="toast ${rarity}" style="--c:${c}"><div class="tg"></div><span></span><div class="sheen"></div></div>`);
    t.querySelector('span').textContent = text;
    toasts.appendChild(t);
    t.animate([{ opacity: 0, transform: 'translateX(-40px)' }, { opacity: 1, transform: 'translateX(4px)', offset: .7 }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'ease-out' });
    if (rarity === 'legendary' || rarity === 'epic') t.querySelector('.sheen').animate([{ transform: 'translateX(-100%)' }, { transform: 'translateX(100%)' }], { duration: 1100, delay: 250, iterations: 2 });
    setTimeout(() => { const a = t.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateX(-20px)' }], { duration: 300, fill: 'forwards' }); a.onfinish = () => t.remove(); }, rarity === 'legendary' ? 4200 : 2800);
  }

  /* ---- boss ---- */
  const boss = $('.boss'), bi = $('.boss .bar i'), bu = $('.boss .bar u'); let lastB = 1;
  function setBoss(name, pct) {
    const f = Math.max(0, Math.min(1, pct > 1 ? pct / 100 : pct));
    $('.boss h2').textContent = name; boss.classList.add('show');
    bi.style.transform = `scaleX(${f})`;
    if (f >= lastB) { bu.style.transition = 'none'; bu.style.transform = `scaleX(${f})`; void bu.offsetWidth; bu.style.transition = ''; } else bu.style.transform = `scaleX(${f})`;
    lastB = f;
  }
  function hideBoss() { boss.classList.remove('show'); }

  /* ---- joystick: pointer events (touch + mouse); the zone is bigger than the base ---- */
  const jz = $('.jz'), jb = $('.jb'), jk = $('.jk'); let jid = null;
  const JR = 46;
  function jmove(e) {
    const r = jb.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let dx = e.clientX - cx, dy = e.clientY - cy; const d = Math.hypot(dx, dy);
    if (d > JR) { dx = dx / d * JR; dy = dy / d * JR; }
    jk.style.transform = `translate(${dx}px,${dy}px)`;
    const m = d < 8 ? 0 : 1; // small dead zone
    onMove && onMove(m ? dx / JR : 0, m ? dy / JR : 0);
  }
  jz.addEventListener('pointerdown', (e) => { if (jid !== null) return; e.preventDefault(); jid = e.pointerId; jz.setPointerCapture(jid); jmove(e); });
  jz.addEventListener('pointermove', (e) => { if (e.pointerId === jid) jmove(e); });
  const jend = (e) => { if (e.pointerId !== jid) return; jid = null; jk.style.transform = ''; onMove && onMove(0, 0); };
  jz.addEventListener('pointerup', jend); jz.addEventListener('pointercancel', jend);

  return {
    el, setHp, setRunes, setCooldown, setSkillAvailable, damage, toast, setBoss, hideBoss,
    setLevel: (n) => { $('.lvl b').textContent = n; },
    setLock: (on) => { lock.style.display = on ? '' : 'none'; },
    destroy: () => { el.remove(); clearInterval(timer); },
  };
}
