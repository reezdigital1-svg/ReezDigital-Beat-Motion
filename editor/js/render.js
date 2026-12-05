'use strict';

const Render = {
  scene(ctx, project, t, opts = {}) {
    ctx.save();
    ctx.fillStyle = project.bg || '#0b0d12';
    ctx.fillRect(0, 0, project.width, project.height);
    for (const layer of project.layers) {
      if (!layer.visible) continue;
      if (t < layer.start - 1e-6 || t > layer.end + 1e-6) continue;
      try {
        this.layer(ctx, project, layer, t, opts);
      } catch (e) { /* skip broken layer */ }
    }
    ctx.restore();
  },

  layer(ctx, project, layer, t, opts) {
    const p = layer.base;
    const x = valueAt(layer, 'x', t);
    const y = valueAt(layer, 'y', t);
    const w = Math.max(0, valueAt(layer, 'w', t));
    const h = Math.max(0, valueAt(layer, 'h', t));
    const scale = valueAt(layer, 'scale', t);
    const rotation = (valueAt(layer, 'rotation', t) * Math.PI) / 180;
    const opacity = Util.clamp(valueAt(layer, 'opacity', t), 0, 1);

    if (opacity <= 0 || scale === 0) return;
    ctx.save();
    ctx.globalAlpha *= opacity;
    const cx = x + w / 2, cy = y + h / 2;
    ctx.translate(cx, cy);
    if (rotation) ctx.rotate(rotation);
    if (scale !== 1) ctx.scale(scale, scale);
    ctx.translate(-w / 2, -h / 2);

    const shadowBlur = p.shadowBlur || 0;
    if (shadowBlur > 0) {
      ctx.shadowColor = p.shadowColor || 'rgba(0,0,0,0.5)';
      ctx.shadowBlur = shadowBlur;
      ctx.shadowOffsetX = p.shadowX || 0;
      ctx.shadowOffsetY = p.shadowY || 0;
    }

    if (layer.type === 'text') {
      this.text(ctx, layer, w, h, t);
    } else if (layer.type === 'image') {
      this.image(ctx, layer, w, h, t);
    } else {
      this.shape(ctx, layer, w, h, t);
    }
    ctx.restore();

    if (opts.selection && opts.selectedId === layer.id) {
      this.selectionBox(ctx, project, layer, t);
    }
  },

  shape(ctx, layer, w, h, t) {
    const p = layer.base;
    ctx.beginPath();
    if (layer.type === 'rect') {
      const r = Math.min(p.radius || 0, w / 2, h / 2);
      this.roundRect(ctx, 0, 0, w, h, r);
    } else if (layer.type === 'ellipse') {
      ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    } else if (layer.type === 'triangle') {
      ctx.moveTo(w / 2, 0);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
    } else if (layer.type === 'star') {
      this.starPath(ctx, w, h, p.points || 5, p.inner || 0.45);
    }
    if (p.fill) {
      ctx.fillStyle = p.fill;
      ctx.fill();
    }
    if (p.stroke && (p.strokeWidth || 0) > 0) {
      ctx.lineWidth = p.strokeWidth;
      ctx.strokeStyle = p.stroke;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
  },

  text(ctx, layer, w, h, t) {
    const p = layer.base;
    const cfg = layer.text;
    const glow = p.glow || 0;
    if (glow > 0) {
      ctx.shadowColor = p.glowColor || '#7aa7ff';
      ctx.shadowBlur = glow;
    }
    ctx.font = `${cfg.weight} ${cfg.size}px ${cfg.font}`;
    ctx.textBaseline = 'top';
    ctx.textAlign = cfg.align === 'left' ? 'left' : cfg.align === 'right' ? 'right' : 'center';
    ctx.fillStyle = cfg.color || '#ffffff';
    const lines = String(cfg.content).split('\n');
    const lineH = cfg.size * (cfg.lineHeight || 1.15);
    const anchorX = cfg.align === 'left' ? 0 : cfg.align === 'right' ? w : w / 2;
    const totalH = lines.length * lineH;
    let ty = (h - totalH) / 2;
    if ((cfg.letterSpacing || 0) !== 0 && 'letterSpacing' in ctx) {
      ctx.letterSpacing = `${cfg.letterSpacing}px`;
    } else {
      ctx.letterSpacing = '0px';
    }
    for (const line of lines) {
      ctx.fillText(line, anchorX, ty);
      ty += lineH;
    }
    ctx.letterSpacing = '0px';
  },

  image(ctx, layer, w, h, t) {
    const img = ImageCache.get(layer.image && layer.image.src);
    if (layer.base.fill) {
      ctx.fillStyle = layer.base.fill;
      if (layer.base.radius) {
        ctx.beginPath();
        this.roundRect(ctx, 0, 0, w, h, Math.min(layer.base.radius, w / 2, h / 2));
        ctx.fill();
      } else {
        ctx.fillRect(0, 0, w, h);
      }
    }
    if (!img || !img.complete || !img.naturalWidth) return;
    const fit = layer.image.fit || 'contain';
    const ar = img.naturalWidth / img.naturalHeight;
    const boxAr = w / h;
    let dw = w, dh = h;
    if (fit === 'contain' ? ar > boxAr : ar < boxAr) {
      dw = w;
      dh = w / ar;
    } else {
      dh = h;
      dw = h * ar;
    }
    ctx.save();
    if (layer.base.radius && fit === 'cover') {
      ctx.beginPath();
      this.roundRect(ctx, 0, 0, w, h, Math.min(layer.base.radius, w / 2, h / 2));
      ctx.clip();
    }
    ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
    ctx.restore();
  },

  roundRect(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  },

  starPath(ctx, w, h, points, inner) {
    const cx = w / 2, cy = h / 2;
    const ro = Math.min(w, h) / 2;
    const ri = ro * inner;
    for (let i = 0; i < points * 2; i++) {
      const r = i % 2 === 0 ? ro : ri;
      const a = (Math.PI * i) / points - Math.PI / 2;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  },

  selectionBox(ctx, project, layer, t) {
    const x = valueAt(layer, 'x', t);
    const y = valueAt(layer, 'y', t);
    const w = valueAt(layer, 'w', t);
    const h = valueAt(layer, 'h', t);
    const scale = valueAt(layer, 'scale', t) || 1;
    const rotation = (valueAt(layer, 'rotation', t) * Math.PI) / 180;
    const cx = x + w / 2, cy = y + h / 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rotation);
    ctx.scale(scale, scale);
    const bw = Math.max(w, 8), bh = Math.max(h, 8);
    ctx.strokeStyle = '#4f8cff';
    ctx.lineWidth = 2 / scale;
    ctx.setLineDash([6 / scale, 4 / scale]);
    ctx.strokeRect(-bw / 2, -bh / 2, bw, bh);
    ctx.setLineDash([]);
    ctx.fillStyle = '#4f8cff';
    const hs = 8 / scale;
    [
      [-bw / 2, -bh / 2], [bw / 2, -bh / 2],
      [-bw / 2, bh / 2], [bw / 2, bh / 2]
    ].forEach(([hx, hy]) => {
      ctx.fillRect(hx - hs / 2, hy - hs / 2, hs, hs);
    });
    ctx.restore();
  },

  bounds(layer, t) {
    const x = valueAt(layer, 'x', t);
    const y = valueAt(layer, 'y', t);
    const w = Math.max(8, valueAt(layer, 'w', t));
    const h = Math.max(8, valueAt(layer, 'h', t));
    const scale = valueAt(layer, 'scale', t) || 1;
    const rotation = (valueAt(layer, 'rotation', t) * Math.PI) / 180;
    return { x, y, w, h, scale, rotation, cx: x + w / 2, cy: y + h / 2 };
  },

  hitTest(project, layer, t, px, py) {
    const b = this.bounds(layer, t);
    const dx = px - b.cx, dy = py - b.cy;
    const cos = Math.cos(-b.rotation), sin = Math.sin(-b.rotation);
    const lx = (dx * cos - dy * sin) / b.scale + b.w / 2;
    const ly = (dx * sin + dy * cos) / b.scale + b.h / 2;
    if (lx < 0 || ly < 0 || lx > b.w || ly > b.h) return false;
    if (layer.type === 'ellipse') {
      const nx = (lx - b.w / 2) / (b.w / 2);
      const ny = (ly - b.h / 2) / (b.h / 2);
      return nx * nx + ny * ny <= 1;
    }
    if (layer.type === 'triangle') {
      return lx / b.w + ly / b.h >= 1 && (b.w - lx) / b.w + ly / b.h >= 1;
    }
    return true;
  }
};

const ImageCache = {
  map: new Map(),
  get(src) {
    if (!src) return null;
    let img = this.map.get(src);
    if (!img) {
      img = new Image();
      img.decoding = 'async';
      img.src = src;
      img.onload = () => Store.emit('change', 'image');
      this.map.set(src, img);
    }
    return img;
  }
};
