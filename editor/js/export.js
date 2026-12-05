'use strict';

const Export = {
  slug() {
    return (Store.project && Store.project.name || 'beatmotion')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'beatmotion';
  },

  async png() {
    const p = Store.project;
    if (!p) return;
    const c = document.createElement('canvas');
    c.width = p.width;
    c.height = p.height;
    Render.scene(c.getContext('2d'), p, Store.time, {});
    const blob = await new Promise(res => c.toBlob(res, 'image/png'));
    Util.download(blob, `${this.slug()}-${Util.round(Store.time, 2)}s.png`);
  },

  async webm(onProgress) {
    const p = Store.project;
    if (!p) return;
    if (typeof MediaRecorder === 'undefined') {
      throw new Error('MediaRecorder is not supported in this browser');
    }
    const fps = Store.fps();
    const total = Math.max(1, Math.round(Store.duration() * fps));
    const canvas = document.createElement('canvas');
    canvas.width = p.width;
    canvas.height = p.height;
    const ctx = canvas.getContext('2d');
    Render.scene(ctx, p, 0, {});

    let stream;
    let manual = false;
    try {
      stream = canvas.captureStream(0);
      const track = stream.getVideoTracks()[0];
      manual = !!(track && typeof track.requestFrame === 'function');
    } catch (e) { manual = false; }
    if (!manual) stream = canvas.captureStream(fps);

    const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
      .find(m => MediaRecorder.isTypeSupported(m)) || '';
    const rec = new MediaRecorder(stream, mime
      ? { mimeType: mime, videoBitsPerSecond: 12000000 }
      : { videoBitsPerSecond: 12000000 });
    const chunks = [];
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    const stopped = new Promise(res => { rec.onstop = res; });

    rec.start();
    for (let i = 0; i < total; i++) {
      Render.scene(ctx, p, i / fps, {});
      if (manual) stream.getVideoTracks()[0].requestFrame();
      if (onProgress) onProgress(i + 1, total);
      await new Promise(r => setTimeout(r, 1000 / fps));
    }
    await new Promise(r => setTimeout(r, 250));
    rec.stop();
    await stopped;

    Util.download(new Blob(chunks, { type: 'video/webm' }), `${this.slug()}.webm`);
  }
};
