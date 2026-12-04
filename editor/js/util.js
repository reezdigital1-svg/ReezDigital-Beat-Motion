'use strict';

const Util = {
  uid() {
    return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  },

  clamp(v, a, b) {
    return Math.min(b, Math.max(a, v));
  },

  lerp(a, b, t) {
    return a + (b - a) * t;
  },

  round(v, p = 6) {
    const m = Math.pow(10, p);
    return Math.round(v * m) / m;
  },

  snap(v, step) {
    if (!step) return v;
    return Math.round(v / step) * step;
  },

  fmtTime(t, fps) {
    const total = Math.max(0, t);
    const m = Math.floor(total / 60);
    const s = Math.floor(total % 60);
    const f = Math.round((total - Math.floor(total)) * fps);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(f).padStart(2, '0')}`;
  },

  download(blob, filename) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 1000);
  },

  escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[c]);
  },

  deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }
};

const EASES = {
  linear: t => t,
  easeIn: t => t * t,
  easeOut: t => 1 - (1 - t) * (1 - t),
  easeInOut: t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  cubicIn: t => t * t * t,
  cubicOut: t => 1 - Math.pow(1 - t, 3),
  cubicInOut: t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  expoOut: t => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  expoIn: t => (t <= 0 ? 0 : Math.pow(2, 10 * t - 10)),
  expoInOut: t => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return t < 0.5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2;
  },
  backOut: t => {
    const c = 1.70158 * 1.525;
    return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
  },
  backIn: t => {
    const c = 1.70158 * 1.525;
    return (c + 1) * t * t * t - c * t * t;
  },
  backInOut: t => {
    const c = 1.70158 * 1.525;
    return t < 0.5
      ? (Math.pow(2 * t, 2) * ((c + 1) * 2 * t - c)) / 2
      : (Math.pow(2 * t - 2, 2) * ((c + 1) * (2 * t - 2) + c) + 2) / 2;
  },
  elasticOut: t => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    const c = (2 * Math.PI) / 3;
    return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c) + 1;
  },
  bounceOut: t => {
    const n = 7.5625, d = 2.75;
    if (t < 1 / d) return n * t * t;
    if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
    if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
    return n * (t -= 2.625 / d) * t + 0.984375;
  },
  spring: t => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return 1 - Math.cos(t * Math.PI * 2.5) * Math.exp(-t * 5.5);
  }
};

const EASE_LIST = Object.keys(EASES);

function cubicBezier(p1x, p1y, p2x, p2y) {
  const cx = 3 * p1x, bx = 3 * (p2x - p1x) - cx, ax = 1 - cx - bx;
  const cy = 3 * p1y, by = 3 * (p2y - p1y) - cy, ay = 1 - cy - by;
  const sampleX = t => ((ax * t + bx) * t + cx) * t;
  const sampleY = t => ((ay * t + by) * t + cy) * t;
  const sampleDX = t => (3 * ax * t + 2 * bx) * t + cx;
  const solveX = x => {
    let t = x;
    for (let i = 0; i < 8; i++) {
      const dx = sampleX(t) - x;
      if (Math.abs(dx) < 1e-6) return t;
      const d = sampleDX(t);
      if (Math.abs(d) < 1e-6) break;
      t -= dx / d;
    }
    let lo = 0, hi = 1;
    t = x;
    for (let i = 0; i < 20; i++) {
      const v = sampleX(t);
      if (Math.abs(v - x) < 1e-6) break;
      if (v < x) lo = t; else hi = t;
      t = (lo + hi) / 2;
    }
    return t;
  };
  return x => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    return sampleY(solveX(x));
  };
}

function evalEase(kf, t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const e = kf.ease || 'easeOut';
  if (e === 'cubic') {
    const p = kf.p || [0.42, 0, 0.58, 1];
    return cubicBezier(p[0], p[1], p[2], p[3])(t);
  }
  return (EASES[e] || EASES.easeOut)(t);
}

function sampleCurve(fn, n = 60) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    pts.push([i / n, fn(i / n)]);
  }
  return pts;
}

const EASE_PRESETS = {
  linear: null,
  easeIn: null,
  easeOut: null,
  easeInOut: null,
  cubicIn: null,
  cubicOut: null,
  cubicInOut: null,
  expoIn: null,
  expoOut: null,
  expoInOut: null,
  backIn: null,
  backOut: null,
  backInOut: null,
  elasticOut: null,
  bounceOut: null,
  spring: null
};
