// Sky dome with a sun and wispy high cloud, puffy cumulus, lights and distant islands on the horizon.
import * as THREE from 'three';
import { mat, mesh, box, cyl, sph, rng, fbm3, bake } from './util.js';

export const FOG_COLOR = '#cfe6f1';
export const SUN_DIR = new THREE.Vector3(-0.45, 0.62, 0.5).normalize();

export function createSky() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color('#1c6fd0') },
      uMid: { value: new THREE.Color('#62b4ee') },
      uLow: { value: new THREE.Color('#a9dcf2') },
      uHorizon: { value: new THREE.Color(FOG_COLOR) },
      uWarm: { value: new THREE.Color('#ffe2ad') },
      uSunDir: { value: SUN_DIR },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop, uMid, uLow, uHorizon, uWarm, uSunDir;
      uniform float uTime;
      varying vec3 vDir;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        vec3 d = normalize(vDir);
        float y = max(d.y, 0.0);
        // four-stop gradient: hazy horizon, pale turquoise, azure, deep blue overhead
        vec3 col = mix(uHorizon, uLow, smoothstep(0.0, 0.1, y));
        col = mix(col, uMid, smoothstep(0.06, 0.36, y));
        col = mix(col, uTop, smoothstep(0.3, 0.95, y));
        float s = max(dot(d, uSunDir), 0.0);
        // warm glow spreading along the horizon on the sunny side
        vec2 sunFlat = normalize(uSunDir.xz);
        float side = max(dot(normalize(d.xz + 1e-4), sunFlat), 0.0);
        col = mix(col, uWarm, pow(side, 3.0) * (1.0 - smoothstep(0.0, 0.32, y)) * 0.42);
        // thin streaks of high cloud
        vec2 cp = d.xz / (y + 0.18);
        float wisp = noise(cp * vec2(1.3, 4.5) + vec2(uTime * 0.004, 0.0)) * noise(cp * vec2(3.1, 9.0) - vec2(uTime * 0.006, 2.0));
        col = mix(col, vec3(1.0), smoothstep(0.24, 0.6, wisp) * 0.5 * smoothstep(0.03, 0.3, y));
        // sun: soft bloom, halo and a crisp disc
        col = mix(col, uWarm, pow(s, 7.0) * 0.5);
        col += vec3(1.0, 0.9, 0.7) * pow(s, 60.0) * 0.55;
        col += vec3(1.0, 0.97, 0.86) * (smoothstep(0.9985, 0.9992, s) * 4.0 + pow(s, 700.0) * 1.2);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(700, 32, 16), material);
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  return sky;
}

// Cumulus clouds: clumps of noisy spheres, all in one mesh, shaded bright on top and lavender underneath.
export function createClouds() {
  const r = rng(42);
  const pos = [], nor = [];
  const ball = new THREE.IcosahedronGeometry(1, 2);
  const bp = ball.attributes.position;
  const v = new THREE.Vector3();
  const addPuff = (cx, cy, cz, sx, sy, sz, seed) => {
    const start = pos.length / 3;
    for (let i = 0; i < bp.count; i++) {
      v.fromBufferAttribute(bp, i);
      const k = 0.82 + fbm3(v.x * 1.6 + seed, v.y * 1.6, v.z * 1.6) * 0.42;
      let py = v.y * k * sy;
      if (py < -sy * 0.3) py = -sy * 0.3 + (py + sy * 0.3) * 0.25; // flattened base
      pos.push(cx + v.x * k * sx, cy + py, cz + v.z * k * sz);
    }
    // smooth normals pointing away from the puff centre keep the shading soft
    for (let i = start; i < pos.length / 3; i++) {
      v.set((pos[i * 3] - cx) / sx, (pos[i * 3 + 1] - cy) / sy, (pos[i * 3 + 2] - cz) / sz).normalize();
      nor.push(v.x, v.y, v.z);
    }
  };
  for (let i = 0; i < 15; i++) {
    const a = (i / 15) * Math.PI * 2 + r() * 0.5, d = 150 + r() * 270;
    const cx = Math.cos(a) * d, cy = 55 + r() * 65 + d * 0.08, cz = Math.sin(a) * d;
    const big = 9 + r() * 9;
    const n = 5 + Math.floor(r() * 4);
    const dir = r() * Math.PI;
    for (let j = 0; j < n; j++) {
      const k = j / (n - 1) - 0.5; // -0.5..0.5 along the cloud
      const s = big * (1 - Math.abs(k) * 1.1) * (0.75 + r() * 0.5);
      const off = k * big * 3.2;
      addPuff(cx + Math.cos(dir) * off + (r() - 0.5) * 5, cy + s * 0.32 + (r() - 0.5) * 2, cz + Math.sin(dir) * off + (r() - 0.5) * 6, s * 1.25, s * 0.8, s, i * 7 + j);
    }
    // a couple of small top knots
    for (let j = 0; j < 2; j++) addPuff(cx + (r() - 0.5) * big * 1.4, cy + big * 0.75, cz + (r() - 0.5) * big, big * 0.55, big * 0.42, big * 0.5, i * 13 + j + 50);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: SUN_DIR },
      uLit: { value: new THREE.Color('#ffffff') },
      uShade: { value: new THREE.Color('#9fb4d8') },
      uWarm: { value: new THREE.Color('#ffe9c4') },
      uFog: { value: new THREE.Color(FOG_COLOR) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vW;
      void main() {
        vN = normalize(mat3(modelMatrix) * normal);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vW = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir, uLit, uShade, uWarm, uFog;
      varying vec3 vN; varying vec3 vW;
      void main() {
        vec3 n = normalize(vN);
        float l = dot(n, uSunDir) * 0.55 + n.y * 0.45;
        vec3 col = mix(uShade, uLit, smoothstep(-0.35, 0.55, l));
        col = mix(col, uWarm, smoothstep(0.55, 1.0, l) * 0.5);
        vec3 V = normalize(cameraPosition - vW);
        col += vec3(1.0) * pow(1.0 - max(dot(n, V), 0.0), 4.0) * 0.07; // soft silver lining
        float dist = length(cameraPosition - vW);
        col = mix(col, uFog, smoothstep(180.0, 560.0, dist) * 0.72);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const clouds = new THREE.Mesh(geo, material);
  clouds.frustumCulled = false;
  const group = new THREE.Group();
  group.add(clouds);
  group.userData.update = (dt) => { group.rotation.y += dt * 0.0035; };
  return group;
}

export function createLights(scene) {
  const hemi = new THREE.HemisphereLight('#cfeaff', '#c59a62', 1.25);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff0d2', 2.7);
  sun.position.copy(SUN_DIR).multiplyScalar(60);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const c = sun.shadow.camera;
  c.left = -22; c.right = 22; c.top = 22; c.bottom = -22; c.near = 5; c.far = 140;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);
  scene.add(sun.target);
  return { hemi, sun };
}

// A simple palm for far-away islands: bent trunk and a tuft of blade fronds.
function farPalm(r, h) {
  const g = new THREE.Group();
  const lean = (r() - 0.5) * 0.5;
  g.add(mesh(cyl(h * 0.035, h * 0.06, h, 5), mat('#8a6a45'), { y: h / 2, rz: lean, x: -lean * h * 0.4 }));
  const up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + r();
    dir.set(Math.cos(a), 0.15, Math.sin(a)).normalize();
    const f = mesh(new THREE.ConeGeometry(h * 0.1, h * 0.55, 4), mat(i % 2 ? '#3f9a55' : '#57b868', { flatShading: true }), { s: [1, 1, 0.3] });
    f.quaternion.setFromUnitVectors(up, dir);
    f.position.set(-lean * h * 0.9, h * 0.98, 0).addScaledVector(dir, h * 0.26);
    g.add(f);
  }
  return g;
}

// Noisy hill: a squashed, flat-shaded dome that fades from grass to rock towards the top.
function hill(r, w, h, d, low, high) {
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const p = geo.attributes.position;
  const seed = r() * 50;
  const colors = [];
  const a = new THREE.Color(low), b = new THREE.Color(high), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = Math.max(p.getY(i), -0.1), z = p.getZ(i);
    const k = 0.78 + fbm3(x * 1.4 + seed, y * 1.4, z * 1.4) * 0.5;
    const yy = Math.pow(Math.max(y, 0), 0.8) * k;
    p.setXYZ(i, x * k * w, yy * h - 0.4, z * k * d);
    c.copy(a).lerp(b, Math.min(1, yy * 1.15));
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return mesh(geo, mat('#ffffff', { vertexColors: true, flatShading: true }), { cast: false, receive: false });
}

// Far-off islands so the sea does not feel empty: beach rim, hills, palms and the odd landmark.
export function createHorizonIslands() {
  const group = new THREE.Group();
  const r = rng(77);
  const foam = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.75, depthWrite: false });
  for (let i = 0; i < 7; i++) {
    const isle = new THREE.Group();
    const a = (i / 7) * Math.PI * 2 + r() * 0.5 + 0.4;
    const d = 215 + r() * 120;
    const size = 0.8 + r() * 0.7;
    const W = 34 * size, D = 24 * size;
    // surf ring, wet sand, dry sand
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.985, 1.06, 40), foam);
    ring.rotation.x = -Math.PI / 2; ring.scale.set(W, D, 1); ring.position.y = 0.45;
    isle.add(ring);
    isle.add(mesh(cyl(1, 1.02, 1.2, 28), mat('#d8c07f'), { y: -0.1, s: [W, 1, D], cast: false, receive: false }));
    isle.add(mesh(sph(1, 24, 8), mat('#f2dfa3'), { y: 0.2, s: [W * 0.93, 2.3, D * 0.93], cast: false, receive: false }));
    const kind = i % 4;
    const greens = [['#5fae62', '#8fcf78'], ['#4f9f6a', '#a7c87a'], ['#58a85a', '#7f8f86'], ['#66b56a', '#b9d68a']][kind];
    const humps = 1 + Math.floor(r() * 3);
    for (let j = 0; j < humps; j++) {
      const hw = (9 + r() * 9) * size, hh = (7 + r() * 13) * size * (kind === 2 ? 1.5 : 1);
      const hm = hill(r, hw, hh, hw * (0.7 + r() * 0.3), greens[0], greens[1]);
      hm.position.set((j - (humps - 1) / 2) * 13 * size + (r() - 0.5) * 4, 1.2, (r() - 0.5) * 6 * size);
      isle.add(hm);
    }
    for (let j = 0; j < 9; j++) {
      const pa = r() * Math.PI * 2, pd = 0.62 + r() * 0.25;
      const p = farPalm(r, 5 + r() * 3.5);
      p.position.set(Math.cos(pa) * W * pd, 1.6, Math.sin(pa) * D * pd);
      isle.add(p);
    }
    const lx = W * 0.72 * (r() < 0.5 ? -1 : 1);
    if (kind === 0) { // lighthouse
      isle.add(mesh(cyl(1.3, 1.9, 13, 10), mat('#f7f3ea'), { x: lx, y: 8, cast: false, receive: false }));
      for (const y of [5, 10]) isle.add(mesh(cyl(1.62 - y * 0.045, 1.72 - y * 0.045, 2.2, 10), mat('#e4572e'), { x: lx, y, cast: false, receive: false }));
      isle.add(mesh(cyl(1.7, 1.7, 0.4, 10), mat('#3b3f46'), { x: lx, y: 14.6, cast: false, receive: false }));
      isle.add(mesh(cyl(1.0, 1.0, 1.6, 8), new THREE.MeshStandardMaterial({ color: '#fff3c4', emissive: '#ffd66b', emissiveIntensity: 1.5 }), { x: lx, y: 15.6, cast: false, receive: false }));
      isle.add(mesh(new THREE.ConeGeometry(1.5, 1.5, 10), mat('#e4572e'), { x: lx, y: 17.1, cast: false, receive: false }));
    } else if (kind === 1) { // little village
      for (let j = 0; j < 3; j++) {
        const hx = lx * 0.5 + j * 4.4 - 4, hz = D * 0.55;
        isle.add(mesh(box(3.2, 2.6, 3), mat(['#ffd6a5', '#ffc9de', '#b5e3f5'][j]), { x: hx, y: 3, z: hz, cast: false, receive: false }));
        isle.add(mesh(new THREE.ConeGeometry(2.8, 2, 4), mat(['#c2553a', '#d9b25c', '#34506b'][j], { flatShading: true }), { x: hx, y: 5.3, z: hz, ry: Math.PI / 4, cast: false, receive: false }));
      }
    } else if (kind === 2) { // rocky stack offshore
      const st = hill(r, 3.5 * size, 16 * size, 3.5 * size, '#8a8f8c', '#b0b3ac');
      st.position.set(-lx * 1.5, 0, D * 0.4);
      isle.add(st);
    }
    bake(isle);
    isle.position.set(Math.cos(a) * d, 0, Math.sin(a) * d);
    isle.rotation.y = r() * 3;
    group.add(isle);
  }
  return group;
}
