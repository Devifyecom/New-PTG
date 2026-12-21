/* PrintToGift product page controller (templates/product.ptg-bootleg.json).
   One real Shopify product + live canvas preview + 5 photos + bundle savings. Reuses the studio engine:
   PTG.render (preview/production), PTG.uploader, PTG.cutout, PTG.cart.addPack, PTG.pricing rules. */
(function () {
  'use strict';
  const PTG = (window.PTG = window.PTG || {});
  const root = document.querySelector('[data-ptg-pdp]');
  if (!root) return;

  const $ = (s, r) => (r || root).querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let P;
  try { P = JSON.parse($('[data-pdp-data]').textContent); } catch (e) { console.error('PTG pdp: bad product data', e); return; }

  const TEMPLATES = [
    { id: 'silver-storm', name: 'Silver Storm', hex: '#B8C4D9', layout: 'newborn' },
    { id: 'neon-heart', name: 'Neon Heart', hex: '#F25CA8', layout: 'kids-birthday' },
    { id: 'golden-retro', name: 'Golden Retro', hex: '#F4C84A', layout: 'wedding' },
    { id: 'inferno-glow', name: 'Inferno Glow', hex: '#F28C38', layout: 'best-friend' },
    { id: 'pink-haze', name: 'Pink Haze', hex: '#E08AC8', layout: 'anniversary' },
  ];
  const BUNDLES = [
    { qty: 1, name: '1 Item — Standard', sub: 'Single custom keepsake' },
    { qty: 3, name: '3+ Pack', sub: 'Best for couples & families' },
    { qty: 6, name: '6 Pack', sub: 'Gift the whole crew', popular: true },
    { qty: 10, name: '10+ Pack', sub: 'Party, hens, bucks & group pack' },
  ];
  const SLOT_NAMES = ['Hero', 'Photo 2', 'Photo 3', 'Photo 4', 'Photo 5'];

  const optIdx = (re) => P.options.findIndex((o) => re.test(String(o).toLowerCase()));
  const ci = optIdx(/colou?r/), si = optIdx(/size/);
  const uniq = (i) => (i < 0 ? [] : Array.from(new Set(P.variants.map((v) => v.options[i]))));
  const colors = uniq(ci), sizes = uniq(si);
  const dv = P.variants.find((v) => v.id === P.defaultVariant) || P.variants[0];

  const S = {
    color: ci >= 0 ? dv.options[ci] : null, size: si >= 0 ? dv.options[si] : null,
    top: $('[data-pdp-top]').value, bottom: $('[data-pdp-bottom]').value,
    tpl: 0, tab: 'full', bundle: 1, busy: false, id: PTG.uid(),
    photos: [0, 1, 2, 3, 4].map(() => ({ img: null, file: null, objectUrl: null, remoteUrl: null, name: '', zoom: 100, x: 0, y: 0, busy: false })),
  };
  const defaults = { top: S.top, bottom: S.bottom };
  let slotTarget = 0;

  /* ---------- variants ---------- */
  const match = (color, size) => P.variants.filter((v) => (ci < 0 || color == null || v.options[ci] === color) && (si < 0 || size == null || v.options[si] === size));
  const variant = () => { const l = match(S.color, S.size); return l.find((v) => v.available) || l[0] || P.variants[0]; };

  /* ---------- gift object for the cart ---------- */
  function gift() {
    const t = TEMPLATES[S.tpl], v = variant();
    const photos = S.photos;
    return {
      id: S.id, kind: 'tee', variant: v, headline: S.top.trim(), subtitle: S.bottom.trim(), photos,
      extraProps: { 'Design template': t.name },
      toDesign() {
        return { kind: 'tee', sizeLabel: S.size || v.title, occasion: t.layout, headline: S.top.trim(), subtitle: S.bottom.trim(), glow: t.hex,
          colorHex: PTG.colorHex(S.color), photos: photos.map((p) => (p.img ? { img: p.img, zoom: p.zoom, x: p.x, y: p.y } : null)) };
      },
      toConfig() {
        return { version: 1, designId: S.id, product: { handle: P.handle, variantId: v.id, color: S.color, size: S.size }, template: t.name,
          headline: S.top.trim(), subtitle: S.bottom.trim(), glow: t.hex, printAspect: PTG.render.aspectFor('tee', S.size), createdAt: new Date().toISOString(),
          photos: photos.map((p, i) => ({ slot: i + 1, url: p.remoteUrl, name: p.name, zoom: p.zoom, x: p.x, y: p.y })) };
      },
    };
  }

  /* ---------- preview ---------- */
  const canvas = $('[data-pdp-canvas]');
  const draw = PTG.debounce(async function () {
    if (!PTG.render) return;
    await PTG.render.fontsReady();
    const t = TEMPLATES[S.tpl];
    const design = gift().toDesign();
    design.sample = true;
    design.headline = S.top.trim() || ' ';
    PTG.render.preview(canvas, design, S.tab === 'close' ? 'close' : 'full');
  }, 40);

  /* ---------- pricing ---------- */
  const unit = () => variant().price;
  const tierUnit = (qty) => { const p = unit(), pct = PTG.tierPct(qty); return p - Math.floor((p * pct) / 100); };
  const total = () => tierUnit(S.bundle) * S.bundle;

  /* ---------- renderers ---------- */
  function renderColors() {
    const wrap = $('[data-pdp-swatches]'), step = $('[data-pdp-colorstep]');
    step.hidden = colors.length < 1;
    $('[data-pdp-colorname]').textContent = S.color || '';
    $('[data-pdp-colortag]').textContent = S.color || '';
    wrap.innerHTML = colors.map((c) => {
      const avail = match(c, null).some((v) => v.available), on = c === S.color;
      return '<button type="button" role="radio" aria-checked="' + on + '" aria-label="' + esc(c) + '" title="' + esc(c) + '" class="ptg-pdp__sw' + (on ? ' is-on' : '') + (avail ? '' : ' is-off') + '" style="--sw:' + PTG.colorHex(c) + '" data-color="' + esc(c) + '"></button>';
    }).join('');
  }
  function renderSizes() {
    const step = $('[data-pdp-sizestep]'); step.hidden = sizes.length < 1;
    $('[data-pdp-sizes]').innerHTML = sizes.map((z) => {
      const avail = match(S.color, z).some((v) => v.available), on = z === S.size;
      return '<button type="button" role="radio" aria-checked="' + on + '" class="ptg-pdp__size' + (on ? ' is-on' : '') + (avail ? '' : ' is-off') + '" data-size="' + esc(z) + '"' + (avail ? '' : ' disabled') + '>' + esc(z) + '</button>';
    }).join('');
  }
  function renderTemplates() {
    $('[data-pdp-tplname]').textContent = TEMPLATES[S.tpl].name;
    $('[data-pdp-templates]').innerHTML = TEMPLATES.map((t, i) =>
      '<button type="button" role="radio" aria-checked="' + (i === S.tpl) + '" class="ptg-pdp__tpl' + (i === S.tpl ? ' is-on' : '') + '" data-tpl="' + i + '"><i style="background:' + t.hex + '"></i>' + esc(t.name) + '</button>').join('');
  }
  function renderSlots() {
    $('[data-pdp-slots]').innerHTML = S.photos.map((p, i) => {
      const label = esc(SLOT_NAMES[i]);
      if (p.img) {
        return '<div class="ptg-pdp__slot has-photo' + (p.busy ? ' is-busy' : '') + '"><button type="button" class="ptg-pdp__slotimg" data-slot="' + i + '" aria-label="Replace ' + label + '"><img src="' + p.objectUrl + '" alt="' + label + '"></button>' +
          (p.busy ? '<span class="ptg-pdp__spin">Removing background…</span>' : '<button type="button" class="ptg-pdp__x" data-rm="' + i + '" aria-label="Remove ' + label + '">×</button>') + '<em>' + label + '</em></div>';
      }
      return '<div class="ptg-pdp__slot"><button type="button" class="ptg-pdp__slotbtn" data-slot="' + i + '" aria-label="Upload ' + label + '"><span>+</span>' + label + '</button></div>';
    }).join('');
  }
  function renderBundles() {
    const t = (n) => PTG.tierPct(n);
    $('[data-pdp-upto]').textContent = 'Up to ' + t(10) + '% off';
    $('[data-pdp-bundles]').innerHTML = BUNDLES.map((b) => {
      const on = b.qty === S.bundle, pct = t(b.qty);
      return '<button type="button" role="radio" aria-checked="' + on + '" class="ptg-pdp__bundle' + (on ? ' is-on' : '') + '" data-bundle="' + b.qty + '">' +
        (b.popular ? '<span class="ptg-pdp__pop">Most popular</span>' : '') +
        '<span class="ptg-pdp__bt"><b>' + esc(pct ? b.name.replace(/(Pack)$/, 'Pack — Save ' + pct + '%') : b.name) + '</b><small>' + esc(b.sub) + '</small></span>' +
        '<span class="ptg-pdp__bp"><b' + (pct ? ' class="is-sale"' : '') + '>' + PTG.money(tierUnit(b.qty)) + '</b><small>each</small></span></button>';
    }).join('');
  }
  function renderPrice() {
    const v = variant();
    $('[data-pdp-price]').textContent = PTG.money(v.price);
    const cmp = $('[data-pdp-compare]'), save = $('[data-pdp-save]'), has = v.compare > v.price;
    cmp.hidden = save.hidden = !has;
    if (has) { cmp.textContent = PTG.money(v.compare); save.textContent = 'Save ' + Math.floor(((v.compare - v.price) * 100) / v.compare) + '%'; }
    const tt = PTG.money(total());
    $('[data-pdp-total]').textContent = tt; $('[data-pdp-sticky-total]').textContent = tt;
    const btn = $('[data-pdp-add]');
    btn.disabled = S.busy || !v.available;
    btn.firstChild.textContent = !v.available ? 'Sold out' : (S.busy ? 'Working… ' : 'Add to Cart — ');
    $('[data-pdp-total]').hidden = !v.available;
  }
  function renderCounts() {
    $('[data-pdp-topcount]').textContent = S.top.length + ' / 18';
    $('[data-pdp-botcount]').textContent = S.bottom.length + ' / 24';
  }
  function renderTabs() {
    root.querySelectorAll('[data-pdp-tab]').forEach((b) => { const on = b.dataset.pdpTab === S.tab; b.classList.toggle('is-on', on); b.classList.toggle('is-active', on); b.setAttribute('aria-selected', on); });
    $('[data-pdp-sizeguide]').hidden = S.tab !== 'size';
    canvas.hidden = S.tab === 'size';
  }
  function renderAll() { renderColors(); renderSizes(); renderTemplates(); renderSlots(); renderBundles(); renderPrice(); renderCounts(); renderTabs(); draw(); }

  /* ---------- photos ---------- */
  const photoMsg = (m) => { const e = $('[data-pdp-photomsg]'); e.textContent = m || ''; e.hidden = !m; };
  const autoOn = () => $('[data-pdp-auto]').checked;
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
    const bad = PTG.uploader.validate(file);
    if (bad) return photoMsg(bad);
    let dec; try { dec = await PTG.uploader.decode(file); } catch (e) { return photoMsg(e.message); }
    const p = S.photos[slot];
    if (p.objectUrl) URL.revokeObjectURL(p.objectUrl);
    Object.assign(p, { img: dec.img, file, objectUrl: dec.objectUrl, remoteUrl: null, name: file.name, zoom: 100, x: 0, y: 0, busy: false });
    renderSlots(); draw();
    if (opts && opts.skipAuto) return;
    if (autoOn() && PTG.cutout) {
      p.busy = true; renderSlots(); renderPrice();
      try {
        const out = await cutBlob(file);
        if (S.photos[slot].file !== file) return;   // replaced meanwhile
        const cut = new File([out], file.name.replace(/\.[a-z0-9]+$/i, '') + '-nobg.png', { type: 'image/png' });
        p.busy = false;
        await setPhoto(slot, cut, { skipAuto: true });
      } catch (e) {
        photoMsg((e.message || 'Background removal failed.') + ' We kept your original photo.');
      } finally { S.photos[slot].busy = false; renderSlots(); renderPrice(); draw(); }
    }
  }
  function takeFiles(files) {
    const list = Array.from(files || []).filter((f) => f.type.startsWith('image/'));
    if (!list.length) return photoMsg('Please choose an image file.');
    const targets = [slotTarget];
    for (let i = 0; i < 5 && targets.length < list.length; i++) if (!S.photos[i].img && !targets.includes(i)) targets.push(i);
    list.slice(0, targets.length).forEach((f, k) => setPhoto(targets[k], f));
    if (list.length > targets.length) photoMsg('Only ' + targets.length + ' photo' + (targets.length === 1 ? '' : 's') + ' fit — remove one to add more.');
  }

  /* ---------- add to cart ---------- */
  const err = (m) => { const e = $('[data-pdp-error]'); e.textContent = m || ''; e.hidden = !m; };
  async function add() {
    if (S.busy) return;
    err('');
    const v = variant();
    if (!PTG.uploader.configured() && !PTG.catalog.storage.testMode) return err('Photo storage isn’t set up on this store yet, so we can’t save your photos for printing. Please contact us to order.');
    if (!v.available) return err('That colour/size is sold out. Please choose another.');
    if (S.photos.some((p) => p.busy)) return err('Background removal is still running. Please wait a moment, then add to cart.');
    const miss = S.photos.findIndex((p) => !p.img);
    if (miss >= 0) { slotTarget = miss; $('[data-pdp-slots]').scrollIntoView({ behavior: 'smooth', block: 'center' }); return err('Please upload all 5 photos (' + SLOT_NAMES[miss] + ' is missing).'); }
    if (!S.top.trim()) return err('Please add your top text.');
    S.busy = true; renderPrice();
    const prog = $('[data-pdp-progress]'); prog.hidden = false;
    try {
      await PTG.cart.addPack(gift(), S.bundle, (m) => (prog.textContent = m));
      prog.textContent = '';
    } catch (e) {
      console.error('PTG add to cart failed', e); err(e.message || 'Something went wrong. Please try again.');
    } finally { S.busy = false; prog.hidden = true; renderPrice(); }
  }

  /* ---------- events ---------- */
  root.addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.color != null) {
      S.color = t.dataset.color;
      if (si >= 0 && !match(S.color, S.size).some((v) => v.available)) { const ok = match(S.color, null).find((v) => v.available); if (ok) S.size = ok.options[si]; }
      renderAll();
    }
    else if (t.dataset.size != null) { S.size = t.dataset.size; renderAll(); }
    else if (t.dataset.tpl != null) { S.tpl = +t.dataset.tpl; renderAll(); }
    else if (t.dataset.bundle != null) { S.bundle = +t.dataset.bundle; renderBundles(); renderPrice(); }
    else if (t.dataset.pdpTab) { S.tab = t.dataset.pdpTab; renderTabs(); draw(); }
    else if (t.dataset.rm != null) { const p = S.photos[+t.dataset.rm]; if (p.objectUrl) URL.revokeObjectURL(p.objectUrl); Object.assign(p, { img: null, file: null, objectUrl: null, remoteUrl: null, name: '', busy: false }); renderSlots(); draw(); }
    else if (t.dataset.slot != null) { slotTarget = +t.dataset.slot; const f = $('[data-pdp-file]'); f.value = ''; f.click(); }
    else if (t.matches('[data-pdp-sizechart]')) { S.tab = 'size'; renderTabs(); canvas.closest('.ptg-pdp__media').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    else if (t.matches('[data-pdp-reset]')) {
      S.photos.forEach((p) => { if (p.objectUrl) URL.revokeObjectURL(p.objectUrl); Object.assign(p, { img: null, file: null, objectUrl: null, remoteUrl: null, name: '', busy: false }); });
      S.top = defaults.top; S.bottom = defaults.bottom; S.tpl = 0; S.bundle = 1; S.id = PTG.uid();
      $('[data-pdp-top]').value = S.top; $('[data-pdp-bottom]').value = S.bottom; photoMsg(''); err(''); renderAll();
    }
    else if (t.matches('[data-pdp-add]') || t.matches('[data-pdp-sticky-add]')) add();
  });
  $('[data-pdp-file]').addEventListener('change', (e) => takeFiles(e.target.files));
  $('[data-pdp-top]').addEventListener('input', (e) => { S.top = e.target.value.toUpperCase(); e.target.value = S.top; renderCounts(); draw(); });
  $('[data-pdp-bottom]').addEventListener('input', (e) => { S.bottom = e.target.value.toUpperCase(); e.target.value = S.bottom; renderCounts(); draw(); });
  // drag & drop onto the slots
  const slotsEl = $('[data-pdp-slots]');
  slotsEl.addEventListener('dragover', (e) => e.preventDefault());
  slotsEl.addEventListener('drop', (e) => { e.preventDefault(); if (e.dataTransfer && e.dataTransfer.files.length) takeFiles(e.dataTransfer.files); });

  // sticky mobile bar once the main button scrolls out of view
  const sticky = $('[data-pdp-sticky]');
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((en) => { sticky.hidden = en[0].isIntersecting || en[0].boundingClientRect.top > 0; }, { threshold: 0 }).observe($('[data-pdp-add]'));
  }

  // the swatch / catalog data can be ready before the renderer script: wait for it
  (function start() { if (PTG.render && PTG.uploader && PTG.cart && PTG.catalog) renderAll(); else setTimeout(start, 50); })();
})();
