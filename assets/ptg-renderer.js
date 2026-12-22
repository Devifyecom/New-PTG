/* PrintToGift renderer: draws the 5-photo artwork and the product mockups with the HTML5 Canvas API.
   The SAME art() function produces the on-screen preview and the high-resolution production file,
   because every coordinate is a fraction of the artwork size. */
(function () {
  'use strict';
  const PTG = (window.PTG = window.PTG || {});
  const BASE_W = 800, BASE_H = 900; // mockup design space

  /* ---------- per-keepsake print specs ---------- */
  const KINDS = {
    tee: { aspect: 0.8, prodWidthPx: 3600, label: 'T-Shirt' },
    hoodie: { aspect: 0.8, prodWidthPx: 3600, label: 'Hoodie' },
    blanket: { aspect: 0.75, prodWidthPx: 3600, label: 'Blanket' },
    towel: { aspect: 0.6, prodWidthPx: 3000, label: 'Beach Towel' },
    frame: { aspect: 1.25, prodWidthPx: 3600, label: 'Framed Wall Art' },
  };
  function aspectFor(kind, sizeLabel) {
    if (kind === 'frame') { // e.g. 24″ x 18″ (Horizontal): width / height, flipped when the label says Vertical
      const m = String(sizeLabel || '').match(/(\d+(?:\.\d+)?)\D{1,6}?(\d+(?:\.\d+)?)/);
      if (m) { const w = +m[1], h = +m[2]; const r = Math.max(w, h) / Math.min(w, h); return /vertical|portrait/i.test(sizeLabel) ? 1 / r : (w >= h ? r : 1 / r); }
    }
    if (kind === 'blanket') {
      const m = String(sizeLabel || '').match(/(\d{2,3})\s*[x×]\s*(\d{2,3})/i);
      if (m) { const w = +m[1], h = +m[2]; return Math.min(w, h) / Math.max(w, h); }
    }
    return (KINDS[kind] || KINDS.tee).aspect;
  }

  /* ---------- collage layouts: [x,y,w,h] in collage-local units; heart = {cx,cy,s} ---------- */
  const LAYOUTS = {
    /* hero = the 5-face family pattern: two faces behind at the top (left / right), three in front along the bottom with the biggest in the middle. No heart. */
    hero: { cluster: true, order: [1, 2, 3, 4, 0] }, // slots come from CLUSTER_REF (5 body cards laid out like the family reference picture)
    split: { slots: [[0, 0, 0.58, 0.64], [0.58, 0.2, 0.42, 0.44], [0, 0.64, 0.5, 0.36], [0.5, 0.64, 0.5, 0.36]], heart: { cx: 0.83, cy: 0.09, s: 0.24 } },
    mosaic: { slots: [[0.2, 0.18, 0.6, 0.54], [0, 0, 0.5, 0.26], [0.5, 0, 0.5, 0.26], [0, 0.72, 1, 0.28]], heart: { cx: 0.82, cy: 0.44, s: 0.26 } },
  };
  const COLLAGE = { x: 0.04, y: 0.15, w: 0.92, h: 0.7 };

  /* the 5-card family cluster: each card is a 3:4 head-and-body picture; boxes are in the reference picture's pixels (slot 0 = front-centre, 1 top-left, 2 top-right, 3 bottom-left, 4 bottom-right),
     overlapping exactly like the family reference so bodies tuck behind each other. */
  const CLUSTER_REF = [[330, 907, 520, 693], [40, 400, 600, 800], [520, 410, 630, 840], [0, 800, 600, 800], [640, 880, 540, 720]];
  const CLUSTER_BOX = { x: 0, y: 400, w: 1180, h: 1200 };
  /* Fewer than 5 photos: the design adapts instead of leaving empty holes. Boxes are in the same reference pixels as CLUSTER_REF;
     the j-th filled photo (in slot order) takes boxes[j]; `order` = drawing order (back to front) as indexes into that list. */
  const ADAPT = {
    1: { boxes: [[0, 400, 900, 1200]], order: [0] },
    2: { boxes: [[0, 480, 640, 853], [500, 420, 640, 853]], order: [1, 0] },
    3: { boxes: [[300, 640, 560, 747], [0, 400, 560, 747], [600, 400, 560, 747]], order: [1, 2, 0] },
    4: { boxes: [[0, 800, 580, 773], [60, 400, 520, 693], [580, 400, 520, 693], [580, 800, 580, 773]], order: [1, 2, 3, 0] },
  };
  const boundsOf = (bs) => { const x = Math.min(...bs.map((b) => b[0])), y = Math.min(...bs.map((b) => b[1])); return { x, y, w: Math.max(...bs.map((b) => b[0] + b[2])) - x, h: Math.max(...bs.map((b) => b[1] + b[3])) - y }; };
  /** Slot indexes (0-4) that currently hold a customer photo. */
  const activeSlots = (photos) => (photos || []).slice(0, 5).map((p, i) => (p && p.img ? i : -1)).filter((i) => i >= 0);
  const adaptiveFor = (active) => (active && active.length > 0 && active.length < 5 ? ADAPT[active.length] : null);
  function clusterRects(aspect, refBoxes, gbox) { // aspect = W/H; work in H = 1 units
    refBoxes = refBoxes || CLUSTER_REF; gbox = gbox || CLUSTER_BOX;
    const wide = aspect > 1.05;
    const availW = wide ? aspect * 0.62 : COLLAGE.w * aspect, availH = wide ? 0.76 : COLLAGE.h;
    const s = Math.min(availW / gbox.w, availH / gbox.h);
    const ox = (aspect - gbox.w * s) / 2, oy = (wide ? 0.15 : COLLAGE.y) + (availH - gbox.h * s) / 2;
    return refBoxes.map((b) => ({ x: (ox + (b[0] - gbox.x) * s) / aspect, y: oy + (b[1] - gbox.y) * s, w: b[2] * s / aspect, h: b[3] * s }));
  }

  /** Slot rectangles in ART units (0..1 of artwork width/height). Index 4 is the heart bounding box. */
  function slotRects(layoutId, aspect, active) {
    const L = LAYOUTS[layoutId] || LAYOUTS.hero;
    const toArt = (r) => ({ x: COLLAGE.x + r[0] * COLLAGE.w, y: COLLAGE.y + r[1] * COLLAGE.h, w: r[2] * COLLAGE.w, h: r[3] * COLLAGE.h });
    if (L.cluster) {
      const A = adaptiveFor(active);
      if (!A) return clusterRects(aspect);
      const rs = clusterRects(aspect, A.boxes, boundsOf(A.boxes)), out = [];
      active.forEach((slot, j) => { out[slot] = rs[j]; });
      return out;
    }
    const rects = L.slots.map(toArt);
    if (L.cluster) return clusterRects(aspect);
    if (!L.heart) return rects;
    // heart is square in PIXELS: s is a fraction of collage width.
    const hw = L.heart.s * COLLAGE.w, hh = hw * aspect;
    rects.push({ x: COLLAGE.x + L.heart.cx * COLLAGE.w - hw / 2, y: COLLAGE.y + L.heart.cy * COLLAGE.h - hh / 2, w: hw, h: hh, heart: true });
    return rects;
  }

  const layoutOf = (id) => LAYOUTS[id] || LAYOUTS.hero;
  /** Slot indexes from front to back (for hit-testing). */
  const hitOrder = (id, active) => { const A = layoutOf(id).cluster && adaptiveFor(active); return (A ? A.order.map((j) => active[j]) : (layoutOf(id).order || [1, 2, 3, 0, 4])).slice().reverse(); };
  const hasHeart = (id) => !!layoutOf(id).heart;
  /** Number of photo slots every layout offers: always 5. */
  const slotCount = () => 5;

  /* ---------- helpers ---------- */
  function rr(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function heartPath(ctx, x, y, w, h) {
    ctx.beginPath();
    ctx.moveTo(x + w / 2, y + h * 0.95);
    ctx.bezierCurveTo(x - w * 0.15, y + h * 0.55, x + w * 0.05, y - h * 0.05, x + w / 2, y + h * 0.28);
    ctx.bezierCurveTo(x + w * 0.95, y - h * 0.05, x + w * 1.15, y + h * 0.55, x + w / 2, y + h * 0.95);
    ctx.closePath();
  }
  function shade(hex, amt) {
    const h = hex.replace('#', '');
    const c = [0, 2, 4].map((i) => Math.max(0, Math.min(255, parseInt(h.substr(i, 2), 16) + amt)));
    return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
  }
  function imgSize(img) { return { w: img.naturalWidth || img.width, h: img.naturalHeight || img.height }; }

  /** Cover-fit an image in rect with user zoom/offset. Offsets are clamped so the slot is never left empty. */
  function drawPhoto(ctx, img, rect, adj) {
    const { w: iw, h: ih } = imgSize(img);
    if (!iw || !ih) return;
    const zoom = Math.max(1, (adj && adj.zoom ? adj.zoom : 100) / 100);
    const scale = Math.max(rect.w / iw, rect.h / ih) * zoom;
    const dw = iw * scale, dh = ih * scale;
    const maxX = Math.max(0, (dw - rect.w) / 2), maxY = Math.max(0, (dh - rect.h) / 2);
    const ox = ((adj && adj.x) || 0) / 100 * maxX, oy = ((adj && adj.y) || 0) / 100 * maxY;
    ctx.drawImage(img, rect.x + (rect.w - dw) / 2 + ox, rect.y + (rect.h - dh) / 2 + oy, dw, dh);
  }

  const SAMPLE_PAL = [['#ffd6a5', '#6ec6ff'], ['#caffbf', '#7aa7ff'], ['#ffc6ff', '#fdc77c'], ['#bdb2ff', '#ffadad'], ['#a0c4ff', '#ffd6a5']];
  function drawPlaceholder(ctx, rect, i, sample, unit) {
    const p = SAMPLE_PAL[i % SAMPLE_PAL.length];
    const g = ctx.createLinearGradient(rect.x, rect.y, rect.x + rect.w, rect.y + rect.h);
    g.addColorStop(0, sample ? p[0] : '#3a342f'); g.addColorStop(1, sample ? p[1] : '#241f1b');
    ctx.fillStyle = g; ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    const cx = rect.x + rect.w / 2, m = Math.min(rect.w, rect.h);
    ctx.fillStyle = sample ? 'rgba(40,30,30,.28)' : 'rgba(255,255,255,.16)';
    ctx.beginPath(); ctx.arc(cx, rect.y + rect.h * 0.4, m * 0.16, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx, rect.y + rect.h * 0.9, m * 0.3, m * 0.3, 0, Math.PI, 0); ctx.fill();
    if (!sample) {
      ctx.fillStyle = 'rgba(255,255,255,.75)';
      ctx.font = '700 ' + Math.max(10, m * 0.16) + 'px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('#' + (i + 1), cx, rect.y + rect.h * 0.62 );
    }
  }

  let dotPattern = {};
  function halftone(ctx, W, H) {
    const period = Math.max(3, Math.round(W * 0.006));
    const key = period;
    if (!dotPattern[key]) {
      const c = document.createElement('canvas'); c.width = c.height = period;
      const x = c.getContext('2d'); x.fillStyle = 'rgba(0,0,0,.22)';
      x.beginPath(); x.arc(period / 2, period / 2, period * 0.28, 0, 7); x.fill();
      dotPattern[key] = c;
    }
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = ctx.createPattern(dotPattern[key], 'repeat');
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  function fitText(ctx, text, font, maxW, maxSize) {
    let size = maxSize;
    ctx.font = font(size);
    const w = ctx.measureText(text).width;
    if (w > maxW) size = Math.floor(size * (maxW / w));
    return size;
  }

  /**
   * Draw the artwork. design = { kind, sizeLabel, occasion, headline, subtitle, glow(hex), photos[5]: {img,zoom,x,y}|null, sample }
   * Returns a canvas of the requested pixel width.
   */
  /* ---------- free-form ("Customise") layers: { k:'img', img, x, y, w, rot, flip } and { k:'text', text, x, y, size, rot, color, font, outline }.
     x is a fraction of the art width, y a fraction of its height (both the layer's centre), w / size fractions of the width, rot in degrees. ---------- */
  const FREE_FONTS = { display: '"Cinzel Decorative", Georgia, serif', classic: '"Cinzel", Georgia, serif', serif: '"Playfair Display", Georgia, serif', sans: '"Plus Jakarta Sans", Arial, sans-serif' };
  const freeFont = (l, px) => (l.font === 'sans' ? '800 ' : l.font === 'serif' ? '700 ' : '900 ') + px + 'px ' + (FREE_FONTS[l.font] || FREE_FONTS.display);
  let measureCtx;
  function freeBox(l, W, H) {
    if (l.k === 'text') {
      measureCtx = measureCtx || document.createElement('canvas').getContext('2d');
      const px = Math.max(4, l.size * W); measureCtx.font = freeFont(l, px);
      const lines = String(l.text || ' ').split('\n'), w = Math.max.apply(null, lines.map((t) => measureCtx.measureText(t).width)) + px * 0.3;
      return { cx: l.x * W, cy: l.y * H, w, h: px * 1.2 * lines.length + px * 0.2, rot: l.rot || 0, px, lines };
    }
    const iw = (l.img && (l.img.naturalWidth || l.img.width)) || 1, ih = (l.img && (l.img.naturalHeight || l.img.height)) || 1, w = Math.max(4, l.w * W);
    return { cx: l.x * W, cy: l.y * H, w, h: w * ih / iw, rot: l.rot || 0 };
  }
  function drawFree(ctx, W, H, free) {
    (free.layers || []).forEach((l) => {
      if (l.k !== 'text' && !(l.img && (l.img.complete !== false))) return;
      const b = freeBox(l, W, H);
      ctx.save(); ctx.translate(b.cx, b.cy); ctx.rotate((b.rot * Math.PI) / 180);
      if (l.k === 'text') {
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = freeFont(l, b.px); ctx.lineJoin = 'round';
        b.lines.forEach((t, i) => {
          const y = (i - (b.lines.length - 1) / 2) * b.px * 1.2;
          if (l.outline) { ctx.lineWidth = b.px * 0.16; ctx.strokeStyle = l.outline === true ? '#111' : l.outline; ctx.strokeText(t, 0, y); }
          ctx.fillStyle = l.color || '#ffffff'; ctx.fillText(t, 0, y);
        });
      } else {
        if (l.flip) ctx.scale(-1, 1);
        ctx.drawImage(l.img, -b.w / 2, -b.h / 2, b.w, b.h);
      }
      ctx.restore();
    });
  }

  function art(design, widthPx) {
    const aspect = aspectFor(design.kind, design.sizeLabel);
    const W = Math.round(widthPx), H = Math.round(widthPx / aspect);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    const full = design.kind === 'blanket' || design.kind === 'towel';
    const glow = design.glow || '#F4C84A';
    const occ = PTG.occasion ? PTG.occasion(design.occasion) : { layout: 'hero' };

    // background panel
    ctx.save();
    // on garments the chosen template prints straight onto the shirt/hoodie: no dark box behind it (transparent PNG)
    const bare = (!!design.bg || !!design.free) && (design.kind === 'tee' || design.kind === 'hoodie'); c._bare = bare;
    if (!full) { rr(ctx, 0, 0, W, H, W * 0.035); ctx.clip(); }
    if (!bare) {
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#201a16'); bg.addColorStop(1, '#0f0d0c');
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
      const rg = ctx.createRadialGradient(W * 0.5, H * 0.45, W * 0.1, W * 0.5, H * 0.45, W * 0.8);
      rg.addColorStop(0, glow + '40'); rg.addColorStop(1, glow + '00');
      ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);
    }
    // optional customer-chosen backdrop art (cover-fit, centred), drawn behind the collage
    const bgImg = design.bg ? bgImage(design.bg) : null;
    if (bgImg) {
      const k = Math.max(W / bgImg.width, H / bgImg.height);
      ctx.drawImage(bgImg, (W - bgImg.width * k) / 2, (H - bgImg.height * k) / 2, bgImg.width * k, bgImg.height * k);
    }

    // free-form design ("Customise"): the customer's own images + text replace the collage and headline
    if (design.free) {
      drawFree(ctx, W, H, design.free);
      ctx.restore();
      if (full) { ctx.save(); ctx.setLineDash([W * 0.02, W * 0.012]); ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = Math.max(1, W * 0.003); rr(ctx, W * 0.03, W * 0.03, W * 0.94, H - W * 0.06, W * 0.03); ctx.stroke(); ctx.restore(); }
      return c;
    }

    // collage layer
    const layer = document.createElement('canvas'); layer.width = W; layer.height = H;
    const lc = layer.getContext('2d');
    const LY = layoutOf(occ.layout), cluster = !!LY.cluster;
    const active = activeSlots(design.photos), A = cluster ? adaptiveFor(active) : null; // 1-4 photos: a layout made for exactly that many
    const rects = slotRects(occ.layout, aspect, A ? active : null);
    const pxRects = rects.map((r) => (r ? { x: r.x * W, y: r.y * H, w: r.w * W, h: r.h * H, heart: r.heart } : null));
    const order = A ? A.order.map((j) => active[j]) : (cluster ? LY.order : [1, 2, 3, 0]); // supporting photos first, star photo on top
    order.forEach((i) => {
      const r = pxRects[i], ph = design.photos && design.photos[i];
      if (i === 5 && !(ph && ph.img)) return; // the top photo is optional
      lc.save(); rr(lc, r.x, r.y, r.w, r.h, W * 0.012); lc.clip();
      if (ph && ph.img) drawPhoto(lc, ph.img, r, ph); else if (i < 5) drawPlaceholder(lc, r, i, design.sample);
      lc.restore();
    });
    // soft glowing edge on the star photo
    if (!cluster) {
      lc.save(); lc.shadowColor = glow; lc.shadowBlur = W * 0.03; lc.strokeStyle = glow + '99'; lc.lineWidth = W * 0.004;
      rr(lc, pxRects[0].x, pxRects[0].y, pxRects[0].w, pxRects[0].h, W * 0.012); lc.stroke(); lc.restore();
    }
    if (cluster) { // bodies fade out softly at the bottom, like the reference picture
      const bot = Math.max(...pxRects.filter(Boolean).map((r) => r.y + r.h)), top = bot - H * 0.09;
      const fg = lc.createLinearGradient(0, top, 0, bot); fg.addColorStop(0, 'rgba(0,0,0,0)'); fg.addColorStop(1, 'rgba(0,0,0,1)');
      lc.save(); lc.globalCompositeOperation = 'destination-out'; lc.fillStyle = fg; lc.fillRect(0, top, W, bot - top + 2); lc.restore();
    }
    halftone(lc, W, H);
    if (cluster) { ctx.save(); ctx.shadowColor = glow; ctx.shadowBlur = W * 0.025; ctx.drawImage(layer, 0, 0); ctx.restore(); }
    ctx.drawImage(layer, 0, 0);

    if (cluster) { // little star sparkles like the reference
      [[0.27, 0.15, 0.04], [0.14, 0.24, 0.032], [0.88, 0.22, 0.04], [0.73, 0.14, 0.034]].forEach((s) => {
        const sx = s[0] * W, sy = s[1] * H, sr = s[2] * W;
        ctx.save(); ctx.translate(sx, sy); ctx.fillStyle = '#fff'; ctx.shadowColor = glow; ctx.shadowBlur = sr * 0.9;
        ctx.beginPath();
        for (let k = 0; k < 8; k++) { const a = (Math.PI / 4) * k, rr2 = k % 2 ? sr * 0.22 : sr; ctx.lineTo(Math.cos(a) * rr2, Math.sin(a) * rr2); }
        ctx.closePath(); ctx.fill(); ctx.restore();
      });
    }
    if (!cluster) {
    // heart photo (slot #5)
      const hr = pxRects[4], ph5 = design.photos && design.photos[4];
      ctx.save();
      ctx.shadowColor = glow; ctx.shadowBlur = W * 0.05;
      heartPath(ctx, hr.x, hr.y, hr.w, hr.h); ctx.fillStyle = '#000'; ctx.fill();
      ctx.restore();
      ctx.save(); heartPath(ctx, hr.x, hr.y, hr.w, hr.h); ctx.clip();
      if (ph5 && ph5.img) drawPhoto(ctx, ph5.img, hr, ph5); else drawPlaceholder(ctx, hr, 4, design.sample);
      ctx.restore();
      ctx.save(); heartPath(ctx, hr.x, hr.y, hr.w, hr.h); ctx.strokeStyle = glow; ctx.lineWidth = W * 0.008; ctx.shadowColor = glow; ctx.shadowBlur = W * 0.02; ctx.stroke(); ctx.restore();

      // lightning bolt accent
      ctx.save(); ctx.translate(hr.x + hr.w * 0.78, hr.y + hr.h * 0.78); const bs = W * 0.07;
      ctx.fillStyle = glow; ctx.globalAlpha = 0.9; ctx.shadowColor = glow; ctx.shadowBlur = W * 0.02;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(bs * 0.5, 0); ctx.lineTo(bs * 0.28, bs * 0.55); ctx.lineTo(bs * 0.7, bs * 0.55); ctx.lineTo(bs * 0.05, bs * 1.5); ctx.lineTo(bs * 0.22, bs * 0.78); ctx.lineTo(-bs * 0.15, bs * 0.78); ctx.closePath(); ctx.fill(); ctx.restore();
    }

    // headline + subtitle
    const hl = String(design.headline || '').toUpperCase(), sb = String(design.subtitle || '').toUpperCase();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const hFont = (s) => '900 ' + s + 'px "Cinzel Decorative", "Cinzel", Georgia, serif';
    const sFont = (s) => '900 ' + s + 'px "Cinzel", Georgia, serif';
    if (hl) {
      const s = fitText(ctx, hl, hFont, W * 0.92, H * 0.065);
      ctx.font = hFont(s);
      const y = H * 0.085;
      ctx.lineJoin = 'round'; ctx.lineWidth = s * 0.16; ctx.strokeStyle = '#1b0d00';
      ctx.shadowColor = glow; ctx.shadowBlur = s * 0.35; ctx.strokeText(hl, W / 2, y); ctx.shadowBlur = 0;
      const g = ctx.createLinearGradient(0, y - s / 2, 0, y + s / 2);
      g.addColorStop(0, '#fff6d6'); g.addColorStop(0.45, glow); g.addColorStop(1, shade(glow.length === 7 ? glow : '#F4C84A', -70));
      ctx.fillStyle = g; ctx.fillText(hl, W / 2, y);
    }
    if (sb) {
      const s = fitText(ctx, sb, sFont, W * 0.9, H * 0.05);
      ctx.font = sFont(s);
      const y = H * 0.925;
      ctx.lineJoin = 'round'; ctx.lineWidth = s * 0.2; ctx.strokeStyle = '#000'; ctx.strokeText(sb, W / 2, y);
      ctx.fillStyle = '#f7f2ea'; ctx.fillText(sb, W / 2, y);
    }
    ctx.restore();

    if (full) { // dashed inset border like a stitched edge
      ctx.save(); ctx.setLineDash([W * 0.02, W * 0.012]); ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = Math.max(1, W * 0.003);
      rr(ctx, W * 0.03, W * 0.03, W * 0.94, H - W * 0.06, W * 0.03); ctx.stroke(); ctx.restore();
    }
    return c;
  }

  /* ---------- product mockups (vector, drawn in an 800x900 design space) ---------- */
  function fabricShade(ctx, hex) {
    const g = ctx.createLinearGradient(0, 100, 0, 820);
    g.addColorStop(0, 'rgba(255,255,255,.10)'); g.addColorStop(0.5, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,.16)');
    ctx.fillStyle = g; ctx.fill();
  }
  const MOCK = {
    tee(ctx, hex) {
      const p = new Path2D('M300 100 Q400 150 500 100 L660 160 L780 330 L670 395 L610 325 L610 810 L190 810 L190 325 L130 395 L20 330 L140 160 Z');
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.25)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 18; ctx.fillStyle = hex; ctx.fill(p); ctx.restore();
      ctx.save(); ctx.clip(p); fabricShade(ctx, hex); ctx.fill(p);
      ctx.strokeStyle = 'rgba(0,0,0,.12)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(190, 325); ctx.lineTo(140, 160); ctx.moveTo(610, 325); ctx.lineTo(660, 160); ctx.stroke(); ctx.restore();
      ctx.fillStyle = shade(hex, -38); ctx.beginPath(); ctx.moveTo(300, 100); ctx.quadraticCurveTo(400, 195, 500, 100); ctx.quadraticCurveTo(400, 150, 300, 100); ctx.fill();
      return { x: 218, y: 200, w: 364, h: 455, r: 10 };
    },
    hoodie(ctx, hex) {
      const body = new Path2D('M285 150 Q400 205 515 150 L610 185 L610 820 L190 820 L190 185 Z');
      const sl = new Path2D('M190 190 L100 235 L48 720 L140 735 L190 440 Z'); const sr = new Path2D('M610 190 L700 235 L752 720 L660 735 L610 440 Z');
      const hood = new Path2D('M275 160 C255 20 545 20 525 160 Q400 225 275 160 Z');
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.25)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 18; ctx.fillStyle = hex;
      [sl, sr, body, hood].forEach((q) => ctx.fill(q)); ctx.restore();
      ctx.save(); [sl, sr, body].forEach((q) => { ctx.save(); ctx.clip(q); fabricShade(ctx, hex); ctx.fill(q); ctx.restore(); }); ctx.restore();
      ctx.fillStyle = shade(hex, -32); ctx.beginPath(); ctx.moveTo(300, 140); ctx.quadraticCurveTo(400, 215, 500, 140); ctx.quadraticCurveTo(400, 70, 300, 140); ctx.fill();
      ctx.strokeStyle = shade(hex, -45); ctx.lineWidth = 3; ctx.stroke(hood);
      ctx.fillStyle = 'rgba(0,0,0,.10)'; rr(ctx, 285, 650, 230, 110, 18); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(365, 200); ctx.lineTo(362, 300); ctx.moveTo(435, 200); ctx.lineTo(438, 300); ctx.stroke();
      return { x: 250, y: 235, w: 300, h: 375, r: 10 };
    },
    blanket(ctx, hex, aspect) {
      aspect = aspect || 0.75;
      let w = 520, h = 520 / aspect; if (h > 740) { h = 740; w = h * aspect; }
      const x = (BASE_W - w) / 2, y = (BASE_H - h) / 2;
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.28)'; ctx.shadowBlur = 32; ctx.shadowOffsetY = 20;
      ctx.fillStyle = '#f2ece2'; rr(ctx, x - 14, y - 14, w + 28, h + 28, 34); ctx.fill(); ctx.restore();
      ctx.strokeStyle = 'rgba(0,0,0,.06)'; ctx.lineWidth = 2; rr(ctx, x - 14, y - 14, w + 28, h + 28, 34); ctx.stroke();
      ctx.fillStyle = hex; rr(ctx, x, y, w, h, 22); ctx.fill();
      return { x, y, w, h, r: 22, corner: true };
    },
    towel(ctx, hex) {
      const h = 740, w = h * 0.6, x = (BASE_W - w) / 2, y = (BASE_H - h) / 2;
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.28)'; ctx.shadowBlur = 32; ctx.shadowOffsetY = 20;
      ctx.fillStyle = hex; rr(ctx, x - 6, y - 6, w + 12, h + 12, 12); ctx.fill(); ctx.restore();
      ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(x - 6, y - 6, w + 12, 10); ctx.fillRect(x - 6, y + h - 4, w + 12, 10);
      ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.setLineDash([3, 6]); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x - 6, y + 14); ctx.lineTo(x + w + 6, y + 14); ctx.moveTo(x - 6, y + h - 8); ctx.lineTo(x + w + 6, y + h - 8); ctx.stroke(); ctx.setLineDash([]);
      return { x, y: y + 20, w, h: h - 36, r: 4 };
    },
    frame(ctx, hex, aspect) {
      aspect = aspect || 1.25;
      let w = 600, h = w / aspect; if (h > 560) { h = 560; w = h * aspect; }
      const bw = 26, mat = 22, ow = w + 2 * (bw + mat), oh = h + 2 * (bw + mat);
      const ox = (BASE_W - ow) / 2, oy = (BASE_H - oh) / 2 - 10;
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.34)'; ctx.shadowBlur = 34; ctx.shadowOffsetY = 22;
      ctx.fillStyle = hex; rr(ctx, ox, oy, ow, oh, 4); ctx.fill(); ctx.restore();
      ctx.strokeStyle = shade(hex, -40); ctx.lineWidth = 2; rr(ctx, ox, oy, ow, oh, 4); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 2; rr(ctx, ox + 5, oy + 5, ow - 10, oh - 10, 2); ctx.stroke();
      ctx.fillStyle = '#f6f3ee'; ctx.fillRect(ox + bw, oy + bw, ow - 2 * bw, oh - 2 * bw);
      ctx.fillStyle = 'rgba(0,0,0,.10)'; ctx.fillRect(ox + bw, oy + bw, ow - 2 * bw, 4);
      return { x: ox + bw + mat, y: oy + bw + mat, w, h, r: 2 };
    },
  };

  function placeArt(ctx, pr, artCanvas) {
    ctx.save(); rr(ctx, pr.x, pr.y, pr.w, pr.h, pr.r || 8); ctx.clip();
    ctx.drawImage(artCanvas, pr.x, pr.y, pr.w, pr.h);
    // fabric ink feel
    if (!artCanvas._bare) { ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = 'rgba(255,248,235,.12)'; ctx.fillRect(pr.x, pr.y, pr.w, pr.h); }
    ctx.restore();
    if (pr.corner) { // folded corner like the reference blanket
      ctx.save(); ctx.fillStyle = '#f4efe6'; ctx.shadowColor = 'rgba(0,0,0,.25)'; ctx.shadowBlur = 10;
      const s = pr.w * 0.22; ctx.beginPath(); ctx.moveTo(pr.x + pr.w - s, pr.y); ctx.quadraticCurveTo(pr.x + pr.w - s * 0.2, pr.y + s * 0.2, pr.x + pr.w, pr.y + s); ctx.lineTo(pr.x + pr.w, pr.y); ctx.closePath(); ctx.fill(); ctx.restore();
    }
  }

  /* ---------- real blank-product photos (900x900 JPGs from the theme) and sample face cut-outs ---------- */
  const BLACK = '#1c1b1a', MK = 800 / 900, MOY = 50; // photo is drawn 800x800 centred in the 800x900 design space
  // print areas in photo pixels
  const PHOTO_AREA = { tee: { x: 290, y: 228, w: 330 }, hoodie: { x: 319, y: 282, w: 262 }, blanket: { cx: 450, cy: 437, w: 555, maxH: 740 }, frame: { x: 143, y: 205, w: 614, h: 490 } };
  const assets = { mock: {}, faces: [null, null, null, null, null], ready: null, bg: {} };
  /** Backdrop art n (1-based, from catalog assets.backgrounds). Loads on first use; returns the image once ready, else null (a redraw is triggered when it arrives). */
  function bgImage(n) {
    const list = (PTG.catalog && PTG.catalog.assets && PTG.catalog.assets.backgrounds) || [];
    const e = list[n - 1]; if (!e) return null;
    let s = assets.bg[n];
    if (!s) { s = assets.bg[n] = { img: null, p: loadImg(e.full).then((i) => { s.img = i; if (i && PTG.emit) PTG.emit('ptg:assets'); return i; }) }; }
    return s.img;
  }
  function bgReady(design) { bgImage(design.bg || 0); const s = design.bg && assets.bg[design.bg]; return s ? s.p : Promise.resolve(); }
  function loadImg(url) {
    return new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = url; });
  }
  function assetsReady() {
    if (!assets.ready) {
      const a = (PTG.catalog && PTG.catalog.assets) || {};
      const jobs = Object.keys(a.mockups || {}).map((k) => loadImg(a.mockups[k]).then((i) => { assets.mock[k] = i; }));
      (a.faces || []).slice(0, 22).forEach((u, n) => jobs.push(loadImg(u).then((i) => { assets.faces[n] = i; })));
      assets.ready = Promise.all(jobs).then(() => PTG.emit && PTG.emit('ptg:assets'));
    }
    return assets.ready;
  }
  /** The real (black) blank-product photo recoloured to `hex`, keeping its folds, edges and shadows. Cached per product + colour. */
  const tintCache = {};
  function tintedMock(kind, img, hex) {
    const key = kind + hex;
    if (tintCache[key]) return tintCache[key];
    const c = document.createElement('canvas'); c.width = img.naturalWidth || img.width; c.height = img.naturalHeight || img.height;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    let id; try { id = x.getImageData(0, 0, c.width, c.height); } catch (e) { return (tintCache[key] = img); } // tainted canvas: fall back to the original photo
    const d = id.data, tr = parseInt(hex.slice(1, 3), 16), tg = parseInt(hex.slice(3, 5), 16), tb = parseInt(hex.slice(5, 7), 16);
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const t = Math.min(1, Math.max(0, (lum - 50) / 190));              // 0 = garment, 1 = white studio background
      const s = Math.min(1, Math.max(0, (lum - 8) / 52));                // fabric detail inside the dark garment
      const shade = 0.78 + 0.34 * s;
      d[i] = (tr * shade) * (1 - t) + 255 * t; d[i + 1] = (tg * shade) * (1 - t) + 255 * t; d[i + 2] = (tb * shade) * (1 - t) + 255 * t;
    }
    x.putImageData(id, 0, 0);
    return (tintCache[key] = c);
  }
  /** Draw the real blank-product photo when we have one for this product + colour. Returns the print rect (design space) or null. */
  function photoMock(ctx, d, aspect) {
    const img = assets.mock[d.kind], A = PHOTO_AREA[d.kind];
    if (!img || !A) return null;
    const hex = d.colorHex || BLACK, isBlack = hex === BLACK;
    let r;
    if (d.kind === 'tee' || d.kind === 'hoodie') { r = { x: A.x, y: A.y, w: A.w, h: A.w / aspect }; }
    else if (d.kind === 'blanket') { let w = A.w, h = w / aspect; if (h > A.maxH) { h = A.maxH; w = h * aspect; } r = { x: A.cx - w / 2, y: A.cy - h / 2, w, h }; }
    else if (d.kind === 'frame') { if (Math.abs(aspect - A.w / A.h) > 0.12) return null; r = A; }
    else return null;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, BASE_W, BASE_H);
    const shown = d.kind === 'blanket' || isBlack || !/^#[0-9a-f]{6}$/i.test(hex) ? img : tintedMock(d.kind, img, hex);
    ctx.drawImage(shown, 0, MOY, BASE_W, BASE_W);
    return { x: r.x * MK, y: r.y * MK + MOY, w: r.w * MK, h: r.h * MK, r: 3 };
  }

  function drawProduct(ctx, d, artCanvas) {
    const hex = d.colorHex || '#1c1b1a', aspect = aspectFor(d.kind, d.sizeLabel);
    const pr = photoMock(ctx, d, aspect) || MOCK[d.kind](ctx, hex, aspect);
    placeArt(ctx, pr, artCanvas);
    return pr;
  }

  function weave(ctx, w, h, hex) {
    ctx.fillStyle = hex; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(0,0,0,.05)'; ctx.lineWidth = 1;
    for (let i = 0; i < w; i += 6) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, h); ctx.stroke(); }
    for (let j = 0; j < h; j += 6) { ctx.beginPath(); ctx.moveTo(0, j); ctx.lineTo(w, j); ctx.stroke(); }
  }

  /**
   * Preview into a canvas. tab: full | close | box. Returns { artRect } in canvas BASE units (800x900) for drag hit-testing.
   */
  function preview(canvas, design, tab) {
    const ctx = canvas.getContext('2d');
    const s = Math.min(canvas.width / BASE_W, canvas.height / BASE_H);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(s, 0, 0, s, (canvas.width - BASE_W * s) / 2, (canvas.height - BASE_H * s) / 2);
    const aspect = aspectFor(design.kind, design.sizeLabel);
    const artPx = Math.min(1400, Math.max(500, Math.round(canvas.width * 0.9)));
    const a = art(design, artPx);
    let artRect;
    if (tab === 'close') {
      weave(ctx, BASE_W, BASE_H, design.colorHex || '#1c1b1a');
      let w = 740, h = w / aspect; if (h > 840) { h = 840; w = h * aspect; }
      const x = (BASE_W - w) / 2, y = (BASE_H - h) / 2;
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 36; ctx.shadowOffsetY = 14; ctx.fillStyle = '#000'; rr(ctx, x, y, w, h, 14); ctx.fill(); ctx.restore();
      placeArt(ctx, { x, y, w, h, r: 14 }, a);
      artRect = { x, y, w, h };
    } else if (tab === 'box') {
      ctx.save(); ctx.translate(152, 70); ctx.scale(0.62, 0.62); drawProduct(ctx, design, a); ctx.restore();
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.3)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 18;
      ctx.fillStyle = '#f2ebe0'; ctx.beginPath(); ctx.moveTo(110, 520); for (let i = 0; i <= 12; i++) ctx.lineTo(110 + i * (580 / 12), 500 + (i % 2) * 22); ctx.lineTo(690, 560); ctx.lineTo(110, 560); ctx.fill(); ctx.restore();
      const box = ctx.createLinearGradient(0, 540, 0, 840); box.addColorStop(0, '#26231f'); box.addColorStop(1, '#141210');
      ctx.fillStyle = box; rr(ctx, 100, 545, 600, 300, 18); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.06)'; rr(ctx, 100, 545, 600, 64, 18); ctx.fill();
      ctx.fillStyle = '#eb5a08'; ctx.fillRect(372, 545, 56, 300);
      ctx.fillStyle = '#f7f2ea'; ctx.font = '700 28px "Playfair Display", serif'; ctx.textAlign = 'center'; ctx.fillText('PrintToGift', 235, 700);
      ctx.font = '600 15px "Plus Jakarta Sans", sans-serif'; ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.fillText('MEMORIES YOU CAN WEAR', 235, 730);
      artRect = null; // not editable in this view
    } else {
      const pr = drawProduct(ctx, design, a);
      artRect = { x: pr.x, y: pr.y, w: pr.w, h: pr.h };
    }
    return { artRect, aspect };
  }

  /** Static sample mockup for gallery/hero/review cards. */
  function mount(canvas, spec) {
    const occ = PTG.occasion(spec.occasion);
    const kind = spec.kind || occ.card || 'tee';
    const design = {
      kind, occasion: occ.id, headline: occ.headline, subtitle: occ.subtitle, glow: PTG.glow(occ.glow).hex,
      colorHex: PTG.colorHex(spec.color || occ.cardColor), sample: true, photos: [],
    };
    const ctx = canvas.getContext('2d');
    const s = Math.min(canvas.width / BASE_W, canvas.height / BASE_H) * 1.12;
    const draw = () => {
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(s, 0, 0, s, (canvas.width - BASE_W * s) / 2, (canvas.height - BASE_H * s) / 2 + 10);
      drawProduct(ctx, design, art(design, 700));
    };
    draw();
    return draw;
  }

  /** High-resolution production artwork (PNG blob). Falls back to a smaller size if the device can't allocate it. */
  async function production(design) {
    await fontsReady(); await bgReady(design);
    const base = (KINDS[design.kind] || KINDS.tee).prodWidthPx;
    for (const w of [base, Math.round(base * 0.67), Math.round(base * 0.45)]) {
      try {
        const c = art(Object.assign({}, design, { sample: false }), w);
        const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
        if (blob) return { blob, width: c.width, height: c.height };
      } catch (e) { /* try smaller */ }
    }
    throw new Error('This device could not generate the print file. Please try a desktop browser.');
  }
  async function thumbnail(design, w) {
    await fontsReady(); await assetsReady(); await bgReady(design);
    const c = document.createElement('canvas'); c.width = w || 600; c.height = Math.round((w || 600) * 1.1);
    preview(c, Object.assign({}, design, { sample: false }), 'full');
    return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.86));
  }

  let fontsPromise;
  function fontsReady() {
    if (!fontsPromise) {
      const f = document.fonts;
      fontsPromise = f && f.load
        ? Promise.all(['900 40px "Cinzel Decorative"', '900 40px "Cinzel"', '700 20px "Plus Jakarta Sans"', '700 20px "Playfair Display"'].map((x) => f.load(x).catch(() => null))).then(() => f.ready)
        : Promise.resolve();
    }
    return fontsPromise;
  }

  /** Sample faces per Life Moment (indexes into catalog assets.faces: 0-5 original cards, 1/2/4 = babies, 6-11 = young adults, 6-8 women, 9-11 men, 12-16 the Millers family: dad, mum, boy, baby, girl). Slot 0 is the big centre face.
   *  Pets and anything unlisted use the original six until pet / elder cards exist. */
  const MOMENT_FACES = {
    newborn: [1, 2, 4, 1, 2, 4],
    'kids-birthday': [2, 4, 1, 4, 1, 2],
    maternity: [7, 10, 1, 8, 9, 2],
    'best-friend': [6, 9, 7, 10, 8, 11],
    anniversary: [8, 10, 6, 9, 7, 11],
    wedding: [7, 9, 8, 11, 6, 10],
    partner: [6, 10, 7, 9, 8, 11],
    grandparents: [7, 1, 10, 2, 6, 4],
    pets: [17, 18, 19, 20, 21], // illustrated pets (cards 18-22): golden dog front-centre, cats and dogs around
    family: [15, 12, 13, 14, 16] // baby front-centre, dad / mum behind, boy / girl at the sides (cards 13-17 carry their bodies)
  };
  function momentFaces(occId) {
    const g = MOMENT_FACES[occId];
    return [0, 1, 2, 3, 4].map((i) => assets.faces[g ? g[i] : i] || null);
  }
  /** Small preview of one Life Moment (its real headline, glow and layout, with the sample faces on the chosen template) for the moment buttons. */
  function momentThumb(occId, bg, px) {
    const occ = PTG.occasion(occId);
    return art({
      kind: 'tee', occasion: occ.id, headline: occ.headline, subtitle: occ.subtitle, glow: PTG.glow(occ.glow).hex, bg: bg || 1, colorHex: BLACK, sample: true,
      photos: momentFaces(occ.id).map((im) => (im ? { img: im, zoom: 100, x: 0, y: 0 } : null)),
    }, px || 200);
  }
  /** Fill every [data-mthumb] inside `root` with its moment's preview canvas. */
  function fillMomentThumbs(root, bg) {
    if (!root) return;
    const photos = (PTG.catalog && PTG.catalog.assets && PTG.catalog.assets.momentPhotos) || {};
    root.querySelectorAll('[data-mthumb]').forEach((el) => {
      if (photos[el.dataset.mthumb]) { // a ready-made picture for this moment (e.g. the family portrait)
        const im = new Image(); im.src = photos[el.dataset.mthumb]; im.alt = ''; im.setAttribute('aria-hidden', 'true'); im.style.cssText = 'width:100%;height:100%;object-fit:cover;object-position:50% 20%;border-radius:inherit';
        el.replaceChildren(im); return;
      }
      const c = momentThumb(el.dataset.mthumb, bg, 200);
      c.setAttribute('aria-hidden', 'true'); el.replaceChildren(c);
    });
  }
  PTG.render = { freeBox, FREE_FONTS, momentFaces, momentThumb, fillMomentThumbs, art, preview, mount, production, thumbnail, slotRects, hitOrder, activeSlots, hasHeart, slotCount, aspectFor, fontsReady, assetsReady, bgReady, faces: () => assets.faces, KINDS, BASE_W, BASE_H };
  assetsReady();
})();
