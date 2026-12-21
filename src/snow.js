/* =========================================================
   Snow canvas + deterministic stars
   Lightweight, DPR-aware, pauses off-screen and in hidden tabs,
   and falls back to a single static frame with reduced motion.
   ========================================================= */

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function scatterStars(container, { count = 44, seed = 7 } = {}) {
  if (!container) return;
  const rand = mulberry32(seed);
  const frag = document.createDocumentFragment();
  for (let i = 0; i < count; i += 1) {
    const star = document.createElement('i');
    const x = rand() * 100;
    const y = Math.pow(rand(), 1.15) * 92;
    const big = rand() > 0.86;
    const size = big ? 2.2 + rand() * 0.9 : 0.9 + rand() * 1.1;
    const opacity = 0.22 + rand() * 0.6;
    star.style.setProperty('--x', `${x.toFixed(2)}%`);
    star.style.setProperty('--y', `${y.toFixed(2)}%`);
    star.style.setProperty('--s', `${size.toFixed(2)}px`);
    star.style.setProperty('--o', opacity.toFixed(2));
    star.style.setProperty('--dur', `${(3.4 + rand() * 4.6).toFixed(2)}s`);
    star.style.setProperty('--delay', `${(-rand() * 7).toFixed(2)}s`);
    frag.appendChild(star);
  }
  container.replaceChildren(frag);
}

function makeSprite(size = 48) {
  const sprite = document.createElement('canvas');
  sprite.width = size;
  sprite.height = size;
  const g = sprite.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.32, 'rgba(244, 250, 255, 0.92)');
  grad.addColorStop(0.68, 'rgba(222, 238, 252, 0.36)');
  grad.addColorStop(1, 'rgba(214, 232, 250, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return sprite;
}

export class SnowField {
  constructor(canvas, { count = 70, seed = 1, speed = 1 } = {}) {
    if (!canvas) return;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.count = count;
    this.seed = seed;
    this.speed = speed;
    this.sprite = makeSprite();
    this.flakes = [];
    this.w = 0;
    this.h = 0;
    this.dpr = 1;
    this.time = 0;
    this.last = 0;
    this.raf = 0;
    this.inView = true;
    this.reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.reduced = this.reducedQuery.matches;

    this.tick = this.tick.bind(this);
    this.onResize = this.debounce(() => {
      this.measure(true);
      this.draw();
      this.schedule();
    }, 160);
    this.onMotionChange = () => {
      this.reduced = this.reducedQuery.matches;
      this.time = 0;
      if (this.reduced) {
        this.cancel();
        this.draw();
      } else {
        this.schedule();
      }
    };
    this.onVisibility = () => this.schedule();

    this.measure(true);
    this.draw();

    window.addEventListener('resize', this.onResize, { passive: true });
    if (this.reducedQuery.addEventListener) {
      this.reducedQuery.addEventListener('change', this.onMotionChange);
    }
    document.addEventListener('visibilitychange', this.onVisibility);

    if ('IntersectionObserver' in window) {
      this.observer = new IntersectionObserver((entries) => {
        this.inView = entries[0].isIntersecting;
        this.schedule();
      }, { rootMargin: '80px 0px', threshold: 0.01 });
      this.observer.observe(canvas);
    }
    this.schedule();
  }

  debounce(fn, wait) {
    let id = 0;
    return (...args) => {
      clearTimeout(id);
      id = setTimeout(() => fn(...args), wait);
    };
  }

  measure(rebuild = false) {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);
    if (!w || !h) {
      this.w = 0;
      this.h = 0;
      return;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (rebuild || w !== this.w || h !== this.h || dpr !== this.dpr) {
      this.w = w;
      this.h = h;
      this.dpr = dpr;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (rebuild || !this.flakes.length) this.buildFlakes();
    }
  }

  buildFlakes() {
    const rand = mulberry32(this.seed);
    const density = Math.min(1, Math.max(0.5, this.w / 1280));
    const total = Math.round(this.count * density);
    const flakes = [];
    for (let i = 0; i < total; i += 1) {
      // Bias toward small, distant flakes, with a few soft close ones.
      const depth = Math.pow(rand(), 1.7);
      const r = 0.65 + depth * 2.75;
      flakes.push({
        x: rand() * this.w,
        y: rand() * this.h,
        r,
        vy: (8 + r * 8.5 + rand() * 9) * this.speed,
        vx: (-4 + rand() * 8) * this.speed,
        swing: (5 + rand() * 17) * (0.45 + depth * 0.7),
        swingSpeed: 0.00035 + rand() * 0.00085,
        phase: rand() * Math.PI * 2,
        alpha: 0.22 + rand() * 0.46 + depth * 0.16,
      });
    }
    this.flakes = flakes;
  }

  drawFlake(f, t) {
    const ctx = this.ctx;
    const drift = t ? Math.sin(t * f.swingSpeed + f.phase) * f.swing * 0.45 : 0;
    const twinkle = t ? 0.86 + 0.14 * Math.sin(t * f.swingSpeed * 2.2 + f.phase) : 1;
    const size = f.r * 4.8;
    ctx.globalAlpha = Math.min(1, f.alpha * twinkle);
    ctx.drawImage(this.sprite, f.x + drift - size / 2, f.y - size / 2, size, size);
  }

  draw() {
    if (!this.w || !this.h) return;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.w, this.h);
    for (const f of this.flakes) this.drawFlake(f, this.time);
    ctx.globalAlpha = 1;
  }

  tick(now) {
    this.raf = 0;
    if (!this.last) this.last = now;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.time += dt * 1000;
    const w = this.w;
    const h = this.h;
    if (!w || !h) return;
    const t = this.time;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, w, h);
    for (const f of this.flakes) {
      f.y += f.vy * dt;
      f.x += (f.vx + Math.sin(t * f.swingSpeed + f.phase) * f.swing) * dt;
      if (f.y > h + 12) {
        f.y = -12;
        f.x = Math.random() * w;
      }
      if (f.x < -14) f.x = w + 12;
      else if (f.x > w + 14) f.x = -12;
      this.drawFlake(f, t);
    }
    ctx.globalAlpha = 1;
    if (this.shouldRun()) this.raf = requestAnimationFrame(this.tick);
    else this.last = 0;
  }

  shouldRun() {
    return !this.reduced && this.inView && !document.hidden;
  }

  schedule() {
    if (this.reduced) {
      this.cancel();
      this.draw();
      return;
    }
    if (this.shouldRun()) {
      if (!this.raf) {
        this.last = 0;
        this.raf = requestAnimationFrame(this.tick);
      }
    } else {
      this.cancel();
    }
  }

  cancel() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.last = 0;
  }
}
