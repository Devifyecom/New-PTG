/* PrintToGift cutout: free, in-browser background remover for photos with a fairly plain background
   (studio backdrop, wall, sky, white/black/colour). The plain-background path needs no network.
   It learns the background colour from the photo's border, flood-fills inwards from the border, and feathers the edge.
   Anything else (people on a busy background) goes to an in-browser AI person cut-out. Failures reject with a message. */
(function () {
  'use strict';
  const PTG = (window.PTG = window.PTG || {});
  const MAX_EDGE = 2000;      // work (and output) at most this wide/tall; plenty for the print area
  const TOL = 42;             // colour distance (0-441) still counted as background
  const SOFT = 26;            // extra distance over which the edge fades out

  function load(blob) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob), img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('We could not read that photo.')); };
      img.src = url;
    });
  }

  /** Dominant colour of the border: most common 32-level bin, averaged. Also returns how uniform the border is. */
  function borderColour(d, w, h) {
    const bins = new Map();
    const take = (x, y) => {
      const i = (y * w + x) * 4, r = d[i], g = d[i + 1], b = d[i + 2];
      const k = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5);
      let e = bins.get(k); if (!e) bins.set(k, (e = { n: 0, r: 0, g: 0, b: 0 }));
      e.n++; e.r += r; e.g += g; e.b += b;
    };
    const band = Math.max(1, Math.round(Math.min(w, h) * 0.01));
    let total = 0;
    for (let x = 0; x < w; x += 2) for (let t = 0; t < band; t++) { take(x, t); take(x, h - 1 - t); total += 2; }
    for (let y = 0; y < h; y += 2) for (let t = 0; t < band; t++) { take(t, y); take(w - 1 - t, y); total += 2; }
    let best = null; bins.forEach((e) => { if (!best || e.n > best.n) best = e; });
    return { r: best.r / best.n, g: best.g / best.n, b: best.b / best.n, share: best.n / total };
  }

  async function plainCutout(blob) {
    const img = await load(blob);
    const s = Math.min(1, MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * s)), h = Math.max(1, Math.round(img.naturalHeight * s));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    const im = ctx.getImageData(0, 0, w, h), d = im.data;

    const bg = borderColour(d, w, h);
    if (bg.share < 0.55) throw new Error('The background is too busy to remove automatically.');

    // squared colour distance to the background colour, per pixel
    const T2 = TOL * TOL, S2 = (TOL + SOFT) * (TOL + SOFT);
    const dist2 = (i) => { const dr = d[i] - bg.r, dg = d[i + 1] - bg.g, db = d[i + 2] - bg.b; return dr * dr + dg * dg + db * db; };

    // flood fill from every border pixel that looks like background (4-connected, iterative)
    const isBg = new Uint8Array(w * h), stack = new Int32Array(w * h);
    let sp = 0;
    const push = (x, y) => { const p = y * w + x; if (!isBg[p] && dist2(p * 4) <= T2) { isBg[p] = 1; stack[sp++] = p; } };
    for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
    for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
    while (sp) {
      const p = stack[--sp], x = p % w, y = (p / w) | 0;
      if (x > 0) push(x - 1, y); if (x < w - 1) push(x + 1, y);
      if (y > 0) push(x, y - 1); if (y < h - 1) push(x, y + 1);
    }

    let bgCount = 0; for (let p = 0; p < isBg.length; p++) bgCount += isBg[p];
    const frac = bgCount / (w * h);
    if (frac < 0.06) throw new Error('We could not find a background to remove in that photo.');
    if (frac > 0.85) throw new Error('The photo looks too close to its background colour to cut out.');

    // drop tiny foreground specks (dust, noise) so the cut-out is clean: foreground islands < 0.15% of the photo
    const minIsland = Math.max(30, Math.round(w * h * 0.0015)), seen = new Uint8Array(w * h);
    for (let p0 = 0; p0 < isBg.length; p0++) {
      if (isBg[p0] || seen[p0]) continue;
      let n = 0; sp = 0; stack[sp++] = p0; seen[p0] = 1; const members = [];
      while (sp) {
        const p = stack[--sp]; n++; if (n <= minIsland) members.push(p);
        const x = p % w, y = (p / w) | 0;
        const nb = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1];
        for (let k = 0; k < 4; k++) { const q = nb[k]; if (q >= 0 && !isBg[q] && !seen[q]) { seen[q] = 1; stack[sp++] = q; } }
      }
      if (n < minIsland) members.forEach((p) => { isBg[p] = 1; });
    }

    // alpha: background -> transparent; foreground pixels touching the background fade by how close their colour is to it
    for (let p = 0; p < isBg.length; p++) {
      const i = p * 4;
      if (isBg[p]) { d[i + 3] = 0; continue; }
      const x = p % w, y = (p / w) | 0;
      const edge = (x > 0 && isBg[p - 1]) || (x < w - 1 && isBg[p + 1]) || (y > 0 && isBg[p - w]) || (y < h - 1 && isBg[p + w]);
      if (edge) {
        const dd = dist2(i);
        if (dd < S2) d[i + 3] = Math.round(255 * Math.max(0.25, (Math.sqrt(dd) - TOL) / SOFT));
      }
    }
    ctx.putImageData(im, 0, 0);
    return new Promise((resolve, reject) => cv.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not save the cut-out.'))), 'image/png'));
  }

  /* People / busy backgrounds: AI person segmentation (MediaPipe selfie segmenter), loaded only when needed and run
     entirely in the browser: the photo never leaves the device. */
  const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
  const MODEL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';
  let segPromise = null;
  function segmenter() {
    if (!segPromise) {
      segPromise = (async () => {
        const m = await import(MP + '/vision_bundle.mjs');
        const fs = await m.FilesetResolver.forVisionTasks(MP + '/wasm');
        return m.ImageSegmenter.createFromOptions(fs, { baseOptions: { modelAssetPath: MODEL }, runningMode: 'IMAGE', outputConfidenceMasks: true });
      })();
      segPromise.catch(() => { segPromise = null; });   // allow a retry after a network failure
    }
    return segPromise;
  }
  async function personCutout(blob) {
    const img = await load(blob);
    const s = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * s)), h = Math.max(1, Math.round(img.naturalHeight * s));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    let seg;
    try { seg = await segmenter(); } catch (e) { throw new Error('The background remover could not load. Check your connection.'); }
    const res = seg.segment(cv), mask = res.confidenceMasks[0], a = mask.getAsFloat32Array();
    const im = ctx.getImageData(0, 0, w, h), d = im.data;
    if (a.length !== w * h) { mask.close(); throw new Error('Could not cut out that photo.'); }
    let fg = 0;
    for (let p = 0; p < a.length; p++) {
      const v = a[p];
      if (v > 0.5) fg++;
      d[p * 4 + 3] = Math.round(255 * Math.min(1, Math.max(0, (v - 0.35) / 0.3)));   // soft edge
    }
    mask.close();
    const frac = fg / a.length;
    if (frac < 0.03) throw new Error('We could not find a person in that photo.');
    ctx.putImageData(im, 0, 0);
    return new Promise((resolve, reject) => cv.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not save the cut-out.'))), 'image/png'));
  }

  /** Plain background first (exact, instant); anything else goes to the AI person cut-out. */
  async function cutout(blob) {
    try { return await plainCutout(blob); } catch (e) { /* not a plain background: try the person cut-out */ }
    return personCutout(blob);
  }

  PTG.cutout = cutout;
})();
