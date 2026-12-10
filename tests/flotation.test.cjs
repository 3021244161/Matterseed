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
require('../systems.js');
const { Engine } = window.MatterSim;
const WATER = 2,
  WALL = 201,
  GRAIN = 7,
  OIL = 11,
  WILLOW = 113;

function scene(width, height, read) {
  const cells = new Uint8Array(width * height);
  for (let i = 0; i < cells.length; i++) cells[i] = read(i % width, Math.floor(i / width));
  return { width, height, cells, colors: new Uint32Array(cells.length), seed: 1729 };
}
const make = (s) => new Engine(document.createElement('canvas'), s);
const advance = (e, n) => {
  for (let i = 0; i < n; i++) e.step();
};
const volume = (e, id) => e.cells.reduce((n, value) => n + (value === id), 0);
function willow(e) {
  let count = 0,
    left = e.width,
    right = -1,
    top = e.height,
    bottom = -1,
    submerged = 0, maxColumn=0;
  for (let x = 0; x < e.width; x++) {
    let belowWaterline = false, column=0;
    for (let y = 0; y < e.height; y++) {
      const i = y * e.width + x;
      if (e.cells[i] === WATER) belowWaterline = true;
      if (e.cells[i] !== GRAIN || e.plantKind[i] !== WILLOW) continue;
      count++;
      column++;
      if (belowWaterline) submerged++;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    maxColumn=Math.max(maxColumn,column);
  }
  return { count, left, right, top, bottom, width: right - left + 1, height: bottom - top + 1, maxColumn, submerged };
}
function scatter(e, x, y, radius, pulses, spacing, wait) {
  e.rules.growth=0; // Measure loose grains even when they reach an actual planting bed.
  let placed = 0,absorbed=0;
  const oldReact=e.react;
  // Changing advection can bring a real water parcel to a slumping bank.
  // Count only witnessed conversions in which both original cells match the
  // recipe and the exact soil/sand cell becomes mud. No volume tolerance.
  e.react=function(a,b){
    const left=this.cells[a],right=this.cells[b],event=oldReact.call(this,a,b);
    if(event && (left===WATER&&[1,4].includes(right)||right===WATER&&[1,4].includes(left))){
      const water=left===WATER?a:b,soil=left===WATER?b:a;
      assert.equal(this.cells[water],0);assert.equal(this.cells[soil],15);absorbed++;
    }
    return event;
  };
  for (let i = 0; i < pulses; i++) {
    placed += e.paint(x, y, radius, WILLOW);
    advance(e, spacing);
  }
  advance(e, wait);
  const result = willow(e);
  e.react=oldReact;result.absorbed=absorbed;
  assert.equal(result.count, placed, 'every accepted propagule survives in this non-growing habitat');
  return result;
}

test('repeated real willow brush strokes disperse on the default island lake; the same dry brush makes a heap', (t) => {
  const wet = make(window.MatterLandscape.generate('hanging'));
  const dry = make(scene(416, 232, (x, y) => (y >= 177 ? WALL : 0)));
  const water = volume(wet, WATER);
  const lake = scatter(wet, 196, 156, 5, 50, 5, 220),
    land = scatter(dry, 196, 156, 5, 50, 5, 220);
  t.diagnostic(JSON.stringify({ lake, dry: land, water }));
  assert.ok(lake.left < 175 && lake.right > 224, 'seeds move to both sides of the brush');
  assert.ok(lake.width > land.width * 2);
  // The shoreline can slump, so extrema from different columns do not measure
  // the height of a pile. Count actual grains over the same footprint.
  assert.ok(lake.maxColumn < land.maxColumn * 0.65);
  assert.ok(lake.height < land.height);
  assert.ok(lake.submerged > lake.count * 0.12);
  assert.equal(land.submerged, 0);
  assert.ok(lake.top > 156, 'seeds cannot ride the thin falling jet back up to its spring');
  assert.equal(volume(wet, WATER)+lake.absorbed, water);
});

test('a radius-ten brush disperses a substantial load on the playable lake and in a matched clear basin', (t) => {
  // Use the same bank station as the radius-five player-input comparison.
  // The authored terrain around x208 can shed rock, soil and foliage into
  // the surface. Keep x208 as a separate controlled, unobstructed experiment.
  const flume = scene(416, 232, (x,y) => {
    if(y>=201 || ((x===132 || x===316) && y>=144)) return WALL;
    return y>=177 && x>132 && x<316 ? WATER : 0;
  });
  for(const [site,x,e] of [
    ['floating-island bank',196,make(window.MatterLandscape.generate('hanging'))],
    ['clear basin',208,make(flume)],
  ]){
    const dry=make(scene(416,232,(_x,y)=>y>=177?WALL:0));
    const before=volume(e,WATER);
    const result=scatter(e,x,168,10,26,6,360),control=scatter(dry,x,168,10,26,6,360);
    t.diagnostic(JSON.stringify({site,x,water:before,lake:result,dry:control}));
    assert.ok(result.count>400 && result.count>control.count);
    assert.ok(result.width>95 && result.width>2*control.width);
    assert.ok(result.left<control.left && result.right>control.right);
    assert.ok(result.submerged>80 && result.submerged>result.count*.25);
    assert.equal(control.submerged,0);
    assert.ok(result.top>=155);
    assert.equal(volume(e,WATER)+result.absorbed,before);
    if(site==='clear basin'){
      assert.equal(before,4392);
      assert.equal(result.absorbed,0);
      assert.equal(volume(e,WATER),4392);
    }
  }
});

test('the exact submerged brush cell receives an intact propagule; the same seed rises in water and sinks in oil', () => {
  for (const medium of [WATER, OIL]) {
    // One-pixel static well, with a closed stone floor and continuous side walls.
    const e = make(scene(15, 40, (x, y) => (x === 7 && y < 38 ? (y >= 10 ? medium : 0) : WALL)));
    const total = volume(e, medium);
    assert.equal(e.paint(7, 29, 0, WILLOW), 1);
    assert.equal(e.sample(7, 29), GRAIN);
    assert.equal(e.plantKind[29 * 15 + 7], WILLOW);
    const afterPlacement = willow(e);
    assert.equal(afterPlacement.top, 29);
    assert.equal(volume(e, medium), total);
    advance(e, 90);
    const settled = willow(e);
    assert.equal(settled.count, 1);
    assert.equal(volume(e, medium), total);
    if (medium === WATER) assert.ok(settled.top <= 11, 'a one-cell-wide supported column is not a free jet');
    else assert.equal(settled.top, 37);
  }
});

test('a sealed pool admits only its real free volume, stores its load below the waterline and reports when full', () => {
  const e = make(
    scene(28, 24, (x, y) => (x === 0 || x === 27 || y === 0 || y >= 23 ? WALL : y >= 7 ? WATER : 0)),
  );
  const water = volume(e, WATER),
    capacity = volume(e, 0);
  let placed = 0;
  for (let n = 0; n < capacity; n++) {
    // The submerged delivery point remains in the actual water body.
    const at = e.cells.lastIndexOf(WATER);
    placed += e.paint(at % e.width, Math.floor(at / e.width), 0, WILLOW);
    if (n % 8 === 0) advance(e, 2);
  }
  advance(e, 70);
  const result = willow(e);
  assert.equal(placed, capacity);
  assert.equal(result.count, placed);
  assert.ok(result.count > 26 && result.submerged > 0);
  assert.equal(volume(e, WATER), water);
  assert.equal(volume(e, 0), 0);
  const at = e.cells.indexOf(WATER),
    copy = e.snapshot();
  assert.equal(e.paint(at % e.width, Math.floor(at / e.width), 0, WILLOW), 0);
  assert.match(e.paintBlocked, /满|空间/);
  assert.deepEqual(e.snapshot(), copy);
});

test('a v2 sleeping surface pile wakes on load, and a moving v3 raft branches deterministically', () => {
  const original = scene(84, 44, (x, y) => (x === 0 || x === 83 || y >= 40 ? WALL : y >= 26 ? WATER : 0));
  const e = make(original);
  let planted = 0;
  for (let dy = 0; dy < 8; dy++)
    for (let x = 31 + dy; x <= 51 - dy; x++) planted += e.paint(x, 25 - dy, 0, WILLOW);
  e.active.fill(0);
  const legacy = e.snapshot();
  legacy.version = 2;
  e.restore(legacy);
  advance(e, 7);
  const fork = make(original);
  fork.restore(e.snapshot());
  advance(e, 100);
  advance(fork, 100);
  assert.deepEqual(fork.snapshot(), e.snapshot());
  const settled = willow(e);
  assert.equal(settled.count, planted);
  assert.ok(settled.width > 40 && settled.submerged > 10);
});

test('large brushes displace only real water even deep in a 416 by 232 tank', (t) => {
  const e = make(scene(416, 232, (x, y) => (x === 0 || x === 415 || y >= 229 ? WALL : y >= 30 ? WATER : 0)));
  const before = volume(e, WATER),
    start = performance.now(),
    placed = e.paint(208, 180, 20, WILLOW);
  const duration = performance.now() - start;
  assert.ok(placed > 50);
  assert.equal(willow(e).count, placed);
  assert.equal(volume(e, WATER), before);
  assert.ok(willow(e).top >= 160 && willow(e).bottom <= 200);
  t.diagnostic(
    'radius-20 underwater brush placed ' +
      placed +
      ' grains in ' +
      duration.toFixed(2) +
      ' ms, with ' +
      before +
      ' liquid cells conserved',
  );
});

test('a single willow displaces water; each water cell spent on the authored lake bank has a matching soil-to-mud contact', (t) => {
  const source = window.MatterLandscape.generate('hanging');
  const e = make(source);
  const life = new window.MatterSystems.Session(e, 'sandbox', 1729);
  for (let i = 0; i < 6; i++) {
    e.step();
    life.step();
  }
  const engineSave = e.snapshot(),
    lifeSave = life.snapshot();
  function glassMask(sim, addSeed) {
    const x = 196,
      y = 190,
      arms = [
        [-2, 0],
        [2, 0],
        [0, -2],
        [0, 2],
      ];
    sim.paint(x, y, 3, 0, 'erase');
    for (const [dx, dy] of arms) sim.paint(x + dx, y + dy, 1, 19);
    if (addSeed) assert.equal(sim.paint(x, y, 1, WILLOW), 1);
    for (const [dx, dy] of arms) sim.paint(x + dx, y + dy, 1, 0, 'erase');
    for (const [dx, dy] of arms) sim.paint(x + dx, y + dy, 1, WATER);
  }
  function inventory(sim) {
    const counts = new Uint32Array(window.MatterSim.elements.length);
    for (const id of sim.cells) counts[id]++;
    return counts;
  }
  const phases = [10, 12, 17, 35, 36, 47, 48, 143, 144, 145, 146, 147, 148, 149];
  for (const treatment of ['untouched', 'glass mask alone', 'one seed', 'one seed with a freshly exposed soil patch']) {
    const branch = make(source);
    branch.restore(engineSave);
    const fauna = new window.MatterSystems.Session(branch, 'sandbox', 1729, { initialize: false });
    fauna.restore(lifeSave);
    if (treatment !== 'untouched') glassMask(branch, treatment.startsWith('one seed'));
    if(treatment.endsWith('soil patch')){
      // The relaxed 1.3 shoreline may already be at equilibrium. Deliberately
      // expose dry soil in a wet pocket to exercise the positive reaction control.
      for(let x=186;x<191;x++){
        branch.paint(x,190,0,0,'erase');
        branch.paint(x,190,0,4);
      }
    }
    let before = inventory(branch),
      totalContacts = 0;
    const originals = branch.react;
    let contacts = 0;
    branch.react = function (a, b) {
      const aId = this.cells[a],
        bId = this.cells[b];
      const event = originals.call(this, a, b);
      if (event && ((aId === WATER && bId === 4) || (aId === 4 && bId === WATER))) {
        const soil = aId === 4 ? a : b,
          wet = aId === WATER ? a : b;
        assert.equal(this.cells[soil], 15);
        assert.equal(this.cells[wet], 0);
        contacts++;
      }
      return event;
    };
    for (let k = 0; k < 60; k++) {
      contacts = 0;
      branch.step();
      fauna.step();
      const after = inventory(branch);
      assert.equal(before[WATER] - after[WATER], contacts, 'each free-water loss is a witnessed absorption');
      assert.equal(before[4] - after[4], contacts, 'one soil cell per absorption');
      assert.equal(after[15] - before[15], contacts, 'one wet-mud product per absorption');
      for (const id of phases)
        assert.equal(after[id], before[id], 'no phase change in this ambient-temperature branch');
      totalContacts += contacts;
      before = after;
    }
    if (treatment.startsWith('one seed')) assert.equal(willow(branch).count, 1);
    if (treatment.endsWith('soil patch')) assert.ok(totalContacts>0,'the exposed soil must absorb real water');
    t.diagnostic(
      treatment +
        ': ' +
        totalContacts +
        ' absorptions, ' +
        before[WATER] +
        ' free water, ' +
        before[4] +
        ' soil, ' +
        before[15] +
        ' mud',
    );
  }
});
