'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
global.window = {};
require('../catalog.js');
require('../engine.js');
require('../systems.js');
const { Engine } = window.MatterSim;
const AIR = 0,
  SAND = 1,
  WATER = 2,
  STONE = 3,
  SEED = 7,
  OIL = 11,
  PUMICE = 51;
const width = 29,
  height = 32,
  bottom = 28,
  surface = 13,
  center = 14;
const mass = (e, id) => e.cells.reduce((sum, v) => sum + Number(v === id), 0);
function tank({ layers = 1, material = SEED, medium = WATER, narrow = false, dry = false } = {}) {
  const cells = new Uint8Array(width * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      let id = AIR;
      if (y >= bottom || x === 0 || x === width - 1 || (narrow && x !== center)) id = STONE;
      else if (y >= surface) id = dry ? STONE : medium;
      else if (y >= surface - layers) id = material;
      cells[y * width + x] = id;
    }
  const ctx = {
    getImageData() {
      return { data: new Uint8ClampedArray(width * height * 4) };
    },
    putImageData() {},
  };
  const e = new Engine(
    { getContext: () => ctx },
    { cells, colors: new Uint32Array(cells.length), width, height, seed: 5101 },
  );
  e.rules.growth = 0;
  return e;
}
function descend(e, foot, weight, steps) {
  const rows = [],
    exchanges = [];
  for (let t = 0; t < steps; t++) {
    e.step();
    const result = e.fluids.pressSurface(center, foot + 1, weight);
    if (result.passable) foot++;
    if (result.moved) exchanges.push(result.moved);
    rows.push(foot);
  }
  return { foot, rows, exchanges };
}
test('one and two rows of floating propagules yield to a deer, resident or machine while every grain and water parcel survives', (t) => {
  for (const [layers, material, weight] of [
    [1, SEED, 8],
    [2, SEED, 8],
    [1, PUMICE, 8],
    [2, PUMICE, 14],
  ]) {
    const e = tank({ layers, material });
    const originalGrains = mass(e, material),
      originalWater = mass(e, WATER);
    const initial = surface - layers - 1;
    const light = e.fluids.pressSurface(center, initial + 1, 1);
    assert.equal(light.floating, true);
    assert.equal(light.moved, 0);
    assert.equal(light.passable, false);
    assert.equal(
      light.capacity,
      layers * (e.materialProperties[WATER].density - e.materialProperties[material].density),
    );
    const heavy = descend(e, initial, weight, 42);
    assert.ok(heavy.exchanges.length > 0);
    assert.equal(heavy.foot, bottom - 1);
    assert.ok(heavy.rows.every((y, i) => y < bottom && (i === 0 || y - heavy.rows[i - 1] <= 1)));
    assert.equal(mass(e, material), originalGrains);
    assert.equal(mass(e, WATER), originalWater);
    t.diagnostic(
      JSON.stringify({
        layers,
        material,
        weight,
        originalGrains,
        originalWater,
        finalFoot: heavy.foot,
        bed: bottom,
        pressureSteps: heavy.exchanges.length,
      }),
    );
  }
});
test('load support depends on density contrast; dry grains, dry sand and rigid walls cannot be traversed', () => {
  const dense = tank({ material: PUMICE, medium: WATER }),
    thin = tank({ material: PUMICE, medium: OIL });
  const a = dense.fluids.pressSurface(center, surface - 1, 1);
  const b = thin.fluids.pressSurface(center, surface - 1, 1);
  assert.ok(a.floating && a.capacity > 0);
  assert.equal(b.floating, false);
  for (const material of [SEED, SAND]) {
    const dry = tank({ material, dry: true, layers: 2 }),
      before = dry.cells.slice();
    const r = dry.fluids.pressSurface(center, surface - 2, 100);
    assert.equal(r.passable, false);
    assert.equal(r.moved, 0);
    assert.equal(r.floating, false);
    assert.deepEqual(dry.cells, before);
  }
  const e = tank();
  assert.equal(e.fluids.pressSurface(center, bottom, 1000).passable, false);
  e.rules.gravity = 0;
  assert.equal(e.fluids.pressSurface(center, surface - 1, 1000).moved, 0);
});
test('local displacement moves intact marked grains one orthogonal step at a time, even when side exits are sealed', () => {
  const e = tank({ layers: 2, narrow: true }),
    id = (surface - 2) * width + center;
  const first = id,
    second = id + width;
  e.plantKind[first] = 113;
  e.plantKind[second] = 38;
  e.growthAge[first] = 9;
  e.growthAge[second] = 5;
  e.moisture[first] = 43;
  e.moisture[second] = 69;
  const originalWater = mass(e, WATER),
    beforeColors = [e.colors[first], e.colors[second]];
  const pairs = [],
    swap = e.swap.bind(e);
  e.swap = (i, j) => {
    pairs.push([i, j]);
    return swap(i, j);
  };
  const r = e.fluids.pressSurface(center, surface - 2, 12);
  assert.equal(r.passable, true);
  assert.equal(r.moved, 2);
  assert.equal(e.cells[first], WATER);
  assert.deepEqual([e.plantKind[second], e.plantKind[second + width]], [113, 38]);
  assert.deepEqual([e.growthAge[second], e.growthAge[second + width]], [9, 5]);
  assert.deepEqual([e.moisture[second], e.moisture[second + width]], [43, 69]);
  assert.deepEqual([e.colors[second], e.colors[second + width]], beforeColors);
  assert.equal(mass(e, WATER), originalWater);
  assert.equal(mass(e, SEED), 2);
  assert.ok(pairs.every(([i, j]) => Math.abs(i - j) === width));
  const last = (bottom - 1) * width + center;
  // Force the same confined pair down until it touches the actual rock floor.
  for (let occupied = second; occupied < last - width; occupied += width) {
    e.fluids.pressSurface(center, Math.floor(occupied / width), 100);
  }
  const before = e.cells.slice(),
    blocked = e.fluids.pressSurface(center, bottom - 2, 100);
  assert.equal(blocked.passable, false);
  assert.equal(blocked.moved, 0);
  assert.deepEqual(e.cells, before);
});
test('an unloaded sheet and a restored branch retain their own pressure histories', () => {
  const unloaded = tank({ layers: 2 }),
    loaded = tank({ layers: 2 });
  const initial = surface - 3;
  const start = loaded.snapshot();
  const trial = descend(loaded, initial, 14, 5);
  for (let i = 0; i < 5; i++) unloaded.step();
  assert.ok(trial.foot > initial);
  assert.notDeepEqual(loaded.cells, unloaded.cells);
  const checkpoint = loaded.snapshot(),
    branch = tank({ layers: 2 });
  branch.restore(checkpoint);
  const end = descend(loaded, trial.foot, 14, 24),
    copy = descend(branch, trial.foot, 14, 24);
  assert.deepEqual(copy, end);
  assert.deepEqual(branch.snapshot(), loaded.snapshot());
  loaded.restore(start);
  assert.equal(mass(loaded, SEED), 2 * (width - 2));
});

test('placed deer, settlers and pumps breach the seeded water surface and meet the actual floor in a complete game session', () => {
  for (const type of ['grazer', 'resident', 'pump']) {
    const e = tank({ layers: 2 }),
      s = new window.MatterSystems.Session(e, 'sandbox', 5101, { initialize: false });
    const water = mass(e, WATER),
      start = surface - 3;
    assert.equal(s.place(type, center, start).ok, true);
    const entity = type === 'pump' ? s.devices[0] : s.agents[0];
    let deepest = start;
    for (let t = 0; t < 80; t++) {
      s.advance();
      deepest = Math.max(deepest, entity.y);
    }
    assert.equal(deepest, bottom - 1, type + ' reached the real floor');
    assert.equal(mass(e, WATER), water);
    if (type === 'pump') assert.equal(mass(e, SEED), 2 * (width - 2));
  }
});

test('a continuously occupied one-cell chute keeps the compressed grain below the passenger until actual bedrock blocks it', () => {
  const e = tank({ layers: 1, narrow: true }),
    water = mass(e, WATER);
  e.occupiedSurface = new Uint8Array(e.cells.length);
  let foot = surface - 2;
  for (let t = 0; t < 30; t++) {
    e.occupiedSurface.fill(0);
    e.occupiedSurface[foot * width + center] = 1;
    e.step();
    const next = e.fluids.pressSurface(center, foot + 1, 12);
    if (next.passable) foot++;
    const grain = e.cells.indexOf(SEED);
    assert.ok(Math.floor(grain / width) > foot, 'the displaced grain never rises through the passenger');
  }
  assert.equal(foot, bottom - 2);
  assert.equal(e.sample(center, bottom - 1), SEED);
  assert.equal(mass(e, WATER), water);
});
