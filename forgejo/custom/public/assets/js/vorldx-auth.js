/*
 * VorldX Human Touch: the interactive backdrop of the signed-out pages
 * (custom/vorldx_auth_backdrop.tmpl). A network of linked nodes, like the
 * people and projects the portal connects, drifts behind the sign-in card:
 *   - the pointer joins the network and gently parts the nodes around it,
 *     and moves the spotlight, the grid and the aurora (CSS variables);
 *   - a click or tap on the background sends out a ripple of sparks;
 *   - typing in the form gives off a few sparks along the card's edge
 *     (only that a key was pressed is used, never which key).
 * Decorative only. With prefers-reduced-motion it draws one still frame.
 */
(() => {
  'use strict';

  const backdrop = document.querySelector('.vx-auth-backdrop');
  const canvas = backdrop && backdrop.querySelector('.vx-auth-canvas');
  const ctx = canvas && canvas.getContext('2d');
  if (!ctx) return;

  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const css = getComputedStyle(document.documentElement);
  const token = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
  const COLORS = [
    token('--vx-accent', '#46ADA3'),
    token('--vx-primary', '#2B7CAB'),
    token('--vx-secondary', '#90691C'),
  ];
  const LINE = token('--vx-primary', '#2B7CAB');
  const LINK_DISTANCE = 140;
  const POINTER_REACH = 180;

  let width = 0;
  let height = 0;
  let nodes = [];
  const sparks = [];
  const ripples = [];
  const pointer = { x: -9999, y: -9999, active: false };

  const random = (min, max) => min + Math.random() * (max - min);

  function makeNode() {
    return {
      x: random(0, width),
      y: random(0, height),
      vx: random(-0.25, 0.25),
      vy: random(-0.25, 0.25),
      r: random(1.4, 2.8),
      color: COLORS[Math.floor(random(0, COLORS.length))],
    };
  }

  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    // About one node per 16,000 px², fewer on phones, never a crowd.
    const count = Math.max(28, Math.min(90, Math.round((width * height) / 16000)));
    while (nodes.length < count) nodes.push(makeNode());
    nodes = nodes.slice(0, count);
    if (still) draw();
  }

  function burst(x, y, amount) {
    ripples.push({ x, y, r: 0, life: 1 });
    for (let i = 0; i < amount; i += 1) {
      const angle = random(0, Math.PI * 2);
      const speed = random(1.2, 3.6);
      sparks.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 1,
        color: COLORS[i % COLORS.length],
      });
    }
    // The wave pushes nearby nodes outwards.
    for (const n of nodes) {
      const dx = n.x - x;
      const dy = n.y - y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < 220) {
        n.vx += (dx / d) * 1.6;
        n.vy += (dy / d) * 1.6;
      }
    }
  }

  function step() {
    for (const n of nodes) {
      if (pointer.active) {
        const dx = n.x - pointer.x;
        const dy = n.y - pointer.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < POINTER_REACH) {
          const push = (1 - d / POINTER_REACH) * 0.35;
          n.vx += (dx / d) * push;
          n.vy += (dy / d) * push;
        }
      }
      // Ease back towards a gentle drift.
      n.vx = n.vx * 0.96 + random(-0.02, 0.02);
      n.vy = n.vy * 0.96 + random(-0.02, 0.02);
      const speed = Math.hypot(n.vx, n.vy);
      if (speed < 0.12) {
        n.vx *= 1.2;
        n.vy *= 1.2;
      }
      n.x += n.vx;
      n.y += n.vy;
      if (n.x < -20) n.x = width + 20;
      if (n.x > width + 20) n.x = -20;
      if (n.y < -20) n.y = height + 20;
      if (n.y > height + 20) n.y = -20;
    }
    for (const s of sparks) {
      s.x += s.vx;
      s.y += s.vy;
      s.vx *= 0.95;
      s.vy *= 0.95;
      s.life -= 0.022;
    }
    for (const r of ripples) {
      r.r += 5;
      r.life -= 0.025;
    }
    while (sparks.length && sparks[0].life <= 0) sparks.shift();
    while (ripples.length && ripples[0].life <= 0) ripples.shift();
  }

  function line(ax, ay, bx, by, alpha) {
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
  }

  function draw() {
    ctx.clearRect(0, 0, width, height);
    ctx.lineWidth = 1;
    ctx.strokeStyle = LINE;
    for (let i = 0; i < nodes.length; i += 1) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j += 1) {
        const b = nodes[j];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < LINK_DISTANCE) line(a.x, a.y, b.x, b.y, (1 - d / LINK_DISTANCE) * 0.3);
      }
      if (pointer.active) {
        const d = Math.hypot(a.x - pointer.x, a.y - pointer.y);
        if (d < POINTER_REACH * 1.2) {
          line(a.x, a.y, pointer.x, pointer.y, (1 - d / (POINTER_REACH * 1.2)) * 0.6);
        }
      }
    }
    for (const n of nodes) {
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = n.color;
      ctx.beginPath();
      ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const r of ripples) {
      ctx.globalAlpha = Math.max(r.life, 0) * 0.5;
      ctx.strokeStyle = COLORS[0];
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (const s of sparks) {
      ctx.globalAlpha = Math.max(s.life, 0);
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function frame() {
    step();
    draw();
    window.requestAnimationFrame(frame);
  }

  // Pointer -> CSS variables for the spotlight, grid and aurora (once per frame).
  let pending = false;
  function track(event) {
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.active = true;
    if (pending) return;
    pending = true;
    window.requestAnimationFrame(() => {
      pending = false;
      backdrop.style.setProperty('--mx', `${pointer.x}px`);
      backdrop.style.setProperty('--my', `${pointer.y}px`);
      backdrop.style.setProperty('--px', ((pointer.x / width) * 2 - 1).toFixed(3));
      backdrop.style.setProperty('--py', ((pointer.y / height) * 2 - 1).toFixed(3));
    });
  }

  const card = document.querySelector('.page-content.signin .column, .vx-portal-card');

  resize();
  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(resize, 150);
  });
  if (still) return;

  window.addEventListener('pointermove', track, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => {
    pointer.active = false;
  });
  // A click on the background (not on the card, a link or a control) makes a ripple.
  document.addEventListener('pointerdown', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest('a, button, input, label, select, textarea, #navbar, .page-footer')) return;
    if (card && card.contains(target)) return;
    burst(event.clientX, event.clientY, 14);
  });
  // Typing sends a couple of sparks from a random point on the card's edge.
  if (card) {
    card.addEventListener('keydown', (event) => {
      if (!(event.target instanceof HTMLInputElement)) return;
      const box = card.getBoundingClientRect();
      const onSide = Math.random() < 0.5;
      const x = onSide ? (Math.random() < 0.5 ? box.left : box.right) : random(box.left, box.right);
      const y = onSide ? random(box.top, box.bottom) : Math.random() < 0.5 ? box.top : box.bottom;
      for (let i = 0; i < 3; i += 1) {
        const angle = random(0, Math.PI * 2);
        sparks.push({
          x,
          y,
          vx: Math.cos(angle) * 1.6,
          vy: Math.sin(angle) * 1.6,
          life: 1,
          color: COLORS[i],
        });
      }
    });
  }
  window.requestAnimationFrame(frame);
})();
