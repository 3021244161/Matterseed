/* Immutable local checkpoints. IndexedDB commits one record per transaction. */
(() => {
  'use strict';
  const FORMAT = 'matterseed.world';
  const BIOMES = Object.freeze({
    nursery: '溪岸花圃',
    valley: '翡翠山谷',
    hanging: '浮光群岛',
    frost: '霜松湖岸',
    volcanic: '熔岩盆地',
    empty: '空白画布',
  });
  const seedsKey = 'matterseed.worlds.v1';
  let database;

  function id() {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
    return 'world-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
  }

  function openDatabase() {
    if (!database)
      database = new Promise((resolve) => {
        try {
          const request = indexedDB.open('matterseed-library', 1);
          request.onupgradeneeded = () => request.result.createObjectStore('worlds', { keyPath: 'id' });
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
    return database;
  }

  async function operation(method, arg) {
    const db = await openDatabase();
    if (!db) {
      // Each checkpoint gets its own key so independent tabs cannot overwrite each other's list.
      const prefix = seedsKey + '.';
      if (method === 'put') return localStorage.setItem(prefix + arg.id, JSON.stringify(arg));
      const legacy = JSON.parse(localStorage.getItem(seedsKey) || '[]');
      if (method === 'delete') {
        if (legacy.some((row) => row.id === arg)) localStorage.setItem(prefix + arg, 'null');
        else localStorage.removeItem(prefix + arg);
        return;
      }
      if (method === 'get') {
        const current = localStorage.getItem(prefix + arg);
        return current === null ? legacy.find((row) => row.id === arg) : JSON.parse(current);
      }
      const saved = new Map(legacy.map((row) => [row.id, row]));
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key?.startsWith(prefix)) continue;
        const row = JSON.parse(localStorage.getItem(key));
        if (row) saved.set(row.id, row);
        else saved.delete(key.slice(prefix.length));
      }
      return [...saved.values()];
    }
    return new Promise((resolve, reject) => {
      const mode = method === 'getAll' || method === 'get' ? 'readonly' : 'readwrite';
      const transaction = db.transaction('worlds', mode);
      const store = transaction.objectStore('worlds');
      const request = arg === undefined ? store[method]() : store[method](arg);
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = transaction.onabort = () =>
        reject(transaction.error || new Error('存档事务未完成'));
    });
  }

  const crcTable = Uint32Array.from({ length: 256 }, (_, byte) => {
    let value = byte;
    for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
    return value >>> 0;
  });

  // Canonical key order lets formatted or re-serialized JSON retain its integrity check.
  function checksum(seed) {
    const fields = [
      'format',
      'version',
      'name',
      'seed',
      'biome',
      'mode',
      'checkpoint',
      'parent',
      'engine',
      'systems',
      'discoveries',
      'mission',
      'completed',
    ];
    const payload = fields.map((key) => seed[key] ?? null);
    const sorted = (_, item) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
      return Object.fromEntries(
        Object.keys(item)
          .sort()
          .map((key) => [key, item[key]]),
      );
    };
    const bytes = new TextEncoder().encode(JSON.stringify(payload, sorted));
    let crc = 0xffffffff;
    for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
    return 'crc32-' + ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, '0');
  }

  function validate(seed) {
    const string = (s, max) => typeof s === 'string' && s.length > 0 && s.length <= max;
    const level = seed?.engine;
    if (
      seed?.format !== FORMAT ||
      ![1, 2, 3, 4, 5].includes(seed.version) ||
      (seed.version >= 2 &&
        (level?.version !== seed.version ||
          typeof level.fields !== 'string' ||
          level.fields.length > 1750000)) ||
      !string(seed.name, 48) ||
      !Object.hasOwn(BIOMES, seed.biome) ||
      !Number.isInteger(seed.seed) ||
      seed.seed < 0 ||
      seed.seed > 0xffffffff ||
      !window.MatterSystems.modes.some((m) => m.id === seed.mode) ||
      level?.width !== 416 ||
      level?.height !== 232 ||
      typeof level?.data !== 'string' ||
      level.data.length > 2500000 ||
      !seed.systems ||
      typeof seed.systems !== 'object' ||
      seed.systems.mode !== seed.mode ||
      !Array.isArray(seed.discoveries) ||
      seed.discoveries.length > 4096 ||
      seed.discoveries.some((key) => !string(key, 100) || !MatterSim.recipes.some((r) => r.id === key)) ||
      !Array.isArray(seed.completed) ||
      seed.completed.length > 32 ||
      seed.completed.some((key) => !string(key, 40)) ||
      (seed.mission != null &&
        (!string(seed.mission.id, 40) ||
          !Number.isInteger(seed.mission.stage) ||
          seed.mission.stage < 0 ||
          seed.mission.stage > 12))
    ) {
      throw new Error('世界种子的格式、模式或数据无效');
    }
    if (seed.parent != null && !string(seed.parent, 100)) throw new Error('分支来源无效');
    if (seed.checkpoint != null && (!string(seed.checkpoint, 100) || seed.checkpoint === seed.parent))
      throw new Error('存档标识无效');
    if (
      seed.systems.tick !== level.tick ||
      seed.systems.seed !== seed.seed ||
      !Array.isArray(seed.systems.seen) ||
      new Set(seed.discoveries).size !== seed.discoveries.length ||
      seed.systems.seen.length !== seed.discoveries.length ||
      seed.discoveries.some((key) => !seed.systems.seen.includes(key)) ||
      new Set(seed.completed).size !== seed.completed.length
    )
      throw new Error('模拟与世界记录不一致');
    if (seed.checksum !== undefined && seed.checksum !== checksum(seed)) throw new Error('世界种子校验失败');
    return seed;
  }

  async function store(seed, thumbnail) {
    validate(seed);
    const localId = id();
    const saved = { ...seed, checkpoint: seed.checkpoint || localId };
    const record = {
      id: localId,
      created: Date.now(),
      thumbnail,
      seed: { ...saved, checksum: checksum(saved) },
    };
    await operation('put', record);
    return record.id;
  }

  function download(seed) {
    validate(seed);
    const saved = { ...seed, checkpoint: seed.checkpoint || id() };
    const blob = new Blob([JSON.stringify({ ...saved, checksum: checksum(saved) })], {
      type: 'application/json',
    });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = seed.name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_') + '.matterseed.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  window.MatterSeeds = Object.freeze({
    FORMAT,
    BIOMES,
    id,
    validate,
    store,
    download,
    list: () => operation('getAll'),
    get: (key) => operation('get', key),
    remove: (key) => operation('delete', key),
  });
})();
