'use strict';

const App = {
  els: {},
  view: { s: 1, ox: 0, oy: 0 },
  drag: null,
  panDrag: null,
  exporting: false,
  _lastTs: 0,

  q(sel) { return document.querySelector(sel); },

  init() {
    this.els = {
      stageWrap: this.q('#stage-wrap'),
      stage: this.q('#stage'),
      time: this.q('#time-display'),
      play: this.q('#btn-play'),
      projName: this.q('#proj-name'),
      dur: this.q('#set-dur'),
      fps: this.q('#set-fps'),
      bpm: this.q('#set-bpm'),
      bg: this.q('#set-bg'),
      fileOpen: this.q('#file-open'),
      btnPng: this.q('#btn-export-png'),
      btnWebm: this.q('#btn-export-webm')
    };

    if (!Store.loadLocal()) {
      Store.project = DEFAULT_PROJECT();
      Store.bpm = Store.project.bpm;
      this.addDemoLayers();
      Store.emit('change', 'load');
      Store.saveLocal();
    }

    LayersPanel.init(this.q('#left'));
    PropertiesPanel.init(this.q('#right'));
    Timeline.init(this.q('#timeline'));

    this.wireTopbar();
    this.wireAddButtons();
    this.wireTransport();
    this.wireStage();
    this.wireTimelineExtras();
    this.wireKeys();

    let saveTimer = 0;
    Store.on('change', () => {
      this.syncProjectFields();
      this.drawStage();
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => Store.saveLocal(), 400);
    });
    Store.on('time', () => {
      Timeline.updatePlayhead();
      this.drawStage();
      this.updateTimeDisplay();
    });

    if (window.ResizeObserver) {
      new ResizeObserver(() => this.drawStage()).observe(this.els.stageWrap);
    }

    Store.emit('change', 'boot');
    this.updateTimeDisplay();
    requestAnimationFrame(ts => this.tick(ts));
  },

  addDemoLayers() {
    const p = Store.project;
    const W = p.width, H = p.height;

    const bar = makeLayer('rect', p);
    bar.name = 'Bar wipe';
    bar.base.w = W;
    bar.base.h = 220;
    bar.base.radius = 0;
    bar.base.fill = '#4f8cff';
    bar.base.y = H / 2 - 110;
    bar.end = p.duration;
    addKeyframe(bar, 'x', 0, -W).ease = 'expoOut';
    addKeyframe(bar, 'x', 0.5, 0);
    p.layers.push(bar);

    const title = makeLayer('text', p);
    title.name = 'Title';
    title.text.content = 'BEAT MOTION';
    title.text.size = 150;
    title.text.weight = 800;
    title.text.color = '#0b0d12';
    title.base.w = 1400;
    title.base.h = 200;
    title.base.x = (W - 1400) / 2;
    title.base.y = H / 2 - 100;
    title.end = p.duration;
    addKeyframe(title, 'scale', 0, 0.6).ease = 'spring';
    addKeyframe(title, 'scale', 0.6, 1);
    addKeyframe(title, 'opacity', 0, 0).ease = 'expoOut';
    addKeyframe(title, 'opacity', 0.3, 1);
    p.layers.push(title);

    const dot = makeLayer('ellipse', p);
    dot.name = 'Pulse';
    dot.base.w = 90;
    dot.base.h = 90;
    dot.base.fill = '#ffd166';
    dot.base.x = W - 260;
    dot.base.y = 140;
    dot.end = p.duration;
    addKeyframe(dot, 'opacity', 0.5, 0).ease = 'expoOut';
    addKeyframe(dot, 'opacity', 0.9, 1);
    addKeyframe(dot, 'scale', 1.0, 1);
    addKeyframe(dot, 'scale', 1.25, 1.18).ease = 'expoOut';
    addKeyframe(dot, 'scale', 1.5, 1).ease = 'expoInOut';
    p.layers.push(dot);

    Store.selection.layerId = title.id;
  },

  wireTopbar() {
    this.els.projName.addEventListener('change', () => {
      Store.project.name = this.els.projName.value.trim() || 'Untitled project';
      Store.emit('change', 'name');
    });
    this.els.dur.addEventListener('change', () => {
      Store.pushUndo('set duration');
      Store.project.duration = Util.clamp(parseFloat(this.els.dur.value) || 8, 0.5, 600);
      Store.project.layers.forEach(l => { l.end = Math.min(l.end, Store.project.duration); });
      Store.time = Util.clamp(Store.time, 0, Store.duration());
      Store.emit('change', 'duration');
    });
    this.els.fps.addEventListener('change', () => {
      Store.pushUndo('set fps');
      Store.project.fps = Util.clamp(Math.round(parseFloat(this.els.fps.value) || 30), 1, 120);
      Store.emit('change', 'fps');
    });
    this.els.bpm.addEventListener('change', () => {
      Store.pushUndo('set bpm');
      Store.project.bpm = Util.clamp(Math.round(parseFloat(this.els.bpm.value) || 120), 20, 300);
      Store.bpm = Store.project.bpm;
      Store.emit('change', 'bpm');
    });
    this.els.bg.addEventListener('input', () => {
      Store.project.bg = this.els.bg.value;
      this.drawStage();
    });
    this.els.bg.addEventListener('change', () => {
      Store.pushUndo('set background');
      Store.project.bg = this.els.bg.value;
      Store.emit('change', 'bg');
    });

    this.q('#btn-undo').addEventListener('click', () => Store.undo());
    this.q('#btn-redo').addEventListener('click', () => Store.redo());

    this.q('#btn-new').addEventListener('click', () => {
      if (!confirm('Start a new project? The current one stays in autosave until replaced.')) return;
      Store.deserialize(DEFAULT_PROJECT());
      Store.bpm = Store.project.bpm;
      Store.emit('change', 'new');
    });
    this.q('#btn-open').addEventListener('click', () => this.els.fileOpen.click());
    this.els.fileOpen.addEventListener('change', () => {
      const file = this.els.fileOpen.files[0];
      this.els.fileOpen.value = '';
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          Store.deserialize(reader.result);
          Store.bpm = Store.project.bpm;
          Store.emit('change', 'open');
        } catch (err) {
          alert('Could not open file: ' + err.message);
        }
      };
      reader.readAsText(file);
    });
    this.q('#btn-save').addEventListener('click', () => {
      const name = (Store.project.name || 'project').replace(/[^\w\-]+/g, '-');
      Util.download(new Blob([Store.serialize()], { type: 'application/json' }), `${name}.beatmotion.json`);
    });

    this.els.btnPng.addEventListener('click', () => Export.png());
    this.els.btnWebm.addEventListener('click', () => this.exportWebm());
  },

  async exportWebm() {
    if (this.exporting) return;
    if (Store.playing) this.togglePlay();
    const btn = this.els.btnWebm;
    const label = btn.textContent;
    this.exporting = true;
    btn.disabled = true;
    try {
      await Export.webm((i, n) => { btn.textContent = `Rendering ${Math.round((i / n) * 100)}%`; });
    } catch (err) {
      alert('Export failed: ' + err.message);
    }
    btn.textContent = label;
    btn.disabled = false;
    this.exporting = false;
  },

  syncProjectFields() {
    const p = Store.project;
    if (!p) return;
    const ae = document.activeElement;
    if (ae !== this.els.projName) this.els.projName.value = p.name || '';
    if (ae !== this.els.dur) this.els.dur.value = p.duration;
    if (ae !== this.els.fps) this.els.fps.value = p.fps;
    if (ae !== this.els.bpm) this.els.bpm.value = p.bpm;
    if (ae !== this.els.bg) this.els.bg.value = p.bg;
  },

  wireAddButtons() {
    this.q('#add-layers').querySelectorAll('button[data-type]').forEach(btn => {
      btn.addEventListener('click', () => this.addLayer(btn.dataset.type));
    });
  },

  addLayer(type) {
    Store.pushUndo('add layer');
    const layer = makeLayer(type, Store.project);
    Store.project.layers.push(layer);
    Store.selection.layerId = layer.id;
    Store.selection.kf = null;
    Store.emit('change', 'layers');
  },

  wireTransport() {
    this.q('#btn-start').addEventListener('click', () => {
      Store.time = 0;
      Store.emit('time');
    });
    this.q('#btn-end').addEventListener('click', () => {
      Store.time = Store.duration();
      Store.emit('time');
    });
    this.els.play.addEventListener('click', () => this.togglePlay());
    [
      ['#tg-loop', 'loop'],
      ['#tg-grid', 'showGrid'],
      ['#tg-safe', 'showSafe'],
      ['#tg-beats', 'showBeats'],
      ['#tg-snap', 'beatSnap']
    ].forEach(([sel, key]) => {
      const btn = this.q(sel);
      btn.classList.toggle('active', !!Store[key]);
      btn.addEventListener('click', () => {
        Store[key] = !Store[key];
        btn.classList.toggle('active', Store[key]);
        Store.emit('change', key);
      });
    });
  },

  togglePlay() {
    if (this.exporting) return;
    Store.playing = !Store.playing;
    if (Store.playing && Store.time >= Store.duration() - 1e-6) Store.time = 0;
    this.els.play.textContent = Store.playing ? '⏸' : '▶';
    this.els.play.classList.toggle('active', Store.playing);
  },

  updateTimeDisplay() {
    const fps = Store.fps();
    this.els.time.textContent = `${Util.fmtTime(Store.time, fps)} / ${Util.fmtTime(Store.duration(), fps)}`;
  },

  tick(ts) {
    const dt = Math.min(0.1, (ts - this._lastTs) / 1000 || 0);
    this._lastTs = ts;
    if (Store.playing) {
      Store.time += dt;
      const d = Store.duration();
      if (Store.time >= d) {
        if (Store.loop) {
          Store.time = Store.time % d;
        } else {
          Store.time = d;
          Store.playing = false;
          this.els.play.textContent = '▶';
          this.els.play.classList.remove('active');
        }
      }
      Store.emit('time');
    }
    requestAnimationFrame(t => this.tick(t));
  },

  wireStage() {
    const stage = this.els.stage;
    stage.addEventListener('pointerdown', e => this.onStageDown(e));
    stage.addEventListener('pointermove', e => this.onStageMove(e));
    stage.addEventListener('pointerup', e => this.onStageUp(e));
    stage.addEventListener('pointercancel', () => { this.drag = null; this.panDrag = null; });
    stage.addEventListener('wheel', e => this.onWheel(e), { passive: false });
    stage.addEventListener('dblclick', () => {
      Store.zoom = 1;
      Store.panX = 0;
      Store.panY = 0;
      this.drawStage();
    });
  },

  toWorld(e) {
    const rect = this.els.stage.getBoundingClientRect();
    const { s, ox, oy } = this.view;
    return { x: (e.clientX - rect.left - ox) / s, y: (e.clientY - rect.top - oy) / s };
  },

  pick(wx, wy) {
    const p = Store.project;
    for (let i = p.layers.length - 1; i >= 0; i--) {
      const l = p.layers[i];
      if (!l.visible || l.locked) continue;
      if (Store.time < l.start - 1e-6 || Store.time > l.end + 1e-6) continue;
      if (Render.hitTest(p, l, Store.time, wx, wy)) return l;
    }
    return null;
  },

  onStageDown(e) {
    const p = Store.project;
    if (!p) return;
    this.els.stage.setPointerCapture(e.pointerId);
    if (e.button === 1 || e.altKey) {
      this.panDrag = { x: e.clientX, y: e.clientY, px: Store.panX, py: Store.panY };
      this.els.stage.classList.add('panning');
      return;
    }
    if (e.button !== 0) return;
    const w = this.toWorld(e);
    const layer = this.pick(w.x, w.y);
    if (layer) {
      Store.selection.layerId = layer.id;
      Store.selection.kf = null;
      Store.emit('change', 'select');
      if (!layer.locked) {
        this.drag = {
          id: layer.id,
          startWx: w.x,
          startWy: w.y,
          sx: valueAt(layer, 'x', Store.time),
          sy: valueAt(layer, 'y', Store.time),
          moved: false
        };
      }
    } else if (Store.selection.layerId) {
      Store.selection.layerId = null;
      Store.selection.kf = null;
      Store.emit('change', 'select');
    }
  },

  onStageMove(e) {
    if (this.panDrag) {
      Store.panX = this.panDrag.px + (e.clientX - this.panDrag.x);
      Store.panY = this.panDrag.py + (e.clientY - this.panDrag.y);
      this.drawStage();
      return;
    }
    const d = this.drag;
    if (!d) return;
    const layer = Store.layer(d.id);
    if (!layer) return;
    const w = this.toWorld(e);
    const dx = w.x - d.startWx;
    const dy = w.y - d.startWy;
    if (!d.moved) {
      if (Math.abs(dx * this.view.s) < 2 && Math.abs(dy * this.view.s) < 2) return;
      d.moved = true;
      Store.pushUndo('move layer');
    }
    this.commitXY(layer, 'x', Util.round(d.sx + dx));
    this.commitXY(layer, 'y', Util.round(d.sy + dy));
    Store.emit('change', 'move');
  },

  onStageUp() {
    if (this.panDrag) {
      this.panDrag = null;
      this.els.stage.classList.remove('panning');
    }
    if (this.drag) {
      this.drag = null;
      Store.emit('change', 'moved');
    }
  },

  commitXY(layer, prop, v) {
    const kfs = layer.tracks[prop] || [];
    const eps = 0.5 / Store.fps();
    const at = kfs.findIndex(k => Math.abs(k.t - Store.time) < eps);
    if (at >= 0) {
      kfs[at].v = v;
    } else if (kfs.length) {
      addKeyframe(layer, prop, Store.time, v);
      Store.expanded[layer.id] = true;
    } else {
      layer.base[prop] = v;
    }
  },

  onWheel(e) {
    e.preventDefault();
    const rect = this.els.stage.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const { s, ox, oy } = this.view;
    const wx = (mx - ox) / s;
    const wy = (my - oy) / s;
    const z = Util.clamp(Store.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1), 0.1, 12);
    const p = Store.project;
    const W = this.els.stageWrap.clientWidth;
    const H = this.els.stageWrap.clientHeight;
    const s2 = (this.view.s / Store.zoom) * z;
    Store.zoom = z;
    Store.panX = mx - wx * s2 - (W - p.width * s2) / 2;
    Store.panY = my - wy * s2 - (H - p.height * s2) / 2;
    this.drawStage();
  },

  drawStage() {
    const p = Store.project;
    if (!p || !this.els.stage) return;
    const wrap = this.els.stageWrap;
    const stage = this.els.stage;
    const dpr = window.devicePixelRatio || 1;
    const W = wrap.clientWidth;
    const H = wrap.clientHeight;
    if (W === 0 || H === 0) return;
    if (stage.width !== Math.round(W * dpr) || stage.height !== Math.round(H * dpr)) {
      stage.width = Math.round(W * dpr);
      stage.height = Math.round(H * dpr);
    }
    stage.style.width = W + 'px';
    stage.style.height = H + 'px';
    const ctx = stage.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#0d1017';
    ctx.fillRect(0, 0, W, H);

    const pad = 48;
    const fit = Math.min((W - pad * 2) / p.width, (H - pad * 2) / p.height);
    const s = fit * Store.zoom;
    const ox = (W - p.width * s) / 2 + Store.panX;
    const oy = (H - p.height * s) / 2 + Store.panY;
    this.view = { s, ox, oy };

    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(s, s);
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 24 / s;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, p.width, p.height);
    ctx.shadowBlur = 0;
    Render.scene(ctx, p, Store.time, { selection: true, selectedId: Store.selection.layerId });
    if (Store.showGrid) this.drawGrid(ctx, p);
    if (Store.showSafe) this.drawSafe(ctx, p);
    ctx.restore();
  },

  drawGrid(ctx, p) {
    const cols = 12, rows = Math.max(2, Math.round((p.height / p.width) * cols));
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.lineWidth = 1 / this.view.s;
    ctx.beginPath();
    for (let i = 1; i < cols; i++) {
      const x = (p.width / cols) * i;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, p.height);
    }
    for (let i = 1; i < rows; i++) {
      const y = (p.height / rows) * i;
      ctx.moveTo(0, y);
      ctx.lineTo(p.width, y);
    }
    ctx.stroke();
    ctx.restore();
  },

  drawSafe(ctx, p) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,209,102,0.5)';
    ctx.lineWidth = 2 / this.view.s;
    ctx.setLineDash([12 / this.view.s, 8 / this.view.s]);
    const mx = p.width * 0.05, my = p.height * 0.05;
    ctx.strokeRect(mx, my, p.width - mx * 2, p.height - my * 2);
    ctx.setLineDash([]);
    ctx.restore();
  },

  wireTimelineExtras() {
    const rows = Timeline.rows;
    const inner = this.q('#tl-ruler-inner');
    if (!rows || !inner) return;
    const baseUpdate = Timeline.updatePlayhead.bind(Timeline);
    Timeline.updatePlayhead = function () {
      baseUpdate();
      this.playhead.style.transform = `translateX(${-rows.scrollLeft}px)`;
    };
    rows.addEventListener('scroll', () => {
      inner.style.transform = `translateX(${-rows.scrollLeft}px)`;
      Timeline.updatePlayhead();
    });
    const setWidth = () => {
      if (Store.project) rows.style.minWidth = (Timeline.timeToPx(Store.duration()) + 260) + 'px';
    };
    Store.on('change', setWidth);
    setWidth();
  },

  wireKeys() {
    window.addEventListener('keydown', e => {
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === 'z') {
        e.preventDefault();
        if (e.shiftKey) Store.redo(); else Store.undo();
      } else if (mod && k === 'y') {
        e.preventDefault();
        Store.redo();
      } else if (mod && k === 'd') {
        e.preventDefault();
        const l = Store.selectedLayer();
        if (l) LayersPanel.action('dup', l.id);
      } else if (e.key === ' ') {
        e.preventDefault();
        this.togglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        Store.time = Util.clamp(Store.time - (e.shiftKey ? 10 : 1) / Store.fps(), 0, Store.duration());
        Store.emit('time');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        Store.time = Util.clamp(Store.time + (e.shiftKey ? 10 : 1) / Store.fps(), 0, Store.duration());
        Store.emit('time');
      } else if (e.key === 'Home') {
        Store.time = 0;
        Store.emit('time');
      } else if (e.key === 'End') {
        Store.time = Store.duration();
        Store.emit('time');
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        const l = Store.selectedLayer();
        if (l) LayersPanel.action('del', l.id);
      }
    });
  }
};

App.init();
