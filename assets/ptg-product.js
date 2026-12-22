/* PrintToGift product page controller (templates/product.ptg-bootleg.json).
   The 5-Photo Studio, built into a product page: pick a product (fetched from the store catalog), a gift moment,
   five photos (auto background removal, zoom / move, drag on the preview), glow colour + words, size, bundle savings.
   Reuses the studio engine: PTG.render (preview/production), PTG.uploader, PTG.cutout, PTG.cart.addPack, PTG.pricing. */
(function () {
  'use strict';
  const PTG = (window.PTG = window.PTG || {});
  const root = document.querySelector('[data-ptg-pdp]');
  if (!root) return;

  const $ = (s, r) => (r || root).querySelector(s);
  const $$ = (s, r) => Array.from((r || root).querySelectorAll(s));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  let PAGE;
  try { PAGE = JSON.parse($('[data-pdp-data]').textContent); } catch (e) { console.error('PTG pdp: bad product data', e); return; }

  const BUNDLES = [[1, 'Single Item'], [3, 'Family Trio'], [6, 'Best Value'], [10, 'Big Party Pack']];

  /* ---------- products: fetched from the store catalog (theme settings), falling back to this page's own product ---------- */
  function buildProducts() {
    const out = {};
    const cat = (PTG.catalog && PTG.catalog.products) || {};
    ['tee', 'blanket', 'hoodie', 'towel', 'frame'].forEach((k) => { if (cat[k]) out[k] = cat[k]; });
    if (!Object.keys(out).some((k) => out[k].handle === PAGE.handle)) {
      const k = ['tee', 'hoodie', 'blanket', 'towel', 'frame'].find((x) => !out[x]) || 'tee';
      out[k] = { id: PAGE.id, handle: PAGE.handle, title: PAGE.title, options: PAGE.options, images: PAGE.images || [], variants: PAGE.variants };
    }
    return out;
  }
  const PRODUCTS = buildProducts();
  const KINDS = Object.keys(PRODUCTS);
  const kindOfPage = KINDS.find((k) => PRODUCTS[k].handle === PAGE.handle) || KINDS[0];

  const prodOf = (k) => PRODUCTS[k];
  const idx = (p, re) => (p.options || []).findIndex((o) => re.test(String(typeof o === 'string' ? o : o.name).toLowerCase()));
  const colorIdx = (p) => idx(p, /colou?r|fabric/), sizeIdx = (p) => idx(p, /size/);
  const uniq = (p, i) => (i < 0 ? [] : Array.from(new Set(p.variants.map((v) => v.options[i]))));
  const colorsOf = (p) => uniq(p, colorIdx(p)), sizesOf = (p) => uniq(p, sizeIdx(p));
  function match(p, color, size) {
    const ci = colorIdx(p), si = sizeIdx(p);
    return p.variants.filter((v) => (ci < 0 || color == null || v.options[ci] === color) && (si < 0 || size == null || v.options[si] === size));
  }
  const defColor = (p) => { const cs = colorsOf(p).filter((c) => match(p, c, null).some((v) => v.available)); return cs.find((c) => /black/i.test(c)) || cs[0] || colorsOf(p)[0] || null; };
  const defSize = (p, c) => { const all = sizesOf(p); return all.find((z) => match(p, c, z).some((v) => v.available)) || all[0] || null; };

  /* ---------- state ---------- */
  const emptyPhoto = () => ({ img: null, file: null, objectUrl: null, remoteUrl: null, originalFile: null, name: '', zoom: 100, x: 0, y: 0, busy: false });
  const momentParam = new URLSearchParams(location.search).get('moment'); // set by the homepage Moments cards
  const startOcc = PTG.occasion(PTG.OCCASIONS.some((o) => o.id === momentParam) ? momentParam : 'best-friend');
  const S = {
    kind: kindOfPage, color: null, size: null, occasion: startOcc.id,
    headline: (!momentParam && $('[data-pdp-top]').value) || startOcc.headline, subtitle: (!momentParam && $('[data-pdp-bottom]').value) || startOcc.subtitle, glow: startOcc.glow, bg: 1,
    tab: 'full', slot: 0, bundle: 1, busy: false, id: PTG.uid(), gal: 0,
    photos: [0, 1, 2, 3, 4, 5].map(emptyPhoto),
    free: { layers: [], bg: 0 }, freeOn: false, // "Customise": the customer's own free-form design (images + text)
  };
  {
    const p = prodOf(S.kind), dv = p.variants.find((v) => v.id === PAGE.defaultVariant);
    S.color = dv && colorIdx(p) >= 0 ? dv.options[colorIdx(p)] : defColor(p);
    S.size = dv && sizeIdx(p) >= 0 ? dv.options[sizeIdx(p)] : defSize(p, S.color);
  }
  const prod = () => prodOf(S.kind);
  const variant = () => { const p = prod(); let l = match(p, S.color, S.size); if (!l.length) l = match(p, S.color, null); if (!l.length) l = p.variants; return l.find((v) => v.available) || l[0]; };
  function fixSize() { const p = prod(); if (!match(p, S.color, S.size).some((v) => v.available)) { const z = sizesOf(p).find((z) => match(p, S.color, z).some((v) => v.available)); if (z) S.size = z; } }
  function fixColor() { const p = prod(); if (!match(p, S.color, S.size).some((v) => v.available)) { const c = colorsOf(p).find((c) => match(p, c, S.size).some((v) => v.available)); if (c) S.color = c; } }
  const shortTitle = () => prod().title.replace(/\s*[-–|].*$/, '');

  /* ---------- gift object for the cart + renderer ---------- */
  function gift() {
    const v = variant(), occ = PTG.occasion(S.occasion), glow = PTG.glow(S.glow), photos = S.photos;
    const free = S.freeOn ? S.free : null;
    return {
      id: S.id, kind: S.kind, variant: v, occasion: S.occasion, glow: S.glow, headline: free ? '' : S.headline.trim(), subtitle: free ? '' : S.subtitle.trim(), photos, free,
      extraProps: free ? Object.assign({ Design: 'Customised by the customer' }, free.bg ? { Background: 'Background ' + free.bg } : {})
        : Object.assign({ Occasion: occ.name, 'Glow colour': glow.name }, S.bg ? { Background: 'Background ' + S.bg } : {}),
      toDesign(withSamples) {
        if (free) return { kind: S.kind, sizeLabel: S.size || v.title, occasion: S.occasion, glow: glow.hex, bg: free.bg, colorHex: PTG.colorHex(S.color), free: { layers: free.layers } }; // sample faces only ever fill EMPTY slots in the on-screen preview, never the print file
        const faces = withSamples && !photos.some((p) => p.img) ? PTG.render.momentFaces(S.occasion) : []; // samples only until the customer adds a photo
        return { kind: S.kind, sizeLabel: S.size || v.title, occasion: S.occasion, headline: S.headline.trim(), subtitle: S.subtitle.trim(), glow: glow.hex, bg: S.bg,
          colorHex: PTG.colorHex(S.color), photos: photos.map((p, i) => (p.img ? { img: p.img, zoom: p.zoom, x: p.x, y: p.y } : (faces[i] ? { img: faces[i], zoom: 100, x: 0, y: 0 } : null))) };
      },
      toConfig() {
        if (free) return { version: 2, mode: 'free', designId: S.id, product: { handle: prod().handle, variantId: v.id, color: S.color, size: S.size }, background: free.bg || null, printAspect: PTG.render.aspectFor(S.kind, S.size), createdAt: new Date().toISOString(), photos: [],
          layers: free.layers.map((l) => (l.k === 'text' ? { type: 'text', text: l.text, x: l.x, y: l.y, size: l.size, rot: l.rot || 0, color: l.color, font: l.font, outline: !!l.outline } : { type: 'image', url: l.remoteUrl, name: l.name, x: l.x, y: l.y, w: l.w, rot: l.rot || 0, flip: !!l.flip })) };
        return { version: 1, designId: S.id, product: { handle: prod().handle, variantId: v.id, color: S.color, size: S.size }, occasion: S.occasion,
          headline: S.headline.trim(), subtitle: S.subtitle.trim(), glow: glow.hex, background: S.bg || null, printAspect: PTG.render.aspectFor(S.kind, S.size), createdAt: new Date().toISOString(),
          photos: photos.map((p, i) => ({ slot: i + 1, url: p.remoteUrl, name: p.name, zoom: p.zoom, x: p.x, y: p.y })) };
      },
    };
  }

  /* ---------- pricing ---------- */
  const unit = () => variant().price;
  const pricing = (qty) => PTG.pricing(Array.from({ length: qty }, unit));

  /* ---------- renderers ---------- */
  function renderProducts() {
    const step = $('[data-pdp-prodstep]'); step.hidden = KINDS.length < 2;
    $('[data-pdp-products]').innerHTML = KINDS.map((k) => {
      const p = prodOf(k), on = k === S.kind, from = Math.min.apply(null, (p.variants.filter((v) => v.available).length ? p.variants.filter((v) => v.available) : p.variants).map((v) => v.price));
      const img = (p.images && p.images[0]) ? '<img src="' + esc(p.images[0].replace('width=900', 'width=160')) + '" alt="" width="64" height="64" loading="lazy">' : '';
      return '<button type="button" role="radio" aria-checked="' + on + '" class="ptg-pdp__prod' + (on ? ' is-on' : '') + '" data-kind="' + k + '">' + img +
        '<span><b>' + esc(p.title.replace(/^Custom\s+/i, '')) + '</b><small>From ' + PTG.money(from) + '</small></span></button>';
    }).join('');
  }
  function renderMoments() {
    $('[data-pdp-moments]').innerHTML = PTG.OCCASIONS.map((o, i) =>
      '<button type="button" class="ptg-pdp__moment' + (o.id === S.occasion ? ' is-on' : '') + '" data-moment="' + o.id + '" aria-pressed="' + (o.id === S.occasion) + '"><span class="ptg-mthumb" data-mthumb="' + o.id + '"></span><span class="ptg-mname">' + (i + 1) + '. ' + esc(o.name) + '</span></button>').join('');
    PTG.render.fillMomentThumbs($('[data-pdp-moments]'), S.bg);
  }
  function renderColors() {
    const p = prod(), colors = colorsOf(p);
    $('[data-pdp-colorstep]').hidden = colors.length < 1;
    $('[data-pdp-colorname]').textContent = S.color || '';
    $('[data-pdp-swatches]').innerHTML = colors.map((c) => {
      const avail = match(p, c, null).some((v) => v.available), on = c === S.color;
      return '<button type="button" role="radio" aria-checked="' + on + '" aria-label="' + esc(c) + '" title="' + esc(c) + '" class="ptg-pdp__sw' + (on ? ' is-on' : '') + (avail ? '' : ' is-off') + '" style="--sw:' + PTG.colorHex(c) + '" data-color="' + esc(c) + '"></button>';
    }).join('');
    $('[data-pdp-tag]').textContent = shortTitle() + (S.color ? ' • ' + S.color : '');
  }
  function renderSizes() {
    const p = prod(), sizes = sizesOf(p);
    $('[data-pdp-sizestep]').hidden = sizes.length < 1;
    $('[data-pdp-sizes]').innerHTML = sizes.map((z) => {
      const avail = match(p, S.color, z).some((v) => v.available), on = z === S.size;
      return '<button type="button" role="radio" aria-checked="' + on + '" class="ptg-pdp__size' + (on ? ' is-on' : '') + '" data-size="' + esc(z) + '"' + (avail ? '' : ' disabled title="Sold out"') + '>' + esc(String(z).replace(/\s*\((horizontal|vertical)\)/i, '')) + '</button>';
    }).join('');
  }
  /** Sample face shown in an empty slot: the one this Life Moment's design uses in that position (changes with the chosen moment). */
  const faceUrl = (i) => { const im = PTG.render.momentFaces(S.occasion)[i]; return (im && im.src) || ''; };
  const nSlots = () => PTG.render.slotCount(PTG.occasion(S.occasion).layout);
  function renderSlots() {
    const nS = nSlots(); if (S.slot >= nS) S.slot = 0;
    const slotsEl = $('[data-pdp-slots]'); slotsEl.style.setProperty('--n', nS);
    slotsEl.innerHTML = S.photos.slice(0, nS).map((p, i) => {
      const on = i === S.slot;
      return '<button type="button" class="ptg-pdp__slot' + (on ? ' is-on' : '') + (p.img ? ' has-photo' : '') + (p.busy ? ' is-busy' : '') + '" data-slot="' + i + '" aria-pressed="' + on + '" aria-label="Photo ' + (i + 1) + (i === 5 ? ', optional' : '') + (p.img ? ', uploaded' : ', empty') + '">' +
        (p.img ? '<img src="' + esc(p.objectUrl) + '" alt="">' : (faceUrl(i) ? '<img class="ptg-pdp__face" src="' + esc(faceUrl(i)) + '" alt="">' : '') + '<span class="ptg-pdp__plus" aria-hidden="true">+</span>') +
        '<em>#' + (i + 1) + '</em>' + (p.img ? '<i class="ptg-pdp__dot' + (p.busy ? ' is-busy' : '') + '"></i>' : '') + '</button>';
    }).join('');
  }
  function renderEditor() {
    const p = S.photos[S.slot];
    $('[data-pdp-edlabel]').textContent = 'Photo #' + (S.slot + 1);
    $('[data-pdp-edrole]').textContent = PTG.slotRole(S.slot, PTG.render.hasHeart(PTG.occasion(S.occasion).layout));
    $('[data-pdp-upload]').textContent = p.img ? 'Replace Photo' : 'Upload Photo';
    $('[data-pdp-remove]').hidden = !p.img;
    const rb = $('[data-pdp-removebg]'); rb.hidden = !p.img || !!p.originalFile; rb.disabled = p.busy; rb.textContent = p.busy ? 'Removing background…' : 'Remove Background';
    $('[data-pdp-restore]').hidden = !p.originalFile || p.busy;
    ['zoom', 'x', 'y'].forEach((k) => { const inp = $('[data-pdp-adjust="' + k + '"]'); inp.value = p[k]; inp.disabled = !p.img; $('[data-pdp-out="' + k + '"]').textContent = p[k] + (k === 'zoom' ? '%' : ''); });
  }
  function renderText() {
    const inT = $('[data-pdp-top]'), inB = $('[data-pdp-bottom]');
    if (document.activeElement !== inT) inT.value = S.headline;
    if (document.activeElement !== inB) inB.value = S.subtitle;
    $('[data-pdp-topcount]').textContent = S.headline.length + '/' + inT.maxLength;
    $('[data-pdp-botcount]').textContent = S.subtitle.length + '/' + inB.maxLength;
    $('[data-pdp-glow]').innerHTML = PTG.GLOWS.map((c) =>
      '<button type="button" role="radio" aria-checked="' + (c.id === S.glow) + '" aria-label="' + c.name + '" class="ptg-pdp__glow' + (c.id === S.glow ? ' is-on' : '') + '" style="--sw:' + c.hex + '" data-glow="' + c.id + '"></button>').join('');
    renderBgs();
  }
  function renderBgs() {
    const el = $('[data-pdp-bgs]'); if (!el) return;
    const list = (PTG.catalog.assets && PTG.catalog.assets.backgrounds) || [];
    el.innerHTML = list.map((b, i) => '<button type="button" role="radio" aria-checked="' + (S.bg === i + 1) + '" aria-label="Background ' + (i + 1) + '" class="ptg-bgopt' + (S.bg === i + 1 ? ' is-active' : '') + '" data-bg="' + (i + 1) + '"><img src="' + b.thumb + '" alt="" width="64" height="64" loading="lazy"></button>').join('');
  }
  function renderBundles() {
    $('[data-pdp-bundles]').innerHTML = BUNDLES.map(([n, label]) => {
      const pct = PTG.tierPct(n), on = n === S.bundle;
      return '<button type="button" role="radio" aria-checked="' + on + '" class="ptg-pdp__bundle' + (on ? ' is-on' : '') + '" data-bundle="' + n + '">' +
        (pct ? '<span class="ptg-pdp__off">' + pct + '% OFF</span>' : '') + '<b>' + n + ' Gift' + (n > 1 ? 's' : '') + '</b><small>' + label + '</small></button>';
    }).join('');
  }
  function renderPrice() {
    const v = variant(), pr = pricing(S.bundle);
    $('[data-pdp-title]').textContent = prod().title;
    const cmp = $('[data-pdp-compare]'), save = $('[data-pdp-save]');
    $('[data-pdp-price]').textContent = PTG.money(pr.total) + ' ' + (PTG.catalog.currency || 'AUD');
    cmp.hidden = save.hidden = !pr.discount;
    if (pr.discount) { cmp.textContent = PTG.money(pr.subtotal); save.textContent = 'You save ' + PTG.money(pr.discount) + ' (' + pr.pct + '% off)'; }
    $('[data-pdp-ship]').textContent = pr.freeShip ? '✓ Free Express Shipping included' : 'Add ' + PTG.money(pr.shipGap) + ' for Free Express';
    $('[data-pdp-sticky-total]').textContent = PTG.money(pr.total);
    const label = !v.available ? 'Sold out' : (S.busy ? 'Working…' : 'Customise');
    $('[data-pdp-addlabel]').textContent = label;
    $('[data-pdp-add]').disabled = S.busy || !v.available;
  }
  function renderTabs() {
    $$('[data-pdp-tab]').forEach((b) => { const on = b.dataset.pdpTab === S.tab; b.classList.toggle('is-on', on); b.setAttribute('aria-selected', on); });
    const photos = S.tab === 'photos';
    canvas.hidden = photos; $('[data-pdp-gallery]').hidden = !photos; $('[data-pdp-hint]').hidden = photos || S.tab === 'box';
    if (photos) renderGallery();
  }
  function renderGallery() {
    const wrap = $('[data-pdp-gallery]'), p = prod(), v = variant();
    const imgs = (p.images || []).slice();
    if (v && v.image) { const i = imgs.indexOf(v.image); if (i > 0) imgs.splice(i, 1); if (i !== 0) imgs.unshift(v.image); }
    S.gal = clamp(S.gal, 0, Math.max(0, imgs.length - 1));
    if (!imgs.length) { wrap.innerHTML = '<p class="ptg-pdp__empty">This product has no photos yet.</p>'; return; }
    wrap.innerHTML = '<img class="ptg-pdp__galmain" src="' + esc(imgs[S.gal]) + '" alt="' + esc(p.title) + ' photo ' + (S.gal + 1) + '" width="900" height="900">' +
      '<div class="ptg-pdp__thumbs" role="group" aria-label="Product photos">' + imgs.map((u, i) =>
        '<button type="button" data-gal="' + i + '" class="' + (i === S.gal ? 'is-on' : '') + '" aria-label="Show photo ' + (i + 1) + '"><img src="' + esc(u.replace('width=900', 'width=160')) + '" alt="" width="64" height="64" loading="lazy"></button>').join('') + '</div>';
  }
  function renderAll() { renderProducts(); renderMoments(); renderColors(); renderSizes(); renderSlots(); renderEditor(); renderText(); renderBundles(); renderPrice(); renderTabs(); draw(); }

  /* ---------- preview + drag to reposition ---------- */
  const canvas = $('[data-pdp-canvas]');
  let lastArt = null, raf = 0;
  document.addEventListener('ptg:assets', () => { PTG.render.fillMomentThumbs($('[data-pdp-moments]'), S.bg); renderSlots(); draw(); });
  function draw() {
    if (S.tab === 'photos' || raf || !PTG.render) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      try { const r = PTG.render.preview(canvas, gift().toDesign(true), S.tab); lastArt = r.artRect ? { rect: r.artRect, aspect: r.aspect } : null; drawMini(); }
      catch (e) { console.error('PTG preview failed', e); }
    });
  }
  const mini = $('[data-pdp-mini]'), miniCv = $('[data-pdp-minicanvas]');
  function drawMini() {
    if (!mini || mini.hidden) return;
    const c = miniCv.getContext('2d'); c.clearRect(0, 0, miniCv.width, miniCv.height);
    const k = Math.min(miniCv.width / canvas.width, miniCv.height / canvas.height);
    c.drawImage(canvas, (miniCv.width - canvas.width * k) / 2, (miniCv.height - canvas.height * k) / 2, canvas.width * k, canvas.height * k);
  }
  const toBase = (e) => { const b = canvas.getBoundingClientRect(); return { x: ((e.clientX - b.left) / b.width) * PTG.render.BASE_W, y: ((e.clientY - b.top) / b.height) * PTG.render.BASE_H }; };
  function hitSlot(pt) {
    if (!lastArt) return -1;
    const { rect, aspect } = lastArt, u = { x: (pt.x - rect.x) / rect.w, y: (pt.y - rect.y) / rect.h };
    const act = PTG.render.activeSlots(S.photos), rects = PTG.render.slotRects(PTG.occasion(S.occasion).layout, aspect, act);
    for (const i of PTG.render.hitOrder(PTG.occasion(S.occasion).layout, act)) { const r = rects[i]; if (!r || !S.photos[i] || !S.photos[i].img) continue; /* empty slots don't catch taps */ if (u.x >= r.x && u.x <= r.x + r.w && u.y >= r.y && u.y <= r.y + r.h) return i; }
    return -1;
  }
  function maxShift(slot, axis) {
    const p = S.photos[slot]; if (!p.img) return 0;
    const aspect = PTG.render.aspectFor(S.kind, S.size), r = PTG.render.slotRects(PTG.occasion(S.occasion).layout, aspect, PTG.render.activeSlots(S.photos))[slot];
    const rw = r.w, rh = r.h / aspect, iw = p.img.naturalWidth || p.img.width, ih = p.img.naturalHeight || p.img.height;
    const sc = Math.max(rw / iw, rh / ih) * (p.zoom / 100);
    return axis === 'x' ? Math.max(0, (iw * sc - rw) / 2) : Math.max(0, (ih * sc - rh) / 2);
  }
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => {
    if (S.tab === 'box' || S.freeOn) return;
    const pt = toBase(e), i = hitSlot(pt); if (i < 0 || !S.photos[i].img) return;
    S.slot = i; drag = { pt, i, x: S.photos[i].x, y: S.photos[i].y };
    canvas.setPointerCapture(e.pointerId); canvas.classList.add('is-drag'); renderSlots(); renderEditor();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) { canvas.style.cursor = S.tab !== 'box' && !S.freeOn && hitSlot(toBase(e)) >= 0 ? 'grab' : ''; return; }
    const pt = toBase(e), p = S.photos[drag.i];
    const dxW = (pt.x - drag.pt.x) / lastArt.rect.w, dyW = (pt.y - drag.pt.y) / lastArt.rect.w, mx = maxShift(drag.i, 'x'), my = maxShift(drag.i, 'y');
    if (mx) p.x = Math.round(clamp(drag.x + (dxW / mx) * 100, -100, 100));
    if (my) p.y = Math.round(clamp(drag.y + (dyW / my) * 100, -100, 100));
    renderEditor(); draw();
  });
  const endDrag = () => { if (drag) { drag = null; canvas.classList.remove('is-drag'); } };
  canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag);

  /* ---------- photos ---------- */
  const photoMsg = (m) => { const e = $('[data-pdp-photomsg]'); e.textContent = m || ''; e.hidden = !m; };
  const autoOn = () => { let v = null; try { v = localStorage.getItem('ptg_auto_rb'); } catch (e) { /* blocked */ } const el = $('[data-pdp-auto]'); return el ? el.checked : v !== '0'; };
  const rbUrl = () => (PTG.catalog.storage && PTG.catalog.storage.removeBgEndpoint) || '';

  async function cutBlob(blob) {
    if (rbUrl()) {
      try {
        const fd = new FormData(); fd.append('file', blob, 'photo.png');
        const res = await fetch(rbUrl(), { method: 'POST', body: fd });
        if (res.ok) { const out = await res.blob(); if (/^image\/png/.test(out.type)) return out; }
      } catch (e) { /* fall back to the in-browser remover */ }
    }
    return PTG.cutout(blob);
  }
  async function setPhoto(slot, file, opts) {
    photoMsg('');
    const bad = PTG.uploader.validate(file); if (bad) return photoMsg(bad);
    let dec; try { dec = await PTG.uploader.decode(file); } catch (e) { return photoMsg(e.message); }
    const p = S.photos[slot];
    if (p.objectUrl) URL.revokeObjectURL(p.objectUrl);
    Object.assign(p, { img: dec.img, file, objectUrl: dec.objectUrl, remoteUrl: null, originalFile: null, name: file.name, zoom: 100, x: 0, y: 0, busy: false });
    renderSlots(); renderEditor(); draw();
    if (!(opts && opts.skipAuto) && autoOn() && PTG.cutout) await removeBackground(slot, true);
  }
  async function removeBackground(slot, auto) {
    const p = S.photos[slot]; if (!p.img || p.busy) return;
    const src = p.file; p.busy = true; if (!auto) photoMsg(''); renderSlots(); renderEditor();
    try {
      const out = await cutBlob(src);
      if (S.photos[slot].file !== src) return;                       // replaced while we waited
      const keep = { zoom: p.zoom, x: p.x, y: p.y }, orig = p.originalFile || src;
      const cut = new File([out], (p.name || 'photo').replace(/\.[a-z0-9]+$/i, '') + '-nobg.png', { type: 'image/png' });
      p.busy = false;
      await setPhoto(slot, cut, { skipAuto: true });
      if (S.photos[slot].file === cut) Object.assign(S.photos[slot], keep, { originalFile: orig });
    } catch (e) {
      photoMsg((e.message || 'Background removal failed.') + (auto ? ' We kept your original photo.' : ' Please try again.'));
    } finally { S.photos[slot].busy = false; p.busy = false; renderSlots(); renderEditor(); draw(); }
  }
  async function restoreOriginal() {
    const slot = S.slot, p = S.photos[slot]; if (!p.originalFile) return;
    const keep = { zoom: p.zoom, x: p.x, y: p.y }, orig = p.originalFile;
    await setPhoto(slot, orig, { skipAuto: true });
    Object.assign(S.photos[slot], keep, { originalFile: null }); renderEditor(); draw();
  }
  function removePhoto(slot) { const p = S.photos[slot]; if (p.objectUrl) URL.revokeObjectURL(p.objectUrl); S.photos[slot] = emptyPhoto(); photoMsg(''); renderSlots(); renderEditor(); draw(); }
  function takeFiles(files) {
    const list = Array.from(files || []).filter((f) => f.type.startsWith('image/'));
    if (!list.length) return photoMsg('Please choose an image file.');
    const targets = [S.slot];
    S.photos.slice(0, nSlots()).forEach((p, i) => { if (!p.img && !targets.includes(i)) targets.push(i); });
    list.slice(0, targets.length).forEach((f, k) => setPhoto(targets[k], f));
    if (list.length > targets.length) photoMsg('Only ' + targets.length + ' photo' + (targets.length === 1 ? '' : 's') + ' fit — remove one to add more.');
  }

  /* ---------- Customise: the free-form designer (assets/ptg-freeform.js) ---------- */
  function renderCustom() {
    const st = $('[data-pdp-customstate]'), n = S.free.layers.length; if (!st) return;
    st.hidden = !n;
    $('[data-pdp-customlabel]').textContent = 'Your design is ready (' + n + ' item' + (n === 1 ? '' : 's') + ').';
    const hint = $('[data-pdp-hint]'); if (hint) { if (hint.dataset.base == null) hint.dataset.base = hint.textContent; hint.textContent = S.freeOn ? 'Tap Edit my design to move, resize or add things.' : hint.dataset.base; }
  }
  function openDesigner(notice) {
    if (!PTG.freeform || !PTG.render) return err('The designer is still loading. Please try again in a moment.');
    const v = variant();
    PTG.freeform.open({
      layers: S.free.layers, bg: S.free.bg, kind: S.kind, sizeLabel: S.size || v.title, occasion: S.occasion, glow: PTG.glow(S.glow).hex, colorHex: PTG.colorHex(S.color),
      productName: ({ tee: 'T-shirt', hoodie: 'hoodie', blanket: 'blanket', frame: 'wall art', towel: 'towel' })[S.kind] || 'product', cut: cutBlob, auto: autoOn,
      notice, onBag() { startOrder(); },
      onDone(r) { S.free = { layers: r.layers, bg: r.bg }; S.freeOn = r.layers.length > 0; if (S.tab === 'photos') { S.tab = 'full'; renderTabs(); } renderCustom(); draw(); },
    });
  }

  /* ---------- add to cart ---------- */
  const err = (m) => { const e = $('[data-pdp-error]'); e.textContent = m || ''; e.hidden = !m; if (m) e.scrollIntoView({ behavior: 'smooth', block: 'center' }); }; // the sticky bar can be used far from this message, so bring it into view
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function add() {
    if (S.busy) return;
    err('');
    const v = variant();
    if (!PTG.uploader.configured() && !PTG.catalog.storage.testMode) return err('Photo storage isn’t set up on this store yet, so we can’t save your photos for printing. Please contact us to order.');
    if (!v.available) return err('That colour/size is sold out. Please choose another.');
    if (S.photos.some((p) => p.busy)) { // wait for background removal to finish instead of refusing
      const pg = $('[data-pdp-progress]'); S.busy = true; renderPrice(); pg.hidden = false; pg.textContent = 'Finishing background removal…'; pg.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const t0 = Date.now(); while (S.photos.some((p) => p.busy) && Date.now() - t0 < 90000) await wait(400);
      S.busy = false; pg.hidden = true; renderPrice();
      if (S.photos.some((p) => p.busy)) return err('Background removal is taking longer than usual. Please try again in a moment.');
    }
    if (!S.freeOn || !S.free.layers.length) return openDesigner();
    if (S.freeOn) {
      if (S.free.layers.some((l) => l.busy)) return err('Background removal is still running in the designer. Open it and wait a moment, then try again.');
      if (!S.free.layers.length) return err('Your custom design is empty. Tap Customise to add a photo or some text.');
    } else if (!S.photos.slice(0, 5).some((p) => p.img)) { S.slot = 0; renderSlots(); renderEditor(); $('[data-pdp-slots]').scrollIntoView({ behavior: 'smooth', block: 'center' }); return err('Please add at least 1 photo (you can add up to 5).'); }
    if (!S.freeOn && !S.headline.trim()) return err('Please add your top headline.');
    S.busy = true; renderPrice();
    const prog = $('[data-pdp-progress]'); prog.hidden = false; prog.textContent = 'Preparing your gift…'; prog.scrollIntoView({ behavior: 'smooth', block: 'center' });
    try { await PTG.cart.addPack(gift(), S.bundle, (m) => (prog.textContent = m)); prog.textContent = ''; }
    catch (e) { console.error('PTG add to cart failed', e); err(e.message || 'Something went wrong. Please try again.'); }
    finally { S.busy = false; prog.hidden = true; renderPrice(); }
  }

  /* ---------- confirmation steps before the bag: 1 review + rights, 2 colours / sizes / quantities, 3 added ---------- */
  function startOrder() {
    err('');
    if (!PTG.uploader.configured() && !PTG.catalog.storage.testMode) return err('Photo storage isn’t set up on this store yet, so we can’t save your photos for printing. Please contact us to order.');
    if (!S.freeOn || !S.free.layers.length) return openDesigner('Add a photo or some text first, then tap Add to bag.');
    if (S.free.layers.some((l) => l.busy)) return err('Background removal is still running in the designer. Open it and wait a moment, then try again.');
    if (S.free.layers.some((l) => l.sample && l.k === 'img')) return openDesigner('Your design still has the sample photos. Remove the sample (or replace the photos with your own), then tap Add to bag.');
    openConfirm();
  }
  function openConfirm() {
    if (document.querySelector('.ptg-cf')) return;
    const qty = {}; // 'color|size' -> quantity
    let step = 1, colorSel = S.color, msg = '', done = null;
    const p = prod(), colors = colorsOf(p).filter((c) => match(p, c, null).some((v) => v.available)), sizes = sizesOf(p);
    qty[S.color + '|' + S.size] = 1;
    const key = (c, z) => c + '|' + z;
    const lineVariant = (c, z) => { const l = match(p, c, z); return l.find((v) => v.available) || null; };
    const lines = () => Object.keys(qty).filter((k) => qty[k] > 0).map((k) => { const [c, z] = k.split('|'); const v = lineVariant(c, z); return v ? { c, z, v, q: qty[k] } : null; }).filter(Boolean);
    const units = () => lines().reduce((a, l) => a + l.q, 0);
    const totals = () => { const arr = []; lines().forEach((l) => { for (let i = 0; i < l.q; i++) arr.push(l.v.price); }); return PTG.pricing(arr); };
    const el = document.createElement('div'); el.className = 'ptg-cf'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    document.body.appendChild(el); document.documentElement.style.overflow = 'hidden';
    const shut = () => { document.documentElement.style.overflow = ''; el.remove(); };
    function preview(color, w) {
      const cv = document.createElement('canvas'); cv.width = w; cv.height = Math.round(w * 1.125);
      try { PTG.render.preview(cv, Object.assign(gift().toDesign(), { colorHex: PTG.colorHex(color) }), 'full'); } catch (e) { console.error(e); }
      return cv;
    }
    function paint() {
      let h = '<div class="ptg-cf__sheet"><div class="ptg-cf__bar">' + (step === 2 ? '<button type="button" class="ptg-cf__back" data-cf="back" aria-label="Back">‹</button>' : '<span></span>') +
        '<b>' + (step === 1 ? 'Review your design' : step === 2 ? 'Choose colours and sizes' : 'Added to your bag') + '</b><button type="button" class="ptg-cf__x" data-cf="close" aria-label="Close">×</button></div><div class="ptg-cf__body">';
      if (step === 1) {
        h += '<div class="ptg-cf__pic" data-cf-pic></div><h3 class="ptg-cf__h">One quick confirmation</h3>' +
          '<label class="ptg-cf__chk"><input type="checkbox" data-cf-rights><span>I have the rights to this design and I’m happy with how it looks. Good to go.</span></label>';
      } else if (step === 2) {
        h += '<div class="ptg-cf__sw">' + colors.map((c) => { const n = Object.keys(qty).filter((k) => k.split('|')[0] === c).reduce((a, k) => a + qty[k], 0); return '<button type="button" class="ptg-cf__c' + (c === colorSel ? ' is-on' : '') + '" style="--sw:' + PTG.colorHex(c) + '" data-cf-color="' + esc(c) + '" title="' + esc(c) + '" aria-label="' + esc(c) + '">' + (n ? '<i>' + n + '</i>' : '') + '</button>'; }).join('') + '</div>' +
          '<p class="ptg-cf__name">' + esc(colorSel) + '</p><div class="ptg-cf__sizes">' + sizes.map((z) => { const v = lineVariant(colorSel, z), q = qty[key(colorSel, z)] || 0;
            return '<div class="ptg-cf__size' + (q ? ' is-on' : '') + (v ? '' : ' is-off') + '"><div><b>' + esc(z) + '</b><small>' + (v ? PTG.money(v.price) : 'Sold out') + '</small></div><div class="ptg-cf__qty"><button type="button" data-cf-dec="' + esc(z) + '"' + (q && v ? '' : ' disabled') + ' aria-label="Fewer ' + esc(z) + '">−</button><span>' + q + '</span><button type="button" data-cf-inc="' + esc(z) + '"' + (v ? '' : ' disabled') + ' aria-label="More ' + esc(z) + '">+</button></div></div>'; }).join('') + '</div>' +
          '<div class="ptg-cf__pic ptg-cf__pic--s" data-cf-pic></div>';
      } else {
        h += '<div class="ptg-cf__ok"><span class="ptg-cf__tick">✓</span><div><b>Your design is in the bag</b><div class="ptg-cf__row"><span class="ptg-cf__thumb" data-cf-pic></span><span><strong>' + esc(prod().title) + '</strong><small>' + done.map((l) => esc(l.c) + ' / ' + esc(l.z) + ' × ' + l.q).join('<br>') + '</small></span></div></div></div>';
      }
      h += '</div><div class="ptg-cf__foot">';
      if (step === 2) { const t = totals(); h += '<div class="ptg-cf__sum"><span>Items: ' + units() + '</span><span>' + (t.discount ? '<s>' + PTG.money(t.subtotal) + '</s> ' : '') + '<b>Total: ' + PTG.money(t.total) + '</b></span></div>' + (t.discount ? '<p class="ptg-cf__save">You save ' + PTG.money(t.discount) + ' (' + t.pct + '% off)</p>' : ''); }
      if (msg) h += '<p class="ptg-cf__err" role="alert">' + esc(msg) + '</p>';
      if (step === 1) h += '<button type="button" class="ptg-cf__go" data-cf="next" disabled>Continue</button><button type="button" class="ptg-cf__ln" data-cf="edit">Go back and edit</button>';
      else if (step === 2) h += '<button type="button" class="ptg-cf__go" data-cf="add"' + (S.busy || !units() ? ' disabled' : '') + '>' + (S.busy ? 'Working…' : 'Add to bag') + '</button>';
      else h += '<a class="ptg-cf__go" href="' + esc(PTG.catalog.routes.cart) + '">View bag</a><div class="ptg-cf__two"><button type="button" class="ptg-cf__ln" data-cf="edit">Keep editing</button><button type="button" class="ptg-cf__ln" data-cf="new">Start a new design</button></div>';
      el.innerHTML = h + '</div></div>';
      const pic = el.querySelector('[data-cf-pic]'); if (pic) pic.appendChild(preview(step === 1 ? S.color : colorSel, step === 3 ? 160 : 520));
    }
    el.addEventListener('change', (e) => { if (e.target.matches('[data-cf-rights]')) el.querySelector('[data-cf="next"]').disabled = !e.target.checked; });
    el.addEventListener('click', async (e) => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.cfColor != null) { colorSel = t.dataset.cfColor; msg = ''; return paint(); }
      if (t.dataset.cfInc != null) { const k = key(colorSel, t.dataset.cfInc); qty[k] = Math.min(99, (qty[k] || 0) + 1); msg = ''; return paint(); }
      if (t.dataset.cfDec != null) { const k = key(colorSel, t.dataset.cfDec); qty[k] = Math.max(0, (qty[k] || 0) - 1); msg = ''; return paint(); }
      const a = t.dataset.cf;
      if (a === 'close') shut();
      else if (a === 'edit') { shut(); openDesigner(); }
      else if (a === 'next') { step = 2; paint(); }
      else if (a === 'back') { step = 1; paint(); }
      else if (a === 'new') { S.free = { layers: [], bg: 0 }; S.freeOn = false; renderCustom(); draw(); shut(); }
      else if (a === 'add') {
        const L = lines(); if (!L.length) return;
        S.busy = true; msg = ''; paint(); renderPrice();
        S.color = L[0].c; S.size = L[0].z; // the cart picture uses the first colour chosen
        try {
          await PTG.cart.addMulti(gift(), L.map((l) => ({ id: l.v.id, qty: l.q })), (m) => { const b = el.querySelector('[data-cf="add"]'); if (b) b.textContent = m; });
          done = L; step = 3;
        } catch (er) { console.error('PTG add to cart failed', er); msg = er.message || 'Something went wrong. Please try again.'; }
        S.busy = false; paint(); renderAll();
      }
    });
    paint();
  }

  /* ---------- events ---------- */
  const fileInput = $('[data-pdp-file]');
  root.addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.matches('[data-pdp-customise]') || t.matches('[data-pdp-customedit]')) return openDesigner();
    if (t.matches('[data-pdp-customadd]')) return startOrder();
    if (t.matches('[data-pdp-add]') || t.matches('[data-pdp-sticky-add]')) return openDesigner();
    if (t.dataset.kind) {
      if (t.dataset.kind === S.kind) return;
      const prev = S.color; S.kind = t.dataset.kind; const p = prod();
      S.color = colorsOf(p).includes(prev) ? prev : defColor(p);
      S.size = sizesOf(p).includes(S.size) ? S.size : defSize(p, S.color); fixSize(); S.gal = 0; renderAll();
    }
    else if (t.dataset.moment) { const o = PTG.occasion(t.dataset.moment); S.occasion = o.id; S.headline = o.headline; S.subtitle = o.subtitle; S.glow = o.glow; renderMoments(); renderText(); renderSlots(); renderEditor(); draw(); }
    else if (t.dataset.color != null) { S.color = t.dataset.color; fixSize(); renderAll(); }
    else if (t.dataset.size != null) { S.size = t.dataset.size; fixColor(); renderAll(); }
    else if (t.dataset.glow) { S.glow = t.dataset.glow; renderText(); draw(); }
    else if (t.dataset.bg != null) { const n = +t.dataset.bg; S.bg = n >= 1 && n <= ((PTG.catalog.assets.backgrounds || []).length) ? n : S.bg; renderBgs(); PTG.render.fillMomentThumbs($('[data-pdp-moments]'), S.bg); draw(); }
    else if (t.dataset.bundle) { S.bundle = +t.dataset.bundle; renderBundles(); renderPrice(); }
    else if (t.dataset.pdpTab) { S.tab = t.dataset.pdpTab; $('.ptg-pdp__stage').classList.toggle('is-static', S.tab === 'box'); renderTabs(); draw(); }
    else if (t.dataset.gal != null) { S.gal = +t.dataset.gal; renderGallery(); }
    else if (t.dataset.slot != null) { S.slot = +t.dataset.slot; renderSlots(); renderEditor(); if (!S.photos[S.slot].img) { fileInput.value = ''; fileInput.click(); } }
    else if (t.matches('[data-pdp-upload]')) { fileInput.value = ''; fileInput.click(); }
    else if (t.matches('[data-pdp-removebg]')) removeBackground(S.slot, false);
    else if (t.matches('[data-pdp-restore]')) restoreOriginal();
    else if (t.matches('[data-pdp-remove]')) removePhoto(S.slot);
    else if (t.matches('[data-pdp-resetall]')) { S.photos.forEach((p) => { p.zoom = 100; p.x = 0; p.y = 0; }); renderEditor(); draw(); }
  });
  fileInput.addEventListener('change', () => { takeFiles(fileInput.files); });
  root.addEventListener('change', (e) => { if (e.target.matches('[data-pdp-auto]')) { try { localStorage.setItem('ptg_auto_rb', e.target.checked ? '1' : '0'); } catch (err2) { /* blocked */ } } });
  root.addEventListener('input', (e) => {
    const t = e.target;
    if (t.matches('[data-pdp-top]')) { S.headline = t.value.toUpperCase(); t.value = S.headline; $('[data-pdp-topcount]').textContent = S.headline.length + '/' + t.maxLength; draw(); }
    else if (t.matches('[data-pdp-bottom]')) { S.subtitle = t.value.toUpperCase(); t.value = S.subtitle; $('[data-pdp-botcount]').textContent = S.subtitle.length + '/' + t.maxLength; draw(); }
    else if (t.dataset.pdpAdjust) { const p = S.photos[S.slot], k = t.dataset.pdpAdjust; p[k] = +t.value; $('[data-pdp-out="' + k + '"]').textContent = t.value + (k === 'zoom' ? '%' : ''); draw(); }
  });
  const drop = $('[data-pdp-drop]');
  [drop, $('[data-pdp-slots]')].forEach((el) => {
    ['dragenter', 'dragover'].forEach((ev) => el.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('is-over'); }));
    ['dragleave', 'drop'].forEach((ev) => el.addEventListener(ev, () => drop.classList.remove('is-over')));
    el.addEventListener('drop', (e) => { e.preventDefault(); const b = e.target.closest && e.target.closest('[data-slot]'); if (b) S.slot = +b.dataset.slot; if (e.dataTransfer && e.dataTransfer.files.length) takeFiles(e.dataTransfer.files); });
  });
  drop.addEventListener('click', () => { fileInput.value = ''; fileInput.click(); });

  // sticky mobile bar once the main button scrolls out of view
  const sticky = $('[data-pdp-sticky]');
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((en) => { sticky.hidden = en[0].isIntersecting; }, { threshold: 0 }).observe($('[data-pdp-add]'));
    // phones: a small floating preview while the main one is off screen, so edits stay visible
    new IntersectionObserver((en) => { mini.hidden = en[0].isIntersecting || S.tab === 'photos'; drawMini(); }, { threshold: 0.05 }).observe($('.ptg-pdp__stage'));
  }
  mini.addEventListener('click', () => $('.ptg-pdp__media').scrollIntoView({ behavior: 'smooth', block: 'start' }));
  if (window.matchMedia && matchMedia('(hover: none)').matches) drop.textContent = 'Tap here to choose photos (JPG, PNG, WEBP)';

  // the catalog/renderer scripts can load after this one: wait for them
  (function start() { if (PTG.render && PTG.uploader && PTG.cart && PTG.catalog && PTG.occasion) { renderAll(); Promise.all([PTG.render.fontsReady(), PTG.render.assetsReady()]).then(() => { PTG.render.fillMomentThumbs($('[data-pdp-moments]'), S.bg); draw(); }); } else setTimeout(start, 50); })();
})();
