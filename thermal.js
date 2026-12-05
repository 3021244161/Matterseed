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
    room = 20,
    oilFuel = 48;
  const worlds = new WeakMap();
  const property = (e, i) => e.materialProperties[e.cells[i]];
  const metal = (id) => id === METAL || id === IRON || id === COPPER;
  const liquidWater = (id) => id === WATER || id === SPRING || id === BRINE || id === 146;
  const flameContact = (id) => id === AIR || id === FIRE || id === SMOKE;
  const admitsAir = id => flameContact(id) || window.MatterFoliage.isLeaf(id);
  function invalidateAir(e) {
    const s=worlds.get(e);
    if (s?.air) s.airDirty=true;
  }
  const outsideAir = -2, noAir = -1;
  function airSource(e,i) {
    if (i < e.width) return outsideAir;
    const s=worlds.get(e);
    if (!s.air) {
      s.air=new window.MatterRespiration.Respiration(e,(world,j)=>admitsAir(world.cells[j]));
      s.airDirty=false;
    } else if ((!s.heatPass && s.airDirty) || s.airTick!==e.tick) {
      s.air.begin();
      s.airDirty=false;
    }
    s.airTick=e.tick;
    let pocket = noAir;
    for(let dir=0;dir<4;dir++){
      const n=e.neighbor(i,dir);
      if(n<0 || !admitsAir(e.cells[n]))continue;
      if(s.air.region(n).open)return outsideAir;
      if(pocket===noAir && e.cells[n]===AIR)pocket=n;
      if(pocket===noAir && flameContact(e.cells[n])){
        for(let d=0;d<4;d++){
          const j=e.neighbor(n,d);
          if(j>=0 && j!==i && e.cells[j]===AIR){pocket=j;break;}
        }
      }
    }
    return pocket;
  }
  const fuelAir = (e,i) => airSource(e,i)!==noAir;
  const vented = (e,i) => airSource(e,i)===outsideAir;
  function spendFuelAir(e,i) {
    const source=airSource(e,i);
    if(source>=0){
      // In an enclosed pocket the existing gas is consumed locally. Its
      // replacement is exhaust, so a flame cannot manufacture its next breath.
      const temperature=e.temperature[source];
      change(e,source,SMOKE,temperature);
    }
    return source!==noAir;
  }
  function stopBurning(e,i) {
    // On unlit wood the particle's state byte holds its remaining burn time.
    // It already travels with the log and is included in saves and undo.
    if (property(e,i).woody && e.burning[i]) e.life[i]=e.burning[i];
    e.burning[i]=0;
    e.lightDirty[i%e.width]=1;
    e.frameDirty=true;
  }
  function canBurn(e,i,temp,lit) {
    const p=property(e,i), id=e.cells[i];
    // Once lit, fuel can sustain a cooler flame and tolerate a wetter surface
    // than at ignition. Surface air is required throughout a wood burn.
    if (!p.flammability || temp < (lit ? 90 : p.ignitionPoint) || e.moisture[i] > (lit ? 65 : 12)) return false;
    if (p.woody) return fuelAir(e,i);
    if (id===OIL) return adjacent(e,i,flameContact);
    return lit || adjacent(e,i,(kind,n)=>flameContact(kind) || e.burning[n]>0);
  }
  function checkAirAt(e,s,i) {
    const id=e.cells[i];
    if (e.burning[i] && property(e,i).woody) {
      s.sawFlame=true;
      if (!canBurn(e,i,e.temperature[i],true)) stopBurning(e,i);
    } else if (id===EMBER) {
      s.sawFlame=true;
      if (!fuelAir(e,i)) change(e,i,e.emberResidue(i),e.temperature[i]);
    } else if (id===FIRE) {
      s.sawFlame=true;
      if (adjacent(e,i,liquidWater) && !fuelAir(e,i)) change(e,i,SMOKE,e.temperature[i]);
    }
  }
  function beginAirPass(e,s) {
    if(s.air && (s.airDirty || s.airTick!==e.tick))s.air.begin();
    s.airTick=e.tick;s.airDirty=false;s.heatPass=true;
  }
  function afterTransport(e) {
    const s=worlds.get(e);
    if(!s.sawFlame || !s.airDirty)return;
    // A moving log or the water around it may have closed the last air
    // passage after the heat calculation. Resolve the state for this frame.
    beginAirPass(e,s);
    for(let tileId=0;tileId<s.queued.length;tileId++)
      if(s.queued[tileId])onTile(e,s,tileId,i=>checkAirAt(e,s,i));
    s.heatPass=false;
  }
  // The reserve is stored in the existing per-particle life byte while frozen.
  // Dense glacier ice needs more input than a snowflake or partly melted slush.
  const latent = { 10: 198, 17: 48, 143: 32, 144: 45, 147: 86, 148: 18, 149: 222 };
  const frozen = (id) => latent[id] !== undefined;
  const source = (id) => id === FIRE || id === EMBER;
  const targetAt = (e, s, i) => (s.ambient !== room && i <= s.sky[i % e.width] ? s.ambient : room);
  const live = (e, s, i) =>
    e.burning[i] ||
    frozen(e.cells[i]) ||
    source(e.cells[i]) ||
    e.cells[i] === STEAM ||
    e.cells[i] === LAVA ||
    e.cells[i] === MOLTEN ||
    e.temperature[i] !== targetAt(e, s, i);
  const openAir = (e, i) => !e.cells[i] || e.materialProperties[e.cells[i]].transport === 'gas';
  function skyLimit(e, x) {
    let i = x;
    while (i + e.width < e.cells.length && openAir(e, i)) i += e.width;
    return i;
  }
  function syncClimate(e, s) {
    const target = e.rules?.ambientTemperature ?? room,
      changed = target !== s.ambient;
    if (!changed && !s.skyChanges) return;
    s.ambient = target;
    for (let x = 0; x < e.width; x++) {
      if (!changed && !s.skyDirty[x]) continue;
      const old = s.sky[x],
        next = skyLimit(e, x);
      s.skyDirty[x] = 0;
      s.sky[x] = next;
      if (changed || (old !== next && s.ambient !== room)) {
        const first = changed ? x : Math.min(old, next);
        for (let i = first; i <= Math.max(next, old); i += e.width) if (live(e, s, i)) mark(e, s, i);
      }
    }
    s.skyChanges = 0;
  }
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
      ambient: e.rules?.ambientTemperature ?? room,
      sky: new Int32Array(e.width),
      skyDirty: new Uint8Array(e.width),
      skyChanges: 0,
    };
    worlds.set(e, state);
    for (let x = 0; x < e.width; x++) state.sky[x] = skyLimit(e, x);
    for (let i = 0; i < e.cells.length; i++) if (live(e, state, i)) mark(e, state, i);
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
    if (!s) return;
    const x = i % e.width,
      roof = s.sky[x];
    if (!s.skyDirty[x] && ((i === roof && openAir(e, i)) || (i < roof && !openAir(e, i)))) {
      s.skyDirty[x] = 1;
      s.skyChanges++;
    }
    if (live(e, s, i)) mark(e, s, i);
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
    e.recordTransition(i,id);
    e.write(i, id);
    e.temperature[i] = Math.round(temp);
    if (discovery) e.unlock(discovery);
    touch(e, i);
  }
  // Two otherwise unused life-byte values retain the origin of generic/copper
  // melt. Neither overlaps the 0..150 latent-heat progress of molten iron.
  const otherMetal = (e,i) => e.life[i]===254?METAL:e.life[i]===255?COPPER:null;
  function ironPhase(e,i,id,t,p) {
    const origin=id===MOLTEN?otherMetal(e,i):null;
    if(origin){
      if(t<570)change(e,i,origin,t);
      else e.temperature[i]=t;
      return;
    }
    const point=p.fusionTemperature, reserve=p.fusionReserve;
    const progress=Math.min(reserve, e.life[i]);
    // Express sensible heat and latent heat in a common per-cell unit.
    // A reversal on the plateau first undoes the partial phase change.
    const energy=(t-point)+(id===IRON?progress:reserve-progress);
    if(energy<=0){
      if(id===MOLTEN){e.temperature[i]=point;change(e,i,IRON,point+energy,'cast');}
      else {e.temperature[i]=point+energy;e.life[i]=0;}
    }else if(energy>=reserve){
      if(id===IRON){e.temperature[i]=point;change(e,i,MOLTEN,point+energy-reserve,'iron-remelt');}
      else {e.temperature[i]=point+energy-reserve;e.life[i]=0;}
    }else{
      e.temperature[i]=point;
      e.life[i]=id===IRON?energy:reserve-energy;
    }
  }
  function ironState(e,i){
    const id=e.cells[i],t=e.temperature[i],p=e.materialProperties[id];
    if(id!==IRON&&id!==MOLTEN || id===MOLTEN&&otherMetal(e,i))return null;
    const percent=Math.round(100*Math.min(e.life[i],p.fusionReserve)/p.fusionReserve);
    if(t===p.fusionTemperature&&percent)return id===IRON?'熔化吸热 '+percent+'%':'凝固放热 '+percent+'%';
    if(id===MOLTEN)return '铁水';
    return t>=1050?'炽热固态铁':t>=500?'红热固态铁':t>70?'预热中的铁':'固态铁';
  }
  const ironEmission=t=>t<500?0:Math.min(96,8+6*Math.floor((t-500)/80));
  const ironStops=[[460,138,85,69],[690,184,54,34],[940,242,95,38],
    [1210,255,152,58],[1538,255,205,112],[1850,255,239,181]];
  const ironRamp=new Uint32Array(2801);
  for(let t=460,k=1;t<ironRamp.length;t++){
    while(k<ironStops.length-1 && t>ironStops[k][0])k++;
    const a=ironStops[k-1],b=ironStops[k],f=Math.min(1,(t-a[0])/(b[0]-a[0]));
    const r=Math.round(a[1]+f*(b[1]-a[1])),g=Math.round(a[2]+f*(b[2]-a[2])),blue=Math.round(a[3]+f*(b[3]-a[3]));
    ironRamp[t]=(r|g<<8|blue<<16|255<<24)>>>0;
  }
  function ironColor(base,t){
    if(t<90)return base;
    let r=base&255,g=(base>>>8)&255,b=(base>>>16)&255;
    const texture=Math.round((r-140)*Math.min(1,(t-90)/600)*.1);
    if(t<460){
      const f=(t-90)/370;
      r=Math.round(r+f*(138-r));g=Math.round(g+f*(85-g));b=Math.round(b+f*(69-b));
    }else{
      const rgb=ironRamp[Math.min(2800,t)];r=rgb&255;g=(rgb>>>8)&255;b=(rgb>>>16)&255;
    }
    return (Math.min(255,Math.max(0,r+texture))|Math.min(255,Math.max(0,g+texture))<<8|
      Math.min(255,Math.max(0,b+texture))<<16|255<<24)>>>0;
  }
  function flameOnIron(e,i){
    if(!adjacent(e,i,(id)=>id===AIR||id===FIRE||id===SMOKE||id===STEAM))return;
    const limit=e.materialProperties[FIRE].spawnTemperature,t=e.temperature[i];
    if(t>=limit)return;
    const delta=Math.max(1,Math.round((limit-t)*.16/Math.sqrt(property(e,i).heatCapacity)));
    phase(e,i,Math.min(limit,t+delta));touch(e,i);e.frameDirty=true;e.lightDirty[i%e.width]=1;
    emitAbove(e,i,FIRE);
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
    const meltable = frozen(id);
    if (meltable) {
      // Deterministic fractional rounding lets a long, modest heat flux melt
      // ice without warming every cell inside an insulated glacier for free.
      const heat = Math.max(-240, Math.min(2800, input));
      const frac = ((e.tick * 17 + i * 13) & 63) / 64;
      t = Math.floor(heat) + (frac < heat - Math.floor(heat) ? 1 : 0);
      if (heat > 0) {
        const energy = heat / 4;
        const gain = Math.floor(energy) + (frac < energy - Math.floor(energy) ? 1 : 0);
        if (t >= 90 || e.life[i] + gain >= latent[id]) {
          const conducted = adjacent(e, i, (kind, n) => metal(kind) && e.temperature[n] >= 26);
          change(e, i, WATER, Math.max(1, Math.min(38, t)), 'thaw');
          if (conducted) e.unlock('conduction');
          return;
        }
        e.life[i] = Math.min(255, e.life[i] + gain);
        t = 0;
      } else if (heat < 0 && e.life[i])
        e.life[i] = Math.max(0, e.life[i] - Math.max(1, Math.floor(-heat / 4)));
    }
    if (e.burning[i] && !p.woody) {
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
    if (!liquidWater(id) && !meltable && id !== STEAM && id !== CLOUD && id !== RAINCLOUD && id !== AIR)
      t = dry(e, i, t);
    e.temperature[i] = t;
    if (id === AIR) return;
    if(id===IRON||id===MOLTEN){ironPhase(e,i,id,t,p);return;}

    if (liquidWater(id) && t >= 100) {
      if (id === BRINE) {
        const above=e.neighbor(i,2);
        if(above>=0 && e.cells[above]===AIR)e.recordPhase('water-to-steam',i,BRINE);
        change(e, i, SALT, 93, 'saltpan');
        emitAbove(e, i, STEAM);
      } else change(e, i, STEAM, Math.max(110, Math.min(t, 180)), 'boil');
      return;
    }
    if (liquidWater(id) && t <= -1) {
      change(e, i, ICE, Math.min(-4, t), 'freeze');
      return;
    }
    if (id === STEAM && t <= 85) {
      const surface = adjacent(
        e,
        i,
        (kind, n) => e.materialProperties[kind].gravity && e.temperature[n] < 70,
      );
      change(e, i, surface ? WATER : CLOUD, Math.max(1, t), surface ? 'condense' : 'cloud');
      return;
    }
    if ((id === CLOUD || id === RAINCLOUD) && t >= 100) {
      change(e, i, STEAM, Math.max(105, t), 'boil');
      return;
    }
    if ((id === CLOUD || id === RAINCLOUD) && t <= -4) {
      change(e, i, SNOW, t, 'freeze');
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
      if(id===METAL||id===COPPER)e.life[i]=id===METAL?254:255;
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
      if (!canBurn(e,i,t,true)) stopBurning(e,i);
      return;
    }
    if (canBurn(e,i,t,false)) {
      e.burning[i] =
        id === OIL
          ? oilFuel
          : id === WOOD
            ? 90
            : id === COAL || id === CHARCOAL
              ? 108
              : Math.round(29 / p.flammability);
      if (p.woody && e.life[i]) {
        e.burning[i]=e.life[i];
        e.life[i]=0;
      }
      // The particle remains fuel until its reserve is exhausted.
      if (id === OIL) e.unlock('oilfire');
      if(p.woody){worlds.get(e).sawFlame=true;spendFuelAir(e,i);}
      e.recordPhase('ignition',i,id);
      emitAbove(e, i, FIRE);
    }
  }
  function consume(e, i) {
    const id = e.cells[i];
    if(property(e,i).woody && !spendFuelAir(e,i)){stopBurning(e,i);return;}
    if (--e.burning[i] === 0) {
      if (id === WOOD) change(e, i, EMBER, 510, 'char');
      else if (id === COAL || id === CHARCOAL) change(e, i, EMBER, 590, 'coalbed');
      else if (property(e,i).forestFuel) change(e,i,e.forestResidue() || SMOKE,145);
      else change(e, i, id === OIL ? SMOKE : ASH, id === OIL ? 112 : 145);
      return;
    }
    if ((e.tick + i) % 12 === 0) emitAbove(e, i, FIRE);
  }
  function exchange(e, s, i, n, t, a) {
    const neighborActive = live(e, s, n);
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
  // A brush edge is stepped: two exposed faces can look into the same gas
  // cell without sharing a solid face. Exchange heat across that open cell.
  // Energy comes from the burning parcel; the destination still has to dry
  // out, reach ignition temperature and have its own air supply.
  function radiateAcrossGas(e, s, i, t) {
    const sourceCapacity = property(e, i).heatCapacity;
    for (let d = 0; d < 4; d++) {
      const pore = e.neighbor(i, d);
      if (pore < 0 || !flameContact(e.cells[pore])) continue;
      for (let k = 0; k < 4; k++) {
        const target = e.neighbor(pore, k);
        if (target < 0 || target === i || e.burning[target]) continue;
        const fuel = property(e, target);
        if (!fuel.woody || e.temperature[target] >= t) continue;
        const energy = (t - e.temperature[target]) * 0.10;
        s.delta[i] -= energy / sourceCapacity;
        s.delta[target] += energy / fuel.heatCapacity;
        s.apply[tile(e, s, target)] = 1;
      }
    }
  }
  function step(e) {
    const s = worlds.get(e);
    if (!s) return;
    syncClimate(e, s);
    if (!s.count) return;
    const queue = s.queued;
    s.queued = s.pending;
    s.pending = queue;
    s.queued.fill(0);
    s.apply.set(queue);
    s.count = 0;
    s.sawFlame=false;
    beginAirPass(e,s);
    // Check the burning surface before assigning flame heat or consuming
    // fuel. Old saves can contain entire ignited solids without any air face.
    for(let tileId=0;tileId<queue.length;tileId++)
      if(queue[tileId])onTile(e,s,tileId,i=>checkAirAt(e,s,i));
    for (let tileId = 0; tileId < queue.length; tileId++)
      if (queue[tileId])
        onTile(e, s, tileId, (i) => {
          if (!live(e, s, i)) return;
          const t = flameTemperature(e, i),
            p = property(e, i);
          if (e.burning[i]) radiateAcrossGas(e, s, i, t);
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
          if (!flux && !live(e, s, i)) return;
          const id = e.cells[i],
            wasBurning = e.burning[i],
            base = flameTemperature(e, i);
          const ambient = targetAt(e, s, i),
            exposed = i <= s.sky[i % e.width];
          let temp = base + flux;
          if (frozen(id) && exposed) {
            // Open air supplies real energy for surface thaw. A deeply buried
            // layer receives heat through its neighbours instead.
            temp += ((ambient - temp) * 0.023) / Math.sqrt(property(e, i).heatCapacity);
          } else if (!source(id) && !wasBurning && !frozen(id) && (exposed || s.ambient === room)) {
            // Air vents heat faster than dense material; small residuals settle exactly.
            const p = property(e, i);
            const leak =
              id === AIR
                ? 0.078
                : exposed && s.ambient !== room
                  ? (0.047 * (1 - 0.55 * p.insulation)) / Math.sqrt(p.heatCapacity)
                  : id === STEAM
                    ? 0.0015
                    : 0.0009;
            const excess = temp - ambient;
            if (Math.abs(excess) > 0.5)
              temp -= Math.sign(excess) * Math.min(Math.abs(excess), Math.max(0.55, Math.abs(excess) * leak));
          }
          if (s.ambient !== room && !frozen(id)) {
            const whole = Math.floor(temp),
              part = temp - whole;
            temp = whole + Number(((e.tick * 17 + i * 13) & 63) < part * 64);
          }
          phase(e, i, temp);
          if (wasBurning && e.burning[i] && e.cells[i] === id) consume(e, i);
          if (Boolean(wasBurning) !== Boolean(e.burning[i]) ||
              ((id===IRON||id===MOLTEN)&&ironEmission(base)!==ironEmission(e.temperature[i]))) e.lightDirty[i % e.width] = 1;
          if (live(e, s, i)) mark(e, s, i);
        });
    s.heatPass=false;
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
      change(e, i, e.emberResidue(i), 45);
      return;
    }
    if (!heat && e.burning[i]) {
      stopBurning(e,i);
      target = Math.min(55, target);
    }
    phase(e, i, target);
    e.lightDirty[i % e.width] = 1;
    touch(e, i);
    e.frameDirty = true;
  }
  function exposeFlame(e, i) {
    if (!property(e, i).flammability) return;
    if (property(e,i).woody && !fuelAir(e,i)) return;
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
          frozen(id) ||
          id === MUD ||
          id === WAX ||
          id === PEAT),
    );
  }
  window.MatterThermal = { step, touch, rebuild, apply, exposeFlame, flameOnIron, ironColor, ironEmission, ironState, cling, oilFuel, fuelAir, vented, spendFuelAir, invalidateAir, afterTransport };
})();
