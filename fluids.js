/* Gravity and displacement are local. Pressure redistributes a saturated reservoir
   once per connected body, preserving each particle and its attached fields. */
(() => {
  'use strict';
  const LIQUID = 2,
    GAS = 3;

  class FluidSolver {
    constructor(engine, motion) {
      this.engine = engine;
      this.motion = motion;
      this.starts = [];
      this.pass = 0;
      this.component = 0;
    }

    canSink(id, index) {
      if (index < 0) return false;
      const e = this.engine,
        other = e.cells[index];
      if (!other) return true;
      if (id === other || (this.motion[other] !== LIQUID && this.motion[other] !== GAS)) return false;
      return e.materialProperties[id].density > e.materialProperties[other].density;
    }

    flow(index, id, side) {
      const e = this.engine,
        cells = e.cells,
        w = e.width;
      const x = index % w,
        below = index + w;
      if (below < cells.length && this.canSink(id, below)) {
        e.swap(index, below);
        return true;
      }
      const first = side === 0 ? -1 : 1;
      if (below < cells.length) {
        for (let direction = first, k = 0; k < 2; k++, direction = -direction) {
          if (x + direction < 0 || x + direction >= w) continue;
          const lateral = index + direction;
          if ((cells[lateral] === id || this.canSink(id, lateral)) && this.canSink(id, lateral + w)) {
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
  }
  window.MatterFluids = { FluidSolver };
})();
