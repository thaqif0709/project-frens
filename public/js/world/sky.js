// Sky dome with a sun, drifting clouds, lights and distant islands on the horizon.
import * as THREE from 'three';
import { mat, mesh, sph, rng } from './util.js';

export const FOG_COLOR = '#cfe9f3';
export const SUN_DIR = new THREE.Vector3(-0.45, 0.62, 0.5).normalize();

export function createSky() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color('#2f86d6') },
      uMid: { value: new THREE.Color('#8fcdf0') },
      uHorizon: { value: new THREE.Color(FOG_COLOR) },
      uWarm: { value: new THREE.Color('#ffe1b0') },
      uSunDir: { value: SUN_DIR },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop, uMid, uHorizon, uWarm, uSunDir;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float y = max(d.y, 0.0);
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.22, y));
        col = mix(col, uTop, smoothstep(0.18, 0.85, y));
        float s = max(dot(d, uSunDir), 0.0);
        col = mix(col, uWarm, pow(s, 6.0) * 0.45 * (1.0 - y * 0.6));
        col += vec3(1.0, 0.95, 0.8) * (smoothstep(0.9992, 0.9996, s) * 3.0 + pow(s, 180.0) * 0.6);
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

export function createClouds() {
  const group = new THREE.Group();
  const r = rng(42);
  const white = new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#aebfcc', emissiveIntensity: 0.55, fog: true });
  for (let i = 0; i < 16; i++) {
    const cloud = new THREE.Group();
    const puffs = 4 + Math.floor(r() * 4);
    for (let j = 0; j < puffs; j++) {
      const s = 7 + r() * 9;
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), white);
      m.scale.set(s * 1.5, s * 0.75, s);
      m.position.set((j - puffs / 2) * 9 + r() * 4, r() * 4, r() * 8 - 4);
      cloud.add(m);
    }
    const a = r() * Math.PI * 2, d = 200 + r() * 260;
    cloud.position.set(Math.cos(a) * d, 70 + r() * 70, Math.sin(a) * d);
    cloud.userData.speed = 0.6 + r() * 0.8;
    group.add(cloud);
  }
  group.userData.update = (dt) => {
    for (const c of group.children) {
      c.position.x -= c.userData.speed * dt;
      if (c.position.x < -480) c.position.x = 480;
    }
  };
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

// Hazy silhouettes far away so the sea does not feel empty.
export function createHorizonIslands() {
  const group = new THREE.Group();
  const r = rng(77);
  for (let i = 0; i < 7; i++) {
    const isle = new THREE.Group();
    const a = (i / 7) * Math.PI * 2 + r() * 0.5;
    const d = 300 + r() * 110;
    const humps = 1 + Math.floor(r() * 3);
    for (let j = 0; j < humps; j++) {
      const w = 22 + r() * 30, h = 8 + r() * 18;
      isle.add(mesh(sph(1, 12, 8), mat(j % 2 ? '#5f9a72' : '#6fa87c', { flatShading: true }), { x: j * 26 - humps * 10, y: -1, s: [w, h, w * 0.7], cast: false, receive: false }));
    }
    isle.add(mesh(sph(1, 12, 6), mat('#ecd9a0'), { y: -0.5, s: [34 + humps * 18, 2.2, 26], cast: false, receive: false }));
    isle.position.set(Math.cos(a) * d, 0, Math.sin(a) * d);
    isle.rotation.y = r() * 3;
    group.add(isle);
  }
  return group;
}
