/* Buried organic matter advances in the material grid. The stored age is the
   continuous time under qualifying conditions, in game ticks. */
(() => {
  'use strict';
  const LAND = 1,
    AQUATIC = 2,
    PERIOD = 8;
  const water = new Set([2, 35, 36, 146]);
  const marine = new Set([39, 120, 121, 122, 124, 126]);
  const aquaticPropagules = new Set([119, 123, 125]);
  const leaves = new Set([8, 18, 38, 106, 111, 114, 116, 118]);
  const dead = new Set([40, 41, 128, 132]);
  const cover = new Set([
    1, 3, 4, 15, 22, 23, 25, 26, 27, 28, 37, 50, 52, 53, 54, 55, 56, 57, 59, 60, 61, 62, 63, 64, 66, 67, 69,
    70, 71, 77, 78, 79, 80, 132, 133, 134, 150, 153, 154, 155,
  ]);
  const stage = (key, product, depth, moisture, min, max, duration, origin) => ({
    key,
    product,
    depth,
    moisture,
    min,
    max,
    duration,
    origin,
  });
  const WOOD = stage('buried-wood', 128, 4, 30, 5, 85, 128, LAND);
  const LEAF = stage('buried-leaves', 40, 4, 30, 5, 85, 96, LAND);
  const MARINE_DIE = stage(null, 40, 4, 42, 5, 85, 80, AQUATIC);
  const SILT = stage('aquatic-silt', 133, 4, 42, 5, 85, 112, AQUATIC);
  const PEAT = stage('peatbed', 44, 4, 30, 5, 85, 320, LAND);
  const COAL = stage('coalification', 29, 9, 20, 12, 120, 960, LAND);
  const OIL = stage('organic-oil', 11, 10, 28, 13, 125, 1200, AQUATIC);
  function originOf(id) {
    if (marine.has(id) || aquaticPropagules.has(id)) return AQUATIC;
    if (id === 5 || leaves.has(id) || dead.has(id) || id === 44) return LAND;
    return 0;
  }
  function nextStage(id, origin) {
    if (id === 133 || id === 134 || id === 78) return origin === AQUATIC ? OIL : null;
    if ((id === 37 || id === 155) && origin) return origin === AQUATIC ? SILT : PEAT;
    if (id === 44) return COAL;
    if (id === 5) return WOOD;
    if (marine.has(id) || aquaticPropagules.has(id)) return MARINE_DIE;
    if (dead.has(id) && origin === AQUATIC) return SILT;
    if (leaves.has(id)) return LEAF;
    return dead.has(id) ? PEAT : null;
  }
  class Solver {
    constructor(e) {
      this.e = e;
      this.buckets = Array.from({ length: PERIOD }, () => new Set());
      this.rebuild();
    }
    rebuild() {
      for (const bucket of this.buckets) bucket.clear();
      for (let i = 0; i < this.e.cells.length; i++) this.touch(i);
    }
    touch(i) {
      const e = this.e,
        bucket = this.buckets[i % PERIOD];
      if (e.cells[i] === 7 || nextStage(e.cells[i], e.organicOrigin[i])) bucket.add(i);
      else bucket.delete(i);
    }
    changed(i, old, id, origin, previousAge) {
      const e = this.e;
      // A wood ember keeps its terrestrial origin until it is extinguished.
      if (id === 21 && old === 5) e.organicOrigin[i] = LAND;
      // Mark decay products when the previous material identifies the parent.
      // A newly painted mineral silt has no marine ancestry.
      if (dead.has(id) && old !== id) e.organicOrigin[i] = origin || originOf(old);
      if ((id === 134 || id === 78) && (old === 133 || old === 134) && origin === AQUATIC) {
        e.organicOrigin[i] = AQUATIC;
        e.burialAge[i] = previousAge;
      }
      if ((id === 37 || id === 155) && origin) e.organicOrigin[i] = origin;
      this.touch(i);
    }
    conditions(i, stage) {
      const e = this.e,
        w = e.width,
        above = i - w;
      if (above < 0 || e.temperature[i] < stage.min || e.temperature[i] > stage.max) return false;
      let depth = 0,
        organicLayers = 0;
      for (let p = above; p >= 0 && depth < stage.depth; p -= w) {
        const id = e.cells[p];
        if (cover.has(id)) depth++;
        else if ((originOf(id) || id === 133) && organicLayers < 3) organicLayers++;
        else break;
      }
      if (depth < stage.depth || e.light[i] > 28) return false;
      let wet = e.moisture[i],
        sealed = 0;
      const x = i % w;
      for (const p of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i + w]) {
        if (p < 0 || p >= e.cells.length) continue;
        const id = e.cells[p];
        if (cover.has(id) || originOf(id) || water.has(id)) {
          sealed++;
          wet = Math.max(wet, water.has(id) ? 100 : e.moisture[p]);
        }
      }
      return sealed >= 2 && wet >= stage.moisture;
    }
    step() {
      const e = this.e,
        bucket = this.buckets[e.tick % PERIOD];
      if (!bucket.size) return;
      // Simultaneous conversions consume seeded color draws in spatial order.
      const ready = [];
      for (const i of bucket) {
        const seed = e.cells[i] === 7 && marine.has(e.plantKind[i]);
        const stage = seed ? MARINE_DIE : nextStage(e.cells[i], e.organicOrigin[i]);
        if (!stage) continue;
        if (!this.conditions(i, stage)) {
          e.burialAge[i] = 0;
          continue;
        }
        e.organicOrigin[i] = stage.origin;
        const warm = e.temperature[i] >= 35 && e.temperature[i] <= 80;
        e.burialAge[i] = Math.min(65535, e.burialAge[i] + PERIOD * (warm ? 2 : 1));
        if (e.burialAge[i] >= stage.duration) ready.push([i, stage]);
      }
      ready.sort((a, b) => a[0] - b[0]);
      for (const [i, stage] of ready) {
        const temp = e.temperature[i],
          wet = e.moisture[i];
        e.write(i, stage.product);
        e.temperature[i] = temp;
        e.moisture[i] = stage.product === 11 || stage.product === 29 ? 0 : wet;
        e.organicOrigin[i] = stage.origin;
        this.touch(i);
        window.MatterThermal.touch(e, i);
        if (stage.key) e.unlock(stage.key);
      }
    }
  }
  window.MatterGeology = { Solver, originOf };
})();
