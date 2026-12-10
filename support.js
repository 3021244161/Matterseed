/* Cohesive solids and their load paths. Labels and liquid-surface probes are
   disposable caches; the material grid is the sole authority after a restore. */
(() => {
  'use strict';
  const LIQUID = 2,
    GAS = 3;
  const STONE = 1,
    TIMBER = 2,
    ICE = 3;
  const earth = new Set([4, 22, 37, 41, 66, 132, 153, 154, 155]);
  const WALL = 201;
  class Solver {
    constructor(engine, motion, looseMinerals) {
      this.e = engine;
      this.motion = motion;
      this.looseMinerals=looseMinerals;
      this.displacement=new window.MatterDisplacement.Displacement(engine,motion);
      const props = engine.materialProperties;
      this.family = new Uint8Array(motion.length);
      this.counts = new Uint32Array(motion.length);
      for (let id = 1; id < motion.length; id++) {
        const p = props[id];
        if (motion[id] !== 0) continue;
        const frozen = p.spawnTemperature < 0;
        // Wood and foliage form a tree together. Neither an ice floe nor a
        // wooden raft bonds sideways to the stone wall of its container.
        // Walls are fixed bearings, never glue for the side face of another
        // material. Different fabricated solids do not weld on contact.
        const botanical=id===5||id===8||id===18||id===38||id===39||id===43||
          (id>=105&&id<=131&&window.MatterSim.elements[id].category==='生命')||
          [158,166,182,190,192].includes(id);
        this.family[id] = id===WALL?250:frozen?ICE:botanical?TIMBER:id+4;
      }
      const n = engine.cells.length;
      this.labels = new Int32Array(n);
      this.queue = new Int32Array(n);
      this.liquidLabels = new Int32Array(n);
      this.liquidTick = new Uint32Array(n);
      this.shiftTick = new Uint32Array(n);
      this.shift = new Int8Array(n);
      this.rebuild();
    }
    isSoil(id) {
      return earth.has(id);
    }
    isLooseDeposit(id){return earth.has(id)||this.looseMinerals.has(id);}
    wakeMinerals(){
      const e=this.e,w=e.width,n=e.cells.length;
      for(let i=0;i<n-w;i++){
        const id=e.cells[i];if(!this.looseMinerals.has(id))continue;
        const x=i%w;
        if(e.canSink(id,i+w)||(x>0&&(e.cells[i-1]===id||e.canSink(id,i-1))&&e.canSink(id,i+w-1))||
           (x<w-1&&(e.cells[i+1]===id||e.canSink(id,i+1))&&e.canSink(id,i+w+1))){
          e.active[i]=1;e.hasWork=true;
        }
      }
    }
    wakeSoil() {
      const e = this.e;
      for (let i = 0; i < e.cells.length; i++)
        if (earth.has(e.cells[i])) {
          e.active[i] = 1;
          e.hasWork = true;
        }
    }
    wakeSoilFan(i) {
      const e = this.e,
        w = e.width,
        x = i % w;
      if (i >= w) for (const dx of [-2, 2]) {
        const j = i - w + dx;
        if (x + dx >= 0 && x + dx < w && e.materialProperties[e.cells[j]].surfaceRun > 1) {
          e.active[j] = 1;
          e.hasWork = true;
        }
      }
      // The finite angle-of-repose check can see at most three cells down.
      for (let row = i - w, depth = 0; row >= 0 && depth < 3; row -= w, depth++) {
        if (x > 0 && this.isLooseDeposit(e.cells[row - 1])) {
          e.active[row - 1] = 1;
          e.hasWork = true;
        }
        if (x + 1 < w && this.isLooseDeposit(e.cells[row + 1])) {
          e.active[row + 1] = 1;
          e.hasWork = true;
        }
      }
    }
    rebuild() {
      this.dirty = true;
      this.moving = false;
      this.bodies = [];
      this.liquidTick.fill(0);
      this.shiftTick.fill(0);
      this.shift.fill(0);
      this.counts.fill(0);
      for (const id of this.e.cells) if (this.motion[id] === LIQUID) this.counts[id]++;
      this.refreshDensity();
    }
    refreshDensity() {
      let max = 0;
      for (let id = 1; id < this.counts.length; id++)
        if (this.counts[id]) max = Math.max(max, this.e.materialProperties[id].density);
      if (max !== this.maxLiquidDensity) this.dirty = true;
      this.maxLiquidDensity = max;
    }
    changed(i, old, id) {
      if (this.family[old] || this.family[id]) this.dirty = true;
      if(i>=this.e.width&&old!==id&&(this.motion[old]===1||this.motion[id]===1)&&
         this.family[this.materialAt(i-this.e.width)])this.dirty=true;
      if (old === id) return;
      if (this.isLooseDeposit(old) || this.family[old] || this.e.materialProperties[old].surfaceRun > 1) this.wakeSoilFan(i);
      const wasLiquid = this.motion[old] === LIQUID,
        nowLiquid = this.motion[id] === LIQUID;
      if (wasLiquid) this.counts[old]--;
      if (nowLiquid) this.counts[id]++;
      if ((wasLiquid && !this.counts[old]) || (nowLiquid && this.counts[id] === 1)) this.refreshDensity();
    }
    exchanged(from, to, oldFrom, oldTo) {
      if(!this.moving&&!this.dirty&&(this.motion[oldFrom]===1||this.motion[oldTo]===1)){
        const w=this.e.width;
        if((from>=w&&this.family[this.materialAt(from-w)])||(to>=w&&this.family[this.materialAt(to-w)]))this.dirty=true;
      }
      if (!this.moving && (this.family[oldFrom] || this.family[oldTo])) this.dirty = true;
      if (this.isLooseDeposit(oldFrom) || this.family[oldFrom] || this.e.materialProperties[oldFrom].surfaceRun > 1) this.wakeSoilFan(from);
      if (this.isLooseDeposit(oldTo) || this.family[oldTo] || this.e.materialProperties[oldTo].surfaceRun > 1) this.wakeSoilFan(to);
    }
    materialAt(i) {
      const e = this.e,
        id = e.cells[i];
      if (id && e.foliage?.layers.size) {
        const leaf = e.foliage.at(i);
        if (leaf && this.family[leaf.id]) return leaf.id;
      }
      return id;
    }
    neighbors(i, family, visit) {
      const e = this.e,
        w = e.width,
        x = i % w,
        top = i - w,
        below = i + w;
      if (x > 0) visit(i - 1);
      if (x < w - 1) visit(i + 1);
      if (top >= 0) visit(top);
      if (below < e.cells.length) visit(below);
      if (family !== TIMBER) return;
      // Diagonal twigs in pixel trees carry their canopy back to the trunk.
      if (top >= 0) {
        if (x > 0) visit(top - 1);
        if (x < w - 1) visit(top + 1);
      }
      if (below < e.cells.length) {
        if (x > 0) visit(below - 1);
        if (x < w - 1) visit(below + 1);
      }
    }
    compressionMap() {
      // Load can pass upward from a footing, or across a formed horizontal
      // piece between bearing points. A ceiling cannot hang another object
      // below it; a side contact never creates a vertical bearing.
      const e=this.e,w=e.width,n=e.cells.length;
      const held=this.compression||(this.compression=new Uint8Array(n));
      held.fill(0);
      for(let y=e.height-1;y>=0;y--){
        const start=y*w,end=start+w;
        for(let i=start;i<end;){
          const family=this.family[this.materialAt(i)];
          if(!family){
            // A grain transmits a bearing only if the column beneath it can
            // do so. A single floating seed is not a foundation for a slab.
            if(this.motion[e.cells[i]]===1 && (i+w>=n || held[i+w]))held[i]=1;
            i++;continue;
          }
          let j=i+1;
          while(j<end&&this.family[this.materialAt(j)]===family)j++;
          if(family===250){held.fill(1,i,j);i=j;continue;}
          let first=-1,last=-1,feet=0;
          for(let at=i;at<j;at++){
            const below=at+w;
            if(below>=n||held[below]){
              if(first<0)first=at;
              last=at;feet++;
            }
          }
          if(first>=0){
            const middle=(i+j-1)/2;
            const balanced=first>i && last<j-1 && feet>=Math.min(3,j-i) && first<=middle && last>=middle;
            held.fill(1,balanced?i:first,balanced?j:last+1);
          }
          i=j;
        }
      }
      return held;
    }
    register(label,f,members) {
      const e=this.e,w=e.width,n=e.cells.length,labels=this.labels;
      let mass=0,onFloor=false;
      for(const i of members){mass+=e.materialProperties[this.materialAt(i)].density;onFloor ||=i>=n-w;}
      if(onFloor&&mass>=members.length*this.maxLiquidDensity)return;
      members.sort((a,b)=>a-b);
      const top=[],bottom=[],edge=[];
      for(const i of members){
        const x=i%w,up=labels[i-w]!==label,down=labels[i+w]!==label;
        if(up)top.push(i);
        if(down)bottom.push(i);
        if(up||down||!x||x===w-1||labels[i-1]!==label||labels[i+1]!==label)edge.push(i);
      }
      const body={label,f,mass,members,top,bottom,edge,rho:mass/members.length};
      this.bodies.push(body);this.byLabel.set(label,body);
    }
    components() {
      const e=this.e,n=e.cells.length,labels=this.labels,queue=this.queue,held=this.compressionMap();
      this.dirty=false;this.bodies=[];this.byLabel=new Map();labels.fill(0);
      let number=0;
      for(let start=0;start<n;start++){
        const f=this.family[this.materialAt(start)];
        if(!f||labels[start])continue;
        const label=++number;let tail=1,supported=0,crown=0,root=false,grownRoot=false;
        queue[0]=start;labels[start]=label;
        const include=j=>{if(!labels[j]&&this.family[this.materialAt(j)]===f){labels[j]=label;queue[tail++]=j;}};
        for(let head=0;head<tail;head++){
          const i=queue[head],id=this.materialAt(i);
          if(held[i]){
            supported++;
            if([5,107,128,158,166].includes(id))root=true;
            if(e.plantKind[i]&&e.growthAge[i])grownRoot=true;
          }
          if(f===TIMBER&&window.MatterFoliage.isLeaf(id))crown++;
          this.neighbors(i,f,include);
        }
        if(f===250)continue;
        const members=Array.from(queue.subarray(0,tail));
        // A rooted tree carries its living crown through its trunk. Empty
        // timber, loose fibres and fabricated panels are not living branches.
        if(f===TIMBER && supported<tail && ((root&&crown>=6)||grownRoot)){
          // Transfer trunk support into living tissue, not every player-built
          // wooden object that happens to touch the outside of this tree.
          let alive=0;
          for(const i of members)if(held[i])queue[alive++]=i;
          const connect=j=>{
            if(labels[j]!==label||held[j])return;
            const layer=e.foliage?.at(j),id=layer?.id??e.cells[j];
            const native=(layer?.created??e.created[j])===0;
            const grown=(layer?.plantKind??e.plantKind[j])||(layer?.growthAge??e.growthAge[j]);
            if(native||grown||window.MatterFoliage.isLeaf(id)||window.MatterBotany.isLivingWood(e,j)){
              held[j]=1;queue[alive++]=j;
            }
          };
          for(let head=0;head<alive;head++)this.neighbors(queue[head],f,connect);
          supported=alive;
        }
        if(!supported||supported===tail){
          this.register(label,f,members);
          continue;
        }
        // Partition an overhang from the part supported below. Each piece
        // keeps its shape as it falls and is re-evaluated when it meets a bed.
        for(const seed of members){
          if(labels[seed]!==label)continue;
          const part=++number,kind=held[seed];let count=1;
          queue[0]=seed;labels[seed]=part;
          const add=j=>{if(labels[j]===label&&held[j]===kind){labels[j]=part;queue[count++]=j;}};
          for(let head=0;head<count;head++)this.neighbors(queue[head],f,add);
          this.register(part,f,Array.from(queue.subarray(0,count)));
        }
      }
    }
    liquid(i) {
      const e = this.e,
        seen = this.liquidTick,
        w = e.width,
        n = e.cells.length;
      if (seen[i] === e.tick) return this.lakes[this.liquidLabels[i]];
      const id = e.cells[i],
        index = this.lakes.length,
        q = this.queue;
      let tail = 1,
        minX = w,
        maxX = 0,
        highest = e.height,
        most = 0,
        surface = e.height;
      const levels = new Uint32Array(e.height);
      const include = (j) => {
        if (j < 0 || j >= n || e.cells[j] !== id || seen[j] === e.tick) return;
        seen[j] = e.tick;
        this.liquidLabels[j] = index;
        q[tail++] = j;
      };
      q[0] = i;
      seen[i] = e.tick;
      this.liquidLabels[i] = index;
      for (let head = 0; head < tail; head++) {
        const at = q[head],
          x = at % w,
          y = Math.floor(at / w),
          top = at - w;
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        highest = Math.min(highest, y);
        if (
          top < 0 ||
          !e.cells[top] ||
          this.motion[e.cells[top]] === GAS ||
          (this.motion[e.cells[top]] === LIQUID && e.cells[top] !== id)
        ) {
          const score = ++levels[y];
          if (score > most || (score === most && y < surface)) {
            most = score;
            surface = y;
          }
        }
        if (x > 0) include(at - 1);
        if (x < w - 1) include(at + 1);
        include(top);
        include(at + w);
      }
      const lake = {
        id,
        y: most ? surface : highest,
        minX,
        maxX,
        volume: tail,
        rho: e.materialProperties[id].density,
      };
      this.lakes.push(lake);
      return lake;
    }
    liquidUnderGrains(j, body) {
      const e = this.e,
        id = e.cells[j],
        w = e.width,
        grain = e.materialProperties[id].density,
        effectiveDensity = (body.mass + (body.load || 0)) / body.members.length;
      if (this.motion[id] !== 1 || grain >= effectiveDensity) return -1;
      // A thin mat supported by liquid transmits its limited buoyancy; sand on
      // a bed remains a genuine bearing surface. Do not exchange with dry soil.
      for (let next = j + w, depth = 0; next < e.cells.length && depth < 8; next += w, depth++) {
        const type = e.cells[next],
          phase = this.motion[type],
          rho = e.materialProperties[type].density;
        if (phase === LIQUID) return rho > grain && effectiveDensity > rho ? next : -1;
        if (phase !== 1 || rho > grain) break;
      }
      return -1;
    }
    yieldGrains(j, body, exchange) {
      const e = this.e,
        w = e.width,
        liquid = this.liquidUnderGrains(j, body);
      if (liquid < 0) return;
      const last = liquid - w,
        x = last % w;
      let target = liquid;
      // Grain displacement is local even beneath a tall slab: slide out at
      // its edge or push down one row. A particle never teleports up through
      // the entire thickness of the falling rock.
      const side = (x + e.tick) % 2 ? 1 : -1;
      for (const dx of [side, -side]) {
        if (x + dx < 0 || x + dx >= w) continue;
        if (e.cells[last + dx] === e.cells[liquid] && !this.owns(body, this.labels[last + dx - w])) {
          target = last + dx;
          break;
        }
        if (e.cells[liquid + dx] === e.cells[liquid]) {
          target = liquid + dx;
          break;
        }
      }
      exchange(last, target);
      for (let i = last - w; i >= j; i -= w) exchange(i, i + w);
    }
    owns(body, label) {
      return body.parts ? body.ids.has(label) : body.label === label;
    }
    shiftAt(originalIndex) {
      return this.shiftTick[originalIndex] === this.e.tick ? this.shift[originalIndex] : 0;
    }
    deckLoad(body) {
      const e = this.e,
        w = e.width;
      body.cargo = new Set();
      const cargo = (id) => this.isLooseDeposit(id) || this.motion[id] === LIQUID;
      const toes = body.top.filter((i) => i >= w && cargo(e.cells[i - w]));
      if (!toes.length) return 0;
      // The surrounding reservoir supports a hull from below. A separate
      // puddle of dense slurry resting above it presses on the deck, even if
      // the entire raft is underwater. Ambient reservoir water is not cargo.
      const lakes = new Set();
      const wet = (i) => {
        if (i >= 0 && i < e.cells.length && this.motion[e.cells[i]] === LIQUID) lakes.add(this.liquid(i));
      };
      for (const i of body.bottom) {
        wet(i + w);
        const x = i % w;
        if (x > 0 && !this.owns(body, this.labels[i - 1])) wet(i - 1);
        if (x + 1 < w && !this.owns(body, this.labels[i + 1])) wet(i + 1);
      }
      let total = 0;
      const reservoirPhases = new Set([...lakes].map((l) => l.id));
      for (const i of toes) {
        const x = i % w;
        for (let at = i - w; at >= 0 && cargo(e.cells[at]); at -= w) {
          // Redistributing reservoir water across the upper edge is ordinary
          // hydrostatic flow. Only a different liquid phase is deck cargo.
          if (this.motion[e.cells[at]] === LIQUID && reservoirPhases.has(e.cells[at])) break;
          const y = Math.floor(at / w);
          let displaced = 0;
          for (const lake of lakes)
            if (y >= lake.y && x >= lake.minX && x <= lake.maxX) displaced = Math.max(displaced, lake.rho);
          total += Math.max(0, e.materialProperties[e.cells[at]].density - displaced);
          body.cargo.add(at);
        }
      }
      return total;
    }
    loadedBodies() {
      const e = this.e,
        w = e.width,
        n = e.cells.length,
        parts = this.bodies;
      for (const body of parts) {
        body.load = this.deckLoad(body);
        body.moved = 0;
        body.buoyHere = undefined;
      }
      for (const foot of e.externalLoads || []) {
        if (
          !Number.isInteger(foot.x) ||
          !Number.isInteger(foot.y) ||
          !Number.isFinite(foot.mass) ||
          foot.mass <= 0 ||
          foot.x < 0 ||
          foot.x >= w ||
          foot.y < 0 ||
          foot.y >= e.height
        )
          continue;
        let i = foot.y * w + foot.x;
        // Grains resting directly on a deck can transmit a foot load.
        while (i < n && this.motion[e.cells[i]] === 1) i += w;
        const bearing = this.byLabel.get(this.labels[i]);
        if (bearing) bearing.load += foot.mass;
      }
      const edges = [],
        fixed = new Set();
      for (const upper of parts) {
        const contacts = new Set();
        for (const i of upper.bottom) {
          const j = i + w;
          if (j >= n) {
            fixed.add(upper);
            break;
          }
          const lower = this.byLabel.get(this.labels[j]);
          if (lower && lower !== upper) contacts.add(lower);
          else if (
            (this.labels[j] && !lower) ||
            (this.motion[e.cells[j]] === 1 && this.liquidUnderGrains(j, upper) < 0)
          ) {
            fixed.add(upper);
            break;
          }
        }
        if (!fixed.has(upper)) for (const lower of contacts) edges.push([upper, lower]);
      }
      if (!edges.length) return parts;
      // Point contacts share one displacement while the overlying body presses
      // down. Reconstructing these sets each tick lets objects lift off again.
      // Each solid and each external foot load is added exactly once, even when
      // a beam spans two rafts or multiple stacked objects form a load path.
      const parent = new Map(),
        groups = new Map();
      const root = (part) => {
        let r = part;
        while (parent.has(r)) r = parent.get(r);
        if (r !== part) parent.set(part, r);
        return r;
      };
      const group = (r) => {
        if (!groups.has(r))
          groups.set(r, {
            parts: [r],
            mass: r.mass,
            load: r.load,
            area: r.members.length,
            grounded: fixed.has(r),
          });
        return groups.get(r);
      };
      const pressing = (g) => {
        if (g.mass + g.load > this.maxLiquidDensity * g.area) return true;
        let displaced = 0;
        for (const part of g.parts) {
          if (part.buoyHere === undefined) part.buoyHere = this.buoyancy(part)[1];
          displaced += part.buoyHere;
        }
        return g.mass + g.load > displaced + 0.001;
      };
      let joined;
      do {
        joined = false;
        for (const [a, b] of edges) {
          const above = root(a),
            below = root(b);
          if (above === below) continue;
          const top = group(above),
            base = group(below);
          // An actual pier already carries this span. A second floating object
          // touching its underside is free to descend away from the span.
          if (top.grounded || !pressing(top)) continue;
          parent.set(above, below);
          for (const p of top.parts) base.parts.push(p);
          base.mass += top.mass;
          base.load += top.load;
          base.area += top.area;
          groups.delete(above);
          joined = true;
        }
      } while (joined);
      const result = [];
      for (const piece of parts) {
        if (root(piece) !== piece) continue;
        const g = groups.get(piece);
        if (!g || g.parts.length === 1) {
          result.push(piece);
          continue;
        }
        const ids = new Set(g.parts.map((p) => p.label));
        const members = g.parts.flatMap((p) => p.members).sort((a, b) => a - b);
        result.push({
          parts: g.parts,
          ids,
          members,
          mass: g.mass,
          load: g.load,
          rho: (g.mass + g.load) / members.length,
          cargo: new Set(g.parts.flatMap((p) => [...p.cargo])),
          edge: g.parts.flatMap((p) => p.edge),
          top: g.parts.flatMap((p) => p.top).filter((i) => !ids.has(this.labels[i - w])),
          bottom: g.parts.flatMap((p) => p.bottom).filter((i) => !ids.has(this.labels[i + w])),
        });
      }
      return result;
    }
    buoyancy(body) {
      const e = this.e,
        w = e.width,
        n = e.cells.length,
        levels = new Set();
      const contact = (j) => {
        if (j >= 0 && j < n && this.motion[e.cells[j]] === LIQUID) levels.add(this.liquid(j));
      };
      for (const i of body.edge) {
        const x = i % w,
          below = i + w,
          above = i - w;
        if (x > 0) contact(i - 1);
        if (x < w - 1) contact(i + 1);
        // A disconnected puddle sitting on the upper deck cannot supply lift.
        // Submerged hulls still reach the surrounding liquid on their sides
        // and underside, including when fully covered.
        contact(below);
      }
      if (!levels.size) return [0, 0, 0];
      const layers = [...levels].sort((a, b) => b.y - a.y || b.rho - a.rho);
      const weights = [0, 0, 0];
      for (let offset = -1; offset <= 1; offset++) {
        const volumes = new Array(layers.length).fill(0);
        for (const i of body.members) {
          const x = i % w,
            y = Math.floor(i / w) + offset;
          for (let j = 0; j < layers.length; j++) {
            const lake = layers[j];
            if (y >= lake.y && x >= lake.minX && x <= lake.maxX) {
              volumes[j]++;
              break;
            }
          }
        }
        for (let j = 0; j < layers.length; j++)
          weights[offset + 1] += layers[j].rho * Math.min(layers[j].volume, volumes[j]);
      }
      return weights;
    }
    inspect(body) {
      const e = this.e,
        labels = this.labels,
        w = e.width,
        n = e.cells.length;
      let down = true,
        up = true;
      const blocks = (j, downward) => {
        if (!downward && body.cargo?.has(j)) {
          do {
            j -= w;
          } while (j >= 0 && body.cargo.has(j));
        }
        if (j < 0 || j >= n) return true;
        if (this.owns(body, labels[j]) || !e.cells[j]) return false;
        const state = this.motion[this.materialAt(j)];
        return (
          state !== LIQUID &&
          state !== GAS &&
          !(downward && state === 1 && this.liquidUnderGrains(j, body) >= 0)
        );
      };
      for (const i of body.bottom)
        if (blocks(i + w, true)) {
          down = false;
          break;
        }
      // A body denser than every liquid in this world cannot rise. Its
      // footprint alone suffices to decide whether it must drop a cell.
      if ((body.mass + body.load) / body.members.length > this.maxLiquidDensity + 0.001) return down ? 1 : 0;
      for (const i of body.top)
        if (blocks(i - w, false)) {
          up = false;
          break;
        }
      if (!down && !up) return 0;
      const weights = this.buoyancy(body);
      const [, here, lower] = weights;
      // Choose the shallower of the two discrete straddling waterlines.
      // An entirely submerged body still rises when both positions displace
      // equal volume. A denser block always continues to the bed.
      if (here > body.mass + body.load + 0.001 && up) return -1;
      if (down && here < body.mass + body.load - 0.001 && lower <= body.mass + body.load + 0.001) return 1;
      return 0;
    }
    releaseBed(body) {
      const e=this.e,w=e.width,n=e.cells.length,faces=new Set(),contacts=[];
      for(const i of body.bottom){
        const j=i+w;
        if(j>=n)return;
        if(this.owns(body,this.labels[j]))continue;
        faces.add(j);
        const id=e.cells[j],p=e.materialProperties[id];
        if(!id||p.transport==='gas'||p.transport==='liquid')continue;
        if(!p.bearingStrength)return;
        contacts.push(j);
      }
      if(!contacts.length)return;
      const pressure=(body.mass+body.load)/contacts.length;
      for(const start of contacts){
        const id=e.cells[start],strength=e.materialProperties[id].bearingStrength;
        if(!strength||pressure<=strength)continue;
        // Expel loose grains along a connected path to an actual free shoulder.
        // Previously cleared leading cells must stay clear for the upcoming translation.
        const queue=[start],parents=new Map([[start,-1]]);
        const limit=Math.min(42,Math.max(2,Math.ceil(pressure/strength)*2));
        const x=start%w,y=Math.floor(start/w);
        let exit=-1;
        for(let k=0;k<queue.length && exit<0;k++){
          const at=queue[k];
          for(const dir of ((e.tick+x)&1?[0,1,3,2]:[1,0,3,2])){
            const j=e.neighbor(at,dir);
            if(j<0||parents.has(j)||this.owns(body,this.labels[j])||body.cargo?.has(j)||e.occupiedSurface?.[j])continue;
            const dy=Math.floor(j/w)-y;
            if(Math.abs(j%w-x)>limit || dy < -2 || dy>Math.min(5,limit))continue;
            const cell=e.cells[j],phase=this.motion[cell];
            // A long chain may borrow an air vacancy. A water parcel may only
            // trade places with its touching grain, never cross a whole snow bank.
            if((!cell||phase===GAS||(phase===LIQUID && at===start)) && !faces.has(j)){
              parents.set(j,at);exit=j;break;
            }
            if(cell===id){parents.set(j,at);queue.push(j);}
          }
        }
        for(let j=exit;j>=0 && parents.get(j)>=0;){const prior=parents.get(j);e.swap(prior,j);j=prior;}
      }
    }
    translate(body, dir) {
      const e = this.e,
        members = body.members,
        w = e.width,
        delta = dir * w;
      const carried = body.cargo?.size
        ? [...new Set([...members, ...body.cargo])].sort((a, b) => a - b)
        : members;
      const grainMoves=[];
      const preview=(a,b)=>{
        grainMoves.push([a,b]);const type=e.cells[a];e.cells[a]=e.cells[b];e.cells[b]=type;
      };
      let wet,plan;
      try {
        if(dir>0)for(const i of body.bottom){
          const j=i+w;
          if(this.motion[e.cells[j]]===1)this.yieldGrains(j,body,preview);
        }
        wet=carried.some(i=>this.motion[e.cells[i+delta]]===LIQUID);
        // A grain shifted to make room for the leading face has already
        // moved this tick. Route the subsequent liquid displacement around it.
        let compressed=null;
        if(wet&&grainMoves.length){
          compressed=new Set();
          for(const pair of grainMoves)for(const i of pair)if(this.motion[e.cells[i]]===1)compressed.add(i);
        }
        plan=wet?this.displacement.prepare(carried,body,dir,compressed):null;
      }finally{
        for(let j=grainMoves.length-1;j>=0;j--){
          const [a,b]=grainMoves[j],type=e.cells[a];e.cells[a]=e.cells[b];e.cells[b]=type;
        }
      }
      if(wet&&!plan){
        if(grainMoves.length){this.liquidTick.fill(0);this.lakes=[];}
        return false;
      }
      if(wet && dir>0)for(const i of body.bottom)if(window.MatterSim.isAqueousWater(e.cells[i+w]))e.fluids.impact(i+w,i);
      for(const [a,b] of grainMoves)e.swap(a,b);
      for (const i of members) this.labels[i] = 0;
      this.moving = true;
      try {
        if(plan)this.displacement.clearFront(plan);
        // Moving the leading face first sends the displaced particle to the
        // trailing face of its vertical run. e.swap transports every field.
        const move = (i) => {
          if(plan&&this.displacement.putBack(plan,i,i+delta))return;
          if (body.cargo?.has(i) || !e.foliage?.moveLeaf(i, i + delta)) e.swap(i, i + delta);
        };
        if (dir > 0) {
          for (let k = carried.length - 1; k >= 0; k--) move(carried[k]);
        } else {
          for (let k = 0; k < carried.length; k++) move(carried[k]);
        }
      } finally {
        this.moving = false;
      }
      if(plan)this.displacement.finish(plan);
      const pieces = body.parts || [body];
      for (const part of pieces) {
        if (part.cargo.size) {
          for (const i of part.cargo) {
            const original = i - part.moved * w;
            this.shiftTick[original] = e.tick;
            this.shift[original] = part.moved + dir;
          }
          part.cargo = new Set([...part.cargo].map((i) => i + delta));
        }
        for (let k = 0; k < part.members.length; k++) {
          const original = part.members[k] - part.moved * w;
          this.shiftTick[original] = e.tick;
          this.shift[original] = part.moved + dir;
          part.members[k] += delta;
          this.labels[part.members[k]] = part.label;
        }
        part.moved += dir;
        for (const face of [part.bottom, part.top, part.edge])
          for (let k = 0; k < face.length; k++) face[k] += delta;
      }
      if (body.parts) {
        body.cargo = new Set(body.parts.flatMap((p) => [...p.cargo]));
        for (const array of [body.members, body.bottom, body.top, body.edge])
          for (let k = 0; k < array.length; k++) array[k] += delta;
      }
      for (const part of pieces) {
        const join = (j) => {
          if (this.labels[j] !== part.label && this.family[this.materialAt(j)] === part.f) this.dirty = true;
        };
        for (const i of part.edge) this.neighbors(i, part.f, join);
        if(dir>0&&!this.dirty&&part.bottom.some(i=>{
          const j=i+w;
          return j>=e.cells.length||this.family[this.materialAt(j)]||this.motion[e.cells[j]]===1;
        }))this.dirty=true;
      }
      return true;
    }
    step() {
      const e = this.e,
        g = e.rules.gravity;
      if (!g || (g === 0.5 && e.tick % 2)) return;
      if (this.dirty) this.components();
      if (!this.bodies.length) return;
      this.lakes = [];
      // In a stack the lower body gets the first opportunity to vacate its spot.
      // Ordering by the grid itself keeps a restored branch deterministic.
      const moving = this.loadedBodies();
      moving.sort((a, b) => b.members.at(-1) - a.members.at(-1));
      for (const body of moving) {
        this.releaseBed(body);
        const dir = this.inspect(body);
        if (!dir) continue;
        const moved=this.translate(body, dir);
        if (moved && g === 2 && !this.dirty && this.inspect(body) === dir) this.translate(body, dir);
      }
    }
  }
  window.MatterSupport = { Solver };
})();
