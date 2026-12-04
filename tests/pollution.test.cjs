'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
global.window = {};
global.document = {
  createElement() {
    const canvas = {
      getContext() {
        return {
          createImageData(w, h) {
            return { data: new Uint8ClampedArray(w * h * 4) };
          },
          drawImage() {},
          putImageData() {},
          getImageData() {
            return { data: new Uint8ClampedArray(canvas.width * canvas.height * 4) };
          },
        };
      },
    };
    return canvas;
  },
};
require('../catalog.js');
require('../landscape.js');
require('../engine.js');
const { Engine } = window.MatterSim,
  OIL = 11,
  WATER = 2,
  MASONRY = 176,
  WOOD = 5,
  LEAF = 8,
  FLOWER = 38,
  LOAM = 37,
  LITTER = 40;
function world(w, h, read) {
  const cells = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) cells[y * w + x] = read(x, y);
  return new Engine(document.createElement('canvas'), {
    width: w,
    height: h,
    seed: 681,
    cells,
    colors: new Uint32Array(w * h),
  });
}
const run = (e, n) => {
  for (let i = 0; i < n; i++) e.step();
};
const total = (e) =>
  e.oilResidue.reduce((sum, n) => sum + n, 0) +
  [...e.foliage.layers.values()].reduce((sum, p) => sum + p.oilResidue, 0);
function garden() {
  const x = 13,
    y = 15,
    w = 29,
    h = 23;
  const e = world(w, h, (xx, yy) => {
    if (yy >= y + 2 || ((xx === 3 || xx === 25) && yy >= 6)) return MASONRY;
    if (yy === y + 1) return xx === x - 1 ? WATER : xx >= x && xx <= x + 3 ? LOAM : MASONRY;
    return 0;
  });
  e.paint(x, y, 0, FLOWER);
  run(e, 96);
  assert.equal(e.sample(x, y - 2), FLOWER);
  return { e, x, y, r: y * w + x, c: (y - 2) * w + x };
}
test('a brief oil coating is a finite transfer; multiple freshwater rinses lift residue and restore a viable flower', (t) => {
  const { e, x, y, r, c } = garden();
  e.rules.gravity = 0;
  e.paint(x, y - 2, 0, OIL);
  run(e, 12);
  assert.equal(e.cells[c], OIL);
  let coating = e.foliage.at(c).oilResidue,
    free = e.oilResidue[c];
  assert.ok(coating > 0 && coating < 100 && free < 100);
  assert.equal(total(e) + e.oilWeathered, 100);
  // Collect the remaining free drop. The exposed flower retains its own stain.
  let removed = free;
  e.write(c, 0);
  assert.equal(e.cells[c], FLOWER);
  assert.equal(e.oilResidue[c], coating);
  let washed = 0;
  for (let n = 0; n < 5; n++) {
    e.write(c, WATER);
    run(e, 16);
    washed += e.oilResidue[c];
    e.write(c, 0);
  }
  removed += washed;
  const after = e.oilResidue[c];
  assert.ok(washed > 0 && after < coating);
  e.rules.gravity = 1;
  run(e, 150);
  assert.equal(e.cells[c], FLOWER);
  assert.equal(e.plantStress[r], 0);
  assert.equal(total(e) + e.oilWeathered + removed, 100);
  t.diagnostic(
    JSON.stringify({
      initial: 100,
      freeCollected: free,
      leafAfterSpill: coating,
      collectedInRinses: washed,
      leafAfterRinses: after,
      weathered: e.oilWeathered,
    }),
  );
});
test('a normal-gravity repeated spill harms a mature irrigated flower and its actual root bed; equally watered plants stay healthy', (t) => {
  const { e, x, y, r, c } = garden(),
    control = garden().e;
  let delivered = 0,
    peakRoot = 0,
    peakLeaf = 0,
    peakStress = 0,
    oilReason = false;
  for (let i = 0; i < 440; i++) {
    if (i < 240 && i % 8 === 0) delivered += e.paint(x + 1, y - 5, 2, OIL);
    e.step();
    control.step();
    peakRoot = Math.max(peakRoot, e.oilResidue[r + e.width]);
    peakLeaf = Math.max(peakLeaf, e.foliage.at(c)?.oilResidue || e.oilResidue[c]);
    peakStress = Math.max(peakStress, e.plantStress[r]);
    if (e.plantKind[r] && /油/.test(window.MatterBotany.describe(e, r)?.reason || '')) oilReason = true;
  }
  assert.ok(delivered > 20 && peakRoot >= 36 && peakLeaf >= 36 && peakStress >= 100 && oilReason);
  assert.equal(e.plantKind[r], 0);
  assert.ok(e.cells.includes(128));
  assert.equal(control.cells[c], FLOWER);
  assert.equal(control.plantStress[r], 0);
  assert.equal(total(control), 0);
  assert.equal(total(e) + e.oilWeathered, delivered * 100);
  t.diagnostic(
    JSON.stringify({
      bulkCellsIntroduced: delivered,
      peakRoot,
      peakLeaf,
      peakStress,
      weathered: e.oilWeathered,
    }),
  );
});
test('an enclosed oil source soaks porous dirt but cannot cross the glass divider into the clean compartment', () => {
  const e = world(22, 12, (x, y) =>
    x === 10 ? 19 : y >= 9 ? MASONRY : y >= 6 ? LOAM : y === 5 ? (x < 10 ? OIL : WATER) : 0,
  );
  const initial = total(e);
  assert.equal(initial, 1000);
  e.rules.gravity = 0;
  run(e, 600);
  let left = 0,
    right = 0;
  for (let y = 0; y < e.height; y++)
    for (let x = 0; x < e.width; x++) {
      const i = y * e.width + x;
      if (x > 10) right += e.oilResidue[i];
      else if (x < 10 && y >= 6) left += e.oilResidue[i];
    }
  assert.ok(left > 30);
  assert.equal(right, 0);
  assert.equal(window.MatterPollution.exposure(e, 11, 5), 0);
  assert.equal(total(e) + e.oilWeathered, initial);
});
test('pouring fresh water into a bulk oil pool moves some contamination into the water without erasing the remaining oil', () => {
  const e = world(42, 32, (x, y) =>
    x === 0 || x === 41 || y >= 29 ? MASONRY : y >= 24 ? WATER : y >= 20 ? OIL : 0,
  );
  const supplied = total(e);
  for (let k = 0; k < 8; k++) {
    e.paint(21, 12, 3, WATER);
    run(e, 6);
  }
  run(e, 160);
  let bulk = 0,
    carried = 0;
  for (let i = 0; i < e.cells.length; i++) {
    if (e.cells[i] === OIL) bulk += e.oilResidue[i];
    if (e.cells[i] === WATER) carried += e.oilResidue[i];
  }
  assert.ok(carried > 0 && bulk > 0.75 * supplied);
  assert.equal(total(e) + e.oilWeathered, supplied);
});

test('a washed water parcel carries its dose when it moves, freezes and thaws', () => {
  const e = world(18, 14, (x, y) => (y > 10 ? MASONRY : 0));
  e.rules.gravity = 0;
  const i = 7 * e.width + 9;
  e.write(i, OIL);
  e.write(i + 1, WATER);
  run(e, 96);
  const contaminated = e.oilResidue[i + 1];
  assert.ok(contaminated > 0);
  const farther = i - e.width * 2;
  e.swap(i + 1, farther);
  assert.equal(e.oilResidue[farther], contaminated);
  assert.equal(e.oilResidue[i + 1], 0);
  e.write(farther, 10);
  assert.equal(e.oilResidue[farther], contaminated);
  e.write(farther, WATER);
  assert.equal(e.oilResidue[farther], contaminated);
  assert.equal(total(e) + e.oilWeathered, 100);
});
test('buried residue is retained; exposing it to temperate air accounts for slow weathering unit by unit', () => {
  const e = world(9, 9, () => MASONRY);
  e.rules.gravity = 0;
  const i = 4 * e.width + 4,
    source = i + 1;
  e.write(i, LOAM);
  e.write(source, OIL);
  run(e, 64);
  const stained = e.oilResidue[i],
    removed = e.oilResidue[source];
  assert.ok(stained >= 10 && removed > 0);
  e.write(source, 0);
  e.write(source, MASONRY);
  run(e, 500);
  assert.equal(e.oilResidue[i], stained);
  assert.equal(e.oilWeathered, 0);
  e.write(i - e.width, 0);
  run(e, 650);
  assert.ok(e.oilWeathered >= 2);
  assert.equal(e.oilResidue[i] + removed + e.oilWeathered, 100);
});
test('soil-water absorption combines the bound oil in the real mud product, and a branch resumes the same spatial transfers', () => {
  const e = world(24, 18, (x, y) => (y > 15 ? MASONRY : 0));
  e.rules.gravity = 0;
  const i = 9 * e.width + 9;
  e.write(i, OIL);
  e.write(i + 1, WATER);
  run(e, 100);
  const part = e.oilResidue[i + 1];
  assert.ok(part > 0);
  e.write(i + 2, 4);
  run(e, 100);
  assert.ok(e.cells.includes(15));
  assert.equal(total(e) + e.oilWeathered, 100);
  const copied = world(e.width, e.height, () => 0);
  copied.restore(e.snapshot());
  run(e, 180);
  run(copied, 180);
  assert.deepEqual(copied.snapshot(), e.snapshot());
});
test('a covered polluted leaf keeps its own dose distinct from its covering fluid across a checkpoint and selective erasure', () => {
  const { e, c, x, y } = garden();
  e.rules.gravity = 0;
  e.paint(x, y - 2, 0, OIL);
  run(e, 20);
  const coat = e.foliage.at(c).oilResidue,
    bulk = e.oilResidue[c],
    snap = e.snapshot();
  assert.ok(coat > 0 && bulk > 0);
  const mirror = garden().e;
  mirror.restore(snap);
  assert.equal(mirror.foliage.at(c).oilResidue, coat);
  assert.equal(mirror.oilResidue[c], bulk);
  const before = total(mirror);
  assert.equal(mirror.paint(x, y - 2, 0, 0, 'erase-plants'), 1);
  assert.equal(mirror.cells[c], OIL);
  assert.equal(mirror.oilResidue[c], bulk);
  assert.equal(total(mirror), before - coat);
  run(e, 60);
  const again = garden().e;
  again.restore(snap);
  run(again, 60);
  assert.deepEqual(e.snapshot(), again.snapshot());
});
test('a continuously oiled native canopy and grassy bank lose actual native tissue; an untouched native valley retains its leaves', (t) => {
  const seed = window.MatterLandscape.generate('valley');
  const e = new Engine(document.createElement('canvas'), seed),
    control = new Engine(document.createElement('canvas'), seed);
  const nuclei = [];
  // Two brush stations on the default scene: over a mature west-bank conifer
  // and just above the turf of the open slope leading down to the lake.
  for (const [x, start, stop] of [
    [32, 45, 126],
    [120, 130, 160],
  ]) {
    for (let y = start; y < stop; y++)
      if (seed.cells[y * e.width + x] === LEAF) {
        nuclei.push([x, y - 3]);
        break;
      }
  }
  assert.equal(nuclei.length, 2);
  function watch(a) {
    const dead = { all: 0, canopyOil: 0, bankOil: 0 };
    const record = (i) => {
      dead.all++;
      if (!/油/.test(window.MatterBotany.describe(a, i)?.reason || '')) return;
      const x = i % a.width,
        y = Math.floor(i / a.width);
      if (x >= 15 && x <= 57 && y < 124) dead.canopyOil++;
      if (x >= 95 && x <= 146 && y >= 135) dead.bankOil++;
    };
    const wither = a.foliage.wither.bind(a.foliage),
      write = a.write.bind(a);
    a.foliage.wither = (i) => {
      const p = a.foliage.at(i);
      if (p && !p.created && (p.id === LEAF || p.id === FLOWER) && p.plantStress >= 224) record(i);
      return wither(i);
    };
    a.write = (i, id, color) => {
      if (id === LITTER && !a.created[i] && [LEAF, FLOWER].includes(a.cells[i]) && a.plantStress[i] >= 224)
        record(i);
      return write(i, id, color);
    };
    return dead;
  }
  const damage = watch(e),
    baseline = watch(control);
  const cost = [],
    go = e.pollution.step.bind(e.pollution);
  e.pollution.step = () => {
    const now = performance.now();
    go();
    cost.push(performance.now() - now);
  };
  let added = 0,
    stain = 0;
  for (let tick = 0; tick < 560; tick++) {
    if (tick < 350 && tick % 10 === 0) for (const [x, y] of nuclei) added += e.paint(x, y, 4, OIL);
    e.step();
    control.step();
    if (tick % 20 === 0)
      stain = Math.max(stain, ...[...e.foliage.layers.values()].map((p) => p.oilResidue || 0));
  }
  assert.ok(added > 40 && stain > 25 && damage.canopyOil > 0 && damage.bankOil > 0);
  assert.equal(baseline.all, 0);
  assert.equal(total(control), 0);
  assert.equal(total(e) + e.oilWeathered, added * 100);
  cost.sort((a, b) => a - b);
  t.diagnostic(
    JSON.stringify({
      nuclei,
      added,
      peakCover: stain,
      withering: damage,
      cleanWithering: baseline,
      weathered: e.oilWeathered,
      fieldP95ms: cost[Math.floor(0.95 * cost.length)],
    }),
  );
});

test('rigid movement cannot stack two leaves in a pore: a real oiled floating-island tree saves and replays after its earth shifts', () => {
  const s = window.MatterLandscape.generate('hanging'),
    e = new Engine(document.createElement('canvas'), s);
  const original = () =>
    e.cells.filter((id) => id === LEAF || id === FLOWER).length +
    [...e.foliage.layers.values()].filter((p) => p.id === LEAF || p.id === FLOWER).length;
  const before = original();
  for (let k = 0; k < 8; k++) {
    e.paint(60, 35, 5, OIL);
    for (let j = 0; j < 6; j++) {
      e.step();
      assert.doesNotThrow(() => e.foliage.decode(e.foliage.snapshot(), e.cells));
      assert.equal(original(), before);
    }
  }
  const copy = new Engine(document.createElement('canvas'), s);
  copy.restore(e.snapshot());
  run(e, 75);
  run(copy, 75);
  assert.deepEqual(copy.snapshot(), e.snapshot());
});

test('a reverse exchange exposes the old underlying leaf and keeps the newly covered leaf, its state and the carrier', () => {
  const e = world(12, 12, () => 0);
  e.rules.gravity = 0;
  const a = 55,
    b = a + 1;
  e.write(a, LEAF, 0xff216628);
  e.write(b, FLOWER, 0xffb49765);
  e.plantStress[a] = 17;
  e.plantStress[b] = 28;
  e.write(b, OIL);
  const quantity = total(e);
  e.swap(a, b);
  assert.equal(e.cells[a], OIL);
  assert.equal(e.foliage.at(a).id, LEAF);
  assert.equal(e.foliage.at(a).plantStress, 17);
  assert.equal(e.foliage.at(a).color, 0xff216628);
  assert.equal(e.cells[b], FLOWER);
  assert.equal(e.plantStress[b], 28);
  assert.equal(e.colors[b], 0xffb49765);
  assert.equal(e.foliage.at(b), null);
  assert.equal(total(e), quantity);
  const restored = world(12, 12, () => 0);
  restored.restore(e.snapshot());
  assert.deepEqual(restored.snapshot(), e.snapshot());
});
