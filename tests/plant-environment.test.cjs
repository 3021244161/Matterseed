'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { performance } = require('node:perf_hooks');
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
const { Engine } = window.MatterSim;
const wood = 5,
  leaf = 8,
  litter = 40,
  rotten = 128,
  loam = 37,
  flower = 38,
  stone = 3, masonry = 176;
const x = 14,
  y = 17,
  w = 30,
  h = 25,
  root = y * w + x;
const advance = (e, n) => {
  for (let t = 0; t < n; t++) e.step();
};
const describe = (e, i = root) => window.MatterBotany.describe(e, i);
function coldFrame(e, temp) {
  e.temperature.fill(temp);
  window.MatterThermal.rebuild(e);
}
function garden({ bed = loam, water = false, dark = false, brush = flower, steps = 96 } = {}) {
  const cells = new Uint8Array(w * h);
  for (let yy = 0; yy < h; yy++)
    for (let xx = 0; xx < w; xx++) {
      if (yy >= y + 1 || ((xx === 4 || xx === 25) && yy >= 4) || (dark && yy === 4 && xx >= 4 && xx <= 25))
        cells[yy * w + xx] = masonry;
    }
  cells[(y + 1) * w + x] = bed;
  if (water) cells[(y + 1) * w + x - 1] = 2;
  const e = new Engine(document.createElement('canvas'), {
    cells,
    colors: new Uint32Array(cells.length),
    width: w,
    height: h,
    seed: 397,
  });
  // A stationary liquid substrate is necessary in the marine/fresh comparison.
  if (bed === 2 || bed === 35 || bed === 15) e.rules.gravity = 0;
  e.paint(x, y, 0, brush);
  advance(e, steps);
  if (steps>=78) assert.equal(describe(e).stage, '成熟', 'plant reaches maturity before the intervention');
  return e;
}
function roof(e, closed) {
  for (let xx = 5; xx < 25; xx++) e.paint(xx, 4, 0, closed ? masonry : 0, closed ? 'brush' : 'erase');
}
function replaceBed(e, id) {
  e.paint(x, y + 1, 0, 0, 'erase');
  if (id) e.paint(x, y + 1, 0, id);
}
test('a rooted mature flower lives beside water; real shade accumulates reversible stress and sustained shade kills it', () => {
  const e = garden({ water: true });
  advance(e, 900);
  assert.equal(e.sample(x, y - 2), flower);
  assert.equal(describe(e).stress, 0);
  roof(e, true);
  advance(e, 72);
  const stressed = describe(e),
    crown = describe(e, root - 2 * w);
  assert.ok(stressed.stress > 0 && stressed.stress < 224);
  assert.equal(crown.root, root);
  assert.equal(crown.stress, stressed.stress);
  assert.match(stressed.reason, /光/);
  roof(e, false);
  advance(e, 108);
  assert.equal(describe(e).stress, 0);
  assert.equal(e.sample(x, y - 2), flower);
  roof(e, true);
  advance(e, 380);
  assert.equal(e.cells.includes(flower), false);
  assert.ok(e.cells.includes(rotten));
  assert.ok(e.cells.includes(litter));
});
test('the mature plant uses moisture in its real bed and suffers persistent substrate loss', () => {
  const dry = garden();
  replaceBed(dry, 4);
  advance(dry, 120);
  assert.ok(describe(dry).stress > 0);
  assert.match(describe(dry).reason, /缺水/);
  replaceBed(dry, loam);
  advance(dry, 190);
  assert.equal(describe(dry).stress, 0);
  assert.ok(dry.cells.includes(flower));
  replaceBed(dry, 4);
  advance(dry, 440);
  assert.equal(dry.cells.includes(flower), false);
  const cut = garden({ water: true });
  cut.rules.gravity = 0;
  replaceBed(cut, 0);
  advance(cut, 48);
  assert.match(describe(cut).reason, /基质/);
  advance(cut, 180);
  assert.equal(cut.cells.includes(flower), false);
  assert.ok(cut.cells.includes(rotten));
  const severed = garden();
  severed.rules.gravity = 0;
  severed.paint(x, y, 0, 0, 'erase');
  advance(severed, 220);
  assert.equal(severed.cells.includes(flower), false);
  assert.ok(severed.cells.includes(rotten));
  const reserve = garden(),
    initial = reserve.moisture[root + w];
  advance(reserve, 1700);
  assert.ok(reserve.moisture[root + w] < initial);
  assert.equal(
    reserve.cells.includes(flower),
    false,
    'an isolated fertile cell does not supply water indefinitely',
  );
});
test('freshwater plants lose their habitat when drained and dark-adapted fungi survive sustained cover', () => {
  const pond = garden({ bed: 2, brush: 122 });
  advance(pond, 450);
  assert.equal(describe(pond).stress, 0);
  assert.ok(pond.cells.includes(122));
  replaceBed(pond, loam);
  advance(pond, 80);
  assert.match(describe(pond).reason, /淡水/);
  assert.ok(describe(pond).stress > 0);
  advance(pond, 250);
  assert.equal(pond.cells.includes(122), false);
  const fungus = garden({ bed: 15, water: true, dark: true, brush: 42 });
  advance(fungus, 800);
  assert.equal(fungus.light[root], 0);
  assert.equal(describe(fungus).stress, 0);
  assert.ok(fungus.cells.includes(43));
  replaceBed(fungus, stone);
  advance(fungus, 300);
  assert.ok(fungus.cells.includes(41));
  const kelp = garden({ bed: 35, brush: 124 });
  advance(kelp, 360);
  assert.equal(describe(kelp).stress, 0);
  replaceBed(kelp, 2);
  advance(kelp, 80);
  assert.match(describe(kelp).reason, /盐水/);
  advance(kelp, 250);
  assert.equal(kelp.cells.includes(124), false);
});
test('a brief chill is reversible; sustained lethal heat or cold kills both cultivated tissue and native leaves', () => {
  const short = garden({ water: true });
  coldFrame(short, -28);
  advance(short, 12);
  assert.ok(describe(short).stress > 0 && describe(short).stress < 224);
  coldFrame(short, 20);
  advance(short, 110);
  assert.equal(describe(short).stress, 0);
  assert.ok(short.cells.includes(flower));
  for (const temp of [-32, 75]) {
    const e = garden();
    e.rules.gravity = 0;
    const at = w * 12 + 7;
    e.write(at, leaf);
    e.created[at] = 0;
    // Keep supplying heat/cold; a one-off pulse otherwise equilibrates with
    // the world's atmosphere and is deliberately survivable.
    for (let tick = 0; tick < 80; tick += 4) {
      coldFrame(e, temp);
      advance(e, 4);
    }
    assert.ok(e.cells.includes(rotten));
    assert.ok(e.cells.includes(litter));
    assert.equal(e.cells[at], litter);
    assert.equal(e.cells.includes(flower), false);
  }
});
test('a checkpoint under stress preserves the remaining time to recovery or death', () => {
  const a = garden(),
    b = garden();
  roof(a, true);
  advance(a, 128);
  b.restore(a.snapshot());
  assert.ok(describe(a).stress > 0);
  assert.equal(describe(a).stress, describe(b).stress);
  advance(a, 240);
  advance(b, 240);
  assert.deepEqual(a.snapshot(), b.snapshot());
});
test('a water-covered living crown still belongs to its root and withers without deleting its covering water', () => {
  const e = garden({ water: true }),
    crown = root - w * 2;
  e.rules.gravity = 0;
  e.paint(x, y - 2, 0, 2);
  assert.equal(e.cells[crown], 2);
  assert.equal(e.foliage.at(crown).id, flower);
  const volume = e.cells.filter((id) => id === 2).length;
  assert.equal(describe(e, crown).root, root);
  roof(e, true);
  advance(e, 96);
  assert.ok(describe(e, crown).stress > 0);
  advance(e, 300);
  assert.equal(e.foliage.at(crown).id, litter);
  assert.equal(e.cells[crown], 2);
  assert.equal(e.cells.filter((id) => id === 2).length, volume);
  e.write(crown, 0);
  assert.equal(e.cells[crown], litter);
});

test('a living shoot flowers beneath its covering water and preserves both layers',()=>{
  const e=garden({water:true,steps:60}),crown=root-w*2;
  assert.equal(e.cells[crown],leaf);
  e.rules.gravity=0;
  e.paint(x,y-2,0,2);
  const volume=e.cells.filter(id=>id===2).length;
  advance(e,64);
  assert.equal(e.cells[crown],2);assert.equal(e.foliage.at(crown).id,flower);
  assert.equal(e.cells.filter(id=>id===2).length,volume);
  assert.equal(describe(e,crown).stage,'成熟');
});
test('a whole native valley remains intact at its ordinary climate; growth pause still exposes foliage to damaging temperatures', (t) => {
  const s = window.MatterLandscape.generate('valley'),
    e = new Engine(document.createElement('canvas'), s);
  const livingLeaves = () =>
    e.cells.filter((id) => id === leaf).length +
    [...e.foliage.layers.values()].filter((p) => p.id === leaf).length;
  const leafCount = livingLeaves();
  const started = performance.now();
  e.rules.growth = 0;
  advance(e, 420);
  assert.equal(livingLeaves(), leafCount);
  assert.equal(e.plantStress.some(Boolean), false);
  t.diagnostic(
    '416×232 native valley: 420 normal-climate steps in ' + Math.round(performance.now() - started) + ' ms',
  );
  const i = e.cells.indexOf(flower);
  assert.ok(i >= 0);
  // Keep a small real cold patch supplied for the duration of the frost.
  for (let n = 0; n < 85; n++) {
    e.paint(i % e.width, Math.floor(i / e.width), 3, 0, 'cool');
    e.step();
  }
  assert.notEqual(e.cells[i], flower);
});

test('a new leaf grows into already occupied water without displacing the water parcel',()=>{
  const e=garden({water:true,steps:32});
  e.rules.gravity=0;
  const crown=root-2*w;
  assert.equal(e.cells[crown],0);
  e.write(crown,2);
  const color=e.colors[crown],volume=e.cells.filter(id=>id===2).length;
  advance(e,12);
  assert.equal(e.cells[crown],2);
  assert.equal(e.colors[crown],color);
  assert.equal(e.foliage.at(crown).id,leaf);
  advance(e,40);
  assert.equal(e.foliage.at(crown).id,flower);
  assert.equal(e.cells.filter(id=>id===2).length,volume);
});
