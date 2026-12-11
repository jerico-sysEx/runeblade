// Audio: synthesized WebAudio sounds (oscillators + one noise buffer), no audio files.
// One lazy AudioContext, unlocked on the first pointerdown / keydown / touchend (iOS) and resumed on 'resume' and when the page is visible again.
// Master volume = game.settings.volume (0..1, default 0.8), follows the 'settings' event. game.audio = { play(name), get ctx }.
// Never throws: without WebAudio every call does nothing.
const MAX_VOICES = 12, MIN_GAP = 0.04; // simultaneous sources, seconds between identical sounds

export function update() {} // nothing per frame: sounds are event driven

export function init(game) {
  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx = null, master = null, noise = null, voices = 0;
  const last = {};
  const vol = () => { const v = game.settings?.volume; return typeof v === 'number' ? Math.max(0, Math.min(1, v)) : 0.8; };

  function ensure() {
    if (!AC) return null;
    try {
      if (!ctx) {
        ctx = new AC(); master = ctx.createGain(); master.gain.value = vol(); master.connect(ctx.destination);
        noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, 22050); s.connect(ctx.destination); s.start(0); // iOS unlock tick
      }
      if (ctx.state !== 'running') ctx.resume?.()?.catch?.(() => {});
    } catch (e) { ctx = null; }
    return ctx;
  }

  // src plays; out (src, or its filter) goes through a gain envelope to master; counts as a voice until src ends
  function voice(src, out, t0, dur, g, atk) {
    if (voices >= MAX_VOICES) return;
    const env = ctx.createGain(), end = t0 + dur;
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, g), t0 + atk);
    env.gain.exponentialRampToValueAtTime(0.0001, end);
    out.connect(env); env.connect(master);
    voices++; src.onended = () => { voices--; env.disconnect(); };
    src.start(t0, Math.random() * 0.5); src.stop(end + 0.02); // the offset only matters for the noise buffer
  }
  // tone: type, start and end frequency, length, peak gain, delay, attack
  function tone(type, f0, f1, dur, g, delay = 0, atk = 0.005) {
    if (voices >= MAX_VOICES) return;
    const t0 = ctx.currentTime + delay, o = ctx.createOscillator();
    o.type = type; o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
    voice(o, o, t0, dur, g, atk);
  }
  // noise through a filter (type, start and end cutoff)
  function hiss(ftype, f0, f1, dur, g, delay = 0, atk = 0.005, q = 1) {
    if (voices >= MAX_VOICES) return;
    const t0 = ctx.currentTime + delay, s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
    s.buffer = noise; f.type = ftype; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t0); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    s.connect(f); voice(s, f, t0, dur, g, atk);
  }

  const SOUNDS = {
    swing: () => hiss('bandpass', 500, 2000, 0.18, 0.16, 0, 0.05, 0.8),
    hit: () => { tone('sine', 170, 55, 0.13, 0.5); hiss('lowpass', 1200, 300, 0.07, 0.25); },
    crit: () => { tone('square', 240, 80, 0.15, 0.22); hiss('highpass', 2500, 5000, 0.1, 0.28); tone('sine', 1480, 1480, 0.4, 0.16, 0.02); tone('sine', 2220, 2220, 0.3, 0.08, 0.04); },
    runeforge: () => { tone('sawtooth', 220, 440, 0.45, 0.14, 0, 0.04); tone('sine', 880, 1320, 0.4, 0.12, 0.05); },
    frenzy: () => { tone('square', 330, 660, 0.32, 0.12, 0, 0.02); hiss('bandpass', 1500, 4000, 0.3, 0.14, 0, 0.02, 2); tone('sine', 990, 1320, 0.3, 0.1, 0.08); },
    rupture: () => { tone('sine', 95, 38, 0.55, 0.6); hiss('lowpass', 1400, 150, 0.45, 0.4); tone('sawtooth', 200, 60, 0.35, 0.16); tone('sine', 1100, 1650, 0.3, 0.1, 0.03); },
    blink: () => { hiss('bandpass', 800, 4500, 0.2, 0.2, 0, 0.02, 1.5); tone('sine', 520, 1300, 0.16, 0.14); },
    heroHurt: () => { tone('sawtooth', 210, 90, 0.2, 0.28); hiss('lowpass', 900, 250, 0.15, 0.22); },
    monsterDeath: () => { tone('triangle', 320, 70, 0.32, 0.28); hiss('lowpass', 1500, 200, 0.25, 0.2); },
    levelUp: () => { [523, 659, 784, 1047].forEach((f, i) => tone('sine', f, f, 0.32, 0.2, i * 0.11, 0.01)); },
    telegraph: () => { hiss('lowpass', 160, 80, 0.8, 0.5, 0, 0.15); tone('sine', 55, 45, 0.8, 0.35, 0, 0.15); },
    pickup: () => { tone('sine', 660, 990, 0.12, 0.12); tone('sine', 1320, 1320, 0.1, 0.06, 0.05); },
    loot: () => { [784, 1047, 1568].forEach((f, i) => tone('triangle', f, f, 0.35, 0.14, i * 0.07, 0.01)); },
    // Rune Echoes (Batch C1): call = rising cyan shimmer, extract = soft downward whoosh + chime, awaken = rising chord over a low swell
    echoCall: () => { tone('sine', 440, 880, 0.35, 0.16, 0, 0.03); tone('triangle', 660, 1320, 0.3, 0.1, 0.06, 0.02); hiss('bandpass', 1200, 3600, 0.3, 0.1, 0, 0.04, 2); },
    extract: () => { hiss('bandpass', 2400, 500, 0.5, 0.14, 0, 0.1, 1.2); tone('sine', 1047, 1047, 0.4, 0.14, 0.15, 0.01); tone('sine', 1568, 1568, 0.45, 0.1, 0.25, 0.01); },
    awaken: () => { tone('sine', 110, 220, 1.2, 0.3, 0, 0.2); [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.9, 0.12, 0.15 + i * 0.12, 0.02)); hiss('highpass', 3000, 6000, 0.8, 0.08, 0.3, 0.2); },
    bossSpawn: () => { tone('sine', 82, 38, 1.2, 0.5, 0, 0.1); tone('sawtooth', 110, 55, 1.0, 0.14, 0, 0.1); hiss('lowpass', 300, 80, 1.0, 0.3, 0, 0.1); },
    // skills build 1 steps 4 and 5: the 'skill' event plays the skill id, composed from the sounds above
    cycloneEdge: () => { hiss('bandpass', 600, 2800, 0.5, 0.2, 0, 0.05, 0.8); hiss('bandpass', 900, 3200, 0.4, 0.14, 0.3, 0.05, 0.8); },
    runeLunge: () => { hiss('bandpass', 700, 3800, 0.22, 0.22, 0, 0.02, 1.2); tone('sawtooth', 160, 420, 0.2, 0.12); },
    fangCombo: () => { for (let i = 0; i < 3; i++) hiss('bandpass', 700 + i * 300, 2600 + i * 500, 0.14, 0.17, i * 0.22, 0.02, 1); tone('square', 300, 140, 0.15, 0.14, 0.44); },
    backstep: () => { hiss('bandpass', 3200, 800, 0.2, 0.18, 0, 0.02, 1.4); tone('sine', 880, 440, 0.18, 0.1); },
    skyfallLeap: () => { hiss('bandpass', 400, 2400, 0.3, 0.16, 0, 0.1, 1); tone('sine', 120, 45, 0.5, 0.5, 0.42); hiss('lowpass', 1200, 150, 0.35, 0.3, 0.42); },
    runeNova: () => { tone('sine', 90, 40, 0.6, 0.55); hiss('lowpass', 2000, 200, 0.5, 0.35); tone('triangle', 660, 1980, 0.4, 0.12, 0.02); },
    runeWard: () => { tone('sine', 523, 784, 0.4, 0.14, 0, 0.03); tone('triangle', 784, 1047, 0.4, 0.1, 0.08, 0.03); },
    flameEdge: () => { hiss('bandpass', 1000, 3600, 0.5, 0.18, 0, 0.08, 1.4); tone('sawtooth', 150, 300, 0.45, 0.1, 0, 0.05); },
    frostGlyph: () => { tone('sine', 1760, 880, 0.5, 0.1); tone('triangle', 2349, 1175, 0.4, 0.07, 0.06); hiss('highpass', 3500, 7000, 0.3, 0.07); },
    starfallSigil: () => { tone('sine', 880, 1320, 0.9, 0.08, 0, 0.3); tone('sine', 110, 40, 0.7, 0.6, 1.0); hiss('lowpass', 1600, 120, 0.6, 0.45, 1.0); },
    echoCommand: () => { tone('sine', 440, 880, 0.3, 0.14, 0, 0.02); tone('triangle', 660, 1320, 0.3, 0.1, 0.05, 0.02); tone('sine', 990, 1980, 0.25, 0.08, 0.1, 0.02); },
    dreadMark: () => { tone('square', 200, 100, 0.3, 0.12); tone('sine', 1480, 1480, 0.3, 0.08, 0.05); },
    soulHarvest: () => { hiss('bandpass', 2400, 600, 0.6, 0.16, 0, 0.1, 1.2); tone('sine', 330, 660, 0.5, 0.12, 0.1, 0.05); },
    echoBurst: () => { tone('sine', 100, 40, 0.5, 0.5); hiss('bandpass', 1500, 300, 0.4, 0.3); tone('triangle', 880, 440, 0.3, 0.1, 0.02); },
    abyssGrasp: () => { tone('sawtooth', 70, 45, 0.7, 0.2, 0, 0.1); hiss('lowpass', 500, 120, 0.6, 0.25, 0, 0.1); },
    shadeSwap: () => { hiss('bandpass', 600, 4000, 0.16, 0.18, 0, 0.02, 1.5); tone('sine', 700, 1400, 0.14, 0.12); tone('sine', 1400, 700, 0.14, 0.1, 0.12); },
    sovereignDomain: () => { tone('sine', 110, 220, 0.9, 0.3, 0, 0.2); [523, 659, 784].forEach((f, i) => tone('triangle', f, f, 0.7, 0.1, 0.1 + i * 0.1, 0.02)); },
    riseAgain: () => { [392, 523, 659, 784].forEach((f, i) => tone('sine', f, f, 0.4, 0.14, i * 0.09, 0.01)); hiss('highpass', 3000, 6000, 0.4, 0.07, 0.2, 0.1); },
  };

  function play(name) {
    try {
      if (!ctx || ctx.state !== 'running' || !SOUNDS[name] || vol() <= 0) return;
      const now = ctx.currentTime;
      if (now - (last[name] ?? -1) < MIN_GAP) return;
      last[name] = now; SOUNDS[name]();
    } catch (e) { /* audio must never break the game */ }
  }

  game.audio = { play, get ctx() { return ctx; } };

  const unlock = () => { ensure(); };
  for (const ev of ['pointerdown', 'keydown', 'touchend']) addEventListener(ev, unlock, { passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) ensure(); });
  game.on('resume', unlock);
  game.on('settings', () => { if (master) master.gain.setTargetAtTime(vol(), ctx.currentTime, 0.02); });

  game.on('hit', e => play(e?.crit ? 'crit' : 'hit'));
  game.on('skill', e => play(e?.skill));
  game.on('heroHurt', () => play('heroHurt')); // emitted by combat only when HP was lost (not during Blink i-frames)
  game.on('kill', () => play('monsterDeath'));
  game.on('levelup', () => play('levelUp'));
  game.on('bossSpawn', () => play('bossSpawn'));
  game.on('swing', () => play('swing'));
  game.on('telegraph', e => { if (e?.boss) play('telegraph'); });
  const good = it => it?.unique || ['rare', 'epic', 'legendary', 'mythic'].includes(it?.rarity);
  game.on('lootDrop', e => { if (good(e?.item)) play('loot'); });   // Rare+ drop: chime
  game.on('lootPickup', () => play('pickup'));
  game.on('echoCall', () => play('echoCall'));
  game.on('echoExtracted', e => { if (e?.isNew) play('extract'); });
  game.on('awakening', () => play('awaken'));
}
