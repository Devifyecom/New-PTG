/* PrintToGift cart integration: prepares production files, then adds every gift to the
   Shopify cart as its own line item through the Ajax Cart API. */
(function () {
  'use strict';
  const PTG = (window.PTG = window.PTG || {});

  function say(cb, msg) { if (cb) cb(msg); }

  /** Checkout only shows line-item properties as plain text, so give it a short link (the storefront opens the picture: snippets/ptg-design-link.liquid)
   *  instead of the long storage address: /?vd=<design id>.<22-char code of the file's uuid>. Falls back to the full address for any other shape. */
  function shortDesignLink(url) {
    const m = /\/ptg-uploads\/([^/]+)\/preview-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jpg$/i.exec(url || '');
    if (!m) return url;
    const hex = m[2].replace(/-/g, ''); let bin = '';
    for (let i = 0; i < 32; i += 2) bin += String.fromCharCode(parseInt(hex.substr(i, 2), 16));
    return location.origin + '/?vd=' + m[1] + '.' + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  /** Persist everything fulfilment needs for one gift. Returns hidden property values. */
  async function prepareGift(g, idx, total, progress) {
    const tag = total > 1 ? 'gift ' + (idx + 1) + ' of ' + total : 'your gift';
    const props = {};
    if (!PTG.uploader.configured()) { props._storage = 'NONE (test mode - no print files)'; return props; }

    // 1) any photo not yet stored. A free-form ("Customise") design keeps its images as layers instead (up to 10).
    const imgs = g.free ? g.free.layers.filter((l) => l.k === 'img').map((l) => [l, l]) : null;
    if (imgs) for (let i = 0; i < imgs.length; i++) {
      const l = imgs[i][0];
      if (!l.remoteUrl) { say(progress, 'Saving photo ' + (i + 1) + ' for ' + tag + '…'); l.remoteUrl = await PTG.uploader.upload(l.file, 'photo', g.id, l.name); }
      props['_photo_' + (i + 1)] = l.remoteUrl;
    }
    for (let i = 0; i < (imgs ? 0 : 5); i++) {
      const p = g.photos[i];
      if (!p || !p.img) continue; // only the photos the customer actually added (1 to 5)
      if (!p.remoteUrl) {
        say(progress, 'Saving photo ' + (i + 1) + ' for ' + tag + '…');
        p.remoteUrl = await PTG.uploader.upload(p.file, 'photo', g.id, p.name);
      }
      props['_photo_' + (i + 1)] = p.remoteUrl;
    }
    const design = g.toDesign();
    // 2) print-ready artwork
    say(progress, 'Creating print file for ' + tag + '…');
    const prod = await PTG.render.production(design);
    props._artwork = await PTG.uploader.upload(prod.blob, 'artwork', g.id, 'artwork-' + prod.width + 'x' + prod.height + '.png');
    props._artwork_px = prod.width + 'x' + prod.height;
    // 3) cart thumbnail
    const thumb = await PTG.render.thumbnail(design, 600);
    props._preview = await PTG.uploader.upload(thumb, 'preview', g.id, 'preview.jpg');
    // 4) reproducible design config
    const cfg = g.toConfig();
    props._config = await PTG.uploader.upload(new Blob([JSON.stringify(cfg)], { type: 'application/json' }), 'config', g.id, 'design.json');
    props._adjust = JSON.stringify(cfg.photos.map((p) => [p.zoom, p.x, p.y]));
    props['View your design'] = shortDesignLink(props._preview); // visible at checkout + in emails/orders, where Shopify shows the product's stock image instead of the customer's design
    return props;
  }

  async function addGifts(gifts, progress) {
    const n = gifts.length, pct = PTG.tierPct(n);
    const items = [];
    for (let i = 0; i < n; i++) {
      const g = gifts[i];
      const hidden = await prepareGift(g, i, n, progress);
      const properties = Object.assign({
        Occasion: PTG.occasion(g.occasion).name,
        Headline: g.headline,
        Subtitle: g.subtitle,
        'Glow colour': PTG.glow(g.glow).name,
      }, g.bg ? { Background: 'Background ' + g.bg } : {}, hidden, {
        _design_id: g.id,
        _gift_no: (i + 1) + '/' + n,
        _bundle: n + '-gifts-' + pct + 'pct',
      });
      items.push({ id: g.variant.id, quantity: 1, properties });
    }
    return post(items, progress);
  }

  /** POST line items to the Ajax Cart API and refresh the drawer / bag counter. */
  async function post(items, progress) {
    say(progress, 'Adding to your bag…');
    const res = await fetch(PTG.catalog.routes.cartAdd + '.js', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ items, sections: 'cart-drawer,cart-icon-bubble', sections_url: window.location.pathname }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.description || data.message || 'Shopify could not add this to your bag (' + res.status + ').');

    const drawer = document.querySelector('cart-drawer');
    if (drawer && data.sections) {
      drawer.renderContents(data);
      // the drawer is server-rendered empty on first load; clear the flag or its items stay hidden
      drawer.classList.remove('is-empty');
    } else {
      window.location.href = PTG.catalog.routes.cart;
    }
    fetch('/cart.js').then((r) => r.json()).then((c) => PTG.setCartCount && PTG.setCartCount(c.item_count)).catch(() => {});
    return data;
  }

  /** Product page: one design added as a single line with a quantity (bundle discounts count units). */
  async function addPack(g, qty, progress) {
    const hidden = await prepareGift(g, 0, 1, progress);
    const pct = PTG.tierPct(qty);
    const properties = Object.assign({}, g.extraProps || {}, {
      Headline: g.headline, Subtitle: g.subtitle,
    }, hidden, { _design_id: g.id, _bundle: qty + '-pack-' + pct + 'pct' });
    return post([{ id: g.variant.id, quantity: qty, properties }], progress);
  }

  /** Free-form design: one design, several colour / size lines (lines: [{ id: variantId, qty }]); bundle savings count all units together. */
  async function addMulti(g, lines, progress) {
    const hidden = await prepareGift(g, 0, 1, progress);
    const total = lines.reduce((a, l) => a + l.qty, 0), pct = PTG.tierPct(total);
    const items = lines.map((l) => ({ id: l.id, quantity: l.qty, properties: Object.assign({}, g.extraProps || {}, { Headline: g.headline, Subtitle: g.subtitle }, hidden, { _design_id: g.id, _bundle: total + '-pack-' + pct + 'pct' }) }));
    return post(items, progress);
  }

  PTG.cart = { addGifts, addPack, addMulti };
})();
