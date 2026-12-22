/* PrintToGift core: namespace, static design data, money + bundle maths, tiny event helpers.
   No dependencies. Other ptg-*.js files attach to window.PTG. */
(function () {
  'use strict';
  const PTG = (window.PTG = window.PTG || {});

  /* ---------- catalog (from theme settings via snippets/ptg-catalog.liquid) ---------- */
  let catalog = { products: {}, rules: { tiers: [], freeShipThreshold: 7500 }, storage: {}, routes: {}, currency: 'AUD', locale: 'en-AU' };
  try {
    const el = document.getElementById('ptg-catalog');
    if (el) catalog = JSON.parse(el.textContent);
  } catch (e) {
    console.error('PTG: could not parse catalog', e);
  }
  PTG.catalog = catalog;

  /* ---------- design data ---------- */
  PTG.GLOWS = [
    { id: 'yellow', name: 'Yellow', hex: '#F4C84A' },
    { id: 'pink', name: 'Pink', hex: '#F25CA8' },
    { id: 'cyan', name: 'Cyan', hex: '#4CC9F0' },
    { id: 'orange', name: 'Orange', hex: '#F28C38' },
    { id: 'purple', name: 'Purple', hex: '#9B5DE5' },
    { id: 'green', name: 'Green', hex: '#3DBE8B' },
  ];

  PTG.SLOT_ROLES = ['Center Big Star Photo', 'Supporting Photo', 'Supporting Photo', 'Supporting Photo', 'Heart Highlight Photo', 'Top Bonus Photo (optional)'];
  /** Role label for a slot; the cluster layout has no heart, so slot 5 is a plain supporting photo there. */
  PTG.slotRole = (i, hasHeart) => (i === 4 && !hasHeart ? 'Supporting Photo' : PTG.SLOT_ROLES[i]);

  // layout: which collage arrangement the renderer uses. kind/color = default sample mockup on the gallery card.
  PTG.OCCASIONS = [
    { id: 'newborn', name: 'Newborn Superstar', headline: 'WELCOME TO THE WORLD', subtitle: 'NEWBORN SUPERSTAR', glow: 'yellow', layout: 'hero', card: 'tee', cardColor: 'black', text: 'Tiny hands, sleepy smiles, and the day your whole life changed forever. Turn your baby’s first photos into a keepsake every parent and grandparent will hold close for years.' },
    { id: 'best-friend', name: 'Best Friend Star', cardTitle: 'Best Friend Hollywood Star', headline: 'NO MORE BORING GIFTS', subtitle: 'BEST FRIEND SUPERSTAR', glow: 'orange', layout: 'hero', card: 'tee', cardColor: 'black', text: 'They already post photos like a movie star—now put them on their very own 90s superstar shirt. Give them the one birthday surprise they will never see coming.' },
    { id: 'anniversary', name: 'Couple Anniversary', headline: 'FOREVER & ALWAYS', subtitle: 'HAPPY ANNIVERSARY', glow: 'pink', layout: 'hero', card: 'hoodie', cardColor: 'green', text: 'Forget predictable flowers or gift cards that fade in a week. Celebrate your favorite moments together on a vintage keepsake made just for the two of you.' },
    { id: 'kids-birthday', name: 'Kids’ Birthday Star', headline: 'BIRTHDAY LEGEND', subtitle: 'LITTLE SUPERSTAR', glow: 'cyan', layout: 'hero', card: 'tee', cardColor: 'white', text: 'Make your child feel like the biggest celebrity on their special day. Watch their eyes light up when they unwrap a shirt covered in their own happiest smiles.' },
    { id: 'wedding', name: 'Wedding & Engagement', headline: 'TWO HEARTS, ONE STORY', subtitle: 'JUST MARRIED FOREVER', glow: 'yellow', layout: 'hero', card: 'tee', cardColor: 'white', text: 'From the first “Yes” to the wedding dance, keep your happiest day alive long after the party ends. A one-of-a-kind gift for the bride, groom, or bridal party.' },
    { id: 'maternity', name: 'Maternity & Expecting', cardTitle: 'Maternity & Expecting Parents', headline: 'BEFORE WE MEET YOU', subtitle: 'SOON TO BE MOM & DAD', glow: 'pink', layout: 'hero', card: 'hoodie', cardColor: 'pink', text: 'Celebrate the magic of waiting for your little one to arrive. Turn your favorite bump photos into a cozy memory blanket or hoodie you will treasure forever.' },
    { id: 'grandparents', name: 'Grandparents Tribute', headline: 'OUR GREATEST BLESSING', subtitle: 'BEST GRANDMA & GRANDPA', glow: 'purple', layout: 'hero', card: 'blanket', cardColor: 'navy', text: 'Parents and grandparents never ask for expensive things—they only want their family close. Put all the grandkids on one soft blanket or shirt that warms their heart every single day.' },
    { id: 'partner', name: 'Romantic Partner', headline: 'I LOVE MY GIRLFRIEND', subtitle: 'MY FAVORITE PERSON', glow: 'pink', layout: 'hero', card: 'tee', cardColor: 'black', text: 'Show off the person who owns your heart every single day. Put 5 of your cutest selfies together on a shirt they will never stop wearing.' },
    { id: 'pets', name: 'Beloved Pets', headline: 'BEST FRIEND FOREVER', subtitle: 'OUR FUR BABY SUPERSTAR', glow: 'orange', layout: 'hero', card: 'tee', cardColor: 'pink', text: 'They are not just pets—they are family who love us unconditionally. Turn their cutest and funniest photos into a vintage tribute you can wear anywhere.' },
    { id: 'reunion', name: 'Family Reunion', headline: 'STRONGER TOGETHER', subtitle: 'OUR BEAUTIFUL FAMILY', glow: 'green', layout: 'hero', card: 'frame', cardColor: 'black', text: 'Bring brothers, sisters, and parents closer together for holidays and group photos. A matching keepsake pack that turns every family trip into a lasting memory.' },
    { id: 'family', name: 'Family Portrait', headline: 'THE FAMILY', subtitle: 'FAMILY FIRST', glow: 'purple', layout: 'hero', card: 'tee', cardColor: 'black', text: 'Mum, dad and the kids on one lightning-bolt keepsake. Put the whole family together on a shirt, hoodie or blanket that says everything without a word.' },
  ];
  PTG.occasion = (id) => PTG.OCCASIONS.find((o) => o.id === id) || PTG.OCCASIONS[0];
  PTG.glow = (id) => PTG.GLOWS.find((g) => g.id === id) || PTG.GLOWS[0];

  /* ---------- colours ---------- */
  const COLOR_MAP = [
    [/espresso/, '#3b2a22'], [/dark heather/, '#45454a'], [/heather|ash/, '#aeaeb2'], [/royal/, '#2b4fa3'],
    [/black|charcoal/, '#1c1b1a'], [/white|ivory/, '#f5f3ee'], [/navy|midnight/, '#1f2a5c'], [/forest|green|olive|sage/, '#1f4d34'],
    [/beige|cream|sand|natural|oat|stone|tan/, '#e6dccb'], [/pink|rose|blush/, '#dba9b2'], [/grey|gray|slate/, '#8e8e8e'],
    [/red|burgundy|maroon/, '#8a2430'], [/blue|sky|denim/, '#4a6fa5'], [/brown|chocolate|coffee/, '#5b4032'], [/yellow|mustard/, '#d9b13a'], [/orange|rust/, '#c4622d'], [/purple|lilac|lavender/, '#7b62a6'],
  ];
  PTG.colorHex = function (name) {
    const n = String(name || '').toLowerCase();
    for (const [re, hex] of COLOR_MAP) if (re.test(n)) return hex;
    return '#cfcac2';
  };
  PTG.isDark = function (hex) {
    const h = hex.replace('#', '');
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.substr(i, 2), 16));
    return (r * 299 + g * 587 + b * 114) / 1000 < 140;
  };

  /* ---------- money + bundle maths (integer cents only) ---------- */
  const fmt = new Intl.NumberFormat(catalog.locale || 'en-AU', { style: 'currency', currency: catalog.currency || 'AUD', currencyDisplay: 'narrowSymbol' });
  PTG.money = (cents) => fmt.format((cents || 0) / 100);
  PTG.moneyBare = (cents) => ((cents || 0) / 100).toFixed(2);

  PTG.tierPct = function (count) {
    const t = (catalog.rules.tiers || []).find((x) => count >= x.min);
    return t ? t.pct : 0;
  };

  /** prices: array of per-gift cents. Returns all figures in cents. */
  PTG.pricing = function (prices) {
    const count = prices.length;
    const subtotal = prices.reduce((a, b) => a + b, 0);
    const pct = PTG.tierPct(count);
    // Shopify takes the percentage off each unit and rounds that unit discount DOWN to whole cents,
    // so do the same per gift (every gift is one unit) or the total drifts by a few cents.
    const discount = prices.reduce((a, p) => a + Math.floor((p * pct) / 100), 0);
    const total = subtotal - discount;
    const threshold = catalog.rules.freeShipThreshold || 0;
    return {
      count, subtotal, pct, discount, total,
      perGift: count ? Math.round(total / count) : 0,
      freeShip: total >= threshold,
      shipGap: Math.max(0, threshold - total),
    };
  };

  /* ---------- product helpers ---------- */
  PTG.kinds = () => ['tee', 'blanket', 'hoodie', 'frame', 'towel'].filter((k) => catalog.products[k]);
  const norm = (s) => String(s || '').toLowerCase();
  PTG.optionIndex = function (product, re) {
    return (product.options || []).findIndex((o) => re.test(norm(typeof o === 'string' ? o : o.name)));
  };
  PTG.colorIndex = (p) => PTG.optionIndex(p, /colou?r|fabric/);
  PTG.sizeIndex = (p) => PTG.optionIndex(p, /size/);
  PTG.fromPrice = function (kind) {
    const p = catalog.products[kind];
    if (!p) return 0;
    const av = p.variants.filter((v) => v.available);
    return Math.min.apply(null, (av.length ? av : p.variants).map((v) => v.price));
  };

  PTG.debounce = function (fn, ms) {
    let t;
    return function () { const a = arguments, c = this; clearTimeout(t); t = setTimeout(() => fn.apply(c, a), ms); };
  };
  PTG.uid = () => 'ptg-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  PTG.emit = (name, detail) => document.dispatchEvent(new CustomEvent(name, { detail }));
})();
