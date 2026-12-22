/* PrintToGift site chrome: header, smooth scroll, mobile drawer, gallery cards, and the
   "pick" bridge that lets any button on the page configure the studio. */
(function () {
  'use strict';
  const PTG = (window.PTG = window.PTG || {});
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- smooth scroll with sticky-header offset ---------- */
  function headerOffset() {
    const h = $('[data-ptg-header]');
    return (h ? h.getBoundingClientRect().height : 0) + 12;
  }
  PTG.scrollTo = function (id) {
    const el = document.getElementById(id);
    if (!el) return false;
    const top = el.getBoundingClientRect().top + window.scrollY - headerOffset();
    window.scrollTo({ top, behavior: reduce ? 'auto' : 'smooth' });
    if (history.replaceState) history.replaceState(null, '', '#' + id);
    return true;
  };
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-ptg-scroll]');
    if (!a) return;
    if (PTG.scrollTo(a.dataset.ptgScroll)) { e.preventDefault(); closeMenu(); }
    // otherwise (other page) the normal href="/#id" navigation proceeds
  });

  /* ---------- mobile drawer ---------- */
  const drawer = $('[data-ptg-drawer]');
  const burger = $('[data-ptg-menu-open]');
  function openMenu() { if (!drawer) return; drawer.hidden = false; burger && burger.setAttribute('aria-expanded', 'true'); document.body.classList.add('ptg-lock'); const f = $('a,button', drawer.querySelector('.ptg-drawer__panel')); f && f.focus(); }
  function closeMenu() { if (!drawer || drawer.hidden) return; drawer.hidden = true; burger && burger.setAttribute('aria-expanded', 'false'); document.body.classList.remove('ptg-lock'); burger && burger.focus(); }
  burger && burger.addEventListener('click', openMenu);
  document.addEventListener('click', (e) => { if (e.target.closest('[data-ptg-menu-close]')) closeMenu(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });

  /* ---------- pick bridge: any element can configure the studio ---------- */
  PTG.pick = function (detail) {
    PTG.pending = Object.assign(PTG.pending || {}, detail);
    if (PTG.studio) {
      PTG.studio.apply(PTG.pending);
      PTG.pending = null;
      PTG.scrollTo('ptg-studio');
    } else if (!document.getElementById('ptg-studio')) {
      try { sessionStorage.setItem('ptg-pending', JSON.stringify(PTG.pending)); } catch (e) { /* ignore */ }
      window.location.href = (window.Shopify && Shopify.routes ? Shopify.routes.root : '/') + '#ptg-studio';
    } else {
      PTG.scrollTo('ptg-studio'); // studio scripts still loading; they will consume PTG.pending
    }
  };
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-ptg-pick]');
    if (el) {
      e.preventDefault();
      try { PTG.pick(JSON.parse(el.dataset.ptgPick)); } catch (err) { console.error('PTG: bad data-ptg-pick', err); }
      return;
    }
    const b = e.target.closest('[data-ptg-bundle]');
    if (b) { e.preventDefault(); PTG.pick({ bundle: parseInt(b.dataset.ptgBundle, 10) }); }
  });

  /* ---------- canvas mockups (hero, product cards, reviews, occasion gallery) ---------- */
  const redraws = [];
  function mountMockups(root) {
    const els = $$('canvas[data-ptg-mockup]', root);
    if (!els.length || !PTG.render) return;
    const io = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
      entries.forEach((en) => { if (en.isIntersecting) { io.unobserve(en.target); go(en.target); } });
    }, { rootMargin: '300px' }) : null;
    // real product photos from the store replace the drawn mockups wherever the product has images
    const photoCount = {};
    function usePhoto(c) {
      let spec; try { spec = JSON.parse(c.dataset.ptgMockup); } catch (e) { return false; }
      const kind = spec.kind || (PTG.occasion(spec.occasion) || {}).card || 'tee';
      const prod = PTG.catalog && PTG.catalog.products && PTG.catalog.products[kind];
      const imgs = prod && prod.images;
      if (!imgs || !imgs.length) return false;
      const n = c._ptgPhotoIdx || 0;
      const img = document.createElement('img');
      img.className = 'ptg-mock ptg-mock--photo';
      img.src = imgs[n % imgs.length];
      img.alt = c.getAttribute('aria-label') || prod.title;
      img.width = c.width; img.height = c.height; img.loading = 'lazy'; img.decoding = 'async';
      img.style.aspectRatio = c.width + ' / ' + c.height;
      c.replaceWith(img);
      return true;
    }
    function go(c) {
      if (c._ptgMounted) return; c._ptgMounted = true;
      if (usePhoto(c)) return;
      try { redraws.push(PTG.render.mount(c, JSON.parse(c.dataset.ptgMockup))); } catch (err) { console.error('PTG mockup failed', err); }
    }
    els.forEach((c) => {
      let k = 'tee'; try { const sp = JSON.parse(c.dataset.ptgMockup); k = sp.kind || (PTG.occasion(sp.occasion) || {}).card || 'tee'; } catch (e) { /* keep default */ }
      c._ptgPhotoIdx = photoCount[k] = (photoCount[k] === undefined ? 0 : photoCount[k] + 1);
    });
    els.forEach((c) => (io ? io.observe(c) : go(c)));
  }

  function buildOccasionCards() {
    const host = $('[data-ptg-occasion-cards]');
    if (!host) return;
    let fileImages = {};
    try { fileImages = JSON.parse(host.dataset.ptgOccasionImages || '{}'); } catch (e) { /* ignore bad JSON */ }
    let fileLinks = {};
    try { fileLinks = JSON.parse(host.dataset.ptgOccasionLinks || '{}'); } catch (e) { /* ignore bad JSON */ }
    const mp = (PTG.catalog && PTG.catalog.assets && PTG.catalog.assets.momentPhotos) || {};
    const cardImg = (id) => fileImages[id] || mp[id] || '';
    host.innerHTML = PTG.OCCASIONS.map((o, i) => {
      const spec = JSON.stringify({ kind: o.card, occasion: o.id, color: o.cardColor }).replace(/"/g, '&quot;');
      const pick = JSON.stringify({ occasion: o.id }).replace(/"/g, '&quot;');
      const prod = PTG.catalog && PTG.catalog.products && PTG.catalog.products[o.card];
      const manual = fileLinks[o.id]; // a link typed into the Occasion image block wins over the automatic one
      const href = manual || (prod && prod.url ? prod.url + '?moment=' + encodeURIComponent(o.id) : '');
      return '<article class="ptg-ocard">' +
        '<div class="ptg-ocard__media">' + (href ? '<a class="ptg-ocard__link" href="' + esc(href) + '" ><span class="ptg-ocard__sr">View the product page for ' + esc(o.name) + '</span></a>' : '') + '<span class="ptg-chip">' + (i + 1) + '. ' + esc(o.name.toUpperCase()) + '</span>' +
        (cardImg(o.id)
          ? '<img class="ptg-mock ptg-mock--photo" src="' + esc(cardImg(o.id)) + '" width="360" height="380" style="aspect-ratio:360/380" loading="lazy" decoding="async" alt="' + esc(o.name) + ' example">'
          : '<canvas class="ptg-mock" width="360" height="380" data-ptg-mockup="' + spec + '" role="img" aria-label="' + esc(o.name) + ' design preview"></canvas>') +
        '<div class="ptg-ocard__title"><strong>' + esc(o.cardTitle || o.name) + '</strong><span>“' + esc(o.headline) + '”</span></div></div>' +
        '<div class="ptg-ocard__body"><p>' + esc(o.text) + '</p>' +
        '<button type="button" class="ptg-btn ptg-btn--soft ptg-btn--block" data-ptg-pick="' + pick + '">Customize This Moment →</button>' +
        (href ? '<a class="ptg-ocard__prod" href="' + esc(href) + '">' + (manual || !prod ? 'View product page' : 'View ' + esc(prod.title) + ' page') + ' ↗</a>' : '') + '</div></article>';
    }).join('');
  }
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------- reflect studio state in cards ---------- */
  function paintState(st) {
    $$('[data-ptg-product-card]').forEach((card) => {
      const on = card.dataset.ptgProductCard === st.kind;
      card.classList.toggle('is-selected', on);
      const sel = $('.ptg-pcard__sel', card); if (sel) sel.hidden = !on;
      const lbl = $('[data-ptg-select-label]', card); if (lbl) { lbl.textContent = on ? 'Editing Now' : 'Select →'; lbl.classList.toggle('ptg-btn--primary', on); lbl.classList.toggle('ptg-btn--soft', !on); }
    });
    paintBundles(st);
  }
  function paintBundles(st) {
    const kind = (st && st.kind) || (PTG.catalog.products.blanket ? 'blanket' : PTG.kinds()[0]);
    const unit = (st && st.unitPrice) || PTG.fromPrice(kind);
    const prod = PTG.catalog.products[kind];
    $$('[data-ptg-bundle-card]').forEach((card) => {
      const n = parseInt(card.dataset.ptgBundleCard, 10);
      const p = PTG.pricing(new Array(n).fill(unit));
      const set = (sel, txt) => { const e = $(sel, card); if (e) e.textContent = txt; };
      set('[data-ptg-b-final]', unit ? PTG.money(p.total) : '—');
      set('[data-ptg-b-orig]', unit ? PTG.money(p.subtotal) : '');
      set('[data-ptg-b-save]', unit && p.discount ? 'Save ' + PTG.money(p.discount) : '');
      set('[data-ptg-b-per]', unit ? PTG.money(p.perGift) + (prod ? ' ' + PTG.catalog.currency : '') : '—');
      set('[data-ptg-b-pct]', p.pct);
    });
  }
  document.addEventListener('ptg:state', (e) => paintState(e.detail));

  function init() {
    buildOccasionCards();
    mountMockups(document);
    paintBundles(null);
    if (PTG.render && PTG.render.fontsReady) PTG.render.fontsReady().then(() => redraws.forEach((f) => f()));
    if (location.hash && document.getElementById(location.hash.slice(1))) setTimeout(() => PTG.scrollTo(location.hash.slice(1)), 400);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

  /* keep cart counts in sync with Dawn's section re-render (cart-icon-bubble replaces markup) */
  PTG.setCartCount = (n) => $$('[data-ptg-cart-count]').forEach((e) => (e.textContent = n));
})();
