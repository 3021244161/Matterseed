/* A sparse second layer exists only while another parcel occupies a leaf.
   Water is still one ordinary moving grid cell, and the canopy keeps its identity. */
(() => {
  'use strict';
  const leaves = new Set([8, 38, 106, 111, 114, 116, 118, 120, 121, 122, 124, 126]);
  const water = new Set([2, 35, 36, 146]);
  const isLeaf = (id) => leaves.has(id);
  const savedFields = [
    'life',
    'created',
    'temperature',
    'moisture',
    'burning',
    'charge',
    'corrosion',
    'growthAge',
    'plantKind',
    'plantStress',
    'burialAge',
    'organicOrigin',
    'oilResidue',
  ];
  const fields = [...savedFields, 'shootNode'];
  const limits = [
    [0, 255],
    [0, 1],
    [-273, 6000],
    [0, 100],
    [0, 255],
    [0, 100],
    [0, 100],
    [0, 65535],
    [0, 200],
    [0, 255],
    [0, 65535],
    [0, 2],
    [0, 100],
  ];
  const active = (e, i) => {
    e.frameDirty = true;
    e.hasWork = true;
    e.lightDirty[i % e.width] = 1;
    e.active[i] = e.cells[i] ? 1 : 0;
    e.wake(i);
    e.pollution?.touch(i);
  };
  class Layer {
    constructor(engine) {
      this.e = engine;
      this.layers = new Map();
    }
    at(i) {
      return this.layers.get(i) || null;
    }
    plantAt(i) {
      const cover = this.layers.get(i);
      return cover && isLeaf(cover.id) ? cover.id : isLeaf(this.e.cells[i]) ? this.e.cells[i] : 0;
    }
    growLeaf(i, id) {
      const e = this.e;
      if (!isLeaf(id) || !this.mobile(e.cells[i]) || this.layers.has(i)) return false;
      const leaf = { id, color: e.color(id) };
      for (const key of fields) leaf[key] = 0;
      leaf.created = 1;
      leaf.temperature = e.temperature[i];
      leaf.moisture = water.has(e.cells[i]) ? 75 : e.materialProperties[id].initialMoisture;
      this.layers.set(i, leaf);
      e.support.dirty = true;
      active(e, i);
      return true;
    }
    erase(i) {
      if (this.layers.delete(i)) {
        this.e.support.dirty = true;
        active(this.e, i);
        return true;
      }
      return this.consume(i);
    }
    mobile(id) {
      const t = this.e.materialProperties[id]?.transport;
      return id !== 0 && (t === 'liquid' || t === 'gas');
    }
    accepts(i, id) {
      const e = this.e;
      let sift = false;
      if (i >= 0 && i < e.cells.length && isLeaf(e.cells[i]) && e.support?.isLooseDeposit(id)) {
        const below = i + e.width;
        if (below < e.cells.length) {
          const lower = e.cells[below];
          // A loose canopy lets grains sift. A leaf lying flat on packed
          // earth already occupies its pore and has no lower outlet.
          sift = !lower || isLeaf(lower) || (this.mobile(lower) && lower !== 15 && lower !== 133);
        }
      }
      return (
        i >= 0 &&
        i < this.e.cells.length &&
        isLeaf(this.e.cells[i]) &&
        (this.mobile(id) || sift) &&
        !this.layers.has(i)
      );
    }
    record(i) {
      const e = this.e,
        leaf = { id: e.cells[i], color: e.colors[i] };
      for (const key of fields) leaf[key] = e[key][i];
      return leaf;
    }
    clearVisible(i) {
      const e = this.e,
        p = e.materialProperties[0];
      e.cells[i] = 0;
      e.colors[i] = 0;
      for (const key of fields) e[key][i] = 0;
      e.temperature[i] = p.spawnTemperature;
      e.moisture[i] = p.initialMoisture;
      active(e, i);
      e.geology?.touch(i);
    }
    show(i, leaf) {
      const e = this.e;
      e.cells[i] = leaf.id;
      e.colors[i] = leaf.color;
      for (const key of fields) e[key][i] = leaf[key];
      active(e, i);
      window.MatterThermal.touch(e, i);
      e.geology?.touch(i);
    }
    beforeWrite(i, id) {
      if (this.accepts(i, id)) this.layers.set(i, this.record(i));
      else if (isLeaf(id) && this.layers.has(i)) this.layers.delete(i);
    }
    afterWrite(i) {
      if (this.e.cells[i] === 0 && this.layers.size) {
        const leaf = this.layers.get(i);
        if (leaf) {
          this.layers.delete(i);
          this.show(i, leaf);
        }
      }
    }
    beforeSwap(from, to) {
      const e = this.e;
      if (this.layers.has(to) && isLeaf(e.cells[from]) && !this.layers.has(from)) {
        // The carrier can be swapped in either direction. If its origin contains
        // another hidden leaf, park the exposed leaf before moving the carrier;
        // the origin will reveal its own leaf when it is emptied.
        this.layers.set(from, this.record(from));
        this.clearVisible(from);
      } else if (
        this.accepts(to, e.cells[from]) ||
        (this.layers.has(from) && isLeaf(e.cells[to]) && !this.layers.has(to))
      ) {
        this.layers.set(to, this.record(to));
        this.clearVisible(to);
      }
    }
    afterSwap(from, to) {
      if (!this.layers.size) return;
      this.afterWrite(from);
      this.afterWrite(to);
    }
    consume(i) {
      const e = this.e,
        cover = this.layers.get(i);
      if (cover) {
        if (!isLeaf(cover.id)) return false;
        this.layers.delete(i);
        e.support.dirty = true;
        active(e, i);
        return true;
      }
      if (!isLeaf(e.cells[i])) return false;
      e.write(i, 0);
      return true;
    }
    setStress(i, value) {
      const leaf = this.layers.get(i);
      if (leaf) {
        leaf.plantStress = Math.max(0, Math.min(255, Math.round(value)));
        return true;
      }
      if (isLeaf(this.e.cells[i])) {
        this.e.plantStress[i] = Math.max(0, Math.min(255, Math.round(value)));
        return true;
      }
      return false;
    }
    changeLeaf(i, id) {
      if (!isLeaf(id)) return false;
      const e = this.e,
        leaf = this.layers.get(i);
      if (leaf && isLeaf(leaf.id)) {
        if (leaf.id !== id) leaf.shootNode = 0;
        leaf.id = id;
        leaf.color = e.color(id);
        leaf.created = 1;
        e.support.dirty = true;
        active(e, i);
        return true;
      }
      if (!isLeaf(e.cells[i])) return false;
      const state = this.record(i);
      if (state.id !== id) state.shootNode = 0;
      state.id = id;
      state.color = e.color(id);
      state.created = 1;
      this.show(i, state);
      e.support.dirty = true;
      return true;
    }
    wither(i) {
      const e = this.e,
        leaf = this.layers.get(i);
      if (!leaf) {
        if (!isLeaf(e.cells[i])) return false;
        e.write(i, 40);
        return true;
      }
      if (!isLeaf(leaf.id)) return false;
      leaf.organicOrigin ||= window.MatterGeology?.originOf(leaf.id) || 0;
      leaf.id = 40;
      leaf.shootNode = 0;
      leaf.color = e.color(40);
      leaf.burning = 0;
      leaf.growthAge = 0;
      leaf.plantKind = 0;
      leaf.plantStress = 0;
      e.support.dirty = true;
      active(e, i);
      return true;
    }
    step() {
      const e = this.e,
        transitions = [];
      for (const [i, leaf] of this.layers) {
        const id = e.cells[i];
        if (!id) {
          this.afterWrite(i);
          continue;
        }
        if (leaf.id === 16 && e.rules.gravity && this.mobile(id)) {
          // Once a covered leaf becomes ash it has no attachment to the tree.
          // Let it leave into an adjacent vacancy without consuming the carrier.
          const floats = e.materialProperties[id].density > e.materialProperties[16].density;
          const outlet = e.neighbor(i, floats ? 2 : 3);
          if (outlet >= 0 && !e.cells[outlet] && !this.layers.has(outlet)) {
            this.layers.delete(i);
            this.show(outlet,leaf);
            active(e,i);
            continue;
          }
        }
        const wet = water.has(id),
          delta = e.temperature[i] - leaf.temperature;
        if (delta) {
          const shift =
            Math.sign(delta) *
            Math.min(Math.abs(delta), Math.max(1, Math.floor(Math.abs(delta) * (wet ? 0.2 : 0.12))));
          leaf.temperature += shift;
          // Carrier and leaf share energy; the water parcel has the greater capacity.
          e.temperature[i] -= Math.trunc(
            (shift * e.materialProperties[leaf.id].heatCapacity) / e.materialProperties[id].heatCapacity,
          );
          window.MatterThermal.touch(e, i);
        }
        if (wet) {
          leaf.moisture = Math.min(100, leaf.moisture + 7);
          leaf.burning = 0;
        } else if (leaf.temperature > 75) leaf.moisture = Math.max(0, leaf.moisture - 4);
        if (!wet && (isLeaf(leaf.id) || leaf.id === 40) && leaf.moisture < 13) {
          if (leaf.burning) {
            if (--leaf.burning === 0) transitions.push([i, 16]);
          } else if (leaf.temperature >= e.materialProperties[leaf.id].ignitionPoint) {
            leaf.burning = 36;
            e.recordPhase('ignition',i,leaf.id,leaf.temperature,'foliage');
            e.lightDirty[i % e.width] = 1;
          } else if (isLeaf(leaf.id) && leaf.temperature > 130 && leaf.plantStress >= 100)
            transitions.push([i, 40]);
        }
      }
      // A restore rebuilds the sparse map in index order. Assign seeded color
      // draws in that same spatial order when several leaves change together.
      transitions.sort((a, b) => a[0] - b[0]);
      for (const [i, id] of transitions) {
        if (id === 40) {
          this.wither(i);
          continue;
        }
        const leaf = this.layers.get(i);
        if (e.forestResidue() === 0) {
          this.layers.delete(i);
          e.support.dirty = true;
          active(e,i);
          continue;
        }
        leaf.id = 16;
        leaf.shootNode = 0;
        leaf.color = e.color(16);
        leaf.growthAge = 0;
        leaf.plantKind = 0;
        leaf.plantStress = 0;
        leaf.oilResidue = 0;
        e.support.dirty = true;
        active(e, i);
      }
    }
    // Moving an unsupported branch carries its leaves, while the water already
    // occupying their locations stays in the world. The ordinary rigid solver
    // still handles trunk cells and dry, exposed leaves.
    moveLeaf(from, to) {
      const e = this.e,
        hidden = this.layers.get(from),
        id = hidden?.id || e.cells[from];
      if (!isLeaf(id) || this.layers.has(to)) return false;
      const carrier = e.cells[to];
      // During a validated rigid translation an earlier leaf in this same
      // vertical run may have just left behind loose soil. Move the next leaf
      // into its pore while retaining the actual soil parcel and both leaves.
      const porousCarrier = this.mobile(carrier) || !!e.support?.isLooseDeposit(carrier);
      if (!hidden && !porousCarrier) return false;
      if (carrier && !porousCarrier) return false;
      const leaf = hidden || this.record(from);
      if (hidden && e.materialProperties[e.cells[from]].transport === 'cohesive') {
        // Frozen or solidified coating travels with the branch carrying it.
        this.layers.delete(from);
        this.layers.set(to, leaf);
        e.swap(from, to);
        return true;
      }
      if (hidden) this.layers.delete(from);
      else this.clearVisible(from);
      if (carrier) this.layers.set(to, leaf);
      else this.show(to, leaf);
      active(e, from);
      active(e, to);
      return true;
    }
    snapshot() {
      return [...this.layers.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([index, leaf]) => [index, leaf.id, leaf.color, ...savedFields.map(key => leaf[key])]);
    }
    decode(rows, cells) {
      const out = new Map();
      if (rows === undefined) return out;
      const bad = () => {
        throw new Error('存档中的植被层数据无效');
      };
      if (!Array.isArray(rows) || rows.length > cells.length) bad();
      for (const row of rows) {
        if (
          !Array.isArray(row) ||
          ![13,15,3 + savedFields.length].includes(row.length) ||
          !row.every(Number.isInteger)
        )
          bad();
        const [i, id, color] = row;
        if (
          i < 0 ||
          i >= cells.length ||
          !cells[i] ||
          isLeaf(cells[i]) ||
          (!isLeaf(id) && id !== 40 && id !== 16) ||
          out.has(i) ||
          color < 0xff000000 ||
          color > 0xffffffff
        )
          bad();
        const leaf = { id, color, shootNode:0 };
        for (let k = 0; k < savedFields.length; k++) {
          const v = row[k + 3] ?? 0;
          if (v < limits[k][0] || v > limits[k][1]) bad();
          leaf[savedFields[k]] = v;
        }
        if (leaf.plantKind && !window.MatterBotany.isCrop(leaf.plantKind)) bad();
        out.set(i, leaf);
      }
      return out;
    }
  }
  window.MatterFoliage = { Layer, isLeaf };
})();
