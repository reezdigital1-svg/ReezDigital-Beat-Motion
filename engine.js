/* beat-motion engine: every function is a pure function of time.
 * No timers, no CSS animations, no state carried between frames.
 * Load with <script src="engine.js"></script>, then call BM.run(draw).
 */
const BM = (() => {
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const seg = (t, start, dur) => clamp((t - start) / dur); // 0..1 progress of a time segment

  /* Exponential easing: fast start, long soft landing. Use for most moves. */
  const expOut = x => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));
  const expIn = x => (x <= 0 ? 0 : Math.pow(2, 10 * (x - 1)));
  const expInOut = x => (x <= 0 ? 0 : x >= 1 ? 1 : x < 0.5 ? Math.pow(2, 20 * x - 10) / 2 : (2 - Math.pow(2, -20 * x + 10)) / 2);

  /* Critically damped spring: snaps into place with NO overshoot (bouncy easing is banned).
   * t = seconds since the move was triggered. rate 8 = slow, 14 = default, 30 = snappy. */
  const spring = (t, rate = 14) => (t <= 0 ? 0 : 1 - (1 + rate * t) * Math.exp(-rate * t));
  const springVel = (t, rate = 14) => (t <= 0 ? 0 : rate * rate * t * Math.exp(-rate * t)); // d/dt of spring

  /* Beat grid. Schedule everything in beats or bars, never raw seconds. */
  const clock = (bpm = 120) => {
    const beat = 60 / bpm, bar = beat * 4;
    return { bpm, beat, bar, b: n => n * beat, bars: n => n * bar };
  };

  /* Directional blur on top of the subframe blend (use only on very fast moves).
   * blur(el, sx, sy): Gaussian blur of sx px horizontally and sy px vertically. */
  const _filters = new WeakMap();
  let _fid = 0;
  const blur = (el, sx, sy) => {
    let f = _filters.get(el);
    if (!f) {
      const ns = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('width', '0'); svg.setAttribute('height', '0'); svg.style.position = 'absolute';
      const fl = document.createElementNS(ns, 'filter');
      const id = 'bmblur' + (_fid++);
      fl.setAttribute('id', id);
      fl.setAttribute('x', '-50%'); fl.setAttribute('y', '-50%'); fl.setAttribute('width', '200%'); fl.setAttribute('height', '200%');
      const g = document.createElementNS(ns, 'feGaussianBlur');
      fl.appendChild(g); svg.appendChild(fl); document.body.appendChild(svg);
      f = { g, id }; _filters.set(el, f);
    }
    if (sx < 0.3 && sy < 0.3) { el.style.filter = 'none'; return; }
    f.g.setAttribute('stdDeviation', sx.toFixed(2) + ' ' + sy.toFixed(2));
    el.style.filter = 'url(#' + f.id + ')';
  };

  /* Format a number as dollars. */
  const money = (n, dec = 2) => '$' + n.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });

  /* Wire up window.seek(t) and signal the renderer when fonts are loaded. */
  const run = (draw, fonts = ['800 40px Inter', '600 20px Inter', '400 20px Inter']) => {
    window.seek = t => draw(t);
    Promise.all(fonts.map(f => document.fonts.load(f))).then(() => document.fonts.ready).then(() => {
      draw(0); window.__ready = true;
    });
  };

  return { clamp, lerp, seg, expOut, expIn, expInOut, spring, springVel, clock, blur, money, run };
})();
