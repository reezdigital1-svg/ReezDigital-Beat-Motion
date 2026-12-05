'use strict';

const PROP_LIST = ['x', 'y', 'w', 'h', 'scale', 'rotation', 'opacity'];
const PROP_LABELS = { x: 'X', y: 'Y', w: 'Width', h: 'Height', scale: 'Scale', rotation: 'Rotation', opacity: 'Opacity' };

const Store = {
  project: null,
  time: 0,
  playing: false,
  loop: true,
  selection: { layerId: null, kf: null },
  zoom: 1,
  panX: 0,
  panY: 0,
  beatSnap: false,
  bpm: 120,
  showBeats: true,
  showGrid: false,
  showSafe: false,
  undoStack: [],
  redoStack: [],
  expanded: {},
  clipboard: null,
  _listeners: {},

  on(evt, fn) {
    (this._listeners[evt] = this._listeners[evt] || []).push(fn);
  },

  emit(evt, data) {
    (this._listeners[evt] || []).forEach(fn => fn(data));
  },

  layer(id) {
    return this.project.layers.find(l => l.id === id) || null;
  },

  selectedLayer() {
    return this.layer(this.selection.layerId);
  },

  fps() {
    return this.project.fps || 30;
  },

  duration() {
    return this.project.duration || 8;
  },

  snapTime(t) {
    const f = this.fps();
    let v = Math.round(t * f) / f;
    if (this.beatSnap) {
      const beat = 60 / (this.bpm || 120);
      v = Math.round(v / beat) * beat;
    }
    return Util.clamp(v, 0, this.duration());
  },

  pushUndo(label) {
    this.undoStack.push({ label, data: JSON.stringify(this.project), time: this.time });
    if (this.undoStack.length > 60) this.undoStack.shift();
    this.redoStack.length = 0;
  },

  undo() {
    const entry = this.undoStack.pop();
    if (!entry) return;
    this.redoStack.push({ label: entry.label, data: JSON.stringify(this.project), time: this.time });
    this.project = JSON.parse(entry.data);
    this.time = Util.clamp(entry.time, 0, this.duration());
    this.validateSelection();
    this.emit('change', 'undo');
  },

  redo() {
    const entry = this.redoStack.pop();
    if (!entry) return;
    this.undoStack.push({ label: entry.label, data: JSON.stringify(this.project), time: this.time });
    this.project = JSON.parse(entry.data);
    this.time = Util.clamp(entry.time, 0, this.duration());
    this.validateSelection();
    this.emit('change', 'redo');
  },

  validateSelection() {
    if (!this.layer(this.selection.layerId)) {
      this.selection.layerId = this.project.layers.length ? this.project.layers[this.project.layers.length - 1].id : null;
      this.selection.kf = null;
    }
  },

  serialize() {
    return JSON.stringify({ version: 2, project: this.project }, null, 2);
  },

  deserialize(json) {
    const data = typeof json === 'string' ? JSON.parse(json) : json;
    const project = data.project || data;
    if (!project || !Array.isArray(project.layers)) throw new Error('Not a Beat Motion project file');
    project.version = 2;
    project.width = project.width || 1920;
    project.height = project.height || 1080;
    project.fps = project.fps || 30;
    project.duration = project.duration || 8;
    project.bg = project.bg || '#0b0d12';
    project.bpm = project.bpm || 120;
    project.layers.forEach(normalizeLayer);
    this.project = project;
    this.time = 0;
    this.bpm = project.bpm;
    this.undoStack.length = 0;
    this.redoStack.length = 0;
    this.validateSelection();
    this.emit('change', 'load');
  },

  saveLocal() {
    try {
      localStorage.setItem('beatmotion.autosave', this.serialize());
    } catch (e) { /* storage full */ }
  },

  loadLocal() {
    try {
      const raw = localStorage.getItem('beatmotion.autosave');
      if (!raw) return false;
      this.deserialize(raw);
      return true;
    } catch (e) {
      return false;
    }
  }
};

function baseProps() {
  return { x: 0, y: 0, w: 400, h: 260, scale: 1, rotation: 0, opacity: 1 };
}

function normalizeLayer(layer) {
  layer.id = layer.id || Util.uid();
  layer.type = layer.type || 'rect';
  layer.name = layer.name || 'Layer';
  layer.start = Number.isFinite(layer.start) ? layer.start : 0;
  layer.end = Number.isFinite(layer.end) ? layer.end : (layer.start + 4);
  layer.visible = layer.visible !== false;
  layer.locked = !!layer.locked;
  layer.base = Object.assign(baseProps(), layer.base || {});
  if (layer.type === 'text') {
    layer.text = Object.assign({
      content: 'Your text',
      font: 'Inter, system-ui, sans-serif',
      size: 120,
      weight: 800,
      align: 'center',
      color: '#ffffff',
      lineHeight: 1.15,
      letterSpacing: 0
    }, layer.text || {});
    layer.base.w = layer.base.w || 800;
    layer.base.h = layer.base.h || 160;
  }
  if (layer.type === 'image') {
    layer.image = layer.image || { src: '', fit: 'contain' };
  }
  layer.shape = layer.shape || {};
  layer.tracks = layer.tracks || {};
  PROP_LIST.forEach(p => {
    if (layer.tracks[p] && Array.isArray(layer.tracks[p])) {
      layer.tracks[p].forEach(kf => {
        kf.t = Number(kf.t) || 0;
        kf.v = Number(kf.v) || 0;
      });
      layer.tracks[p].sort((a, b) => a.t - b.t);
    }
  });
  return layer;
}

function valueAt(layer, prop, t) {
  const kfs = layer.tracks[prop];
  if (!kfs || !kfs.length) return layer.base[prop];
  if (t <= kfs[0].t) return kfs[0].v;
  const last = kfs[kfs.length - 1];
  if (t >= last.t) return last.v;
  for (let i = 0; i < kfs.length - 1; i++) {
    const a = kfs[i], b = kfs[i + 1];
    if (t >= a.t && t <= b.t) {
      const span = b.t - a.t;
      const u = span <= 0 ? 1 : (t - a.t) / span;
      return Util.lerp(a.v, b.v, evalEase(b, u));
    }
  }
  return last.v;
}

function addKeyframe(layer, prop, t, v) {
  const kfs = layer.tracks[prop] = layer.tracks[prop] || [];
  const eps = 0.5 / Store.fps();
  const existing = kfs.find(k => Math.abs(k.t - t) < eps);
  if (existing) {
    existing.v = v;
    return existing;
  }
  const kf = { t: Util.round(t), v: Util.round(v), ease: 'easeOut' };
  kfs.push(kf);
  kfs.sort((a, b) => a.t - b.t);
  return kf;
}

function removeKeyframe(layer, prop, index) {
  const kfs = layer.tracks[prop];
  if (!kfs) return;
  kfs.splice(index, 1);
  if (!kfs.length) delete layer.tracks[prop];
}

function makeLayer(type, project) {
  const cx = project.width / 2, cy = project.height / 2;
  const layer = {
    id: Util.uid(),
    type,
    name: 'Layer',
    start: 0,
    end: Store.duration(),
    visible: true,
    locked: false,
    base: baseProps(),
    shape: {},
    tracks: {}
  };
  if (type === 'rect') {
    layer.name = 'Rectangle';
    layer.base.fill = '#4f8cff';
    layer.base.stroke = '';
    layer.base.strokeWidth = 4;
    layer.base.radius = 24;
    layer.base.x = cx - 200;
    layer.base.y = cy - 130;
    layer.base.w = 400;
    layer.base.h = 260;
  } else if (type === 'ellipse') {
    layer.name = 'Ellipse';
    layer.base.fill = '#ff5c8a';
    layer.base.stroke = '';
    layer.base.strokeWidth = 4;
    layer.base.x = cx - 150;
    layer.base.y = cy - 150;
    layer.base.w = 300;
    layer.base.h = 300;
  } else if (type === 'triangle') {
    layer.name = 'Triangle';
    layer.base.fill = '#ffd166';
    layer.base.stroke = '';
    layer.base.strokeWidth = 4;
    layer.base.x = cx - 160;
    layer.base.y = cy - 140;
    layer.base.w = 320;
    layer.base.h = 280;
  } else if (type === 'star') {
    layer.name = 'Star';
    layer.base.fill = '#ffe066';
    layer.base.stroke = '';
    layer.base.strokeWidth = 4;
    layer.base.points = 5;
    layer.base.inner = 0.45;
    layer.base.x = cx - 150;
    layer.base.y = cy - 150;
    layer.base.w = 300;
    layer.base.h = 300;
  } else if (type === 'text') {
    layer.name = 'Text';
    layer.text = {
      content: 'MOTION',
      font: 'Inter, system-ui, sans-serif',
      size: 140,
      weight: 800,
      align: 'center',
      color: '#ffffff',
      lineHeight: 1.15,
      letterSpacing: 0
    };
    layer.base.x = cx - 500;
    layer.base.y = cy - 90;
    layer.base.w = 1000;
    layer.base.h = 180;
    layer.base.glow = 0;
    layer.base.glowColor = '#7aa7ff';
  } else if (type === 'image') {
    layer.name = 'Image';
    layer.image = { src: '', fit: 'contain' };
    layer.base.fill = '#1a1f2b';
    layer.base.radius = 16;
  }
  return normalizeLayer(layer);
}

const DEFAULT_PROJECT = () => {
  const project = {
    version: 2,
    name: 'Untitled project',
    width: 1920,
    height: 1080,
    fps: 30,
    duration: 8,
    bg: '#0b0d12',
    bpm: 120,
    layers: []
  };
  return project;
};
