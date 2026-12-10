/* Gravity and displacement are local. Pressure redistributes a saturated reservoir
   once per connected body, preserving each particle and its attached fields. */
(() => {
  'use strict';
  const POWDER = 1,
    LIQUID = 2,
    GAS = 3;
  const BRINE = 35;
  const isFreshWater = id => id===2 || id===36 || id===146;
  const isAqueousWater = id => id===BRINE || isFreshWater(id);

  class FluidSolver {
    constructor(engine, motion) {
      this.engine = engine;
      this.motion = motion;
      this.starts = [];
      this.pass = 0;
      this.component = 0;
      this.rafts = [];
      this.ripples = [];
      this.brineFront=[];
      this.nextBrineFront=[];
      this.brineQueued=new Uint8Array(engine.cells.length);
    }

    touchesBrine(i) {
      const {cells,width:w}=this.engine,x=i%w;
      return (x>0&&cells[i-1]===BRINE)||(x+1<w&&cells[i+1]===BRINE)||
        cells[i-w]===BRINE||cells[i+w]===BRINE;
    }
    queueFresh(i) {
      if(!this.brineQueued[i]&&isFreshWater(this.engine.cells[i])){
        this.brineQueued[i]=1;
        this.brineFront.push(i);
      }
    }
    noteBrineContact(i) {
      const e=this.engine,id=e.cells[i],counts=e.support?.counts;
      if(!counts)return;
      if(id===BRINE){
        if(!counts[2]&&!counts[36]&&!counts[146])return;
        const w=e.width,x=i%w;
        if(x>0)this.queueFresh(i-1);
        if(x+1<w)this.queueFresh(i+1);
        if(i>=w)this.queueFresh(i-w);
        if(i+w<e.cells.length)this.queueFresh(i+w);
      }else if(counts[BRINE]&&isFreshWater(id)&&!this.brineQueued[i]&&this.touchesBrine(i)){
        this.queueFresh(i);
      }
    }
    rebuildBrineFront() {
      const e=this.engine,counts=e.support.counts;
      this.brineFront.length=this.nextBrineFront.length=0;
      this.brineQueued.fill(0);
      const fresh=counts[2]+counts[36]+counts[146];
      if(!fresh||!counts[BRINE])return;
      const scanBrine=counts[BRINE]<=fresh;
      for(let i=0;i<e.cells.length;i++){
        const id=e.cells[i];
        if(scanBrine?id===BRINE:isFreshWater(id))this.noteBrineContact(i);
      }
    }
    mixBrine() {
      if(!this.brineFront.length)return;
      const e=this.engine,batch=this.brineFront;
      this.brineFront=this.nextBrineFront;this.nextBrineFront=batch;
      // A gate may have closed or a parcel drifted after it was queued. Take
      // the current contact boundary before any conversion in this tick.
      let ready=0;
      for(const i of batch){
        if(isFreshWater(e.cells[i])&&this.touchesBrine(i))batch[ready++]=i;
        else this.brineQueued[i]=0;
      }
      batch.length=ready;
      for(const i of batch)e.convertToBrine(i);
      for(const i of batch)this.brineQueued[i]=0;
      batch.length=0;
      if(ready)e.unlock('brine-mixing');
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

    raftGrain(id, liquid) {
      return !this.engine.materialProperties[id].porousSnow && this.lighterGrain(id,liquid);
    }
    porePhase(i) {
      const w=this.engine.width;
      const h=Math.imul(i%w+1,0x45d9f3b)^Math.imul((Math.floor(i/w)>>2)+1,0x27d4eb2d);
      return (h^(h>>>16))&3;
    }

    // Look for a real lateral escape from the contact face. The pressure is
    // distributed over the load's feet; an enclosed bed has no outlet.
    yieldPath(i,pressure,blocked) {
      const e=this.engine, id=e.cells[i], strength=e.materialProperties[id]?.bearingStrength;
      if(!strength || pressure<=strength || !e.rules.gravity)return null;
      const x=i%e.width,w=e.width,limit=Math.min(w-1,Math.max(2,Math.ceil(pressure/strength)*2));
      const first=(i+e.tick)%2?1:-1;
      for(let d=1;d<=limit;d++)for(const dir of [first,-first]){
        if(x+dir*d<0||x+dir*d>=w)continue;
        const target=i+dir*d, phase=e.materialProperties[e.cells[target]].transport;
        if((phase!=='gas' && phase!=='liquid') || (phase==='liquid' && d>1) ||
            e.occupiedSurface?.[target] || blocked?.(target))continue;
        const path=[i];
        for(let k=1;k<=d;k++){
          const j=i+k*dir;
          if((k<d && e.cells[j]!==id)||e.occupiedSurface?.[j]||blocked?.(j))break;
          path.push(j);
        }
        if(path.length===d+1)return path;
      }
      return null;
    }
    shiftPath(path,exchange) {
      for(let k=path.length-1;k>0;k--)exchange(path[k-1],path[k]);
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
      const yieldPath=this.yieldPath(start,mass);
      if(yieldPath){
        this.shiftPath(yieldPath,(a,b)=>e.swap(a,b));
        result.passable=true;result.moved=yieldPath.length-1;
        return result;
      }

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
      // Two floating rows can yield into their adjacent submerged shoulder:
      // the return parcel then shifts at most three cells around the contact.
      if (path.length > 4 && !this.plainAir(path[path.length - 1])) return result;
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
      // Insertion consumes one air volume. Ordinary humidity at room
      // temperature is allowed, including the final slots of a sealed wet tank.
      const emptyVolume = i => cells[i]===0 && e.temperature[i]===20 && !e.charge[i] && !e.oilResidue[i];
      const push = (path) => {
        const to = path[path.length - 1];
        if (path.length > 2 && !emptyVolume(to)) {
          const vent = this.outlet(to, liquid, index);
          if (!vent) return false;
          const last = vent[vent.length - 1];
          if (cells[last] !== 0) return false;
          // Paths through mixed phases must not return through the same parcel.
          const occupied = new Set(path);
          if (vent.slice(1).some((i) => occupied.has(i))) return false;
          path = path.concat(vent.slice(1));
        }
        this.rotate(path);
        return true;
      };
      // Prefer a liquid-only outlet so a broad sowing stroke does not push its
      // earlier seeds away from their chosen coordinates. A few neighboring
      // straight channels avoid searching an entire open lake for each grain.
      for (const dx of [0, -1, 1, -2, 2, -3, 3]) {
        const x = (index % w) + dx;
        if (x < 0 || x >= w) continue;
        const route = [index],
          sign = Math.sign(dx);
        let at = index;
        for (let step = 0; step < Math.abs(dx); step++) {
          at += sign;
          if (this.motion[cells[at]] !== LIQUID) break;
          route.push(at);
        }
        if (route[route.length - 1] !== index + dx) continue;
        for (at = index + dx - w; at >= 0; at -= w) {
          route.push(at);
          if (!cells[at]) {
            if (push(route)) return true;
            break;
          }
          if (this.motion[cells[at]] !== LIQUID) break;
        }
      }
      const bent = [index];
      let tip = index;
      bend: while (tip >= w) {
        const above = tip - w;
        if (!cells[above]) {
          bent.push(above);
          if (push(bent)) return true;
          break;
        }
        if (this.motion[cells[above]] === LIQUID) {
          bent.push(above);
          tip = above;
          continue;
        }
        let bypass = false;
        for (const direction of [-1, 1]) {
          const side = [];
          for (let step = 1; step <= 5; step++) {
            const x = (tip % w) + direction * step,
              n = tip + direction * step;
            if (x < 0 || x >= w || this.motion[cells[n]] !== LIQUID) break;
            side.push(n);
            if (!cells[n - w] || this.motion[cells[n - w]] === LIQUID) {
              bent.push(...side, n - w);
              tip = n - w;
              bypass = true;
              if (!cells[tip]) {
                if (push(bent)) return true;
                break bend;
              }
              break;
            }
          }
          if (bypass) break;
        }
        if (!bypass) break;
      }
      if (!this.roomSeen) {
        this.roomSeen = new Uint32Array(cells.length);
        this.roomQueue = new Uint32Array(cells.length);
        this.roomParent = new Int32Array(cells.length);
        this.roomPass = 0;
      }
      if (e.paintBlocked && this.fullPass && this.roomSeen[index] === this.fullPass) return false;
      const seen = this.roomSeen,
        queue = this.roomQueue,
        parent = this.roomParent;
      let encounteredAir = false;
      for (const porous of [false, true]) {
        if (++this.roomPass > 0xffffffff) {
          seen.fill(0);
          this.roomPass = 1;
          this.fullPass = 0;
        }
        const pass = this.roomPass;
        let tail = 1;
        queue[0] = index;
        seen[index] = pass;
        for (let head = 0; head < tail; head++) {
          const here = queue[head];
          for (let dir = 0; dir < 4; dir++) {
            const n = e.neighbor(here, dir);
            if (n < 0 || seen[n] === pass) continue;
            if (!cells[n]) encounteredAir = true;
            if (emptyVolume(n) || (!cells[n] && here === index)) {
              const route = [n];
              let at = here;
              while (at !== index) {
                route.push(at);
                at = parent[at];
              }
              route.push(index);
              route.reverse();
              return push(route);
            }
            if (
              !cells[n] ||
              this.motion[cells[n]] === LIQUID ||
              (porous && this.lighterGrain(cells[n], liquid))
            ) {
              seen[n] = pass;
              parent[n] = here;
              queue[tail++] = n;
            }
          }
        }
      }
      e.paintBlocked = encounteredAir ? '热空气没有连通的排气空位' : '容器已满，没有可排开液体的空间';
      this.fullPass = this.roomPass;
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
      if(e.materialProperties[id].porousSnow && isAqueousWater(liquid)){
        // Water owns the adjacent pore exchange. It cannot reappear on top via the raft solver.
        e.active[above]=1;e.hasWork=true;return false;
      }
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
      if (this.raftGrain(id,liquid) && above >= w && this.raftGrain(e.cells[above - w], liquid)) {
        this.rafts.push(above);
        return false;
      }
      e.swap(index, above);
      return true;
    }

    coast(index, direction, destination) {
      const e = this.engine,
        first = index + direction;
      this.kineticSwap(index, first);
      // A shallow current may cover a second open voxel. The swept slot and
      // any displaced gas both take part in the physical exchange.
      if (Math.abs(destination - index) > 1 && !e.cells[first + direction])
        this.kineticSwap(first, first + direction);
      return true;
    }

    kineticInto(id, i) {
      if (!this.canSink(id, i)) return false;
      if (
        this.engine.cells[i] &&
        this.deflectedOwner === this.engine.cells &&
        this.deflected[i] === (this.engine.tick || 1)
      ) {
        this.engine.retryContact = true;
        return false;
      }
      return true;
    }

    kineticSwap(from, to) {
      const e = this.engine,
        old = e.cells[to],
        tick = e.tick || 1;
      if (this.deflectedOwner !== e.cells) {
        this.deflected = new Uint32Array(e.cells.length);
        this.deflectedOwner = e.cells;
      }
      const carried = this.deflected[from] === tick;
      if(to-from>=e.width-1 && e.cells[from] && !isAqueousWater(e.cells[from]) && this.motion[e.cells[from]]!==GAS){
        if(isAqueousWater(old))this.impact(to,from);
        else if(!old && to+e.width<e.cells.length && isAqueousWater(e.cells[to+e.width]))this.impact(to+e.width);
      }else if(to-from>=e.width-1 && isAqueousWater(e.cells[from]) && !old &&
          to+e.width<e.cells.length && isAqueousWater(e.cells[to+e.width]))this.impact(to+e.width);
      e.swap(from, to);
      // A real lower-density parcel is not a vacancy: the next row cannot
      // immediately displace this same steam/flame/oil parcel again.
      this.deflected[from] = old ? tick : 0;
      this.deflected[to] = carried ? tick : 0;
    }
    impact(i,from=-1) {
      const e=this.engine,w=e.width,x=i%w;
      const open=j=>isAqueousWater(e.cells[j]) && (j<w || !e.cells[j-w] || e.materialProperties[e.cells[j-w]].transport==='gas');
      if(!((x>0 && open(i-1))||(x+1<w && open(i+1))))return;
      // Keep sources on the exposed face of the liquid. A submerged exchange is not a splash.
      if(i>=w && i-w!==from && e.cells[i-w] && e.materialProperties[e.cells[i-w]].transport!=='gas')return;
      if(this.ripples.some(([j,t])=>e.tick-t<5 && Math.abs(j%w-x)<5 && Math.abs(Math.floor(j/w)-Math.floor(i/w))<=1))return;
      if(this.ripples.length>=96)this.ripples.shift();
      this.ripples.push([i,e.tick]);
    }
    drawRipples(pixels,tint) {
      const e=this.engine,w=e.width;
      for(const [site,birth] of this.ripples){
        const age=(e.tick-birth)>>>0;if(age>=16)continue;
        const reach=1+Math.floor(age/3),sx=site%w,sy=Math.floor(site/w);
        for(const dir of [-1,1]){
          let y=sy;
          for(let k=1;k<=reach;k++){
            const x=sx+dir*k;if(x<0||x>=w)break;
            let hit=-1;
            for(const dy of [0,1,-1]){
              const yy=y+dy;if(yy<0||yy>=e.height)continue;
              const i=yy*w+x;
              if(isAqueousWater(e.cells[i]) && (i<w || !e.cells[i-w])){hit=i;y=yy;break;}
            }
            if(hit<0)break;
            if(k===reach)pixels[hit]=tint(pixels[hit],30-age);
          }
        }
      }
    }

    flow(index, id, side) {
      const e = this.engine,
        cells = e.cells,
        w = e.width;
      const x = index % w,
        below = index + w;
      if(isAqueousWater(id) && below<cells.length && e.materialProperties[cells[below]].porousSnow &&
          !e.occupiedSurface?.[below]){
        if(((e.tick+this.porePhase(index))&3)===0){this.kineticSwap(index,below);return true;}
        e.retryContact=true;
      }
      if (this.motion[id] === POWDER) {
        if (this.rise(index, id)) return true;
        if(below<cells.length && e.materialProperties[cells[below]].bearingStrength &&
            e.materialProperties[id].density>e.materialProperties[cells[below]].density && !e.occupiedSurface?.[below]){
          let pressure=e.materialProperties[id].density;
          for(let j=index-w;j>=0 && this.motion[cells[j]]===POWDER && cells[j]===id;j-=w)pressure+=e.materialProperties[id].density;
          const path=this.yieldPath(below,pressure);
          if(path){
            this.shiftPath(path,(a,b)=>e.swap(a,b));this.kineticSwap(index,below);return true;
          }
          if(e.materialProperties[cells[below]].porousSnow && pressure>e.materialProperties[cells[below]].bearingStrength){
            this.kineticSwap(index,below);return true;
          }
        }
        if (
          below < cells.length &&
          e.support?.isLooseDeposit(id) &&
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
          for (let up = index - w; up >= 0 && e.support.isLooseDeposit(cells[up]); up -= w)
            mass += e.materialProperties[cells[up]].density;
          this.pressSurface(x, Math.floor(below / w), mass);
        }
        if (
          below < cells.length &&
          this.motion[cells[below]] === LIQUID &&
          this.raftGrain(id, cells[below])
        ) {
          this.rafts.push(below);
        }
      }
      if (below < cells.length && this.kineticInto(id, below)) {
        this.kineticSwap(index, below);
        return true;
      }
      const first = side === 0 ? -1 : 1;
      if (below < cells.length) {
        // Damp earth and unfired clay can keep a short steep slope under
        // compression. A side wall or an overhead tile supplies no tension:
        // the straight-down move above always wins in an unsupported column.
        const profile = e.materialProperties[id], damp = e.moisture[index] >= 65;
        const drop = damp ? profile.wetDrop : profile.dryDrop;
        for (let direction = first, k = 0; k < 2; k++, direction = -direction) {
          if (x + direction < 0 || x + direction >= w) continue;
          const lateral = index + direction;
          if ((cells[lateral] === id || this.canSink(id, lateral)) && this.kineticInto(id, lateral + w)) {
            let steep = true;
            for (let step = 2; step <= drop; step++) {
              const probe = lateral + step * w;
              if (probe >= cells.length || !this.canSink(id, probe)) {
                steep = false;
                break;
              }
            }
            if (!steep) continue;
            this.kineticSwap(index, lateral + w);
            return true;
          }
          if (!damp && profile.surfaceRun > 1 && cells[below] === id && !cells[lateral] &&
              cells[lateral+w] === id && x + direction * 2 >= 0 && x + direction * 2 < w &&
              !cells[lateral+direction] && !cells[lateral+direction+w] &&
              this.kineticInto(id, lateral) && this.kineticInto(id, lateral+direction+w)) {
            this.kineticSwap(index, lateral);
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
          if (cells[next] && (this.motion[cells[next]] !== GAS || !this.kineticInto(id, next))) break;
          last = next;
          if (next + w < cells.length && this.canSink(id, next + w)) {
            return this.coast(index, direction, next);
          }
        }
        if (loaded && last >= 0) {
          return this.coast(index, direction, last);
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

    lateralRoute(from, edge, id, offset) {
      const e = this.engine,
        w = e.width,
        cells = e.cells;
      const fy = Math.floor(from / w),
        ey = Math.floor(edge / w),
        row = Math.max(fy, ey) + offset;
      if (from % w === edge % w) {
        const path = [from],
          dy = Math.sign(edge - from) * w;
        for (let i = from; i !== edge; ) {
          i += dy;
          if (cells[i] !== id) return null;
          path.push(i);
        }
        return path;
      }
      if (row >= e.height) return null;
      const dx = Math.sign((edge % w) - (from % w)),
        path = [from];
      let at = from;
      while (Math.floor(at / w) < row) {
        at += w;
        if (cells[at] !== id) return null;
        path.push(at);
      }
      while (at % w !== edge % w) {
        at += dx;
        if (cells[at] !== id) return null;
        path.push(at);
      }
      while (at !== edge) {
        at -= w;
        if (cells[at] !== id) return null;
        path.push(at);
      }
      return path;
    }

    treeRoute(from, edge, id) {
      // The spanning tree was built from real face-adjacent liquid. This also
      // works in folded channels and buried U-pipes with no open surface route.
      const left = [from],
        right = [];
      let a = from,
        b = edge;
      while (a !== b) {
        if (this.depth[a] >= this.depth[b]) {
          a = this.parent[a];
          left.push(a);
        } else {
          right.push(b);
          b = this.parent[b];
        }
      }
      for (let j = right.length - 1; j >= 0; j--) left.push(right[j]);
      return left.every((i) => this.engine.cells[i] === id) ? left : null;
    }

    plainAir(i) {
      const e = this.engine;
      return (
        e.cells[i] === 0 &&
        e.temperature[i] === 20 &&
        e.moisture[i] === 22 &&
        !e.charge[i] &&
        !e.oilResidue[i]
      );
    }

    outlet(to, id, from) {
      const e = this.engine,
        w = e.width,
        cells = e.cells;
      if (this.plainAir(to)) return [to];
      // Move the displaced steam, flame, oil or warm air one cell toward a
      // nearby vent; only a neutral empty cell may traverse the pressure path.
      for (const dir of [2, 0, 1]) {
        let at = to;
        const path = [to];
        for (let n = 0; n < 10; n++) {
          at = e.neighbor(at, dir);
          if (
            at < 0 ||
            (cells[at] && this.motion[cells[at]] !== GAS && this.motion[cells[at]] !== LIQUID) ||
            !this.canSink(id, at) ||
            e.foliage?.layers.has(at)
          )
            break;
          path.push(at);
          if (this.plainAir(at)) return path;
        }
      }
      // An entirely hot atmosphere may have no neutral vacancy. Complete a
      // local counterflow above the surface so its gas parcels also move one
      // site each. The last parcel is physically adjacent to the donor.
      const fy = Math.floor(from / w),
        ty = Math.floor(to / w),
        row = Math.min(fy, ty) - 1;
      const open = (i) =>
        i >= 0 &&
        i < cells.length &&
        (cells[i] === 0 || this.motion[cells[i]] === GAS || this.motion[cells[i]] === LIQUID) &&
        !e.foliage?.layers.has(i) &&
        this.canSink(id, i);
      if (row < 0 || !open(from - w)) return null;
      const path = [to];
      let at = to;
      while (Math.floor(at / w) > row) {
        at -= w;
        if (!open(at)) return null;
        path.push(at);
      }
      const dx = Math.sign((from % w) - (at % w));
      while (at % w !== from % w) {
        at += dx;
        if (!open(at)) return null;
        path.push(at);
      }
      while (at !== from - w) {
        at += w;
        if (!open(at)) return null;
        path.push(at);
      }
      return path;
    }

    rotate(path) {
      const e = this.engine,
        cells = e.cells,
        n = path.length,
        last = path[n - 1],
        id = cells[path[0]];
      // A homogeneous uncoated liquid run changes occupancy only at its two
      // faces. Shift the same registered particle fields one neighbour at a
      // time without repeatedly opening and closing a hole in its interior.
      let fast = n > 4 && [2, 11, 35, 36, 146].includes(id) && cells[last] === 0;
      let boundary = n;
      if (fast) {
        for (let j = 0; j < n; j++) {
          const at = path[j],
            kind = cells[at];
          if ((kind !== id && kind !== 0) || (boundary < n && kind !== 0) || e.foliage?.layers.has(at)) {
            fast = false;
            break;
          }
          if (!kind && boundary === n) boundary = j;
        }
      }
      if (!fast) {
        for (let j = n - 1; j > 0; j--) e.swap(path[j - 1], path[j]);
        return;
      }
      if (this.fieldOwner !== cells) {
        this.fieldOwner = cells;
        this.parcelFields = ['cells', 'colors', 'life', 'created', ...window.MatterPhysics.movingFields].map(
          (key) => e[key],
        );
      }
      const polluted = id === 11 || !!e.pollution?.activeCount;
      for (const field of this.parcelFields) {
        const vacant = field[last];
        for (let j = n - 1; j > 0; j--) field[path[j]] = field[path[j - 1]];
        field[path[0]] = vacant;
      }
      const initial = path[0],
        destination = path[boundary];
      if(isAqueousWater(id))e.vegetation.wetContact(destination);
      e.wake(initial);
      e.wake(destination);
      e.lightDirty[initial % e.width] = e.lightDirty[destination % e.width] = 1;
      for (let j = 0; j < n; j++) {
        const at = path[j];
        e.processed[at] = e.tick;
        e.active[at] = cells[at] ? 1 : 0;
        if (e.burning[at] || e.burning[path[(j + 1) % n]]) e.lightDirty[at % e.width] = 1;
        if (
          j === 0 ||
          j === boundary ||
          e.temperature[at] !== 20 ||
          e.burning[at] ||
          e.rules.ambientTemperature !== 20
        )
          window.MatterThermal.touch(e, at);
        if (polluted) e.pollution.touch(at);
      }
      e.frameDirty = true;
      e.hasWork = true;
      e.lastMoved = path[1];
    }

    relay(path, closed) {
      const e = this.engine,
        pass = this.pass,
        stamp = this.moveStamp,
        moves = this.moves;
      if (!path || path.length < 2 || path.length > this.routeBudget) return false;
      for (let j = 0; j < path.length - (closed ? 0 : 1); j++) {
        const i = path[j];
        if (stamp[i] === pass && moves[i] >= 3) return false;
      }
      const last = path[path.length - 1],
        returnMoves = stamp[last] === pass ? moves[last] + 1 : 1;
      // Reverse iteration vacates the downstream cell before filling it. Each
      // real parcel advances just one face; color, heat and every other dynamic
      // field travel together via the ordinary grid swap.
      for (let j = path.length - 1; j > 0; j--) {
        const a = path[j - 1],
          b = path[j],
          used = stamp[a] === pass ? moves[a] + 1 : 1;
        stamp[b] = pass;
        moves[b] = used;
      }
      this.rotate(path);
      stamp[path[0]] = closed ? pass : 0;
      moves[path[0]] = closed ? returnMoves : 0;
      this.routeBudget -= path.length;
      return true;
    }

    spreadGrain(column, destination, columns, liquid) {
      const e = this.engine,
        cells = e.cells,
        w = e.width,
        from = column.grains[0];
      const direction = Math.sign(destination.x - column.x),
        path = [from];
      let current = from;
      for (let x = column.x + direction; ; x += direction) {
        const next = columns[x],
          y = Math.floor(current / w);
        if (!next || e.occupiedSurface?.[current] || this.raftMove[current] === this.raftPass) return null;
        const edgeY = Math.floor(next.top / w);
        let target = -1;
        if (x !== destination.x && Math.abs(edgeY - y) <= 1 && this.lighterGrain(cells[next.top], liquid)) {
          target = next.top;
        } else {
          const slotY = Math.max(y - 1, Math.min(y + 1, edgeY - 1));
          if (slotY < 0 || slotY >= e.height) return null;
          target = slotY * w + x;
          if (cells[target]) return null;
        }
        if (e.occupiedSurface?.[target]) return null;
        if (Math.floor(target / w) !== y) {
          const side = current + direction,
            vertical = target - direction;
          const through = (n) => !cells[n] || cells[n] === liquid || this.lighterGrain(cells[n], liquid);
          if (!through(side) && !through(vertical)) return null;
        }
        path.push(target);
        if (!cells[target]) {
          // A hot air parcel must not be sent back under the donor merely
          // because the lighter grains above this water body are connected.
          let route = path;
          if (path.length > 2 && !this.plainAir(target)) {
            const vent = this.outlet(target, cells[from], from);
            if (!vent || vent.slice(1).some((i) => this.raftMove[i] === this.raftPass)) return null;
            route = path.concat(vent.slice(1));
          }
          for (let k = route.length - 1; k > 0; k--) {
            e.swap(route[k - 1], route[k]);
            this.raftMove[route[k]] = this.raftPass;
          }
          return { column: next, index: target };
        }
        if (x === destination.x) return null;
        current = target;
      }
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
        this.parent = new Int32Array(size);
        this.depth = new Int32Array(size);
        this.edge = new Int32Array(size);
        this.moveStamp = new Uint32Array(size);
        this.moves = new Uint8Array(size);
      }
      if (++this.pass > 0xffffffff) {
        this.seen.fill(0);
        this.moveStamp.fill(0);
        this.pass = 1;
      }
      const { seen, marked, queue, pass } = this;
      this.routeBudget = Math.max(512, w * 36);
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
        this.parent[start] = start;
        this.depth[start] = 0;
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
                this.parent[neighbor] = at;
                this.depth[neighbor] = this.depth[at] + 1;
                queue[tail++] = neighbor;
              }
            } else if (d !== 3 && marked[neighbor] !== component && this.canSink(id, neighbor)) {
              // Only supported vacancies on this body's actual boundary qualify.
              // Orthogonal connectivity keeps diagonal-only chambers sealed.
              if (d !== 2 && neighbor + w < size && this.canSink(id, neighbor + w)) continue;
              marked[neighbor] = component;
              this.edge[neighbor] = at;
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
          if (
            cells[from] !== id ||
            !this.canSink(id, to) ||
            (cells[to] && this.motion[cells[to]] !== GAS && this.motion[cells[to]] !== LIQUID) ||
            !this.routeBudget
          )
            continue;
          const edge = this.edge[to];
          if (cells[edge] !== id) continue;
          const out = this.outlet(to, id, from);
          if (!out) continue;
          let moved = false;
          const offset = (k * 7 + e.tick) % 64;
          for (const depth of [offset, Math.floor(offset / 3), 0]) {
            const path = this.lateralRoute(from, edge, id, depth);
            if (path && this.relay(path.concat(out), !this.plainAir(out[out.length - 1]))) {
              moved = true;
              break;
            }
          }
          if (!moved) {
            const path = this.treeRoute(from, edge, id);
            if (path) moved = this.relay(path.concat(out), !this.plainAir(out[out.length - 1]));
          }
          if (!moved) {
            e.active[from] = 1;
            e.hasWork = true;
          }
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
        this.raftMove = new Uint32Array(size);
        this.raftPass = 0;
      }
      if (++this.raftPass > 0xffffffff) {
        this.raftSeen.fill(0);
        this.raftMove.fill(0);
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
            if (cells[n] === liquid || this.raftGrain(cells[n], liquid)) {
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
          const from = c.grains[0];
          if (!this.lighterGrain(cells[from], liquid)) continue;
          const filled = this.spreadGrain(c, best, columns, liquid);
          if (!filled) continue;
          c.grains.shift();
          c.load--;
          filled.column.load++;
          filled.column.top = Math.min(filled.column.top, filled.index);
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
  window.MatterFluids = { FluidSolver,isFreshWater,isAqueousWater };
})();
