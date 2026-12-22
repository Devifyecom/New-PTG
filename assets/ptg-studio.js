/* PrintToGift studio controller: owns all gift state and wires the UI to the renderer, uploader and cart. */
(function () {
  'use strict';
  const PTG = (window.PTG = window.PTG || {});
  const root = document.querySelector('[data-ptg-studio]');
  if (!root || !PTG.render || !PTG.uploader) return;

  const $ = (s, r) => (r || root).querySelector(s);
  const $$ = (s, r) => Array.from((r || root).querySelectorAll(s));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const CAT = PTG.catalog;
  const STORE_KEY = 'ptg-studio-v1';
  const BGS = () => (PTG.catalog && PTG.catalog.assets && PTG.catalog.assets.backgrounds) || [];
  const bgOk = (n) => Number.isInteger(+n) && +n >= 1 && +n <= BGS().length;

  const kinds = PTG.kinds();
  if (!kinds.length) {
    root.innerHTML = '<p class="ptg-notice">Studio setup needed: choose the keepsake products in Theme settings → PrintToGift studio.</p>';
    return;
  }

  /* ---------------- gift model ---------------- */
  const emptyPhoto = () => ({ img: null, file: null, objectUrl: null, remoteUrl: null, name: '', zoom: 100, x: 0, y: 0, status: 'empty', error: '' });

  function productOf(kind) { return CAT.products[kind]; }
  function colorValues(p) {
    const i = PTG.colorIndex(p); if (i < 0) return [];
    return Array.from(new Set(p.variants.map((v) => v.options[i])));
  }
  function sizeValues(p) {
    const i = PTG.sizeIndex(p); if (i < 0) return [];
    return Array.from(new Set(p.variants.map((v) => v.options[i])));
  }
  function matching(p, color, size) {
    const ci = PTG.colorIndex(p), si = PTG.sizeIndex(p);
    return p.variants.filter((v) => (ci < 0 || color == null || v.options[ci] === color) && (si < 0 || size == null || v.options[si] === size));
  }
  function defaultColor(p) {
    const cs = colorValues(p).filter((c) => matching(p, c, null).some((v) => v.available));
    return cs.find((c) => /black/i.test(c)) || cs[0] || colorValues(p)[0] || null;
  }
  function defaultSize(p, color) {
    const all = sizeValues(p);
    return all.find((x) => matching(p, color, x).some((v) => v.available)) || all[0] || null;
  }

  class Gift {
    constructor(o) {
      o = o || {};
      this.id = o.id || PTG.uid();
      this.kind = productOf(o.kind) ? o.kind : kinds[0];
      const p = productOf(this.kind);
      this.color = colorValues(p).includes(o.color) ? o.color : defaultColor(p);
      this.size = sizeValues(p).includes(o.size) ? o.size : defaultSize(p, this.color);
      this.occasion = o.occasion || 'newborn';
      const occ = PTG.occasion(this.occasion);
      this.headline = o.headline != null ? o.headline : occ.headline;
      this.subtitle = o.subtitle != null ? o.subtitle : occ.subtitle;
      this.glow = o.glow || occ.glow;
      this.bg = bgOk(o.bg) ? +o.bg : 1; // a template is always chosen (first one by default)
      this.photos = [0, 1, 2, 3, 4, 5].map(() => emptyPhoto());
    }
    get product() { return productOf(this.kind); }
    get variant() {
      const p = this.product;
      let list = matching(p, this.color, this.size);
      if (!list.length) list = matching(p, this.color, null);
      if (!list.length) list = p.variants;
      return list.find((v) => v.available) || list[0];
    }
    get price() { return this.variant ? this.variant.price : 0; }
    get colorName() { return this.color || (this.variant && this.variant.title) || ''; }
    toDesign(withSamples) { // sample faces only fill EMPTY slots in the on-screen preview, never the print file
      const faces = withSamples && !this.photos.some((p) => p.img) ? PTG.render.momentFaces(this.occasion) : []; // samples only until the customer adds a photo
      return {
        kind: this.kind, sizeLabel: this.size || (this.variant && this.variant.title), occasion: this.occasion,
        headline: this.headline, subtitle: this.subtitle, glow: PTG.glow(this.glow).hex, bg: this.bg, colorHex: PTG.colorHex(this.color),
        photos: this.photos.map((p, i) => (p.img ? { img: p.img, zoom: p.zoom, x: p.x, y: p.y } : (faces[i] ? { img: faces[i], zoom: 100, x: 0, y: 0 } : null))),
      };
    }
    toConfig() {
      return {
        version: 1, designId: this.id, product: { handle: this.product.handle, variantId: this.variant.id, color: this.color, size: this.size },
        occasion: this.occasion, headline: this.headline, subtitle: this.subtitle, glow: PTG.glow(this.glow).hex, background: this.bg || null,
        printAspect: PTG.render.aspectFor(this.kind, this.size), createdAt: new Date().toISOString(),
        photos: this.photos.map((p, i) => ({ slot: i + 1, url: p.remoteUrl, name: p.name, zoom: p.zoom, x: p.x, y: p.y })),
      };
    }
  }

  /* ---------------- state ---------------- */
  const S = { gifts: [new Gift()], active: 0, bundle: 1, tab: 'full', slot: 0, busy: false };
  const visible = () => S.gifts.slice(0, S.bundle);
  const cur = () => S.gifts[S.active];

  function ensureGifts(n) {
    while (S.gifts.length < n) {
      const src = S.gifts[S.active] || S.gifts[0];
      const g = new Gift({ kind: src.kind, color: src.color, size: src.size, occasion: src.occasion, headline: src.headline, subtitle: src.subtitle, glow: src.glow, bg: src.bg });
      S.gifts.push(g);
    }
  }

  /* ---------------- persistence (refresh-safe; only stored photos can be restored) ---------------- */
  const save = PTG.debounce(function () {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        v: 1, bundle: S.bundle, active: S.active,
        gifts: S.gifts.map((g) => ({ id: g.id, kind: g.kind, color: g.color, size: g.size, occasion: g.occasion, headline: g.headline, subtitle: g.subtitle, glow: g.glow, bg: g.bg,
          photos: g.photos.map((p) => ({ remoteUrl: p.remoteUrl, name: p.name, zoom: p.zoom, x: p.x, y: p.y })) })),
      }));
    } catch (e) { /* storage unavailable */ }
  }, 400);

  async function restore() {
    let d; try { d = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { d = null; }
    if (!d || d.v !== 1 || !Array.isArray(d.gifts) || !d.gifts.length) return;
    S.gifts = d.gifts.slice(0, 10).map((o) => new Gift(o));
    S.bundle = [1, 3, 6, 10].includes(d.bundle) ? d.bundle : 1;
    ensureGifts(S.bundle);
    S.active = clamp(d.active || 0, 0, S.bundle - 1);
    d.gifts.slice(0, 10).forEach((o, gi) => (o.photos || []).forEach((p, i) => {
      const ph = S.gifts[gi].photos[i];
      ph.zoom = p.zoom || 100; ph.x = p.x || 0; ph.y = p.y || 0;
      if (p.remoteUrl) {
        ph.remoteUrl = p.remoteUrl; ph.name = p.name || ''; ph.status = 'uploading';
        PTG.uploader.loadRemote(p.remoteUrl).then((img) => { ph.img = img; ph.status = 'saved'; renderAll(); }).catch(() => { ph.remoteUrl = null; ph.status = 'empty'; renderAll(); });
      }
    }));
  }

  /* ---------------- rendering: controls ---------------- */
  function renderMoments() {
    $('[data-ptg-moment-buttons]').innerHTML = PTG.OCCASIONS.map((o, i) =>
      '<button type="button" class="ptg-mbtn' + (cur().occasion === o.id ? ' is-active' : '') + '" data-moment="' + o.id + '" aria-pressed="' + (cur().occasion === o.id) + '"><span class="ptg-mthumb" data-mthumb="' + o.id + '"></span><span class="ptg-mname">' + (i + 1) + '. ' + esc(o.name) + '</span></button>').join('');
    PTG.render.fillMomentThumbs($('[data-ptg-moment-buttons]'), cur().bg);
  }
  function photoThumb(p) { return p.objectUrl || p.remoteUrl; }
  function renderSlots() {
    const g = cur();
    const nS = PTG.render.slotCount(PTG.occasion(g.occasion).layout); if (S.slot >= nS) S.slot = 0;
    $('[data-ptg-slots]').style.setProperty('--n', nS);
    $('[data-ptg-slots]').innerHTML = g.photos.slice(0, nS).map((p, i) => {
      const src = photoThumb(p), mf = PTG.render.momentFaces(g.occasion)[i], face = (mf && mf.src) || '';
      return '<button type="button" class="ptg-slot' + (S.slot === i ? ' is-active' : '') + (src ? ' has-photo' : '') + (!src && face ? ' has-sample' : '') + '" data-slot="' + i + '" aria-label="Photo ' + (i + 1) + (i === 5 ? ', optional' : '') + (src ? ', uploaded' : ', empty') + '" aria-pressed="' + (S.slot === i) + '">' +
        (src ? '<img src="' + esc(src) + '" alt="" loading="lazy">' : (face ? '<img class="ptg-slot__face" src="' + esc(face) + '" alt="" loading="lazy">' : '') + '<span class="ptg-slot__plus" aria-hidden="true">+</span>') +
        '<span class="ptg-slot__n">#' + (i + 1) + '</span>' +
        (src ? '<i class="ptg-slot__dot ptg-slot__dot--' + p.status + '" title="' + p.status + '"></i>' : '') +
        (i === 4 && src && PTG.render.hasHeart(PTG.occasion(g.occasion).layout) ? '<b class="ptg-slot__heart" aria-hidden="true">♥</b>' : '') + '</button>';
    }).join('');
  }
  const STATUS_TEXT = { empty: '', uploading: 'Uploading…', saved: '✓ Saved', local: 'On this device only', error: 'Upload failed — will retry when you add to bag' };
  function renderEditor() {
    const g = cur(), p = g.photos[S.slot];
    $('[data-ptg-editor-label]').textContent = 'Photo #' + (S.slot + 1);
    $('[data-ptg-editor-role]').textContent = PTG.slotRole(S.slot, PTG.render.hasHeart(PTG.occasion(cur().occasion).layout));
    $('[data-ptg-editor-status]').textContent = STATUS_TEXT[p.status] || '';
    $('[data-ptg-upload]').textContent = p.img ? 'Replace Photo' : 'Upload Photo';
    $('[data-ptg-remove]').hidden = !p.img;
    const rb = $('[data-ptg-removebg]');
    rb.hidden = !p.img || !!p.originalFile;
    rb.disabled = !!p.rbBusy; rb.textContent = p.rbBusy ? 'Removing background…' : 'Remove Background';
    $('[data-ptg-restore]').hidden = !p.originalFile || !!p.rbBusy;
    const auto = $('[data-ptg-autorb-wrap]'); auto.hidden = false;
    $('[data-ptg-rb-hint]').hidden = !!removeBgUrl();
    $('[data-ptg-autorb]').checked = autoRemoveOn();
    if (p.rbBusy) $('[data-ptg-editor-status]').textContent = 'Removing background…';
    ['zoom', 'x', 'y'].forEach((k) => {
      const inp = $('[data-ptg-adjust="' + k + '"]');
      inp.value = p[k]; inp.disabled = !p.img;
      $('[data-ptg-out="' + k + '"]').textContent = p[k] + (k === 'zoom' ? '%' : '');
    });
  }
  function renderText() {
    const g = cur();
    [['headline'], ['subtitle']].forEach(([k]) => {
      const inp = $('[data-ptg-text="' + k + '"]');
      if (document.activeElement !== inp) inp.value = g[k];
      $('[data-ptg-count="' + k + '"]').textContent = g[k].length + '/' + inp.maxLength;
    });
    $('[data-ptg-glow]').innerHTML = PTG.GLOWS.map((c) =>
      '<button type="button" role="radio" aria-checked="' + (g.glow === c.id) + '" aria-label="' + c.name + '" class="ptg-sw' + (g.glow === c.id ? ' is-active' : '') + '" style="--sw:' + c.hex + '" data-glow="' + c.id + '"></button>').join('');
    renderBgs();
  }
  function renderBgs() {
    const el = $('[data-ptg-bgs]'); if (!el) return;
    const g = cur(), list = BGS();
    el.innerHTML = list.map((b, i) => '<button type="button" role="radio" aria-checked="' + (g.bg === i + 1) + '" aria-label="Background ' + (i + 1) + '" class="ptg-bgopt' + (g.bg === i + 1 ? ' is-active' : '') + '" data-bg="' + (i + 1) + '"><img src="' + b.thumb + '" alt="" width="64" height="64" loading="lazy"></button>').join('');
  }
  function renderOptions() {
    const g = cur(), p = g.product;
    const colors = colorValues(p);
    $('[data-ptg-color-name]').textContent = g.colorName || '—';
    $('[data-ptg-color-swatches]').innerHTML = colors.map((c) => {
      const ok = matching(p, c, g.size).some((v) => v.available) || matching(p, c, null).some((v) => v.available);
      return '<button type="button" role="radio" aria-checked="' + (g.color === c) + '" aria-label="' + esc(c) + (ok ? '' : ' (sold out)') + '" class="ptg-sw ptg-sw--fabric' + (g.color === c ? ' is-active' : '') + (ok ? '' : ' is-off') + '" style="--sw:' + PTG.colorHex(c) + '" data-color="' + esc(c) + '"' + (ok ? '' : ' disabled') + ' title="' + esc(c) + '"></button>';
    }).join('');
    $('[data-ptg-color-swatches]').closest('.ptg-fabric').hidden = !colors.length;
    const sizes = sizeValues(p);
    $('[data-ptg-size-wrap]').hidden = !sizes.length;
    $('[data-ptg-sizes]').innerHTML = sizes.map((s) => {
      const ok = matching(p, g.color, s).some((v) => v.available);
      return '<button type="button" role="radio" aria-checked="' + (g.size === s) + '" class="ptg-pillbtn' + (g.size === s ? ' is-active' : '') + '" data-size="' + esc(s) + '"' + (ok ? '' : ' disabled') + '>' + esc(String(s).replace(/\s*\((horizontal|vertical)\)/i, '')) + (ok ? '' : ' · sold out') + '</button>';
    }).join('');
    $('[data-ptg-product-tag]').textContent = productShort(g) + (g.colorName ? ' • ' + g.colorName : '');
  }
  function productShort(g) { return g.product.title.replace(/\s*[-–|].*$/, ''); }

  function renderBundles() {
    const opts = [[1, 'Single Item'], [3, 'Family Trio'], [6, 'Best Value'], [10, 'Big Party Pack']];
    $('[data-ptg-bundlepick]').innerHTML = opts.map(([n, label]) => {
      const pct = PTG.tierPct(n);
      return '<button type="button" role="radio" aria-checked="' + (S.bundle === n) + '" class="ptg-bpick' + (S.bundle === n ? ' is-active' : '') + '" data-bundle="' + n + '">' +
        (pct ? '<span class="ptg-bpick__off">' + pct + '% OFF</span>' : '') + '<strong>' + n + ' Gift' + (n > 1 ? 's' : '') + '</strong><small>' + label + '</small></button>';
    }).join('');
    const tabs = $('[data-ptg-gifttabs]');
    tabs.hidden = S.bundle < 2;
    if (S.bundle > 1) {
      tabs.innerHTML = visible().map((g, i) => {
        const done = g.photos.slice(0, 5).filter((p) => p.img).length;
        return '<button type="button" class="ptg-gtab' + (i === S.active ? ' is-active' : '') + '" data-gift="' + i + '">Gift ' + (i + 1) + '<small>' + done + '/5 photos</small></button>';
      }).join('') + '<button type="button" class="ptg-gtab ptg-gtab--copy" data-copy-style title="Copy this gift’s product, colour, size and words to all gifts (photos stay separate)">Copy style to all</button>';
    }
  }
  function renderTotals() {
    const prices = visible().map((g) => g.price);
    const pr = PTG.pricing(prices);
    $('[data-ptg-currency]').textContent = CAT.currency;
    $('[data-ptg-total]').textContent = PTG.money(pr.total) + ' ' + CAT.currency;
    const orig = $('[data-ptg-original]'); orig.hidden = !pr.discount; orig.textContent = PTG.money(pr.subtotal);
    const sv = $('[data-ptg-savings]'); sv.hidden = !pr.discount;
    sv.textContent = pr.discount ? 'You save ' + PTG.money(pr.discount) + ' (' + pr.pct + '% off ' + pr.count + ' gifts) • ' + PTG.money(pr.perGift) + ' per gift' : '';
    $('[data-ptg-ship-note]').textContent = pr.freeShip ? '✓ Free Express Shipping included' : 'Add ' + PTG.money(pr.shipGap) + ' for Free Express';
    $('[data-ptg-add-label]').textContent = S.bundle > 1 ? 'Add My ' + S.bundle + ' Custom Gifts To Bag' : 'Add My Custom Gift To Bag';
    $('[data-ptg-add]').disabled = S.busy;
    PTG.emit('ptg:state', { kind: cur().kind, unitPrice: cur().price, bundle: S.bundle });
  }

  function renderAll() { renderMoments(); renderSlots(); renderEditor(); renderText(); renderOptions(); renderBundles(); renderTotals(); renderGallery(); draw(); save(); }

  /* ---------------- real product photo gallery ---------------- */
  function galleryImages(g) {
    const prod = CAT.products[g.kind]; if (!prod) return [];
    const imgs = (prod.images || []).slice();
    const vi = g.variant && g.variant.image;
    if (vi) { const i = imgs.indexOf(vi); if (i > 0) imgs.splice(i, 1); if (i !== 0) imgs.unshift(vi); }
    return imgs;
  }
  function renderGallery() {
    const wrap = $('[data-ptg-gallery]'), on = S.tab === 'photos';
    wrap.hidden = !on; canvas.hidden = on; $('[data-ptg-hint]').hidden = on;
    if (!on) return;
    const g = cur(), imgs = galleryImages(g);
    const key = g.kind + ':' + (g.variant ? g.variant.id : '');
    if (S.galKey !== key) { S.galKey = key; S.gal = 0; }
    S.gal = Math.max(0, Math.min(S.gal || 0, imgs.length - 1));
    if (!imgs.length) { wrap.innerHTML = '<p class="ptg-notice">This product has no photos yet. Add product photos in Shopify and they will appear here.</p>'; return; }
    const alt = (CAT.products[g.kind].title || 'Product') + ' photo';
    wrap.innerHTML = '<img class="ptg-gallery__main" src="' + imgs[S.gal] + '" alt="' + alt + ' ' + (S.gal + 1) + '" width="900" height="900">' +
      '<div class="ptg-gallery__thumbs" role="group" aria-label="Product photos">' + imgs.map((u, i) =>
        '<button type="button" data-gal="' + i + '" class="' + (i === S.gal ? 'is-active' : '') + '" aria-label="Show photo ' + (i + 1) + '" aria-pressed="' + (i === S.gal) + '"><img src="' + u.replace('width=900', 'width=160') + '" alt="" width="80" height="80" loading="lazy"></button>').join('') + '</div>';
  }

  /* ---------------- background remover (needs the remove.bg edge function, see docs) ---------------- */
  const removeBgUrl = () => (CAT.storage && CAT.storage.removeBgEndpoint) || '';
  async function removeBackground(g, slot, auto) {
    g = g || cur(); slot = slot == null ? S.slot : slot;
    const p = g.photos[slot];
    if (!p.img || p.rbBusy) return;
    const src = p.file;
    p.rbBusy = true; if (!auto) showUploadError(''); renderAll();
    try {
      let blob = p.file;
      if (!blob && p.remoteUrl) {
        const r = await fetch(p.remoteUrl); if (!r.ok) throw new Error('Could not load that photo. Please upload it again.');
        blob = await r.blob();
      }
      if (!blob) throw new Error('Please upload the photo again, then remove its background.');
      let out;
      if (removeBgUrl()) {
        // accurate cut-out through the remove.bg edge function; if the service is down or out of credits, use the in-browser remover
        try {
          // accurate cut-out through the remove.bg edge function
          const fd = new FormData(); fd.append('file', blob, p.name || 'photo.png');
          const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 90000);
          let res;
          try { res = await fetch(removeBgUrl(), { method: 'POST', body: fd, signal: ctrl.signal }); } finally { clearTimeout(timer); }
          if (!res.ok) {
            let msg = 'Background removal failed (' + res.status + ').';
            try { const j = await res.clone().json(); if (j && j.error) msg = j.error; } catch (e) { /* not JSON */ }
            throw new Error(msg);
          }
          out = await res.blob();
          if (!/^image\/png/.test(out.type)) throw new Error('The background remover returned an unexpected file.');
        } catch (e) {
          out = await PTG.cutout(blob);
        }
      } else {
        // no service configured: in-browser remover (plain backgrounds instantly, everything else with the AI model)
        out = await PTG.cutout(blob);
      }
      // the customer may have replaced or removed the photo while we waited: drop the result then
      if (g.photos[slot].file !== src) return;
      const keep = { zoom: p.zoom, x: p.x, y: p.y }, orig = p.originalFile || p.file || blob;
      const base = (p.name || 'photo').replace(/\.[a-z0-9]+$/i, '');
      const cut = new File([out], base + '-nobg.png', { type: 'image/png' });
      p.rbBusy = false;
      await setPhoto(g, slot, cut, { skipAuto: true });
      // setPhoto refuses files that fail validation; only mark the photo as cut out if it was really replaced
      if (g.photos[slot].file === cut) Object.assign(g.photos[slot], keep, { originalFile: orig });
    } catch (e) {
      const m = e.name === 'AbortError' ? 'Background removal timed out.' : e.message;
      showUploadError(auto ? m + ' We kept your original photo.' : m + ' Please try again.');
    } finally { g.photos[slot].rbBusy = false; p.rbBusy = false; renderAll(); }
  }
  /* auto-remove on upload: theme default, overridable by the customer (remembered on this device) */
  function autoRemoveOn() {
    let v = null; try { v = localStorage.getItem('ptg_auto_rb'); } catch (e) { /* storage blocked */ }
    return v === null ? CAT.storage.removeBgAuto !== false : v === '1';
  }
  async function restoreOriginal() {
    const g = cur(), slot = S.slot, p = g.photos[slot]; if (!p.originalFile) return;
    const keep = { zoom: p.zoom, x: p.x, y: p.y }, orig = p.originalFile;
    await setPhoto(g, slot, orig, { skipAuto: true });
    Object.assign(g.photos[slot], keep, { originalFile: null }); renderAll();
  }

  /* ---------------- preview ---------------- */
  const canvas = $('[data-ptg-canvas]');
  canvas.width = 1200; canvas.height = 1350;
  let lastArt = null, raf = 0;
  document.addEventListener('ptg:assets', () => { PTG.render.fillMomentThumbs($('[data-ptg-moment-buttons]'), cur().bg); renderSlots(); if (typeof draw === 'function') draw(); });
  function draw() {
    if (S.tab === 'photos' || raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      try {
        const r = PTG.render.preview(canvas, cur().toDesign(true), S.tab);
        lastArt = r.artRect ? { rect: r.artRect, aspect: r.aspect } : null;
      } catch (e) { console.error('PTG preview failed', e); }
    });
  }
  Promise.all([PTG.render.fontsReady(), PTG.render.assetsReady()]).then(() => { PTG.render.fillMomentThumbs($('[data-ptg-moment-buttons]'), cur().bg); draw(); });

  /* drag a photo directly on the preview */
  let drag = null;
  function pointerToBase(e) {
    const b = canvas.getBoundingClientRect();
    return { x: ((e.clientX - b.left) / b.width) * PTG.render.BASE_W, y: ((e.clientY - b.top) / b.height) * PTG.render.BASE_H };
  }
  function hitSlot(pt) {
    if (!lastArt) return -1;
    const { rect, aspect } = lastArt;
    const u = { x: (pt.x - rect.x) / rect.w, y: (pt.y - rect.y) / rect.h };
    const act = PTG.render.activeSlots(cur().photos), rects = PTG.render.slotRects(PTG.occasion(cur().occasion).layout, aspect, act);
    for (const i of PTG.render.hitOrder(PTG.occasion(cur().occasion).layout, act)) { const r = rects[i]; if (!r || !cur().photos[i] || !cur().photos[i].img) continue; /* empty slots don't catch taps */ if (u.x >= r.x && u.x <= r.x + r.w && u.y >= r.y && u.y <= r.y + r.h) return i; }
    return -1;
  }
  function maxShift(slot, axis) { // max pan range in artwork-width units
    const g = cur(), p = g.photos[slot]; if (!p.img) return 0;
    const aspect = PTG.render.aspectFor(g.kind, g.size);
    const r = PTG.render.slotRects(PTG.occasion(g.occasion).layout, aspect, PTG.render.activeSlots(g.photos))[slot];
    const rw = r.w, rh = r.h / aspect, iw = p.img.naturalWidth || p.img.width, ih = p.img.naturalHeight || p.img.height;
    const sc = Math.max(rw / iw, rh / ih) * (p.zoom / 100);
    return axis === 'x' ? Math.max(0, (iw * sc - rw) / 2) : Math.max(0, (ih * sc - rh) / 2);
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (S.tab === 'box') return;
    const pt = pointerToBase(e), i = hitSlot(pt);
    if (i < 0 || !cur().photos[i].img) return;
    S.slot = i; drag = { pt, i, x: cur().photos[i].x, y: cur().photos[i].y };
    canvas.setPointerCapture(e.pointerId); canvas.classList.add('is-drag'); renderSlots(); renderEditor();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) { canvas.style.cursor = S.tab !== 'box' && hitSlot(pointerToBase(e)) >= 0 ? 'grab' : ''; return; }
    const pt = pointerToBase(e), p = cur().photos[drag.i];
    const dxW = (pt.x - drag.pt.x) / lastArt.rect.w, dyW = (pt.y - drag.pt.y) / lastArt.rect.w;
    const mx = maxShift(drag.i, 'x'), my = maxShift(drag.i, 'y');
    if (mx) p.x = Math.round(clamp(drag.x + (dxW / mx) * 100, -100, 100));
    if (my) p.y = Math.round(clamp(drag.y + (dyW / my) * 100, -100, 100));
    renderEditor(); draw();
  });
  const endDrag = () => { if (drag) { drag = null; canvas.classList.remove('is-drag'); save(); } };
  canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag);

  /* ---------------- photos ---------------- */
  const fileInput = $('[data-ptg-file]');
  const errBox = $('[data-ptg-upload-error]');
  function showUploadError(msg) { errBox.textContent = msg || ''; errBox.hidden = !msg; }

  async function setPhoto(gift, slot, file, opts) {
    showUploadError('');
    const bad = PTG.uploader.validate(file);
    if (bad) return showUploadError(bad);
    let dec;
    try { dec = await PTG.uploader.decode(file); } catch (e) { return showUploadError(e.message); }
    const p = gift.photos[slot];
    if (p.objectUrl) URL.revokeObjectURL(p.objectUrl);
    Object.assign(p, { img: dec.img, file, objectUrl: dec.objectUrl, remoteUrl: null, originalFile: null, name: file.name, zoom: 100, x: 0, y: 0, status: PTG.uploader.configured() ? 'uploading' : 'local', error: '' });
    renderAll();
    if (!PTG.uploader.configured()) return;
    try {
      p.remoteUrl = await PTG.uploader.upload(file, 'photo', gift.id, file.name);
      p.status = 'saved';
    } catch (e) { p.status = 'error'; p.error = e.message; showUploadError(e.message + ' We will retry when you add to bag.'); }
    renderAll();
    // automatic background removal for fresh uploads (never for the cut-out or a restored original)
    if (!(opts && opts.skipAuto) && autoRemoveOn() && gift.photos[slot].file === file) await removeBackground(gift, slot, true);
  }
  function removePhoto(gift, slot) {
    const p = gift.photos[slot]; if (p.objectUrl) URL.revokeObjectURL(p.objectUrl);
    gift.photos[slot] = emptyPhoto(); showUploadError(''); renderAll();
  }
  function takeFiles(files) {
    const list = Array.from(files || []).filter((f) => f.type.startsWith('image/'));
    if (!list.length) return showUploadError('Please drop an image file.');
    const g = cur();
    // first file goes to the selected slot; extra files fill the next empty slots
    // choose every target slot up front: setPhoto loads asynchronously, so "empty" can't be re-checked per file
    const used = new Set([S.slot]);
    const targets = [S.slot];
    g.photos.slice(0, PTG.render.slotCount(PTG.occasion(g.occasion).layout)).forEach((p, i) => { if (!p.img && !used.has(i)) { used.add(i); targets.push(i); } });
    list.slice(0, targets.length).forEach((f, n) => setPhoto(g, targets[n], f));
  }
  fileInput.addEventListener('change', () => { takeFiles(fileInput.files); fileInput.value = ''; });
  const dz = $('[data-ptg-dropzone]');
  ['dragenter', 'dragover'].forEach((ev) => { dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('is-over'); }); $('[data-ptg-slots]').addEventListener(ev, (e) => e.preventDefault()); });
  ['dragleave', 'drop'].forEach((ev) => dz.addEventListener(ev, () => dz.classList.remove('is-over')));
  dz.addEventListener('drop', (e) => { e.preventDefault(); takeFiles(e.dataTransfer.files); });
  dz.addEventListener('click', () => fileInput.click());
  $('[data-ptg-slots]').addEventListener('drop', (e) => {
    e.preventDefault(); const b = e.target.closest('[data-slot]'); if (!b) return;
    S.slot = +b.dataset.slot; takeFiles(e.dataTransfer.files);
  });

  /* ---------------- events ---------------- */
  root.addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t) return;
    const g = cur();
    if (t.dataset.ptgTab) { S.tab = t.dataset.ptgTab; $$('[data-ptg-tab]').forEach((b) => { const on = b === t; b.classList.toggle('is-active', on); b.setAttribute('aria-selected', on); }); canvas.classList.toggle('is-static', S.tab === 'box'); renderGallery(); draw(); }
    else if (t.dataset.gal != null) { S.gal = +t.dataset.gal; renderGallery(); }
    else if (t.dataset.moment) applyOccasion(t.dataset.moment);
    else if (t.dataset.slot != null) { S.slot = +t.dataset.slot; renderSlots(); renderEditor(); if (!g.photos[S.slot].img) fileInput.click(); }
    else if (t.hasAttribute('data-ptg-removebg')) removeBackground();
    else if (t.hasAttribute('data-ptg-restore')) restoreOriginal();
    else if (t.hasAttribute('data-ptg-upload')) fileInput.click();
    else if (t.hasAttribute('data-ptg-remove')) removePhoto(g, S.slot);
    else if (t.hasAttribute('data-ptg-reset')) { const p = g.photos[S.slot]; p.zoom = 100; p.x = 0; p.y = 0; renderEditor(); draw(); save(); }
    else if (t.dataset.glow) { g.glow = t.dataset.glow; renderText(); draw(); save(); }
    else if (t.dataset.bg != null) { g.bg = bgOk(t.dataset.bg) ? +t.dataset.bg : g.bg; renderBgs(); PTG.render.fillMomentThumbs($('[data-ptg-moment-buttons]'), g.bg); draw(); save(); }
    else if (t.dataset.color) { g.color = t.dataset.color; fixSize(g); renderAll(); }
    else if (t.dataset.size) { g.size = t.dataset.size; fixColor(g); renderAll(); }
    else if (t.dataset.bundle) setBundle(+t.dataset.bundle);
    else if (t.dataset.gift != null) { S.active = +t.dataset.gift; S.slot = 0; renderAll(); }
    else if (t.hasAttribute('data-copy-style')) copyStyle();
    else if (t.hasAttribute('data-ptg-add')) addToCart();
  });
  root.addEventListener('change', (e) => {
    if (!e.target.matches('[data-ptg-autorb]')) return;
    try { localStorage.setItem('ptg_auto_rb', e.target.checked ? '1' : '0'); } catch (err) { /* storage blocked */ }
  });
  root.addEventListener('input', (e) => {
    const t = e.target, g = cur();
    if (t.dataset.ptgText) { g[t.dataset.ptgText] = t.value.toUpperCase(); t.value = g[t.dataset.ptgText]; $('[data-ptg-count="' + t.dataset.ptgText + '"]').textContent = t.value.length + '/' + t.maxLength; draw(); save(); }
    else if (t.dataset.ptgAdjust) { const p = g.photos[S.slot]; p[t.dataset.ptgAdjust] = +t.value; $('[data-ptg-out="' + t.dataset.ptgAdjust + '"]').textContent = t.value + (t.dataset.ptgAdjust === 'zoom' ? '%' : ''); draw(); save(); }
  });

  function fixSize(g) { const p = g.product; if (!matching(p, g.color, g.size).some((v) => v.available)) { const s = sizeValues(p).find((s) => matching(p, g.color, s).some((v) => v.available)); if (s) g.size = s; } }
  function fixColor(g) { const p = g.product; if (!matching(p, g.color, g.size).some((v) => v.available)) { const c = colorValues(p).find((c) => matching(p, c, g.size).some((v) => v.available)); if (c) g.color = c; } }

  function applyOccasion(id) {
    const g = cur(), o = PTG.occasion(id);
    g.occasion = o.id; g.headline = o.headline; g.subtitle = o.subtitle; g.glow = o.glow;
    renderAll();
  }
  function applyKind(kind) {
    const g = cur(); if (!productOf(kind) || g.kind === kind) return;
    const prevColor = g.color;
    g.kind = kind; const p = g.product;
    g.color = colorValues(p).includes(prevColor) ? prevColor : defaultColor(p);
    g.size = sizeValues(p).includes(g.size) ? g.size : defaultSize(p, g.color);
    fixSize(g); renderAll();
  }
  function setBundle(n) { S.bundle = n; ensureGifts(n); S.active = Math.min(S.active, n - 1); renderAll(); }
  function copyStyle() {
    const s = cur();
    visible().forEach((g) => { if (g === s) return; g.kind = s.kind; g.color = s.color; g.size = s.size; g.occasion = s.occasion; g.headline = s.headline; g.subtitle = s.subtitle; g.glow = s.glow; g.bg = s.bg; });
    renderAll();
  }

  PTG.studio = {
    apply(d) {
      if (d.bundle) setBundle(d.bundle);
      if (d.kind) applyKind(d.kind);
      if (d.occasion) applyOccasion(d.occasion);
      PTG.pending = null;
    },
  };
  // product cards (Step 01) pick via data-ptg-pick -> PTG.pick -> studio.apply

  /* ---------------- add to cart ---------------- */
  const cartErr = $('[data-ptg-cart-error]'), cartProg = $('[data-ptg-cart-progress]');
  function cartError(msg) { cartErr.textContent = msg || ''; cartErr.hidden = !msg; if (msg) cartErr.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  function validate() {
    const list = visible();
    if (!PTG.uploader.configured() && !CAT.storage.testMode) return { msg: 'Photo storage isn’t set up on this store yet, so we can’t save your photos for printing. Please contact us to order.' };
    for (let gi = 0; gi < list.length; gi++) {
      const g = list[gi], label = list.length > 1 ? 'Gift ' + (gi + 1) + ': ' : '';
      if (!g.variant || !g.variant.available) return { gi, msg: label + 'that colour/size is sold out. Please choose another.' };
      if (!g.photos.slice(0, 5).some((p) => p.img)) return { gi, slot: 0, msg: label + 'please add at least 1 photo (you can add up to 5).' };
      if (!g.headline.trim()) return { gi, msg: label + 'please add a top headline.' };
    }
    return null;
  }
  async function addToCart() {
    if (S.busy) return;
    cartError('');
    if (visible().some((g) => g.photos.some((p) => p.rbBusy))) { // wait for background removal to finish instead of refusing
      S.busy = true; renderTotals(); cartProg.hidden = false; cartProg.textContent = 'Finishing background removal…'; cartProg.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const t0 = Date.now(); while (visible().some((g) => g.photos.some((p) => p.rbBusy)) && Date.now() - t0 < 90000) await wait(400);
      S.busy = false; cartProg.hidden = true; renderTotals();
      if (visible().some((g) => g.photos.some((p) => p.rbBusy))) return cartError('Background removal is taking longer than usual. Please try again in a moment.');
    }
    const bad = validate();
    if (bad) {
      if (bad.gi != null) { S.active = bad.gi; if (bad.slot != null) S.slot = bad.slot; renderAll(); }
      return cartError(bad.msg);
    }
    S.busy = true; renderTotals(); cartProg.hidden = false; cartProg.textContent = 'Preparing your gift…'; cartProg.scrollIntoView({ behavior: 'smooth', block: 'center' });
    try {
      await PTG.cart.addGifts(visible(), (m) => (cartProg.textContent = m));
      cartProg.textContent = '';
    } catch (e) {
      console.error('PTG add to cart failed', e); cartError(e.message || 'Something went wrong. Please try again.');
    } finally { S.busy = false; cartProg.hidden = true; renderTotals(); }
  }

  /* ---------------- setup notes + init ---------------- */
  function setupNote() {
    const n = $('[data-ptg-setup-note]'); const msgs = [];
    if (!PTG.uploader.configured()) msgs.push(CAT.storage.testMode ? 'Test mode: no upload endpoint, so orders will have NO print files.' : 'No upload endpoint configured (Theme settings → PrintToGift studio). Customers cannot add to bag until it is set.');
    const missing = ['tee', 'blanket', 'hoodie', 'frame'].filter((k) => !CAT.products[k]);
    if (missing.length) msgs.push('Products not set for: ' + missing.join(', ') + '.');
    if (msgs.length && window.Shopify && Shopify.designMode) { n.textContent = msgs.join(' '); n.hidden = false; }
  }

  (async function init() {
    await restore();
    let pend = PTG.pending;
    try { const s = sessionStorage.getItem('ptg-pending'); if (s) { pend = Object.assign({}, pend, JSON.parse(s)); sessionStorage.removeItem('ptg-pending'); } } catch (e) { /* ignore */ }
    setupNote(); renderAll();
    if (pend) PTG.studio.apply(pend);
  })();
})();
