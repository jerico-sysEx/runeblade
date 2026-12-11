// Rune Rupture effect "A3" (approved by Jerico 2026-12-12; test page art/vfx/ground-smash-ab/, review-a3.md): ground fissure fan, dust, flame tongues,
// crown burst, debris and an impact-frame post pass (ink frame, colour frame, flash and tint). Port of fxA3.js for the game.
// Everything is built once in createRupture(): meshes, materials, 4 sprite batches and the rock InstancedMesh are pooled, a cast allocates nothing.
// t = 0 is the blade contact. play() restarts it; the effect hides itself (root.visible = false, pass.enabled = false: 0 draw calls) when it ends.
// Range and arc come from SKILLS.rupture (config.js), so the picture always matches the hit area.
import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SKILLS } from '../config.js';

export const RUPTURE_RANGE = SKILLS.rupture.range;
export const RUPTURE_HALF_ARC = THREE.MathUtils.degToRad(SKILLS.rupture.arcDeg / 2);
const PLANT_DIST = 2.69;   // m in front of the hero: where the blade meets the ground in the approved test (MX_Cast clip); crown and impact-frame centre
const EFFECT_END = 1.4;    // s, Rune 5
const ROCK_CAPACITY = 22;
const FLAME_CAPACITY = 13;
const clamp = THREE.MathUtils.clamp;
const mix = THREE.MathUtils.lerp;
const smooth = THREE.MathUtils.smoothstep;
const out = x => 1 - (1 - clamp(x, 0, 1)) ** 3;
const pulse = (t, rise, release, end) => smooth(t, 0, rise) * (1 - smooth(t, release, end));
const vertexShader = 'varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';

const FOOTPRINT = `
uniform sampler2D uFissure;
uniform float uRange, uHalfArc;
float fan(vec2 p){
  return (1.-smoothstep(uHalfArc-.045,uHalfArc,abs(atan(p.x,max(p.y,.001)))))
    * (1.-smoothstep(uRange-.055,uRange,length(p))) * step(0.,p.y);
}
vec4 fissure(vec2 p){
  vec2 uv=vec2(p.x/5.8+.5,p.y/uRange);
  return texture2D(uFissure,clamp(uv,0.,1.))*fan(p);
}
`;

const GROUND = `
varying vec2 vUv;
uniform float uAge, uRunes, uAfterglow;
${FOOTPRINT}
float stroke(float x,float w){return 1.-smoothstep(w,w+max(fwidth(x),.004),abs(x));}
float ease(float x){return 1.-pow(1.-clamp(x,0.,1.),2.);}
void main(){
  vec2 p=(vUv-.5)*(uRange*2.);
  float t=uAge,r=length(p),a=atan(p.x,max(.001,p.y)), mask=fan(p);
  if(mask<=0.) discard;
  float n=(uRunes-1.)/4.;
  vec3 gold=vec3(1.9,.85,.21),red=vec3(.92,.081,.038),ivory=vec3(2.1,1.69,1.06);
  float wind=smoothstep(-.26,-.08,t);
  float edge=stroke(r-(uRange-.04),.015);
  float borders=stroke((abs(a)-uHalfArc+.025)*r,.012)*smoothstep(.34,.65,r)*mask;
  vec3 light=(gold*edge*.52+red*borders*.48)*wind*(1.-smoothstep(-.01,.10,t));
  // Ground seal: indexed chevrons, with one gold stamp per spent Rune.
  vec2 s=p-vec2(0.,1.18);
  float sr=length(s),sa=atan(s.x,s.y);
  float sf=fract(sa/6.2831853+.5);
  float cell=floor(sf*5.), side=fract(sf*5.)-.5;
  float stamp=stroke(sr-(.47+abs(side)*.16),.021)*step(abs(side),.28);
  float seal=stroke(sr-.60,.012)*step(.08,abs(side))+stroke(sr-.37,.012)*.50;
  float ink=step(sf,clamp((t+.25)/.21,0.,1.))*(1.-smoothstep(.20,min(.66,uAfterglow),t));
  light+=ink*(seal*gold*.7+stamp*mix(red*.75,ivory,step(cell+.5,uRunes)));
  float alpha=0.; vec3 color=vec3(0.);
  if(t>=0.){
    vec4 f=fissure(p);
    float reveal=1.-smoothstep(.0,.19,r-uRange*ease(t/.18));
    float cool=smoothstep(.12,uAfterglow*.83,t);
    vec3 fracture=mix(f.rgb*(1.05+.66*n),f.rgb*vec3(.68,.36,.32),cool);
    alpha=f.a*reveal*(1.-smoothstep(uAfterglow*.50,uAfterglow,t))*.90;
    color=fracture*alpha;
    float waveTime=mix(.21,.32,n);
    float wave=uRange*ease(t/waveTime);
    float beat=(1.-smoothstep(waveTime*.65,waveTime,t))*smoothstep(0.,.021,t);
    float shoulder=(r-wave+.11)/.12;
    // Leading ring: gold edge (not ivory, so bloom does not turn it white), thin; Rune power goes to the warm red shoulder.
    light+=(gold*.62*stroke(r-wave,mix(.020,.026,n))*(1.+.10*n)
      +red*.42*(1.+.80*n)*exp(-shoulder*shoulder))*beat;
    if(uRunes>=4.){
      float secondaryAge=t-.16;
      float wave2=uRange*ease(secondaryAge/.42);
      float beat2=smoothstep(0.,.07,secondaryAge)*(1.-smoothstep(.29,.42,secondaryAge));
      float trail=(r-wave2+.09)/.135;
      light+=(gold*.70*stroke(r-wave2,.020)+red*.60*exp(-trail*trail))*beat2*n;
    }
  }
  gl_FragColor=vec4(color+light*mask,alpha);
}`;

export const RupturePost = {
  vertexShader,
  uniforms: {
    tDiffuse: { value: null }, tDepth: { value: null }, uFissure: { value: null },
    uCenter: { value: new THREE.Vector2() }, uAspect: { value: 1 },
    uMode: { value: 0 }, uWash: { value: 0 }, uTint: { value: 0 },
    uCamWorld: { value: new THREE.Matrix4() }, uProjInv: { value: new THREE.Matrix4() },
    uWorldToFan: { value: new THREE.Matrix4() },
    tMask: { value: null },
    uRange: { value: RUPTURE_RANGE }, uHalfArc: { value: RUPTURE_HALF_ARC },
  },
  fragmentShader: `
    varying vec2 vUv;
    uniform sampler2D tDiffuse,tDepth,tMask;
    uniform vec2 uCenter;
    uniform float uAspect,uMode,uWash,uTint;
    uniform mat4 uCamWorld,uProjInv,uWorldToFan;
    ${FOOTPRINT}
    vec3 worldAt(vec2 uv,float depth){
      vec4 p=uProjInv*vec4(uv*2.-1.,depth*2.-1.,1.);
      return (uCamWorld*vec4(p.xyz/p.w,1.)).xyz;
    }
    float viewDist(float d){
      vec4 p=uProjInv*vec4(0.,0.,d*2.-1.,1.);
      return -p.z/p.w;
    }
    // tMask = depth of the characters only (hero, monsters, echoes), made for the ink frame only.
    // A fighter is a silhouette where it is in front of, or at, the main surface; where a tree or rock hides it, it stays paper.
    float solid(vec2 uv){
      float m=texture2D(tMask,uv).r;
      if(m>.99999) return 0.;
      return step(viewDist(m),viewDist(texture2D(tDepth,uv).r)+.05);
    }
    float hash(float x){return fract(sin(x*52.711)*41281.63);}
    void main(){
      vec3 scene=texture2D(tDiffuse,vUv).rgb;
      vec3 c=scene*mix(vec3(1.),vec3(1.12,.94,.88),uTint);
      if(uMode>.5){
        vec2 q=(vUv-uCenter)*vec2(uAspect,1.);
        float r=length(q),theta=atan(q.y,q.x);
        float spokes=theta*9.55,cell=floor(spokes),n=hash(cell);
        float start=mix(.10,.48,hash(cell+27.));
        float seam=abs(fract(spokes)-.5);
        float w=mix(.035,.27,n)*smoothstep(.02,.9,r);
        float ray=(1.-smoothstep(w,w+max(.012,fwidth(spokes)),seam))
          *smoothstep(start,start+.055,r)*step(.22,n);
        vec3 ink=vec3(.018,.021,.036),paper=vec3(.97,.86,.66);
        if(uMode<1.5){
          vec2 px=1.5/vec2(textureSize(tDepth,0));
          float silhouette=max(solid(vUv),max(
            max(solid(vUv+vec2(px.x,0.)),solid(vUv-vec2(px.x,0.))),
            max(solid(vUv+vec2(0.,px.y)),solid(vUv-vec2(0.,px.y)))));
          vec3 eye=uCamWorld[3].xyz;
          vec3 direction=normalize(worldAt(vUv,1.)-eye);
          float crackInk=0.;
          vec3 eyeL=(uWorldToFan*vec4(eye,1.)).xyz,dirL=mat3(uWorldToFan)*direction;
          if(dirL.y<-.001){
            vec3 local=eyeL-dirL*(eyeL.y/dirL.y);
            crackInk=smoothstep(.12,.48,fissure(vec2(local.x,-local.z)).a);
          }
          c=mix(paper,ink,max(silhouette,crackInk));
          c=mix(c,mix(ink,paper,silhouette),ray);
          float inkRing=1.-smoothstep(.006,.016,abs(r-.085));
          c=mix(c,ink,inkRing);
          c=mix(c,vec3(4.5,4.2,3.6),1.-smoothstep(.04,.058,r));
        }else{
          float core=1.-smoothstep(.023,.047,r);
          float ring=(1.-smoothstep(.005,.011,abs(r-.063)))*(.75+.25*n);
          vec3 rayColor=mix(vec3(1.12,.093,.038),vec3(2.1,1.21,.42),hash(cell+71.));
          rayColor=mix(rayColor,ink,step(.77,n)*.95);
          c=mix(c*vec3(1.08,.76,.65)*.75,rayColor,ray*.84);
          c=mix(c,vec3(1.95,1.07,.32),ring*.54);
          float star=(exp(-abs(q.x)*61.-abs(q.y)*10.)
            +exp(-abs(q.y)*65.-abs(q.x)*8.))*(1.-smoothstep(0.,.36,r));
          c+=vec3(2.2,1.53,.76)*(core+star*.75);
        }
      }else{
        vec2 q=(vUv-uCenter)*vec2(uAspect,1.);
        c+=vec3(1.,.69,.36)*uWash*(.14+.86*exp(-dot(q,q)*13.));
      }
      gl_FragColor=vec4(c,1.);
    }`,
};

const rand = seed => {
  let state = seed;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
};

// The impact-frame pass. Add it to the composer between the bloom and the OutputPass; it stays disabled until a cast turns it on.
// It reads the scene depth, so both ping-pong targets of the composer get a DepthTexture here (a texture instead of a renderbuffer, same size).
export function createRupturePass(composer) {
  for (const target of [composer.renderTarget1, composer.renderTarget2]) target.depthTexture = new THREE.DepthTexture(1, 1);
  const pass = new ShaderPass(RupturePost);
  pass.enabled = false;
  pass.prepare = null; // set by createRupture: fills the per-frame uniforms right before the pass draws (camera matrices are final then)
  pass.mask = null;    // set by createRupture: renders the terrain-free depth mask (ink frame only)
  pass.maskStats = { ms: 0, calls: 0, renders: 0 }; // last mask render: CPU ms and draw calls (for tests)
  const render = pass.render.bind(pass);
  pass.render = (renderer, writeBuffer, readBuffer, deltaTime, maskActive) => {
    pass.uniforms.tDepth.value = readBuffer.depthTexture;
    pass.prepare?.(pass.uniforms);
    if (pass.uniforms.uMode.value === 1) pass.mask?.(renderer, readBuffer); // the extra depth render: ink frame only
    render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
  };
  return pass;
}

// base = URL of the folder with fissure / crown / dust / spark .png. pass = createRupturePass() result or null (no impact frames).
// characters(out) pushes the roots that count as fighters in the ink frame (hero, live monsters, echoes); none given = an empty mask.
export async function createRupture({ scene, camera, pass = null, base, characters = null }) {
  const loader = new THREE.TextureLoader();
  const [fissure, crown, dust, spark] = await Promise.all(
    ['fissure', 'crown', 'dust', 'spark'].map(async name => {
      const tex = await loader.loadAsync(base + name + '.png');
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    })
  );
  const LIMIT = RUPTURE_RANGE - .19;
  const root = new THREE.Group();
  root.name = 'ruptureFx';
  root.visible = false;
  scene.add(root);
  const groundUniforms = {
    uAge: { value: -9 }, uRunes: { value: 5 }, uAfterglow: { value: EFFECT_END }, uFissure: { value: fissure },
    uRange: { value: RUPTURE_RANGE }, uHalfArc: { value: RUPTURE_HALF_ARC },
  };
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(RUPTURE_RANGE * 2, RUPTURE_RANGE * 2),
    new THREE.ShaderMaterial({
      uniforms: groundUniforms, vertexShader, fragmentShader: GROUND,
      transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = .038;
  ground.renderOrder = 2;
  root.add(ground);

  const plane = new THREE.PlaneGeometry(1, 1);
  function batch(map, capacity, order, blending = THREE.NormalBlending) {
    const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending });
    const mesh = new THREE.InstancedMesh(plane, material, capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    mesh.count = 0;
    mesh.visible = false;
    root.add(mesh);
    return mesh;
  }
  const plumes = batch(dust, 9, 3);
  const blades = batch(spark, 45, 6, THREE.AdditiveBlending);
  blades.material.color.setRGB(1.55, 1.18, .78);
  const flames = batch(crown, FLAME_CAPACITY, 4);
  flames.material.color.setRGB(1.6, 1.02, .74);
  const burstMaterial = new THREE.MeshBasicMaterial({ map: crown, transparent: true, depthWrite: false });
  const burst = new THREE.Mesh(plane, burstMaterial);
  burst.renderOrder = 5;
  burst.visible = false;
  root.add(burst);

  const ramp = new THREE.DataTexture(new Uint8Array([75, 145, 232, 255]), 4, 1, THREE.RedFormat);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
  ramp.needsUpdate = true;
  // Rocks: jagged low-poly chunks (jittered icosahedron, flat faces) in dark earth tones, so they read as stone, not dust.
  const rockGeo = new THREE.IcosahedronGeometry(1, 0);
  const rp = rockGeo.attributes.position;
  for (let v = 0; v < rp.count; v++) {
    const k = .62 + .5 * Math.abs(Math.sin(rp.getX(v) * 12.9898 + rp.getY(v) * 78.233 + rp.getZ(v) * 37.719) * 43758.5453 % 1);
    rp.setXYZ(v, rp.getX(v) * k, rp.getY(v) * k, rp.getZ(v) * k);
  }
  rockGeo.computeVertexNormals();
  const rocks = new THREE.InstancedMesh(rockGeo,
    new THREE.MeshToonMaterial({ gradientMap: ramp, emissive: 0xb32912 }), ROCK_CAPACITY); // the faces are flat already: IcosahedronGeometry is not indexed, so computeVertexNormals gives one normal per face
  rocks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  rocks.frustumCulled = false;
  rocks.count = 0;
  rocks.visible = false;
  root.add(rocks);
  const random = rand(594);
  const makeSeeds = count => Array.from({ length: count }, () => Array.from({ length: 7 }, random));
  const sparkSeeds = makeSeeds(36), dustSeeds = makeSeeds(9), rockSeeds = makeSeeds(ROCK_CAPACITY);
  makeSeeds(12); // the test page's 12 anticipation seeds: drawn and dropped, so the flame seeds below stay the same
  const flameSeeds = makeSeeds(FLAME_CAPACITY);
  const tint = new THREE.Color();
  for (let i = 0; i < ROCK_CAPACITY; i++) rocks.setColorAt(i, tint.setHSL(.05 + rockSeeds[i][0] * .05, .22 + rockSeeds[i][1] * .14, .08 + rockSeeds[i][1] * .08));

  const dim = new THREE.Object3D();
  const billboard = new THREE.Quaternion(), rootInv = new THREE.Quaternion();
  const zAxis = new THREE.Vector3(0, 0, 1), roll = new THREE.Quaternion();
  const hitPoint = new THREE.Vector3(), screen = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const inverse = new THREE.Matrix4();
  let runes = 5, strength = 1, age = 99, afterglow = EFFECT_END, inkEnd = .075, colourEnd = .110, active = false, impactOn = false;
  let mode = 0, tintAmt = 0, wash = 0, live = 0;

  function place(mesh, slot, x, y, z, w, h, angle = 0) {
    dim.position.set(x, y, z);
    dim.quaternion.copy(billboard).multiply(roll.setFromAxisAngle(zAxis, angle));
    dim.scale.set(w, h, 1);
    dim.updateMatrix();
    mesh.setMatrixAt(slot, dim.matrix);
  }
  function finishBatch(mesh, count) {
    mesh.count = count;
    mesh.visible = count > 0;
    if (count > 0) mesh.instanceMatrix.needsUpdate = true;
    live += count;
  }
  function updateLayers() {
    const t = age;
    live = 0;
    ground.visible = t < afterglow;
    groundUniforms.uAge.value = t;

    // Sparks: delayed and staggered, a few of them embers that rise slowly.
    let count = 0;
    const sparkN = 12 + 4 * runes;
    for (let i = 0; i < sparkN; i++) {
      const s = sparkSeeds[i], a = s[0], b = s[1], c = s[2], d = s[3], e = s[4], f = s[5], g = s[6];
      const ember = i % 4 === 0;
      const start = ember ? mix(.12, .32, a) * mix(1, 1.6, strength) : a * .09;
      const elapsed = t - start;
      const life = ember ? (afterglow - start) * mix(.68, 1, b) : (.23 + b * .23) * mix(1, 1.25, strength);
      if (elapsed < 0 || elapsed >= life) continue;
      const angle = (c * 2 - 1) * RUPTURE_HALF_ARC * .91;
      const radius = mix(.83, LIMIT, (out(elapsed / life) * .79 + .18 * d)) * (ember ? .95 : 1);
      const y = .08 + (ember ? elapsed * (.24 + e * .58) : Math.max(.03, elapsed * (2.1 + e * 4.6) - elapsed * elapsed * 9));
      const fade = 1 - smooth(elapsed / life, .45, 1);
      const angleOnScreen = -Math.atan2(Math.sin(angle), .6) * .75 + (g - .5) * .5;
      place(blades, count++, Math.sin(angle) * radius, y, -Math.cos(angle) * radius,
        (.065 + f * .055) * Math.sqrt(fade), (ember ? .12 : .2 + f * .24) * fade, angleOnScreen);
    }
    finishBatch(blades, count);

    const dustAge = t - .09;
    const dustFade = pulse(dustAge, .07, .15, mix(.50, .75, strength));
    plumes.material.opacity = dustFade * (.48 + .18 * strength);
    count = 0;
    if (dustFade > 0) {
      const amount = 4 + runes;
      for (let i = 0; i < amount; i++) {
        const s = dustSeeds[i], a = s[0], b = s[1], c = s[2], d = s[3];
        const angle = ((i + .5) / amount * 2 - 1) * RUPTURE_HALF_ARC * .90 + (a - .5) * .12;
        const radius = .93 + out(dustAge / .6) * (1.32 + .39 * b);
        const w = (.43 + .36 * c) * (1 + .45 * out(dustAge / .49));
        const h = w * (.36 + .14 * d);
        place(plumes, count++, Math.sin(angle) * radius, h * .37 + .07 * out(dustAge / .52),
          -Math.cos(angle) * radius, w, h, (a - .5) * .17);
      }
    }
    finishBatch(plumes, count);

    // Low flame tongues share the crown sprite in one batch across the arc.
    count = 0;
    const flameCount = 6 + Math.round(7 * strength);
    for (let i = 0; i < flameCount; i++) {
      const s = flameSeeds[i], a = s[0], b = s[1], c = s[2], d = s[3], e = s[4];
      const start = .23 + a * .13;
      const end = afterglow - b * .09;
      if (t <= start || t >= end) continue;
      const envelope = pulse(t - start, .09, (end - start) * .62, end - start);
      const flicker = .80 + .20 * Math.sin(t * (19 + 9 * c) + a * 6.28);
      const angle = ((i + .5) / flameCount * 2 - 1) * RUPTURE_HALF_ARC * .95;
      const radius = mix(1.75, 2.80, d);
      const h = (.15 + .20 * strength) * (.72 + .50 * e) * flicker * envelope;
      place(flames, count++, Math.sin(angle) * radius, h * .33 + .045,
        -Math.cos(angle) * radius, h * (.79 + .22 * c), h, (b - .5) * .45);
    }
    finishBatch(flames, count);

    const burstAge = t - .018;
    const burstEnd = mix(.29, .78, strength);
    const burstOpacity = pulse(burstAge, mix(.045, .090, strength), mix(.10, .22, strength), burstEnd);
    burst.visible = burstOpacity > 0;
    if (burst.visible) {
      live++;
      const scale = 1 + .70 * strength;
      const w = 1.82 * scale * mix(.52, 1.21, out(burstAge / mix(.29, .38, strength)));
      const h = 1.18 * scale * mix(.32, 1, out(burstAge / mix(.091, .14, strength)))
        * (1 - .24 * smooth(burstAge, mix(.12, .23, strength), burstEnd));
      burst.scale.set(w, h, 1);
      burst.quaternion.copy(billboard);
      burst.position.set(0, h * .33 + .025, -PLANT_DIST);
      burstMaterial.opacity = burstOpacity;
      burstMaterial.color.setRGB(1.22 + .22 * strength, 1.07 + .13 * strength, .94);
    }

    const rockCount = 6 + 4 * (runes - 1);
    const rockEnd = mix(.60, 1.20, strength);
    rocks.visible = t >= 0 && t < rockEnd;
    rocks.count = rocks.visible ? rockCount : 0;
    if (rocks.visible) {
      live += rockCount;
      rocks.material.emissiveIntensity = mix(1.2, 2.2, strength) * Math.exp(-t * 15);
      const arcSpread = mix(.72, .94, strength);
      for (let i = 0; i < rockCount; i++) {
        const s = rockSeeds[i], a = s[0], b = s[1], c = s[2], d = s[3], e = s[4], f = s[5], g = s[6];
        const angle = ((i + .5) / rockCount * 2 - 1) * RUPTURE_HALF_ARC * arcSpread + (a - .5) * .12;
        const r = .78 + mix(1.05 + b * .58, 1.53 + b * .66, strength) * out(t / mix(.58, .83, strength));
        const fly = mix(.32 + c * .18, .55 + c * .25, strength);
        const fall = Math.max(0, 4 * (t / fly) * (1 - t / fly)) * (.24 + d * .50) * mix(1, 1.95, strength);
        const bounce = mix(.10, .19, strength) * Math.max(0, 1 - ((t - fly - .085) / .085) ** 2);
        const size = (.09 + e * .13) * mix(1, 1.3, strength) * (1 - smooth(t, rockEnd * .64, rockEnd));
        dim.position.set(Math.sin(angle) * r, .055 + fall + bounce, -Math.cos(angle) * r);
        dim.rotation.set(f * 5 + t * 4, g * 6 - t * 5, d * 4);
        dim.scale.set(size * 1.42, size * (.40 + f * .47), size * .83);
        dim.updateMatrix();
        rocks.setMatrixAt(i, dim.matrix);
      }
      rocks.instanceMatrix.needsUpdate = true;
    }
  }

  // Impact-frame state for this age (same rules as the test page: ink frame, then colour frame, then flash and tint).
  function updatePost() {
    const t = age;
    mode = !impactOn ? 0 : t < inkEnd ? 1 : t < colourEnd ? 2 : 0;
    const flashStart = impactOn ? colourEnd : 0;
    tintAmt = pulse(t + .08, .10, .14 + flashStart, .40 + flashStart) * mix(.24, .86, strength);
    const flashAge = t - flashStart;
    wash = flashAge >= 0 ? out(1 - flashAge / mix(.13, .32, strength)) * mix(.13, .62, strength) : 0;
    if (pass) pass.enabled = impactOn && (mode !== 0 || tintAmt > 0 || wash > 0);
  }
  if (pass) pass.prepare = u => {
    u.uFissure.value = fissure;
    u.uWorldToFan.value = inverse;
    screen.copy(hitPoint).addScaledVector(up, .25).project(camera);
    u.uCenter.value.set(screen.x * .5 + .5, screen.y * .5 + .5);
    u.uAspect.value = camera.aspect;
    u.uCamWorld.value = camera.matrixWorld;
    u.uProjInv.value = camera.projectionMatrixInverse;
    u.uMode.value = mode; u.uTint.value = tintAmt; u.uWash.value = wash;
  };

  // Character mask for the ink frame: only the hero (body and weapon), live monsters and echoes are drawn, depth only, at full size.
  // Trees, grass, rocks, props and terrain are not in it, so the ink frame is clean paper with black fighters (manga look).
  // Each character mesh joins layer MASK_LAYER for the draw (pooled monster rigs included, found at that moment) and leaves it again;
  // the camera shows only that layer for the extra render. It runs only while the ink frame is on screen (never on Low).
  const MASK_LAYER = 5;
  const maskMaterial = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, fog: false });
  const roots = [], frustum = new THREE.Frustum(), viewProj = new THREE.Matrix4(), bound = new THREE.Sphere(new THREE.Vector3(), 4);
  let maskTarget = null;
  const noDepth = m => Array.isArray(m) ? m.some(noDepth) : m.depthWrite === false;
  const setLayer = o => { if (o.isMesh && !noDepth(o.material)) o.layers.enable(MASK_LAYER); };
  const clearLayer = o => { o.layers.disable(MASK_LAYER); };
  if (pass) pass.mask = (renderer, readBuffer) => {
    const t0 = performance.now(), calls0 = renderer.info.render.calls;
    const w = readBuffer.width, h = readBuffer.height;
    if (!maskTarget) maskTarget = new THREE.WebGLRenderTarget(w, h, { depthTexture: new THREE.DepthTexture(w, h), minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); // made once, kept
    else if (maskTarget.width !== w || maskTarget.height !== h) maskTarget.setSize(w, h);
    roots.length = 0;
    if (characters) characters(roots);
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    let n = 0; // keep only the roots on screen (a 4 m ball around the root): off-screen monsters would still be drawn, their skinned meshes are not culled
    for (let i = 0; i < roots.length; i++) { bound.center.setFromMatrixPosition(roots[i].matrixWorld); if (frustum.intersectsSphere(bound)) roots[n++] = roots[i]; }
    roots.length = n;
    for (let i = 0; i < roots.length; i++) roots[i].traverse(setLayer);
    const target = renderer.getRenderTarget(), override = scene.overrideMaterial, bg = scene.background, fog = scene.fog, shadows = renderer.shadowMap.autoUpdate, layers = camera.layers.mask;
    scene.overrideMaterial = maskMaterial; scene.background = null; scene.fog = null; renderer.shadowMap.autoUpdate = false;
    camera.layers.set(MASK_LAYER);
    renderer.setRenderTarget(maskTarget);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(target);
    camera.layers.mask = layers;
    scene.overrideMaterial = override; scene.background = bg; scene.fog = fog; renderer.shadowMap.autoUpdate = shadows;
    for (let i = 0; i < roots.length; i++) roots[i].traverse(clearLayer);
    pass.uniforms.tMask.value = maskTarget.depthTexture;
    pass.maskStats.ms = performance.now() - t0; pass.maskStats.calls = renderer.info.render.calls - calls0; pass.maskStats.renders++; pass.maskStats.roots = roots.length;
  };

  function stop() {
    active = false; age = 99; live = 0;
    root.visible = false;
    if (pass) pass.enabled = false;
  }

  return {
    // x, y, z = hero position (ground), facing = hero yaw (0 = -z, as hero.facing), runes 1-5 spent, impact = run the full-screen frames (not on Low).
    play({ x, y, z, facing, runes: spent, impact = true }) {
      runes = clamp(Math.round(spent), 1, 5);
      strength = (runes - 1) / 4;
      afterglow = mix(.60, EFFECT_END, strength);
      // Rune 5 holds the ink plate for an extra 50 ms; the colour plate stays 35 ms.
      inkEnd = runes === 5 ? .075 : .025;
      colourEnd = inkEnd + .035;
      impactOn = !!(impact && pass);
      groundUniforms.uAfterglow.value = afterglow;
      groundUniforms.uRunes.value = runes;
      root.position.set(x, y, z);
      root.rotation.y = facing;
      root.updateMatrixWorld(true);
      inverse.copy(root.matrixWorld).invert();
      rootInv.copy(root.quaternion).invert();
      hitPoint.set(0, 0, -PLANT_DIST).applyMatrix4(root.matrixWorld);
      age = 0; active = true;
      root.visible = true;
      billboard.copy(rootInv).multiply(camera.quaternion);
      updateLayers();
      updatePost();
    },
    update(dt) {
      if (!active) return;
      age += dt;
      if (age >= afterglow) { stop(); return; }
      billboard.copy(rootInv).multiply(camera.quaternion);
      updateLayers();
      updatePost();
    },
    stop,
    get active() { return active; },
    get live() { return live; }, // instances drawn now (for game.fxCount)
    get age() { return age; },
  };
}
