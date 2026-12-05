'use strict';

const Timeline = {
  el: null,
  ruler: null,
  rows: null,
  playhead: null,
  pxPerSec: 120,
  drag: null,

  init(el) {
    this.el = el;
    this.ruler = el.querySelector('#tl-ruler');
    this.rows = el.querySelector('#tl-rows');
    this.playhead = el.querySelector('#tl-playhead');
    this.ruler.addEventListener('pointerdown', e => {
      this.drag = { kind: 'scrub' };
      this.scrub(e);
      this.ruler.setPointerCapture(e.pointerId);
    });
    this.ruler.addEventListener('pointermove', e => {
      if (this.drag && this.drag.kind === 'scrub') this.scrub(e);
    });
    this.ruler.addEventListener('pointerup', () => { this.drag = null; });
    Store.on('change', () => this.render());
  },

  scrub(e) {
    const rect = this.rows.getBoundingClientRect();
    const t = Store.snapTime((e.clientX - rect.left + this.rows.scrollLeft) / this.pxPerSec);
    Store.time = Util.clamp(t, 0, Store.duration());
    Store.emit('time');
  },

  timeToPx(t) {
    return t * this.pxPerSec;
  },

  render() {
    const project = Store.project;
    if (!project || !this.el) return;
    const totalW = Math.max(this.rows.clientWidth, this.timeToPx(Store.duration()) + 40);
    this.drawRuler(totalW);
    const sel = Store.selection;
    const html = [];
    const ordered = project.layers.slice().reverse();
    for (const layer of ordered) {
      const isSel = layer.id === sel.layerId;
      const open = !!Store.expanded[layer.id];
      html.push(`
        <div class="tl-layer ${isSel ? 'selected' : ''}" data-id="${layer.id}">
          <div class="tl-layer-head" data-id="${layer.id}">
            <button class="tl-expander" data-id="${layer.id}">${open ? '▾' : '▸'}</button>
            <span class="tl-layer-name" data-id="${layer.id}">${Util.escapeHtml(layer.name)}</span>
            <span class="tl-layer-type">${layer.type}</span>
          </div>
          <div class="tl-track-area" data-id="${layer.id}">
            <div class="tl-bar ${layer.locked ? 'locked' : ''}" style="left:${this.timeToPx(layer.start)}px;width:${Math.max(4, this.timeToPx(layer.end - layer.start))}px"></div>
            ${this.edgeHandles(layer)}
            ${open ? this.propRows(layer) : ''}
          </div>
        </div>`);
    }
    this.rows.innerHTML = html.join('');
    this.updatePlayhead();
    this.wireRows();
  },

  edgeHandles(layer) {
    return `
      <div class="tl-edge left" data-id="${layer.id}" data-edge="start" style="left:${this.timeToPx(layer.start)}px"></div>
      <div class="tl-edge right" data-id="${layer.id}" data-edge="end" style="left:${this.timeToPx(layer.end)}px"></div>`;
  },

  propRows(layer) {
    return PROP_LIST.map(prop => {
      const kfs = layer.tracks[prop] || [];
      const diamonds = kfs.map((kf, i) => {
        const isSel = Store.selection.kf && Store.selection.kf.layerId === layer.id &&
          Store.selection.kf.prop === prop && Store.selection.kf.index === i;
        return `<div class="tl-kf ${isSel ? 'selected' : ''}" data-id="${layer.id}" data-prop="${prop}" data-index="${i}" style="left:${this.timeToPx(kf.t)}px" title="${PROP_LABELS[prop]} = ${Util.round(kf.v, 3)} @ ${Util.round(kf.t, 2)}s (${kf.ease || 'easeOut'})"></div>`;
      }).join('');
      return `
        <div class="tl-prop-row" data-id="${layer.id}" data-prop="${prop}">
          <div class="tl-prop-diamonds">${diamonds}</div>
          <div class="tl-prop-label">${PROP_LABELS[prop]}</div>
          <button class="tl-add-kf" data-id="${layer.id}" data-prop="${prop}" title="Add keyframe at playhead">+</button>
        </div>`;
    }).join('');
  },

  drawRuler(totalW) {
    const ruler = this.ruler;
    const dpr = window.devicePixelRatio || 1;
    const h = 28;
    if (ruler.width !== totalW * dpr || ruler.height !== h * dpr) {
      ruler.width = totalW * dpr;
      ruler.height = h * dpr;
      ruler.style.width = totalW + 'px';
    }
    const ctx = ruler.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, totalW, h);
    ctx.fillStyle = '#12151d';
    ctx.fillRect(0, 0, totalW, h);
    const project = Store.project;
    const beat = 60 / (project.bpm || 120);
    ctx.font = '10px system-ui, sans-serif';
    ctx.textBaseline = 'top';
    const stepCandidates = [0.1, 0.2, 0.5, 1, 2, 5, 10];
    let step = stepCandidates.find(s => this.pxPerSec * s >= 70) || 10;
    for (let t = 0; t <= Store.duration() + 1e-6; t += step) {
      const x = this.timeToPx(t);
      ctx.strokeStyle = '#2a3040';
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 14);
      ctx.lineTo(x + 0.5, h);
      ctx.stroke();
      ctx.fillStyle = '#8b93a7';
      ctx.fillText(t % 1 === 0 ? `${t}s` : `${Util.round(t, 1)}s`, x + 4, 2);
    }
    if (Store.showBeats) {
      for (let b = 0, i = 0; b <= Store.duration() + 1e-6; b += beat, i++) {
        const x = this.timeToPx(b);
        ctx.strokeStyle = i % 4 === 0 ? '#5a4a8a' : '#33304a';
        ctx.beginPath();
        ctx.moveTo(x + 0.5, i % 4 === 0 ? 0 : 6);
        ctx.lineTo(x + 0.5, i % 4 === 0 ? h : 12);
        ctx.stroke();
      }
    }
    ctx.strokeStyle = '#3a4157';
    ctx.beginPath();
    ctx.moveTo(0, h - 0.5);
    ctx.lineTo(totalW, h - 0.5);
    ctx.stroke();
  },

  updatePlayhead() {
    const x = this.timeToPx(Store.time);
    this.playhead.style.left = x + 'px';
  },

  wireRows() {
    this.rows.querySelectorAll('.tl-layer-head .tl-layer-name, .tl-layer-head .tl-layer-type').forEach(el => {
      el.addEventListener('click', () => {
        Store.selection.layerId = el.dataset.id;
        Store.selection.kf = null;
        Store.emit('change', 'select');
      });
    });
    this.rows.querySelectorAll('.tl-expander').forEach(el => {
      el.addEventListener('click', () => {
        const id = el.dataset.id;
        Store.expanded[id] = !Store.expanded[id];
        this.render();
      });
    });
    this.rows.querySelectorAll('.tl-add-kf').forEach(el => {
      el.addEventListener('click', e => {
        e.stopPropagation();
        const layer = Store.layer(el.dataset.id);
        if (!layer) return;
        Store.pushUndo('add keyframe');
        const v = valueAt(layer, el.dataset.prop, Store.time);
        const kf = addKeyframe(layer, el.dataset.prop, Store.time, v);
        const idx = layer.tracks[el.dataset.prop].indexOf(kf);
        Store.selection.kf = { layerId: layer.id, prop: el.dataset.prop, index: idx };
        Store.emit('change', 'keyframe');
      });
    });
    this.rows.querySelectorAll('.tl-kf').forEach(el => {
      el.addEventListener('pointerdown', e => {
        e.stopPropagation();
        const layerId = el.dataset.id, prop = el.dataset.prop;
        const index = parseInt(el.dataset.index, 10);
        const layer = Store.layer(layerId);
        if (!layer || !layer.tracks[prop]) return;
        const kf = layer.tracks[prop][index];
        if (!kf) return;
        Store.selection.layerId = layerId;
        Store.selection.kf = { layerId, prop, index };
        Store.emit('change', 'select');
        this.drag = {
          kind: 'kf', layerId, prop, index,
          startX: e.clientX, startT: kf.t, startV: kf.v,
          moved: false, axis: null
        };
        el.setPointerCapture(e.pointerId);
      });
      el.addEventListener('pointermove', e => {
        if (!this.drag || this.drag.kind !== 'kf') return;
        const d = this.drag;
        const layer = Store.layer(d.layerId);
        if (!layer || !layer.tracks[d.prop]) return;
        const kf = layer.tracks[d.prop][d.index];
        if (!kf) return;
        if (!d.moved && Math.abs(e.clientX - d.startX) < 3) return;
        if (!d.moved) {
          d.moved = true;
          Store.pushUndo('move keyframe');
        }
        const rect = this.rows.getBoundingClientRect();
        kf.t = Store.snapTime((e.clientX - rect.left + this.rows.scrollLeft) / this.pxPerSec);
        if (e.altKey) {
          const range = Math.abs(d.startV) > 2 ? Math.abs(d.startV) * 0.5 : 1;
          kf.v = Util.round(d.startV + (e.clientX - d.startX) * 0.005 * range, 4);
        }
        layer.tracks[d.prop].sort((a, b) => a.t - b.t);
        d.index = layer.tracks[d.prop].indexOf(kf);
        Store.selection.kf = { layerId: d.layerId, prop: d.prop, index: d.index };
        this.render();
        Store.emit('change', 'keyframe-move');
      });
      el.addEventListener('pointerup', () => { this.drag = null; });
      el.addEventListener('contextmenu', e => {
        e.preventDefault();
        const layerId = el.dataset.id, prop = el.dataset.prop;
        const index = parseInt(el.dataset.index, 10);
        const layer = Store.layer(layerId);
        if (!layer) return;
        Store.pushUndo('delete keyframe');
        removeKeyframe(layer, prop, index);
        Store.selection.kf = null;
        Store.emit('change', 'keyframe');
      });
    });
    this.rows.querySelectorAll('.tl-edge').forEach(el => {
      el.addEventListener('pointerdown', e => {
        e.stopPropagation();
        this.drag = {
          kind: 'edge', id: el.dataset.id, edge: el.dataset.edge, startX: e.clientX,
          start: Store.layer(el.dataset.id)[el.dataset.edge === 'start' ? 'start' : 'end'],
          moved: false
        };
        el.setPointerCapture(e.pointerId);
      });
      el.addEventListener('pointermove', e => {
        if (!this.drag || this.drag.kind !== 'edge') return;
        const d = this.drag;
        const layer = Store.layer(d.id);
        if (!layer) return;
        if (!d.moved && Math.abs(e.clientX - d.startX) < 3) return;
        if (!d.moved) {
          d.moved = true;
          Store.pushUndo('trim layer');
        }
        const dt = (e.clientX - d.startX) / this.pxPerSec;
        if (d.edge === 'start') {
          layer.start = Util.clamp(Store.snapTime(d.start + dt), 0, layer.end - 0.1);
        } else {
          layer.end = Util.clamp(Store.snapTime(d.start + dt), layer.start + 0.1, Store.duration());
        }
        this.render();
        Store.emit('change', 'trim');
      });
      el.addEventListener('pointerup', () => { this.drag = null; });
    });
    this.rows.querySelectorAll('.tl-bar').forEach(el => {
      el.addEventListener('pointerdown', e => {
        e.stopPropagation();
        const id = el.dataset.id;
        const layer = Store.layer(id);
        if (!layer) return;
        Store.selection.layerId = id;
        Store.selection.kf = null;
        Store.emit('change', 'select');
        this.drag = { kind: 'bar', id, startX: e.clientX, startStart: layer.start, startEnd: layer.end, moved: false };
        el.setPointerCapture(e.pointerId);
      });
      el.addEventListener('pointermove', e => {
        if (!this.drag || this.drag.kind !== 'bar') return;
        const d = this.drag;
        const layer = Store.layer(d.id);
        if (!layer) return;
        if (!d.moved && Math.abs(e.clientX - d.startX) < 3) return;
        if (!d.moved) {
          d.moved = true;
          Store.pushUndo('move layer timing');
        }
        const dt = (e.clientX - d.startX) / this.pxPerSec;
        const len = d.startEnd - d.startStart;
        const ns = Util.clamp(Store.snapTime(d.startStart + dt), 0, Store.duration() - len);
        layer.start = ns;
        layer.end = ns + len;
        this.render();
        Store.emit('change', 'trim');
      });
      el.addEventListener('pointerup', () => { this.drag = null; });
    });
  }
};
