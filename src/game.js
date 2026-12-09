// Shared game state and event bus. Every module gets this object in init(game).
// CONTRACT (see src/CONTRACT.md): modules only talk through this object and its events.
import * as THREE from 'three';

const listeners = new Map();

export const game = {
  THREE,
  scene: null, camera: null, renderer: null, composer: null, // set by main.js
  layer: null,      // HTML element over the canvas for HUD, tags and damage numbers (position:relative, fills the view)
  time: 0,          // seconds since start (game time, stops while paused)
  paused: false,    // true while a panel (stats, skills, menu) is open

  // set by world.js
  world: null,      // { size, heightAt(x,z), areaAt(x,z) -> 'meadow'|'forest'|'ruins', camp:{x,z}, colliders:[{x,z,r}], spawnZones:[...], bossSpots:[...] }
  // set by hero.js
  hero: null,       // see CONTRACT.md
  // filled by monsters.js
  monsters: [],     // see CONTRACT.md
  // set by progress.js (main.js)
  progress: null,   // level, xp, stats alloc, skill choices, save()
  stats: null,      // derived numbers from stats.js (recomputed on change)
  // set by combat.js
  combat: null,     // { runes, cooldowns, buffs, bloodrush, ... } see CONTRACT.md
  // written by ui.js (touch + keyboard), read by hero/combat
  input: { move: { x: 0, z: 0 }, attackHeld: false, pressed: new Set() }, // pressed: 'runeforge'|'frenzy'|'rupture'|'blink', cleared each frame by main.js

  on(evt, fn) { if (!listeners.has(evt)) listeners.set(evt, []); listeners.get(evt).push(fn); },
  emit(evt, data) { for (const fn of listeners.get(evt) || []) { try { fn(data); } catch (e) { console.error(evt, e); } } },
};
