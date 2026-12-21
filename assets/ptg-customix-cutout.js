/* PrintToGift: automatic background removal for Customix photo uploads.
   Customix's own remover is a paid feature, so this intercepts the photo picker's file input,
   runs PTG.cutout (in-browser) on each image and hands Customix the transparent PNG instead.
   If the cut-out fails for any reason the original photo is passed through untouched. */
(function () {
  'use strict';
  var BUSY = 'ptg-cx-busy';

  function toast(msg) {
    var el = document.getElementById('ptg-cx-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'ptg-cx-toast';
      el.setAttribute('role', 'status');
      el.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483000;background:#171717;color:#fff;padding:12px 20px;border-radius:999px;font:600 14px/1.2 "Plus Jakarta Sans",system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.25);display:none';
      document.body.appendChild(el);
    }
    el.textContent = msg || '';
    el.style.display = msg ? 'block' : 'none';
  }

  async function process(input) {
    var files = Array.prototype.slice.call(input.files || []);
    var out = [], n = 0;
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      if (!/^image\/(png|jpe?g|webp)$/i.test(f.type)) { out.push(f); continue; }
      n++;
      toast('Removing background' + (files.length > 1 ? ' (' + n + ' of ' + files.length + ')' : '') + '…');
      try {
        var blob = await window.PTG.cutout(f);
        out.push(new File([blob], f.name.replace(/\.[^.]+$/, '') + '-cutout.png', { type: 'image/png' }));
      } catch (err) {
        out.push(f);
      }
    }
    toast('');
    return out;
  }

  document.addEventListener('change', function (e) {
    var input = e.target;
    if (!input || input.tagName !== 'INPUT' || input.type !== 'file') return;
    if (input.closest('.ptg-studio, .ptg-pdp, [data-ptg-studio]')) return; // our own pages already remove backgrounds
    if (input[BUSY] === 'done') { input[BUSY] = ''; return; }              // the re-dispatched event: let Customix see it
    if (!window.PTG || typeof window.PTG.cutout !== 'function' || !input.files || !input.files.length) return;
    e.stopImmediatePropagation();
    if (input[BUSY] === 'working') return;
    input[BUSY] = 'working';
    process(input).then(function (files) {
      var dt = new DataTransfer();
      files.forEach(function (f) { dt.items.add(f); });
      input.files = dt.files;
      input[BUSY] = 'done';
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }).catch(function () {
      toast('');
      input[BUSY] = 'done';
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }, true);
})();
