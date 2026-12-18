// Procedural canvas textures: nothing is loaded from disk.
import * as THREE from 'three';
import { rng } from './util.js';

function tex(w, h, draw, repeatX, repeatY) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX || 1, repeatY || 1);
  t.anisotropy = 4;
  return t;
}

function shade(hex, amt) {
  const c = new THREE.Color(hex);
  c.offsetHSL(0, 0, amt);
  return '#' + c.getHexString();
}

// Horizontal planks with grain, gaps, butt joints and nail heads.
export function woodTexture(base, planks, seed, repeatX, repeatY) {
  return tex(512, 512, (g, w, h) => {
    const r = rng(seed || 1);
    const ph = h / planks;
    for (let i = 0; i < planks; i++) {
      const y = i * ph;
      g.fillStyle = shade(base, (r() - 0.5) * 0.09);
      g.fillRect(0, y, w, ph);
      // grain
      for (let k = 0; k < 26; k++) {
        g.strokeStyle = `rgba(${r() < 0.5 ? '60,30,10' : '255,230,190'},${0.05 + r() * 0.1})`;
        g.lineWidth = 0.6 + r() * 1.4;
        const gy = y + r() * ph;
        g.beginPath();
        g.moveTo(0, gy);
        g.bezierCurveTo(w * 0.3, gy + (r() - 0.5) * 6, w * 0.7, gy + (r() - 0.5) * 6, w, gy);
        g.stroke();
      }
      // knots
      if (r() < 0.5) {
        const kx = r() * w, ky = y + ph * (0.3 + r() * 0.4);
        g.strokeStyle = 'rgba(70,35,10,0.35)';
        for (let q = 1; q < 4; q++) { g.beginPath(); g.ellipse(kx, ky, q * 4, q * 2, 0, 0, 7); g.stroke(); }
      }
      // gap between planks
      g.fillStyle = 'rgba(40,20,8,0.55)';
      g.fillRect(0, y, w, 2.5);
      g.fillStyle = 'rgba(255,235,200,0.12)';
      g.fillRect(0, y + 2.5, w, 1.5);
      // butt joints + nails
      const joints = [((i * 0.37) % 1) * w, ((i * 0.37 + 0.5) % 1) * w];
      for (const jx of joints) {
        g.fillStyle = 'rgba(40,20,8,0.5)';
        g.fillRect(jx, y, 2, ph);
        g.fillStyle = 'rgba(30,20,15,0.6)';
        for (const off of [-9, 9]) for (const ny of [0.28, 0.72]) { g.beginPath(); g.arc(jx + off, y + ph * ny, 2, 0, 7); g.fill(); }
      }
    }
  }, repeatX, repeatY);
}

export function speckleTexture(base, dots, seed, spread, repeat) {
  return tex(256, 256, (g, w, h) => {
    const r = rng(seed || 3);
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < dots; i++) {
      g.fillStyle = shade(base, (r() - 0.5) * (spread || 0.2));
      g.beginPath();
      g.arc(r() * w, r() * h, 0.6 + r() * 2.2, 0, 7);
      g.fill();
    }
  }, repeat, repeat);
}

export function stripeTexture(a, b, stripes, vertical) {
  return tex(256, 256, (g, w, h) => {
    for (let i = 0; i < stripes; i++) {
      g.fillStyle = i % 2 ? a : b;
      if (vertical) g.fillRect((i * w) / stripes, 0, w / stripes + 1, h);
      else g.fillRect(0, (i * h) / stripes, w, h / stripes + 1);
    }
    // faint cloth weave
    g.fillStyle = 'rgba(0,0,0,0.035)';
    for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
    for (let x = 0; x < w; x += 4) g.fillRect(x, 0, 1, h);
  });
}

export function sailTexture() {
  return tex(512, 512, (g, w, h) => {
    const r = rng(11);
    g.fillStyle = '#f6ecd4';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#e4572e';
    for (let i = 1; i < 7; i += 2) g.fillRect((i * w) / 7, 0, w / 7, h);
    // seams and patches
    g.strokeStyle = 'rgba(90,60,30,0.25)';
    g.lineWidth = 2;
    for (let y = h / 5; y < h; y += h / 5) { g.setLineDash([8, 6]); g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.setLineDash([]);
    for (let i = 0; i < 3; i++) {
      const x = 40 + r() * (w - 120), y = 40 + r() * (h - 120);
      g.fillStyle = 'rgba(214,196,160,0.9)';
      g.fillRect(x, y, 56, 44);
      g.setLineDash([5, 4]);
      g.strokeRect(x + 4, y + 4, 48, 36);
      g.setLineDash([]);
    }
    // emblem: a fork and a fish skeleton would be too fiddly, so a simple anchor-plate badge
    g.fillStyle = '#12344d';
    g.beginPath(); g.arc(w / 2, h * 0.45, 62, 0, 7); g.fill();
    g.fillStyle = '#f6ecd4';
    g.beginPath(); g.arc(w / 2, h * 0.45, 50, 0, 7); g.fill();
    g.fillStyle = '#12344d';
    g.font = 'bold 64px Trebuchet MS, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('SH', w / 2, h * 0.455);
  });
}

// A flat sign / label with text.
export function labelTexture(text, bg, fg, w, h, font) {
  const t = tex(w || 256, h || 96, (g, cw, ch) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, cw, ch);
    g.strokeStyle = 'rgba(0,0,0,0.25)';
    g.lineWidth = 6;
    g.strokeRect(3, 3, cw - 6, ch - 6);
    g.fillStyle = fg;
    let size = font || Math.floor(ch * 0.58);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    do { g.font = `bold ${size}px Trebuchet MS, Segoe UI, sans-serif`; size -= 2; } while (g.measureText(text).width > cw - 24 && size > 10);
    g.fillText(text, cw / 2, ch / 2 + 2);
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// Name plate above a character (transparent background, outlined text).
export function nameTexture(text, color) {
  const t = tex(256, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.font = 'bold 34px Trebuchet MS, Segoe UI, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const tw = Math.min(w - 16, g.measureText(text).width + 34);
    g.fillStyle = 'rgba(18,52,77,0.78)';
    g.beginPath(); g.roundRect((w - tw) / 2, 8, tw, h - 16, 22); g.fill();
    g.fillStyle = color;
    g.beginPath(); g.arc((w - tw) / 2 + 18, h / 2, 7, 0, 7); g.fill();
    g.fillStyle = '#fff';
    g.fillText(text, w / 2 + 8, h / 2 + 2, tw - 44);
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// Mood bubble above a customer: 0 happy, 1 waiting, 2 angry.
export function moodTexture(level) {
  const t = tex(96, 96, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#fff';
    g.strokeStyle = '#12344d';
    g.lineWidth = 5;
    g.beginPath(); g.arc(48, 42, 36, 0, 7); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(36, 74); g.lineTo(48, 94); g.lineTo(60, 74); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = ['#51cf66', '#fcc419', '#fa5252'][level];
    g.beginPath(); g.arc(48, 42, 26, 0, 7); g.fill();
    g.fillStyle = '#12344d';
    g.beginPath(); g.arc(38, 36, 4, 0, 7); g.arc(58, 36, 4, 0, 7); g.fill();
    g.lineWidth = 4;
    g.beginPath();
    if (level === 0) g.arc(48, 44, 12, 0.2, Math.PI - 0.2);
    else if (level === 1) { g.moveTo(38, 52); g.lineTo(58, 52); }
    else g.arc(48, 60, 11, Math.PI + 0.3, -0.3);
    g.stroke();
    if (level === 2) {
      g.beginPath(); g.moveTo(30, 26); g.lineTo(43, 31); g.moveTo(66, 26); g.lineTo(53, 31); g.stroke();
    }
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// Soft round sprite for smoke / foam / glow particles.
export function puffTexture() {
  const t = tex(64, 64, (g) => {
    const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.5, 'rgba(255,255,255,0.55)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.clearRect(0, 0, 64, 64);
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// Glowing coals for the grills.
export function coalTexture() {
  return tex(128, 128, (g, w, h) => {
    const r = rng(5);
    g.fillStyle = '#1a0d08';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      const x = r() * w, y = r() * h, s = 5 + r() * 9;
      const gr = g.createRadialGradient(x, y, 0, x, y, s);
      const hot = r();
      gr.addColorStop(0, hot > 0.6 ? '#ffe08a' : hot > 0.3 ? '#ff8a2a' : '#c2330f');
      gr.addColorStop(1, 'rgba(60,10,0,0)');
      g.fillStyle = gr;
      g.fillRect(x - s, y - s, s * 2, s * 2);
    }
  });
}

// Clock face for Port Nibble's tower.
export function clockTexture() {
  const t = tex(256, 256, (g, w) => {
    g.clearRect(0, 0, w, w);
    g.fillStyle = '#fff8e7'; g.beginPath(); g.arc(128, 128, 124, 0, 7); g.fill();
    g.strokeStyle = '#34506b'; g.lineWidth = 12; g.beginPath(); g.arc(128, 128, 116, 0, 7); g.stroke();
    g.fillStyle = '#12344d';
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; g.beginPath(); g.arc(128 + Math.sin(a) * 92, 128 - Math.cos(a) * 92, i % 3 ? 5 : 9, 0, 7); g.fill(); }
    g.strokeStyle = '#12344d'; g.lineCap = 'round';
    g.lineWidth = 11; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + 44, 128 - 34); g.stroke();
    g.lineWidth = 7; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 - 18, 128 - 82); g.stroke();
    g.fillStyle = '#e4572e'; g.beginPath(); g.arc(128, 128, 9, 0, 7); g.fill();
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// Rows of rounded roof shingles in slightly different tones.
export function shingleTexture(base, seed) {
  return tex(512, 512, (g, w, h) => {
    const r = rng(seed || 4);
    const rows = 8, cols = 10, rh = h / rows, cw = w / cols;
    g.fillStyle = shade(base, -0.12);
    g.fillRect(0, 0, w, h);
    for (let y = rows; y >= -1; y--) {
      for (let x = -1; x <= cols; x++) {
        const ox = (y % 2 ? 0.5 : 0) * cw + x * cw, oy = y * rh;
        g.fillStyle = shade(base, (r() - 0.5) * 0.14);
        g.beginPath();
        g.moveTo(ox + 1.5, oy - rh * 0.25);
        g.lineTo(ox + 1.5, oy + rh * 0.62);
        g.quadraticCurveTo(ox + cw / 2, oy + rh * 1.12, ox + cw - 1.5, oy + rh * 0.62);
        g.lineTo(ox + cw - 1.5, oy - rh * 0.25);
        g.closePath();
        g.fill();
        g.strokeStyle = 'rgba(0,20,20,0.32)'; g.lineWidth = 2.5; g.stroke();
        g.strokeStyle = 'rgba(255,255,255,0.14)'; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(ox + 5, oy + rh * 0.1); g.lineTo(ox + 5, oy + rh * 0.55); g.stroke();
      }
    }
  });
}

// Soft dark smudges on the deck: under every prop and along the bulwark, so things sit in
// the scene instead of floating on it. `draw(g, toX, toY, scale)` paints the shapes.
export function deckShadeTexture(draw) {
  const W = 1024, H = 416;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.filter = 'blur(9px)';
  draw(g, W, H);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Chalkboard menu.
export function chalkTexture(lines) {
  const t = tex(256, 320, (g, w, h) => {
    g.fillStyle = '#26352f'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.05)';
    for (let i = 0; i < 40; i++) g.fillRect((i * 97) % w, (i * 53) % h, 60, 3);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    lines.forEach(([text, size, color], i) => {
      g.fillStyle = color || '#f4f1e8';
      g.font = `bold ${size}px Trebuchet MS, Segoe UI, sans-serif`;
      g.fillText(text, w / 2, 44 + i * 46, w - 24);
    });
    g.strokeStyle = '#f4f1e8'; g.lineWidth = 3; g.setLineDash([10, 7]);
    g.beginPath(); g.moveTo(40, 74); g.lineTo(w - 40, 74); g.stroke();
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// The ship's ensign: teal field, cream stripe, crossed fork-and-spoon badge.
export function ensignTexture() {
  const t = tex(256, 160, (g, w, h) => {
    g.fillStyle = '#2a9d8f'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#f6ecd4'; g.fillRect(0, h * 0.38, w, h * 0.24);
    g.fillStyle = '#e4572e'; g.fillRect(0, h * 0.44, w, h * 0.12);
    g.fillStyle = '#12344d'; g.beginPath(); g.arc(w * 0.5, h / 2, 46, 0, 7); g.fill();
    g.fillStyle = '#ffd43b'; g.beginPath(); g.arc(w * 0.5, h / 2, 37, 0, 7); g.fill();
    g.strokeStyle = '#12344d'; g.lineWidth = 7; g.lineCap = 'round';
    g.beginPath(); g.moveTo(w * 0.5 - 18, h / 2 + 22); g.lineTo(w * 0.5 + 18, h / 2 - 22); g.moveTo(w * 0.5 + 18, h / 2 + 22); g.lineTo(w * 0.5 - 18, h / 2 - 22); g.stroke();
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
