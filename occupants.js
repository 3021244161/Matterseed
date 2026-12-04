/* External passengers contribute their remaining weight to the actual contact cells. */
(() => {
  'use strict';
  const profiles = {
    grazer: 7.4,
    resident: 7.15,
    pollinator: 6.4,
    generator: 12,
    pump: 13,
    heater: 12,
    wire: 9,
    returnNode: 9,
    home: 8,
  };
  class Occupants {
    constructor(session, shape) {
      this.s = session;
      this.e = session.engine;
      this.shape = shape;
      this.riders = null;
      this.mask = new Uint8Array(this.e.cells.length);
      this.masked = [];
      this.e.occupiedSurface = this.mask;
    }
    measure(o) {
      const s = this.s,
        e = this.e,
        pixels = this.shape(o, s.tick);
      let displaced = 0,
        wet = 0;
      const soles = [];
      for (const [dx, dy] of pixels) {
        const x = o.x + dx,
          y = o.y + dy;
        if (!s.inside(x, y)) continue;
        const i = y * e.width + x,
          p = e.materialProperties[e.cells[i]];
        if (p.transport === 'liquid') {
          wet++;
          displaced += p.density;
        }
        if (dy === 0) soles.push(i);
      }
      const density = profiles[o.type || 'home'];
      const mass = pixels.length * density;
      return {
        soles,
        density,
        mass,
        load: Math.max(0, mass - displaced),
        immersed: wet / pixels.length,
        buoyancy: displaced,
        flying: o.type === 'pollinator' && !wet,
      };
    }
    rigid(i) {
      return this.e.materialProperties[this.e.cells[i]].transport === 'cohesive';
    }
    contacts(o, body) {
      const e = this.e,
        results = new Set(),
        grains = [];
      let floor = false;
      for (const i of body.soles) {
        const below = i + e.width;
        if (below >= e.cells.length) {
          floor = true;
          continue;
        }
        if (this.rigid(below)) results.add(below);
        else if (e.materialProperties[e.cells[below]].transport === 'grain') grains.push(below);
      }
      if (o.type && !['grazer', 'resident', 'pollinator'].includes(o.type)) {
        const center = o.y * e.width + o.x;
        for (const i of [center, e.neighbor(center, 0), e.neighbor(center, 1)]) {
          if (i >= 0 && this.rigid(i)) results.add(i);
        }
      }
      return { rigid: [...results], grains, floor };
    }
    objects() {
      return [...this.s.agents.filter((a) => a.type !== 'fish'), ...this.s.devices, ...this.s.homes];
    }
    prepare() {
      const e = this.e,
        loads = [],
        riders = new Map();
      for (const i of this.masked) this.mask[i] = 0;
      this.masked.length = 0;
      for (const o of this.objects()) {
        const b = this.measure(o);
        if (b.flying) continue;
        for (const i of b.soles) {
          this.mask[i] = 1;
          this.masked.push(i);
        }
        if (!e.rules.gravity) continue;
        const c = this.contacts(o, b);
        if (c.floor || !c.rigid.length) continue;
        riders.set(o, c.rigid);
        for (const i of c.rigid)
          loads.push({ x: i % e.width, y: Math.floor(i / e.width), mass: b.load / c.rigid.length });
      }
      this.riders = riders;
      return loads;
    }
    move(o, ride) {
      const s = this.s,
        e = this.e,
        g = e.rules.gravity;
      if (!g || (g === 0.5 && s.tick % 2)) return 0;
      if (ride?.length && e.support.shiftAt) {
        // A stationary contact (such as the bank) can still carry the passenger.
        const shifts = ride.map((i) => e.support.shiftAt(i));
        const shift = Math.min(...shifts);
        if (shift !== 0) {
          const old = o.y;
          o.y = Math.max(0, Math.min(s.height - 1, o.y + shift));
          return o.y - old;
        }
      }
      const old = o.y;
      for (let sub = 0; sub < (g === 2 ? 2 : 1); sub++) {
        const b = this.measure(o);
        if (b.flying || b.buoyancy >= b.mass) break;
        const contact = this.contacts(o, b);
        if (contact.floor || contact.rigid.length) break;
        // Nearly neutrally buoyant bodies descend more slowly in dense liquid.
        if (b.immersed > 0.25 && b.load < b.mass * 0.55 && s.tick % 2) break;
        const perFoot = b.load / Math.max(1, b.soles.length);
        let blocked = false;
        if (contact.grains.length) {
          for (const i of contact.grains) {
            const x = i % e.width,
              y = Math.floor(i / e.width);
            const res = e.fluids.pressSurface(x, y, perFoot);
            if (!res.passable) blocked = true;
          }
        }
        if (blocked || o.y >= s.height - 1) break;
        o.y++;
      }
      return o.y - old;
    }
    settle() {
      const s = this.s,
        riders = this.riders;
      this.riders = null;
      let graphChanged = false,
        first;
      for (const o of this.objects()) {
        const dy = this.move(o, riders?.get(o));
        if (['generator', 'pump', 'wire', 'heater', 'returnNode'].includes(o.type)) {
          if (first === undefined) first = dy;
          else if (dy !== first) graphChanged = true;
        }
      }
      if (graphChanged) s.connect();
    }
  }
  window.MatterOccupants = { Occupants };
})();
