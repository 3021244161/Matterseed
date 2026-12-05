/* Respiratory openings belong to the head. Air enclosed by solid or liquid
   has a finite shared oxygen reserve, measured in simulation breathing steps. */
(() => {
  'use strict';
  const capacity = 4;
  const openAir = { access: 'open', covered: false, depth: 0, load: 0 };
  function breathable(engine, site) {
    const id = engine.cells[site];
    return id === 0 || window.MatterFoliage.isLeaf(id) ||
      (engine.materialProperties[id].transport === 'gas' && id !== 6 && id !== 12 && id !== 20);
  }
  class Respiration {
    constructor(engine, permeable = breathable) {
      this.engine = engine;
      this.permeable = permeable;
      this.debt = new Map();
      this.seen = new Uint32Array(engine.cells.length);
      this.queue = new Int32Array(engine.cells.length);
      this.airHeight = new Int32Array(engine.width);
      this.pass = 0;
      this.begin();
    }
    begin() {
      this.rooms = new Map();
      this.airHeight.fill(-1);
    }
    reachesSky(site) {
      const e = this.engine, x = site % e.width;
      if (this.airHeight[x] < 0) {
        let y = 0;
        while (y < e.height && this.permeable(e, y * e.width + x)) y++;
        this.airHeight[x] = y;
      }
      return site < this.airHeight[x] * e.width;
    }
    region(start) {
      const cached = this.rooms.get(start);
      if (cached) {
        if (!cached.open) {
          while (cached.pos < cached.members.length && this.debt.get(cached.members[cached.pos]) === capacity) cached.pos++;
          cached.available = cached.members[cached.pos] ?? -1;
        }
        return cached;
      }
      if (this.reachesSky(start)) return {open: true};
      this.pass = (this.pass + 1) >>> 0;
      if (!this.pass) {
        this.seen.fill(0);
        this.pass = 1;
      }
      const e = this.engine, queue = this.queue;
      queue[0] = start;
      this.seen[start] = this.pass;
      let tail = 1, available = -1, open = false;
      for (let head = 0; head < tail; head++) {
        const site = queue[head];
        if (this.reachesSky(site)) { open = true; break; }
        if (available < 0 && this.debt.get(site) !== capacity) available = site;
        for (let direction = 0; direction < 4; direction++) {
          const neighbor = e.neighbor(site, direction);
          if (neighbor < 0 || this.seen[neighbor] === this.pass || !this.permeable(e, neighbor)) continue;
          this.seen[neighbor] = this.pass;
          queue[tail++] = neighbor;
        }
      }
      const info = open ? {open} : {open, available, members: queue.slice(0, tail), pos: 0};
      for (let n = 0; n < tail; n++) this.rooms.set(queue[n], info);
      return info;
    }
    sample(animal, pixels, spend = false) {
      const e = this.engine;
      let covered = false, submerged = false, headCount = 0, depth = 0, load = 0, pocket = null;
      for (const [dx, dy, key] of pixels) {
        if (key !== 'e') continue;
        headCount++;
        const x = animal.x + dx, y = animal.y + dy;
        if (y < 0) return openAir;
        if (x < 0 || x >= e.width || y >= e.height) continue;
        const site = y * e.width + x;
        if (breathable(e, site)) {
          const region = this.region(site);
          if (region.open) return openAir;
          if (region.available >= 0) pocket = region;
          continue;
        }
        const phase = e.materialProperties[e.cells[site]].transport;
        if (phase === 'liquid' || phase === 'gas') {
          submerged = true;
          continue;
        }
        covered = true;
        let count = 0, weight = 0;
        for (let i = site; i >= 0 && count < 32; i -= e.width) {
          const kind = e.cells[i], props = e.materialProperties[kind];
          if (!kind || window.MatterFoliage.isLeaf(kind) || props.transport === 'gas' || props.transport === 'liquid') break;
          count++;
          weight += props.density;
        }
        depth = Math.max(depth, count);
        load = Math.max(load, weight);
      }
      if (pocket) {
        if (spend) this.debt.set(pocket.available, (this.debt.get(pocket.available) || 0) + 1);
        return {access: 'pocket', covered: false, depth: 0, load: 0};
      }
      if (!headCount) return openAir;
      return {access: covered ? 'buried' : submerged ? 'submerged' : 'stale', covered, depth, load};
    }
    vent(tick) {
      if (tick % 16) return;
      for (const i of this.debt.keys()) {
        if (!breathable(this.engine, i) || this.region(i).open) this.debt.delete(i);
      }
    }
    snapshot() {
      return Array.from(this.debt).sort((a, b) => a[0] - b[0]);
    }
    restore(entries) {
      if (!Array.isArray(entries) || entries.length > this.engine.cells.length) throw new Error('气腔记录无效');
      const next = new Map();
      for (const row of entries) {
        if (!Array.isArray(row) || row.length !== 2) throw new Error('气腔记录无效');
        const [i, used] = row;
        if (!Number.isInteger(i) || i < 0 || i >= this.engine.cells.length || next.has(i) ||
            !Number.isInteger(used) || used < 1 || used > capacity) throw new Error('气腔记录无效');
        next.set(i, used);
      }
      this.debt = next;
      this.begin();
    }
  }
  window.MatterRespiration = { Respiration };
})();
