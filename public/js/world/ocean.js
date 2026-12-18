// Animated stylised ocean: summed sine waves, depth gradient, sky reflection, sun glitter,
// thin foam lines on the crests, foam around the hull, a wake, and turquoise shallows near islands.
// Also the surf ribbons that lap around islands and rocks (they ride the same waves).
import * as THREE from 'three';

const WAVES = /* glsl */ `
  uniform float uTime;
  uniform vec2 uOffset;
  uniform float uSwell;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  void addWave(vec2 p, vec2 dir, float len, float amp, inout float h, inout vec2 grad) {
    float k = 6.2831853 / len;
    float w = sqrt(9.8 * k) * 0.55;
    float ph = dot(normalize(dir), p) * k + uTime * w;
    h += amp * sin(ph);
    grad += amp * k * normalize(dir) * cos(ph);
  }
  float swell(vec2 p, out vec2 grad) {
    float h = 0.0; grad = vec2(0.0);
    addWave(p, vec2(1.0, 0.25), 36.0, 0.24 * uSwell, h, grad);
    addWave(p, vec2(0.6, 0.8), 22.0, 0.15 * uSwell, h, grad);
    addWave(p, vec2(-0.3, 1.0), 13.0, 0.09 * uSwell, h, grad);
    addWave(p, vec2(0.9, -0.45), 8.5, 0.05, h, grad);
    return h;
  }
  void ripples(vec2 p, inout float h, inout vec2 grad) {
    addWave(p, vec2(0.3, 1.0), 4.3, 0.03, h, grad);
    addWave(p, vec2(1.0, -0.2), 2.7, 0.018, h, grad);
    addWave(p, vec2(-0.7, 0.6), 1.7, 0.011, h, grad);
    addWave(p, vec2(0.5, 0.9), 1.05, 0.007, h, grad);
  }
  // thin wavy line where a noise field crosses 0.5: reads as a hand-drawn foam line
  float vein(vec2 p, float width) { return 1.0 - smoothstep(0.0, width, abs(noise(p) - 0.5)); }
`;

// A disc of rings that are close together near the ship and far apart at the horizon.
function seaGeometry(segments, rings, radius) {
  const pos = [0, 0, 0], idx = [];
  for (let i = 1; i <= rings; i++) {
    const k = i / rings;
    const rad = radius * (0.12 * k + 0.88 * Math.pow(k, 3.2));
    for (let j = 0; j < segments; j++) {
      const a = ((j + (i % 2) * 0.5) / segments) * Math.PI * 2;
      pos.push(Math.cos(a) * rad, 0, Math.sin(a) * rad);
    }
  }
  for (let j = 0; j < segments; j++) idx.push(0, 1 + ((j + 1) % segments), 1 + j);
  for (let i = 1; i < rings; i++) {
    const a0 = 1 + (i - 1) * segments, b0 = a0 + segments;
    for (let j = 0; j < segments; j++) {
      const a = a0 + j, b = a0 + ((j + 1) % segments), c = b0 + j, d = b0 + ((j + 1) % segments);
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

export function createOcean(sunDir, fogColor) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOffset: { value: new THREE.Vector2() },
      uSwell: { value: 1 },
      uSpeed: { value: 1 },
      uSunDir: { value: sunDir.clone().normalize() },
      uSunColor: { value: new THREE.Color('#fff2d0') },
      uDeep: { value: new THREE.Color('#0a5f9a') },
      uMid: { value: new THREE.Color('#1291bd') },
      uShallow: { value: new THREE.Color('#35c9cf') },
      uLagoon: { value: new THREE.Color('#5fe0cf') },
      uGlow: { value: new THREE.Color('#3fe2b4') },
      uSkyLow: { value: new THREE.Color('#cdeaf6') },
      uSkyHigh: { value: new THREE.Color('#6fb6ea') },
      uFog: { value: new THREE.Color(fogColor) },
      uFogNear: { value: 120 },
      uFogFar: { value: 460 },
      uIsles: { value: [new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 0, -1)] }, // x, z, shore radius (-1 = off)
    },
    vertexShader: WAVES + /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vec2 grad;
        wp.y += swell(wp.xz + uOffset, grad);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: WAVES + /* glsl */ `
      uniform vec3 uSunDir, uSunColor, uDeep, uMid, uShallow, uLagoon, uGlow, uSkyLow, uSkyHigh, uFog;
      uniform float uFogNear, uFogFar, uSpeed;
      uniform vec3 uIsles[2];
      varying vec3 vWorld;
      void main() {
        vec2 p = vWorld.xz + uOffset;
        vec2 grad;
        float hs = swell(p, grad);
        float h = hs;
        ripples(p, h, grad);
        vec3 N = normalize(vec3(-grad.x, 1.0, -grad.y));
        vec3 V = normalize(cameraPosition - vWorld);
        float dist = length(cameraPosition - vWorld);
        float near = 1.0 - smoothstep(50.0, 170.0, dist);

        // depth gradient: deep blue troughs, lighter crests, darker towards the open sea
        float lift = smoothstep(-0.5, 0.55, hs);
        vec3 col = mix(uDeep, uMid, lift);
        col = mix(col, uShallow, smoothstep(0.55, 1.0, lift) * 0.55);
        col = mix(col, uDeep * 0.92, smoothstep(40.0, 260.0, dist) * 0.4);
        // turquoise shallows around islands
        float shore = 0.0;
        for (int i = 0; i < 2; i++) {
          if (uIsles[i].z > 0.0) {
            float d = length(vWorld.xz - uIsles[i].xy) - uIsles[i].z;
            shore = max(shore, 1.0 - smoothstep(-3.0, 17.0, d + (noise(p * 0.15) - 0.5) * 6.0));
          }
        }
        col = mix(col, uLagoon, shore * 0.78);
        // light glowing through the tops of waves that face the sun
        float back = max(dot(normalize(V.xz + 1e-4), -normalize(uSunDir.xz)), 0.0);
        col += uGlow * smoothstep(0.15, 0.75, lift) * (0.1 + 0.22 * back * back);

        // reflection of the sky, stronger at grazing angles
        vec3 R = reflect(-V, N);
        float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
        col = mix(col, mix(uSkyLow, uSkyHigh, clamp(R.y * 1.6, 0.0, 1.0)), clamp(fres, 0.0, 1.0) * 0.62);
        float sd = max(dot(R, uSunDir), 0.0);
        col += uSunColor * (pow(sd, 260.0) * 1.7 + pow(sd, 18.0) * 0.1);

        // ---- foam
        // streaks along the crests of the big swell
        float crest = smoothstep(0.5, 0.95, lift);
        float streak = noise(vec2(p.x * 0.9 + p.y * 0.35, p.y * 0.16 - p.x * 0.05) + vec2(uTime * 0.12, 0.0));
        float foam = crest * smoothstep(0.42, 0.72, streak) * 0.5;
        // thin drifting foam lines in patches
        #ifndef LOW_DETAIL
        float lines = max(vein(p * 0.3 + vec2(uTime * 0.03, uTime * 0.015), 0.035), vein(p * 0.52 - vec2(uTime * 0.02, uTime * 0.04) + 7.3, 0.03) * 0.7);
        float patches = smoothstep(0.42, 0.68, noise(p * 0.055 + 3.1));
        foam += lines * patches * 0.34 * near;
        foam += lines * shore * 0.3 * near;
        #endif
        // soft foam hugging the hull, with a lacy outer edge
        float d = length((vWorld.xz - vec2(0.2, 0.0)) / vec2(14.4, 6.2));
        float hullBand = (1.0 - smoothstep(1.0, 1.28, d)) * smoothstep(0.82, 0.95, d);
        #ifdef LOW_DETAIL
        foam += hullBand * 0.7;
        #else
        foam += hullBand * (0.4 + 0.6 * vein(p * 1.3 + vec2(uTime * 0.25, 0.0), 0.16));
        #endif
        // wake: two bright edges and churned water in between, fading astern
        float aft = -vWorld.x - 11.5;
        if (aft > 0.0) {
          float w = 3.2 + aft * 0.3;
          float e = abs(vWorld.z) / w;
          float fade = exp(-aft / 46.0) * uSpeed;
          float edge = smoothstep(0.25, 0.0, abs(e - 0.88)) * (0.55 + 0.45 * noise(vec2(aft * 0.5 - uTime * 2.0, vWorld.z)));
          #ifdef LOW_DETAIL
          float churn = (1.0 - smoothstep(0.5, 0.9, e)) * 0.25;
          #else
          float churn = (1.0 - smoothstep(0.5, 0.9, e)) * vein(vec2(aft * 0.35 - uTime * 1.1, vWorld.z * 0.6), 0.2) * 0.7;
          #endif
          float trail = (1.0 - smoothstep(0.6, 1.0, e)) * 0.16;
          foam += (edge + churn + trail) * fade;
        }
        // bow wave
        float bow = (1.0 - smoothstep(0.0, 3.6, length(vWorld.xz - vec2(14.6, 0.0)))) * uSpeed;
        foam += bow * (0.45 + 0.55 * noise(p * 1.4 + uTime * 0.6));

        foam = clamp(foam, 0.0, 1.0);
        col = mix(col, vec3(0.97, 1.0, 1.0), foam * 0.9);
        col = mix(col, uFog, smoothstep(uFogNear, uFogFar, dist));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const ocean = new THREE.Mesh(seaGeometry(96, 72, 520), material);
  ocean.frustumCulled = false;
  return ocean;
}

// ---------------------------------------------------------------- surf
// One shared material for every foam ribbon. The ribbon geometry carries uv.x = around the shore,
// uv.y = 0 at the shoreline .. 1 out at sea; its vertices are lifted onto the waves in the shader.
let surfMat = null;
export function surfMaterial(ocean) {
  if (surfMat) return surfMat;
  const ou = ocean.material.uniforms;
  surfMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: { uTime: ou.uTime, uOffset: ou.uOffset, uSwell: ou.uSwell, uFog: ou.uFog, uFogNear: ou.uFogNear, uFogFar: ou.uFogFar },
    vertexShader: WAVES + /* glsl */ `
      varying vec2 vUv; varying vec3 vWorld;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vec2 grad;
        float dist = length(cameraPosition - wp.xyz);
        wp.y = swell(wp.xz + uOffset, grad) + 0.05 + dist * 0.0012;
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: WAVES + /* glsl */ `
      uniform vec3 uFog; uniform float uFogNear, uFogFar;
      varying vec2 vUv; varying vec3 vWorld;
      void main() {
        vec2 p = vWorld.xz;
        float wob = noise(p * 0.5) * 0.25;
        // foam that always sits on the shoreline
        float a = (1.0 - smoothstep(0.0, 0.3 + wob, vUv.y)) * 0.9;
        // two bands that roll in towards the shore and fade out
        for (int i = 0; i < 2; i++) {
          float t = fract(uTime * 0.13 + float(i) * 0.5 + noise(p * 0.12) * 0.4);
          float at = 1.0 - t;
          a = max(a, (1.0 - smoothstep(0.0, 0.1 + wob * 0.3, abs(vUv.y - at + wob * 0.2))) * (0.25 + 0.6 * t) * smoothstep(0.0, 0.15, t));
        }
        a *= 0.7 + 0.3 * noise(p * 2.2 + uTime * 0.3);
        a *= 1.0 - smoothstep(0.8, 1.0, vUv.y);
        vec3 col = mix(vec3(0.97, 1.0, 1.0), uFog, smoothstep(uFogNear, uFogFar, length(cameraPosition - vWorld)));
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  return surfMat;
}

// Ribbon geometry around a closed shoreline given as [[x, z], ...] (counter-clockwise or clockwise).
// `inner` metres are tucked under the shore, `outer` metres reach out to sea.
export function surfRibbon(shore, cx, cz, inner, outer) {
  const n = shore.length;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const [x, z] = shore[i % n];
    const dx = x - cx, dz = z - cz, l = Math.hypot(dx, dz) || 1;
    for (let j = 0; j < 3; j++) {
      const k = j / 2;
      const off = -inner + (inner + outer) * k;
      pos.push(x + (dx / l) * off, 0, z + (dz / l) * off);
      uv.push(i / n, k);
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) {
    const a = i * 3 + j, b = a + 3;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// Same big swell as the shader, sampled on the CPU so the ship and floating things can ride it.
export function swellAt(x, z, t, swell) {
  const waves = [[1.0, 0.25, 36, 0.24 * swell], [0.6, 0.8, 22, 0.15 * swell], [-0.3, 1.0, 13, 0.09 * swell], [0.9, -0.45, 8.5, 0.05]];
  let h = 0;
  for (const [dx, dz, len, amp] of waves) {
    const l = Math.hypot(dx, dz), k = (Math.PI * 2) / len;
    h += amp * Math.sin(((dx * x + dz * z) / l) * k + t * Math.sqrt(9.8 * k) * 0.55);
  }
  return h;
}
