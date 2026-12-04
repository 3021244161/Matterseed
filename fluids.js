/* Gravity and displacement are local. Pressure redistributes a saturated reservoir
   once per connected body, preserving each particle and its attached fields. */
(() => {
  'use strict';
  const POWDER = 1,
    LIQUID = 2,
    GAS = 3;

  class FluidSolver {
    constructor(engine, motion) {
      this.engine = engine;
      this.motion = motion;
      this.starts = [];
      this.pass = 0;
      this.component = 0;
      this.rafts = [];
    }

    canSink(id, index) {
      if (index < 0) return false;
      const e = this.engine,
        other = e.cells[index];
      if (this.motion[id] === POWDER && e.occupiedSurface?.[index]) return false;
      if (!other) return true;
      if (e.foliage?.accepts(index, id)) return true;
      // Closely packed mud and silt bear fine earth. A small density
      // difference does not drive grains through a viscous sediment bed.
      if ((other === 15 || other === 133) && e.support?.isSoil(id)) return false;
      if (id === other || (this.motion[other] !== LIQUID && this.motion[other] !== GAS)) return false;
      return e.materialProperties[id].density > e.materialProperties[other].density;
    }

    lighterGrain(id, liquid) {
      return (
        this.motion[id] === POWDER &&
        this.engine.materialProperties[id].density < this.engine.materialProperties[liquid].density
      );
    }

    pressSurface(x, y, mass) {
      const e = this.engine,
        w = e.width,
        cells = e.cells;
      const result = { floating: false, moved: 0, passable: false, capacity: 0 };
      if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= w || y >= e.height)
        return result;
      const start = y * w + x;
      const mobile = (id) => id === 0 || this.motion[id] === LIQUID || this.motion[id] === GAS;
      if (mobile(cells[start])) {
        result.passable = true;
        return result;
      }
      if (this.motion[cells[start]] !== POWDER) return result;

      // Inspect the actual column under the footprint. Material in neighboring
      // columns supports its own load; a broad sheet is not a rigid platform.
      const column = [];
      let under = start;
      while (under < cells.length && this.motion[cells[under]] === POWDER) {
        column.push(under);
        under += w;
      }
      let liquid = under < cells.length ? cells[under] : 0;
      if (this.motion[liquid] !== LIQUID) {
        // A grain already on the submerged floor can still be nudged aside
        // into water. A dry granular bank has no immersed lateral face.
        liquid = 0;
        const bottom = column[column.length - 1];
        for (const direction of [-1, 1]) {
          if (x + direction < 0 || x + direction >= w) continue;
          const side = bottom + direction,
            face = cells[side];
          if (this.motion[face] === LIQUID && side >= w && cells[side - w] === face) {
            liquid = face;
            break;
          }
        }
      }
      if (!liquid || !column.some((i) => this.lighterGrain(cells[i], liquid))) return result;
      const density = e.materialProperties[liquid].density;
      let reserve = 0;
      for (const i of column) reserve += density - e.materialProperties[cells[i]].density;
      result.floating = true;
      result.capacity = Math.max(0, reserve);
      if (!e.rules.gravity || !Number.isFinite(mass) || mass <= result.capacity) return result;

      // Locate a nearby spill path. Move grains from the receiving end back
      // toward the loaded cell: each parcel travels one orthogonal cell, and
      // any liquid underneath is displaced up through the same contact chain.
      const path = [];
      const first = (x + y + e.tick) % 2 ? -1 : 1;
      let opened = false;
      for (const contact of column) {
        path.push(contact);
        for (const direction of [first, -first]) {
          if (x + direction < 0 || x + direction >= w) continue;
          const side = contact + direction;
          if (e.occupiedSurface?.[side]) continue;
          if (mobile(cells[side])) {
            path.push(side);
            opened = true;
            break;
          }
          if (
            this.lighterGrain(cells[side], liquid) &&
            side + w < cells.length &&
            !e.occupiedSurface?.[side + w] &&
            this.motion[cells[side + w]] === LIQUID
          ) {
            path.push(side, side + w);
            opened = true;
            break;
          }
        }
        if (opened) break;
      }
      if (
        !opened &&
        under < cells.length &&
        !e.occupiedSurface?.[under] &&
        this.motion[cells[under]] === LIQUID
      ) {
        path.push(under);
        opened = true;
      }
      if (!opened) return result;
      for (let j = path.length - 1; j > 0; j--) e.swap(path[j - 1], path[j]);
      e.hasWork = true;
      result.moved = path.length - 1;
      result.passable = mobile(cells[start]);
      return result;
    }

    makeRoom(index) {
      const e = this.engine,
        cells = e.cells,
        w = e.width,
        liquid = cells[index];
      if (this.motion[liquid] !== LIQUID) return false;
      // Most brush cells have a direct route to the free surface. Move an actual
      // liquid particle there; placing a seed never deletes water to make room.
      const open = (id) => this.motion[id] === LIQUID || this.lighterGrain(id, liquid);
      for (let i = index - w; i >= 0; i -= w) {
        if (!cells[i]) {
          e.swap(index, i);
          return true;
        }
        if (!open(cells[i])) break;
      }
      if (!this.roomSeen) {
        this.roomSeen = new Uint32Array(cells.length);
        this.roomQueue = new Uint32Array(cells.length);
        this.roomPass = 0;
      }
      if (e.paintBlocked && this.fullPass && this.roomSeen[index] === this.fullPass) return false;
      if (++this.roomPass > 0xffffffff) {
        this.roomSeen.fill(0);
        this.roomPass = 1;
      }
      const seen = this.roomSeen,
        queue = this.roomQueue,
        pass = this.roomPass;
      let tail = 1;
      queue[0] = index;
      seen[index] = pass;
      for (let head = 0; head < tail; head++) {
        const here = queue[head];
        for (let d = 0; d < 4; d++) {
          const n = e.neighbor(here, d);
          if (n < 0 || seen[n] === pass) continue;
          if (!cells[n]) {
            e.swap(index, n);
            return true;
          }
          if (open(cells[n])) {
            seen[n] = pass;
            queue[tail++] = n;
          }
        }
      }
      e.paintBlocked = '容器已满，没有可排开液体的空间';
      this.fullPass = pass;
      return false;
    }

    rise(index, id) {
      const e = this.engine,
        w = e.width,
        above = index - w;
      if (above < 0) return false;
      if (this.motion[id] === POWDER && e.occupiedSurface?.[above]) return false;
      const liquid = e.cells[above];
      if (
        this.motion[liquid] !== LIQUID ||
        e.materialProperties[liquid].density <= e.materialProperties[id].density
      )
        return false;
      // A narrow free jet has no hydrostatic water column on its sides. It
      // passes a fleck downward; buoyancy must not carry seeds up a waterfall.
      const x = above % w;
      let supported = false;
      for (const dx of [-1, 1]) {
        for (let step = 1; step <= 3; step++) {
          if (x + step * dx < 0 || x + step * dx >= w) {
            supported = true;
            break;
          }
          const other = e.cells[above + step * dx];
          if (!other || this.motion[other] === GAS) break;
          if (other !== liquid || step === 3) {
            supported = true;
            break;
          }
        }
      }
      if (!supported) return false;
      // A porous mat can retain a liquid pocket beneath a dry surface grain.
      // A lone submerged grain has no such load and rises to the free surface.
      if (this.motion[id] === POWDER && above >= w && this.lighterGrain(e.cells[above - w], liquid)) {
        this.rafts.push(above);
        return false;
      }
      e.swap(index, above);
      return true;
    }

    flow(index, id, side) {
      const e = this.engine,
        cells = e.cells,
        w = e.width;
      const x = index % w,
        below = index + w;
      if (this.motion[id] === POWDER) {
        if (this.rise(index, id)) return true;
        if (
          below < cells.length &&
          e.support?.isSoil(id) &&
          this.motion[cells[below]] === POWDER &&
          e.materialProperties[cells[below]].density < e.materialProperties[id].density
        ) {
          // In a submerged one-cell crevice there may be no sideways escape.
          // Let the high-density grain and the buoyant grain exchange one real
          // cell, including when the light grain has reached the bed.
          const waterFaces = [
            index - w,
            x > 0 ? index - 1 : -1,
            x + 1 < w ? index + 1 : -1,
            x > 0 ? below - 1 : -1,
            x + 1 < w ? below + 1 : -1,
          ];
          if (
            waterFaces.some(
              (j) =>
                j >= 0 &&
                this.motion[cells[j]] === LIQUID &&
                this.lighterGrain(cells[below], cells[j]) &&
                e.materialProperties[id].density > e.materialProperties[cells[j]].density,
            )
          ) {
            e.swap(index, below);
            return true;
          }
          let mass = e.materialProperties[id].density;
          for (let up = index - w; up >= 0 && e.support.isSoil(cells[up]); up -= w)
            mass += e.materialProperties[cells[up]].density;
          this.pressSurface(x, Math.floor(below / w), mass);
        }
        if (
          below < cells.length &&
          this.motion[cells[below]] === LIQUID &&
          this.lighterGrain(id, cells[below])
        ) {
          this.rafts.push(below);
        }
      }
      if (below < cells.length && this.canSink(id, below)) {
        e.swap(index, below);
        return true;
      }
      const first = side === 0 ? -1 : 1;
      if (below < cells.length) {
        // Damp earth and unfired clay can keep a short steep slope under
        // compression. A side wall or an overhead tile supplies no tension:
        // the straight-down move above always wins in an unsupported column.
        const drop = id === 22 ? 2 : id === 4 || id === 37 ? (e.moisture[index] >= 65 ? 2 : 1) : 1;
        for (let direction = first, k = 0; k < 2; k++, direction = -direction) {
          if (x + direction < 0 || x + direction >= w) continue;
          const lateral = index + direction;
          if ((cells[lateral] === id || this.canSink(id, lateral)) && this.canSink(id, lateral + w)) {
            let steep = true;
            for (let step = 2; step <= drop; step++) {
              const probe = lateral + step * w;
              if (probe >= cells.length || !this.canSink(id, probe)) {
                steep = false;
                break;
              }
            }
            if (!steep) continue;
            e.swap(index, lateral + w);
            return true;
          }
        }
      }
      if (this.motion[id] !== LIQUID) return false;

      const viscosity = e.materialProperties[id].viscosity;
      const reach = Math.max(1, Math.round(10 * (1 - viscosity)));
      const loaded = index >= w && cells[index - w] === id;
      for (let direction = first, k = 0; k < 2; k++, direction = -direction) {
        let last = -1;
        for (let step = 1; step <= reach; step++) {
          const targetX = x + step * direction;
          if (targetX < 0 || targetX >= w) break;
          const next = index + step * direction;
          if (e.foliage?.accepts(next, id)) {
            // Enter an adjacent leaf cell. Do not skip across an entire canopy.
            if (step === 1 && (loaded || (next + w < cells.length && this.canSink(id, next + w)))) {
              e.swap(index, next);
              return true;
            }
            break;
          }
          if (cells[next] && this.motion[cells[next]] !== GAS) break;
          last = next;
          if (next + w < cells.length && this.canSink(id, next + w)) {
            e.swap(index, next);
            return true;
          }
        }
        if (loaded && last >= 0) {
          e.swap(index, last);
          return true;
        }
      }
      // One stationary exposed parcel can wake both arms of a connected pipe.
      if (
        index < w ||
        this.canSink(id, index - w) ||
        (x > 0 && this.canSink(id, index - 1)) ||
        (x < w - 1 && this.canSink(id, index + 1))
      ) {
        this.starts.push(index);
      }
      return false;
    }

    settle() {
      this.settleRafts();
      if (!this.starts.length) return;
      const e = this.engine,
        cells = e.cells,
        w = e.width,
        size = cells.length;
      if (!this.seen) {
        this.seen = new Uint32Array(size);
        this.marked = new Uint32Array(size);
        this.queue = new Uint32Array(size);
      }
      if (++this.pass > 0xffffffff) {
        this.seen.fill(0);
        this.pass = 1;
      }
      const { seen, marked, queue, pass } = this;
      for (const start of this.starts) {
        const id = cells[start];
        if (this.motion[id] !== LIQUID || seen[start] === pass) continue;
        if (++this.component > 0xffffffff) {
          marked.fill(0);
          this.component = 1;
        }
        const component = this.component;
        const sources = [],
          targets = [];
        let tail = 1;
        queue[0] = start;
        seen[start] = pass;
        for (let head = 0; head < tail; head++) {
          const at = queue[head],
            x = at % w,
            below = at + w,
            top = at - w;
          if ((top < 0 || this.canSink(id, top)) && below < size && cells[below] === id) {
            // A thin waterfall is handled by gravity, not hydrostatic head.
            if (
              x === 0 ||
              x === w - 1 ||
              cells[at - 1] ||
              cells[at + 1] ||
              cells[below - 1] === id ||
              cells[below + 1] === id
            )
              sources.push(at);
          }
          for (let d = 0; d < 4; d++) {
            if ((d === 0 && x === 0) || (d === 1 && x === w - 1)) continue;
            const neighbor = d === 0 ? at - 1 : d === 1 ? at + 1 : d === 2 ? top : below;
            if (neighbor < 0 || neighbor >= size) continue;
            if (cells[neighbor] === id) {
              if (seen[neighbor] !== pass) {
                seen[neighbor] = pass;
                queue[tail++] = neighbor;
              }
            } else if (d !== 3 && marked[neighbor] !== component && this.canSink(id, neighbor)) {
              // Only supported vacancies on this body's actual boundary qualify.
              // Orthogonal connectivity keeps diagonal-only chambers sealed.
              if (d !== 2 && neighbor + w < size && this.canSink(id, neighbor + w)) continue;
              marked[neighbor] = component;
              targets.push(neighbor);
            }
          }
        }
        if (!sources.length || !targets.length) continue;
        sources.sort((a, b) => a - b);
        targets.sort((a, b) => b - a);
        for (let k = 0; k < sources.length && k < targets.length; k++) {
          const from = sources[k],
            to = targets[k];
          if (Math.floor(to / w) <= Math.floor(from / w)) break;
          if (cells[from] === id && this.canSink(id, to)) e.swap(from, to);
        }
      }
      this.starts.length = 0;
    }

    settleRafts() {
      if (!this.rafts.length) return;
      const e = this.engine,
        cells = e.cells,
        w = e.width,
        size = cells.length;
      if (!this.raftSeen) {
        this.raftSeen = new Uint32Array(size);
        this.raftQueue = new Uint32Array(size);
        this.raftPass = 0;
      }
      if (++this.raftPass > 0xffffffff) {
        this.raftSeen.fill(0);
        this.raftPass = 1;
      }
      const seen = this.raftSeen,
        queue = this.raftQueue,
        pass = this.raftPass;
      for (const start of this.rafts) {
        const liquid = cells[start];
        if (this.motion[liquid] !== LIQUID || seen[start] === pass) continue;
        const columns = new Array(w);
        let tail = 1;
        queue[0] = start;
        seen[start] = pass;
        for (let head = 0; head < tail; head++) {
          const at = queue[head],
            x = at % w;
          let col = columns[x];
          if (!col) col = columns[x] = { x, top: at, water: size, grains: [], load: 0 };
          if (at < col.top) col.top = at;
          if (cells[at] === liquid) col.water = Math.min(col.water, at);
          else {
            col.grains.push(at);
            col.load++;
          }
          for (let d = 0; d < 4; d++) {
            const n = e.neighbor(at, d);
            if (n < 0 || seen[n] === pass) continue;
            if (cells[n] === liquid || this.lighterGrain(cells[n], liquid)) {
              seen[n] = pass;
              queue[tail++] = n;
            }
          }
        }
        const wet = columns.filter((c) => c && c.water < size);
        // Spread pressure laterally through neighboring wetted columns. Each
        // packet has a bounded reach. A dry divide or a low roof interrupts it.
        for (const c of wet) c.grains.sort((a, b) => a - b);
        for (const c of wet) {
          if (c.load < 2 || !c.grains.length) continue;
          const first = (e.tick + c.x) % 2 ? -1 : 1;
          const sourceY = Math.floor(c.grains[0] / w);
          let best = null;
          for (const direction of [first, -first]) {
            let old = c;
            for (let k = 1; k <= 18; k++) {
              const nx = c.x + k * direction,
                next = columns[nx];
              if (!next || next.water === size) break;
              const y = Math.max(Math.floor(old.top / w), Math.floor(next.top / w));
              // A floating leaf can cap a pore. Particles may pass underneath
              // only if there is a real shallow throat connecting both columns.
              let connected = false;
              for (let row = y; row <= y + 4 && row < e.height; row++) {
                if (seen[row * w + old.x] === pass && seen[row * w + nx] === pass) {
                  connected = true;
                  break;
                }
              }
              if (!connected) break;
              // The upper end of a waterfall belongs to this same connected
              // lake, but lateral spreading cannot lift a seed up the stream.
              if (
                next.top >= w &&
                Math.floor(next.top / w) >= sourceY &&
                !cells[next.top - w] &&
                !e.occupiedSurface?.[next.top - w] &&
                next.load + 1 < c.load &&
                (!best || next.load < best.load)
              )
                best = next;
              old = next;
            }
          }
          if (!best) continue;
          const from = c.grains[0],
            to = best.top - w;
          if (!this.lighterGrain(cells[from], liquid) || cells[to]) continue;
          e.swap(from, to);
          c.grains.shift();
          c.load--;
          best.load++;
          best.top = to;
          if (c.top === from) c.top = Math.min(c.grains[0] ?? size, c.water);
        }
        // A stack of density rho uses roughly rho/rho_liquid of its height
        // below the local waterline. Exchange with retained water as it loads.
        for (const c of wet) {
          if (c.load < 2 || c.water < w) continue;
          const above = c.water - w,
            id = cells[above];
          if (!this.lighterGrain(id, liquid) || cells[c.water] !== liquid || e.occupiedSurface?.[c.water])
            continue;
          const adjacent = [columns[c.x - 1], columns[c.x + 1]].filter((n) => n && n.water < size);
          let waterY = Math.floor(c.water / w);
          for (const n of adjacent) {
            const head = Math.floor(n.water / w);
            if (head >= waterY - 4) waterY = Math.min(waterY, head);
          }
          let immersed = 0,
            weight = 0;
          for (const pos of c.grains)
            if (this.lighterGrain(cells[pos], liquid)) {
              weight += e.materialProperties[cells[pos]].density;
              if (Math.floor(pos / w) >= waterY) immersed++;
            }
          if (immersed < Math.floor(weight / e.materialProperties[liquid].density)) e.swap(above, c.water);
        }
      }
      this.rafts.length = 0;
    }
  }
  window.MatterFluids = { FluidSolver };
})();
