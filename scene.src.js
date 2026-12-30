import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js';
import { Font } from 'three/examples/jsm/loaders/FontLoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import anton from './anton.json';

const font = new Font(anton);
const C = { plum: '#2a0f45', lilac: '#c78bff', pink: '#ff4f9a', gold: '#ffb21f', teal: '#35e6d0', white: '#ffffff', ink: '#12061f', cream: '#fff1e2' };
const { sin, cos, PI, min, max, exp, abs, random } = Math;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a = 0, b = 1) => min(b, max(a, v));
const smooth = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };
const damp = (a, b, k, dt) => lerp(a, b, 1 - exp(-k * dt));

/* where each stop sits, and how the camera frames it */
const STOPS = [
  { d: 14, e: 0.02, side: 0, m: 0.0, bg: ['#1b0638', '#a3258f', '#ff6a5a'], r: [4.75, 0.55, 1.2, 0.62] },
  { d: 11, e: 0.42, side: 1, m: 1, bg: ['#0a0a3a', '#2a2f9c', '#7a5cff'], r: [0, 0.5, 0.1, 0.72] },
  { d: 11, e: 0.05, side: -1, m: 1, bg: ['#2a0a2e', '#8a2352', '#ff9a2e'], r: [-2.35, -2.35, 1.3, 0.5] },
  { d: 11, e: 0.03, side: 1, m: 1, bg: ['#3a0540', '#c4206f', '#ff7eb0'], r: [-2.75, 1.5, 0.5, 0.55] },
  { d: 11, e: 0.1, side: -1, m: 1, bg: ['#04203a', '#0c6a80', '#35d6b8'], r: [2.9, 1.75, 0.2, 0.55] },
  { d: 11, e: 0.04, side: 1, m: 1, bg: ['#1f0a4a', '#6a2ac8', '#ff6fb0'], r: [-2.9, -1.95, 1.4, 0.5] },
  { d: 11, e: 0.12, side: -1, m: 1, bg: ['#3b0626', '#b3143f', '#ff7a4a'], r: [2.95, 1.75, 0.4, 0.52] },
  { d: 11, e: 0.04, side: 1, m: 1, bg: ['#240a4a', '#b03a9a', '#ffb24a'], r: [2.2, -0.35, 0.9, 0.88] }
];
const R = 9, DY = 13, DT = 0.95;

export function createWorld(canvas, { calm = false } = {}) {
  const gl = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  const mobile = () => innerWidth < 900;
  const lite = mobile() || calm;
  gl.toneMapping = T.NeutralToneMapping; gl.toneMappingExposure = 1.02;
  gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFShadowMap;
  let dpr = min(devicePixelRatio || 1, lite ? 1.6 : 1.75);
  const scene = new T.Scene();
  const cam = new T.PerspectiveCamera(35, 1, 0.1, 140);

  /* ---------- light ---------- */
  const envS = new T.Scene();
  envS.add(new T.Mesh(new T.BoxGeometry(20, 20, 20), new T.MeshBasicMaterial({ color: '#2b1450', side: T.BackSide })));
  const soft = (col, k, x, y, z, w, h) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(col).multiplyScalar(k), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); envS.add(m); };
  soft('#ffffff', 9, 0, 9, 3, 9, 5); soft('#ff5fb0', 7, -9, 1, 2, 5, 9); soft('#c9b6ff', 5, 9, 2, 1, 4, 9); soft('#ffffff', 5, 3, 3, 9.5, 3, 4); soft('#ffb347', 5, 0, -9, 2, 9, 5); soft('#a66bff', 5, 0, 2, -9, 12, 6);
  const pm = new T.PMREMGenerator(gl); scene.environment = pm.fromScene(envS, 0.03).texture; scene.environmentIntensity = 0.5;
  const key = new T.DirectionalLight('#fff3e6', 1.75); key.castShadow = true;
  key.shadow.mapSize.set(lite ? 1024 : 2048, lite ? 1024 : 2048); Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 40 }); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.03; key.shadow.radius = 5;
  scene.add(key, key.target, new T.HemisphereLight('#cbb0ff', '#ff5a7a', 0.28));

  /* ---------- sky ---------- */
  const skyU = { a: { value: new T.Color() }, b: { value: new T.Color() }, c: { value: new T.Color() }, asp: { value: 1 }, ctr: { value: new T.Vector2(0.5, 0.45) }, t: { value: 0 } };
  const sky = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
    uniforms: skyU, depthWrite: false, depthTest: false,
    vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,1.,1.);}',
    fragmentShader: `varying vec2 u;uniform vec3 a,b,c;uniform float asp,t;uniform vec2 ctr;
      float h(vec2 p){return fract(sin(dot(p,vec2(12.99,78.23)))*43758.5);}
      void main(){vec2 q=u-ctr;q.x*=asp;float d=length(q*vec2(.8,1.));
        vec3 k=mix(b,a,smoothstep(.05,.95,d));
        float g=exp(-pow(length(q-vec2(0.,-.08))*2.1,2.));k=mix(k,c,g*.62);
        float low=smoothstep(.45,0.,u.y)*.22;k=mix(k,b,low);
        k+=(h(u*917.+t)-.5)*.012;gl_FragColor=vec4(k,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` }));
  sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);

  /* ---------- helpers ---------- */
  const mat = (color, o = {}) => new T.MeshPhysicalMaterial({ color, roughness: 0.24, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.1, ...o });
  const metal = (color, o = {}) => new T.MeshPhysicalMaterial({ color, roughness: 0.2, metalness: 0.92, clearcoat: 0.6, clearcoatRoughness: 0.15, envMapIntensity: 1.5, ...o });
  const glow = (color, k = 2.2) => new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(k), toneMapped: false });
  const mesh = (g, m, p) => { const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = true; if (p) o.position.set(...p); return o; };
  const text3 = (s, size, depth, m, bevel = 0.045) => {
    const g = new TextGeometry(s, { font, size, depth, curveSegments: 10, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.6, bevelSegments: 5 });
    g.computeBoundingBox(); const b = g.boundingBox; g.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -depth / 2);
    const o = mesh(g, m); o.userData.w = b.max.x - b.min.x; o.userData.h = b.max.y - b.min.y; return o;
  };
  const canvasTex = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return { c, x: c.getContext('2d'), t }; };
  const heartShape = s => { const h = new T.Shape(); h.moveTo(0, -s * 0.95); h.bezierCurveTo(-s * 1.5, 0.05 * s, -s * 0.95, s * 1.05, 0, s * 0.45); h.bezierCurveTo(s * 0.95, s * 1.05, s * 1.5, 0.05 * s, 0, -s * 0.95); return h; };
  const heartGeo = (s, d) => { const g = new T.ExtrudeGeometry(heartShape(s), { depth: d, bevelEnabled: true, bevelThickness: s * 0.18, bevelSize: s * 0.14, bevelSegments: 6, curveSegments: 18 }); g.translate(0, 0, -d / 2); return g; };
  const frame = (u, out) => { const th = u * DT; out.set(sin(th) * R, -u * DY, cos(th) * R); return th; };
  const st = STOPS.map((s, i) => { const g = new T.Group(); g.rotation.y = frame(i, g.position); const inner = new T.Group(); g.add(inner); scene.add(g); return { g, inner, tick() {} }; });

  /* ---------- 0: name, portal, 3D portrait ---------- */
  const nameMat = mat('#ff5fae', { emissive: '#ff2f8f', emissiveIntensity: 0.3, roughness: 0.16, metalness: 0.2, iridescence: 1, iridescenceIOR: 1.35, iridescenceThicknessMinimum: 120, iridescenceThicknessMaximum: 420, envMapIntensity: 1.5 });
  const letters = []; const nameG = new T.Group(); st[0].inner.add(nameG);
  const LS = 2.62;
  function makeWord(w) { let x = 0; const arr = []; for (const ch of w) { const adv = anton.glyphs[ch].ha / anton.resolution * LS; const m = text3(ch, LS, 0.55, nameMat, 0.07); arr.push({ m, cx: x + adv / 2 }); x += adv; } return { arr, w: x }; }
  const w1 = makeWord('SUSMITA'), w2 = makeWord('SEN');
  [...w1.arr, ...w2.arr].forEach((l, i) => { letters.push({ ...l, home: new T.Vector3(), ry: 0, vy: 0, rx: 0, vx: 0, z: 0, vz: 0, s: 0, vs: 0, i }); nameG.add(l.m); });
  const portal = new T.Group(); st[0].inner.add(portal);
  const PR = 2.55;
  portal.add(mesh(new T.TorusGeometry(PR + 0.06, 0.2, 40, 160), metal(C.gold)));
  const disc = new T.Mesh(new T.CircleGeometry(PR, 96), new T.ShaderMaterial({ uniforms: { t: { value: 0 } }, vertexShader: 'varying vec2 u;void main(){u=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 u;uniform float t;void main(){float r=length(u)*2.;float a=atan(u.y,u.x);float w=.5+.5*sin(r*16.-t*1.6+sin(a*3.+t*.5)*1.2);
      vec3 k=mix(vec3(1.,.72,.12),vec3(1.,.2,.42),smoothstep(.1,1.,r));k=mix(k,k*1.35,w*.28);gl_FragColor=vec4(k,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` })); disc.position.z = -0.42; portal.add(disc);
  const inner2 = mesh(new T.CylinderGeometry(PR, PR, 0.5, 96, 1, true), mat('#ff7a3d', { side: T.BackSide })); inner2.rotation.x = PI / 2; inner2.position.z = -0.2; portal.add(inner2);
  const L = new T.TextureLoader(); const photo = L.load('susmita.webp'); photo.colorSpace = T.SRGBColorSpace; photo.anisotropy = 8; const depth = L.load('depth.png');
  const PS = PR * 2;
  const face3 = new T.Mesh(new T.PlaneGeometry(PS, PS, 200, 200), new T.ShaderMaterial({ transparent: true, uniforms: { map: { value: photo }, dep: { value: depth }, amp: { value: 1.15 } },
    vertexShader: `varying vec2 u;varying float vd;uniform sampler2D dep;uniform float amp;void main(){u=uv;vec2 q=uv*2.-1.;float r=length(q);float edge=q.y<0.?1.-smoothstep(.72,.985,r):1.;edge*=1.-smoothstep(.93,1.,abs(q.x));
      float d=texture2D(dep,uv).r;vd=d;vec3 p=position;p.z+=.06+(d-.25)*amp*edge;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader: `varying vec2 u;varying float vd;uniform sampler2D map;void main(){vec4 k=texture2D(map,u);vec2 q=u*2.-1.;float r=length(q);float m=q.y>0.?1.:1.-smoothstep(.978,.992,r);k.a*=m;if(k.a<.04)discard;
      gl_FragColor=vec4(k.rgb*1.02,k.a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` })); face3.renderOrder = 2; portal.add(face3);
  // little orbiting things round the portal
  const orbiters = [];
  [[heartGeo(0.2, 0.1), mat(C.pink)], [new T.IcosahedronGeometry(0.2, 0), metal(C.gold)], [new RoundedBoxGeometry(0.34, 0.34, 0.34, 5, 0.09), mat(C.teal)], [new T.SphereGeometry(0.17, 32, 24), mat(C.lilac)], [new T.TorusGeometry(0.17, 0.07, 20, 40), mat(C.cream)], [new T.OctahedronGeometry(0.2, 0), mat('#ff9ad0', { transmission: 0 })]].forEach(([g, m], i) => { const o = mesh(g, m); portal.add(o); orbiters.push({ o, a: i / 6 * PI * 2 }); });
  let layoutHero = () => {};
  st[0].tick = (t, dt, p) => {
    disc.material.uniforms.t.value = t;
    portal.rotation.y = damp(portal.rotation.y, p.x * 0.42, 4, dt); portal.rotation.x = damp(portal.rotation.x, -p.y * 0.2, 4, dt);
    orbiters.forEach(({ o, a }, i) => { const q = a + t * 0.32; o.position.set(cos(q) * 3.15, sin(q) * 0.95 - 0.75 + cos(q) * 0.55, sin(q) * -2.1); o.rotation.set(t * 0.7 + i, t * 0.9 + i, 0); });
    for (const l of letters) {
      const born = t > 0.15 + l.i * 0.07 ? 1 : 0;
      const dx = p.lx - l.m.position.x, dy = p.ly - l.home.y, near = p.active ? exp(-(dx * dx + dy * dy) / (1.1 * nameG.scale.x)) : 0;
      const spring = (x, v, to, k, c) => { v += ((to - x) * k - v * c) * dt; return [x + v * dt, v]; };
      [l.ry, l.vy] = spring(l.ry, l.vy, near * (dx > 0 ? -1.15 : 1.15) + p.x * 0.12, 70, 6);
      [l.rx, l.vx] = spring(l.rx, l.vx, near * 0.35 - p.y * 0.1, 70, 7);
      [l.z, l.vz] = spring(l.z, l.vz, near * 0.9, 80, 8);
      [l.s, l.vs] = spring(l.s, l.vs, born, 110, 11);
      l.m.rotation.set(l.rx, l.ry, 0); l.m.scale.setScalar(max(0.001, l.s)); l.m.position.set(l.home.x, l.home.y + sin(t * 1.1 + l.i * 0.55) * 0.045 + (1 - l.s) * 2, l.home.z + l.z);
    }
  };

  /* ---------- the robot ---------- */
  const robot = new T.Group(); scene.add(robot); const bot = new T.Group(); robot.add(bot);
  const shell = mat('#e9dcfb', { roughness: 0.18 }), accent = mat(C.pink), gold = metal(C.gold);
  const head = new T.Group(); bot.add(head); head.position.y = 0.42;
  head.add(mesh(new RoundedBoxGeometry(1.62, 1.28, 1.2, 10, 0.52), shell));
  head.add(mesh(new RoundedBoxGeometry(1.34, 0.92, 0.4, 10, 0.19), mat('#150824', { roughness: 0.08 }), [0, -0.03, 0.46]));
  const eye = canvasTex(512, 336); const eyes = new T.Mesh(new T.PlaneGeometry(1.24, 0.81), new T.MeshBasicMaterial({ map: eye.t, transparent: true, toneMapped: false })); eyes.material.color.setScalar(1.7); eyes.position.set(0, -0.03, 0.667); head.add(eyes);
  [-1, 1].forEach(s => { const e = mesh(new T.CylinderGeometry(0.27, 0.27, 0.2, 40), accent, [s * 0.86, -0.02, 0]); e.rotation.z = PI / 2; const r = mesh(new T.TorusGeometry(0.2, 0.05, 16, 40), gold, [s * 0.965, -0.02, 0]); r.rotation.y = PI / 2; head.add(e, r); });
  head.add(mesh(new T.CylinderGeometry(0.03, 0.045, 0.34, 16), gold, [0, 0.78, 0])); const tip = new T.Mesh(new T.SphereGeometry(0.11, 24, 18), glow(C.teal, 2.4)); tip.position.y = 1.0; head.add(tip);
  const bindi = mesh(new T.SphereGeometry(0.055, 20, 14), mat('#e3123f', { emissive: '#e3123f', emissiveIntensity: 0.5 }), [0, 0.515, 0.6]); bindi.scale.z = 0.5; head.add(bindi);
  const torso = new T.Group(); bot.add(torso); torso.position.y = -0.62;
  const belly = mesh(new T.SphereGeometry(0.56, 48, 36), shell); belly.scale.set(1, 0.92, 0.86); torso.add(belly);
  const skirt = mesh(new T.TorusGeometry(0.42, 0.075, 20, 60), accent, [0, -0.27, 0]); skirt.rotation.x = PI / 2; skirt.scale.set(1, 0.88, 1); torso.add(skirt);
  for (let i = -3; i <= 3; i++) { const a = i * 0.27; const d = mesh(new T.OctahedronGeometry(i ? 0.062 : 0.085, 0), i ? gold : mat(C.teal), [sin(a) * 0.5, 0.2 - cos(a * 1.7) * 0.13, cos(a) * 0.44]); torso.add(d); }
  const jet = new T.Mesh(new T.ConeGeometry(0.27, 0.62, 32, 1, true), new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { t: { value: 0 } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 u;uniform float t;void main(){float a=pow(1.-u.y,1.6);a=u.y*u.y*(.8+.2*sin(t*30.));gl_FragColor=vec4(vec3(.25,1.6,1.5)*a,a*.8);}' })); jet.rotation.x = PI; jet.position.y = -0.78; torso.add(jet);
  const arms = [-1, 1].map(s => { const g = new T.Group(); g.position.set(s * 0.68, -0.42, 0.05); const a = mesh(new T.CapsuleGeometry(0.1, 0.32, 8, 20), shell, [0, -0.24, 0]); const h = mesh(new T.SphereGeometry(0.15, 28, 20), accent, [0, -0.52, 0]); g.add(a, h); bot.add(g); return g; });
  const memOrb = new T.Group(); [[0.13, C.gold], [0.09, C.pink], [0.07, C.teal]].forEach(([r, c], i) => { const m = new T.Mesh(new T.SphereGeometry(r, 20, 14), glow(c, 1.5)); m.userData.a = i * 2.1; memOrb.add(m); }); head.add(memOrb);
  let mood = 'ok', drawn = '';
  function drawEyes(key, open, t) {
    const { x, t: tex } = eye; x.clearRect(0, 0, 512, 336); x.fillStyle = x.strokeStyle = '#7dfff0'; x.lineCap = x.lineJoin = 'round'; x.lineWidth = 26;
    const L2 = [150, 362], y = 160;
    for (const [k, cx] of L2.entries()) {
      if (key === 'happy') { x.beginPath(); x.arc(cx, y + 26, 48, PI * 1.12, PI * 1.88); x.stroke(); }
      else if (key === 'love') { x.fillStyle = '#ff6fb4'; x.save(); x.translate(cx, y); x.scale(1, -1); const s = 56; x.beginPath(); x.moveTo(0, -s * 0.95); x.bezierCurveTo(-s * 1.5, 0.05 * s, -s * 0.95, s * 1.05, 0, s * 0.45); x.bezierCurveTo(s * 0.95, s * 1.05, s * 1.5, 0.05 * s, 0, -s * 0.95); x.fill(); x.restore(); }
      else if (key === 'dead') { x.strokeStyle = '#ff6f8f'; x.beginPath(); x.moveTo(cx - 36, y - 36); x.lineTo(cx + 36, y + 36); x.moveTo(cx + 36, y - 36); x.lineTo(cx - 36, y + 36); x.stroke(); }
      else if (key === 'dizzy') { x.lineWidth = 13; x.beginPath(); for (let a = 0; a < 15; a += 0.25) { const r = a * 4, q = a + t * 9 * (k ? 1 : -1); x.lineTo(cx + cos(q) * r, y + sin(q) * r); } x.stroke(); }
      else { const h = max(10, 104 * open * (key === 'smug' ? 0.42 : 1)), dy = key === 'think' ? -26 : 0, dx = key === 'think' ? 20 : 0; x.beginPath(); x.roundRect(cx - 34 + dx, y - h / 2 + dy + (key === 'smug' ? 14 : 0), 68, h, 34); x.fill(); }
    }
    x.lineWidth = 15; x.strokeStyle = key === 'dead' ? '#ff6f8f' : key === 'love' ? '#ff6fb4' : '#7dfff0'; x.beginPath();
    if (key === 'happy' || key === 'love') x.arc(256, 226, 34, PI * 0.12, PI * 0.88); else if (key === 'think') { x.moveTo(240, 258); x.lineTo(276, 252); } else if (key === 'dead' || key === 'dizzy') { for (let i = 0; i <= 8; i++) x.lineTo(212 + i * 11, 258 + (i % 2 ? 9 : -9)); } else if (key === 'smug') { x.moveTo(232, 262); x.quadraticCurveTo(272, 270, 292, 242); } else x.arc(256, 234, 24, PI * 0.18, PI * 0.82);
    x.stroke(); tex.needsUpdate = true;
  }
  const over = { on: false, from: new T.Vector3(), to: new T.Vector3(), t: 1, dur: 0.5, now: new T.Vector3() };
  let wave = 0, spin = 0; const rest = () => mobile() ? new T.Vector3(0, 0.55, 0) : new T.Vector3(0, 0.5, 0.1);

  /* ---------- 1: the loop you can break ---------- */
  const les = st[1].inner; les.position.y = -0.1; les.scale.setScalar(0.84);
  const padPos = { think: [-2.15, -1.35, 0.95], act: [2.15, -1.35, 0.95], observe: [0, -1.35, -2.1] }; const pads = {};
  const padCol = { think: C.lilac, act: C.gold, observe: C.teal };
  for (const k in padPos) {
    const g = new T.Group(); g.position.set(...padPos[k]);
    const m = mat(padCol[k], { emissive: padCol[k], emissiveIntensity: 0 });
    g.add(mesh(new T.CylinderGeometry(1.0, 1.08, 0.34, 72), mat('#5a35b8'), [0, -0.12, 0]));
    const top = mesh(new T.CylinderGeometry(0.84, 0.84, 0.22, 72), m, [0, 0.12, 0]); g.add(top);
    const tx = text3(k.toUpperCase(), 0.46, 0.13, mat('#ffffff', { roughness: 0.4, emissive: '#ffffff', emissiveIntensity: 0.3 }), 0.02); tx.position.set(0, -0.2, 1.3); g.add(tx);
    les.add(g); pads[k] = { g, m, top, lit: 0, y: 0 };
  }
  const track = new T.Mesh(new T.TorusGeometry(2.22, 0.055, 16, 160), glow('#ffd27a', 0.9)); track.rotation.x = PI / 2; track.position.set(0, -1.5, -0.05); les.add(track);
  const pulses = Array.from({ length: 9 }, (_, i) => { const m = new T.Mesh(new T.SphereGeometry(0.1, 16, 12), glow(C.gold, 2.4)); les.add(m); return m; });
  const parcel = new T.Group(); parcel.add(mesh(new RoundedBoxGeometry(0.72, 0.56, 0.72, 5, 0.07), mat('#ff8a3c')), mesh(new RoundedBoxGeometry(0.75, 0.59, 0.17, 4, 0.03), mat('#fff')), mesh(new RoundedBoxGeometry(0.17, 0.59, 0.75, 4, 0.03), mat('#fff'))); parcel.userData.s = 1; les.add(parcel);
  const parts = { tool: true, memory: true, limit: true }; let lit = null, loopSpeed = 1;
  st[1].tick = (t, dt) => {
    for (const k in pads) { const p = pads[k]; p.lit = damp(p.lit, lit === k ? 1 : 0, 9, dt); p.m.emissiveIntensity = p.lit * 1.5; p.top.position.y = 0.12 - p.lit * 0.07; const off = k === 'act' && !parts.tool; p.m.color.lerp(new T.Color(off ? '#5b4a6b' : padCol[k]), 1 - exp(-6 * dt)); }
    pulses.forEach((m, i) => { const a = i / 9 * PI * 2 + t * 0.8 * loopSpeed; m.position.set(cos(a) * 2.22, -1.5, sin(a) * 2.22 - 0.05); m.scale.setScalar(0.7 + 0.5 * sin(a * 3 + t)); });
    parcel.userData.s = damp(parcel.userData.s, parts.tool ? 1 : 0.001, 8, dt); parcel.scale.setScalar(parcel.userData.s); parcel.position.set(3.25, -0.45 + sin(t * 1.6) * 0.1, 1.0); parcel.rotation.set(0.2, t * 0.6, 0.12);
  };

  /* ---------- 2: ZeroToPlaced, the chakravyuh ---------- */
  const zt = st[2].inner; const rings = [];
  const arc = (ro, ri, a0, a1) => { const s = new T.Shape(); s.absarc(0, 0, ro, a0, a1, false); s.absarc(0, 0, ri, a1, a0, true); s.closePath(); const g = new T.ExtrudeGeometry(s, { depth: 0.5, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 4, curveSegments: 60 }); g.translate(0, 0, -0.25); return g; };
  [[2.75, C.gold, [[0.25, 2.6], [2.95, 5.95]], 1], [2.2, C.pink, [[0.6, 3.3], [3.75, 6.5]], 0], [1.65, C.lilac, [[-0.4, 1.9], [2.35, 5.4]], 0], [1.1, C.cream, [[0.9, 6.4]], 0]].forEach(([r, c, segs, me], i) => { const g = new T.Group(); const m = me ? metal(c) : mat(c); segs.forEach(([a, b]) => g.add(mesh(arc(r, r - 0.26, a, b), m))); zt.add(g); rings.push(g); });
  const cup = new T.Group(); const pts = [[0, -0.42], [0.3, -0.42], [0.3, -0.34], [0.09, -0.26], [0.07, -0.05], [0.2, 0.05], [0.36, 0.28], [0.4, 0.56], [0.36, 0.56], [0.3, 0.3], [0, 0.12]].map(p => new T.Vector2(...p));
  cup.add(mesh(new T.LatheGeometry(pts, 64), metal(C.gold))); [-1, 1].forEach(s => { const h = mesh(new T.TorusGeometry(0.15, 0.035, 14, 40), metal(C.gold), [s * 0.42, 0.34, 0]); cup.add(h); }); cup.scale.setScalar(1.25); zt.add(cup);
  st[2].tick = (t, dt, p) => { rings.forEach((g, i) => { g.rotation.z = t * (i % 2 ? -0.32 : 0.26) * (1 + i * 0.25); g.rotation.x = sin(t * 0.5 + i * 0.8) * 0.3 * (i + 1) * 0.5 - p.y * 0.35; g.rotation.y = cos(t * 0.42 + i * 0.9) * 0.3 * (i + 1) * 0.5 + p.x * 0.6; }); cup.rotation.y = t * 1.1; cup.position.y = sin(t * 1.4) * 0.06 - 0.05; };

  /* ---------- 3: Tiny Didi, a phone that plays ---------- */
  const td = st[3].inner; const phone = new T.Group(); td.add(phone);
  phone.add(mesh(new RoundedBoxGeometry(2.66, 5.3, 0.34, 10, 0.16), mat('#1c0b2e', { roughness: 0.12 })));
  const rim = mesh(new RoundedBoxGeometry(2.74, 5.38, 0.22, 10, 0.1), metal(C.lilac)); phone.add(rim);
  const scr = canvasTex(512, 1040); const scrM = new T.Mesh(new T.PlaneGeometry(2.44, 4.96), new T.MeshBasicMaterial({ map: scr.t, transparent: true })); scrM.position.z = 0.176; phone.add(scrM);
  const img = new Image(); img.src = 'susmita.webp';
  const WORDS = ['TOKEN', 'RAG', 'MCP', 'AI AGENT']; let scrT = -1;
  function drawScreen(t) {
    const { x } = scr, n = Math.floor(t / 2.6), f = (t / 2.6) % 1; x.clearRect(0, 0, 512, 1040); x.save(); x.beginPath(); x.roundRect(0, 0, 512, 1040, 58); x.clip();
    const g = x.createLinearGradient(0, 0, 0, 1040); g.addColorStop(0, ['#7a3cff', '#ff3d8b', '#00a99d', '#ff8a1f'][n % 4]); g.addColorStop(1, ['#ff5fae', '#ffb21f', '#5b3cff', '#ff3d8b'][n % 4]); x.fillStyle = g; x.fillRect(0, 0, 512, 1040);
    x.fillStyle = '#ffffff2b'; x.beginPath(); x.arc(256, 820, 330, 0, 7); x.fill();
    if (img.complete && img.naturalWidth) x.drawImage(img, -60, 470, 620, 620);
    const pop = min(1, f * 5), k = 1 + 0.25 * sin(pop * PI) * (1 - pop); x.textAlign = 'center'; x.save(); x.translate(256, 235); x.scale(pop * k, pop * k); x.fillStyle = '#fff'; const w = WORDS[n % 4]; x.font = `${w.length > 5 ? 118 : 176}px Anton`; x.fillText(w, 0, 0); x.restore();
    x.fillStyle = '#1c0b2e'; x.font = '66px Anton'; x.fillText('KYA HOTA HAI?', 256, 335);
    x.fillStyle = '#0000004d'; x.fillRect(36, 1000, 440, 8); x.fillStyle = '#fff'; x.fillRect(36, 1000, 440 * f, 8); x.restore(); scr.t.needsUpdate = true;
  }
  const play = new T.Group(); play.add(mesh(new RoundedBoxGeometry(1.25, 0.92, 0.36, 8, 0.17), mat('#ff2f6d'))); const tri = new T.Shape(); tri.moveTo(-0.16, -0.22); tri.lineTo(0.24, 0); tri.lineTo(-0.16, 0.22); tri.closePath(); play.add(mesh(new T.ExtrudeGeometry(tri, { depth: 0.1, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 4 }), mat('#fff'), [0, 0, 0.17])); td.add(play);
  const qm = text3('?', 1.25, 0.32, mat(C.gold), 0.06); td.add(qm); const hearts = [0, 1, 2, 3].map(i => { const h = mesh(heartGeo(0.24, 0.12), mat(i % 2 ? '#fff' : C.pink)); td.add(h); return h; });
  st[3].tick = (t, dt, p) => {
    if (abs(t - scrT) > 0.05) { drawScreen(t); scrT = t; }
    phone.rotation.set(-p.y * 0.25 + 0.05, damp(phone.rotation.y, -0.38 + p.x * 0.6, 5, dt), 0.05); phone.position.y = sin(t * 1.1) * 0.09;
    play.position.set(2.0, 1.35 + sin(t * 1.5) * 0.12, 0.8); play.rotation.set(0.1, -0.4 + sin(t) * 0.2, -0.12); qm.position.set(-1.95, -1.55 + cos(t * 1.3) * 0.12, 0.8); qm.rotation.set(0, sin(t * 0.9) * 0.6, 0.2);
    hearts.forEach((h, i) => { const q = (t * 0.22 + i * 0.25) % 1; h.position.set(1.75 + sin(q * 7 + i) * 0.3, -2.3 + q * 3.4, 0.7); h.scale.setScalar(sin(q * PI) * 1.05 + 0.001); h.rotation.y = sin(t * 2 + i) * 0.6; });
  };

  /* ---------- 4: books ---------- */
  const bk = st[4].inner; const books = [];
  [['ZERO TO', 'FDE', '#ffb21f'], ['0 TO', '40 LPA', '#ffc94d'], ['AI/ML', 'LAUNCHPAD', '#35e6d0'], ['ATS', 'RESUME', '#c78bff']].forEach(([a, b, c], i) => {
    const f = canvasTex(512, 720), x = f.x; const g = x.createLinearGradient(0, 0, 512, 720); g.addColorStop(0, '#3a1c78'); g.addColorStop(0.5, '#170b33'); g.addColorStop(1, '#0d0620'); x.fillStyle = g; x.fillRect(0, 0, 512, 720);
    x.font = '92px Anton'; x.fillStyle = '#fff'; x.fillText(a.replace('/', '/'), 42, 140); x.fillStyle = c; x.font = `${b.length > 7 ? 92 : 116}px Anton`; x.fillText(b, 40, 256);
    x.strokeStyle = c; x.lineWidth = 9; x.lineJoin = 'round'; x.beginPath(); const P = [[46, 600], [120, 560], [180, 570], [250, 500], [310, 480], [370, 410], [460, 340]]; P.forEach(q => x.lineTo(...q)); x.stroke(); P.forEach((q, k) => { x.beginPath(); x.arc(q[0], q[1], k === 6 ? 20 : 11, 0, 7); x.fillStyle = k === 6 ? '#fff' : c; x.fill(); });
    x.fillStyle = '#ffffffb0'; x.font = '600 26px Bricolage'; x.fillText('Ribhu & Susmita', 44, 676);
    const cover = mat('#fff', { map: f.t, roughness: 0.32 }), side = mat(c, { roughness: 0.35 }), page = new T.MeshStandardMaterial({ color: '#fff6e6', roughness: 0.9 });
    const o = new T.Group(); o.add(mesh(new T.BoxGeometry(2.3, 3.2, 0.06), [side, side, side, side, cover, side], [0, 0, 0.2])); o.add(mesh(new T.BoxGeometry(2.3, 3.2, 0.06), side, [0, 0, -0.2])); o.add(mesh(new T.BoxGeometry(2.18, 3.06, 0.36), page, [0.02, 0, 0])); o.add(mesh(new T.BoxGeometry(0.08, 3.2, 0.46), side, [-1.15, 0, 0])); bk.add(o); books.push(o);
  });
  let bookSpin = 0, bookV = 0;
  st[4].tick = (t, dt, p) => { bookV = damp(bookV, 0.42 + p.x * 1.1, 2, dt); bookSpin += bookV * dt; books.forEach((o, i) => { const a = bookSpin + i * PI / 2; o.position.set(sin(a) * 2.05, sin(t * 1.2 + i * 1.6) * 0.12 - 0.05, cos(a) * 2.05 - 0.7); o.rotation.set(0.04, a * 1 - 0 + sin(t + i) * 0.06, sin(t * 0.8 + i) * 0.04); }); };

  /* ---------- 5: 172K, one ball = 100 people ---------- */
  const N = 1720, ig = st[5].inner; const crowd = new T.InstancedMesh(new T.SphereGeometry(0.1, 14, 10), mat('#fff', { roughness: 0.3, clearcoat: 0.6 }), N); crowd.castShadow = !lite; crowd.receiveShadow = true; crowd.frustumCulled = false; ig.add(crowd);
  const hx = new Float32Array(N * 3), px = new Float32Array(N * 3), vx = new Float32Array(N * 3), sz = new Float32Array(N); const M = new T.Matrix4(), col = new T.Color();
  { const c = canvasTex(420, 200), x = c.x; x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = '178px Anton'; x.fillText('172K', 210, 176); const d = x.getImageData(0, 0, 420, 200).data; const cand = []; for (let yy = 0; yy < 200; yy += 2) for (let xx = 0; xx < 420; xx += 2) if (d[(yy * 420 + xx) * 4 + 3] > 140) cand.push([xx, yy]);
    const pal = ['#ff4f9a', '#ffb21f', '#ffffff', '#c78bff', '#35e6d0', '#ff7a4a']; const used = [];
    for (let i = 0; i < N; i++) { let best = null, bd = -1; for (let k = 0; k < 7; k++) { const q = cand[Math.floor(random() * cand.length)], z = (random() - 0.5) * 0.75, a = (q[0] - 210) / 58, b = (106 - q[1]) / 58; let m = 9; for (let j = max(0, i - 260); j < i; j++) { const u = used[j]; m = min(m, (u[0] - a) ** 2 + (u[1] - b) ** 2 + (u[2] - z) ** 2); } if (m > bd) { bd = m; best = [a, b, z]; } } used.push(best);
      hx.set(best, i * 3); px[i * 3] = (random() - 0.5) * 16; px[i * 3 + 1] = (random() - 0.5) * 12; px[i * 3 + 2] = (random() - 0.5) * 9; sz[i] = 0.72 + random() * 0.6; crowd.setColorAt(i, col.set(pal[Math.floor(random() * pal.length)])); } }
  st[5].tick = (t, dt, p, on) => {
    const k = on > 0.45 ? 26 : 1.6, c = on > 0.45 ? 5.2 : 1.2, h = min(dt, 0.033);
    for (let i = 0; i < N; i++) { const j = i * 3, ddx = px[j] - p.lx, ddy = px[j + 1] - p.ly, r2 = ddx * ddx + ddy * ddy; let fx = 0, fy = 0, fz = 0; if (p.active && r2 < 1.1) { const f = (1.1 - r2) * 95; fx = ddx * f; fy = ddy * f; fz = (i % 2 ? 1 : -1) * f * 0.55; }
      const wob = sin(t * 1.4 + i) * 0.03; const tx = on > 0.45 ? hx[j] : hx[j] * 1.9 + sin(i) * 3, ty = on > 0.45 ? hx[j + 1] + wob : cos(i * 1.3) * 4.5, tz = on > 0.45 ? hx[j + 2] : sin(i * 2.1) * 4;
      vx[j] += ((tx - px[j]) * k + fx - vx[j] * c) * h; vx[j + 1] += ((ty - px[j + 1]) * k + fy - vx[j + 1] * c) * h; vx[j + 2] += ((tz - px[j + 2]) * k + fz - vx[j + 2] * c) * h;
      px[j] += vx[j] * h; px[j + 1] += vx[j + 1] * h; px[j + 2] += vx[j + 2] * h; M.makeScale(sz[i], sz[i], sz[i]); M.setPosition(px[j], px[j + 1], px[j + 2]); crowd.setMatrixAt(i, M); }
    crowd.instanceMatrix.needsUpdate = true; ig.rotation.y = damp(ig.rotation.y, p.x * 0.35, 4, dt);
  };

  /* ---------- 6: the runaway No ---------- */
  const ap = st[6].inner; const button = (label, c, tc) => { const g = new T.Group(); const base = mesh(new T.CylinderGeometry(1.08, 1.2, 0.42, 80), mat('#2a0f45')); base.rotation.x = PI / 2; const cap = new T.Group(); const b = mesh(new T.CylinderGeometry(0.86, 0.92, 0.5, 80), mat(c, { roughness: 0.14 }), [0, 0, 0.32]); b.rotation.x = PI / 2; const tx = text3(label, 0.62, 0.14, mat(tc), 0.025); tx.position.z = 0.63; cap.add(b, tx); g.add(base, cap); g.userData = { cap, press: 0 }; ap.add(g); return g; };
  const yes = button('YES', '#ff2f7d', '#ffffff'), no = button('NO', '#f6ecff', '#2a0f45'); yes.position.set(-1.35, -0.55, 0); no.position.set(1.45, -0.55, 0); yes.scale.setScalar(0.9);
  const val = text3('VALENTINE?', 0.95, 0.24, mat(C.gold), 0.04); val.position.set(0, 2.5, -1.2); const bigHeart = mesh(heartGeo(1.85, 0.6), mat('#ff3d7f', { roughness: 0.16 }), [0, -0.5, -2.2]); ap.add(val, bigHeart);
  const noT = new T.Vector2(1.45, -0.55), noV = new T.Vector2(); let said = false;
  st[6].tick = (t, dt, p, on) => {
    if (p.active && on > 0.6) { const dx = no.position.x - p.lx, dy = no.position.y - p.ly, d = Math.hypot(dx, dy); if (d < 1.55) { const lim = mobile() ? 1.5 : 2.5; let best = -1, nx = 0, ny = 0; for (let q = 0; q < 24; q++) { const x = (random() * 2 - 1) * lim, y = random() * 3.1 - 2.3, dy2 = Math.hypot(x - yes.position.x, y - yes.position.y), dp = Math.hypot(x - p.lx, y - p.ly), sc = min(dy2, 2.25) * 2 + min(dp, 2.4); if (sc > best) { best = sc; nx = x; ny = y; } } noT.set(nx, ny); } }
    noV.x += ((noT.x - no.position.x) * 90 - noV.x * 11) * dt; noV.y += ((noT.y - no.position.y) * 90 - noV.y * 11) * dt; no.position.x += noV.x * dt; no.position.y += noV.y * dt; no.position.z = 0.9; no.rotation.set(-noV.y * 0.03, noV.x * 0.05, -noV.x * 0.04);
    const over1 = p.active && Math.hypot(yes.position.x - p.lx, yes.position.y - p.ly) < 0.95; yes.userData.press = damp(yes.userData.press, said ? 1 : over1 ? 0.45 : 0, 14, dt); yes.userData.cap.position.z = -yes.userData.press * 0.22; yes.scale.setScalar(1 + sin(t * 3) * 0.02); yes.rotation.y = p.x * 0.3; world.hot = world.hot || (over1 && on > 0.6);
    const beat = 1 + exp(-((t * 1.2 % 1) * 6)) * 0.07; bigHeart.scale.setScalar(beat); bigHeart.rotation.y = sin(t * 0.7) * 0.25 + p.x * 0.2; val.rotation.y = p.x * 0.3; val.position.y = 2.5 + sin(t * 1.3) * 0.06;
  };

  /* ---------- 7: letter ---------- */
  const ct = st[7].inner; const env = new T.Group(); ct.add(env); env.add(mesh(new RoundedBoxGeometry(3.9, 2.6, 0.42, 8, 0.12), mat('#fff1e2')));
  const fl = new T.Shape(); fl.moveTo(-1.86, 0); fl.lineTo(1.86, 0); fl.lineTo(0.16, -1.42); fl.quadraticCurveTo(0, -1.55, -0.16, -1.42); fl.closePath(); const flap = new T.Group(); flap.add(mesh(new T.ExtrudeGeometry(fl, { depth: 0.06, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.03, bevelSegments: 3 }), mat('#ffd9b8'))); flap.position.set(0, 1.24, 0.22); env.add(flap);
  const seal = mesh(heartGeo(0.34, 0.12), mat('#ff2f6d'), [0, -0.12, 0.42]); env.add(seal);
  st[7].tick = (t, dt, p, on) => { env.scale.setScalar(0.9); env.rotation.set(-0.08 - p.y * 0.3, 0.32 + p.x * 0.5, -0.07 + sin(t * 0.8) * 0.03); env.position.set(mobile() ? 0 : -1.0, sin(t * 1.1) * 0.12 + 0.15, 0); seal.scale.setScalar(1 + sin(t * 4) * 0.05); if (p.active && on > 0.6 && abs(p.lx - env.position.x) < 1.9 && abs(p.ly) < 1.4) world.hot = true; };

  /* ---------- hearts that burst ---------- */
  const BN = 60, burst = new T.InstancedMesh(heartGeo(0.17, 0.08), mat(C.pink), BN); burst.frustumCulled = false; burst.visible = false; scene.add(burst); const bp = Array.from({ length: BN }, () => ({ p: new T.Vector3(), v: new T.Vector3(), r: random() * 6 })); let bt = 9; for (let i = 0; i < BN; i++) burst.setColorAt(i, col.set([C.pink, '#fff', C.gold, C.lilac][i % 4]));
  const Q = new T.Quaternion(), E = new T.Euler(), S = new T.Vector3();
  function pop(i, lx, ly) { const o = st[i].inner.localToWorld(new T.Vector3(lx, ly, 1)); bp.forEach(b => { b.p.copy(o); b.v.set((random() - 0.5) * 9, random() * 8 + 1, (random() - 0.5) * 9); }); bt = 0; burst.visible = true; }

  /* ---------- things drifting between stops ---------- */
  const drift = []; { const gs = [new T.SphereGeometry(0.5, 40, 28), new T.TorusGeometry(0.42, 0.17, 24, 60), new T.CapsuleGeometry(0.24, 0.6, 10, 28), new RoundedBoxGeometry(0.8, 0.8, 0.8, 6, 0.2), new T.IcosahedronGeometry(0.5, 0), heartGeo(0.42, 0.2)], ms = [mat(C.pink), mat(C.lilac), metal(C.gold), mat(C.teal), mat('#ffffff'), mat('#7a3cff')]; const v = new T.Vector3();
    const n = lite ? 44 : 84; for (let i = 0; i < n; i++) { const k = Math.floor(i / n * 7), u = k + 0.5 + (random() - 0.5) * 0.16, th = frame(u, v), o = mesh(gs[i % 6], ms[(i * 5 + (i >> 2)) % 6]); o.castShadow = false; const s = (i % 2 ? 1 : -1) * (2.2 + random() * 6.5), b = 1 - random() * 6, y = (random() - 0.5) * 2.4; o.position.set(v.x + cos(th) * s + sin(th) * b, v.y + y, v.z - sin(th) * s + cos(th) * b); o.scale.setScalar(0.35 + random() * 1.0); scene.add(o); drift.push({ o, s: o.scale.x, y: o.position.y, a: random() * 6, r: 0.2 + random() * 0.6 }); } }
  const dustG = new T.BufferGeometry(); { const n = lite ? 700 : 1500, a = new Float32Array(n * 3), v = new T.Vector3(); for (let i = 0; i < n; i++) { const u = -0.5 + random() * 8.2; frame(u, v); a.set([v.x + (random() - 0.5) * 26, v.y + (random() - 0.5) * 12, v.z + (random() - 0.5) * 26], i * 3); } dustG.setAttribute('position', new T.BufferAttribute(a, 3)); }
  const dot = canvasTex(64, 64); { const g = dot.x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(1, '#fff0'); dot.x.fillStyle = g; dot.x.fillRect(0, 0, 64, 64); }
  const dust = new T.Points(dustG, new T.PointsMaterial({ size: 0.11, map: dot.t, transparent: true, depthWrite: false, opacity: 0.75, blending: T.AdditiveBlending, color: '#ffe6ff' })); scene.add(dust);

  /* ---------- frame ---------- */
  let composer = null; function buildComposer() { composer = new EffectComposer(gl, new T.WebGLRenderTarget(2, 2, { type: T.HalfFloatType, samples: 4 })); composer.addPass(new RenderPass(scene, cam)); composer.addPass(new UnrealBloomPass(new T.Vector2(256, 256), 0.22, 0.5, 1.25)); composer.addPass(new OutputPass()); }
  if (!lite) buildComposer();
  let W = 1, H = 1;
  function resize() {
    W = innerWidth; H = canvas.clientHeight || innerHeight; gl.setPixelRatio(dpr); gl.setSize(W, H, false); if (composer) { composer.setPixelRatio(dpr); composer.setSize(W, H); } cam.aspect = W / H; [1, 0.6, 0.84, 0.84, 0.74, 0.64, 0.8, 0.66].forEach((q, i) => st[i].inner.scale.setScalar(mobile() ? q : i === 1 ? 0.84 : 1)); les.position.y = mobile() ? 0.35 : -0.1; skyU.asp.value = W / H;
    const m = mobile(), put = (word, off, x0, y) => word.arr.forEach((l, i) => letters[off + i].home.set(x0 + l.cx, y, -1.5));
    if (m) { const k = 0.52; nameG.scale.setScalar(k); put(w1, 0, -w1.w / 2, 2.85 / k); put(w2, 7, -w1.w / 2, 1.58 / k); portal.position.set(0.6, 0.0, 0); portal.scale.setScalar(0.64); }
    else { const tw = w1.w + w2.w + 0.55, k = min(1, 13.6 / tw * min(1, W / H / 1.72)); nameG.scale.setScalar(k); put(w1, 0, -tw / 2, 2.75 / k); put(w2, 7, -tw / 2 + w1.w + 0.55, 2.75 / k); portal.position.set(0, -1.2, 0); portal.scale.setScalar(min(1, W / H / 1.45)); }
  }
  resize(); addEventListener('resize', resize);

  const ptr = { nx: 0, ny: 0, x: 0, y: 0, active: false }; const ray = new T.Raycaster(), plane = new T.Plane(), nrm = new T.Vector3(), hit = new T.Vector3(), focus = new T.Vector3(), tmp = new T.Vector3(), prevR = new T.Vector3(), v2 = new T.Vector2();
  let u = 0, uT = 0, time = 0, tilt = 0, seat = 1, seatT = 1;
  const ca = new T.Color(), cb = new T.Color();
  const world = {
    hot: false, sit(v) { seatT = v; },
    set target(v) { uT = v; }, get at() { return u; }, jump(v) { u = uT = v; },
    pointer(x, y, active) { ptr.nx = x; ptr.ny = y; ptr.active = active; },
    mood(m) { mood = m; drawn = ''; }, wave() { wave = 2.4; }, spin() { spin = PI * 2; },
    part(k, v) { parts[k] = v; }, light(k) { lit = k; }, speed(v) { loopSpeed = v; },
    hop(k, dur = 0.5) { const p = padPos[k]; over.from.copy(over.on ? over.now : rest()); const q = les.scale.x, h = mobile() ? 1.08 : 1.5; over.to.set(p[0] * q, p[1] * q + les.position.y + h, p[2] * q); over.t = 0; over.dur = dur; over.on = true; },
    home() { if (!over.on) return; over.from.copy(over.now); over.to.copy(rest()); over.t = 0; over.dur = 0.6; over.free = true; },
    click() { const i = Math.round(u); if (i === 6 && Math.hypot(yes.position.x - ptr.lx, yes.position.y - ptr.ly) < 1.1) { said = true; world.mood('love'); world.spin(); pop(6, yes.position.x, yes.position.y); setTimeout(() => { said = false; }, 1400); return 'yes'; } if (i === 7 && abs(ptr.lx - env.position.x) < 2 && abs(ptr.ly) < 1.5) { pop(7, -1, 0); return 'mail'; } if (i === 0 && robotNDC.distanceTo(v2.set(ptr.nx, ptr.ny)) < 0.16) { world.mood('happy'); world.wave(); world.spin(); return 'robot'; } return null; },
    frame(dt) {
      dt = min(dt, 0.05); if (!calm) time += dt; const t = calm ? 3 : time;
      u = calm ? uT : damp(u, uT, 4.2, dt); ptr.x = damp(ptr.x, ptr.nx, 6, dt); ptr.y = damp(ptr.y, ptr.ny, 6, dt);
      const i = clamp(Math.floor(u), 0, 6), f = clamp(u - i), s = f * f * (3 - 2 * f), A = STOPS[i], B = STOPS[i + 1], m = mobile();
      seat = damp(seat, seatT, 3, dt); const th = frame(u, focus), e = lerp(A.e, B.e, s), hump = sin(f * PI) * 3.2; let d = lerp(A.d, B.d, s) + hump; if (m) d *= lerp(A.m ? 1.52 : 1.25, B.m ? 1.52 : 1.25, s); else if (W / H < 1.5) d *= 1.5 / (W / H);
      nrm.set(sin(th), 0, cos(th)); cam.position.set(focus.x + sin(th) * cos(e) * d + cos(th) * ptr.x * 0.5, focus.y + sin(e) * d + ptr.y * 0.3, focus.z + cos(th) * cos(e) * d - sin(th) * ptr.x * 0.5); cam.lookAt(focus);
      const side = lerp(A.side, B.side, s) * (m ? 0 : 0.205), low = m ? lerp([0.11, 0.255, 0.17, 0.18, 0.17, 0.17, 0.16, 0.16][i], [0.11, 0.255, 0.17, 0.18, 0.17, 0.17, 0.16, 0.16][i + 1], s) : 0; cam.setViewOffset(W, H, -side * W, low * H, W, H); cam.updateMatrixWorld(); skyU.ctr.value.set(0.5 + side, 0.46 + low);
      ['a', 'b', 'c'].forEach((k, q) => skyU[k].value.copy(ca.set(A.bg[q])).lerp(cb.set(B.bg[q]), s)); skyU.t.value = t % 10;
      key.position.set(focus.x + sin(th + 0.55) * 12, focus.y + 11, focus.z + cos(th + 0.55) * 12); key.target.position.copy(focus); key.target.updateMatrixWorld();
      ray.setFromCamera(v2.set(ptr.nx, ptr.ny), cam); world.hot = false;
      st.forEach((o, k) => { const near = 1 - abs(u - k); o.g.visible = near > -0.05; if (!o.g.visible) return; const n = tmp.set(sin(k * DT), 0, cos(k * DT)); plane.setFromNormalAndCoplanarPoint(n, o.g.position); let lx = 99, ly = 99; if (ray.ray.intersectPlane(plane, hit)) { o.inner.worldToLocal(hit); lx = hit.x; ly = hit.y; } const p = { x: ptr.x, y: ptr.y, lx: k === 0 ? lx / nameG.scale.x : lx, ly: k === 0 ? ly / nameG.scale.x : ly, active: ptr.active && near > 0.5 }; if (k === Math.round(u)) { ptr.lx = lx; ptr.ly = ly; } o.tick(t, dt, p, near); });
      // robot
      const a = A.r, b = B.r; let lx = lerp(a[0], b[0], s), ly = lerp(a[1], b[1], s) + sin(f * PI) * 0.9, lz = lerp(a[2], b[2], s) + sin(f * PI) * 1.6, sc = lerp(a[3], b[3], s);
      if (m) { const mo = [[-1.45, -0.35, 1.4, 0.42], [0, 0.55, 0, 0.5], [1.6, -2.3, 1.2, 0.46], [-1.6, -2.1, 1.0, 0.46], [1.6, -2.1, 0.8, 0.46], [-1.5, -1.9, 1.2, 0.46], [1.65, -2.25, 0.8, 0.44], [1.15, -1.55, 1.3, 0.68]]; const g = k => mo[k]; const aa = g(i), bb = g(i + 1); lx = lerp(aa[0], bb[0], s); ly = lerp(aa[1], bb[1], s); lz = lerp(aa[2], bb[2], s) + sin(f * PI); sc = lerp(aa[3], bb[3], s); }
      else { if (i === 0) { const q = 1 - s; lx = lerp(lx, lx * seat * min(1, W / H / 1.72), q); lz += (1 - seat * seat) * 2.2 * q; ly -= (1 - seat * seat) * 1.2 * q; } }
      if (over.on) { over.t = min(1, over.t + dt / over.dur); const q = over.t, w = q * q * (3 - 2 * q); over.now.lerpVectors(over.from, over.to, w); over.now.y += sin(q * PI) * 0.75; const k = clamp(1 - abs(u - 1) * 3); lx = lerp(lx, over.now.x, k); ly = lerp(ly, over.now.y, k); lz = lerp(lz, over.now.z, k); if (over.free && q === 1) { over.on = over.free = false; } }
      tmp.set(lx, ly + sin(t * 1.7) * 0.08 * (over.on ? 0.3 : 1), lz); const ct1 = cos(th), sn = sin(th); robot.position.set(focus.x + tmp.x * ct1 + tmp.z * sn, focus.y + tmp.y, focus.z - tmp.x * sn + tmp.z * ct1);
      const sp = clamp((lx - prevR.x) / max(dt, 0.008), -9, 9); prevR.set(lx, ly, lz); tilt = damp(tilt, -sp * 0.06, 8, dt); robot.scale.setScalar(sc * (0.001 + smooth(0.7, 1.5, calm ? 3 : time)));
      tmp.copy(robot.position).project(cam); robotNDC.set(tmp.x, tmp.y);
      const ly2 = clamp((ptr.nx - tmp.x) * 0.75, -0.75, 0.75), lx2 = clamp(-(ptr.ny - tmp.y) * 0.45, -0.4, 0.4); spin = damp(spin, 0, 3.2, dt);
      robot.rotation.set(0, th + spin, 0); bot.rotation.z = tilt; bot.rotation.y = damp(bot.rotation.y, ly2 * 0.55, 5, dt); head.rotation.y = damp(head.rotation.y, ly2 * 0.65, 7, dt); head.rotation.x = damp(head.rotation.x, lx2, 7, dt); head.rotation.z = sin(t * 0.9) * 0.05 + (mood === 'dizzy' ? sin(t * 14) * 0.13 : mood === 'think' ? 0.16 : 0);
      if (Math.round(u) === 7 && wave <= 0.2) wave = 1.2; wave = max(0, wave - dt); arms[1].rotation.z = damp(arms[1].rotation.z, wave > 0 ? 2.45 + sin(t * 11) * 0.38 : 0.34 + sin(t * 1.6) * 0.1, 9, dt); arms[0].rotation.z = -0.34 - sin(t * 1.6 + 1) * 0.1; arms[0].rotation.x = arms[1].rotation.x = sin(t * 1.2) * 0.12; jet.material.uniforms.t.value = t; jet.scale.set(1, 1 + sin(t * 23) * 0.1, 1);
      tip.scale.setScalar(1 + sin(t * 4) * 0.12); memOrb.scale.setScalar(damp(memOrb.scale.x, parts.memory && abs(u - 1) < 0.5 ? 1 : 0.001, 7, dt)); memOrb.children.forEach((o, k) => { const q = o.userData.a + t * 1.7; o.position.set(cos(q) * 1.05, 0.75 + sin(q * 2) * 0.08, sin(q) * 0.85); });
      const bl = (t % 3.7) < 0.14 ? 0.08 : 1, kk = mood + bl + (mood === 'dizzy' ? Math.floor(t * 20) : ''); if (kk !== drawn) { drawEyes(mood, bl, t); drawn = kk; }
      if (robotNDC.distanceTo(v2.set(ptr.nx, ptr.ny)) < 0.13 && Math.round(u) === 0) world.hot = true;
      const dr = m ? smooth(0.06, 0.32, min(f, 1 - f)) : 1; for (const q of drift) { q.o.scale.setScalar(max(0.001, q.s * dr)); q.o.visible = abs(q.o.position.y - focus.y) < 15; q.o.position.y = q.y + sin(t * 0.7 + q.a) * 0.22; q.o.rotation.set(t * q.r + q.a, t * q.r * 0.8, 0); }
      if (burst.visible) { bt += dt; bp.forEach((q, k) => { q.v.y -= 9 * dt; q.p.addScaledVector(q.v, dt); M.compose(q.p, Q.setFromEuler(E.set(q.r + bt * 4, q.r * 2 + bt * 5, 0)), S.setScalar(max(0.001, 1.5 * (1 - bt / 2.2)))); burst.setMatrixAt(k, M); }); burst.instanceMatrix.needsUpdate = true; if (bt > 2.2) burst.visible = false; }
      composer ? composer.render(dt) : gl.render(scene, cam);
    },
    downgrade() { if (dpr > 1) { dpr = max(1, dpr * 0.72); } else if (composer) { composer = null; } else gl.shadowMap.enabled = false; resize(); }
  };
  const robotNDC = new T.Vector2(9, 9);
  gl.compile(scene, cam);
  return world;
}
