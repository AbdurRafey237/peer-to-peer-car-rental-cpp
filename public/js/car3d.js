// =============================================================================
//  Aero 3D — procedural cars built with Three.js (no model files needed)
//  Body types: sedan (fastback), hatchback, suv, pickup — painted in any colour.
// =============================================================================
import * as THREE from 'three';
import { OrbitControls } from '/vendor/addons/OrbitControls.js';
import { RoomEnvironment } from '/vendor/addons/RoomEnvironment.js';
import { GLTFLoader } from '/vendor/addons/GLTFLoader.js';
import { DRACOLoader } from '/vendor/addons/DRACOLoader.js';

// ------------------------------------------------------------ real 3D car --
// Ferrari 458 Italia model by vicent091036 (Sketchfab), as shipped with the three.js examples.
let realCarPromise = null;
function loadRealCarTemplate() {
  if (realCarPromise) return realCarPromise;
  const draco = new DRACOLoader();
  draco.setDecoderPath('/vendor/draco/');
  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);
  realCarPromise = new Promise((resolve, reject) => {
    loader.load('/models/ferrari.glb', gltf => resolve(gltf.scene.children[0]), undefined, reject);
  });
  return realCarPromise;
}
const aoTexture = (() => { let t = null; return () => t || (t = new THREE.TextureLoader().load('/models/ferrari_ao.png')); })();

// Returns a group facing +x (same as the procedural cars) with paintable body
export async function buildRealCar(color = '#121418') {
  const template = await loadRealCarTemplate();
  const model = template.clone(true);
  const paint = new THREE.MeshPhysicalMaterial({ color, metalness: 1.0, roughness: 0.42, clearcoat: 1.0, clearcoatRoughness: 0.03 });
  const details = new THREE.MeshStandardMaterial({ color: 0xd8dbe0, metalness: 1.0, roughness: 0.25 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0.25, roughness: 0, transmission: 1.0 });
  const set = (name, mat) => { const o = model.getObjectByName(name); if (o) o.material = mat; };
  set('body', paint);
  ['rim_fl', 'rim_fr', 'rim_rr', 'rim_rl', 'trim'].forEach(n => set(n, details));
  set('glass', glass);
  const wheels = ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'].map(n => model.getObjectByName(n)).filter(Boolean);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.655 * 4, 1.3 * 4),
    new THREE.MeshBasicMaterial({ map: aoTexture(), blending: THREE.MultiplyBlending, toneMapped: false, transparent: true }));
  shadow.rotation.x = -Math.PI / 2; shadow.renderOrder = 2;
  model.add(shadow);
  const group = new THREE.Group();
  model.rotation.y = -Math.PI / 2;         // model's nose points to -z; our scenes drive along +x
  group.add(model);
  group.userData = { wheels, paint, real: true, radius: 0.33, profile: { len: 2.3 } };
  return group;
}


// ------------------------------------------------------------------ profiles --
// Side silhouettes (x = length, y = height). Wheels sit on y = 0 ground.
const PROFILES = {
  sedan: {
    W: 1.92, glassW: 1.54, r: 0.36, wheels: [1.42, -1.45], len: 2.37,
    lower(s) {
      s.moveTo(2.18, 0.26); s.lineTo(1.87, 0.26);
      s.absarc(1.42, 0.37, 0.45, 0, Math.PI, false);
      s.lineTo(-1.0, 0.26);
      s.absarc(-1.45, 0.37, 0.45, 0, Math.PI, false);
      s.lineTo(-2.2, 0.28);
      s.quadraticCurveTo(-2.36, 0.32, -2.36, 0.55); s.lineTo(-2.33, 0.84);
      s.quadraticCurveTo(-2.31, 0.99, -2.1, 1.0);
      s.lineTo(1.05, 1.0);
      s.quadraticCurveTo(1.6, 0.98, 2.05, 0.86);
      s.quadraticCurveTo(2.36, 0.78, 2.38, 0.6); s.lineTo(2.36, 0.42);
      s.quadraticCurveTo(2.34, 0.27, 2.18, 0.26);
    },
    glass(g) {
      g.moveTo(-2.06, 1.0); g.quadraticCurveTo(-1.2, 1.42, -0.45, 1.46);
      g.lineTo(0.15, 1.46); g.quadraticCurveTo(0.55, 1.42, 1.12, 1.0); g.lineTo(-2.06, 1.0);
    },
    tail: { type: 'bar', x: -2.37, y: 0.88 }, head: { x: 2.3, y: 0.72 }, mirrorX: 0.95, mirrorY: 1.08, bpillar: -0.38
  },
  hatchback: {
    W: 1.74, glassW: 1.42, r: 0.31, wheels: [1.18, -1.22], len: 1.9,
    lower(s) {
      s.moveTo(1.7, 0.22); s.lineTo(1.57, 0.22);
      s.absarc(1.18, 0.32, 0.39, 0, Math.PI, false);
      s.lineTo(-0.83, 0.22);
      s.absarc(-1.22, 0.32, 0.39, 0, Math.PI, false);
      s.lineTo(-1.74, 0.24);
      s.quadraticCurveTo(-1.88, 0.28, -1.88, 0.5); s.lineTo(-1.87, 0.96);
      s.quadraticCurveTo(-1.86, 1.0, -1.8, 1.0);
      s.lineTo(0.75, 1.0);
      s.quadraticCurveTo(1.35, 0.97, 1.75, 0.82);
      s.quadraticCurveTo(1.9, 0.75, 1.9, 0.55); s.lineTo(1.88, 0.38);
      s.quadraticCurveTo(1.86, 0.22, 1.7, 0.22);
    },
    glass(g) {
      g.moveTo(-1.83, 1.0); g.lineTo(-1.74, 1.47); g.quadraticCurveTo(-1.66, 1.56, -1.42, 1.57);
      g.lineTo(-0.1, 1.57); g.quadraticCurveTo(0.25, 1.55, 0.86, 1.0); g.lineTo(-1.83, 1.0);
    },
    tail: { type: 'pair', x: -1.89, y: 0.84 }, head: { x: 1.83, y: 0.7 }, mirrorX: 0.72, mirrorY: 1.07, bpillar: -0.5
  },
  suv: {
    W: 1.98, glassW: 1.68, r: 0.42, wheels: [1.4, -1.42], len: 2.36,
    lower(s) {
      s.moveTo(2.15, 0.36); s.lineTo(1.92, 0.36);
      s.absarc(1.4, 0.44, 0.52, 0, Math.PI, false);
      s.lineTo(-0.9, 0.36);
      s.absarc(-1.42, 0.44, 0.52, 0, Math.PI, false);
      s.lineTo(-2.15, 0.38);
      s.quadraticCurveTo(-2.32, 0.42, -2.32, 0.65); s.lineTo(-2.3, 1.2);
      s.quadraticCurveTo(-2.28, 1.27, -2.2, 1.27);
      s.lineTo(1.0, 1.27);
      s.quadraticCurveTo(1.7, 1.24, 2.2, 1.12);
      s.quadraticCurveTo(2.35, 1.06, 2.36, 0.85); s.lineTo(2.34, 0.55);
      s.quadraticCurveTo(2.32, 0.37, 2.15, 0.36);
    },
    glass(g) {
      g.moveTo(-2.24, 1.27); g.lineTo(-2.13, 1.78); g.quadraticCurveTo(-2.07, 1.86, -1.9, 1.87);
      g.lineTo(0.2, 1.87); g.quadraticCurveTo(0.5, 1.85, 1.15, 1.27); g.lineTo(-2.24, 1.27);
    },
    tail: { type: 'pair', x: -2.33, y: 1.08 }, head: { x: 2.28, y: 0.98 }, mirrorX: 0.98, mirrorY: 1.36, rails: true, bpillar: -0.62
  },
  pickup: {
    W: 1.9, glassW: 1.66, r: 0.41, wheels: [1.6, -1.55], len: 2.62,
    lower(s) {
      s.moveTo(2.45, 0.36); s.lineTo(2.1, 0.36);
      s.absarc(1.6, 0.43, 0.5, 0, Math.PI, false);
      s.lineTo(-1.05, 0.36);
      s.absarc(-1.55, 0.43, 0.5, 0, Math.PI, false);
      s.lineTo(-2.45, 0.38);
      s.quadraticCurveTo(-2.6, 0.42, -2.6, 0.6); s.lineTo(-2.6, 1.22);
      s.lineTo(1.25, 1.22);
      s.quadraticCurveTo(1.9, 1.2, 2.45, 1.08);
      s.quadraticCurveTo(2.62, 1.02, 2.62, 0.82); s.lineTo(2.6, 0.55);
      s.quadraticCurveTo(2.58, 0.37, 2.45, 0.36);
    },
    glass(g) {
      g.moveTo(-0.76, 1.22); g.lineTo(-0.73, 1.8); g.quadraticCurveTo(-0.7, 1.86, -0.6, 1.86);
      g.lineTo(0.55, 1.86); g.quadraticCurveTo(0.8, 1.84, 1.36, 1.22); g.lineTo(-0.76, 1.22);
    },
    tail: { type: 'pair', x: -2.61, y: 0.98 }, head: { x: 2.55, y: 0.92 }, mirrorX: 1.15, mirrorY: 1.32, bed: true, bpillar: 0.28
  }
};

// --------------------------------------------------------------- materials --
function paintMaterial(hex) {
  const c = new THREE.Color(hex);
  const hsl = {}; c.getHSL(hsl);
  const light = hsl.l > 0.7;
  return new THREE.MeshPhysicalMaterial({
    color: c, metalness: light ? 0.25 : 0.65, roughness: light ? 0.32 : 0.28,
    clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.15
  });
}
const SHARED = {};
function shared() {
  if (SHARED.glass) return SHARED;
  SHARED.glass = new THREE.MeshPhysicalMaterial({ color: 0x0a0d12, metalness: 0.2, roughness: 0.04, clearcoat: 1, envMapIntensity: 1.6 });
  SHARED.rubber = new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.92 });
  SHARED.rim = new THREE.MeshStandardMaterial({ color: 0x8d939c, metalness: 0.95, roughness: 0.25 });
  SHARED.rimDark = new THREE.MeshStandardMaterial({ color: 0x24272c, metalness: 0.8, roughness: 0.35 });
  SHARED.trim = new THREE.MeshStandardMaterial({ color: 0x0d0f12, metalness: 0.4, roughness: 0.5 });
  SHARED.chrome = new THREE.MeshStandardMaterial({ color: 0xd9dde3, metalness: 1, roughness: 0.12 });
  SHARED.tail = new THREE.MeshStandardMaterial({ color: 0x300000, emissive: 0xff0010, emissiveIntensity: 1.1, roughness: 0.3, toneMapped: false });
  SHARED.head = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xdfeaff, emissiveIntensity: 1.6, roughness: 0.2 });
  SHARED.plate = new THREE.MeshStandardMaterial({ color: 0xe8e8e2, roughness: 0.5 });
  SHARED.disc = new THREE.MeshStandardMaterial({ color: 0x6a6e75, metalness: 0.9, roughness: 0.4 });
  return SHARED;
}

let shadowTex = null;
function shadowTexture() {
  if (shadowTex) return shadowTex;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(128, 128, 10, 128, 128, 128);
  grd.addColorStop(0, 'rgba(0,0,0,0.85)'); grd.addColorStop(0.55, 'rgba(0,0,0,0.45)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
  shadowTex = new THREE.CanvasTexture(c);
  return shadowTex;
}

// -------------------------------------------------------------------- wheel --
function buildWheel(r, sporty) {
  const m = shared();
  const w = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.26, 40), m.rubber);
  tire.rotation.x = Math.PI / 2; w.add(tire);
  const side = new THREE.Mesh(new THREE.TorusGeometry(r * 0.86, r * 0.12, 10, 40), m.rubber);
  side.position.z = 0.12; w.add(side);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.5, r * 0.5, 0.06, 28), m.disc);
  disc.rotation.x = Math.PI / 2; disc.position.z = 0.05; w.add(disc);
  const rimMat = sporty ? m.rimDark : m.rim;
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.7, r * 0.7, 0.2, 36, 1, true), rimMat);
  barrel.rotation.x = Math.PI / 2; w.add(barrel);
  const spokes = new THREE.Group();
  const n = sporty ? 10 : 5;
  for (let i = 0; i < n; i++) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(r * 1.32, r * (sporty ? 0.09 : 0.17), 0.035), rimMat);
    s.rotation.z = (i / n) * Math.PI;
    if (!sporty) s.rotation.z = (i / n) * Math.PI * 2, s.geometry.translate(r * 0.33, 0, 0);
    spokes.add(s);
  }
  spokes.position.z = 0.115; w.add(spokes);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.15, r * 0.15, 0.04, 20), m.chrome);
  cap.rotation.x = Math.PI / 2; cap.position.z = 0.135; w.add(cap);
  w.userData.spokes = spokes;
  return w;
}

// Sutherland-Hodgman: keep the part of polygon pts on one side of the line axis = v
function clipPoly(pts, axis, v, keepGreater) {
  const inside = p => keepGreater ? p[axis] >= v : p[axis] <= v;
  const cross = (a, b) => {
    const t = (v - a[axis]) / (b[axis] - a[axis]);
    return new THREE.Vector2(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
  };
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const ia = inside(a), ib = inside(b);
    if (ia) out.push(new THREE.Vector2(a.x, a.y));
    if (ia !== ib) out.push(cross(a, b));
  }
  return out;
}

// ---------------------------------------------------------------------- car --
export function buildCar(body = 'sedan', color = '#16181d') {
  const P = PROFILES[body] || PROFILES.sedan;
  const m = shared();
  const car = new THREE.Group();
  const paint = paintMaterial(color);

  // silhouettes as point lists
  const lower = new THREE.Shape(); P.lower(lower);
  const gs = new THREE.Shape(); P.glass(gs);
  const lowPts = lower.getPoints(28), gPts = gs.getPoints(24);
  const yMinB = Math.min(...lowPts.map(p => p.y)), yMaxB = Math.max(...lowPts.map(p => p.y));
  const yBelt = Math.min(...gPts.map(p => p.y)), yTop = Math.max(...gPts.map(p => p.y));
  const yMid = (yMinB + yMaxB) / 2, half = (yMaxB - yMinB) / 2;

  // bends the flat extrusion into a car shape: rounded sides, tapered ends, tumblehome
  function sculpt(geo, kind) {
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      let f = 1;
      if (kind === 'body') { const t = (y - yMid) / half; f *= 1 - 0.075 * t * t; }
      else { const t = Math.min(Math.max((y - yBelt) / (yTop - yBelt), 0), 1.2); f *= 0.965 - 0.2 * t; }
      const ax = Math.min(Math.abs(x) / (P.len + 0.06), 1);
      f *= 1 - 0.13 * Math.pow(ax, 6);
      pos.setZ(i, pos.getZ(i) * f);
    }
    pos.needsUpdate = true;
    return geo;
  }
  function extrude(shape, width, bevel, segs = 24) {
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: width, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 6, curveSegments: segs
    });
    g.translate(0, 0, -width / 2);
    return g;
  }

  // body shell
  const shell = new THREE.Mesh(sculpt(extrude(lower, P.W - 0.12, 0.06, 28), 'body'), paint);
  car.add(shell);

  // glasshouse (tapers inwards towards the roof)
  const glassW = P.W - 0.2;
  car.add(new THREE.Mesh(sculpt(extrude(gs, glassW, 0.04), 'glass'), m.glass));

  // painted roof = top slice of the glasshouse, a hair wider and higher
  const cut = yTop - 0.07;
  const roofShape = new THREE.Shape(clipPoly(gPts, 'y', cut, true));
  const roofGeo = sculpt(extrude(roofShape, glassW + 0.014, 0.04, 8), 'glass');
  roofGeo.translate(0, 0.006, 0);
  car.add(new THREE.Mesh(roofGeo, paint));

  // B-pillar (vertical slice of the glasshouse)
  if (P.bpillar !== undefined) {
    const a = P.bpillar - 0.06, b = P.bpillar + 0.06;
    const pil = new THREE.Shape(clipPoly(clipPoly(gPts, 'x', a, true), 'x', b, false));
    car.add(new THREE.Mesh(sculpt(extrude(pil, glassW + 0.012, 0.035, 8), 'glass'), paint));
  }

  // lower trim / side skirts
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(P.wheels[0] - P.wheels[1]) - P.r * 2.3, 0.08, P.W + 0.005), m.trim);
  skirt.position.set((P.wheels[0] + P.wheels[1]) / 2, P.r * 0.85, 0); car.add(skirt);

  // tail lights
  if (P.tail.type === 'bar') {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, P.W * 0.78), m.tail);
    bar.position.set(P.tail.x, P.tail.y, 0); car.add(bar);
    for (const z of [-1, 1]) {
      const end = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.05), m.tail);
      end.position.set(P.tail.x + 0.06, P.tail.y, z * P.W * 0.4); car.add(end);
    }
  } else {
    for (const z of [-1, 1]) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.32), m.tail);
      t.position.set(P.tail.x, P.tail.y, z * P.W * 0.34); car.add(t);
    }
  }
  // rear plate (blank)
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.15, 0.48), m.plate);
  plate.position.set(P.tail.x - 0.005, P.tail.y - 0.3, 0); car.add(plate);

  // headlights + grille
  for (const z of [-1, 1]) {
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, 0.42), m.head);
    h.position.set(P.head.x - 0.04, P.head.y, z * P.W * 0.3); h.rotation.y = z * 0.25; car.add(h);
  }
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.17, P.W * 0.42), m.trim);
  grille.position.set(P.head.x + 0.02, P.head.y - 0.24, 0); car.add(grille);

  // mirrors
  for (const z of [-1, 1]) {
    const mir = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.11, 0.16), paint);
    mir.position.set(P.mirrorX, P.mirrorY, z * (P.W / 2 + 0.06)); car.add(mir);
  }

  if (P.rails) {
    for (const z of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.05, 0.05), m.trim);
      rail.position.set(-0.85, 1.93, z * 0.66); car.add(rail);
    }
  }
  if (P.bed) {
    const cover = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.02, P.W - 0.22), m.trim);
    cover.position.set(-1.68, 1.29, 0); car.add(cover);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.32, P.W - 0.1), m.trim);
    bar.position.set(-0.86, 1.42, 0); car.add(bar);
  }

  // wheels
  const sporty = body === 'sedan';
  const wheels = [];
  for (const x of P.wheels) for (const side of [1, -1]) {
    const w = buildWheel(P.r, sporty);
    w.position.set(x, P.r + 0.01, side * (P.W / 2 - 0.1));
    if (side < 0) w.rotation.y = Math.PI;
    car.add(w); wheels.push(w);
  }

  // soft contact shadow
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(P.len * 2.5, P.W * 2.1),
    new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }));
  sh.rotation.x = -Math.PI / 2; sh.position.y = 0.005; sh.renderOrder = -1;
  car.add(sh);

  car.traverse(o => { if (o.isMesh && o !== sh) { o.castShadow = true; } });
  car.userData = { wheels, radius: P.r, paint, profile: P, shell };
  return car;
}

export function setCarColor(car, hex) { car.userData.paint.color.set(hex); }

// -------------------------------------------------------------- environment --
function makeRenderer(canvas, alpha) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
  r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.0;
  r.outputColorSpace = THREE.SRGBColorSpace;
  return r;
}
function envFor(renderer) {
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  pm.dispose();
  return tex;
}

export function webglAvailable() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); }
  catch { return false; }
}

// --------------------------------------------------------------- hero scene --
function skyTexture(dark) {
  const c = document.createElement('canvas'); c.width = 4; c.height = 256;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 256);
  if (dark) { grd.addColorStop(0, '#d9dce1'); grd.addColorStop(0.45, '#bfc3c9'); grd.addColorStop(0.62, '#8c9097'); grd.addColorStop(1, '#2a2d32'); }
  else { grd.addColorStop(0, '#f3f6fa'); grd.addColorStop(0.5, '#dfe5ec'); grd.addColorStop(0.62, '#b7bfc9'); grd.addColorStop(1, '#5d636b'); }
  g.fillStyle = grd; g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function roadTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#26282c'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2600; i++) { // asphalt grain
    const v = 30 + Math.random() * 30; g.fillStyle = `rgba(${v},${v},${v + 3},0.55)`;
    g.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  g.fillStyle = 'rgba(235,235,225,0.9)';
  g.fillRect(0, 70, 512, 7);                    // edge line
  g.fillRect(0, 435, 512, 7);                   // edge line
  for (let x = 0; x < 512; x += 128) g.fillRect(x, 252, 70, 6);  // dashed centre
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createHeroScene(canvas, { color = '#121418', body = 'sedan', dark = true, view = 'rear' } = {}) {
  const renderer = makeRenderer(canvas, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  scene.environment = envFor(renderer);
  scene.environmentIntensity = 0.55;

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
  // 'front': the car drives towards the viewer; 'rear': chase view
  if (view === 'front') camera.position.set(6.3, 1.35, 4.6); else camera.position.set(-6.1, 1.45, 4.3);

  const hemi = new THREE.HemisphereLight(0xdfe6f0, 0x202226, 0.9); scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(4, 8, 5); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 });
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xbcd4ff, 0.9); rim.position.set(-6, 3, -4); scene.add(rim);

  // road
  const roadTex = roadTexture(); roadTex.repeat.set(14, 1);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(140, 9), new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.82 }));
  road.rotation.x = -Math.PI / 2; road.position.set(0, 0, -0.9); road.receiveShadow = true; scene.add(road);
  const verge = new THREE.Mesh(new THREE.PlaneGeometry(140, 60), new THREE.MeshStandardMaterial({ color: 0x2c2f2c, roughness: 1 }));
  verge.rotation.x = -Math.PI / 2; verge.position.set(0, -0.01, -10); scene.add(verge);

  // concrete barrier
  const barrier = new THREE.Mesh(new THREE.BoxGeometry(140, 0.75, 0.35), new THREE.MeshStandardMaterial({ color: 0x8b8f94, roughness: 0.9 }));
  barrier.position.set(0, 0.375, -5.6); barrier.receiveShadow = true; scene.add(barrier);

  // tree line + lamp posts (silhouettes)
  const treeMat = new THREE.MeshStandardMaterial({ color: 0x101311, roughness: 1 });
  const trees = new THREE.Group();
  for (let i = 0; i < 60; i++) {
    const h = 2.5 + Math.random() * 3.5;
    const t = new THREE.Mesh(new THREE.SphereGeometry(1 + Math.random() * 1.3, 7, 6), treeMat);
    t.scale.y = h / 2.2;
    t.position.set(-70 + i * 2.4 + Math.random(), h * 0.5, -17 - Math.random() * 9);
    trees.add(t);
  }
  scene.add(trees);
  const lamps = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3a3d42, metalness: 0.6, roughness: 0.5 });
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff2d6 });
  for (let i = 0; i < 8; i++) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 6, 8), poleMat);
    p.position.set(-40 + i * 12, 3, -7.4); lamps.add(p);
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), bulbMat);
    b.position.set(-40 + i * 12 + 0.6, 6, -7.4); lamps.add(b);
  }
  scene.add(lamps);

  // car: show the real 3D model (falls back to the simple model if it cannot load)
  let car = new THREE.Group();
  scene.add(car);
  buildRealCar(color).then(c => { scene.remove(car); car = c; scene.add(car); })
    .catch(() => { scene.remove(car); car = buildCar(body, color); scene.add(car); });

  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0.2, 0.75, 0);
  controls.enableZoom = false; controls.enablePan = false; controls.enableDamping = true;
  controls.minPolarAngle = Math.PI * 0.3; controls.maxPolarAngle = Math.PI * 0.49;
  controls.rotateSpeed = 0.6;
  controls.update();

  function applyTheme(isDark) {
    scene.background = skyTexture(isDark);
    const fogCol = isDark ? 0x8c9097 : 0xc3cad3;
    scene.fog = new THREE.Fog(fogCol, 14, 70);
    hemi.intensity = isDark ? 0.75 : 1.1;
    renderer.toneMappingExposure = isDark ? 0.95 : 1.1;
  }
  applyTheme(dark);

  let running = true, raf = 0, last = performance.now(), t = 0;
  const speed = 9;
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!running) return;
    const dt = Math.min((now - last) / 1000, 0.05); last = now; t += dt;
    roadTex.offset.x += (speed * dt) / 10;
    trees.position.x = ((trees.position.x - speed * dt * 0.35) % 2.4);
    lamps.position.x = ((lamps.position.x - speed * dt) % 12);
    for (const w of car.userData.wheels || []) {
      if (car.userData.real) { w.rotation.x -= speed * dt / car.userData.radius; continue; }
      const dir = w.rotation.y === 0 ? -1 : 1;
      w.children.forEach(ch => { if (ch === w.userData.spokes) ch.rotation.z += dir * speed * dt / car.userData.radius; });
    }
    car.position.y = Math.sin(t * 9) * 0.004;
    car.rotation.x = Math.sin(t * 1.7) * 0.002;
    controls.update();
    renderer.render(scene, camera);
  }
  resize();
  const ro = new ResizeObserver(resize); ro.observe(canvas);
  raf = requestAnimationFrame(frame);
  const io = new IntersectionObserver(([e]) => { running = e.isIntersecting && !document.hidden; last = performance.now(); });
  io.observe(canvas);
  const vis = () => { running = !document.hidden; last = performance.now(); };
  document.addEventListener('visibilitychange', vis);

  return {
    setColor(hex) { if (car.userData.paint) car.userData.paint.color.set(hex); color = hex; },
    setBody(b, hex) {
      scene.remove(car); car = buildCar(b, hex); scene.add(car);
    },
    setTheme: applyTheme,
    dispose() {
      cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
      document.removeEventListener('visibilitychange', vis);
      controls.dispose(); renderer.dispose();
    }
  };
}

// ------------------------------------------------------ studio (detail view) --
export function createStudio(canvas, { body = 'sedan', color = '#16181d', autoRotate = true, real = false } = {}) {
  const renderer = makeRenderer(canvas, true);
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  scene.environment = envFor(renderer);
  scene.environmentIntensity = 1.15;
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
  camera.position.set(5.6, 2.2, 6.4);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x334, 0.6));
  const key = new THREE.DirectionalLight(0xffffff, 1.9); key.position.set(3, 6, 4); scene.add(key);
  const back = new THREE.DirectionalLight(0x9fc0ff, 0.8); back.position.set(-5, 3, -5); scene.add(back);

  let car = real ? new THREE.Group() : buildCar(body, color);
  scene.add(car);
  if (real) buildRealCar(color).then(c => { scene.remove(car); car = c; scene.add(car); }).catch(() => { scene.remove(car); car = buildCar(body, color); scene.add(car); });
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, real ? 0.55 : 0.75, 0);
  controls.enableDamping = true; controls.enablePan = false;
  controls.minDistance = 5.5; controls.maxDistance = 12;
  controls.minPolarAngle = Math.PI * 0.2; controls.maxPolarAngle = Math.PI * 0.49;
  controls.autoRotate = autoRotate; controls.autoRotateSpeed = 1.2;
  controls.update();

  let raf = 0, alive = true;
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h;
    camera.fov = Math.min(62, 28 * Math.max(1, 1.5 / camera.aspect));   // keep the whole car in tall frames
    camera.updateProjectionMatrix();
  }
  function frame() {
    if (!alive) return;
    raf = requestAnimationFrame(frame);
    if (document.hidden) return;
    controls.update(); renderer.render(scene, camera);
  }
  resize();
  const ro = new ResizeObserver(resize); ro.observe(canvas);
  frame();
  canvas.addEventListener('pointerdown', () => { controls.autoRotate = false; });
  return {
    update(b, hex) { scene.remove(car); car = buildCar(b, hex); scene.add(car); },
    setColor(hex) { if (car.userData.paint) car.userData.paint.color.set(hex); },
    dispose() { alive = false; cancelAnimationFrame(raf); ro.disconnect(); controls.dispose(); renderer.dispose(); }
  };
}

// --------------------------------------------------- thumbnails (snapshots) --
let thumb = null;
const cache = new Map();
const queue = [];
let busy = false;

function thumbRenderer() {
  if (thumb) return thumb;
  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(760, 460, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  scene.environment = envFor(renderer);
  scene.environmentIntensity = 0.95;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x223, 0.6));
  const key = new THREE.DirectionalLight(0xffffff, 1.3); key.position.set(4, 6, 5); scene.add(key);
  const camera = new THREE.PerspectiveCamera(26, 760 / 460, 0.1, 100);
  thumb = { renderer, scene, camera };
  return thumb;
}

// Returns a promise of a data URL with the car rendered at a 3/4 angle
export function carSnapshot(body, color, angle = 'front') {
  const k = `${body}|${color}|${angle}`;
  if (cache.has(k)) return cache.get(k);
  const p = new Promise(resolve => queue.push({ body, color, angle, resolve }));
  cache.set(k, p);
  pump();
  return p;
}
function pump() {
  if (busy || !queue.length) return;
  busy = true;
  const job = queue.shift();
  const run = () => {
    try {
      const { renderer, scene, camera } = thumbRenderer();
      const car = buildCar(job.body, job.color);
      const len = car.userData.profile.len;
      scene.add(car);
      const dist = 4.6 + len * 1.55;
      if (job.angle === 'front') camera.position.set(dist * 0.72, 1.9, dist * 0.7);
      else camera.position.set(-dist * 0.75, 1.7, dist * 0.66);
      camera.lookAt(0, 0.72, 0);
      renderer.render(scene, camera);
      const url = renderer.domElement.toDataURL('image/png');
      scene.remove(car);
      car.traverse(o => { if (o.isMesh) { o.geometry.dispose(); } });
      job.resolve(url);
    } catch (e) { job.resolve(null); }
    busy = false;
    setTimeout(pump, 0);
  };
  (window.requestIdleCallback || setTimeout)(run);
}
