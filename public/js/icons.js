// Small 2D ingredient icons for the HUD order cards (drawn once, cached as data URLs).
const TAU = Math.PI * 2;
const INK = '#12344d';
const cache = {};

function draw(ctx, kind, state) {
  ctx.lineWidth = 2;
  ctx.strokeStyle = INK;
  if (kind === 'fish') {
    ctx.fillStyle = state === 'cooked' ? '#e8a25a' : '#8fb8d9';
    ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(15, -7); ctx.lineTo(15, 7); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(-2, 0, 11, 7, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(-8, -2, 1.6, 0, TAU); ctx.fill();
    if (state === 'cooked') { ctx.strokeStyle = '#7a4a1c'; ctx.lineWidth = 1.5; for (const o of [-3, 1, 5]) { ctx.beginPath(); ctx.moveTo(o - 2, -4); ctx.lineTo(o + 1, 4); ctx.stroke(); } }
  } else if (kind === 'meat') {
    ctx.fillStyle = state === 'cooked' ? '#8a4b23' : '#f28ba0';
    ctx.beginPath(); ctx.ellipse(0, 0, 12, 9, 0, 0, TAU); ctx.fill(); ctx.stroke();
    if (state === 'cooked') { ctx.strokeStyle = '#4a240c'; ctx.lineWidth = 1.5; for (const o of [-5, 0, 5]) { ctx.beginPath(); ctx.moveTo(o - 2, -5); ctx.lineTo(o + 2, 5); ctx.stroke(); } }
    else { ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.arc(-2, 0, 5, 0.4, 2.6); ctx.stroke(); }
  } else if (kind === 'lettuce') {
    if (state === 'chopped') {
      ctx.fillStyle = '#9be36a'; ctx.lineWidth = 1.5;
      for (const [px, py, a] of [[-6, -4, 0.3], [5, -5, -0.5], [0, 2, 0.9], [-7, 5, -0.2], [7, 5, 0.5]]) { ctx.save(); ctx.translate(px, py); ctx.rotate(a); ctx.fillRect(-4, -2.5, 8, 5); ctx.strokeRect(-4, -2.5, 8, 5); ctx.restore(); }
    } else {
      ctx.fillStyle = '#5fc33b'; ctx.beginPath();
      for (let i = 0; i <= 16; i++) { const a = (i / 16) * TAU, r = 11 + (i % 2 ? 2 : -1); ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  } else if (kind === 'bun') {
    ctx.fillStyle = '#e9b06a';
    ctx.beginPath(); ctx.arc(0, 3, 12, Math.PI, 0); ctx.lineTo(12, 6); ctx.lineTo(-12, 6); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff5d6';
    for (const [px, py] of [[-5, -3], [1, -6], [6, -2]]) { ctx.beginPath(); ctx.ellipse(px, py, 1.8, 1.1, 0.4, 0, TAU); ctx.fill(); }
  } else if (kind === 'tortilla') {
    ctx.fillStyle = '#f6e3a8';
    ctx.beginPath(); ctx.arc(0, 0, 12, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#c9a25a';
    for (const [px, py] of [[-4, -3], [4, 2], [-2, 5], [5, -5]]) { ctx.beginPath(); ctx.arc(px, py, 1.4, 0, TAU); ctx.fill(); }
  }
}

export function icon(kind, state) {
  const key = kind + ':' + state;
  if (!cache[key]) {
    const c = document.createElement('canvas');
    c.width = c.height = 72;
    const ctx = c.getContext('2d');
    ctx.translate(36, 36);
    ctx.scale(2, 2);
    draw(ctx, kind, state);
    cache[key] = c.toDataURL();
  }
  return cache[key];
}
