/* Heat diffuses through a sparse set of 8x8 tiles. All contacts in a tick
   read the previous temperature field before any phase or fuel changes. */
(() => {
  'use strict';
  const AIR = 0,
    SAND = 1,
    WATER = 2,
    SOIL = 4,
    WOOD = 5,
    FIRE = 6,
    LEAF = 8,
    LAVA = 9,
    ICE = 10,
    OIL = 11,
    STEAM = 12,
    SALT = 13,
    MUD = 15,
    ASH = 16,
    SNOW = 17,
    GLASS = 19,
    SMOKE = 20,
    EMBER = 21,
    CLAY = 22,
    METAL = 24,
    COAL = 29,
    CHARCOAL = 30,
    COPPER = 32,
    IRON = 33,
    MOLTEN = 34,
    BRINE = 35,
    SPRING = 36,
    FLOWER = 38,
    ALGAE = 39,
    LITTER = 40,
    PEAT = 44,
    WAX_LIQUID = 45,
    WAX = 46,
    CLOUD = 47,
    RAINCLOUD = 48,
    BASALT = 52;
  const size = 8,
    room = 20;
  const worlds = new WeakMap();
  const property = (e, i) => e.materialProperties[e.cells[i]];
  const metal = (id) => id === METAL || id === IRON || id === COPPER;
  const liquidWater = (id) => id === WATER || id === SPRING || id === BRINE;
  const source = (id) => id === FIRE || id === EMBER;
  const resting = (e, id) =>
    id === ICE || id === SNOW ? Math.min(0, e.materialProperties[id].spawnTemperature) : room;
  const live = (e, i) => e.burning[i] || source(e.cells[i]) || e.temperature[i] !== resting(e, e.cells[i]);
  const flameTemperature = (e, i) =>
    e.burning[i]
      ? Math.max(e.temperature[i], e.cells[i] === OIL ? 800 : 740)
      : source(e.cells[i])
        ? Math.max(e.temperature[i], e.materialProperties[e.cells[i]].spawnTemperature)
        : e.temperature[i];

  function rebuild(e) {
    const cols = Math.ceil(e.width / size),
      rows = Math.ceil(e.height / size),
      count = cols * rows;
    const state = {
      cols,
      rows,
      queued: new Uint8Array(count),
      pending: new Uint8Array(count),
      apply: new Uint8Array(count),
      delta: new Float32Array(e.cells.length),
      count: 0,
    };
    worlds.set(e, state);
    for (let i = 0; i < e.cells.length; i++) if (live(e, i)) mark(e, state, i);
  }
  const tile = (e, s, i) => (Math.floor(i / e.width) >> 3) * s.cols + (i % e.width >> 3);
  function mark(e, s, i) {
    const t = tile(e, s, i);
    if (!s.queued[t]) {
      s.queued[t] = 1;
      s.count++;
    }
  }
  function touch(e, i) {
    const s = worlds.get(e);
    if (s && live(e, i)) mark(e, s, i);
  }
  function onTile(e, s, t, apply) {
    const x0 = (t % s.cols) * size,
      y0 = Math.floor(t / s.cols) * size;
    const right = Math.min(x0 + size, e.width),
      bottom = Math.min(y0 + size, e.height);
    for (let y = y0; y < bottom; y++)
      for (let i = y * e.width + x0, end = y * e.width + right; i < end; i++) apply(i);
  }
  function adjacent(e, i, match) {
    for (let dir = 0; dir < 4; dir++) {
      const n = e.neighbor(i, dir);
      if (n >= 0 && match(e.cells[n], n)) return true;
    }
    return false;
  }
  function change(e, i, id, temp, discovery) {
    e.write(i, id);
    e.temperature[i] = Math.round(temp);
    if (discovery) e.unlock(discovery);
    touch(e, i);
  }
  function emitAbove(e, i, id) {
    const top = e.neighbor(i, 2);
    if (top >= 0 && e.cells[top] === AIR) e.write(top, id);
  }
  function dry(e, i, temp) {
    if (!e.moisture[i] || temp <= 70) return temp;
    // Evaporation takes energy. Saturated timber can spend many ticks drying
    // beside a flame, while pre-dried timber can ignite on the same exposure.
    const loss = Math.min(e.moisture[i], Math.max(1, Math.floor((temp - 66) / 12)));
    e.moisture[i] -= loss;
    return temp - loss * 6;
  }
  function phase(e, i, input) {
    const id = e.cells[i],
      p = property(e, i);
    let t = Math.round(Math.max(-240, Math.min(2800, input)));
    if (e.burning[i]) {
      const above = e.neighbor(i, 2);
      if (above >= 0 && liquidWater(e.cells[above])) {
        e.burning[i] = 0;
        e.moisture[i] = Math.min(100, e.moisture[i] + 64);
        e.temperature[i] = 84;
        change(e, above, STEAM, 118, 'boil');
        touch(e, i);
        return;
      }
    }
    if (!liquidWater(id) && id !== ICE && id !== SNOW && id !== STEAM && id !== AIR) t = dry(e, i, t);
    e.temperature[i] = t;
    if (id === AIR) return;

    if (liquidWater(id) && t >= 100) {
      if (id === BRINE) {
        change(e, i, SALT, 93, 'saltpan');
        emitAbove(e, i, STEAM);
      } else change(e, i, STEAM, Math.max(110, Math.min(t, 180)), 'boil');
      return;
    }
    if (liquidWater(id) && t <= -1) {
      change(e, i, ICE, Math.min(-4, t), 'freeze');
      return;
    }
    if ((id === ICE || id === SNOW) && t >= 1) {
      const conducted = adjacent(e, i, (kind, n) => metal(kind) && e.temperature[n] >= 26);
      change(e, i, WATER, Math.max(2, Math.min(38, t)), 'thaw');
      if (conducted) e.unlock('conduction');
      return;
    }
    if (id === STEAM && t < 52) {
      change(e, i, WATER, Math.max(18, t), 'condense');
      return;
    }
    if ((id === SOIL || id === 37) && !e.moisture[i] && t >= p.heatResistance) {
      change(e, i, SAND, t, 'desiccate');
      return;
    }
    if (id === SAND && t >= p.heatResistance) {
      change(e, i, LAVA, t, 'earthmelt');
      return;
    }
    if (p.moltenProduct !== null && t >= p.heatResistance) {
      change(e, i, p.moltenProduct, t);
      return;
    }
    if (id === SAND && t >= 210 && adjacent(e, i, (kind, n) => kind === LAVA && e.temperature[n] >= 580)) {
      change(e, i, GLASS, t, 'vitrify');
      return;
    }
    if (id === LAVA && t < 590) {
      change(e, i, BASALT, t, 'basalt');
      return;
    }
    if (id === MOLTEN && t < 570) {
      change(e, i, IRON, t, 'cast');
      return;
    }
    if (id === MUD && t >= 135 && e.moisture[i] < 28) {
      change(e, i, CLAY, t, 'dry');
      return;
    }
    if (id === WAX && t >= 75) {
      change(e, i, WAX_LIQUID, Math.max(88, t), 'meltwax');
      return;
    }
    if (id === WAX_LIQUID && t <= 48) {
      change(e, i, WAX, Math.min(42, t), 'waxcast');
      return;
    }
    if (id === PEAT && t >= 185) {
      change(e, i, CHARCOAL, t, 'charcoal');
      return;
    }
    if (
      ((id === LEAF && adjacent(e, i, (kind) => kind === EMBER)) || id === ALGAE || id === FLOWER) &&
      t >= 105 &&
      !e.burning[i]
    ) {
      change(e, i, LITTER, t, 'withering');
      return;
    }
    if (e.burning[i]) {
      if (e.moisture[i] > 65 || t < 90) {
        e.burning[i] = 0;
        return;
      }
      return;
    }
    if (
      p.flammability > 0 &&
      e.moisture[i] < 13 &&
      t >= p.ignitionPoint &&
      adjacent(e, i, (kind, n) => kind === AIR || kind === FIRE || kind === SMOKE || e.burning[n] > 0)
    ) {
      e.burning[i] =
        id === OIL
          ? 48
          : id === WOOD
            ? 90
            : id === COAL || id === CHARCOAL
              ? 108
              : Math.round(29 / p.flammability);
      // The particle remains fuel until its reserve is exhausted.
      if (id === OIL) e.unlock('oilfire');
      emitAbove(e, i, FIRE);
    }
  }
  function consume(e, i) {
    const id = e.cells[i];
    if (--e.burning[i] === 0) {
      if (id === WOOD) change(e, i, EMBER, 510, 'char');
      else if (id === COAL || id === CHARCOAL) change(e, i, EMBER, 590, 'coalbed');
      else change(e, i, id === OIL ? SMOKE : ASH, id === OIL ? 112 : 145);
      return;
    }
    if ((e.tick + i) % 12 === 0) emitAbove(e, i, FIRE);
  }
  function exchange(e, s, i, n, t, a) {
    const neighborActive = live(e, n);
    if (neighborActive && n < i) return;
    const other = flameTemperature(e, n),
      gap = t - other;
    if (Math.abs(gap) < 1) return;
    const b = property(e, n),
      id = e.cells[i],
      next = e.cells[n];
    let conduct =
      (2 * a.thermalConductivity * b.thermalConductivity) /
      Math.max(0.01, a.thermalConductivity + b.thermalConductivity);
    const radiating = source(id) || source(next) || e.burning[i] || e.burning[n];
    if (radiating && id && next) conduct = Math.max(conduct, 0.72);
    const insulation = Math.max(a.insulation, b.insulation);
    const rate = (0.006 + conduct * 0.235) * (1 - insulation * (radiating ? 0.45 : 0.92));
    const capSum = a.heatCapacity + b.heatCapacity;
    // The two changes represent the same energy, divided by each heat capacity.
    s.delta[i] -= gap * rate * ((2 * b.heatCapacity) / capSum);
    s.delta[n] += gap * rate * ((2 * a.heatCapacity) / capSum);
    s.apply[tile(e, s, n)] = 1;
  }
  function step(e) {
    const s = worlds.get(e);
    if (!s || !s.count) return;
    const queue = s.queued;
    s.queued = s.pending;
    s.pending = queue;
    s.queued.fill(0);
    s.apply.set(queue);
    s.count = 0;
    for (let tileId = 0; tileId < queue.length; tileId++)
      if (queue[tileId])
        onTile(e, s, tileId, (i) => {
          if (!live(e, i)) return;
          const t = flameTemperature(e, i),
            p = property(e, i);
          for (let d = 0; d < 4; d++) {
            const n = e.neighbor(i, d);
            if (n >= 0) exchange(e, s, i, n, t, p);
          }
        });
    for (let tileId = 0; tileId < s.apply.length; tileId++)
      if (s.apply[tileId])
        onTile(e, s, tileId, (i) => {
          const flux = s.delta[i];
          s.delta[i] = 0;
          if (!flux && !live(e, i)) return;
          const id = e.cells[i],
            wasBurning = e.burning[i],
            base = flameTemperature(e, i);
          const ambient = resting(e, id);
          let temp = base + flux;
          if (!source(id) && !wasBurning) {
            // Air vents heat faster than dense material; small residuals settle exactly.
            const leak = id === AIR ? 0.078 : id === STEAM ? 0.0015 : 0.0009;
            const excess = temp - ambient;
            if (Math.abs(excess) > 0.5)
              temp -= Math.sign(excess) * Math.min(Math.abs(excess), Math.max(0.55, Math.abs(excess) * leak));
          }
          phase(e, i, temp);
          if (wasBurning && e.burning[i] && e.cells[i] === id) consume(e, i);
          if (Boolean(wasBurning) !== Boolean(e.burning[i])) e.lightDirty[i % e.width] = 1;
          touch(e, i);
        });
    e.frameDirty = true;
  }
  function apply(e, i, heat) {
    const id = e.cells[i];
    const p = property(e, i);
    const amount = (heat ? (p.flammability > 0 ? 120 : 340) : 375) / Math.sqrt(Math.max(1, p.heatCapacity));
    let target = e.temperature[i] + (heat ? amount : -amount);
    if (!heat && id === FIRE) {
      change(e, i, SMOKE, 45);
      return;
    }
    if (!heat && id === EMBER) {
      change(e, i, ASH, 45);
      return;
    }
    if (!heat && id === CLOUD) {
      change(e, i, RAINCLOUD, 10);
      return;
    }
    if (!heat && e.burning[i]) {
      e.burning[i] = 0;
      target = Math.min(55, target);
    }
    phase(e, i, target);
    e.lightDirty[i % e.width] = 1;
    touch(e, i);
    e.frameDirty = true;
  }
  function exposeFlame(e, i) {
    if (!property(e, i).flammability) return;
    // A painted flame supplies heat to this surface; it cannot relabel an
    // entire brushful of ambient fuel as fire in a single input event.
    phase(e, i, e.temperature[i] + Math.round(125 / Math.sqrt(property(e, i).heatCapacity)));
    e.lightDirty[i % e.width] = 1;
    touch(e, i);
    if (!e.burning[i]) emitAbove(e, i, FIRE);
  }
  function cling(e, i) {
    return adjacent(
      e,
      i,
      (id, n) =>
        id !== AIR &&
        !e.burning[n] &&
        (e.materialProperties[id].flammability > 0 ||
          liquidWater(id) ||
          id === ICE ||
          id === SNOW ||
          id === MUD ||
          id === WAX ||
          id === PEAT),
    );
  }
  window.MatterThermal = { step, touch, rebuild, apply, exposeFlame, cling };
})();
