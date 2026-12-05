'use strict';

const LayersPanel = {
  el: null,

  init(el) {
    this.el = el;
    Store.on('change', () => this.render());
    this.render();
  },

  render() {
    const project = Store.project;
    if (!project || !this.el) return;
    const ordered = project.layers.slice().reverse();
    this.el.querySelector('#layers-list').innerHTML = ordered.map((layer, ri) => {
      const i = project.layers.length - 1 - ri;
      const sel = layer.id === Store.selection.layerId;
      return `
        <div class="layer-item ${sel ? 'selected' : ''}" data-id="${layer.id}">
          <button class="li-vis ${layer.visible ? '' : 'off'}" data-act="vis" title="Toggle visibility">${layer.visible ? '◉' : '◌'}</button>
          <span class="li-icon">${this.icon(layer.type)}</span>
          <input class="li-name" data-act="name" value="${Util.escapeHtml(layer.name)}" spellcheck="false"/>
          <button class="li-btn" data-act="up" title="Move up">▲</button>
          <button class="li-btn" data-act="down" title="Move down">▼</button>
          <button class="li-btn" data-act="dup" title="Duplicate">⧉</button>
          <button class="li-btn danger" data-act="del" title="Delete">✕</button>
        </div>`;
    }).join('') || '<div class="empty-hint">No layers yet — add one above</div>';
    this.wire();
  },

  icon(type) {
    return { rect: '▭', ellipse: '◯', triangle: '△', star: '★', text: 'T', image: '🖼' }[type] || '▭';
  },

  wire() {
    this.el.querySelectorAll('.layer-item').forEach(item => {
      const id = item.dataset.id;
      item.addEventListener('click', e => {
        if (e.target.closest('button, input')) return;
        Store.selection.layerId = id;
        Store.selection.kf = null;
        Store.emit('change', 'select');
      });
      item.querySelectorAll('button[data-act]').forEach(btn => {
        btn.addEventListener('click', e => {
          e.stopPropagation();
          this.action(btn.dataset.act, id);
        });
      });
      const name = item.querySelector('.li-name');
      name.addEventListener('change', () => {
        const layer = Store.layer(id);
        if (!layer) return;
        Store.pushUndo('rename layer');
        layer.name = name.value || layer.name;
        Store.emit('change', 'layers');
      });
    });
  },

  action(act, id) {
    const project = Store.project;
    const idx = project.layers.findIndex(l => l.id === id);
    if (idx < 0) return;
    const layer = project.layers[idx];
    if (act === 'vis') {
      layer.visible = !layer.visible;
      Store.emit('change', 'layers');
    } else if (act === 'up' && idx < project.layers.length - 1) {
      Store.pushUndo('reorder');
      [project.layers[idx], project.layers[idx + 1]] = [project.layers[idx + 1], project.layers[idx]];
      Store.emit('change', 'layers');
    } else if (act === 'down' && idx > 0) {
      Store.pushUndo('reorder');
      [project.layers[idx], project.layers[idx - 1]] = [project.layers[idx - 1], project.layers[idx]];
      Store.emit('change', 'layers');
    } else if (act === 'dup') {
      Store.pushUndo('duplicate layer');
      const copy = normalizeLayer(Util.deepClone(layer));
      copy.id = Util.uid();
      copy.name = layer.name + ' copy';
      project.layers.splice(idx + 1, 0, copy);
      Store.selection.layerId = copy.id;
      Store.emit('change', 'layers');
    } else if (act === 'del') {
      Store.pushUndo('delete layer');
      project.layers.splice(idx, 1);
      if (Store.selection.layerId === id) Store.selection.layerId = project.layers.length ? project.layers[project.layers.length - 1].id : null;
      Store.emit('change', 'layers');
    }
  }
};

const PropertiesPanel = {
  el: null,
  curveCanvas: null,

  init(el) {
    this.el = el;
    Store.on('change', () => this.render());
    this.render();
  },

  render() {
    const project = Store.project;
    const layer = Store.selectedLayer();
    if (!project || !this.el) return;
    const body = this.el.querySelector('#props-body');
    if (!layer) {
      body.innerHTML = '<div class="empty-hint">Select a layer to edit its properties</div>';
      return;
    }
    const t = Store.time;
    const inRange = t >= layer.start && t <= layer.end;
    const rows = PROP_LIST.map(prop => this.propRow(layer, prop, t, inRange)).join('');
    const style = this.styleSection(layer);
    const timing = this.timingSection(layer);
    const ease = this.easeSection(layer);
    body.innerHTML = `
      <div class="prop-section">
        <div class="prop-heading">Transform ${inRange ? '' : '<span class="prop-warn">outside layer range</span>'}</div>
        ${rows}
      </div>
      ${style}
      ${timing}
      ${ease}`;
    this.wire(layer, t);
  },

  propRow(layer, prop, t, inRange) {
    const v = valueAt(layer, prop, t);
    const kfs = layer.tracks[prop] || [];
    const eps = 0.5 / Store.fps();
    const atKf = kfs.findIndex(k => Math.abs(k.t - t) < eps);
    const hasKf = kfs.length > 0;
    const step = prop === 'opacity' || prop === 'scale' ? 0.01 : prop === 'rotation' ? 1 : 1;
    const dec = prop === 'opacity' || prop === 'scale' ? 2 : 0;
    const dim = hasKf ? ' driven' : '';
    return `
      <div class="prop-row">
        <label>${PROP_LABELS[prop]}</label>
        <input type="number" step="${step}" class="prop-num${dim}" data-prop="${prop}"
          value="${Util.round(v, dec)}" ${atKf >= 0 ? '' : ''}/>
        <button class="kf-toggle ${atKf >= 0 ? 'on' : hasKf ? 'has' : ''}" data-prop="${prop}"
          title="${atKf >= 0 ? 'Remove keyframe at playhead' : 'Add keyframe at playhead'}">◆</button>
      </div>`;
  },

  styleSection(layer) {
    const b = layer.base;
    let inner = '';
    if (layer.type === 'text') {
      const c = layer.text;
      inner = `
        <div class="prop-row"><label>Content</label><textarea class="prop-wide" data-text="content" rows="2">${Util.escapeHtml(c.content)}</textarea></div>
        <div class="prop-row"><label>Font</label>
          <select class="prop-wide" data-text="font">
            ${['Inter, system-ui, sans-serif', 'Georgia, serif', 'Arial, sans-serif', 'Impact, sans-serif', 'Courier New, monospace', 'Verdana, sans-serif']
              .map(f => `<option value="${f}" ${c.font === f ? 'selected' : ''}>${f.split(',')[0]}</option>`).join('')}
          </select></div>
        <div class="prop-row"><label>Size</label><input type="number" min="4" step="1" data-text="size" value="${c.size}"/></div>
        <div class="prop-row"><label>Weight</label>
          <select data-text="weight">${[100, 200, 300, 400, 500, 600, 700, 800, 900].map(w => `<option ${c.weight == w ? 'selected' : ''}>${w}</option>`).join('')}</select></div>
        <div class="prop-row"><label>Align</label>
          <select data-text="align">${['left', 'center', 'right'].map(a => `<option ${c.align === a ? 'selected' : ''}>${a}</option>`).join('')}</select></div>
        <div class="prop-row"><label>Line height</label><input type="number" step="0.05" min="0.5" data-text="lineHeight" value="${c.lineHeight}"/></div>
        <div class="prop-row"><label>Tracking</label><input type="number" step="0.5" data-text="letterSpacing" value="${c.letterSpacing || 0}"/></div>
        <div class="prop-row"><label>Color</label><input type="color" data-text="color" value="${this.safeColor(c.color)}"/></div>
        <div class="prop-row"><label>Glow</label><input type="range" min="0" max="80" step="1" data-base="glow" value="${b.glow || 0}"/></div>
        <div class="prop-row"><label>Glow color</label><input type="color" data-base="glowColor" value="${this.safeColor(b.glowColor)}"/></div>`;
    } else if (layer.type === 'image') {
      inner = `
        <div class="prop-row"><label>Source</label><button class="btn small" data-act="pick-image">Choose image…</button></div>
        <div class="prop-row"><label>Fit</label>
          <select data-image="fit">${['contain', 'cover'].map(f => `<option ${layer.image.fit === f ? 'selected' : ''}>${f}</option>`).join('')}</select></div>
        <div class="prop-row"><label>Backdrop</label><input type="color" data-base="fill" value="${this.safeColor(b.fill)}"/></div>
        <div class="prop-row"><label>Corner</label><input type="number" min="0" data-base="radius" value="${b.radius || 0}"/></div>`;
    } else {
      inner = `
        <div class="prop-row"><label>Fill</label><input type="color" data-base="fill" value="${this.safeColor(b.fill)}"/></div>
        <div class="prop-row"><label>Stroke</label><input type="color" data-base="stroke" value="${this.safeColor(b.stroke)}"/></div>
        <div class="prop-row"><label>Stroke width</label><input type="number" min="0" data-base="strokeWidth" value="${b.strokeWidth || 0}"/></div>`;
      if (layer.type === 'rect' || layer.type === 'image') {
        inner += `<div class="prop-row"><label>Corner</label><input type="number" min="0" data-base="radius" value="${b.radius || 0}"/></div>`;
      }
      if (layer.type === 'star') {
        inner += `
          <div class="prop-row"><label>Points</label><input type="number" min="3" max="24" data-base="points" value="${b.points || 5}"/></div>
          <div class="prop-row"><label>Inner ratio</label><input type="number" min="0.05" max="0.95" step="0.05" data-base="inner" value="${b.inner || 0.45}"/></div>`;
      }
      inner += `
        <div class="prop-row"><label>Shadow</label><input type="range" min="0" max="100" data-base="shadowBlur" value="${b.shadowBlur || 0}"/></div>
        <div class="prop-row"><label>Shadow X</label><input type="number" data-base="shadowX" value="${b.shadowX || 0}"/></div>
        <div class="prop-row"><label>Shadow Y</label><input type="number" data-base="shadowY" value="${b.shadowY || 0}"/></div>
        <div class="prop-row"><label>Shadow color</label><input type="color" data-base="shadowColor" value="${this.rgbaToHex(b.shadowColor)}"/></div>`;
    }
    return `<div class="prop-section"><div class="prop-heading">Style</div>${inner}</div>`;
  },

  timingSection(layer) {
    return `
      <div class="prop-section">
        <div class="prop-heading">Timing</div>
        <div class="prop-row"><label>Start (s)</label><input type="number" step="0.1" min="0" data-timing="start" value="${Util.round(layer.start, 2)}"/></div>
        <div class="prop-row"><label>End (s)</label><input type="number" step="0.1" min="0" data-timing="end" value="${Util.round(layer.end, 2)}"/></div>
      </div>`;
  },

  easeSection(layer) {
    const sel = Store.selection.kf;
    if (!sel || sel.layerId !== layer.id) return '';
    const kfs = layer.tracks[sel.prop];
    if (!kfs) return '';
    const kf = kfs[sel.index];
    if (!kf) return '';
    const isCubic = kf.ease === 'cubic';
    const options = EASE_LIST.map(e => `<option value="${e}" ${kf.ease === e ? 'selected' : ''}>${e}</option>`).join('');
    return `
      <div class="prop-section">
        <div class="prop-heading">Easing — ${PROP_LABELS[sel.prop]} @ ${Util.round(kf.t, 2)}s</div>
        <div class="prop-row"><label>Preset</label>
          <select data-ease="preset"><option value="cubic" ${isCubic ? 'selected' : ''}>custom curve</option>${options}</select></div>
        <div class="prop-row"><label>Value</label><input type="number" step="0.01" data-ease="value" value="${Util.round(kf.v, 3)}"/></div>
        <canvas id="ease-curve" width="260" height="150"></canvas>
        <div class="ease-hint">Drag the handles to shape a custom curve</div>
      </div>`;
  },

  safeColor(c) {
    if (!c || typeof c !== 'string') return '#000000';
    const s = c.trim();
    return /^#[0-9a-fA-F]{6}$/.test(s) ? s : '#000000';
  },

  rgbaToHex(c) {
    if (!c || typeof c !== 'string') return '#000000';
    if (/^#[0-9a-fA-F]{6}$/.test(c)) return c;
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (!m) return '#000000';
    const parts = m[1].split(',').map(n => parseFloat(n));
    return '#' + parts.slice(0, 3).map(n => Util.clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0')).join('');
  },

  wire(layer, t) {
    this.el.querySelectorAll('.prop-num').forEach(input => {
      input.addEventListener('change', () => {
        const prop = input.dataset.prop;
        Store.pushUndo(`set ${prop}`);
        this.commitValue(layer, prop, parseFloat(input.value) || 0, t);
        Store.emit('change', 'prop');
      });
      input.addEventListener('keydown', e => {
        if (e.key === 'Enter') input.dispatchEvent(new Event('change'));
      });
    });
    this.el.querySelectorAll('.kf-toggle').forEach(btn => {
      btn.addEventListener('click', () => {
        const prop = btn.dataset.prop;
        const kfs = layer.tracks[prop] || [];
        const eps = 0.5 / Store.fps();
        const atKf = kfs.findIndex(k => Math.abs(k.t - t) < eps);
        Store.pushUndo('toggle keyframe');
        if (atKf >= 0) {
          removeKeyframe(layer, prop, atKf);
          if (Store.selection.kf) Store.selection.kf = null;
        } else {
          const kf = addKeyframe(layer, prop, t, valueAt(layer, prop, t));
          Store.selection.kf = { layerId: layer.id, prop, index: layer.tracks[prop].indexOf(kf) };
          Store.expanded[layer.id] = true;
        }
        Store.emit('change', 'keyframe');
      });
    });
    this.el.querySelectorAll('[data-base]').forEach(input => {
      input.addEventListener('change', () => {
        Store.pushUndo('edit style');
        const key = input.dataset.base;
        layer.base[key] = input.type === 'number' ? parseFloat(input.value) || 0 : input.value;
        Store.emit('change', 'style');
      });
      input.addEventListener('input', () => {
        if (input.type !== 'color' && input.type !== 'range') return;
        layer.base[input.dataset.base] = input.type === 'range' ? parseFloat(input.value) : input.value;
        Store.emit('change', 'style-live');
      });
    });
    this.el.querySelectorAll('[data-text]').forEach(input => {
      const handler = () => {
        Store.pushUndo('edit text');
        const key = input.dataset.text;
        let v = input.value;
        if (input.type === 'number') v = parseFloat(v) || 0;
        layer.text[key] = v;
        Store.emit('change', 'style');
      };
      input.addEventListener(input.tagName === 'TEXTAREA' ? 'change' : 'change', handler);
    });
    this.el.querySelectorAll('[data-image]').forEach(input => {
      input.addEventListener('change', () => {
        Store.pushUndo('edit image');
        layer.image[input.dataset.image] = input.value;
        Store.emit('change', 'style');
      });
    });
    const pick = this.el.querySelector('[data-act="pick-image"]');
    if (pick) {
      pick.addEventListener('click', () => {
        const fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.accept = 'image/*';
        fileInput.onchange = () => {
          const file = fileInput.files[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            Store.pushUndo('set image');
            layer.image.src = reader.result;
            ImageCache.get(reader.result);
            Store.emit('change', 'image');
          };
          reader.readAsDataURL(file);
        };
        fileInput.click();
      });
    }
    this.el.querySelectorAll('[data-timing]').forEach(input => {
      input.addEventListener('change', () => {
        Store.pushUndo('edit timing');
        const key = input.dataset.timing;
        let v = parseFloat(input.value) || 0;
        if (key === 'start') layer.start = Util.clamp(v, 0, layer.end - 0.1);
        else layer.end = Util.clamp(v, layer.start + 0.1, Store.duration());
        Store.emit('change', 'timing');
      });
    });
    this.el.querySelectorAll('[data-ease]').forEach(input => {
      input.addEventListener('change', () => {
        const sel = Store.selection.kf;
        if (!sel) return;
        const kfs = layer.tracks[sel.prop];
        if (!kfs) return;
        const kf = kfs[sel.index];
        if (!kf) return;
        Store.pushUndo('edit easing');
        if (input.dataset.ease === 'preset') {
          if (input.value === 'cubic') {
            kf.ease = 'cubic';
            kf.p = kf.p || [0.42, 0, 0.58, 1];
          } else {
            kf.ease = input.value;
            delete kf.p;
          }
        } else {
          kf.v = parseFloat(input.value) || 0;
        }
        Store.emit('change', 'ease');
      });
    });
    const curve = this.el.querySelector('#ease-curve');
    if (curve) CurveEditor.mount(curve, layer);
  },

  commitValue(layer, prop, v, t) {
    const kfs = layer.tracks[prop] || [];
    const eps = 0.5 / Store.fps();
    const atKf = kfs.findIndex(k => Math.abs(k.t - t) < eps);
    if (atKf >= 0) {
      kfs[atKf].v = v;
    } else if (kfs.length) {
      addKeyframe(layer, prop, t, v);
      Store.expanded[layer.id] = true;
    } else {
      layer.base[prop] = v;
    }
  }
};

const CurveEditor = {
  canvas: null,
  layer: null,
  dragIdx: -1,

  mount(canvas, layer) {
    this.canvas = canvas;
    this.layer = layer;
    const sel = Store.selection.kf;
    const kf = layer.tracks[sel.prop] && layer.tracks[sel.prop][sel.index];
    if (!kf) return;
    if (kf.ease !== 'cubic') {
      if (EASES[kf.ease]) {
        this.staticCurve(kf.ease);
      }
      return;
    }
    kf.p = kf.p || [0.42, 0, 0.58, 1];
    this.draw();
    canvas.addEventListener('pointerdown', e => this.down(e));
    canvas.addEventListener('pointermove', e => this.move(e));
    canvas.addEventListener('pointerup', () => { this.dragIdx = -1; });
  },

  geom() {
    const r = this.canvas.getBoundingClientRect();
    return { w: r.width || 260, h: r.height || 150, pad: 18 };
  },

  toPx(p) {
    const { w, h, pad } = this.geom();
    return [pad + p[0] * (w - 2 * pad), h - pad - p[1] * (h - 2 * pad)];
  },

  toVal(px, py) {
    const { w, h, pad } = this.geom();
    return [
      Util.clamp((px - pad) / (w - 2 * pad), 0, 1),
      Util.clamp((h - pad - py) / (h - 2 * pad), -0.5, 1.5)
    ];
  },

  draw() {
    const canvas = this.canvas;
    if (!canvas) return;
    const sel = Store.selection.kf;
    const kf = this.layer.tracks[sel.prop][sel.index];
    if (!kf || kf.ease !== 'cubic') return;
    const dpr = window.devicePixelRatio || 1;
    const { w, h } = this.geom();
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = '#2a3040';
    ctx.strokeRect(18, 18, w - 36, h - 36);
    ctx.strokeStyle = '#1d2230';
    ctx.beginPath();
    ctx.moveTo(18, h / 2);
    ctx.lineTo(w - 18, h / 2);
    ctx.stroke();
    const p = kf.p;
    const fn = cubicBezier(p[0], p[1], p[2], p[3]);
    ctx.strokeStyle = '#4f8cff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i <= 60; i++) {
      const x = i / 60;
      const y = fn(x);
      const [px, py] = this.toPx([x, y]);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
    const h1 = this.toPx([p[0], p[1]]);
    const h2 = this.toPx([p[2], p[3]]);
    const o = this.toPx([0, 0]);
    const e = this.toPx([1, 1]);
    ctx.strokeStyle = '#5a6478';
    ctx.beginPath();
    ctx.moveTo(o[0], o[1]); ctx.lineTo(h1[0], h1[1]);
    ctx.moveTo(e[0], e[1]); ctx.lineTo(h2[0], h2[1]);
    ctx.stroke();
    ctx.fillStyle = '#ffd166';
    [h1, h2].forEach(([hx, hy]) => {
      ctx.beginPath();
      ctx.arc(hx, hy, 6, 0, Math.PI * 2);
      ctx.fill();
    });
  },

  staticCurve(name) {
    const canvas = this.canvas;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const { w, h } = this.geom();
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = '#2a3040';
    ctx.strokeRect(18, 18, w - 36, h - 36);
    const fn = EASES[name];
    ctx.strokeStyle = '#4f8cff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i <= 60; i++) {
      const [px, py] = this.toPx([i / 60, fn(i / 60)]);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
  },

  handleAt(e) {
    const sel = Store.selection.kf;
    const kf = this.layer.tracks[sel.prop][sel.index];
    if (!kf || kf.ease !== 'cubic') return -1;
    const rect = this.canvas.getBoundingClientRect();
    const px = e.clientX - rect.left, py = e.clientY - rect.top;
    const h1 = this.toPx([kf.p[0], kf.p[1]]);
    const h2 = this.toPx([kf.p[2], kf.p[3]]);
    if (Math.hypot(px - h1[0], py - h1[1]) < 12) return 0;
    if (Math.hypot(px - h2[0], py - h2[1]) < 12) return 2;
    return -1;
  },

  down(e) {
    this.dragIdx = this.handleAt(e);
    if (this.dragIdx >= 0) {
      Store.pushUndo('edit curve');
      this.canvas.setPointerCapture(e.pointerId);
    }
  },

  move(e) {
    if (this.dragIdx < 0) return;
    const sel = Store.selection.kf;
    const kf = this.layer.tracks[sel.prop][sel.index];
    if (!kf || kf.ease !== 'cubic') return;
    const rect = this.canvas.getBoundingClientRect();
    const [x, y] = this.toVal(e.clientX - rect.left, e.clientY - rect.top);
    kf.p[this.dragIdx] = Util.round(x, 3);
    kf.p[this.dragIdx + 1] = Util.round(y, 3);
    this.draw();
    Store.emit('change', 'curve');
  }
};
