/* One newly placed bulk-oil cell carries 100 conserved coating units. Water,
   living tissue and pore space exchange the same units instead of cloning a stain. */
(() => {
  'use strict';
  const OIL = 11;
  const waters = new Set([2, 35, 36, 146]);
  const soils = new Set([4, 15, 22, 37, 41, 44, 132, 133, 153, 154, 155]);
  const tileSize = 12;
  const clamp = (v) => Math.max(0, Math.min(100, Math.round(v)));
  const leaf = (e, i) => (e.foliage?.layers.size ? e.foliage.at(i) : null) || e.vegetation?.filmAt(i);

  function capacity(e, id) {
    if (!id || id === OIL) return 0;
    if (waters.has(id)) return 32;
    const p = e.materialProperties[id];
    if (p.spawnTemperature >= 300 || p.transport === 'gas') return 0;
    if (soils.has(id)) return 90;
    if (
      id === 5 ||
      id === 8 ||
      id === 38 ||
      id === 40 ||
      id === 107 ||
      id === 128 ||
      (p.transmission > 0 && p.flammability > 0.25 && p.porosity >= 0.3)
    )
      return 82;
    return p.porosity >= 0.15 ? Math.round(78 * p.porosity) : 0;
  }

  function replacement(e, i, id) {
    const old = e.cells[i],
      units = e.oilResidue?.[i] || 0;
    if (id === OIL) return old === OIL ? units : 100;
    if (!old || !id || !units) return 0;
    // A real overlaid leaf already keeps its own coating in Layer.record().
    if (
      e.foliage?.accepts(i, id) ||
      (window.MatterFoliage?.isLeaf(old) && e.foliage?.at(i)?.id === old && e.foliage.mobile(id))
    )
      return 0;
    if ((e.burning[i] || old === OIL) && [6, 16, 20, 21].includes(id)) return 0;
    // Bound oil stays with the product on freezing, thawing, desiccation and
    // burial. It becomes available for exchange again in a permeable phase.
    return units;
  }

  function dose(e, i) {
    if (i < 0 || i >= e.cells.length) return 0;
    const id = e.cells[i],
      units = e.oilResidue?.[i] || 0;
    const bound = leaf(e, i)?.oilResidue || 0;
    return Math.max(id === OIL ? units : waters.has(id) ? clamp(units * 1.8) : units, bound);
  }
  function exposure(e, x, y) {
    if (
      !e.pollution?.activeCount ||
      !Number.isInteger(x) ||
      !Number.isInteger(y) ||
      x < 0 ||
      y < 0 ||
      x >= e.width ||
      y >= e.height
    )
      return 0;
    const i = y * e.width + x,
      direct = dose(e, i);
    if (direct >= 100 || (e.cells[i] && !waters.has(e.cells[i]))) return direct;
    // A gill in water or a foot in air can touch an immediate oil film. There
    // is no radius lookup through a wall and no global reservoir concentration.
    let neighbors = 0;
    for (let d = 0; d < 4; d++) {
      const n = e.neighbor(i, d);
      if (n < 0) continue;
      const id = e.cells[n];
      if (id === OIL || waters.has(id)) neighbors += dose(e, n);
    }
    return clamp(Math.max(direct, neighbors * 0.18));
  }

  class Field {
    constructor(e) {
      this.e = e;
      this.columns = Math.ceil(e.width / tileSize);
      const size = this.columns * Math.ceil(e.height / tileSize);
      this.pending = new Uint8Array(size);
      this.work = new Uint8Array(size);
      this.live = new Uint8Array(e.cells.length);
      this.tileCounts = new Uint16Array(size);
      this.pairMarks = new Uint32Array(e.cells.length);
      this.epoch = 0;
      this.activeCount = 0;
      this.spent = [];
      this.rebuild();
    }
    rebuild() {
      this.pending.fill(0);
      this.work.fill(0);
      this.live.fill(0);
      this.tileCounts.fill(0);
      this.activeCount = 0;
      this.spent.length = 0;
      if (!this.e.oilResidue) return;
      for (let i = 0; i < this.e.cells.length; i++)
        if (this.e.oilResidue[i] || leaf(this.e, i)?.oilResidue) this.touch(i);
    }
    touch(i) {
      const e = this.e;
      if (i < 0 || i >= e.cells.length) return;
      const present = Number(!!(e.oilResidue?.[i] || leaf(e, i)?.oilResidue));
      if (present === this.live[i]) return;
      const tile =
        Math.floor((i % e.width) / tileSize) + Math.floor(Math.floor(i / e.width) / tileSize) * this.columns;
      this.live[i] = present;
      this.tileCounts[tile] += present ? 1 : -1;
      if (!this.pending[tile] && this.tileCounts[tile]) {
        this.pending[tile] = 1;
        this.activeCount++;
      } else if (this.pending[tile] && !this.tileCounts[tile]) {
        this.pending[tile] = 0;
        this.activeCount--;
      }
    }
    conserveReaction(a, b, before) {
      if (!before) return;
      const e = this.e,
        fields = e.oilResidue;
      let remaining = before - this.massAt(a) - this.massAt(b);
      if (remaining <= 0) return;
      for (const i of [a, b])
        if (e.cells[i] && remaining) {
          const amount = Math.min(remaining, 100 - fields[i]);
          fields[i] += amount;
          remaining -= amount;
          this.touch(i);
        }
      for (const i of [a, b])
        if (!e.cells[i] && remaining) {
          const amount = Math.min(remaining, 100);
          e.write(i, OIL);
          fields[i] = amount;
          remaining -= amount;
          this.touch(i);
        }
    }
    massAt(i) {
      return (this.e.oilResidue?.[i] || 0) + (leaf(this.e, i)?.oilResidue || 0);
    }
    // Positive means units moving from A to B. The two conductances differ:
    // free oil coats wettable surfaces; two residues equilibrate with a
    // preference for leaf cuticles and soil rather than bulk water.
    flux(a, b, ma, mb, sameCell) {
      if ((a === OIL && b === OIL) || (!ma && !mb)) return 0;
      if (b === OIL) return -this.flux(b, a, mb, ma, sameCell);
      const ca = capacity(this.e, a),
        cb = capacity(this.e, b);
      if (a === OIL) {
        if (!ma || !cb || mb >= cb) return 0;
        const rate = waters.has(b) ? 1 : sameCell ? 9 : soils.has(b) ? 7 : 5;
        return Math.min(ma, cb - mb, rate);
      }
      if (!ca || !cb) return 0;
      const balance = (ma * cb - mb * ca) / (ca + cb);
      if (Math.abs(balance) < 1) return 0;
      const max = waters.has(a) && waters.has(b) ? 8 : sameCell ? 6 : waters.has(a) || waters.has(b) ? 4 : 2;
      return balance > 0
        ? Math.min(ma, 100 - mb, max, Math.max(1, Math.floor(balance * 0.5)))
        : -Math.min(mb, 100 - ma, max, Math.max(1, Math.floor(-balance * 0.5)));
    }
    weather(i, layer) {
      const e = this.e,
        id = layer?.id ?? e.cells[i],
        value = layer?.oilResidue ?? e.oilResidue[i];
      if (!value || id === OIL || (Math.floor(e.tick / 4) + i) % 80 !== 0 || !capacity(e, id)) return;
      const t = layer?.temperature ?? e.temperature[i];
      if (t < 4 || t > 65) return;
      let exposed = false;
      if (layer) exposed = waters.has(e.cells[i]);
      else
        for (let d = 0; d < 4; d++) {
          const n = e.neighbor(i, d);
          if (n >= 0 && (!e.cells[n] || waters.has(e.cells[n]))) {
            exposed = true;
            break;
          }
        }
      if (!exposed) return;
      if (layer) layer.oilResidue--;
      else e.oilResidue[i]--;
      e.oilWeathered = (e.oilWeathered || 0) + 1;
    }
    step() {
      const e = this.e;
      if (!this.activeCount || e.tick % 4) return;
      this.work.set(this.pending);
      if (++this.epoch > 0xffffffff) {
        this.pairMarks.fill(0);
        this.epoch = 1;
      }
      const phase = (e.tick >> 2) & 3,
        vertical = (phase & 1) !== 0,
        parity = phase >> 1;
      const units = e.oilResidue;
      for (let tile = 0; tile < this.work.length; tile++) {
        if (!this.work[tile]) continue;
        const x0 = (tile % this.columns) * tileSize,
          y0 = Math.floor(tile / this.columns) * tileSize;
        for (let y = y0; y < Math.min(e.height, y0 + tileSize); y++)
          for (let x = x0; x < Math.min(e.width, x0 + tileSize); x++) {
            const i = y * e.width + x,
              cover = leaf(e, i);
            if (!units[i] && !cover?.oilResidue) continue;
            if (cover) {
              const transfer = this.flux(e.cells[i], cover.id, units[i], cover.oilResidue || 0, true);
              if (transfer) {
                units[i] -= transfer;
                cover.oilResidue = (cover.oilResidue || 0) + transfer;
                e.frameDirty = true;
              }
              this.weather(i, cover);
            }
            const dir = ((vertical ? y : x) & 1) === parity ? 1 : -1;
            const n = e.neighbor(i, vertical ? (dir > 0 ? 3 : 2) : dir > 0 ? 1 : 0);
            if (n >= 0) {
              const key = Math.min(i, n);
              if (this.pairMarks[key] !== this.epoch) {
                this.pairMarks[key] = this.epoch;
                const transfer = this.flux(e.cells[i], e.cells[n], units[i], units[n], false);
                if (transfer) {
                  units[i] -= transfer;
                  units[n] += transfer;
                  e.frameDirty = true;
                  if (e.cells[n] === OIL && !units[n]) this.spent.push(n);
                  this.touch(n);
                }
              }
            }
            this.weather(i, null);
            if (e.cells[i] === OIL && !units[i]) this.spent.push(i);
            this.touch(i);
          }
      }
      for (const i of this.spent) if (e.cells[i] === OIL && !units[i]) e.write(i, 0);
      this.spent.length = 0;
    }
  }
  window.MatterPollution = Object.freeze({ Field, replacement, dose, exposure });
})();
