/* Temperature contours are measured on the grid. Emitted light travels in eight
   directions, with absorption by the material and the living layer it crosses. */
(() => {
  'use strict';
  const stops = [
    [-100, 10, 33, 105, 178],
    [-30, 23, 68, 162, 145],
    [0, 67, 147, 239, 103],
    [10, 154, 206, 251, 48],
    [20, 224, 226, 230, 0],
    [35, 255, 188, 180, 26],
    [60, 255, 151, 143, 52],
    [100, 245, 104, 100, 76],
    [235, 222, 58, 69, 101],
    [600, 174, 28, 47, 127],
    [1200, 116, 10, 33, 154],
    [2800, 69, 7, 27, 177],
  ];
  const ramp = new Uint8ClampedArray(3074 * 4),
    bands = new Int8Array(3074);
  const edges = [-30, 0, 10, 35, 60, 100, 235, 600, 1200];
  for (let t = -273; t <= 2800; t++) {
    const dest = (t + 273) * 4;
    let upper = 1;
    while (upper < stops.length - 1 && stops[upper][0] < t) upper++;
    const a = stops[upper - 1],
      b = stops[upper];
    const f = Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0])));
    for (let c = 0; c < 4; c++) ramp[dest + c] = Math.round(a[c + 1] + f * (b[c + 1] - a[c + 1]));
    bands[t + 273] = edges.filter((limit) => t >= limit).length;
  }
  const index = (t) => Math.max(0, Math.min(3073, t + 273));
  const transmission = (e, i) => {
    const lower = e.foliage.layers.size ? e.foliage.at(i) : null;
    return (
      e.materialProperties[e.cells[i]].transmission *
      (lower ? e.materialProperties[lower.id].transmission : 1) * (e.vegetation?.organ[i] ? .95 : 1)
    );
  };
  function illumination(e) {
    const { cells, width: w, height: h, materialProperties: props } = e,
      n = cells.length;
    const output = e.emittedLight,
      received = e.incidentLight;
    output.fill(0);
    received.fill(0);
    const buckets = e.lightFronts;
    for (let i = 0; i < n; i++) {
      const under = e.foliage.layers.size ? e.foliage.at(i) : null;
      const front = e.burning[i] || under?.burning ? 94 :
        cells[i]===33||cells[i]===34 ? window.MatterThermal.ironEmission(e.temperature[i]) : props[cells[i]].emission;
      const tissue=e.vegetation?.organ[i];
      const glow=tissue ? Math.round((e.vegetation.at(i)?.burn && !window.MatterSim.isAqueousWater(cells[i]) ?
        82 : props[tissue].emission)*props[cells[i]].transmission) : 0;
      const value=Math.max(front,glow);
      if (value) {
        output[i] = received[i] = value;
        buckets[value].push(i);
      }
    }
    for (let strength = 100; strength >= 9; strength--) {
      for (const i of buckets[strength]) {
        if (output[i] !== strength) continue;
        const x = i % w,
          y = (i - x) / w;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            if ((!dx && !dy) || x + dx < 0 || x + dx >= w || y + dy < 0 || y + dy >= h) continue;
            const diagonal = dx && dy,
              incident = strength - (diagonal ? 12 : 8);
            if (incident <= 0) continue;
            const j = i + dx + dy * w;
            if (received[j] >= incident && output[j] >= incident) continue;
            if (diagonal && transmission(e, i + dx) === 0 && transmission(e, i + dy * w) === 0) continue;
            if (received[j] < incident) received[j] = incident;
            const through = Math.floor(incident * transmission(e, j));
            if (through > output[j]) {
              output[j] = through;
              if (through >= 9) buckets[through].push(j);
            }
          }
      }
      buckets[strength].length = 0;
    }
    for (let i = 0; i < n; i++) e.light[i] = Math.max(e.skyLight[i], received[i]);
  }
  const frames = new WeakMap();
  // A newly lit oil surface briefly lights the surrounding gas. Its saved
  // fuel reserve is the animation clock, including after pause and restore.
  const flareSteps = 14, flareRadius = 10;
  const flares = new WeakMap();
  function drawOilFlares(e, sources) {
    if (!sources.length) return;
    let s = flares.get(e);
    if (!s) {
      const size = e.cells.length;
      const slots = 1 + 2 * flareRadius * (flareRadius + 1);
      s = {
        seen: new Uint32Array(size), pass: 0, near: new Uint8Array(size),
        glow: new Uint8Array(size), touched: [], marked: [],
        queue: new Int32Array(slots), distance: new Uint8Array(slots),
      };
      flares.set(e, s);
    }
    const gas = (i) => i >= 0 && e.materialProperties[e.cells[i]].transport === 'gas';
    for (const source of sources) {
      const fuel = e.burning[source], age = window.MatterThermal.oilFuel - fuel;
      if (age < 0 || age >= flareSteps) continue;
      let exposed = false;
      for (let d = 0; d < 4; d++) {
        const neighbor = e.neighbor(source, d);
        if (gas(neighbor) && s.near[neighbor] < fuel) { exposed = true; break; }
      }
      if (!exposed) continue;
      s.pass = (s.pass + 1) >>> 0;
      if (!s.pass) { s.seen.fill(0); s.pass = 1; }
      const radius = Math.min(flareRadius, 2 + age);
      const fade = (flareSteps - age) / flareSteps;
      s.seen[source] = s.pass;
      s.queue[0] = source;
      s.distance[0] = 0;
      let tail = 1;
      for (let head = 0; head < tail; head++) {
        const i = s.queue[head], depth = s.distance[head];
        if (depth && depth <= 2 && s.near[i] < fuel) {
          if (!s.near[i]) s.marked.push(i);
          s.near[i] = fuel;
        }
        const rim = 1 - Math.min(1, Math.abs(radius - 1 - depth) / 2);
        const core = (1 - depth / (radius + 1)) * (1 - age / flareSteps);
        const strength = Math.round((core * 128 + rim * 102) * fade);
        if (strength > s.glow[i]) {
          if (!s.glow[i]) s.touched.push(i);
          s.glow[i] = strength;
        }
        if (depth === radius) continue;
        for (let d = 0; d < 4; d++) {
          const j = e.neighbor(i, d);
          if (!gas(j) || s.seen[j] === s.pass) continue;
          s.seen[j] = s.pass;
          s.queue[tail] = j;
          s.distance[tail++] = depth + 1;
        }
      }
    }
    for (const i of s.touched) {
      const value = s.glow[i], a = value / 255, base = e.pixels[i];
      const red = base & 255, green = (base >>> 8) & 255, blue = (base >>> 16) & 255;
      const r = red + Math.round((255 - red) * a);
      const g = green + Math.round((255 - green) * a * (.55 + .35 * a));
      const b = blue + Math.round((255 - blue) * a * (.15 + .45 * a));
      e.pixels[i] = (255 << 24) | (b << 16) | (g << 8) | r;
      s.glow[i] = 0;
    }
    for (const i of s.marked) s.near[i] = 0;
    s.touched.length = s.marked.length = 0;
  }
  function draw(e, ctx, mode) {
    if (mode === 'material') return;
    const heat = mode !== 'light',
      glow = mode !== 'heat';
    window.MatterPhysics.updateLight(e);
    let frame = frames.get(e);
    if (!frame) {
      const layer = document.createElement('canvas');
      layer.width = e.width;
      layer.height = e.height;
      const g = layer.getContext('2d');
      frame = { layer, g, pix: g.createImageData(e.width, e.height) };
      frames.set(e, frame);
    }
    const rgba = frame.pix.data,
      w = e.width;
    for (let i = 0, j = 0; i < e.cells.length; i++, j += 4) {
      const k = index(e.temperature[i]),
        band = bands[k],
        offset = k * 4;
      let a = heat ? ramp[offset + 3] : 0,
        r = ramp[offset],
        g = ramp[offset + 1],
        b = ramp[offset + 2];
      if (
        heat &&
        a &&
        ((i >= w && bands[index(e.temperature[i - w])] !== band) ||
          (i % w !== 0 && bands[index(e.temperature[i - 1])] !== band))
      )
        a = Math.min(210, a + 44);
      const light = glow ? e.incidentLight[i] : 0;
      if (light) {
        const contour = i >= w && Math.floor(e.incidentLight[i - w] / 24) !== Math.floor(light / 24);
        const shine = (light / 100) ** 1.45 * 0.4 + (contour && light >= 24 ? 0.08 : 0);
        const old = a / 255,
          alpha = old + shine * (1 - old);
        r = (r * old + 255 * shine * (1 - old)) / alpha;
        g = (g * old + 223 * shine * (1 - old)) / alpha;
        b = (b * old + 135 * shine * (1 - old)) / alpha;
        a = Math.round(alpha * 255);
      }
      rgba[j] = r;
      rgba[j + 1] = g;
      rgba[j + 2] = b;
      rgba[j + 3] = a;
    }
    frame.g.putImageData(frame.pix, 0, 0);
    ctx.drawImage(frame.layer, 0, 0);
  }
  window.MatterFields = {
    draw,
    flareSteps,
    drawOilFlares,
    illumination,
    colorAt: (t) => Array.from(ramp.slice(index(Math.round(t)) * 4, index(Math.round(t)) * 4 + 4)),
  };
})();
