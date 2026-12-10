/* Material constants live here. Per-cell fields belong to the Engine and travel with moving matter. */
(() => {
  'use strict';
  const has = (ids, id) => ids.includes(id);
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const AMBIENT = 20;
  function materialProperties(elements, motion, densities) {
    return elements.map(({ id, category, english }, index) => {
      const phase = motion[index];
      const fluid = phase === 2;
      const gas = phase === 3 || id === 0;
      const plant = category === '生命';
      const metal = has([24, 32, 33, 34], id);
      const water = has([2, 35, 36, 146], id);
      const soil = has([4, 15, 22, 37, 41, 44, 132, 133, 153, 154, 155], id);
      const oil = id === 11;
      const wood = id === 5 || /wood|bark|twig|bamboo culm/i.test(english);
      const fuel = oil || wood || (plant && !soil) || has([29, 30, 44, 45, 46], id);
      const glass = id === 19 || /glass|quartz|crystal|amber|agate/i.test(english);
      const frozen =
        [10, 17, 143, 144, 147, 148, 149].includes(id) && /ice|snow|frost|sleet|hail/i.test(english);
      const density =
        id === 0
          ? 0.1
          : has([10, 147, 149], id)
            ? 5.5
            : id === 148
              ? 5.7
              : densities[id] || (metal ? 14 : soil ? 9 : wood ? 5 : plant ? 4 : 11);
      const spawnTemperature =
        { 6: 920, 9: 1260, 12: 128, 20: 70, 21: 620, 34: 1650, 45: 80 }[id] ?? (frozen ? -12 : AMBIENT);
      const mineral = !fuel && !water && !gas && !frozen;
      const moltenProduct = has([24, 32, 33], id)
        ? 34
        : glass || has([3, 23, 25, 27, 28, 50, 51, 52, 53, 62, 63, 77, 78, 79, 80], id)
          ? 9
          : null;
      return Object.freeze({
        density,
        mass: density,
        gravity: !gas && id !== 201,
        fixed: id === 201,
        transport: gas ? 'gas' : fluid ? 'liquid' : phase === 1 ? 'grain' : 'cohesive',
        // A loose fine grain can roll across one exposed grain before falling.
        // Damp earth needs a taller free face before a slope gives way.
        surfaceRun: id === 1 || id === 135 ? 2 : 1,
        dryDrop: id === 22 ? 2 : 1,
        wetDrop: has([4, 22, 37], id) ? 2 : 1,
        bearingStrength: id===17 || id===143 || id===144 ? 4 : id===1 || id===135 ? 24 : 0,
        porousSnow: id===17 || id===143 || id===144,
        viscosity: !fluid ? 0 : id === 9 ? 0.87 : id === 15 ? 0.92 : oil ? 0.4 : water ? 0.06 : 0.57,
        spawnTemperature,
        // World-field deltas already on disk use 1300 for material 34.
        archiveTemperature: id===34 ? 1300 : spawnTemperature,
        fusionTemperature: id===33 || id===34 ? 1538 : null,
        fusionReserve: id===33 || id===34 ? 150 : 0,
        initialMoisture: water
          ? 100
          : id === 15
            ? 85
            : id === 37
              ? 42
              : id === 4
                ? 12
                : id === 1
                  ? 4
                  : id === 12 || id === 48
                    ? 100
                    : id === 47
                      ? 90
                      : id === 0
                        ? 22
                        : plant
                          ? 17
                          : frozen
                            ? 78
                            : 0,
        porosity: soil ? 0.8 : id === 1 ? 0.62 : plant ? 0.48 : wood ? 0.3 : phase === 1 ? 0.17 : 0,
        thermalConductivity: metal
          ? 0.97
          : water
            ? 0.45
            : wood
              ? 0.12
              : gas
                ? 0.08
                : glass
                  ? 0.29
                  : soil
                    ? 0.22
                    : oil
                      ? 0.19
                      : 0.47,
        heatCapacity: water ? 5 : metal ? 3 : soil ? 3 : glass ? 3 : gas ? 1 : 2,
        insulation: metal
          ? 0.02
          : wood
            ? 0.73
            : id === 17
              ? 0.91
              : gas
                ? 0.76
                : soil
                  ? 0.55
                  : water
                    ? 0.16
                    : 0.32,
        heatResistance:
          id === 1
            ? 1450
            : id === 50
              ? 2000
              : id === 4 || id === 37
                ? 475
                : frozen
                  ? 1
                  : id === 46
                    ? 75
                    : id === 44
                      ? 185
                      : id===33 || id===34 ? 1538 : metal
                        ? 1360
                        : glass
                          ? 1250
                          : fuel
                            ? oil
                              ? 260
                              : 310
                            : water
                              ? 100
                              : mineral
                                ? 1100
                                : 85,
        moltenProduct,
        ignitionPoint: !fuel ? 32000 : oil ? 235 : wood ? 230 : has([29, 30, 44], id) ? 325 : 195,
        flammability: !fuel ? 0 : oil ? 0.96 : wood ? 0.68 : has([29, 30, 44], id) ? 0.5 : 0.78,
        forestFuel: wood || (plant && !soil),
        woody: wood,
        conductivity: metal
          ? id === 32
            ? 1
            : 0.89
          : id === 35
            ? 0.72
            : water
              ? 0.25
              : id === 70
                ? 0.48
                : 0.0,
        corrosivity: id === 35 ? 0.9 : id === 36 ? 0.19 : id === 2 ? 0.09 : 0,
        corrosionResistance: id === 33 ? 0.18 : id === 24 ? 0.54 : id === 32 ? 0.78 : 1,
        magneticStrength: id === 70 ? 1 : 0,
        magneticResponse: id === 33 ? 1 : id === 24 ? 0.65 : id === 70 ? 0.7 : 0,
        transmission:
          id === 0
            ? 1
            : water
              ? 0.94
              : glass
                ? 0.84
                : id === 10
                  ? 0.85
                  : gas
                    ? id === 20
                      ? 0.74
                      : 0.93
                    : plant && !wood
                      ? 0.61
                      : oil
                        ? 0.68
                        : 0,
        emission:
          id === 6 || id === 9 || id === 34
            ? 96
            : id === 21
              ? 66
              : has([181, 182, 183, 184, 185, 191, 192], id)
                ? 58
                : 0,
      });
    });
  }

  function allocate(cells, properties, archive = false) {
    const n = cells.length;
    const fields = {
      temperature: new Int16Array(n),
      moisture: new Uint8Array(n),
      burning: new Uint8Array(n),
      charge: new Uint8Array(n),
      corrosion: new Uint8Array(n),
      growthAge: new Uint16Array(n),
      plantKind: new Uint8Array(n),
      shootNode: new Uint16Array(n),
      plantStress: new Uint8Array(n),
      burialAge: new Uint16Array(n),
      organicOrigin: new Uint8Array(n),
      oilResidue: new Uint8Array(n),
    };
    for (let i = 0; i < n; i++) {
      const p = properties[cells[i]];
      fields.temperature[i] = archive ? p.archiveTemperature : p.spawnTemperature;
      fields.moisture[i] = p.initialMoisture;
      if (cells[i] === 11) fields.oilResidue[i] = 100;
    }
    return fields;
  }
  function rebuild(e) {
    e.light = new Uint8Array(e.cells.length);
    e.skyLight = new Uint8Array(e.cells.length);
    e.emittedLight = new Uint8Array(e.cells.length);
    e.incidentLight = new Uint8Array(e.cells.length);
    e.lightFronts = Array.from({ length: 101 }, () => []);
    e.lightDirty = new Uint8Array(e.width).fill(1);
    e.columnDaylight = new Uint8Array(e.width);
    e.magnets = new Set();
    e.iron = new Set();
    e.magneticDistance = null;
    for (let i = 0; i < e.cells.length; i++) {
      const id = e.cells[i];
      if (id === 70) e.magnets.add(i);
      else if (e.materialProperties[id].magneticResponse) e.iron.add(i);
    }
    e.hasCharge = e.charge.some((v) => v !== 0);
    e.nextCharge = new Uint8Array(e.cells.length);
    updateLight(e);
  }
  function resetParticle(e, i, id, old) {
    const p = e.materialProperties[id];
    e.temperature[i] = p.spawnTemperature;
    e.moisture[i] = p.initialMoisture;
    e.burning[i] = e.charge[i] = e.corrosion[i] = e.growthAge[i] = e.plantKind[i] = e.plantStress[i] = e.shootNode[i] = 0;
    e.burialAge[i] = 0;
    e.organicOrigin[i] = 0;
    e.lightDirty[i % e.width] = 1;
    if (old === 70 || id === 70) e.magneticDistance = null;
    if (old === 70) e.magnets.delete(i);
    if (id === 70) e.magnets.add(i);
    if (old === 24 || old === 33) e.iron.delete(i);
    if (id === 24 || id === 33) e.iron.add(i);
  }
  const movingFields = [
    'temperature',
    'moisture',
    'burning',
    'charge',
    'corrosion',
    'growthAge',
    'plantKind',
    'shootNode',
    'plantStress',
    'burialAge',
    'organicOrigin',
    'oilResidue',
  ];
  function exchange(e, a, b) {
    for (const key of movingFields) {
      const values = e[key],
        tmp = values[a];
      values[a] = values[b];
      values[b] = tmp;
    }
    e.lightDirty[a % e.width] = e.lightDirty[b % e.width] = 1;
    if (e.iron.has(a) || e.iron.has(b)) {
      e.iron.delete(a);
      e.iron.delete(b);
      for (const i of [a, b]) if (e.cells[i] === 24 || e.cells[i] === 33) e.iron.add(i);
    }
    if (e.cells[a] === 70 || e.cells[b] === 70) {
      e.magneticDistance = null;
      e.magnets.delete(a);
      e.magnets.delete(b);
      if (e.cells[a] === 70) e.magnets.add(a);
      if (e.cells[b] === 70) e.magnets.add(b);
    }
  }
  function updateLight(e) {
    e.vegetation?.index();
    let changed = false;
    const { cells, light, width, materialProperties: props } = e;
    const daylight = e.rules.weather === 'rain' ? 60 : e.rules.weather === 'snow' ? 78 : 100;
    e.atmosphere?.advance(e.tick);
    for (let x = 0; x < width; x++) {
      let incident = e.atmosphere ? e.atmosphere.sunlight(x, daylight) : daylight;
      if (!e.lightDirty[x] && e.columnDaylight[x] === incident) continue;
      changed = true;
      e.columnDaylight[x] = incident;
      e.lightDirty[x] = 0;
      let canopy=1;
      for (let i = x; i < cells.length; i += width) {
        const p = props[cells[i]];
        e.skyLight[i] = Math.round(incident*canopy);
        if(e.vegetation?.organ[i])canopy=Math.max(.42,canopy*.95);
        incident = Math.round(incident * p.transmission);
        const leaf = e.foliage?.layers.size && e.foliage.at(i);
        if (leaf) incident = Math.round(incident * props[leaf.id].transmission);
        if (incident < 5 && cells[i]) incident = 0;
      }
    }
    if (changed) window.MatterFields.illumination(e);
  }
  function wetAndCorrode(e) {
    const { cells, moisture, width: w, materialProperties: props } = e;
    for (let y = e.tick % 12; y < e.height; y += 12)
      for (let x = 0, i = y * w; x < w; x++, i++) {
        const id = cells[i],
          p = props[id];
        if (!p.porosity && id !== 0 && p.corrosionResistance > 0.95) continue;
        const up = i - w,
          below = i + w,
          left = x > 0 ? i - 1 : -1,
          right = x < w - 1 ? i + 1 : -1;
        let wet = 0,
          attack = 0;
        for (const j of [up, below, left, right]) {
          if (j < 0 || j >= cells.length) continue;
          const nid = cells[j];
          if (window.MatterSim.isAqueousWater(nid)) {
            wet = 100;
            attack = Math.max(attack, props[nid].corrosivity);
          } else if (nid !== 0 && props[nid].porosity) wet = Math.max(wet, moisture[j] - 12);
        }
        // Ambient humidity and absorbed soil water use separate equilibrium values.
        if (id === 0) {
          const target = wet > 60 ? 58 : 22;
          moisture[i] += Math.sign(target - moisture[i]);
        } else if (p.porosity && wet > moisture[i]) {
          moisture[i] = Math.min(100, moisture[i] + Math.ceil((wet - moisture[i]) * p.porosity * 0.35));
        }
        if (attack && p.corrosionResistance < 0.95) {
          const increment = Math.max(1, Math.round(attack * (1 - p.corrosionResistance) * 30));
          e.corrosion[i] = Math.min(100, e.corrosion[i] + increment);
          if (e.corrosion[i] >= 100) {
            e.write(i, id === 32 ? 72 : 31);
            if (id === 33 && attack > 0.8) e.unlock('oxidize');
          }
        }
      }
  }
  function energize(e, i, potential = 100) {
    if (!e.materialProperties[e.cells[i]]?.conductivity) return false;
    const v = clamp(Math.round(potential), 0, 100);
    if (e.charge[i] >= v) return false;
    e.charge[i] = v;
    e.hasCharge = true;
    return true;
  }
  function conduct(e) {
    if (!e.hasCharge) return;
    const { cells, charge, width: w, nextCharge, materialProperties: props } = e;
    let any = false;
    for (let i = 0; i < cells.length; i++) {
      const conductivity = props[cells[i]].conductivity;
      if (!conductivity) {
        nextCharge[i] = 0;
        continue;
      }
      let peak = charge[i] - 4;
      if (peak < 98) {
        for (let d = 0; d < 4; d++) {
          const j = e.neighbor(i, d);
          if (j < 0 || !charge[j]) continue;
          const bridge = Math.min(conductivity, props[cells[j]].conductivity);
          if (bridge > 0) peak = Math.max(peak, charge[j] - Math.ceil(2 / bridge));
        }
      }
      nextCharge[i] = Math.max(0, peak);
      if (nextCharge[i]) any = true;
    }
    e.charge = nextCharge;
    e.nextCharge = charge;
    e.hasCharge = any;
  }
  function attract(e) {
    if (e.tick % 3 || !e.magnets.size || !e.iron.size) return;
    // A short-range distance field avoids a separate search for every piece of ore.
    if (!e.magneticDistance) {
      const distance = new Uint8Array(e.cells.length);
      const queue = new Int32Array(e.cells.length);
      let tail = 0;
      for (const i of e.magnets) {
        distance[i] = 1;
        queue[tail++] = i;
      }
      for (let head = 0; head < tail; head++) {
        const i = queue[head],
          base = distance[i];
        if (base >= 7) continue;
        for (let d = 0; d < 4; d++) {
          const j = e.neighbor(i, d);
          if (j < 0 || distance[j]) continue;
          distance[j] = base + 1;
          queue[tail++] = j;
        }
      }
      e.magneticDistance = distance;
    }
    const distance = e.magneticDistance;
    for (const i of [...e.iron].sort((a, b) => a - b)) {
      const span = distance[i],
        p = e.materialProperties[e.cells[i]];
      if (span <= 2 || span > 1 + 6 * p.magneticResponse) continue;
      let toward = -1;
      for (let d = 0; d < 4; d++) {
        const j = e.neighbor(i, d);
        if (j < 0) continue;
        const id = e.cells[j];
        if (!id && distance[j] === span - 1) { toward = j; break; }
      }
      if (toward >= 0) {
        e.swap(i, toward);
        e.hasWork = true;
      }
    }
  }
  function step(e) {
    updateLight(e);
    wetAndCorrode(e);
    conduct(e);
    attract(e);
  }
  // Delta-to-material-defaults, run-length encoded. Air may contain heat or humidity.
  function encode(e) {
    const bytes = [];
    for (let i = 0; i < e.cells.length; ) {
      const p = e.materialProperties[e.cells[i]];
      const tuple = [
        e.temperature[i] - p.archiveTemperature,
        e.moisture[i] - p.initialMoisture,
        e.burning[i],
        e.charge[i],
        e.corrosion[i],
        e.growthAge[i],
        e.plantKind[i],
        e.plantStress[i],
      ];
      let end = i + 1;
      for (; end < e.cells.length && end - i < 65535; end++) {
        const b = e.materialProperties[e.cells[end]];
        if (
          e.temperature[end] - b.archiveTemperature !== tuple[0] ||
          e.moisture[end] - b.initialMoisture !== tuple[1] ||
          e.burning[end] !== tuple[2] ||
          e.charge[end] !== tuple[3] ||
          e.corrosion[end] !== tuple[4] ||
          e.growthAge[end] !== tuple[5] ||
          e.plantKind[end] !== tuple[6] ||
          e.plantStress[end] !== tuple[7]
        )
          break;
      }
      const run = end - i;
      let mask = 0;
      for (let k = 0; k < tuple.length; k++) if (tuple[k]) mask |= 1 << k;
      bytes.push(run & 255, run >> 8, mask);
      for (let k = 0; k < tuple.length; k++)
        if (mask & (1 << k)) {
          bytes.push(tuple[k] & 255);
          if (k === 0 || k === 5) bytes.push((tuple[k] >> 8) & 255);
        }
      i = end;
    }
    let binary = '';
    for (let i = 0; i < bytes.length; i += 16384) binary += String.fromCharCode(...bytes.slice(i, i + 16384));
    return btoa(binary);
  }
  function decode(cells, props, data, version = 3) {
    const out = allocate(cells, props, true);
    if (data === undefined) return out;
    const bad = () => {
      throw new Error('存档中的物理场数据无效');
    };
    if (typeof data !== 'string' || !data.length || data.length > cells.length * 18 + 8) bad();
    const bytes = Uint8Array.from(atob(data), (s) => s.charCodeAt(0));
    let i = 0,
      pos = 0;
    while (pos < bytes.length) {
      if (pos + 3 > bytes.length) bad();
      const count = bytes[pos++] | (bytes[pos++] << 8),
        mask = bytes[pos++];
      if (!count || (version < 3 && mask > 127) || i + count > cells.length) bad();
      const vals = new Int32Array(8);
      for (let k = 0; k < vals.length; k++)
        if (mask & (1 << k)) {
          if (pos >= bytes.length) bad();
          let v = bytes[pos++];
          if (k === 0 || k === 5) {
            if (pos >= bytes.length) bad();
            v |= bytes[pos++] << 8;
          }
          if (k === 0 && v > 32767) v -= 65536;
          if (k === 1 && v > 127) v -= 256;
          vals[k] = v;
        }
      if (
        vals[3] > 100 ||
        vals[4] > 100 ||
        vals[6] >= props.length ||
        (vals[6] && !window.MatterBotany.isCrop(vals[6]))
      )
        bad();
      if (mask)
        for (let j = i; j < i + count; j++) {
          const p = props[cells[j]],
            t = p.archiveTemperature + vals[0],
            m = p.initialMoisture + vals[1];
          if (t < -273 || t > 6000 || m < 0 || m > 100) bad();
          out.temperature[j] = t;
          out.moisture[j] = m;
          out.burning[j] = vals[2];
          out.charge[j] = vals[3];
          out.corrosion[j] = vals[4];
          out.growthAge[j] = vals[5];
          out.plantKind[j] = vals[6];
          out.plantStress[j] = vals[7];
        }
      i += count;
    }
    if (i !== cells.length) bad();
    return out;
  }
  window.MatterPhysics = {
    movingFields,
    materialProperties,
    allocate,
    rebuild,
    resetParticle,
    exchange,
    updateLight,
    energize,
    step,
    encode,
    decode,
  };
})();
