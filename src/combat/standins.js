// ?combattest only: simple stand-ins (box hero, sphere dummies, floor) when other modules are not built yet.
import * as THREE from 'three';
import { HERO } from '../config.js';

export function standIns(game, force = false) {
  const { scene } = game;
  const made = [];
  let lit = false; scene.traverse(o => { if (o.isLight) lit = true; });
  if (!lit) {
    scene.background = new THREE.Color(0x2a3a4a);
    scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x445544, 1.6));
    const sun = new THREE.DirectionalLight(0xfff0dd, 2.2); sun.position.set(6, 12, 4); scene.add(sun);
  }
  if (!game.world) {
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshLambertMaterial({ color: 0x4a6a46 }));
    floor.rotation.x = -Math.PI / 2; scene.add(floor);
    game.world = { size: 300, camp: { x: 0, z: 0 }, colliders: [], heightAt: () => 0, blocked: (x, z, r) => Math.hypot(x, z) > 40 - r, areaAt: () => 'meadow' };
    made.push('world');
  }
  if (!game.hero) {
    const obj = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.5, 0.6), new THREE.MeshLambertMaterial({ color: 0x3a5aa8 })); body.position.y = 0.75;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 10), new THREE.MeshLambertMaterial({ color: 0xf2d2b0 })); head.position.y = 1.9;
    const swordMat = new THREE.MeshStandardMaterial({ color: 0xcccccc, emissive: 0xff3a2a, emissiveIntensity: 0 });
    const sword = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 1.6), swordMat); sword.position.set(0.55, 1.1, -0.8); // forward = -z
    obj.add(body, head, sword);
    scene.add(obj);
    const c = game.world.camp, tip = new THREE.Vector3();
    const hero = {
      obj, pos: obj.position, facing: 0, hp: game.stats?.maxHp ?? HERO.baseHp, radius: 0.6, alive: true, invulnerable: false,
      played: [], glow: 0,
      play(name) { hero.played.push(name); sword.rotation.y = (name === 'attack' ? -0.9 : name === 'attack2' ? 0.9 : name === 'spin' ? 2.5 : 0); setTimeout(() => { sword.rotation.y = 0; }, 160); },
      attackTimeScale() {},
      bladeTip(out = tip) { return sword.localToWorld(out.set(0, 0, -0.8)); },
      setRuneGlow(l) { hero.glow = l; swordMat.emissiveIntensity = l * 2; },
      respawn() { hero.alive = true; hero.invulnerable = false; hero.hp = game.stats?.maxHp ?? HERO.baseHp; hero.pos.set(c.x, 0, c.z); },
    };
    hero.pos.set(c.x, 0, c.z);
    game.hero = hero;
    made.push('hero');
    // simple movement + facing (hero.js does this for real)
    game.standInUpdate = (dt) => {
      const mv = game.input.move, len = Math.hypot(mv.x, mv.z);
      const locked = (game.combat?.lockMove ?? 0) > 0;
      if (hero.alive && !locked && len > 0.08) {
        const nx = hero.pos.x + (mv.x / Math.max(1, len)) * HERO.moveSpeed * dt, nz = hero.pos.z + (mv.z / Math.max(1, len)) * HERO.moveSpeed * dt;
        if (!game.world.blocked(nx, nz, hero.radius)) { hero.pos.x = nx; hero.pos.z = nz; }
        if (!game.input.attackHeld) hero.facing = Math.atan2(-mv.x, -mv.z);
      }
      obj.rotation.y = hero.facing; // -z forward model: facing f turns it by f
    };
  }
  if (force) game.monsters.length = 0; // ?combattest=force: drop real monsters, use dummies only
  if (game.monsters.length === 0) {
    const spots = [[0, -2.4], [2.2, -3.4], [-2.2, -3.8]];
    const ox = game.hero?.pos.x ?? 0, oz = game.hero?.pos.z ?? 0;
    spots.forEach(([dx, dz], i) => {
      const x = ox + dx, z = oz + dz;
      const mat = new THREE.MeshLambertMaterial({ color: 0x9a4a8a });
      const obj = new THREE.Mesh(new THREE.SphereGeometry(0.7, 16, 12), mat); obj.position.set(x, 0.7, z); scene.add(obj);
      const m = {
        id: 'dummy' + i, type: 'dummy', name: 'Dummy', level: 1, boss: false, obj, pos: new THREE.Vector3(x, 0, z), radius: 0.7,
        hp: 4000, maxHp: 4000, alive: true, aggro: false, last: null,
        hit(dmg, info) {
          m.last = { dmg, ...info }; m.hp -= dmg; obj.scale.setScalar(1.15); mat.emissive.setHex(0x883322);
          setTimeout(() => { obj.scale.setScalar(1); mat.emissive.setHex(0); }, 90);
          if (m.hp <= 0 && m.alive) {
            m.alive = false; obj.visible = false; game.emit('kill', { monster: m, xp: 20 });
            setTimeout(() => { m.hp = m.maxHp; m.alive = true; obj.visible = true; }, 2500);
          }
        },
      };
      game.monsters.push(m);
    });
    made.push('monsters');
  }
  return made;
}
