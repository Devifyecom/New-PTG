/* PrintToGift uploader: client-side validation, decoding, and POST to the configured storage endpoint.
   Shopify themes cannot store customer files themselves, so persistence is delegated to
   settings.ptg_upload_endpoint (contract in docs/PTG-SETUP.md). */
(function () {
  'use strict';
  const PTG = (window.PTG = window.PTG || {});
  const ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];

  const storage = () => PTG.catalog.storage || {};
  const configured = () => !!storage().endpoint;

  function validate(file) {
    if (!file) return 'No file selected.';
    if (!ALLOWED.includes(file.type)) return 'Please choose a JPG, PNG or WEBP photo.';
    const max = (storage().maxFileMB || 15) * 1024 * 1024;
    if (file.size > max) return 'That photo is ' + (file.size / 1048576).toFixed(1) + 'MB. The maximum is ' + storage().maxFileMB + 'MB.';
    if (file.size < 10 * 1024) return 'That image is too small to print well. Please choose a larger photo.';
    return null;
  }

  function decode(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        if (img.naturalWidth < 600 || img.naturalHeight < 600) {
          URL.revokeObjectURL(url);
          return reject(new Error('Photo is too low-resolution (' + img.naturalWidth + '×' + img.naturalHeight + '). Please use at least 600px on each side.'));
        }
        resolve({ img, objectUrl: url, width: img.naturalWidth, height: img.naturalHeight });
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('We could not read that image. Try another file.')); };
      img.src = url;
    });
  }

  /** Upload a Blob/File. kind: photo | artwork | preview | config. Resolves to a persistent https URL. */
  async function upload(blob, kind, designId, filename) {
    if (!configured()) throw new Error('Photo storage is not configured.');
    const fd = new FormData();
    fd.append('file', blob, filename || kind);
    fd.append('kind', kind);
    fd.append('design_id', designId);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 120000);
    try {
      const res = await fetch(storage().endpoint, { method: 'POST', body: fd, signal: ctrl.signal });
      if (!res.ok) throw new Error('Upload failed (' + res.status + ').');
      const json = await res.json();
      if (!json || !/^https:\/\//.test(json.url || '')) throw new Error('Upload endpoint returned an invalid response.');
      return json.url;
    } catch (e) {
      if (e.name === 'AbortError') throw new Error('Upload timed out. Check your connection and try again.');
      throw e;
    } finally { clearTimeout(timer); }
  }

  /** Re-load a previously uploaded photo (after a page refresh). Needs CORS on the storage host. */
  function loadRemote(url) {
    return new Promise((resolve, reject) => {
      const img = new Image(); img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Could not reload a saved photo.'));
      img.src = url;
    });
  }

  PTG.uploader = { validate, decode, upload, loadRemote, configured, ALLOWED };
})();
