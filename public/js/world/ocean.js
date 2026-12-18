// Animated stylised ocean: summed sine waves, fresnel sky tint, sun glitter, crest foam,
// foam around the hull and a wake trail behind the ship.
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
`;

export function createOcean(sunDir, fogColor) {
  const geo = new THREE.PlaneGeometry(900, 900, 180, 180);
  geo.rotateX(-Math.PI / 2);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOffset: { value: new THREE.Vector2() },
      uSwell: { value: 1 },
      uSpeed: { value: 1 },
      uSunDir: { value: sunDir.clone().normalize() },
      uSunColor: { value: new THREE.Color('#fff2d0') },
      uDeep: { value: new THREE.Color('#0b6a9c') },
      uShallow: { value: new THREE.Color('#2fc4cf') },
      uSky: { value: new THREE.Color('#bfe6f7') },
      uFog: { value: new THREE.Color(fogColor) },
      uFogNear: { value: 120 },
      uFogFar: { value: 460 },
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
      uniform vec3 uSunDir, uSunColor, uDeep, uShallow, uSky, uFog;
      uniform float uFogNear, uFogFar, uSpeed;
      varying vec3 vWorld;
      void main() {
        vec2 p = vWorld.xz + uOffset;
        vec2 grad;
        float h = swell(p, grad);
        ripples(p, h, grad);
        vec3 N = normalize(vec3(-grad.x, 1.0, -grad.y));
        vec3 V = normalize(cameraPosition - vWorld);
        float dist = length(cameraPosition - vWorld);
        float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);

        vec3 col = mix(uDeep, uShallow, smoothstep(-0.45, 0.6, h));
        // cartoon light bands that drift across the surface
        float band = noise(p * 0.22 + vec2(uTime * 0.05, 0.0)) * noise(p * 0.6 - vec2(0.0, uTime * 0.08));
        col += uShallow * smoothstep(0.3, 0.55, band) * 0.22;
        col = mix(col, uSky, clamp(fres, 0.0, 1.0) * 0.7);

        vec3 R = reflect(-V, N);
        float sd = max(dot(R, uSunDir), 0.0);
        col += uSunColor * (pow(sd, 220.0) * 1.6 + pow(sd, 14.0) * 0.14);

        // foam on wave crests
        float n = noise(p * 0.9 + uTime * 0.15);
        float foam = smoothstep(0.6, 0.92, h * 1.1 + n * 0.6) * 0.8;
        // foam hugging the hull
        float d = length((vWorld.xz - vec2(0.2, 0.0)) / vec2(14.4, 6.2));
        float hull = (1.0 - smoothstep(1.0, 1.3, d)) * step(0.85, d);
        foam += hull * (0.35 + 0.65 * noise(p * 2.4 + uTime * 0.7));
        // V-shaped wake trailing behind the stern
        float back = -vWorld.x - 11.5;
        if (back > 0.0) {
          float w = 3.4 + back * 0.33;
          float e = abs(vWorld.z) / w;
          float v = smoothstep(1.0, 0.8, e) * (0.3 + 0.7 * smoothstep(0.4, 0.95, e));
          float churn = noise(vec2(p.x * 0.7, vWorld.z * 1.4) + vec2(uTime * 0.4, 0.0));
          foam += v * exp(-back / 42.0) * uSpeed * (0.35 + 0.75 * churn);
        }
        // bow wave
        float bow = (1.0 - smoothstep(0.0, 3.5, length(vWorld.xz - vec2(14.6, 0.0)))) * uSpeed;
        foam += bow * (0.5 + 0.5 * n);

        foam = clamp(foam, 0.0, 1.0);
        col = mix(col, vec3(1.0), foam * 0.92);
        col = mix(col, uFog, smoothstep(uFogNear, uFogFar, dist));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const ocean = new THREE.Mesh(geo, material);
  ocean.frustumCulled = false;
  return ocean;
}

// Same big swell as the shader, sampled on the CPU so the ship can ride it.
export function swellAt(x, z, t, swell) {
  const waves = [[1.0, 0.25, 36, 0.24 * swell], [0.6, 0.8, 22, 0.15 * swell], [-0.3, 1.0, 13, 0.09 * swell]];
  let h = 0;
  for (const [dx, dz, len, amp] of waves) {
    const l = Math.hypot(dx, dz), k = (Math.PI * 2) / len;
    h += amp * Math.sin(((dx * x + dz * z) / l) * k + t * Math.sqrt(9.8 * k) * 0.55);
  }
  return h;
}
