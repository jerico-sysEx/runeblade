// Runeblade PoC VFX module. Procedural textures, pooled meshes, no per-frame allocation.
// createFx({ scene, camera, renderer }) -> { update(dt), slash(heroRoot, comboIndex), trail(on, tipFn, baseFn),
//                                           rupture(origin, dirXZ, onImpact), impact(pos, { crit }), shake(strength), drawCalls() }
// Call update(dt) AFTER the camera follow code each frame (shake uses camera.setViewOffset, so camera.position is never touched).
// Palette "Runebound": crimson #b3122e, gold #f2c14e, hot white core. Premultiplied blending keeps crimson crimson on bright ground.
// Every FX mesh is in the scene (hidden) from the start, so the integrator's renderer.compileAsync(scene) builds all programs before the first cast.
// Draw calls at peak: rupture 6 (rune quad, scorch, ring, shards, particles, flashes); combo 4 (slash, trail, particles, flashes); idle 0.
import * as THREE from 'three';

const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const easeOut = (x) => { const t = 1 - clamp(x); return 1 - t * t * t; };
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/* ---------- procedural textures ---------- */
function makeNoise(size = 128) {
  const data = new Uint8Array(size * size * 4);
  for (let c = 0; c < 4; c++) {
    const r = rng(11 + c * 13);
    const layers = [8, 16, 32].map(n => { const g = new Float32Array(n * n); for (let i = 0; i < g.length; i++) g[i] = r(); return { n, g }; });
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      let v = 0, amp = 0.5, tot = 0;
      for (const { n, g } of layers) {
        const fx = x / size * n, fy = y / size * n, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0, sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
        const a = g[(y0 % n) * n + (x0 % n)], b = g[(y0 % n) * n + ((x0 + 1) % n)], c2 = g[((y0 + 1) % n) * n + (x0 % n)], d = g[((y0 + 1) % n) * n + ((x0 + 1) % n)];
        v += amp * (a + (b - a) * sx + (c2 - a) * sy + (a - b - c2 + d) * sx * sy); tot += amp; amp *= 0.5;
      }
      data[(y * size + x) * 4 + c] = Math.round(255 * v / tot);
    }
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
function glyph(ctx, cx, cy, s, rot, r) {
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot); ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(0, s);
  const n = 2 + Math.floor(r() * 2);
  for (let i = 0; i < n; i++) { const y = (r() * 1.6 - 0.8) * s, side = r() < 0.5 ? -1 : 1, dy = (r() - 0.3) * s * 0.9; ctx.moveTo(0, y); ctx.lineTo(side * s * (0.45 + r() * 0.35), y + dy); }
  if (r() < 0.5) { ctx.moveTo(-s * 0.4, -s); ctx.lineTo(s * 0.4, -s * 0.7); }
  ctx.stroke(); ctx.restore();
}
function sigilTexture(kind) {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S; const ctx = c.getContext('2d');
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, S, S); ctx.translate(S / 2, S / 2);
  const R = S / 2 - 8, r = rng(kind === 'outer' ? 7 : 19);
  ctx.strokeStyle = '#fff'; ctx.lineCap = 'round'; ctx.shadowColor = '#fff'; ctx.shadowBlur = 10;
  const ring = (rr, w) => { ctx.lineWidth = w; ctx.beginPath(); ctx.arc(0, 0, R * rr, 0, 7); ctx.stroke(); };
  if (kind === 'outer') {
    ring(0.99, 7); ring(0.95, 2.5); ring(0.74, 5); ring(0.70, 2); ctx.lineWidth = 2.5;
    for (let i = 0; i < 96; i++) { const a = i / 96 * 6.2832, l = i % 4 === 0 ? 0.045 : 0.022; ctx.beginPath(); ctx.moveTo(Math.cos(a) * R * 0.99, Math.sin(a) * R * 0.99); ctx.lineTo(Math.cos(a) * R * (0.99 - l), Math.sin(a) * R * (0.99 - l)); ctx.stroke(); }
    ctx.lineWidth = 3.2; for (let i = 0; i < 24; i++) { const a = i / 24 * 6.2832; glyph(ctx, Math.cos(a) * R * 0.845, Math.sin(a) * R * 0.845, R * 0.058, a + Math.PI / 2, r); }
    ctx.lineWidth = 2; for (let i = 0; i < 12; i++) { const a = (i + 0.5) / 12 * 6.2832; ctx.beginPath(); ctx.moveTo(Math.cos(a) * R * 0.74, Math.sin(a) * R * 0.74); ctx.lineTo(Math.cos(a) * R * 0.95, Math.sin(a) * R * 0.95); ctx.stroke(); }
  } else {
    ring(0.62, 4); ring(0.57, 1.8); ring(0.30, 4); ring(0.26, 2); ctx.lineWidth = 3.4;
    for (let k = 0; k < 2; k++) { ctx.beginPath(); for (let i = 0; i < 3; i++) { const a = i / 3 * 6.2832 + k * Math.PI / 3 - Math.PI / 2, x = Math.cos(a) * R * 0.62, y = Math.sin(a) * R * 0.62; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.closePath(); ctx.stroke(); }
    ctx.lineWidth = 2.6; for (let i = 0; i < 6; i++) { const a = i / 6 * 6.2832 - Math.PI / 2; glyph(ctx, Math.cos(a) * R * 0.745, Math.sin(a) * R * 0.745, R * 0.05, a + Math.PI / 2, r); }
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.2832; glyph(ctx, Math.cos(a) * R * 0.44, Math.sin(a) * R * 0.44, R * 0.034, a + Math.PI / 2, r); }
    ctx.lineWidth = 3; for (let i = 0; i < 8; i++) { const a = i / 8 * 6.2832; ctx.beginPath(); ctx.moveTo(Math.cos(a) * R * 0.05, Math.sin(a) * R * 0.05); ctx.lineTo(Math.cos(a + 0.2) * R * 0.22, Math.sin(a + 0.2) * R * 0.22); ctx.stroke(); }
    ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(0, -R * 0.2); ctx.lineTo(0, R * 0.17); ctx.moveTo(-R * 0.07, -R * 0.07); ctx.lineTo(R * 0.07, -R * 0.07); ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; t.colorSpace = THREE.NoColorSpace; return t;
}
function cracksTexture() {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const ctx = c.getContext('2d');
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, S, S); ctx.translate(S / 2, S / 2); ctx.strokeStyle = '#fff'; ctx.lineCap = 'round'; ctx.shadowColor = '#fff'; ctx.shadowBlur = 8;
  const r = rng(99);
  const branch = (x, y, a, len, w, d) => {
    if (d > 4 || len < 8) return; const nx = x + Math.cos(a) * len, ny = y + Math.sin(a) * len;
    ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x, y);
    for (let k = 1; k < 5; k++) { const j = (r() - .5) * len * .22; ctx.lineTo(x + (nx - x) * k / 5 - Math.sin(a) * j, y + (ny - y) * k / 5 + Math.cos(a) * j); }
    ctx.lineTo(nx, ny); ctx.stroke();
    branch(nx, ny, a + (r() - 0.5) * 0.5, len * (0.7 + r() * 0.2), w * 0.7, d + 1);
    if (r() < 0.6) branch(nx, ny, a + (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.6), len * 0.55, w * 0.6, d + 1);
  };
  for (let i = 0; i < 13; i++) branch(0, 0, i / 13 * 6.2832 + r() * 0.3, 40 + r() * 50, 5, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t;
}


/* ---------- materials ---------- */
// Premultiplied blend (src ONE, dst 1-srcA): the shader picks how much of the background each texel covers.
// Crimson stays crimson on a bright meadow (pure additive turns it yellow-green), hot cores still add light.
function premul(m) { m.transparent = true; m.depthWrite = false; m.toneMapped = false; m.blending = THREE.CustomBlending; m.blendEquation = THREE.AddEquation; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2; return m; }
const inkA = 'float mx=max(max(o.r,o.g),o.b); float al=clamp(mx*.8,0.,.92);';
const PAL = { crim: '#b3122e', deep: '#5a0614', gold: '#f2c14e', hot: '#fff1cf' };
const planeGeo = (() => { const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2); return g; })();
function arcGeometry(nu, nv) {
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { pos.push(0, 0, 0); uv.push(i / nu, j / nv); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
// faceted 4-sided spike, base (radius 1) at y = 0, apex at y = 1; flat normals for a crystal read
function spikeGeometry() {
  const g = new THREE.ConeGeometry(1, 1, 4, 1, true); g.translate(0, 0.5, 0);
  const ng = g.toNonIndexed(); ng.computeVertexNormals(); return ng;
}

export function createFx({ scene, camera, renderer }) {
  const root = new THREE.Group(); root.name = 'fx'; scene.add(root);
  const noise = makeNoise();
  let now = 0;
  const sharedU = { uNow: { value: 0 } };

  /* ===== rune circle: outer + inner sigils + ground cracks in ONE quad (1 draw, 1 layer of fill) ===== */
  const COSCONE = Math.cos(70 * Math.PI / 180).toFixed(3);
  const sigO = sigilTexture('outer'), sigI = sigilTexture('inner'), crk = cracksTexture();
  const runeMat = premul(new THREE.ShaderMaterial({
    uniforms: { uTexO: { value: sigO }, uTexI: { value: sigI }, uTexC: { value: crk }, uNoise: { value: noise }, uRotO: { value: 0 }, uRotI: { value: 0 }, uReveal: { value: 0 }, uRevealC: { value: 0 }, uFade: { value: 1 }, uFadeC: { value: 0 }, uGlow: { value: 0.1 }, uPulse: { value: 0 }, uT: { value: 0 }, uDirP: { value: new THREE.Vector2(0, 1) },
      uOA: { value: new THREE.Color('#b3122e') }, uOB: { value: new THREE.Color('#e08a2c') }, uIA: { value: new THREE.Color('#c0102a') }, uIB: { value: new THREE.Color('#f2c14e') }, uCA: { value: new THREE.Color('#f2c14e') }, uCB: { value: new THREE.Color('#b3122e') } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 vUv; uniform sampler2D uTexO,uTexI,uTexC,uNoise; uniform float uRotO,uRotI,uReveal,uRevealC,uFade,uFadeC,uGlow,uPulse,uT; uniform vec2 uDirP; uniform vec3 uOA,uOB,uIA,uIB,uCA,uCB;
      vec2 rot(vec2 p,float a){ float c=cos(a),s=sin(a); return vec2(c*p.x-s*p.y,s*p.x+c*p.y); }
      void main(){ vec2 p=(vUv-.5)*2.; float r=length(p); if(r>1.) discard;
        float n=texture2D(uNoise,vUv*2.5+vec2(uT*.2,0.)).g; float rv=r+(n-.5)*.22;
        float cone=smoothstep(${COSCONE}-.12,${COSCONE}+.1,dot(p/max(r,1e-4),uDirP));
        float RO=uReveal*1.15, RI=uReveal*1.1, on=step(.001,uReveal);
        float revO=(1.-smoothstep(RO-.22,RO,rv))*on, revI=(1.-smoothstep(RI-.22,RI,rv))*on;
        float mO=texture2D(uTexO,rot(p,uRotO)*.5+.5).r, mI=texture2D(uTexI,rot(p,uRotI)*.5+.5).r;
        float dirk=mix(.55,1.25,cone), puls=(.95+uPulse*1.1)*(.85+.3*n), soft=(1.-smoothstep(.5,1.,r))*uGlow*(.6+.4*n);
        float g=smoothstep(.55,1.,r);
        vec3 o=(mix(uOA,uOB,g)*(mO*revO*puls+soft*revO)+mix(uIA,uIB,g)*(mI*revI*puls+soft*revI))*dirk;
        o+=vec3(1.,.85,.6)*(smoothstep(RO-.4,RO-.08,rv)*revO*mO+smoothstep(RI-.4,RI-.08,rv)*revI*mI)*1.4*dirk;
        o*=uFade;
        vec2 pc=p/1.06; float rc=length(pc), rvc=rc+(n-.5)*.22; float revC=(1.-smoothstep(uRevealC-.22,uRevealC,rvc))*step(.001,uRevealC);
        float mC=rc<1.?texture2D(uTexC,pc*.5+.5).r:0.;
        o+=(mix(uCA,uCB,smoothstep(.1,.7,rc))*mC*revC*(.85+.3*n)+uCA*smoothstep(uRevealC-.4,uRevealC-.08,rvc)*revC*mC*1.2)*1.1*cone*uFadeC;
        ${inkA} gl_FragColor=vec4(o,al); }`,
  }));
  const rune = new THREE.Mesh(planeGeo, runeMat); rune.renderOrder = 1;
  // scorch decal (normal blending, dark burn + ember rim)
  const scorchMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    uniforms: { uNoise: { value: noise }, uFade: { value: 0 }, uHeat: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 vUv; uniform sampler2D uNoise; uniform float uFade,uHeat;
      void main(){ vec2 p=(vUv-.5)*2.; float r=length(p); if(r>1.) discard; float n=texture2D(uNoise,vUv*2.2).r, n2=texture2D(uNoise,vUv*5.).b;
        float d=r+(n-.5)*.55+(n2-.5)*.12; float a=(1.-smoothstep(.45,1.,d))*.55*uFade;
        float rim=exp(-pow((d-.7)*7.,2.))*uHeat; vec3 c=mix(vec3(.05,.03,.03),vec3(.95,.45,.12),rim*.8);
        gl_FragColor=vec4(c,a+rim*.25*uFade); }`,
  });
  const scorch = new THREE.Mesh(planeGeo, scorchMat); scorch.renderOrder = 0;
  [scorch, rune].forEach(m => { m.visible = false; m.frustumCulled = false; root.add(m); });

  /* ===== expanding energy ring (thin, ground level) ===== */
  const ringMat = premul(new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { uNoise: { value: noise }, uR: { value: 0.1 }, uWidth: { value: 0.3 }, uY: { value: 0.07 }, uAlive: { value: 0 }, uT: { value: 0 }, uA: { value: new THREE.Color(PAL.crim) }, uB: { value: new THREE.Color(PAL.gold) }, uC: { value: new THREE.Color(PAL.hot) } },
    vertexShader: `varying vec2 vUv; uniform float uR,uWidth,uY;
      void main(){ vUv=uv; float a=uv.x*6.28318; float R=max(uR-uWidth*(1.-uv.y),0.); vec3 p=vec3(cos(a)*R,uY,sin(a)*R); gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
    fragmentShader: `varying vec2 vUv; uniform sampler2D uNoise; uniform float uAlive,uT; uniform vec3 uA,uB,uC;
      void main(){ float v=vUv.y; float n=texture2D(uNoise,vec2(vUv.x*6.-uT*.4,v*.6-uT)).r;
        float body=smoothstep(.0,.75,v)*(.55+.45*smoothstep(.3,.7,n)); float core=smoothstep(.8,.97,v);
        vec3 c=mix(uA,uB,smoothstep(.35,.85,v)); c=mix(c,uC*1.7,core);
        float a=body*uAlive; vec3 o=c*a; gl_FragColor=vec4(o,a*(1.-core*.7)*.7); }`,
  }));
  const ringW = new THREE.Mesh(arcGeometry(96, 2), ringMat); ringW.renderOrder = 3; ringW.visible = false; ringW.frustumCulled = false; root.add(ringW);

  /* ===== rune shards: one instanced draw of faceted crimson-gold spikes that erupt along the rupture path ===== */
  const NS = 24;
  const shardGeo = spikeGeometry();
  const aS = new THREE.InstancedBufferAttribute(new Float32Array(NS * 4), 4).setUsage(THREE.DynamicDrawUsage);
  shardGeo.setAttribute('aS', aS);
  const shardMat = premul(new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uDeep: { value: new THREE.Color(PAL.deep) }, uCrim: { value: new THREE.Color(PAL.crim) }, uGold: { value: new THREE.Color(PAL.gold) }, uHot: { value: new THREE.Color(PAL.hot) } },
    vertexShader: `attribute vec4 aS; uniform float uT; varying float vH,vHeat,vA; varying vec3 vN;
      void main(){ float age=uT-aS.x; vH=position.y;
        float rise=clamp(age/.07,0.,1.); rise=1.-pow(1.-rise,3.); float sink=smoothstep(.26,.48,age);
        float hgt=aS.y*rise*(1.+.16*sin(clamp(age/.14,0.,1.)*3.14159))*(1.-sink);
        float wid=aS.z*(.5+.5*rise)*(1.-.35*sink);
        vHeat=exp(-max(age,0.)*7.); vA=1.-smoothstep(.3,.48,age);
        vN=normalize(normalMatrix*mat3(instanceMatrix)*normal);
        if(age<0.||hgt<.003){ gl_Position=vec4(2.,2.,2.,1.); return; }
        vec3 p=vec3(position.x*wid,position.y*hgt-.1*aS.y,position.z*wid);
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.); }`,
    fragmentShader: `varying float vH,vHeat,vA; varying vec3 vN; uniform vec3 uDeep,uCrim,uGold,uHot;
      void main(){ vec3 n=normalize(vN); float f=clamp(dot(n,normalize(vec3(-.45,.55,.7))),0.,1.); float rim=pow(1.-abs(n.z),2.);
        vec3 c=mix(uDeep,uCrim,smoothstep(.05,.45,vH)); float tip=smoothstep(.45,1.,vH);
        c=mix(c,uGold,tip*(.35+.65*f)); c*=.3+1.15*f;
        c+=uGold*rim*.55*(.4+vH)+uCrim*vHeat*.6*(1.-tip)+uGold*vHeat*1.1*tip+uHot*(vHeat*1.6+.35)*pow(tip,4.);
        float a=vA*smoothstep(0.,.12,vH+.02); gl_FragColor=vec4(c*a,a*.95); }`,
  }));
  const shards = new THREE.InstancedMesh(shardGeo, shardMat, NS); shards.frustumCulled = false; shards.renderOrder = 6; shards.visible = false; root.add(shards);
  const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0);

  /* ===== slash ribbons (2 pooled): hot core on the blade edge, gold to crimson, fading tail, thin ends ===== */
  function slashMaterial() {
    return premul(new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { uNoise: { value: noise }, uArc: { value: 2.6 }, uR: { value: 1.8 }, uWidth: { value: 0.5 }, uHead: { value: 0 }, uTail: { value: 0.6 }, uSign: { value: 1 }, uFade: { value: 1 }, uT: { value: 0 }, uBig: { value: 0 }, uCrim: { value: new THREE.Color(PAL.crim) }, uGold: { value: new THREE.Color(PAL.gold) }, uHot: { value: new THREE.Color(PAL.hot) } },
      vertexShader: `varying vec2 vUv; uniform float uArc,uR,uWidth,uHead,uTail,uSign;
        void main(){ vUv=uv; float s=uv.x; float vis=s<=uHead? clamp(1.-(uHead-s)/uTail,0.,1.) : 0.;
          float a=(.5-s)*uArc*uSign; float w=uWidth*pow(vis,.6)*pow(max(sin(3.14159*clamp(s,0.,1.)),0.),.5);
          float R=uR-w*(1.-uv.y); vec3 p=vec3(sin(a)*R, 0., cos(a)*R);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
      fragmentShader: `varying vec2 vUv; uniform sampler2D uNoise; uniform float uHead,uTail,uFade,uT,uBig; uniform vec3 uCrim,uGold,uHot;
        void main(){ float s=vUv.x,v=vUv.y; float vis=s<=uHead? clamp(1.-(uHead-s)/uTail,0.,1.):0.; if(vis<=.003) discard;
          float n=texture2D(uNoise,vec2(s*3.-uT*2.,v*1.2)).r;
          float body=smoothstep(.0,.7,v+(n-.5)*.35*(1.-v)); body*=body;
          float a=pow(vis,1.4)*body*uFade*smoothstep(0.,.05,s)*(1.-smoothstep(.95,1.,s));
          float core=smoothstep(.8,.98,v)*smoothstep(.35,.95,vis);
          vec3 c=mix(uCrim,uGold,smoothstep(.45,.92,v)*(.35+.65*vis)); c=mix(c,uHot*(2.+uBig*.5),core);
          vec3 o=c*a*1.6; gl_FragColor=vec4(o,a*(1.-core)*.45); }`,
    }));
  }
  const slashGeo = arcGeometry(56, 4);
  const slashPool = [0, 1].map(() => { const m = new THREE.Mesh(slashGeo, slashMaterial()); m.visible = false; m.frustumCulled = false; m.renderOrder = 10; root.add(m); return { m, t: 1, dur: 0.2, on: false }; });
  let slashNext = 0;
  const SL = [ // radius, width, arc, tilt, height, duration, sweep sign, finisher
    { R: 1.75, w: 0.34, arc: 2.7, tilt: 0.2, y: 1.0, dur: 0.18, sign: 1, big: 0 },
    { R: 1.75, w: 0.34, arc: 2.7, tilt: -0.2, y: 1.0, dur: 0.18, sign: -1, big: 0 },
    { R: 1.85, w: 0.44, arc: 3.0, tilt: 0.5, y: 0.95, dur: 0.24, sign: 1, big: 1 },
  ];

  /* ===== particles: one instanced draw, ring buffer, analytic motion ===== */
  const NP = 384;
  const pg = new THREE.InstancedBufferGeometry(), pq = new THREE.PlaneGeometry(1, 1);
  pg.index = pq.index; pg.setAttribute('position', pq.getAttribute('position')); pg.setAttribute('uv', pq.getAttribute('uv'));
  const mkA = (k) => new THREE.InstancedBufferAttribute(new Float32Array(NP * k), k).setUsage(THREE.DynamicDrawUsage);
  const pP = mkA(3), pV = mkA(3), pA = mkA(3), pT = mkA(4), pC = mkA(1);
  for (let i = 0; i < NP; i++) pT.setXYZW(i, -1000, 1, 0.01, 0);
  pg.setAttribute('aP', pP); pg.setAttribute('aV', pV); pg.setAttribute('aA', pA); pg.setAttribute('aT', pT); pg.setAttribute('aC', pC); pg.instanceCount = NP;
  const pMat = premul(new THREE.ShaderMaterial({
    uniforms: { uTime: sharedU.uNow, uAspect: { value: 2 }, uPal0: { value: new THREE.Color(PAL.crim) }, uPal1: { value: new THREE.Color(PAL.gold) }, uPal2: { value: new THREE.Color(PAL.hot) } },
    vertexShader: `attribute vec3 aP,aV,aA; attribute vec4 aT; attribute float aC; uniform float uTime,uAspect; varying vec2 vUv; varying float vK,vC;
      void main(){ float age=uTime-aT.x; float k=age/aT.y; vUv=uv; vK=k; vC=aC;
        if(age<0.||k>1.){ gl_Position=vec4(2.,2.,2.,1.); return; }
        vec3 p=aP+aV*age+.5*aA*age*age; vec3 vel=aV+aA*age;
        vec4 c0=projectionMatrix*viewMatrix*vec4(p,1.); vec4 c1=projectionMatrix*viewMatrix*vec4(p+vel*.04,1.);
        vec2 d=c1.xy/c1.w-c0.xy/c0.w; d.x*=uAspect; float dl=length(d); vec2 dir=dl>1e-5? d/dl : vec2(1.,0.); vec2 perp=vec2(-dir.y,dir.x);
        float sz=aT.z*(1.-k*.5)*projectionMatrix[1][1]/c0.w; float st=min(dl*aT.w*2.,.06);
        vec2 o=dir*position.x*(sz+st)+perp*position.y*sz; o.x/=uAspect;
        gl_Position=vec4(c0.xy+o*c0.w,c0.z,c0.w); }`,
    fragmentShader: `varying vec2 vUv; varying float vK,vC; uniform vec3 uPal0,uPal1,uPal2;
      void main(){ vec2 p=(vUv-.5)*2.; float r=length(p); float core=exp(-r*r*4.); float edge=1.-smoothstep(.5,1.,r);
        float a=(core*1.2+edge*.35)*pow(1.-vK,1.2)*smoothstep(0.,.04,vK+.04);
        vec3 col=mix(uPal0,uPal1,clamp(vC*2.,0.,1.)); col=mix(col,uPal2,clamp(vC*2.-1.,0.,1.)); col=mix(col,uPal2,core*core*.5);
        gl_FragColor=vec4(col*a,clamp(a*.6,0.,1.)); }`,
  }));
  const parts = new THREE.Mesh(pg, pMat); parts.frustumCulled = false; parts.renderOrder = 20; parts.visible = false; root.add(parts);
  let pHead = 0, pDirty = false, pEnd = -1;
  function emit(px, py, pz, vx, vy, vz, ax, ay, az, delay, life, size, stretch, c) {
    const i = pHead; pHead = (pHead + 1) % NP;
    pP.setXYZ(i, px, py, pz); pV.setXYZ(i, vx, vy, vz); pA.setXYZ(i, ax, ay, az); pT.setXYZW(i, now + delay, life, size, stretch); pC.setX(i, c); pDirty = true;
    if (now + delay + life > pEnd) pEnd = now + delay + life;
  }

  /* ===== flashes (impact stars, rupture core), one instanced draw.
     Each quad is pulled toward the camera along its view ray (same screen size), so the ground and the target never cut it. ===== */
  const NF = 16, fg = new THREE.InstancedBufferGeometry(), fq = new THREE.PlaneGeometry(1, 1);
  fg.index = fq.index; fg.setAttribute('position', fq.getAttribute('position')); fg.setAttribute('uv', fq.getAttribute('uv'));
  const fP = new THREE.InstancedBufferAttribute(new Float32Array(NF * 3), 3).setUsage(THREE.DynamicDrawUsage), fT = new THREE.InstancedBufferAttribute(new Float32Array(NF * 4), 4).setUsage(THREE.DynamicDrawUsage), fX = new THREE.InstancedBufferAttribute(new Float32Array(NF), 1).setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < NF; i++) fT.setXYZW(i, -1000, 1, 0.01, 0);
  fg.setAttribute('aP', fP); fg.setAttribute('aT', fT); fg.setAttribute('aX', fX); fg.instanceCount = NF;
  const fMat = premul(new THREE.ShaderMaterial({
    uniforms: { uTime: sharedU.uNow, uCrim: { value: new THREE.Color(PAL.crim) }, uGold: { value: new THREE.Color(PAL.gold) }, uHot: { value: new THREE.Color(PAL.hot) } },
    vertexShader: `attribute vec3 aP; attribute vec4 aT; attribute float aX; uniform float uTime; varying vec2 vUv; varying float vK,vS,vX;
      void main(){ float age=uTime-aT.x; float k=age/aT.y; vUv=uv; vK=k; vS=aT.w; vX=aX; if(age<0.||k>1.){ gl_Position=vec4(2.,2.,2.,1.); return; }
        vec4 mv=viewMatrix*vec4(aP,1.); float L=length(mv.xyz); float f=max(.25,(L-max(.9,aT.z*.6))/L); mv.xyz*=f;
        float sz=aT.z*(.55+.6*(1.-pow(1.-k,3.)))*f; mv.xy+=position.xy*sz; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec2 vUv; varying float vK,vS,vX; uniform vec3 uCrim,uGold,uHot;
      void main(){ vec2 p=(vUv-.5)*2.; float r=length(p); if(r>1.) discard; float ang=atan(p.y,p.x); float fade=pow(1.-vK,1.6);
        float crit=step(.5,vX)*step(vX,1.5), core2=step(1.5,vX);
        float core=exp(-r*r*22.)*(1.-smoothstep(0.,.4,vK))*1.8+exp(-r*r*8.)*.3*fade;
        float nr=mix(mix(5.,6.,crit),4.,core2);
        float rays=pow(max(cos(ang*nr+vS*3.),0.),mix(16.,10.,crit))*exp(-r*mix(3.,2.4,crit))*(1.-smoothstep(.1,.65,vK))*mix(1.2,1.8,crit)
                  +pow(max(cos(ang*2.+vS),0.),40.)*exp(-r*2.2)*mix(1.,1.6,crit)*(1.-smoothstep(0.,.5,vK));
        float ring=exp(-pow((r-(.25+vK*.7))*10.,2.))*fade*.8*(1.-core2);
        vec3 col=mix(uHot*1.6,uGold,smoothstep(.0,.45,vK+r*.6)); col=mix(col,uCrim,smoothstep(.4,1.,vK+r*.3)*.7);
        float v=(core+rays+ring)*(1.-smoothstep(.75,1.,r));
        vec3 o=col*v; gl_FragColor=vec4(o,clamp(v*.45,0.,.8)); }`,
  }));
  const flashes = new THREE.Mesh(fg, fMat); flashes.frustumCulled = false; flashes.renderOrder = 21; flashes.visible = false; root.add(flashes);
  let fHead = 0, fDirty = false, fEnd = -1;
  function flash(x, y, z, delay, life, size, seed, kind) { const i = fHead; fHead = (fHead + 1) % NF; fP.setXYZ(i, x, y, z); fT.setXYZW(i, now + delay, life, size, seed); fX.setX(i, kind); fDirty = true; if (now + delay + life > fEnd) fEnd = now + delay + life; }

  /* ===== weapon trail ribbon: time-sampled, follows weaponTipWorld / weaponBaseWorld ===== */
  const K = 20, TRAIL_LIFE = 0.15, TRAIL_IN = 0.45, SAMPLE_DT = 1 / 90;   // TRAIL_IN: ribbon starts 45 % up the blade (no wedge at the hilt)
  const tPos = new Float32Array(K * 2 * 3), tBorn = new Float32Array(K * 2).fill(-1000), tV = new Float32Array(K * 2);
  for (let k = 0; k < K; k++) { tV[k * 2] = 0; tV[k * 2 + 1] = 1; }
  const tg = new THREE.BufferGeometry(); const tPosA = new THREE.BufferAttribute(tPos, 3).setUsage(THREE.DynamicDrawUsage), tBornA = new THREE.BufferAttribute(tBorn, 1).setUsage(THREE.DynamicDrawUsage);
  tg.setAttribute('position', tPosA); tg.setAttribute('aBorn', tBornA); tg.setAttribute('aV', new THREE.BufferAttribute(tV, 1));
  const tIdx = []; for (let k = 0; k < K - 1; k++) { const a = k * 2, b = a + 1, c = a + 2, d = a + 3; tIdx.push(a, b, c, b, d, c); } tg.setIndex(tIdx);
  const tMat = premul(new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { uNow: sharedU.uNow, uCrim: { value: new THREE.Color(PAL.crim) }, uGold: { value: new THREE.Color(PAL.gold) }, uHot: { value: new THREE.Color(PAL.hot) } },
    vertexShader: 'attribute float aBorn,aV; uniform float uNow; varying float vA,vV; void main(){ vA=1.-clamp((uNow-aBorn)/' + TRAIL_LIFE.toFixed(3) + ',0.,1.); vV=aV; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }',
    fragmentShader: `varying float vA,vV; uniform vec3 uCrim,uGold,uHot;
      void main(){ float a=vA*vA*smoothstep(0.,.55,vV); if(a<.004) discard; float core=smoothstep(.82,1.,vV)*smoothstep(.4,1.,vA);
        vec3 c=mix(uCrim,uGold,smoothstep(.45,.9,vV)); c=mix(c,uHot*1.8,core); vec3 o=c*a*1.5; gl_FragColor=vec4(o,a*(1.-core)*.45); }`,
  }));
  const trailMesh = new THREE.Mesh(tg, tMat); trailMesh.frustumCulled = false; trailMesh.renderOrder = 9; trailMesh.visible = false; root.add(trailMesh);
  const tTip = new THREE.Vector3(), tBase = new THREE.Vector3();
  let trailOn = false, trailTip = null, trailBase = null, trailLast = -1000, trailPush = -1000;
  function trailSample() { trailTip(tTip); trailBase(tBase); tBase.lerp(tTip, TRAIL_IN); }
  function trailFill() { // all samples at the current blade: no stale segment to the last swing (that was the grey wedge)
    for (let k = 0; k < K; k++) { const o = k * 6; tPos[o] = tBase.x; tPos[o + 1] = tBase.y; tPos[o + 2] = tBase.z; tPos[o + 3] = tTip.x; tPos[o + 4] = tTip.y; tPos[o + 5] = tTip.z; }
    tBorn.fill(-1000); tPosA.needsUpdate = tBornA.needsUpdate = true;
  }

  /* ===== state ===== */
  const R = { on: false, t: 0, burst: false, cb: null, ox: 0, oy: 0, oz: 0, dx: 1, dz: 0, yaw: 0 };
  const T_B = 0.22, R_RANGE = 3.2, ARC = 140 * Math.PI / 180;
  const sh = { amp: 0, t: 0, on: false }, vo = { x: 0, y: 0 }, sz = new THREE.Vector2();

  function updateRupture(dt) {
    if (!R.on) return; const t = R.t += dt;
    const rev = easeOut(t / 0.2), fade = 1 - sstep(0.6, 1.0, t), grow = 0.78 + 0.22 * easeOut(t / T_B);
    rune.scale.setScalar(R_RANGE * 2 * grow);
    const pulse = t > T_B ? Math.exp(-(t - T_B) * 9) : 0, u = runeMat.uniforms;
    u.uReveal.value = rev; u.uRotO.value = t * 0.9; u.uRotI.value = -t * 1.6 + 0.4; u.uT.value = t;
    u.uFade.value = fade * (1 + 0.5 * pulse); u.uPulse.value = pulse * 1.2 + (t < T_B ? 0.25 * sstep(0.05, T_B, t) : 0);
    const ck = clamp((t - T_B) / 0.2); u.uRevealC.value = ck * 1.1; u.uFadeC.value = (t >= T_B ? 1 : 0) * (1 - sstep(0.5, 1.02, t)) * 1.15;
    rune.visible = fade > 0.002 || u.uFadeC.value > 0.002;
    const tw = t - T_B;
    // energy ring
    const ra = sstep(0, 0.03, tw) * (1 - sstep(0.16, 0.42, tw)), ru = ringMat.uniforms;
    ru.uR.value = 0.5 + easeOut(tw / 0.38) * 3.3; ru.uWidth.value = 0.16 + 0.3 * (1 - easeOut(tw / 0.38)); ru.uAlive.value = ra; ru.uT.value = t; ringW.visible = ra > 0.002;
    // shards
    shardMat.uniforms.uT.value = t; shards.visible = tw > -0.03 && tw < 0.75;
    // scorch
    const sa = tw > 0 ? Math.min(1, tw / 0.12) * (1 - clamp((tw - 0.1) / 1.4)) : 0;
    scorchMat.uniforms.uFade.value = sa; scorchMat.uniforms.uHeat.value = tw > 0 ? Math.exp(-tw * 2.2) : 0; scorch.visible = sa > 0.002;
    if (!R.burst && t >= T_B) { R.burst = true; shake(0.7); if (R.cb) { const f = R.cb; R.cb = null; f(); } }
    if (t > T_B + 1.55) { R.on = false; scorch.visible = rune.visible = ringW.visible = shards.visible = false; }
  }

  function update(dt) {
    if (dt > 0.1) dt = 0.1; now += dt; sharedU.uNow.value = now;
    if (now > 500) { // rebase clock (keeps float precision)
      for (let i = 0; i < NP; i++) pT.setX(i, pT.getX(i) - 500); for (let i = 0; i < NF; i++) fT.setX(i, fT.getX(i) - 500);
      for (let i = 0; i < K * 2; i++) tBorn[i] -= 500; trailLast -= 500; trailPush -= 500; pEnd -= 500; fEnd -= 500; pDirty = fDirty = true; tBornA.needsUpdate = true; now -= 500; sharedU.uNow.value = now;
    }
    updateRupture(dt);
    for (let i = 0; i < slashPool.length; i++) { const s = slashPool[i]; if (!s.on) continue; s.t += dt; const u = s.m.material.uniforms; const k = s.t / s.dur;
      u.uHead.value = k * (1 + u.uTail.value); u.uT.value = s.t; u.uFade.value = 1 - sstep(0.8, 1.25, k); if (k >= 1.3) { s.on = false; s.m.visible = false; } }
    // trail: push a new sample every SAMPLE_DT, otherwise move the head sample with the blade
    if (trailMesh.visible) {
      if (trailOn && trailTip && trailBase) {
        trailSample();
        if (now - trailPush >= SAMPLE_DT) { tPos.copyWithin(6, 0, (K - 1) * 6); tBorn.copyWithin(2, 0, (K - 1) * 2); trailPush = now; }
        tPos[0] = tBase.x; tPos[1] = tBase.y; tPos[2] = tBase.z; tPos[3] = tTip.x; tPos[4] = tTip.y; tPos[5] = tTip.z; tBorn[0] = tBorn[1] = now; trailLast = now;
        tPosA.needsUpdate = true; tBornA.needsUpdate = true;
      } else if (now - trailLast > TRAIL_LIFE + 0.02) trailMesh.visible = false;
    }
    if (pDirty) { pP.needsUpdate = pV.needsUpdate = pA.needsUpdate = pT.needsUpdate = pC.needsUpdate = true; pDirty = false; }
    if (fDirty) { fP.needsUpdate = fT.needsUpdate = fX.needsUpdate = true; fDirty = false; }
    parts.visible = now < pEnd + 0.02; flashes.visible = now < fEnd + 0.02;   // no draw call while nothing is alive
    // shake: pixel view offset (does not touch camera.position)
    if (sh.on) {
      sh.t += dt; const k = 1 - sh.t / 0.2;
      if (k <= 0) { sh.on = false; camera.clearViewOffset(); }
      else { renderer.getSize(sz); pMat.uniforms.uAspect.value = sz.x / sz.y; const a = sh.amp * k * k * 9; vo.x = Math.sin(sh.t * 150) * a; vo.y = Math.cos(sh.t * 190 + 1) * a * 0.8; camera.setViewOffset(sz.x, sz.y, vo.x, vo.y, sz.x, sz.y); }
    } else { renderer.getSize(sz); pMat.uniforms.uAspect.value = sz.x / sz.y; }
  }

  function shake(strength) { sh.amp = clamp(strength, 0, 1.5); sh.t = 0; sh.on = sh.amp > 0; }

  function slash(heroRoot, comboIndex) {
    const c = SL[((comboIndex | 0) % 3 + 3) % 3], s = slashPool[slashNext]; slashNext ^= 1; const m = s.m;
    heroRoot.updateWorldMatrix(true, false); const e = heroRoot.matrixWorld.elements;
    m.position.set(e[12], e[13] + c.y, e[14]); m.rotation.set(0, Math.atan2(e[8], e[10]), c.tilt, 'YXZ');
    const u = m.material.uniforms; u.uR.value = c.R; u.uWidth.value = c.w; u.uArc.value = c.arc; u.uSign.value = c.sign; u.uBig.value = c.big; u.uTail.value = c.big ? 0.8 : 0.7; u.uHead.value = 0; u.uFade.value = 1; u.uT.value = 0;
    s.t = 0; s.dur = c.dur; s.on = true; m.visible = true;
  }

  function trail(on, tipFn, baseFn) {
    trailOn = !!on;
    if (on) {
      trailTip = tipFn; trailBase = baseFn;
      if (!trailMesh.visible) { trailSample(); trailFill(); trailPush = now; }
      trailMesh.visible = true; trailLast = now;
    }
  }

  function rupture(origin, dirXZ, onImpact) {
    let dx = dirXZ.x, dz = dirXZ.z !== undefined ? dirXZ.z : dirXZ.y; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    R.on = true; R.t = 0; R.burst = false; R.cb = onImpact || null; R.ox = origin.x; R.oy = origin.y; R.oz = origin.z; R.dx = dx; R.dz = dz; R.yaw = Math.atan2(dz, dx);
    const oy = origin.y, px = R.ox, pz = R.oz, r = rng((Math.random() * 1e9) | 0);
    rune.position.set(px, oy + 0.03, pz); runeMat.uniforms.uDirP.value.set(dx, -dz); runeMat.uniforms.uReveal.value = 0; runeMat.uniforms.uRevealC.value = 0; runeMat.uniforms.uFadeC.value = 0; rune.visible = true;
    ringW.position.set(px, oy, pz); ringMat.uniforms.uAlive.value = 0; ringW.visible = false;
    // scorch: oval, centred ahead of the hero
    scorch.position.set(px + dx * 1.5, oy + 0.022, pz + dz * 1.5); scorch.rotation.set(0, -R.yaw + Math.PI / 2, 0); scorch.scale.set(3.9, 1, 4.6);
    scorchMat.uniforms.uFade.value = 0; scorch.visible = false;
    // shards: 3 loose rows inside the 140 deg cone, erupting outward in a wave
    for (let i = 0; i < NS; i++) {
      const f = (i + r() * 0.8) / NS, rr = 0.85 + 2.35 * Math.pow(f, 0.85), a = R.yaw + (r() - 0.5) * ARC * (0.55 + 0.4 * f);
      const sx = px + Math.cos(a) * rr, sz2 = pz + Math.sin(a) * rr, tilt = 0.28 + r() * 0.3;
      _v.set(Math.cos(a) * Math.sin(tilt), Math.cos(tilt), Math.sin(a) * Math.sin(tilt));
      _q.setFromUnitVectors(UP, _v); _q2.setFromAxisAngle(UP, r() * 6.2832); _q.multiply(_q2);
      _m4.compose(_v2.set(sx, oy, sz2), _q, _one); shards.setMatrixAt(i, _m4);
      const hgt = 0.5 + r() * 0.45 + 0.4 * f, wid = 0.15 + r() * 0.09, delay = T_B - 0.015 + f * 0.13;
      aS.setXYZW(i, delay, hgt, wid, r());
      // tip sparks when the shard breaks the ground
      for (let k = 0; k < 2; k++) { const sp = 1 + r() * 1.6;
        emit(sx + _v.x * hgt * 0.8, oy + _v.y * hgt * 0.8, sz2 + _v.z * hgt * 0.8, _v.x * 2.5 + (r() - 0.5) * sp, 2 + r() * 2.5, _v.z * 2.5 + (r() - 0.5) * sp, 0, -11, 0, delay + 0.03, 0.3 + r() * 0.25, 0.05 + r() * 0.035, 0.8, 0.55 + r() * 0.45); }
    }
    shards.instanceMatrix.needsUpdate = true; aS.needsUpdate = true; shardMat.uniforms.uT.value = 0; shards.visible = false;
    // gather motes (windup, inward)
    for (let i = 0; i < 26; i++) { const a = r() * 6.2832, rr = 1.9 + r() * 1.2, life = 0.2 + r() * 0.06, birth = r() * 0.12, y0 = 0.05 + r() * 0.4, sx = Math.cos(a) * rr, sz2 = Math.sin(a) * rr;
      emit(px + sx, oy + y0, pz + sz2, -sx / life * 0.8, (0.9 + r() * 1.1 - y0) / life * 0.55, -sz2 / life * 0.8, 0, 0, 0, birth, life, 0.06 + r() * 0.04, 1.0, 0.5 + r() * 0.35); }
    // burst sparks fanned over the 140 deg arc
    for (let i = 0; i < 46; i++) { const a = R.yaw + (r() - 0.5) * ARC, sp = 3 + r() * 4.5, up = 1.6 + r() * 3.8;
      emit(px + Math.cos(a) * 0.6, oy + 0.3, pz + Math.sin(a) * 0.6, Math.cos(a) * sp, up, Math.sin(a) * sp, 0, -15, 0, T_B + r() * 0.08, 0.3 + r() * 0.3, 0.05 + r() * 0.04, 0.9, 0.35 + r() * 0.65); }
    // aftermath embers inside the cone (slow, rising)
    for (let i = 0; i < 36; i++) { const a = R.yaw + (r() - 0.5) * ARC * 1.05, rr = 0.6 + r() * 2.6;
      emit(px + Math.cos(a) * rr, oy + 0.08, pz + Math.sin(a) * rr, (r() - 0.5) * 0.4, 0.5 + r() * 0.9, (r() - 0.5) * 0.4, 0, 0.25, 0, T_B + 0.15 + r() * 0.35, 0.55 + r() * 0.45, 0.045 + r() * 0.035, 0.1, 0.15 + r() * 0.5); }
    flash(px, oy + 0.25, pz, 0.0, 0.2, 1.0, 2, 0);                                       // windup spark at the feet
    flash(px + dx * 0.8, oy + 0.55, pz + dz * 0.8, T_B - 0.01, 0.12, 1.25, 5, 2);         // short white-gold core
    pDirty = fDirty = true;
  }

  const _toCam = new THREE.Vector3();
  function impact(pos, opt) {
    const crit = !!(opt && opt.crit), r = rng((Math.random() * 1e9) | 0);
    // spawn on the camera side of the target so sparks are not hidden inside it
    _toCam.copy(camera.position).sub(pos); _toCam.y = 0; _toCam.normalize().multiplyScalar(0.45);
    const x = pos.x + _toCam.x, y = pos.y, z = pos.z + _toCam.z, n = crit ? 26 : 14;
    for (let i = 0; i < n; i++) { const a = r() * 6.2832, sp = (crit ? 3.2 : 2.4) + r() * (crit ? 5.5 : 3.8), up = 1.4 + r() * (crit ? 4.5 : 3.2);
      emit(x, y, z, Math.cos(a) * sp, up, Math.sin(a) * sp, 0, -15, 0, r() * 0.02, 0.22 + r() * (crit ? 0.3 : 0.18), (crit ? 0.065 : 0.055) + r() * 0.04, 0.9, crit ? 0.6 + r() * 0.4 : 0.35 + r() * 0.55); }
    flash(pos.x, pos.y, pos.z, 0, crit ? 0.3 : 0.2, crit ? 1.9 : 1.35, r() * 6, crit ? 1 : 0);
  }

  return { update, slash, trail, rupture, impact, shake, drawCalls() { let n = 0; root.traverseVisible(o => { if (o.isMesh) n++; }); return n; } };
}
