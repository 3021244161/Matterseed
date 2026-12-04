/* Two distinct measurements: a resistive grid in steady state and the electric
   field immediately outside its surface. Evaluated by the probe, not per frame. */
(() => {
  'use strict';
  function measure(e, devices, x, y, currentCache=null) {
    const zero = { field: 0, current: 0, potential: 0, closed: false };
    const w = e.width,
      n = e.cells.length,
      i = y * w + x;
    const sigma = (j) => e.materialProperties[e.cells[j]].conductivity;
    let seed = sigma(i) > 0 ? i : -1;
    if (seed < 0) {
      for (let d = 0; d < 4; d++) {
        const j = e.neighbor(i, d);
        if (j >= 0 && sigma(j) > 0) {
          seed = j;
          break;
        }
      }
      if (seed < 0) return zero;
    }
    if(currentCache?.has(seed))return currentCache.get(seed)(seed);
    const mask = new Uint8Array(n),
      terminal = new Int8Array(n);
    const points = [seed];
    mask[seed] = 1;
    let loX = w,
      hiX = 0,
      loY = e.height,
      hiY = 0,
      openVoltage = 0;
    for (let h = 0; h < points.length; h++) {
      const k = points[h],
        cx = k % w,
        cy = Math.floor(k / w);
      loX = Math.min(loX, cx);
      hiX = Math.max(hiX, cx);
      loY = Math.min(loY, cy);
      hiY = Math.max(hiY, cy);
      openVoltage = Math.max(openVoltage, e.charge[k]);
      for (let d = 0; d < 4; d++) {
        const j = e.neighbor(k, d);
        if (j >= 0 && !mask[j] && sigma(j) > 0) {
          mask[j] = 1;
          points.push(j);
        }
      }
    }
    let source = false,
      reference = false;
    for (const device of devices) {
      const polarity = device.type === 'generator' ? 1 : device.type === 'returnNode' ? -1 : 0;
      if (!polarity) continue;
      const k = device.y * w + device.x;
      const contacts = sigma(k) > 0 ? [k] : [0, 1, 2, 3].map((d) => e.neighbor(k, d));
      for (const j of contacts)
        if (j >= 0 && mask[j]) {
          if (terminal[j] && terminal[j] !== polarity) return { ...zero, short: true };
          terminal[j] = polarity;
          if (polarity > 0) source = true;
          else reference = true;
        }
    }
    if (!source && (reference || !openVoltage)) return zero;
    const voltage = new Float64Array(n),
      neighbors = new Int32Array(points.length * 4).fill(-1);
    const conductance = new Float64Array(neighbors.length);
    const closed = source && reference;
    if (closed) {
      // Kirchhoff's current law at every interior node. The source and return
      // terminals supply the two distinct boundary potentials.
      for (let h = 0; h < points.length; h++) {
        const k = points[h];
        voltage[k] = terminal[k] === 1 ? 100 : terminal[k] === -1 ? 0 : 50;
        for (let d = 0; d < 4; d++) {
          const j = e.neighbor(k, d);
          if (j < 0 || !mask[j]) continue;
          neighbors[h * 4 + d] = j;
          conductance[h * 4 + d] = (2 * sigma(k) * sigma(j)) / (sigma(k) + sigma(j));
        }
      }
      const budget = Math.max(65, Math.min(1800, Math.floor(3500000 / points.length)));
      for (let pass = 0; pass < budget; pass++) {
        let error = 0;
        for (let h = 0; h < points.length; h++) {
          const k = points[h];
          if (terminal[k]) continue;
          let sum = 0,
            weight = 0;
          for (let d = 0; d < 4; d++) {
            const j = neighbors[h * 4 + d];
            if (j < 0) continue;
            const g = conductance[h * 4 + d];
            sum += g * voltage[j];
            weight += g;
          }
          if (!weight) continue;
          const change = 1.55 * (sum / weight - voltage[k]);
          voltage[k] += change;
          error = Math.max(error, Math.abs(change));
        }
        if (error < 0.0001) break;
      }
    } else {
      const potential = source ? 100 : openVoltage;
      for (const k of points) voltage[k] = potential;
    }
    function readCurrent(index){
      if(!closed||!mask[index])return 0;
      let incoming = 0,
        outgoing = 0;
      for (let d = 0; d < 4; d++) {
        const j = e.neighbor(index, d);
        if (j < 0 || !mask[j]) continue;
        const g = (2 * sigma(index) * sigma(j)) / (sigma(index) + sigma(j));
        const flow = g * (voltage[index] - voltage[j]);
        incoming += Math.max(0, -flow);
        outgoing += Math.max(0, flow);
      }
      return Math.max(incoming,outgoing);
    }
    if(currentCache){
      const read=index=>({closed,current:readCurrent(index),potential:voltage[index],field:0});
      for(const k of points)currentCache.set(k,read);
      return read(seed);
    }
    const current=readCurrent(i);
    // A local 2D Laplace solution around this conductor. Its grounded far
    // boundary is separated from the bounding box by a fixed margin, including
    // at map borders. No current crosses dielectric or empty cells.
    const margin = 11,
      cols = hiX - loX + 1 + 2 * margin,
      rows = hiY - loY + 1 + 2 * margin;
    const fixed = new Uint8Array(cols * rows),
      space = new Float64Array(cols * rows);
    const local = (gx, gy) => (gy - loY + margin) * cols + gx - loX + margin;
    for (const k of points) {
      const j = local(k % w, Math.floor(k / w));
      fixed[j] = 1;
      space[j] = voltage[k];
    }
    const budget = Math.max(60, Math.min(420, Math.floor(6000000 / (cols * rows))));
    for (let pass = 0; pass < budget; pass++) {
      let residual = 0;
      for (let r = 1; r < rows - 1; r++)
        for (let j = r * cols + 1; j < (r + 1) * cols - 1; j++) {
          if (fixed[j]) continue;
          const change =
            1.7 * ((space[j - 1] + space[j + 1] + space[j - cols] + space[j + cols]) * 0.25 - space[j]);
          space[j] += change;
          residual = Math.max(residual, Math.abs(change));
        }
      if (residual < 0.0008) break;
    }
    const k = local(x, y);
    const field = mask[i]
      ? Math.max(
          ...[-1, 1, -cols, cols].filter((d) => !fixed[k + d]).map((d) => Math.abs(space[k] - space[k + d])),
          0,
        )
      : Math.hypot((space[k + 1] - space[k - 1]) * 0.5, (space[k + cols] - space[k - cols]) * 0.5);
    return { field, current, potential: mask[i] ? voltage[i] : space[k], closed };
  }
  window.MatterElectric = { measure };
})();
