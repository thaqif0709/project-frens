// Canvas renderer. Everything is drawn with plain shapes: no image assets.
// Exposes window.Render.draw(ctx, state, myId, dt, now).
(function () {
  'use strict';
  const S = window.SHARED;
  const { DECK, WORLD } = S;
  const TAU = Math.PI * 2;
  const INK = '#12344d';

  // Smoothed on-screen positions, keyed by entity id (light interpolation
  // between 20Hz server snapshots).
  const views = { players: new Map(), floor: new Map(), gulls: new Map() };
  const toasts = [];
  let lastEventId = 0;
  let seaScroll = 0;
  let shownTilt = { x: 0, y: 0 };

  function smooth(map, list, dt) {
    const a = 1 - Math.exp(-dt * 18);
    const seen = new Set();
    for (const e of list) {
      seen.add(e.id);
      let v = map.get(e.id);
      if (!v || Math.hypot(e.x - v.x, e.y - v.y) > 150) { v = { x: e.x, y: e.y }; map.set(e.id, v); }
      v.x += (e.x - v.x) * a;
      v.y += (e.y - v.y) * a;
    }
    for (const id of map.keys()) if (!seen.has(id)) map.delete(id);
  }

  function reset() {
    views.players.clear(); views.floor.clear(); views.gulls.clear();
    toasts.length = 0;
    lastEventId = 0;
  }

  // ------------------------------------------------------------ small helpers

  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function text(ctx, str, x, y, size, color, align, outline) {
    ctx.font = `bold ${size}px "Trebuchet MS", "Segoe UI", sans-serif`;
    ctx.textAlign = align || 'center';
    ctx.textBaseline = 'middle';
    if (outline) {
      ctx.lineWidth = Math.max(3, size / 4);
      ctx.strokeStyle = outline;
      ctx.lineJoin = 'round';
      ctx.strokeText(str, x, y);
    }
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
  }

  function bar(ctx, x, y, w, h, frac, color) {
    rr(ctx, x, y, w, h, h / 2);
    ctx.fillStyle = '#00000055';
    ctx.fill();
    if (frac > 0.02) {
      rr(ctx, x, y, Math.max(h, w * Math.min(1, frac)), h, h / 2);
      ctx.fillStyle = color;
      ctx.fill();
    }
    rr(ctx, x, y, w, h, h / 2);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }

  // ------------------------------------------------------------ food icons

  function drawIngredient(ctx, kind, state, x, y, s) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.lineWidth = 2;
    ctx.strokeStyle = INK;
    const burnt = state === 'burnt';
    if (kind === 'fish') {
      ctx.fillStyle = burnt ? '#2b2b2b' : state === 'cooked' ? '#e8a25a' : '#8fb8d9';
      ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(15, -7); ctx.lineTo(15, 7); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(-2, 0, 11, 7, 0, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(-8, -2, 1.6, 0, TAU); ctx.fill();
      if (state === 'cooked') {
        ctx.strokeStyle = '#7a4a1c'; ctx.lineWidth = 1.5;
        for (const o of [-3, 1, 5]) { ctx.beginPath(); ctx.moveTo(o - 2, -4); ctx.lineTo(o + 1, 4); ctx.stroke(); }
      }
    } else if (kind === 'meat') {
      ctx.fillStyle = burnt ? '#2b2b2b' : state === 'cooked' ? '#8a4b23' : '#f28ba0';
      ctx.beginPath(); ctx.ellipse(0, 0, 12, 9, 0, 0, TAU); ctx.fill(); ctx.stroke();
      if (state === 'raw') {
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(-2, 0, 5, 0.4, 2.6); ctx.stroke();
      } else if (state === 'cooked') {
        ctx.strokeStyle = '#4a240c'; ctx.lineWidth = 1.5;
        for (const o of [-5, 0, 5]) { ctx.beginPath(); ctx.moveTo(o - 2, -5); ctx.lineTo(o + 2, 5); ctx.stroke(); }
      }
    } else if (kind === 'lettuce') {
      if (state === 'chopped') {
        ctx.fillStyle = '#9be36a'; ctx.lineWidth = 1.5;
        for (const [px, py, a] of [[-6, -4, 0.3], [5, -5, -0.5], [0, 2, 0.9], [-7, 5, -0.2], [7, 5, 0.5]]) {
          ctx.save(); ctx.translate(px, py); ctx.rotate(a);
          ctx.fillRect(-4, -2.5, 8, 5); ctx.strokeRect(-4, -2.5, 8, 5);
          ctx.restore();
        }
      } else {
        ctx.fillStyle = '#5fc33b';
        ctx.beginPath();
        for (let i = 0; i <= 16; i++) {
          const a = (i / 16) * TAU, r = 11 + (i % 2 ? 2 : -1);
          ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = '#2f7d1d'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(0, 0, 5, 0, TAU); ctx.stroke();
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
    ctx.restore();
  }

  function drawItem(ctx, item, x, y, s) {
    s = s || 1;
    if (item.k !== 'plate') { drawIngredient(ctx, item.k, item.s, x, y, s); return; }
    const done = S.recipeFor(item.c);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.beginPath(); ctx.arc(0, 0, 17, 0, TAU);
    ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.lineWidth = done ? 3.5 : 2; ctx.strokeStyle = done ? '#f59f00' : INK; ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 12, 0, TAU);
    ctx.lineWidth = 1; ctx.strokeStyle = '#c8d3db'; ctx.stroke();
    const spots = [[-6, -5], [6, -5], [0, 6]];
    item.c.forEach((k, i) => drawIngredient(ctx, k, S.INGREDIENTS[k].prep, spots[i][0], spots[i][1], 0.55));
    ctx.restore();
  }

  // ------------------------------------------------------------ world

  function drawSea(ctx, st, dt, now) {
    const g = ctx.createLinearGradient(0, 0, 0, WORLD.h);
    g.addColorStop(0, '#39b3e6');
    g.addColorStop(1, '#1b86c4');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, WORLD.w, WORLD.h);
    seaScroll += dt * (20 + 110 * (st.phase === 'sailing' ? st.speed : 0));
    ctx.strokeStyle = '#ffffff55';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    for (let i = 0; i < 26; i++) {
      const y = 20 + ((i * 97) % WORLD.h);
      const x = WORLD.w + 60 - ((seaScroll * (0.6 + (i % 4) * 0.2) + i * 173) % (WORLD.w + 120));
      const bob = Math.sin(now / 600 + i) * 3;
      ctx.beginPath();
      ctx.moveTo(x, y + bob);
      ctx.quadraticCurveTo(x + 10, y - 6 + bob, x + 20, y + bob);
      ctx.quadraticCurveTo(x + 30, y + 6 + bob, x + 40, y + bob);
      ctx.stroke();
    }
    // rocks loom on the side the ship is drifting toward
    if (st.phase === 'sailing' && Math.abs(st.offCourse) > 0.6) {
      const near = (Math.abs(st.offCourse) - 0.6) / 0.4;
      const top = st.offCourse < 0;
      ctx.fillStyle = '#5c6770';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      for (let i = 0; i < 5; i++) {
        const x = 110 + i * 190 + Math.sin(i * 7) * 40;
        const base = top ? -50 + near * 130 : WORLD.h + 50 - near * 80;
        const h = 60 + (i % 3) * 18;
        ctx.beginPath();
        ctx.moveTo(x - 46, base);
        ctx.lineTo(x - 12, base + (top ? h : -h) * 0.9);
        ctx.lineTo(x + 8, base + (top ? h : -h) * 0.6);
        ctx.lineTo(x + 30, base + (top ? h : -h));
        ctx.lineTo(x + 52, base);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
      }
    }
  }

  // The island slides in from the right as the ship arrives and sits under the delivery mat.
  function drawIsland(ctx, st) {
    const t = st.phase === 'docked' ? 1 : Math.max(0, (st.progress - 0.72) / 0.28);
    if (t <= 0) return;
    const ease = 1 - Math.pow(1 - t, 2);
    const cx = 1350 - ease * 655, cy = 668;
    ctx.fillStyle = '#f7dc8b';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(cx, cy, 250, 82, 0, 0, TAU); ctx.fill(); ctx.stroke();
    // palm tree
    const px = cx + 150, py = cy - 55;
    ctx.strokeStyle = '#7a4a1c'; ctx.lineWidth = 8; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(px, py + 30); ctx.quadraticCurveTo(px - 8, py, px + 4, py - 30); ctx.stroke();
    ctx.fillStyle = '#3fae49'; ctx.strokeStyle = INK; ctx.lineWidth = 2;
    for (const a of [-2.6, -1.9, -1.2, -0.5, 0.3, 3.4]) {
      ctx.beginPath(); ctx.ellipse(px + 4 + Math.cos(a) * 18, py - 30 + Math.sin(a) * 12, 20, 7, a, 0, TAU); ctx.fill(); ctx.stroke();
    }
    // sign
    ctx.fillStyle = '#fff8e7'; ctx.strokeStyle = INK; ctx.lineWidth = 2;
    rr(ctx, cx - 190, cy - 62, 120, 24, 6); ctx.fill(); ctx.stroke();
    text(ctx, S.ISLANDS[st.leg].name, cx - 130, cy - 50, 13, INK);
    // pier + waiting customers once docked
    if (st.phase === 'docked') {
      ctx.fillStyle = '#b98550'; ctx.strokeStyle = INK; ctx.lineWidth = 3;
      ctx.fillRect(672, 548, 46, 48); ctx.strokeRect(672, 548, 46, 48);
      const colors = ['#f783ac', '#63e6be', '#ffa94d', '#91a7ff', '#ffe066', '#c0eb75'];
      st.orders.forEach((o, i) => {
        const x = cx - 40 + i * 30, y = cy - 48 + (i % 2) * 8;
        const angry = o.t / o.max < 0.3;
        ctx.fillStyle = colors[o.id % colors.length]; ctx.strokeStyle = INK; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, 10, 0, TAU); ctx.fill(); ctx.stroke();
        ctx.fillStyle = INK;
        ctx.beginPath(); ctx.arc(x - 3, y - 2, 1.5, 0, TAU); ctx.arc(x + 3, y - 2, 1.5, 0, TAU); ctx.fill();
        ctx.beginPath();
        if (angry) ctx.arc(x, y + 6, 3, Math.PI, 0); else ctx.arc(x, y + 2, 3, 0, Math.PI);
        ctx.lineWidth = 1.5; ctx.stroke();
      });
    }
  }

  function drawShip(ctx) {
    // hull
    ctx.fillStyle = '#8a5a34';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(140, 126);
    ctx.lineTo(820, 126);
    ctx.quadraticCurveTo(900, 200, 922, 340);
    ctx.quadraticCurveTo(900, 480, 820, 554);
    ctx.lineTo(140, 554);
    ctx.quadraticCurveTo(108, 340, 140, 126);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    // bow deck
    ctx.fillStyle = '#c99a62';
    ctx.beginPath();
    ctx.moveTo(810, 150); ctx.quadraticCurveTo(880, 220, 896, 340); ctx.quadraticCurveTo(880, 460, 810, 530);
    ctx.closePath(); ctx.fill(); ctx.lineWidth = 2; ctx.stroke();
    // little flag at the bow
    ctx.fillStyle = '#ff6b6b';
    ctx.beginPath(); ctx.moveTo(862, 340); ctx.lineTo(838, 328); ctx.lineTo(838, 352); ctx.closePath(); ctx.fill(); ctx.stroke();
    // main deck planks
    ctx.fillStyle = '#e3b57c';
    ctx.fillRect(DECK.x, DECK.y, DECK.w, DECK.h);
    ctx.strokeStyle = '#c4935a';
    ctx.lineWidth = 1.5;
    for (let y = DECK.y + 38; y < DECK.y + DECK.h; y += 38) {
      ctx.beginPath(); ctx.moveTo(DECK.x, y); ctx.lineTo(DECK.x + DECK.w, y); ctx.stroke();
    }
    for (let i = 0; i < 40; i++) {
      const row = i % 10, x = DECK.x + 30 + ((i * 137) % (DECK.w - 40));
      ctx.beginPath(); ctx.moveTo(x, DECK.y + row * 38); ctx.lineTo(x, DECK.y + row * 38 + 38); ctx.stroke();
    }
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.strokeRect(DECK.x, DECK.y, DECK.w, DECK.h);
  }

  const LABELS = { board: 'CHOP', grill: 'GRILL', plate: 'PLATE', trash: 'BIN', wheel: 'HELM', delivery: 'DELIVER' };

  function drawStation(ctx, def, data, st, now, highlight) {
    const { x, y, w, h } = def;
    const cx = x + w / 2, cy = y + h / 2;
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    if (def.type === 'crate') {
      ctx.fillStyle = '#b07a43';
      rr(ctx, x, y, w, h, 6); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#8a5a2c'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x + 4, y + 14); ctx.lineTo(x + w - 4, y + 14); ctx.moveTo(x + 4, y + h - 14); ctx.lineTo(x + w - 4, y + h - 14); ctx.stroke();
      ctx.fillStyle = '#fff8e7';
      ctx.beginPath(); ctx.arc(cx, cy - 3, 17, 0, TAU); ctx.fill();
      drawIngredient(ctx, def.gives, 'raw', cx, cy - 3, 1);
      text(ctx, S.INGREDIENTS[def.gives].label.toUpperCase(), cx, y + h - 7, 9, '#fff8e7');
    } else if (def.type === 'trash') {
      ctx.fillStyle = '#868e96';
      ctx.beginPath(); ctx.arc(cx, cy, 24, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#495057';
      ctx.beginPath(); ctx.arc(cx, cy, 15, 0, TAU); ctx.fill(); ctx.stroke();
      text(ctx, 'BIN', cx, cy, 10, '#fff');
    } else if (def.type === 'board') {
      ctx.fillStyle = '#adb5bd';
      rr(ctx, x, y, w, h, 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f1d9a7'; ctx.lineWidth = 2;
      rr(ctx, x + 7, y + 7, w - 14, h - 22, 5); ctx.fill(); ctx.stroke();
      // knife
      ctx.fillStyle = '#e9ecef'; ctx.fillRect(x + w - 15, y + 10, 5, 16); ctx.strokeRect(x + w - 15, y + 10, 5, 16);
      ctx.fillStyle = INK; ctx.fillRect(x + w - 15, y + 26, 5, 8);
      text(ctx, LABELS.board, cx, y + h - 8, 9, INK);
      if (data) {
        drawItem(ctx, data.item, cx - 4, cy - 7, 1);
        if (data.item.s === 'raw') bar(ctx, x + 4, y - 12, w - 8, 8, data.p || 0, '#51cf66');
      }
    } else if (def.type === 'grill') {
      ctx.fillStyle = '#343a40';
      rr(ctx, x, y, w, h, 6); ctx.fill(); ctx.stroke();
      const hot = data ? 0.6 + 0.4 * Math.sin(now / 120) : 0.25;
      ctx.fillStyle = `rgba(255, 107, 53, ${hot})`;
      rr(ctx, x + 6, y + 6, w - 12, h - 20, 4); ctx.fill();
      ctx.strokeStyle = '#111'; ctx.lineWidth = 2;
      for (let gx = x + 12; gx < x + w - 8; gx += 8) { ctx.beginPath(); ctx.moveTo(gx, y + 6); ctx.lineTo(gx, y + h - 14); ctx.stroke(); }
      text(ctx, LABELS.grill, cx, y + h - 8, 9, '#ffd8a8');
      if (data) {
        drawItem(ctx, data.item, cx, cy - 6, 1);
        if (data.item.s === 'raw') bar(ctx, x + 4, y - 12, w - 8, 8, data.p, '#51cf66');
        else if (data.item.s === 'cooked') {
          const flash = data.burn > 0.5 && Math.sin(now / 90) > 0;
          bar(ctx, x + 4, y - 12, w - 8, 8, data.burn, flash ? '#fff' : '#fa5252');
          text(ctx, 'DONE!', cx, y - 22, 11, '#fff', 'center', INK);
        }
        if (data.item.s === 'burnt' || data.burn > 0.5) {
          for (let i = 0; i < 3; i++) {
            const k = ((now / 700 + i / 3) % 1);
            ctx.fillStyle = `rgba(60,60,60,${0.5 * (1 - k)})`;
            ctx.beginPath(); ctx.arc(cx + Math.sin(i * 2 + now / 300) * 8, cy - 10 - k * 34, 6 + k * 7, 0, TAU); ctx.fill();
          }
        }
      }
    } else if (def.type === 'plate') {
      ctx.fillStyle = '#dee2e6';
      ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h);
      ctx.setLineDash([4, 4]); ctx.lineWidth = 2; ctx.strokeStyle = '#868e96';
      ctx.beginPath(); ctx.arc(cx, cy, 19, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
      if (data) {
        drawItem(ctx, data.item, cx, cy, 1.1);
        const rid = S.recipeFor(data.item.c);
        if (rid) text(ctx, S.RECIPES[rid].name, cx, y - 8, 11, '#fff', 'center', INK);
      } else {
        text(ctx, LABELS.plate, cx, cy, 9, '#868e96');
      }
    } else if (def.type === 'delivery') {
      const open = st.phase === 'docked';
      ctx.fillStyle = open ? '#69db7c' : '#ced4da';
      rr(ctx, x, y, w, h, 6); ctx.fill(); ctx.stroke();
      ctx.save();
      rr(ctx, x, y, w, h, 6); ctx.clip();
      ctx.strokeStyle = open ? '#2f9e44' : '#adb5bd'; ctx.lineWidth = 6;
      for (let sx = x - h; sx < x + w; sx += 18) { ctx.beginPath(); ctx.moveTo(sx, y + h); ctx.lineTo(sx + h, y); ctx.stroke(); }
      ctx.restore();
      text(ctx, LABELS.delivery, cx, cy - 5, 13, '#fff', 'center', INK);
      text(ctx, open ? 'OPEN' : 'not docked', cx, cy + 11, 10, open ? '#fff' : INK, 'center', open ? INK : null);
    } else if (def.type === 'wheel') {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(st.offCourse * 1.6);
      ctx.strokeStyle = '#7a4a1c'; ctx.lineWidth = 5;
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI;
        ctx.beginPath(); ctx.moveTo(Math.cos(a) * 25, Math.sin(a) * 25); ctx.lineTo(-Math.cos(a) * 25, -Math.sin(a) * 25); ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(0, 0, 18, 0, TAU); ctx.lineWidth = 7; ctx.strokeStyle = INK; ctx.stroke();
      ctx.lineWidth = 4; ctx.strokeStyle = '#b07a43'; ctx.stroke();
      ctx.fillStyle = '#ffd43b'; ctx.beginPath(); ctx.arc(0, 0, 5, 0, TAU); ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.stroke();
      ctx.restore();
      text(ctx, LABELS.wheel, cx, y + h + 16, 10, INK);
    }
    if (highlight) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 3;
      ctx.setLineDash([7, 5]);
      ctx.lineDashOffset = -now / 40;
      rr(ctx, x - 4, y - 4, w + 8, h + 8, 9); ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  function drawPlayer(ctx, p, v, me, now) {
    const x = v.x, y = v.y;
    // shadow
    ctx.fillStyle = '#00000030';
    ctx.beginPath(); ctx.ellipse(x, y + 13, 15, 6, 0, 0, TAU); ctx.fill();
    // swat arc
    if (p.swat) {
      const a = Math.atan2(p.fy, p.fx);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(x, y, 34, a - 1.1, a + 1.1); ctx.stroke();
      ctx.strokeStyle = '#ffd43b'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, 42, a - 0.8, a + 0.8); ctx.stroke();
    }
    const bob = p.chop ? Math.sin(now / 40) * 2 : 0;
    // body
    ctx.fillStyle = p.color; ctx.strokeStyle = INK; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x, y + bob, 16, 0, TAU); ctx.fill(); ctx.stroke();
    // chef hat
    ctx.fillStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x - 6, y - 16 + bob, 6, 0, TAU); ctx.arc(x + 6, y - 16 + bob, 6, 0, TAU); ctx.arc(x, y - 19 + bob, 7, 0, TAU); ctx.fill();
    rr(ctx, x - 9, y - 16 + bob, 18, 7, 2); ctx.fill(); ctx.stroke();
    // eyes look where the player faces
    const ex = p.fx * 4, ey = p.fy * 3;
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(x - 5 + ex, y - 1 + ey + bob, 4, 0, TAU); ctx.arc(x + 5 + ex, y - 1 + ey + bob, 4, 0, TAU); ctx.fill();
    ctx.fillStyle = INK;
    ctx.beginPath(); ctx.arc(x - 5 + ex * 1.4, y - 1 + ey * 1.4 + bob, 1.8, 0, TAU); ctx.arc(x + 5 + ex * 1.4, y - 1 + ey * 1.4 + bob, 1.8, 0, TAU); ctx.fill();
    if (p.held) drawItem(ctx, p.held, x + p.fx * 20, y + 6 + p.fy * 16, 0.95);
    text(ctx, p.name, x, y + 30, 12, '#fff', 'center', INK);
    if (me) {
      ctx.fillStyle = '#fff'; ctx.strokeStyle = INK; ctx.lineWidth = 2;
      const ty = y - 36 + Math.sin(now / 250) * 2;
      ctx.beginPath(); ctx.moveTo(x, ty + 7); ctx.lineTo(x - 6, ty); ctx.lineTo(x + 6, ty); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  }

  function drawGull(ctx, g, v, now) {
    const x = v.x, y = v.y;
    const flap = Math.sin(now / 70 + g.id) * 9;
    ctx.fillStyle = '#00000025';
    ctx.beginPath(); ctx.ellipse(x + 8, y + 26, 14, 5, 0, 0, TAU); ctx.fill();
    if (g.carry) drawItem(ctx, g.carry, x, y + 14, 0.8);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = INK; ctx.lineWidth = 2.5;
    // wings
    ctx.beginPath(); ctx.moveTo(x - 6, y); ctx.quadraticCurveTo(x - 20, y - 12 - flap, x - 32, y - flap); ctx.quadraticCurveTo(x - 18, y + 2, x - 6, y + 5); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 6, y); ctx.quadraticCurveTo(x + 20, y - 12 - flap, x + 32, y - flap); ctx.quadraticCurveTo(x + 18, y + 2, x + 6, y + 5); ctx.closePath(); ctx.fill(); ctx.stroke();
    // body + head
    ctx.beginPath(); ctx.ellipse(x, y + 2, 10, 8, 0, 0, TAU); ctx.fill(); ctx.stroke();
    const dir = g.dx >= 0 ? 1 : -1;
    ctx.beginPath(); ctx.arc(x + dir * 8, y - 6, 6, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ff922b';
    ctx.beginPath(); ctx.moveTo(x + dir * 13, y - 8); ctx.lineTo(x + dir * 22, y - 5); ctx.lineTo(x + dir * 13, y - 3); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(x + dir * 9, y - 7, 1.5, 0, TAU); ctx.fill();
  }

  // ------------------------------------------------------------ HUD

  function drawOrders(ctx, st, now) {
    const W = 112, H = 74;
    const shown = st.orders.slice(0, 5);
    shown.forEach((o, i) => {
      const x = 8 + i * (W + 6), y = 8;
      const r = S.RECIPES[o.recipe];
      const frac = o.t / o.max;
      const urgent = frac < 0.25;
      const shake = urgent ? Math.sin(now / 40 + i) * 1.5 : 0;
      ctx.save();
      ctx.translate(shake, 0);
      ctx.fillStyle = urgent ? '#ffe3e3' : '#fff8e7';
      ctx.strokeStyle = INK; ctx.lineWidth = 3;
      rr(ctx, x, y, W, H, 9); ctx.fill(); ctx.stroke();
      text(ctx, r.name, x + W / 2, y + 13, r.name.length > 11 ? 11 : 13, INK);
      r.needs.forEach((k, j) => drawIngredient(ctx, k, S.INGREDIENTS[k].prep, x + 22 + j * 34, y + 38, 0.95));
      bar(ctx, x + 8, y + H - 15, W - 16, 9, frac, frac > 0.5 ? '#51cf66' : frac > 0.25 ? '#fcc419' : '#fa5252');
      ctx.restore();
    });
    if (st.orders.length > 5) text(ctx, `+${st.orders.length - 5}`, 8 + 5 * (W + 6) + 12, 44, 16, '#fff', 'center', INK);
    if (!st.orders.length) text(ctx, 'No orders yet... enjoy the breeze', 14, 30, 15, '#fff', 'left', INK);
  }

  function drawVoyagePanel(ctx, st, now) {
    const x = 612, y = 8, w = 340, h = 104;
    ctx.fillStyle = '#fff8e7ee'; ctx.strokeStyle = INK; ctx.lineWidth = 3;
    rr(ctx, x, y, w, h, 10); ctx.fill(); ctx.stroke();
    // coins
    ctx.fillStyle = '#ffd43b'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x + 20, y + 20, 10, 0, TAU); ctx.fill(); ctx.stroke();
    text(ctx, '$', x + 20, y + 21, 12, INK);
    text(ctx, String(st.coins), x + 36, y + 21, 20, INK, 'left');
    text(ctx, `served ${st.delivered}  lost ${st.failed}`, x + w - 10, y + 21, 12, INK, 'right');
    // route: three islands and a little ship
    const rx = x + 22, rw = w - 44, ry = y + 50;
    ctx.strokeStyle = '#1971c2'; ctx.lineWidth = 4; ctx.setLineDash([6, 6]);
    ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx + rw, ry); ctx.stroke();
    ctx.setLineDash([]);
    S.ISLANDS.forEach((isl, i) => {
      const ix = rx + rw * ((i + 1) / 3);
      const done = st.leg > i || (st.leg === i && st.phase === 'docked');
      ctx.fillStyle = done ? '#51cf66' : '#f7dc8b'; ctx.strokeStyle = INK; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(ix, ry, 8, 0, TAU); ctx.fill(); ctx.stroke();
    });
    const sx = rx + rw * ((st.leg + st.progress) / 3);
    ctx.fillStyle = '#8a5a34'; ctx.strokeStyle = INK; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(sx - 10, ry - 6); ctx.lineTo(sx + 5, ry - 6); ctx.lineTo(sx + 12, ry); ctx.lineTo(sx + 5, ry + 6); ctx.lineTo(sx - 10, ry + 6); ctx.closePath(); ctx.fill(); ctx.stroke();
    const dest = S.ISLANDS[st.leg].name;
    text(ctx, st.phase === 'docked' ? `Docked at ${dest}` : `Next stop: ${dest}`, x + w / 2, y + 68, 11, INK);
    // course gauge
    const gx = x + 70, gw = w - 84, gy = y + 80;
    text(ctx, 'COURSE', x + 10, gy + 6, 10, INK, 'left');
    const grad = ctx.createLinearGradient(gx, 0, gx + gw, 0);
    grad.addColorStop(0, '#fa5252'); grad.addColorStop(0.3, '#fcc419'); grad.addColorStop(0.5, '#51cf66');
    grad.addColorStop(0.7, '#fcc419'); grad.addColorStop(1, '#fa5252');
    rr(ctx, gx, gy, gw, 12, 6); ctx.fillStyle = grad; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.stroke();
    if (st.phase === 'sailing') {
      const nx = gx + gw / 2 + st.offCourse * (gw / 2 - 5);
      ctx.fillStyle = '#fff'; ctx.strokeStyle = INK; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(nx, gy + 16); ctx.lineTo(nx - 7, gy - 5); ctx.lineTo(nx + 7, gy - 5); ctx.closePath(); ctx.fill(); ctx.stroke();
    } else {
      text(ctx, 'ANCHORED', gx + gw / 2, gy + 6, 10, INK);
    }
  }

  function drawBanners(ctx, st, me, now) {
    if (st.phase === 'sailing' && st.helm === null && Math.sin(now / 200) > -0.3) {
      text(ctx, 'NOBODY IS STEERING!', 236, 296, 13, '#ffec99', 'center', INK);
    }
    if (st.phase === 'sailing' && st.rock > 0.15) {
      text(ctx, 'ROCKS AHEAD! STEER!', 480, 250, 30, '#ff6b6b', 'center', INK);
    }
    if (st.wave.s === 'warn') {
      text(ctx, 'WAVE INCOMING!', 480, 590, 26, '#fff', 'center', '#1864ab');
      // arrow showing which way everything is about to slide
      ctx.save();
      ctx.translate(480, 615);
      ctx.rotate(Math.atan2(st.wave.dy, st.wave.dx));
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#1864ab'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(18, 0); ctx.lineTo(2, -10); ctx.lineTo(2, -4); ctx.lineTo(-16, -4); ctx.lineTo(-16, 4); ctx.lineTo(2, 4); ctx.lineTo(2, 10); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    if (me && me.helm) {
      text(ctx, 'A / D to steer   -   E to let go', 480, 590, 16, '#fff', 'center', INK);
    }
  }

  function drawToasts(ctx, st, dt) {
    for (const e of st.events) {
      if (e.id <= lastEventId) continue;
      lastEventId = e.id;
      const banner = e.y === 120 && e.x === 480;
      const stack = banner ? toasts.filter((t) => t.banner).length : 0;
      toasts.push({ text: e.text, x: e.x, y: e.y + stack * 26, kind: e.kind, age: 0, banner });
    }
    for (let i = toasts.length - 1; i >= 0; i--) {
      const t = toasts[i];
      t.age += dt;
      const life = t.banner ? 2.6 : 1.5;
      if (t.age > life) { toasts.splice(i, 1); continue; }
      const color = t.kind === 'good' ? '#b2f2bb' : t.kind === 'bad' ? '#ffc9c9' : '#fff';
      ctx.globalAlpha = Math.min(1, (life - t.age) * 3);
      const size = t.banner ? (t.kind === 'big' ? 22 : 18) : 14;
      const tx = Math.max(90, Math.min(WORLD.w - 90, t.x));
      text(ctx, t.text, tx, t.y - (t.banner ? 0 : t.age * 26), size, color, 'center', INK);
      ctx.globalAlpha = 1;
    }
  }

  // ------------------------------------------------------------ frame

  function draw(ctx, st, myId, dt, now) {
    smooth(views.players, st.players, dt);
    smooth(views.floor, st.floor, dt);
    smooth(views.gulls, st.gulls, dt);

    drawSea(ctx, st, dt, now);
    drawIsland(ctx, st);

    // the whole ship rocks with the waves
    const k = st.wave.s === 'tilt' ? st.wave.k : 0;
    const a = 1 - Math.exp(-dt * 10);
    shownTilt.x += (st.wave.dx * k - shownTilt.x) * a;
    shownTilt.y += (st.wave.dy * k - shownTilt.y) * a;
    const idle = Math.sin(now / 900) * 0.004;
    ctx.save();
    ctx.translate(480 + shownTilt.x * 12, 340 + shownTilt.y * 12 + Math.sin(now / 700) * 1.5);
    ctx.rotate(shownTilt.x * 0.03 + idle);
    ctx.translate(-480, -340);

    drawShip(ctx);
    const me = st.players.find((p) => p.id === myId);
    const target = me && !me.helm ? S.findStation(me.x, me.y) : null;
    const byId = {};
    for (const s of st.stations) byId[s.id] = s;
    for (const def of S.STATIONS) drawStation(ctx, def, byId[def.id], st, now, target && target.id === def.id);
    for (const f of st.floor) {
      const v = views.floor.get(f.id);
      ctx.fillStyle = '#00000025';
      ctx.beginPath(); ctx.ellipse(v.x, v.y + 9, 12, 4, 0, 0, TAU); ctx.fill();
      drawItem(ctx, f.item, v.x, v.y, 0.95);
    }
    const sorted = st.players.slice().sort((p, q) => p.y - q.y);
    for (const p of sorted) drawPlayer(ctx, p, views.players.get(p.id), p.id === myId, now);
    ctx.restore();

    for (const g of st.gulls) drawGull(ctx, g, views.gulls.get(g.id), now);

    drawOrders(ctx, st, now);
    drawVoyagePanel(ctx, st, now);
    drawBanners(ctx, st, me, now);
    drawToasts(ctx, st, dt);
  }

  window.Render = { draw, reset };
})();
