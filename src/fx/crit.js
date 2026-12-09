// Shared damage numbers for Runeblade (original design: "Rune Shatter").
// Normal hit: small white number that drifts up and fades.
// Crit: a cracked diamond rune plate in the hero's rune color pops in behind a large white-gold number,
// then breaks into 6 shards that fly out while the number rises and fades. Bigger crits = bigger plate.
// Usage: showHit(layer, x, y, value); showCrit(layer, x, y, value, { rune: '#4aa8ff' })
// layer = a position:relative element over the canvas; x, y = pixels inside it.

const CSS = `
.dmg{position:absolute;pointer-events:none;transform:translate(-50%,-50%);font:900 18px/1 system-ui,sans-serif;color:#fff;
 text-shadow:0 0 2px #000,0 2px 0 #000,0 -1px 0 #000,1px 0 0 #000,-1px 0 0 #000;animation:dmgUp .8s ease-out forwards;white-space:nowrap}
.dmg.miss{color:#c3cbd6;font-size:15px;letter-spacing:1px}.dmg.evade{color:#6fe3ff;font-size:16px;letter-spacing:1px}.dmg.heal{color:#5cf08a;font-size:15px}
@keyframes dmgUp{0%{opacity:0;transform:translate(-50%,-30%) scale(.7)}15%{opacity:1;transform:translate(-50%,-60%) scale(1.1)}100%{opacity:0;transform:translate(-50%,-220%) scale(1)}}
.crit{position:absolute;pointer-events:none;width:0;height:0;animation:critRise 1.1s ease-out forwards}
@keyframes critRise{0%,55%{transform:translateY(0)}100%{transform:translateY(-34px)}}
.crit .plate{position:absolute;left:0;top:0;width:var(--s);height:var(--s);transform:translate(-50%,-50%) rotate(45deg) scale(0);
 animation:platePop 1.1s cubic-bezier(.2,1.6,.4,1) forwards}
.crit .plate svg{width:100%;height:100%;overflow:visible;filter:drop-shadow(0 0 6px var(--rune)) drop-shadow(0 0 14px var(--rune))}
@keyframes platePop{0%{transform:translate(-50%,-50%) rotate(45deg) scale(0)}18%{transform:translate(-50%,-50%) rotate(45deg) scale(1.08)}
 30%,42%{transform:translate(-50%,-50%) rotate(45deg) scale(1);opacity:1}48%{opacity:0}100%{opacity:0;transform:translate(-50%,-50%) rotate(45deg) scale(1)}}
.crit .shard{position:absolute;left:0;top:0;width:calc(var(--s)*.32);height:calc(var(--s)*.32);background:var(--rune);opacity:0;
 clip-path:polygon(50% 0,100% 60%,35% 100%,0 45%);box-shadow:0 0 8px var(--rune);animation:shard 1.1s ease-out forwards}
@keyframes shard{0%,44%{opacity:0;transform:translate(-50%,-50%)}48%{opacity:1;transform:translate(-50%,-50%)}
 100%{opacity:0;transform:translate(calc(-50% + var(--dx)),calc(-50% + var(--dy))) rotate(var(--r)) scale(.4)}}
.crit .num{position:absolute;left:0;top:0;transform:translate(-50%,-50%) scale(0);font:900 var(--f)/1 system-ui,sans-serif;letter-spacing:.5px;white-space:nowrap;
 background:linear-gradient(#fffdf2 35%,#ffd76a 70%,#f0a22a);-webkit-background-clip:text;background-clip:text;color:transparent;
 -webkit-text-stroke:2px #1a1020;paint-order:stroke fill;filter:drop-shadow(0 2px 0 #1a1020);animation:numPop 1.1s cubic-bezier(.2,1.8,.4,1) forwards}
@keyframes numPop{0%{transform:translate(-50%,-50%) scale(0) rotate(-8deg)}20%{transform:translate(-50%,-50%) scale(1.25) rotate(-4deg)}
 35%,80%{transform:translate(-50%,-50%) scale(1) rotate(-4deg);opacity:1}100%{transform:translate(-50%,-50%) scale(1) rotate(-4deg);opacity:0}}
.crit .mark{position:absolute;left:calc(var(--f)*1.6);top:calc(var(--f)*-.7);font:700 calc(var(--f)*.55)/1 system-ui,sans-serif;color:var(--rune);
 text-shadow:0 0 6px var(--rune),0 1px 0 #000;opacity:0;animation:markIn 1.1s ease-out forwards}
@keyframes markIn{0%,15%{opacity:0;transform:scale(2)}28%,80%{opacity:1;transform:scale(1)}100%{opacity:0}}
`;

function ensureCss() {
  if (document.getElementById('dmg-css')) return;
  const s = document.createElement('style'); s.id = 'dmg-css'; s.textContent = CSS; document.head.appendChild(s);
}

// color (optional): number colour (C3: violet magic damage).
export function showHit(layer, x, y, value, color) {
  ensureCss();
  const d = document.createElement('div');
  d.className = 'dmg'; d.textContent = value.toLocaleString('en-US');
  d.style.left = x + 'px'; d.style.top = y + 'px';
  if (color) d.style.color = color;
  layer.appendChild(d);
  setTimeout(() => d.remove(), 900);
}

// C3 combat text: kind 'miss' = the hero missed (grey "MISS" over the monster), 'evade' = the hero evaded (cyan "MISS" over the hero),
// 'heal' = hero heal (green "+N"). Same drift as a normal hit.
export function showMiss(layer, x, y, text = 'MISS', kind = 'miss') {
  ensureCss();
  const d = document.createElement('div');
  d.className = 'dmg ' + kind; d.textContent = text;
  d.style.left = x + 'px'; d.style.top = y + 'px';
  layer.appendChild(d);
  setTimeout(() => d.remove(), 900);
  return d;
}

// rune: the hero's rune color (CSS color). hold: keep it on screen (for screenshots).
export function showCrit(layer, x, y, value, { rune = '#4aa8ff', hold = false } = {}) {
  ensureCss();
  const big = Math.min(1.5, 0.9 + Math.log10(Math.max(value, 10)) * 0.15); // bigger crits, bigger plate
  const c = document.createElement('div');
  c.className = 'crit';
  c.style.left = x + 'px'; c.style.top = y + 'px';
  c.style.setProperty('--rune', rune);
  c.style.setProperty('--s', Math.round(54 * big) + 'px');
  c.style.setProperty('--f', Math.round(30 * big) + 'px');
  // cracked diamond plate with a simple rune line inside (original glyph)
  c.innerHTML = `<div class="plate"><svg viewBox="0 0 100 100">
    <rect x="4" y="4" width="92" height="92" rx="6" fill="rgba(20,14,32,.82)" stroke="${rune}" stroke-width="6"/>
    <path d="M30 70 L50 30 L70 70 M40 52 H60" stroke="${rune}" stroke-width="5" fill="none" stroke-linecap="round" opacity=".55"/>
    <path d="M4 38 L34 46 L46 20 M96 58 L66 54 L58 86" stroke="#fff" stroke-width="2" fill="none" opacity=".7"/></svg></div>`;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3, r = 46 * big + (i % 2) * 14;
    const sh = document.createElement('div'); sh.className = 'shard';
    sh.style.setProperty('--dx', Math.round(Math.cos(a) * r) + 'px');
    sh.style.setProperty('--dy', Math.round(Math.sin(a) * r) + 'px');
    sh.style.setProperty('--r', (i * 70 - 120) + 'deg');
    c.appendChild(sh);
  }
  const n = document.createElement('div'); n.className = 'num'; n.textContent = value.toLocaleString('en-US');
  const m = document.createElement('div'); m.className = 'mark'; m.textContent = '✦';
  c.append(n, m);
  if (hold) c.querySelectorAll('*').forEach(e => { e.style.animationDelay = '-0.38s'; e.style.animationPlayState = 'paused'; });
  if (hold) { c.style.animationPlayState = 'paused'; }
  layer.appendChild(c);
  if (!hold) setTimeout(() => c.remove(), 1200);
  return c;
}
