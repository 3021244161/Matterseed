/* A capture is sent only to the loopback archive, following the player's camera click. */
(() => {
  'use strict';
  const FORMAT = 'matterseed.capture';
  const local =
    location.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname);
  const api = local
    ? (location.port === '4175' ? 'http://' + location.hostname + ':4176' : '') + '/api/captures'
    : null;
  let dbPromise,
    timer,
    backoff = 3000;
  function db() {
    if (!dbPromise)
      dbPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open('matterseed-capture-outbox', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('pending', { keyPath: 'id' });
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    return dbPromise;
  }
  async function pending(method, arg) {
    const database = await db();
    return new Promise((resolve, reject) => {
      const tx = database.transaction(
        'pending',
        method === 'getAllKeys' || method === 'get' ? 'readonly' : 'readwrite',
      );
      const store = tx.objectStore('pending'),
        request = arg === undefined ? store[method]() : store[method](arg);
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  }
  function download(scene) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(scene)], { type: 'application/json' }));
    a.download = scene.id + '.matterseed-capture.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  }
  function identifier(date) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return (
      'MS-' +
      date.toISOString().slice(0, 10).replace(/-/g, '') +
      '-' +
      Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
    );
  }
  async function request(suffix, opts = {}) {
    if (!api) throw new Error('此入口使用离线现场文件');
    const control = new AbortController(),
      timeout = setTimeout(() => control.abort(), 8000);
    try {
      const res = await fetch(api + suffix, {
        ...opts,
        signal: control.signal,
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
      });
      if (!res.ok) throw new Error('本机现场后台未接收');
      return await res.json();
    } finally {
      clearTimeout(timeout);
    }
  }
  async function send(scene) {
    const receipt = await request('', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(scene),
    });
    if (receipt.id !== scene.id || !receipt.committed || receipt.tick !== scene.ui.tick)
      throw new Error('后台回执无效');
    return receipt;
  }
  function retrySoon() {
    if (!api || timer) return;
    timer = setTimeout(async () => {
      timer = null;
      try {
        const ids = await pending('getAllKeys');
        for (const id of ids) {
          const s = await pending('get', id);
          if (s) {
            await send(s);
            await pending('delete', id);
            window.dispatchEvent(new CustomEvent('matterseed-capture-synced', { detail: id }));
          }
        }
        backoff = 3000;
      } catch {
        backoff = Math.min(60000, 2 * backoff);
        retrySoon();
      }
    }, backoff);
  }
  function resume() {
    if (api)
      pending('getAllKeys')
        .then((ids) => {
          if (ids.length) retrySoon();
        })
        .catch(() => {});
  }
  async function capture(seed, ui, worldCanvas) {
    ui = structuredClone(ui);
    const now = new Date(),
      id = identifier(now);
    const snap = document.createElement('canvas');
    snap.width = worldCanvas.width;
    snap.height = worldCanvas.height;
    snap.getContext('2d').drawImage(worldCanvas, 0, 0);
    const worldImage = snap.toDataURL('image/png');
    const scene = {
      format: FORMAT,
      version: 1,
      id,
      capturedAt: now.toISOString(),
      seed,
      ui,
      worldImage,
      screen: worldImage,
    };
    const panel = document.fullscreenElement || document.documentElement;
    try {
      const scale = Math.min(1.4, Math.sqrt(6500000 / (innerWidth * innerHeight)));
      const screenshot = await window.html2canvas(panel, {
        backgroundColor: '#101116',
        logging: false,
        useCORS: false,
        scale,
        width: innerWidth,
        height: innerHeight,
        x: panel === document.documentElement ? scrollX : 0,
        y: panel === document.documentElement ? scrollY : 0,
        onclone: (cloned) => {
          const world = cloned.getElementById('world');
          if (world) {
            world.width = snap.width;
            world.height = snap.height;
            world.getContext('2d').drawImage(snap, 0, 0);
          }
        },
      });
      scene.screen = screenshot.toDataURL('image/png');
      scene.ui.imageScope = 'game-viewport';
    } catch {
      scene.ui.imageScope = 'game-canvas';
    }
    if (!api) {
      download(scene);
      return { id, status: 'file' };
    }
    let queued = false;
    try {
      await pending('put', scene);
      queued = true;
    } catch {
      /* A direct archive write can still succeed. */
    }
    try {
      await send(scene);
      if (queued) await pending('delete', id).catch(() => {});
      return { id, status: 'archived' };
    } catch {
      if (queued) {
        retrySoon();
        return { id, status: 'pending' };
      }
      download(scene);
      return { id, status: 'file' };
    }
  }
  async function replay(id) {
    if (!/^MS-[0-9]{8}-[a-f0-9]{32}$/.test(id)) throw new Error('现场编号无效');
    return request('/' + id);
  }
  async function list() {
    const queued = await pending('getAllKeys').catch(() => []);
    const unsent = [];
    for (const key of queued.slice(-20)) {
      const r = await pending('get', key);
      if (r)
        unsent.push({
          id: r.id,
          capturedAt: r.capturedAt,
          world: r.seed.name,
          tick: r.ui.tick,
          queued: true,
        });
    }
    let archived = [];
    if (api) {
      try {
        archived = (await request('')).captures || [];
      } catch {
        /* Pending records remain exportable. */
      }
    }
    return [...archived, ...unsent.filter((r) => !archived.some((a) => a.id === r.id))].sort((a, b) =>
      b.capturedAt.localeCompare(a.capturedAt),
    );
  }
  async function downloadPending(id) {
    const r = await pending('get', id);
    if (r) download(r);
  }
  window.MatterCapture = { capture, replay, resume, list, downloadPending, FORMAT };
})();
