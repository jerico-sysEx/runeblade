// All tunable numbers in one place. Change balance here, not in the modules.

// Batch C3 (approved by Jerico 2026-12-09): low start crit (about 5 % / 150 % with all stats at 1), MATK, HIT and FLEE.
export const HERO = {
  baseAtk: 20, baseMatk: 20, baseCrit: 4.5, baseCritDmg: 148, baseFlee: 2, baseAps: 1.0, // attacks per second
  apsCap: 3.0, critCap: 100,
  baseHp: 100, hpPerLevel: 10,
  moveSpeed: 5.5,            // m/s
  attackRange: 2.6, attackArcDeg: 120,
  comboResetS: 1.0,          // 3-hit combo (a hero with an attack3 clip): back to the first hit after this many s without a swing (counted from the end of the last swing)
  height: 2.47,              // model height incl. sword (for camera framing)
};

// Hero models (readiness step 4, approved by Jerico 2026-12-10). Look only: gameplay (speed, reach, timing, HERO.height for the camera) never reads this.
// The game uses HERO_MODEL_DEFAULT (Switchleap 3 Mixamo); ?hero=<id> picks another one (experimental, ?hero=knight = the Knight). When a model fails to load, the game falls back to HERO_MODEL_FALLBACK (the Knight).
//   url: GLB/glTF path from index.html. scale: uniform. recolor: 'crimsonEdge' = concept B recolor of the KayKit knight atlas (hero.js), null = textures as authored.
//   materials: toonify input mode (fx/toon.js): 'legacy' = base colour + opacity only (look of the KayKit assets), 'gltf' = the step 5 material contract.
//   hide / show: node names to hide or show. outline: inverted-hull width in metres.
//   loadout (readiness step 6): slot -> EQUIPMENT_MODELS id shown by default (below). Optional anchor nodes 'tip' / 'blade_base' in a weapon drive
//     the trail; else hero.js measures the blade. gearFromItems: equipped items pick the visuals through ITEM_VISUALS (experimental model only).
//   outlineMask: { thinBones, factor } = the outline hull of vertices skinned to these bones is `factor` times as wide (hands and fingers: the hull
//     is wider than the finger gaps). offhandIk: { upper, lower, end } = left arm bones; the end bone is pulled to the weapon's offhand point.
//   anchors: role -> bone name, for attachments. clips: animation role -> clip name in the file.
//   hitAt (optional; Mixamo model): { attack, attack2 } = fraction of the swing period at which the blade strikes in that role's clip. combat.js lands the damage
//     there (rules.js swingHitAt); a model without it keeps SWING_HIT_AT 0.4 (combat/rules.js). The only key of this table that changes gameplay timing.
//   clipSpeed (Mixamo model): role -> default playback speed of a one-shot clip that is longer than the game's lock for that action (the game plays these at
//     speed 1). attack / attack2 are not listed: they follow the attack speed. Read by play() in hero.js (rules.js clipScale). A role not listed plays at 1.
const KAYKIT_HERO_CLIPS = {
  idle: '2H_Melee_Idle', run: 'Running_A', attack: '2H_Melee_Attack_Slice', attack2: '2H_Melee_Attack_Chop',
  spin: '2H_Melee_Attack_Spin', buff: 'Spellcast_Raise', cast: 'Spellcast_Shoot', dash: 'Dodge_Forward', hit: 'Hit_A', death: 'Death_A',
};
const KAYKIT_ANCHORS = { handR: 'handslot.r', handL: 'handslot.l', head: 'head', chest: 'chest', hips: 'hips' };
export const HERO_MODEL_DEFAULT = 'switchleap3m2m'; // 2026-12-12: the Mixamo Switchleap with the 3-hit combo (plan memory/plans/runeblade-skills-build1.md, step 2)
export const HERO_MODEL_FALLBACK = 'knight'; // used when the default model (or ?hero=<id>) fails to load
export const HERO_MODELS = {
  knight: {
    name: 'Knight (KayKit, concept B)', url: 'assets/kaykit/hero/Knight.glb', scale: 1, recolor: 'crimsonEdge', materials: 'legacy', outline: 0.018,
    hide: ['1H_Sword_Offhand', 'Badge_Shield', 'Rectangle_Shield', 'Round_Shield', 'Spike_Shield', '1H_Sword'], show: ['Knight_Helmet', 'Knight_Cape'],
    loadout: { weapon: 'kaykitGreatsword', helmet: 'kaykitHelmet', chest: 'kaykitCape' }, anchors: KAYKIT_ANCHORS, clips: KAYKIT_HERO_CLIPS,
  },
  // Codex delivery 2026-12-10 (art/switchleap/tripo-p2-v01/rigged/handoff.md): approved for initial integration only, not final look.
  // The file stays in art/ (not copied into assets/, so the published game and its offline cache do not change). No weapon in the file:
  // the KayKit 2-handed sword of Knight.glb (look-only scale 0.6, see EQUIPMENT_MODELS fit) is a placeholder.
  switchleap: {
    name: 'Switchleap v01 (experimental)', url: 'art/switchleap/tripo-p2-v01/rigged/switchleap-p2-v01-rigged.glb', scale: 1.45, recolor: null, materials: 'gltf', outline: 0.030,
    hide: [], show: [],
    loadout: { weapon: 'kaykitGreatsword' }, anchors: KAYKIT_ANCHORS, clips: KAYKIT_HERO_CLIPS,
  },
  // Switchleap v02 (Codex 2026-12-10, art/switchleap/tripo-p2-v02/handoff.md): the 49-joint rig (8 finger joints + HandPose_* clips). Experimental look
  // pending Jerico's iPhone approval: scale 1.45 (idle 2.36 m, near HERO.height 2.47), outline 0.030 (object space: about 0.044 m in the world at
  // this scale), ACES and the 2048 map kept. Hand poses and the left-arm IK run on this model only.
  switchleap2: {
    name: 'Switchleap v02 (experimental, hand rig)', url: 'art/switchleap/tripo-p2-v02/switchleap-p2-v02-rigged.glb', scale: 1.45, recolor: null, materials: 'gltf', outline: 0.030,
    hide: [], show: [],
    outlineMask: { thinBones: ['hand.l', 'hand.r', 'wrist.l', 'wrist.r', 'thumb.01.l', 'thumb.02.l', 'fingers.01.l', 'fingers.02.l', 'thumb.01.r', 'thumb.02.r', 'fingers.01.r', 'fingers.02.r'], factor: 0.3 },
    offhandIk: { upper: 'upperarm.l', lower: 'lowerarm.l', end: 'handslot.l' },
    loadout: { weapon: 'kaykitGreatsword' }, gearFromItems: true, anchors: KAYKIT_ANCHORS, clips: KAYKIT_HERO_CLIPS,
  },
  // Switchleap v02 + Trailmark (Codex 2026-12-10, art/weapons/trailmark/handoff.md): the same v02 body, atlas and rig in a variant file that adds the
  // Trailmark_* clips (the weapon's `clips` pick them). Experimental (?hero=switchleap2tm). gearFromItems off: the item weapon visual would replace Trailmark.
  // walk: [below, above] = the weapon's walk clip starts below `below` x HERO.moveSpeed and the run clip comes back above `above` (look only; no walk clip: run).
  switchleap2tm: {
    name: 'Switchleap v02 + Trailmark (experimental)', url: 'art/weapons/trailmark/switchleap-v02-trailmark.glb', scale: 1.45, recolor: null, materials: 'gltf', outline: 0.030,
    hide: [], show: [],
    outlineMask: { thinBones: ['hand.l', 'hand.r', 'wrist.l', 'wrist.r', 'thumb.01.l', 'thumb.02.l', 'fingers.01.l', 'fingers.02.l', 'thumb.01.r', 'thumb.02.r', 'fingers.01.r', 'fingers.02.r'], factor: 0.3 },
    offhandIk: { upper: 'upperarm.l', lower: 'lowerarm.l', end: 'handslot.l' },
    loadout: { weapon: 'trailmark' }, gearFromItems: false, anchors: KAYKIT_ANCHORS, clips: KAYKIT_HERO_CLIPS, walk: [0.55, 0.65],
  },
  // Switchleap v03 on the Mixamo rig + Mixamo clips + Trailmark (Way B, memory/plans/runeblade-mixamo-way-b.md; art/switchleap/tripo-v03/production/mixamo/
  // handoff-mx.md). Experimental (?hero=switchleap3mx). 49 joints named mixamorig:* (GLTFLoader cleans the colon; findNode and the outline mask sanitize the
  // names); the root node has scale 0.01 (joints in cm). handslot.r = Trailmark grip (fit identity), handslot.l = left palm. No HandPose_* clips: the fingers
  // come from the clips (hand poses are off). The Mixamo clips hold the sword two-handed in every role, so the IK windows are the weapon's `ikFor` entry.
  // The GLB clips are trimmed in build-mx.py (TRIM_FIXED; the trimmed clip starts at time 0, so three.js length = build report seconds). clipSpeed = trimmed clip
  // seconds / the time the game keeps the hero busy or locked for the action, never below 1:
  //   dash 1.60 s / 0.64 s (Blink Step: the move itself is 0.15 s, lockMove 0.2 s, invulnerable 0.35 s; 0.64 s is the shortest target that keeps the speed at 2.5) = 2.5
  //   spin 1.30 s / 0.6 s (Rune Rupture: busyT 0.55, lockMove 0.6, swingT 0.6; the hit lands at 0.3 s, the strike in the clip is at 0.19 s game time) = 2.17
  //   cast 1.30 s / 0.55 s (Rune Mend: only swingT 0.3, no lock; the target matches the FX fade; the blade plunge into the ground stays in the clip) = 2.36
  //   buff 0.90 s / 0.5 s (Runeforge, Frenzy: swingT 0.3, no lock; the target matches the FX fade) = 1.8
  //   hit 0.70 s vs the 0.667 s of the KayKit Hit_A it replaces = 1.05, kept at 1 (not listed).  death stays 1 (the clip holds its last pose).
  // hitAt: blade strike of the trimmed attack clips / clip length: attack (0.63 - 0.10) / 0.95, attack2 (1.00 - 0.45) / 1.10.
  switchleap3mx: {
    name: 'Switchleap v03 Mixamo + Trailmark (experimental)', url: 'art/switchleap/tripo-v03/production/mixamo/switchleap-v03-mx.glb', scale: 1.45, recolor: null, materials: 'gltf', outline: 0.030,
    hide: [], show: [],
    outlineMask: { thinBones: ['mixamorig:LeftHand', 'mixamorig:LeftHandIndex1', 'mixamorig:LeftHandIndex2', 'mixamorig:LeftHandIndex3', 'mixamorig:LeftHandIndex4',
      'mixamorig:LeftHandRing1', 'mixamorig:LeftHandRing2', 'mixamorig:LeftHandRing3', 'mixamorig:LeftHandRing4',
      'mixamorig:LeftHandThumb1', 'mixamorig:LeftHandThumb2', 'mixamorig:LeftHandThumb3', 'mixamorig:LeftHandThumb4',
      'mixamorig:RightHand', 'mixamorig:RightHandIndex1', 'mixamorig:RightHandIndex2', 'mixamorig:RightHandIndex3', 'mixamorig:RightHandIndex4',
      'mixamorig:RightHandRing1', 'mixamorig:RightHandRing2', 'mixamorig:RightHandRing3', 'mixamorig:RightHandRing4',
      'mixamorig:RightHandThumb1', 'mixamorig:RightHandThumb2', 'mixamorig:RightHandThumb3', 'mixamorig:RightHandThumb4'], factor: 0.3 },
    offhandIk: { upper: 'mixamorig:LeftArm', lower: 'mixamorig:LeftForeArm', end: 'handslot.l' },
    loadout: { weapon: 'trailmark' }, gearFromItems: false,
    anchors: { handR: 'handslot.r', handL: 'handslot.l', head: 'mixamorig:Head', chest: 'mixamorig:Spine2', hips: 'mixamorig:Hips' },
    clips: { idle: 'MX_Idle', walk: 'MX_Walk', run: 'MX_Run', attack: 'MX_Attack', attack2: 'MX_Attack2', spin: 'MX_Spin', cast: 'MX_Cast', buff: 'MX_Buff', dash: 'MX_Dash', hit: 'MX_Hit', death: 'MX_Death' },
    clipSpeed: { dash: 2.5, spin: 2.17, cast: 2.36, buff: 1.8 },
    hitAt: { attack: 0.53, attack2: 0.50 },
    walk: [0.55, 0.65],
  },
};
// Switchleap v03 with Mesh2Motion clips (CC0), experimental test (?hero=switchleap3m2m, art/switchleap/tripo-v03/production/mixamo/m2m-test/, plan memory/plans/runeblade-m2m-combo.md):
// same mesh, rig and handslots as switchleap3mx. 3-hit normal attack A, B, C (M2M sword-regular-a, -b, -c = attack, attack2, attack3), M2M idle, cast (Slam), dash (SwordDash);
// run = MX Great Sword Run (committed mx glb) played at locoSpeed.run; buff = MX_Raise (Runeforge: the sword raise of Great Sword Spell Casting, 0.10-1.00 s,
// Jerico 2026-12-12), buff2 = M2M PowerBurst burst (Frenzy Sigil); spin, walk, hit, death = MX clips. attack / attack2 = sword-regular-a / -b + the follow-through
// start of their -rec clip, stretched to 1.0 s (Jerico 2026-12-12: no frozen hold; m2m-test/make-m2m-glb.py CONCAT).
// attackPerRole: each attack role has its own time scale (clip length x aps, min 0.8), so a swing lasts 1 / aps. hitAt = blade-tip speed peak / clip length
// (m2m-test/tip-speed.py). clipSpeed = clip seconds / game lock as for switchleap3mx: cast 1.79 / 0.55, buff 0.9 (MX_Raise) / 0.5, buff2 1.2 / 0.5, dash 1.58 / 0.64, spin 1.3 / 0.6.
HERO_MODELS.switchleap3m2m = {
  ...HERO_MODELS.switchleap3mx, name: 'Switchleap v03 Mesh2Motion clips + Trailmark (experimental)', url: 'assets/hero/switchleap-v03-m2m.glb',
  clips: { idle: 'M2M_Idle', walk: 'MX_Walk', run: 'MX_Run', attack: 'M2M_Attack', attack2: 'M2M_Attack2', attack3: 'M2M_Attack3', spin: 'MX_Spin', cast: 'M2M_Cast', buff: 'MX_Raise', buff2: 'M2M_Buff2', dash: 'M2M_Dash', hit: 'MX_Hit', death: 'MX_Death' },
  clipSpeed: { dash: 2.47, spin: 2.17, cast: 3.26, buff: 1.8, buff2: 2.4 },
  locoSpeed: { run: 1.3 }, attackPerRole: true,
  comboHold: true, // a finished attack clip holds its last pose (no idle gap) and crossfades into the next swing; released after HERO.comboResetS or on movement (hero.js, holdStep)
  hitAt: { attack: 0.25, attack2: 0.25, attack3: 0.39 },
};

// Readiness step 6 (approved by Jerico 2026-12-10): modular equipment. Look only. A catalogue entry is one visual for one slot:
//   slot, parts[] (see below), hands { r, l } = pose of each hand while held ('grip' | 'relaxed' | 'open', HAND_POSES), release = hands that let go of the
//   item during cast / buff (a two-handed weapon: ['l']), offhand = what the supporting hand takes on a two-handed weapon ({ node } | { point: [x, y, z] } |
//   { segment: [[x, y, z], [x, y, z]] } = the usable part of the handle, in the part frame), dev (true: loads only with ?devgear, local tests),
//   fit { <HERO_MODELS id>: { position, rotation, scale, parts: { <node>: {...} } } }. A visual is used for a hero only if `fit` has an entry for that
//   hero (explicit `fit: { knight: {} }` = as modelled): no visual without a tuned size, else it is skipped with a console warning and the slot stays empty.
//   part: url (glTF) + node (the node taken from it; none = the whole scene), fromBody (the node already exists in the hero model: it is shown / hidden, nothing
//   is loaded), anchor (a role of the hero `anchors`, else a bone name), attach 'rigid' (child of the bone) or 'skinned' (the part's skin is bound to the hero
//   bones by name), frame 'bone' (the node's own transform is in the bone frame: KayKit) or 'world' (authored world-aligned at the joint: PoC parts; the
//   part is turned by the inverse of the bone's rest rotation), position / rotation (degrees) / scale = override of the node's own local transform (in the
//   bone frame, before the hero scale), materials (toonify mode), recolor, emissive (emissiveIntensity), glow (false = no rune overlay on the blade).
const KNIGHT_URL = 'assets/kaykit/hero/Knight.glb', POC_EQUIP = '../runeblade-poc/poc/assets/equip/'; // the PoC files are dev only (served from the Personal folder, like the Asset Lab)
const KK = { url: KNIGHT_URL, fromBody: true, attach: 'rigid', frame: 'bone', materials: 'legacy', recolor: 'crimsonEdge' };
const POC_ARMOR = { url: POC_EQUIP + 'armor.glb', attach: 'rigid', frame: 'world', materials: 'gltf', emissive: 1.5 };
const POC_SCALE = { switchleap2: { scale: 1.3 } };
export const EQUIPMENT_MODELS = {
  // The 2H_Sword node of Knight.glb: node transform T [0, 0.0333, 0], R 180 deg about Y. Knight: as baked. v01: look-only scale 0.6. v02: Codex's tested grip,
  // scale 0.6 and the node 0.096 above the right socket (the file has the handle centred in the palm there). The handle (thin part) is y -0.18..0.08 (0.23 m in
  // the world at v02 scale, pommel below it, guard above): the right hand holds its lower end (y -0.16), the segment is the free part above it, inset by half a palm.
  kaykitGreatsword: { name: 'KayKit greatsword', slot: 'weapon', hands: { r: 'grip', l: 'grip' }, release: ['l'], offhand: { segment: [[0, -0.08, 0], [0, 0.04, 0]] },
    parts: [{ ...KK, node: '2H_Sword', anchor: 'handR' }],
    fit: { knight: {}, switchleap: { scale: 0.6 }, switchleap2: { position: [0, 0.096, 0], scale: 0.6 }, switchleap2tm: { position: [0, 0.096, 0], scale: 0.6 } } },
  // Trailmark (Codex 2026-12-10, art/weapons/trailmark/handoff.md): 1.998 m, blade +Y, grip_R at the origin = the right socket (fit at identity), grip_L, tip and
  // blade_base child nodes (the trail). The segment = the handle part the left hand may take (both ends clear of the right hand and the guard).
  // clips: hero role -> clip of the weapon's own move set (used where the hero file has it; other roles keep the model's clips: dash, hit, death).
  // ik: role -> [after, before end] = the left-arm IK holds the handle only from `after` s to clip duration - `before end` s of the clip time (roles not
  // listed: no IK; replaces HAND_POSES.ik.actions for this weapon). Shoulder carry in idle / walk / run: left hand relaxed, no IK.
  // ikFor: { <HERO_MODELS id>: same shape as `ik` } = the windows for another hero model's own clips; used instead of `ik` for that model (rules.js ikWindowsFor).
  // switchleap3mx: measured with art/switchleap/tripo-v03/production/mixamo/ik-windows-mx.py (left palm within 25 cm of the handle segment, result in
  // ik-windows-mx.json): the (trimmed) Mixamo clips hold the sword two-handed the whole clip in 8 of 11 roles ([0, 0] = from the start to the end). run (Female Ninja Run, 2026-12-11: the left arm swings free, palm
  // never within 25 cm, closest 56 cm), dash (palm near the handle only 1.43 .. 1.6 s of 1.6 s, played at 2.5x) and death (never) have no window.
  trailmark: { name: 'Trailmark', slot: 'weapon', hands: { r: 'grip', l: 'grip' }, release: ['l'], offhand: { segment: [[0, 0.170, 0], [0, 0.343, 0]] }, glow: false,
    parts: [{ url: 'assets/weapons/trailmark.glb', node: 'Trailmark', anchor: 'handR', attach: 'rigid', frame: 'bone', materials: 'gltf' }],
    clips: { idle: 'Trailmark_Idle', walk: 'Trailmark_Walk', run: 'Trailmark_Run', attack: 'Trailmark_Slice', attack2: 'Trailmark_Chop', spin: 'Trailmark_Spin', cast: 'Trailmark_Cast', buff: 'Trailmark_Buff' },
    ik: { attack: [0.23, 0.23], attack2: [0.23, 0.23], spin: [0.23, 0.23] },
    // switchleap3m2m: same tool (m2m-test/ik-windows-m2m.json); the M2M idle, attack, attack2, attack3, buff2 and dash hold the sword one-handed (no or a short window), so those have none.
    ikFor: { switchleap3mx: { idle: [0, 0], walk: [0, 0], attack: [0, 0], attack2: [0, 0], spin: [0, 0], cast: [0, 0], buff: [0, 0], hit: [0, 0] },
      switchleap3m2m: { walk: [0, 0], run: [0, 0], spin: [0, 0], cast: [0, 0], buff: [0, 0], hit: [0, 0] } },
    // switchleap3mx: katana size (Jerico 2026-12-11, picked from mixamo/katana-sizes/): 60 % length, 40 % width and thickness.
    fit: { switchleap2tm: {}, switchleap3mx: { scale: [0.4, 0.6, 0.4] }, switchleap3m2m: { scale: [0.4, 0.6, 0.4] } } },
  // PoC rune greatsword (dev): origin = guard base, blade +Y, handle y -0.25..-0.06, child nodes grip_L / tip / blade_base. Own runes: no overlay glow.
  // v02: the node is moved up by 0.242 so the right hand holds the pommel end of the handle (y -0.22); the segment is the handle above it (inset by half a palm).
  runeGreatsword: { name: 'Rune greatsword (PoC)', slot: 'weapon', dev: true, hands: { r: 'grip', l: 'grip' }, release: ['l'], offhand: { segment: [[0, -0.17, 0], [0, -0.08, 0]] }, glow: false,
    parts: [{ url: POC_EQUIP + 'sword.glb', node: 'sword', anchor: 'handR', attach: 'rigid', frame: 'bone', materials: 'gltf', emissive: 1.5 }],
    fit: { knight: { scale: 1.5 }, switchleap: { scale: 1.1 }, switchleap2: { position: [0, 0.242, 0], scale: 1.1 } } },
  // One-handed sword; the left hand is free (relaxed, and it casts: HAND_POSES.order).
  kaykitSword1H: { name: 'KayKit sword', slot: 'weapon', hands: { r: 'grip', l: 'relaxed' }, parts: [{ ...KK, node: '1H_Sword', anchor: 'handR' }],
    fit: { knight: {}, switchleap: { scale: 0.6 }, switchleap2: { scale: 0.6 } } },
  // Sword and shield: there is no shield slot, so the weapon visual brings the shield part. Both hands hold an item.
  kaykitSwordShield: { name: 'KayKit sword and shield', slot: 'weapon', hands: { r: 'grip', l: 'grip' }, parts: [{ ...KK, node: '1H_Sword', anchor: 'handR' }, { ...KK, node: 'Round_Shield', anchor: 'handL' }],
    fit: { knight: {}, switchleap2: { scale: 0.6, parts: { Round_Shield: { scale: 0.45 } } } } },
  kaykitHelmet: { name: 'KayKit knight helmet', slot: 'helmet', parts: [{ ...KK, node: 'Knight_Helmet', anchor: 'head' }], fit: { knight: {} } },
  kaykitCape: { name: 'KayKit knight cape', slot: 'chest', parts: [{ ...KK, node: 'Knight_Cape', anchor: 'chest' }], fit: { knight: {} } },
  // PoC armor set (dev; armor.glb, authored for a 1.5 m VRM body, origin at the joint). Split by slot: chest (chest, pauldrons, belt, tabard), gloves, boots. There is no PoC helmet.
  pocChest: { name: 'Rune plate (PoC)', slot: 'chest', dev: true, parts: [{ ...POC_ARMOR, node: 'armor_chest', anchor: 'chest' }, { ...POC_ARMOR, node: 'armor_pauldron_L', anchor: 'upperarm.l' },
    { ...POC_ARMOR, node: 'armor_pauldron_R', anchor: 'upperarm.r' }, { ...POC_ARMOR, node: 'armor_belt', anchor: 'hips' }, { ...POC_ARMOR, node: 'armor_tabard', anchor: 'hips' }], fit: POC_SCALE },
  pocGauntlets: { name: 'Rune gauntlets (PoC)', slot: 'gloves', dev: true, parts: [{ ...POC_ARMOR, node: 'armor_gauntlet_L', anchor: 'lowerarm.l' }, { ...POC_ARMOR, node: 'armor_gauntlet_R', anchor: 'lowerarm.r' }], fit: POC_SCALE },
  pocGreaves: { name: 'Rune greaves (PoC)', slot: 'boots', dev: true, parts: [{ ...POC_ARMOR, node: 'armor_greave_L', anchor: 'lowerleg.l' }, { ...POC_ARMOR, node: 'armor_greave_R', anchor: 'lowerleg.r' }], fit: POC_SCALE },
};
// Item slot -> visual, for models with gearFromItems (the 5 visible slots; necklace, ring and charm have no model; Jerico decides the final set: decisions.md
// 2026-12-10). A slot with no equipped item keeps the loadout visual; an equipped item with no usable visual leaves the slot empty. Candidates, first usable
// wins: uniques[UNIQUES key], dev (only with ?devgear), default.
export const ITEM_VISUALS = {
  weapon: { default: 'kaykitGreatsword', uniques: { gravebrand: 'runeGreatsword' } },
  helmet: { default: 'kaykitHelmet' },
  chest: { default: 'kaykitCape', dev: 'pocChest' },
  gloves: { dev: 'pocGauntlets' },
  boots: { dev: 'pocGreaves' },
};
// Hand poses and the left-arm IK (src/hero/handpose.js, ik.js, rules.js handStates). Poses are the one-frame HandPose_* clips of the 49-joint rig, blended `blend` s.
// actions: hero action role -> { all: state } or { open: true } = the first FREE hand in `order` opens (a hand holding an item keeps its grip unless the item
// releases it); the Spellcast clips reach out with the right arm (measured). loose: the pose of a released hand. ik.actions: roles where the left hand is pulled
// to the weapon's offhand target; reachMax: fraction of the full arm length the solver may use; loseAt: the IK fades out between reachMax and loseAt x the arm length.
export const HAND_POSES = {
  clips: { grip: 'HandPose_Grip', relaxed: 'HandPose_Relaxed', open: 'HandPose_Open' },
  joints: { r: ['thumb.01.r', 'thumb.02.r', 'fingers.01.r', 'fingers.02.r'], l: ['thumb.01.l', 'thumb.02.l', 'fingers.01.l', 'fingers.02.l'] },
  empty: 'relaxed', loose: 'relaxed', blend: 0.12, order: ['r', 'l'],
  actions: { cast: { open: true }, buff: { open: true }, death: { all: 'relaxed' } },
  ik: { actions: ['idle', 'run', 'attack', 'attack2', 'spin', 'dash', 'hit'], blend: 0.12, reachMax: 0.98, loseAt: 1.08 },
};

// Stat point multipliers (stats.js derive), the damage-reduction cap and the cooldown-reduction cap in percent.
// C3: 6 attributes, each with at most 2 effects. strSkill = % damage of physical skills (Runeforge echo strike, Phantom Blade,
// Killing Step, Rune Trail) per STR. intHeal = % heal power per INT. agiFlee / dexHit = percent points of FLEE / HIT per point.
export const STAT_RULES = { strAtk: 2, strSkill: 0.5, agiAps: 0.0075, agiFlee: 0.3, intMatk: 2, intHeal: 0.5, dexCritDmg: 2, dexHit: 0.3,
  lukCrit: 0.5, vitHp: 12, vitReduction: 0.2, reductionCap: 60, cdrCap: 30 };
export const STAT_KEYS = ['str', 'agi', 'int', 'dex', 'luk', 'vit']; // Stats panel order
export const STAT_INFO = {
  str: { label: 'STR', per: `+${STAT_RULES.strAtk} ATK, +${STAT_RULES.strSkill}% physical skill damage` },
  agi: { label: 'AGI', per: `+${STAT_RULES.agiAps * 100}% attack speed, +${STAT_RULES.agiFlee}% evasion` },
  int: { label: 'INT', per: `+${STAT_RULES.intMatk} MATK, +${STAT_RULES.intHeal}% heal power` },
  dex: { label: 'DEX', per: `+${STAT_RULES.dexCritDmg}% crit damage, +${STAT_RULES.dexHit}% accuracy` },
  luk: { label: 'LUK', per: `+${STAT_RULES.lukCrit}% crit chance` },
  vit: { label: 'VIT', per: `+${STAT_RULES.vitHp} max HP, +${STAT_RULES.vitReduction}% damage reduction` },
};
// HIT and FLEE (C3, percent points, no hidden ratings). Hero evades: FLEE - monster accuracy (accPerLevel per monster level above
// the hero, max accMax), capped at evadeCap (bosses evadeCapBoss). Hero misses: monster evasion (MONSTERS eva) + evaPerLevel per
// monster level above the hero - HIT, capped at missCap. Magic skills, damage over time and echo attacks never miss.
export const HIT_RULES = { evadeCap: 75, evadeCapBoss: 50, accPerLevel: 2, accMax: 20, evaPerLevel: 2, missCap: 50 };
export const STAT_START = 1, STAT_MAX = 99, POINTS_PER_LEVEL = 5, MAX_LEVEL = 40;

// XP needed to go from level L to L+1
export const xpToNext = L => Math.round(40 * Math.pow(L, 1.55));

export const PASSIVES = {
  keenEdge: { critChance: 5, critDmg: 25, stage: 1 },  // C3-1: from Rune Awakening (awakening stage 1)
  bloodrush: { apsPerStack: 0.04, maxStacks: 10, duration: 4 },
  runeHarvest: { runesPerCrit: 1, hitsPerRune: 4, maxRunes: 5 }, // C3-2: also +1 Rune per 4 landed swings that do not crit
  crimsonEdge: { healPctOnCrit: 2, healPctOnHit: 1 },             // C3-12: a landed normal hit that does not crit heals 1 % max HP
};

// ---- SKILL REGISTRY (skill pages, build 1 step 3, 2026-12-12). SKILLS is the one list of skills: SKILL_IDS, SKILL_POOL, SKILL_STAGE, the cooldown objects,
// the HUD buttons, the keys, the Skills panel picker and the save check all read it. Key order = SKILL_IDS order.
// HOW TO ADD A SKILL (3 parts, nothing else to edit):
//   1. config.js, here: an entry with the numbers and these fields:
//        cd (s, required), name; unlock: { stage?, level? } (omit = open from the start; stage = awakening stage, level = hero level);
//        kind: 'physical' | 'magic' | 'echo' (an 'echo' skill is greyed and not usable while no echo is called, unless needsCalled: false);
//        icon (a key of P in src/ui/icons.js: add the path there), short (HUD caption), cost (HUD badge text, '' = none);
//        optional: cdr: false (gear cooldown reduction does not apply), own: true (own button, not in the pool: Blink only).
//   2. src/combat/rules.js: SKILL_CAN[id](st, echo, ups) -> bool (resources; the cooldown, the "equipped" rule and the echo rule are checked before it),
//        SKILL_CAST[id](st, ups, maxHp, echo) -> { runesSpent, shield } (pay, set buffs and the cooldown), optional SKILL_AUTO[id](st, ups, near, echo) -> bool (AUTO casts it).
//   3. src/combat.js: SKILL_FX[id](c, h) -> the moves, damage and effects after a successful cast (c = the cast result). Return true to skip the Whispering Runes heal.
//   Then: put the id in DEFAULT_LOADOUT only if new saves must start with it (else it comes through the Skills panel); extend tests/balance.test.mjs (pool size) and tests/combat.test.mjs.
export const SKILLS = {
  runeforge: { name: 'Runeforge', runes: 2, cd: 20, duration: 10, atkBonus: 0.40, echoPct: 0.50, unlock: {}, kind: 'physical', icon: 'forge', short: 'Forge', cost: '2' },
  frenzy:    { name: 'Frenzy Sigil', runes: 3, cd: 30, duration: 8, critChance: 30, critDmg: 50, aps: 0.50, unlock: {}, kind: 'physical', icon: 'frenzy', short: 'Frenzy', cost: '3' },
  rupture:   { name: 'Rune Rupture', runesMin: 1, cd: 6, perRune: 0.90, range: 3.2, arcDeg: 140, unlock: {}, kind: 'magic', icon: 'rupture', short: 'Rupture', cost: '1+' }, // C3-4: MATK, 0.9 per Rune (was ATK, 0.6)
  blink:     { name: 'Blink Step', cd: 5, distance: 6, invuln: 0.35, unlock: {}, kind: 'physical', icon: 'blink', short: 'Blink', cost: '', own: true, cdr: false },
  echoCall:  { name: 'Echo Call', cd: 3, unlock: { stage: 1 }, kind: 'echo', icon: 'echoCall', short: 'Echo', cost: '', needsCalled: false, cdr: false },   // Batch C1: call / recall the active echoes (no Rune cost)
  // Batch C2 (approved by Jerico 2026-12-09): Guardian heal. Heal over time in % of max HP (heal power applies) + a barrier (the larger barrier wins, no stacking).
  runeMend:  { name: 'Rune Mend', runes: 2, cd: 25, healPct: 30, duration: 6, barrierPct: 10, barrierSec: 6, autoHpPct: 40, unlock: { stage: 2 }, kind: 'magic', icon: 'runeMend', short: 'Mend', cost: '2' },
  // ---- Skills build 1 steps 4 and 5 (Jerico 2026-12-12). One rune colour for every effect. Moves reuse the hero clips attack / attack2 / attack3 / spin / cast / buff / buff2 / dash.
  // Physical = ATK x STR bonus, can miss (like Rune Trail); magic = MATK (never misses). mult = x ATK or x MATK per hit. Numbers are drafts, tuned by tools/skills-sim.mjs
  // (damage per cooldown second next to Rupture, Frenzy and Runeforge). No Rune cost except Rune Nova (1+) and Rune Ward (1).
  cycloneEdge: { name: 'Cyclone Edge', cd: 8, hits: 3, mult: 1.0, radius: 3, span: 0.9, unlock: { level: 3 }, kind: 'physical', icon: 'cyclone', short: 'Cyclone', cost: '' }, // spin clip, 360 degrees, 3 hits over span s
  runeLunge:   { name: 'Rune Lunge', cd: 7, dist: 5, mult: 2.6, halfWidth: 1.2, dashSec: 0.2, unlock: { level: 5 }, kind: 'physical', icon: 'lunge', short: 'Lunge', cost: '' }, // dash clip, every enemy on the line once
  fangCombo:   { name: 'Fang Combo', cd: 9, mults: [0.75, 0.75, 1.35], gap: 0.22, clipScale: 4, unlock: { level: 7 }, kind: 'physical', icon: 'fang', short: 'Fang', cost: '' }, // attack, attack2, attack3 in the normal-attack arc; the last hit always crits
  backstep:    { name: 'Backstep', cd: 10, dist: 4, hopSec: 0.25, invuln: 0.3, nextMult: 1.5, nextSec: 2, unlock: { level: 9 }, kind: 'physical', icon: 'backstep', short: 'Back', cost: '' }, // dash clip, keeps facing; the next normal attack within nextSec deals x nextMult
  skyfallLeap: { name: 'Skyfall Leap', cd: 12, range: 7, blind: 5, mult: 4.5, radius: 2.5, leapSec: 0.45, shake: 0.12, unlock: { level: 12 }, kind: 'physical', icon: 'leap', short: 'Leap', cost: '' }, // blind = jump distance with no enemy near
  runeNova:    { name: 'Rune Nova', runesMin: 1, cd: 10, base: 0.5, perRune: 0.8, radius: 4, shake: 0.18, unlock: { level: 15 }, kind: 'magic', icon: 'nova', short: 'Nova', cost: '1+' }, // cast clip; MATK, spends all Runes like Rupture
  runeWard:    { name: 'Rune Ward', runes: 1, cd: 24, barrierPct: 20, barrierSec: 6, autoHpPct: 70, unlock: { level: 10 }, kind: 'magic', icon: 'ward', short: 'Ward', cost: '1' }, // buff clip; the larger barrier wins
  flameEdge:   { name: 'Flame Edge', cd: 18, duration: 12, burnSec: 3, unlock: { level: 16 }, kind: 'magic', icon: 'flame', short: 'Flame', cost: '' }, // buff2 clip; hero hits burn: UPGRADE_VALUES.glyphPct of the hit per second for burnSec s
  frostGlyph:  { name: 'Frost Glyph', cd: 16, duration: 4, radius: 2.5, range: 6, unlock: { level: 22 }, kind: 'magic', icon: 'frost', short: 'Frost', cost: '' }, // cast clip; slow in MONSTER_STATUS
  starfallSigil: { name: 'Starfall Sigil', cd: 18, delay: 1.0, mult: 5.5, radius: 3, range: 9, shake: 0.3, unlock: { level: 30 }, kind: 'magic', icon: 'starfall', short: 'Starfall', cost: '' }, // cast clip; marks the area, a rune meteor after delay s
  // Echo skills (kind 'echo': greyed while no echo is called). mult on an echo = x that echo's hit (its stats.atk: MATK, Echo power and level are inside it); a hero hit = x MATK x (1 + Echo power).
  echoCommand: { name: 'Echo Command', cd: 16, mult: 8, unlock: { stage: 1, level: 12 }, kind: 'echo', icon: 'command', short: 'Command', cost: '' }, // buff clip; every called echo strikes the target once
  dreadMark:   { name: 'Dread Mark', cd: 18, duration: 6, echoMult: 2, range: 10, unlock: { stage: 1, level: 16 }, kind: 'echo', icon: 'mark', short: 'Mark', cost: '' }, // cast clip; echoes deal x echoMult to the marked enemy
  soulHarvest: { name: 'Soul Harvest', cd: 18, radius: 5, mult: 3.0, healPct: 25, echoHealPct: 15, unlock: { stage: 1, level: 20 }, kind: 'echo', icon: 'soul', short: 'Harvest', cost: '' }, // cast clip; heal = % of the damage dealt (hero heal power applies; echoes heal the same share)
  echoBurst:   { name: 'Echo Burst', cd: 24, radius: 3, mult: 7, unlock: { stage: 1, level: 24 }, kind: 'echo', icon: 'burst', short: 'Burst', cost: '' }, // cast clip; the weakest echo explodes (x MATK x Echo power) and goes into recovery
  abyssGrasp:  { name: 'Abyss Grasp', cd: 22, radius: 4, range: 8, rootSec: 2, unlock: { stage: 1, level: 28 }, kind: 'echo', icon: 'grasp', short: 'Grasp', cost: '' }, // cast clip; root in MONSTER_STATUS
  shadeSwap:   { name: 'Shade Swap', cd: 14, unlock: { stage: 1, level: 32 }, kind: 'echo', icon: 'swapEcho', short: 'Swap', cost: '' }, // dash clip; the hero and an echo change places
  sovereignDomain: { name: 'Sovereign Domain', cd: 24, duration: 10, radius: 6, echoMult: 1.3, unlock: { stage: 1, level: 35 }, kind: 'echo', icon: 'domain', short: 'Domain', cost: '' }, // buff2 clip; the field follows the hero
  riseAgain:   { name: 'Rise Again', cd: 60, unlock: { stage: 1, level: 38 }, kind: 'echo', icon: 'rise', short: 'Rise', cost: '' }, // buff clip; every downed echo is back at once
};
// Monster statuses of the new skills (monsters.js; cleared on death and respawn). slow: x move speed (bossMult for a boss); root: no movement, attacks stay (a boss is rooted
// for rootBossFactor of the time); mark: set by Dread Mark (echoes deal x the mark's echoMult). Seconds come from the skill.
export const MONSTER_STATUS = { slow: { mult: 0.6, bossMult: 0.8 }, root: { bossFactor: 0.5 } };
// Page 2 auto-fill order (progress.autoFillSkills): open skills that were never offered before fill the empty page-2 slots in this order, then the rest in registry order.
export const SKILL_FILL_ORDER = ['cycloneEdge', 'skyfallLeap', 'starfallSigil', 'echoCommand', 'runeWard', 'runeNova', 'fangCombo', 'runeLunge'];

// Numbers that upgrades change (rules.js, stats.js, combat.js, hero.js). The texts in UPGRADES below must match.
export const UPGRADE_VALUES = {
  twinEchoPct: 0.75, longForgeSec: 4, sparkEchoCrit: 25, phantomEvery: 5, phantomMult: 1.5,
  wideSigilSec: 3, swiftSigilSec: 6, wardPct: 0.10, wardSec: 4, crimsonPeakCritDmg: 80, echoSigilCrits: 3, hungrySigilHeal: 1,
  quickRuptureSec: 2, deepRunesPerRune: 1.2, runeRefundRunes: 2, glyphPct: 0.2,
  quickStepSec: 1, runeTrailPct: 0.4, longShadowSec: 0.3, tailwindSec: 3, tailwindSpeed: 1.2, twinStepCharges: 2, killingStepMult: 1.5,
};

// Combat feel and hero rules (combat.js). Times in seconds.
export const COMBAT_RULES = {
  regenPct: 0.04, regenDelay: 5,        // out of combat: 4% max HP per second after 5 s without damage
  autoSkillRadius: 5, respawnDelay: 3,
  hitStop: 0.06, hitStopBoss: 0.03, hitStopHero: 0.05, // freeze on a crit / Rupture hit; hero scale during the freeze
  critShake: 0.06, ruptureShake: 0.22, shakeDecay: 0.9,
  trailFade: 0.15, ruptureRefundCd: 1, // Rupture with no target: cooldown 1 s, Runes back
};

// Upgrade forks (approved by Jerico 2026-12-09). Key: `${skill}.${tier}` -> 0|1 chosen option.
export const UPGRADES = {
  runeforge: {
    10: [{ id: 'twinEcho', name: 'Twin Echo', text: 'Echo strikes at 75% instead of 50%.' },
         { id: 'longForge', name: 'Long Forge', text: 'Runeforge lasts 4 s longer.' }],
    20: [{ id: 'sparkEcho', name: 'Spark Echo', text: 'Echo strikes have +25% crit chance.' },
         { id: 'runeThrift', name: 'Rune Thrift', text: 'The first hit after casting gives 1 Rune.' }],
    30: [{ id: 'phantomBlade', name: 'Phantom Blade', text: 'Every 5th hit sends a spectral slash for 150%.' },
         { id: 'overforge', name: 'Overforge', text: 'A Rune Rupture kill resets the Runeforge cooldown.' }],
  },
  frenzy: {
    10: [{ id: 'wideSigil', name: 'Wide Sigil', text: 'Frenzy Sigil lasts 3 s longer.' },
         { id: 'hungrySigil', name: 'Hungry Sigil', text: 'During Frenzy, crits heal 1% max HP more.' }],
    20: [{ id: 'swiftSigil', name: 'Swift Sigil', text: 'Cooldown 6 s shorter.' },
         { id: 'wardSigil', name: 'Ward Sigil', text: 'Casting gives a shield of 10% max HP for 4 s.' }],
    30: [{ id: 'crimsonPeak', name: 'Crimson Peak', text: 'Crit damage bonus +50% becomes +80%.' },
         { id: 'echoSigil', name: 'Echo Sigil', text: 'The first 3 crits give 1 extra Rune each.' }],
  },
  rupture: {
    10: [{ id: 'burningGlyph', name: 'Burning Glyph', text: 'Leaves a burning glyph for 3 s (20% per second).' },
         { id: 'cleavingRupture', name: 'Cleaving Rupture', text: 'Nearby enemies take 50% of the damage.' }],
    20: [{ id: 'runeRefund', name: 'Rune Refund', text: 'Refunds 2 Runes on a kill.' },
         { id: 'quickRupture', name: 'Quick Rupture', text: 'Cooldown 2 s shorter.' }],
    30: [{ id: 'deepRunes', name: 'Deep Runes', text: '+90% per Rune becomes +120%.' },
         { id: 'gravityRupture', name: 'Gravity Rupture', text: 'Pulls nearby enemies in before the hit.' }],
  },
  blink: {
    10: [{ id: 'quickStep', name: 'Quick Step', text: 'Cooldown 1 s shorter.' },
         { id: 'runeTrail', name: 'Rune Trail', text: 'Enemies on the path take 40%.' }],
    20: [{ id: 'longShadow', name: 'Long Shadow', text: 'Invulnerable 0.3 s longer.' },
         { id: 'tailwind', name: 'Tailwind', text: '+20% move speed for 3 s after Blink.' }],
    30: [{ id: 'twinStep', name: 'Twin Step', text: '2 charges.' },
         { id: 'killingStep', name: 'Killing Step', text: 'The guaranteed crit after Blink deals +50% damage.' }],
  },
};

// Areas: z grows to the south. Meadow south, Forest middle, Ruins north. World is 300 x 300 m centred on 0,0.
export const WORLD = { size: 300, camp: { x: 10, z: 118 } };
export const AREAS = {
  meadow: { name: 'Sunmeadow Fields', levels: [1, 10] },
  forest: { name: 'Mossveil Wood', levels: [10, 20] },
  ruins:  { name: 'Emberfall Ruins', levels: [20, 30] },
};

// Monster types. hp/atk are per-level formulas in monsters.js using these factors. eva = evasion in % (C3, HIT_RULES).
export const MONSTERS = {
  puffcap:      { name: 'Puffcap', area: 'meadow', levels: [1, 4], hp: 1.0, atk: 1.0, speed: 2.6, aggro: 7, kind: 'melee', eva: 0 },
  burrbit:      { name: 'Burrbit', area: 'meadow', levels: [4, 8], hp: 1.2, atk: 1.2, speed: 3.4, aggro: 8, kind: 'melee', eva: 5 },
  mossback:     { name: 'Mossback', area: 'meadow', levels: [10, 10], hp: 14, atk: 2.2, speed: 2.2, aggro: 10, kind: 'boss', respawn: 120, eva: 3 },
  barkling:     { name: 'Barkling', area: 'forest', levels: [10, 14], hp: 1.3, atk: 1.1, speed: 2.8, aggro: 8, kind: 'melee', eva: 2 },
  gloomwisp:    { name: 'Gloomwisp', area: 'forest', levels: [14, 18], hp: 0.9, atk: 1.3, speed: 3.0, aggro: 11, kind: 'ranged', eva: 8 },
  elderBarkling:{ name: 'Elder Barkling', area: 'forest', levels: [20, 20], hp: 16, atk: 2.4, speed: 2.4, aggro: 11, kind: 'boss', respawn: 120, eva: 3 },
  graveThrall:  { name: 'Grave Thrall', area: 'ruins', levels: [20, 23], hp: 1.2, atk: 1.1, speed: 3.0, aggro: 9, kind: 'melee', eva: 3 },
  hexCaller:    { name: 'Hex Caller', area: 'ruins', levels: [24, 27], hp: 1.0, atk: 1.4, speed: 2.6, aggro: 12, kind: 'ranged', eva: 5 },
  boneGuard:    { name: 'Bone Guard', area: 'ruins', levels: [26, 29], hp: 1.6, atk: 1.3, speed: 2.8, aggro: 9, kind: 'melee', eva: 0 },
  graveKnight:  { name: 'Grave Knight', area: 'ruins', levels: [30, 30], hp: 18, atk: 2.6, speed: 2.6, aggro: 12, kind: 'boss', respawn: 120, eva: 3 },
};
export const monsterHp = (lvl, f) => Math.round((45 + 24 * lvl + 1.2 * lvl * lvl) * f);
export const monsterAtk = (lvl, f) => Math.round((5 + 2.4 * lvl) * f);
export const monsterXp = (lvl, boss) => Math.round((10 + 5 * lvl) * (boss ? 15 : 1));
export const MONSTER_RULES = { respawn: 15, activeRadius: 45, maxActive: 15, leash: 22, attackInterval: 1.6, telegraph: 0.5,
  bossInterval: 4, bossTelegraph: 0.8, orbSpeed: 6, respawnGuard: 6, returnRegen: 0.3 };

// GLB monster models (readiness step 7, plan memory/plans/runeblade-monsters.md). A monster type uses one through `VIS[type].model` in monsters.js
// (none does by default) or, for tests only, `?montest&monmodel=<type>:<key>`. Look only: radius, speed, hp and attacks stay in MONSTERS / VIS.
//   url, animUrls: model GLB and extra GLBs whose clips are merged (tracks bind by bone name); paths relative to index.html, as HERO_MODELS.
//   scale: size in the world; yaw: radians added so the model faces +z like the other monsters (0 = the file already faces +z); outline: hull width in model units.
//   clips: role -> clip name. Required: idle, move, attack, death. Optional: combat (aggro idle, else idle), run (chase, else move), hit (none: the white flash only),
//     attack2, skill (not used yet). The attack clip is stretched to the telegraph by monsters.js.
//   speed: role -> extra timeScale (not the attack). Rules and checks: src/monsters/rules.js, tests/monster-models.test.mjs.
export const MONSTER_MODELS = {
  // Mesh2Motion stock fox (CC0), test fixture for the loader only, not a game creature. Measured: model 0.51 x 1.69 x 3.59 m, nose at +z (head bone z 0.97, tail tip -2.07),
  // so yaw 0; scale 0.5 gives 0.85 m at the ears and 1.8 m nose to tail: knee height next to the 2.4 m hero. No hit clip.
  m2mFoxTest: {
    name: 'Mesh2Motion fox (test)', url: 'art/monsters/m2m-fox-test/source/model.glb', scale: 0.5, yaw: 0, outline: 0.04,
    animUrls: ['idle', 'idle-alert', 'walk', 'run', 'bite', 'howl', 'death'].map(n => `art/monsters/m2m-fox-test/source/${n}.glb`),
    clips: { idle: 'Idle', combat: 'Idle Alert', move: 'Walk', run: 'Run', attack: 'Bite', skill: 'Howl', death: 'Death' },
  },
};

export const CAMERA = { pitch: 45, heroShareFar: 0.15, heroShareNear: 0.40, defaultT: 0.5 };

// ---------------------------------------------------------------- equipment and loot (Batch B, approved by Jerico 2026-12-09)
// Rune Echoes (Batch C) are NOT loot: they will come from echoes.js on 'bossDeath', never from these tables.
// Values are for an Epic item at ITEM_RULES.refLevel with the best roll. Percent stats are percent points.
// main = value as a slot's primary stat, sub = value as a random secondary stat (null = never rolls there).
// active: false = kept for a later batch: never rolled, and removed from loaded items until it is active.
// C3 (approved by Jerico 2026-12-09): range = the stat rolls in CRIT_RANGES (by rarity, x item level factor) instead of main / sub x rarity f.
export const AFFIXES = {
  atkFlat:      { label: 'Attack', unit: '', int: true, main: 17, sub: 10 },
  atkPct:       { label: 'Attack', unit: '%', main: null, sub: 3.5 },
  matkFlat:     { label: 'Magic attack', unit: '', int: true, main: 17, sub: 10 }, // C3: MATK; main stat of a rune focus weapon
  magic:        { label: 'Magic power', unit: '%', main: 15, sub: 5 },  // C3: x MATK (Rupture, Cleaving, Burning Glyph). Applied once, in derive.
  dmgReduction: { label: 'Defense', unit: '%', main: 3.5, sub: 1.5 },     // shown as Defense, works as damage reduction
  maxHp:        { label: 'Max HP', unit: '', int: true, main: 60, sub: 25 },
  aps:          { label: 'Attack speed', unit: '%', main: 5, sub: 2.5 },
  moveSpeed:    { label: 'Move speed', unit: '%', main: 8, sub: 4 },
  critChance:   { label: 'Crit chance', unit: '%', range: true },
  critDmg:      { label: 'Crit damage', unit: '%', range: true },
  lifesteal:    { label: 'Lifesteal', unit: '%', main: null, sub: 1.2 },
  healPower:    { label: 'Heal power', unit: '%', main: null, sub: 10 },
  echoPower:    { label: 'Echo power', unit: '%', main: null, sub: 10 },  // Batch C1: +% echo damage and echo max HP
  hit:          { label: 'Accuracy', unit: '%', main: null, sub: 8 },     // C3: HIT
  flee:         { label: 'Evasion', unit: '%', main: null, sub: 5 },      // C3: FLEE
  cdr:          { label: 'Cooldown reduction', unit: '%', main: null, sub: 6 }, // C3: all skills except Blink and Echo Call, cap STAT_RULES.cdrCap
  str:          { label: 'STR', unit: '', int: true, main: null, sub: 8 },  // C3: attribute points from gear
  agi:          { label: 'AGI', unit: '', int: true, main: null, sub: 8 },
  int:          { label: 'INT', unit: '', int: true, main: null, sub: 8 },
  dex:          { label: 'DEX', unit: '', int: true, main: null, sub: 8 },
  luk:          { label: 'LUK', unit: '', int: true, main: null, sub: 8 },
  vit:          { label: 'VIT', unit: '', int: true, main: null, sub: 8 },
};
// Crit rolls at ITEM_RULES.refLevel by rarity [low, high] (x item level factor). A secondary stat rolls the whole range; the main stat
// of the Ring (crit chance) and the Charm (crit damage) rolls the top half. Common items have no secondary stats.
export const CRIT_RANGES = {
  critChance: { common: [0, 1], uncommon: [1, 3], rare: [3, 6], epic: [6, 10], legendary: [10, 15], mythic: [15, 20] },
  critDmg:    { common: [0, 3], uncommon: [3, 8], rare: [8, 15], epic: [15, 25], legendary: [25, 40], mythic: [40, 60] },
};
// Slot order = Bag panel order. main = primary affix key. alt = a second main stat that rolls with chance altChance (C3: rune focus weapon).
// pref = preferred secondary stats (weight ITEM_RULES.prefWeight, every other stat weight 1; no stat is locked out of a slot).
export const SLOTS = {
  weapon:   { name: 'Weapon', main: 'atkFlat', alt: 'matkFlat', altChance: 0.25, pref: ['critChance', 'critDmg', 'hit', 'atkPct', 'magic', 'str', 'int'] },
  helmet:   { name: 'Helmet', main: 'dmgReduction', pref: ['int', 'vit', 'cdr'] },
  chest:    { name: 'Chest Armor', main: 'maxHp', pref: ['vit', 'dmgReduction', 'healPower'] },
  gloves:   { name: 'Gloves', main: 'aps', pref: ['str', 'dex', 'hit', 'critDmg'] },
  boots:    { name: 'Boots', main: 'moveSpeed', pref: ['agi', 'vit', 'flee'] },
  necklace: { name: 'Necklace', main: 'magic', pref: ['critChance', 'critDmg', 'matkFlat', 'flee'] },
  ring:     { name: 'Ring', main: 'critChance', pref: ['critDmg', 'atkFlat', 'hit', 'luk'] },
  charm:    { name: 'Charm', main: 'critDmg', pref: ['echoPower', 'healPower', 'cdr'] },
};
// w = drop weight on normal kills (casual review 2026-12-09: 30/27/25/12/6), f = value factor, subs = number of secondary stats, salvage = Rune Shards (x item level factor).
export const RARITIES = {
  common:    { name: 'Common', color: '#c9d1db', w: 30, f: 0.55, subs: 0, salvage: 1 },
  uncommon:  { name: 'Uncommon', color: '#5be08a', w: 27, f: 0.7, subs: 1, salvage: 3 },
  rare:      { name: 'Rare', color: '#4aa8ff', w: 25, f: 0.85, subs: 2, salvage: 8 },
  epic:      { name: 'Epic', color: '#b67bff', w: 12, f: 1.0, subs: 3, salvage: 20 },
  legendary: { name: 'Legendary', color: '#ff9a2e', w: 6, f: 1.15, subs: 4, salvage: 45 },  // C3: 4 secondary stats (was 3)
  mythic:    { name: 'Mythic', color: '#ff4d5e', w: 0, f: 1.3, subs: 5, salvage: 100 }, // Batch C2: endgame tier, never from normal kills (w 0): see MYTHIC
};
export const ITEM_RULES = {
  refLevel: 30,            // item level where values = the AFFIXES table (the highest monster level now)
  minLevelF: 0.25,         // level factor = minLevelF + (1 - minLevelF) * ilvl / refLevel
  maxIlvl: 40, rollMin: 0.5, // value = table x level factor x rarity f x roll (rollMin..1). C3: 0.5 (was 0.7) for a wider quality spread
  prefWeight: 3,           // C3: weight of a slot's preferred secondary stats (SLOTS pref); other stats weight 1
  bagSize: 60, pickupRadius: 1.5,
  groundMax: 12,           // more Common-Epic items than this on the ground: the lowest is salvaged (with a toast)
  groundShown: 60,         // items drawn on the ground; protected items above this wait in the save and appear as room frees up
  caps: { lifesteal: 5, moveSpeed: 30 },   // gear totals
  uniqueColor: '#ffd65a', uniqueSalvage: 60,
  salvageLevelF: 20,       // shards = rarity salvage x (1 + ilvl / salvageLevelF), rounded
};
// Loot tables per monster type. Missing fields come from `default`. slots = weights (a missing slot = 1).
// items = item rolls per kill (default 1). Bosses: chance 1, 2 items, rarity = their own weights (Rare+ only),
// unique = UNIQUES key (first kill always, then uniqueChance). Casual review 2026-12-09: normal chance 0.40, boss 2 items 60/30/10, repeat unique 0.5.
// Boss theme slots weight 3 (D6, Jerico 2026-12-12; tests/d6-boss-sim.txt): about half the boss items come from the 2 theme slots.
export const LOOT_TABLES = {
  default:       { chance: 0.40, items: 1, slots: {} },
  puffcap:       { slots: { charm: 1.5, necklace: 1.5 } },
  burrbit:       { slots: { boots: 1.5, gloves: 1.5 } },
  barkling:      { slots: { chest: 1.5, helmet: 1.5 } },
  gloomwisp:     { slots: { necklace: 2, ring: 1.5 } },
  graveThrall:   { slots: { weapon: 1.5, gloves: 1.5 } },
  hexCaller:     { slots: { necklace: 2, charm: 1.5 } },
  boneGuard:     { slots: { helmet: 2, chest: 1.5 } },
  mossback:      { chance: 1, items: 2, slots: { chest: 3, helmet: 3 }, rarity: { rare: 60, epic: 30, legendary: 10 }, unique: 'mossheart', uniqueChance: 0.5 },
  elderBarkling: { chance: 1, items: 2, slots: { necklace: 3, ring: 3 }, rarity: { rare: 60, epic: 30, legendary: 10 }, unique: 'barkwhisper', uniqueChance: 0.5 },
  graveKnight:   { chance: 1, items: 2, slots: { weapon: 3, gloves: 3 }, rarity: { rare: 60, epic: 30, legendary: 10 }, unique: 'gravebrand', uniqueChance: 0.5 },
};
// Area uniques: fixed stats, rebuilt from this table on load. passive = UNIQUE_PASSIVES key (Batch C2).
export const UNIQUES = {
  mossheart:   { name: 'Mossheart Plate', slot: 'chest', ilvl: 10, passive: 'mossguard', main: 38, subs: { healPower: 7, dmgReduction: 1, lifesteal: 0.7 } },
  barkwhisper: { name: 'Barkwhisper Pendant', slot: 'necklace', ilvl: 20, passive: 'whisperingRunes', main: 15, subs: { critChance: 11, healPower: 10, moveSpeed: 4 } }, // C3: crit at the top of the new Legendary range (was 2)
  gravebrand:  { name: 'Gravebrand', slot: 'weapon', ilvl: 30, passive: 'graveHunger', main: 20, subs: { critDmg: 40, lifesteal: 1.6, atkPct: 4.5 } },     // C3: was 8
};
// ---------------------------------------------------------------- Rune Echoes and awakening (Batch C1, approved by Jerico 2026-12-09)
// Casual rules: no excessive farming. Echoes are not loot (never in LOOT_TABLES / rollDrops).
export const ECHO_RULES = {
  chanceNormal: 0.05, chanceBoss: 1,  // extraction chance on a kill (any killer), also before summoning is unlocked
  maxLevel: 10,
  xpToNext: L => 15 * L,              // echo XP points from level L to L+1 (total to level 10 = 675)
  killXp: 1, bossKillXp: 10,          // to each echo in the active slots, per kill (any killer)
  dupXp: 20, bossDupXp: 60,           // an extraction of an echo already in the roster feeds that echo
  levelPower: 0.035,                  // +3.5 % echo damage and max HP per level above 1 (level 10 = x1.315)
  recover: 20,                        // s: a downed echo comes back next to the hero
  follow: 2.6,                        // m behind the hero (formation slots)
  leash: 14, teleport: 25,            // m from the hero: drop the target / teleport next to the hero
  engageRadius: 10, targetMemory: 3,  // echoes attack the hero's last hit target (3 s) or the nearest aggro monster within 10 m of the hero
  thinkHz: 10,                        // target search rate
  speedMult: 1.1, sprintMult: 1.5,    // x hero move speed; sprint when farther than 2 x follow
  maxRigs: 15,                        // monsters + echoes with a rig (MONSTER_RULES.maxActive)
  viewRadius: 25,                     // monsters within this of the hero, or in a fight, keep their rig before an echo gets one
};
// Roles. dps = single-target DPS as a share of the hero's normal-attack DPS (ATK x attack speed x average crit, no buffs),
// so the share stays the same at every hero level (echo-sim 2026-12-09). Per-hit damage = that DPS spread over `interval`
// (boss: over its hits and its slam). Echoes do not crit. hp = share of hero max HP.
// Targets (Jerico 2026-12-09): 1 / 2 / 3 / 4 damage echoes = 10-15 / 20-25 / 30-40 / 40-50 % of hero DPS (echo level 3-10, no Echo power gear).
export const ECHO_ROLES = {
  melee:  { name: 'Melee',  dps: 0.095, interval: 1.2, range: 1.9, hp: 0.5 },
  ranged: { name: 'Ranged', dps: 0.095, interval: 1.6, range: 7, hp: 0.35 },
  tank:   { name: 'Tank',   dps: 0.05,  interval: 1.4, range: 1.9, hp: 1.2, reduction: 30, taunt: { every: 8, radius: 6, time: 4 } },
  healer: { name: 'Healer', dps: 0.035, interval: 1.6, range: 6, hp: 0.4, heal: { every: 2.5, pct: 2 } }, // % of the target's max HP: hero below 90 %, else the lowest echo below 70 %
  boss:   { name: 'Boss',   dps: 0.095, interval: 1.4, range: 2.2, hp: 0.8, slam: { every: 7, radius: 3, mult: 2 } }, // slam = 2 hits' damage on all monsters in radius
};
// Echo role by source monster type (all 10 types can give an echo).
export const ECHO_SOURCES = {
  puffcap: 'healer', burrbit: 'melee', barkling: 'melee', gloomwisp: 'ranged', graveThrall: 'melee', hexCaller: 'ranged', boneGuard: 'tank',
  mossback: 'boss', elderBarkling: 'boss', graveKnight: 'boss',
};
export const ECHO_LOOK = { color: '#3fd8ff', bossScale: 0.6 };
// Awakening stages (Jerico 2026-12-09): each needs the level and the boss kill (or the trial). Old saves keep every skill and fork.
export const AWAKENING = [
  { id: 'runeKnight',    name: 'Rune Knight',    level: 1,  boss: null,            slots: 3, echoes: 0 },
  { id: 'runeAwakening', name: 'Rune Awakening', level: 10, boss: 'mossback',      slots: 4, echoes: 1 }, // 4th skill slot + Echo Call
  { id: 'soulAwakening', name: 'Soul Awakening', level: 20, boss: 'elderBarkling', slots: 4, echoes: 2 },
  { id: 'runeAscension', name: 'Rune Ascension', level: 30, boss: 'graveKnight',   slots: 4, echoes: 3 },
  { id: 'runeSovereign', name: 'Rune Sovereign', level: 40, trial: true,           slots: 4, echoes: 4, aura: true }, // 4th echo: subject to the perf check
];
// Awakening Trial: a stronger Grave Knight echo, started from the Echoes panel (L40 + Rune Ascension), not in the camp.
// Loot: the normal Grave Knight table at level 30 (no item level above 30 in C1).
export const TRIAL = { name: 'Sovereign Echo', base: 'graveKnight', level: 40, hpMult: 1.0, atkMult: 0.85, campDist: 25, failDist: 40, lootLevel: 30 }; // casual: tuned by echo-sim
export const SKILL_POOL = Object.keys(SKILLS).filter(id => !SKILLS[id].own); // from the SKILLS registry (Batch C2: 5 skills); Blink stays on its own button
export const LOADOUT_SIZE = 4;                // skills on one page
export const DEFAULT_LOADOUT = ['runeforge', 'frenzy', 'rupture', 'echoCall']; // page 1 of a new save (the C1 skills); every other skill comes through the Skills panel
export const SKILL_PAGE2_LEVEL = 20;          // hero level that opens skill page 2 (4 more equipped skills, swap button on the HUD)
export const SKILL_STAGE = Object.fromEntries(SKILL_POOL.filter(id => SKILLS[id].unlock?.stage).map(id => [id, SKILLS[id].unlock.stage])); // awakening stage that opens a skill: { echoCall: 1, runeMend: 2 } (Rune Mend: Soul Awakening, D1)

// ---------------------------------------------------------------- Batch C2 (approved by Jerico 2026-12-09)
// Unique passives: only while the unique is equipped. Barriers use the hero shield: the larger barrier wins (no stacking).
export const UNIQUE_PASSIVES = {
  mossguard:       { name: 'Mossguard', text: 'A hit that leaves you below 40% HP gives a barrier of 15% max HP for 6 s. Once every 30 s.', hpPct: 40, barrierPct: 15, sec: 6, cd: 30 },
  whisperingRunes: { name: 'Whispering Runes', text: 'Each Rune spent on a skill heals 2% max HP.', healPct: 2 },
  graveHunger:     { name: 'Grave Hunger', text: 'Each kill gives +3% Attack for 8 s, up to 5 stacks. A new kill refreshes the time.', atkPct: 3, sec: 8, max: 5 },
};
// Rune Shard Enhancement: per equipment slot (D3), never fails (D4). Level N adds N x perLevel to the main stat of the item in the slot.
// cost(n) = Rune Shards for the step from n - 1 to n (one step, not the total).
// C3 milestones: at +5 / +10 / +15 the secondary stats of the item in the slot x milestones[n]; at +15 also the slot mastery (added
// while the slot holds an item; percent points, atkPct and aps as in AFFIXES). Approved by Jerico 2026-12-09 (C3-15: accepted as simulated).
export const ENHANCE = { max: 15, perLevel: 0.04, cost: n => 10 + 5 * n * n, milestones: { 5: 1.04, 10: 1.08, 15: 1.12 },
  mastery: { weapon: { atkPct: 2, magic: 2 }, helmet: { dmgReduction: 4 }, chest: { hpPct: 8 }, gloves: { aps: 2 }, boots: { flee: 3 }, necklace: { magic: 2 }, ring: { critChance: 1 }, charm: { critDmg: 6 } } };
// Mythic drops (D5): only from this boss, only at this awakening stage or higher. One of its boss items becomes Mythic with chance
// base + pityStep x (kills without a Mythic); after a Mythic the count starts again. Slot: a slot with no Mythic in the bag or equipment first.
// later (D8, Jerico 2026-12-09: first Mythic 30-60 min, full set 10-15 h): once the hero owns a Mythic, the chance is later.base + later.pityStep x kills
// without one, and the later.sureAt-th kill without one always gives it.
export const MYTHIC = { boss: 'graveKnight', stage: 4, base: 0.02, pityStep: 0.01, later: { base: 0.02, pityStep: 0, sureAt: 50 }, missingSlotFirst: true };

// Base names by slot for item level 1-9, 10-19, 20+.
export const ITEM_NAMES = {
  weapon: ['Squire Blade', 'Runesteel Blade', 'Emberbrand Blade'], focus: ['Etched Focus Blade', 'Runecaller Blade', 'Emberglyph Blade'], helmet: ['Leather Cap', 'Warden Helm', 'Ember Helm'],
  chest: ['Padded Vest', 'Warden Mail', 'Ember Plate'], gloves: ['Cloth Wraps', 'Warden Gauntlets', 'Ember Gauntlets'],
  boots: ['Walking Boots', 'Warden Greaves', 'Ember Greaves'], necklace: ['Bone Pendant', 'Rune Pendant', 'Ember Amulet'],
  ring: ['Copper Ring', 'Rune Ring', 'Ember Signet'], charm: ['Lucky Stone', 'Rune Charm', 'Ember Sigil'],
};
