/* Immutable local checkpoints. IndexedDB commits one record per transaction. */
(() => {
  'use strict';
  const FORMAT = 'matterseed.world';
  const BIOMES = Object.freeze({valley:'翡翠山谷', hanging:'浮光群岛', frost:'霜松湖岸', volcanic:'熔岩盆地', empty:'空白画布'});
  const seedsKey = 'matterseed.worlds.v1';
  let database;

  function id() {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
    return 'world-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
  }

  function openDatabase() {
    if (!database) database = new Promise(resolve => {
      try {
        const request = indexedDB.open('matterseed-library', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('worlds', {keyPath:'id'});
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(null);
      } catch { resolve(null); }
    });
    return database;
  }

  async function operation(method, arg) {
    const db = await openDatabase();
    if (!db) {
      const saved = JSON.parse(localStorage.getItem(seedsKey) || '[]');
      if (method === 'getAll') return saved;
      if (method === 'get') return saved.find(row => row.id === arg);
      const rest = saved.filter(row => row.id !== (arg?.id || arg));
      if (method === 'put') rest.push(arg);
      localStorage.setItem(seedsKey, JSON.stringify(rest));
      return;
    }
    return new Promise((resolve, reject) => {
      const mode = method === 'getAll' || method === 'get' ? 'readonly' : 'readwrite';
      const transaction = db.transaction('worlds', mode);
      const store = transaction.objectStore('worlds');
      const request = arg === undefined ? store[method]() : store[method](arg);
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = transaction.onabort = () => reject(transaction.error || new Error('存档事务未完成'));
    });
  }

  function validate(seed) {
    const string = (s,max) => typeof s === 'string' && s.length > 0 && s.length <= max;
    const level = seed?.engine;
    if (seed?.format !== FORMAT || seed.version !== 1 || !string(seed.name, 48) ||
        !Object.hasOwn(BIOMES, seed.biome) || !Number.isInteger(seed.seed) || seed.seed < 0 || seed.seed > 0xffffffff ||
        !window.MatterSystems.modes.some(m => m.id === seed.mode) ||
        level?.width !== 416 || level?.height !== 232 || typeof level?.data !== 'string' || level.data.length > 2500000 ||
        !seed.systems || typeof seed.systems !== 'object' || seed.systems.mode !== seed.mode ||
        !Array.isArray(seed.discoveries) || seed.discoveries.length > 4096 ||
        seed.discoveries.some(key => !string(key,100) || !MatterSim.recipes.some(r => r.id === key)) ||
        !Array.isArray(seed.completed) || seed.completed.length > 32 ||
        seed.completed.some(key => !string(key,40)) ||
        (seed.mission != null && (!string(seed.mission.id,40) || !Number.isInteger(seed.mission.stage) || seed.mission.stage < 0 || seed.mission.stage > 12))) {
      throw new Error('世界种子的格式、模式或数据无效');
    }
    if (seed.parent != null && !string(seed.parent,100)) throw new Error('分支来源无效');
    return seed;
  }

  async function store(seed, thumbnail) {
    validate(seed);
    const record = {id:id(), created:Date.now(), thumbnail, seed};
    await operation('put', record);
    return record.id;
  }

  function download(seed) {
    validate(seed);
    const blob = new Blob([JSON.stringify(seed)], {type:'application/json'});
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = seed.name.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_') + '.matterseed.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  window.MatterSeeds = Object.freeze({
    FORMAT,BIOMES,id,validate,store,download,
    list:() => operation('getAll'),get:key => operation('get',key),remove:key => operation('delete',key)
  });
})();
