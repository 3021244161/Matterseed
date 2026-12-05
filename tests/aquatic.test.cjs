'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
global.window = {};
require('../catalog.js');
require('../engine.js');
require('../systems.js');
const fish = window.MatterAquatic;
const WATER = 2,
  MASONRY = 176,
  SALT = 13,
  BRINE = 35;
function tank(w = 28, h = 21, read) {
  const cells = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      cells[y * w + x] = x === 0 || x === w - 1 || y >= h - 2 ? MASONRY : read ? read(x, y) : y >= 6 ? WATER : 0;
    }
  const ctx = {
    getImageData() {
      return { data: new Uint8ClampedArray(w * h * 4) };
    },
    putImageData() {},
  };
  const e = new window.MatterSim.Engine(
    { getContext: () => ctx },
    { width: w, height: h, seed: 789, cells, colors: new Uint32Array(w * h) },
  );
  const s = new window.MatterSystems.Session(e, 'sandbox', 789, { initialize: false });
  e.onDiscover = (id) => s.observe(id);
  return { e, s };
}
const advance = (s, n) => {
  for (let t = 0; t < n; t++) s.advance();
};
const amount = (e, id) => e.cells.reduce((sum, v) => sum + Number(v === id), 0);
function release(s, x, y) {
  assert.ok(s.place('fish', x, y).ok);
  return s.agents.at(-1);
}
function salineTank() {
  const v = tank(14, 14, (x, y) => (y >= 6 ? WATER : 0)),
    { e, s } = v;
  for (let i = 0; i < 80 && amount(e, WATER); i++) {
    for (let x = 1; x < 13; x++) if (e.sample(x, 5) === 0) e.paint(x, 5, 0, SALT);
    advance(s, 2);
  }
  assert.ok(s.seen.has('dissolve'));
  assert.ok(amount(e, BRINE) > 60);
  return v;
}
test('a freshwater fish swims and eats real algae, while a stranded fish falls, exhausts its breath and dies', () => {
  const { e, s } = tank(),
    a = release(s, 10, 12);
  e.rules.growth = 0; // Isolate grazing from simultaneous algal regrowth.
  for (let x = 8; x < 17; x++) e.write(13 * e.width + x, 39);
  const start = { x: a.x, y: a.y };
  advance(s, 220);
  assert.ok(s.agents.includes(a));
  assert.ok(a.health === 100 && a.breath === 90 && a.saltStress === 0);
  assert.ok(s.counters.fed > 0);
  assert.ok(amount(e, 39) < 9);
  assert.ok(a.x !== start.x || a.y !== start.y);
  const dry = tank(20, 18, () => 0),
    stranded = release(dry.s, 8, 2);
  advance(dry.s, 16);
  assert.equal(stranded.y, 15);
  assert.ok(stranded.breath < 90 && stranded.health === 100);
  advance(dry.s, 100);
  assert.equal(dry.s.agents.length, 0);
  assert.equal(dry.s.counters.airDeaths, 1);
});
test('one dissolved salt grain salinizes the connected tank and causes prolonged fish exposure', () => {
  const { e, s } = tank(35, 23),
    a = release(s, 16, 10),
    fresh = amount(e, WATER);
  e.paint(16, 5, 0, SALT);
  advance(s, 45);
  assert.ok(s.seen.has('dissolve'));
  assert.equal(amount(e, BRINE), fresh);
  assert.equal(amount(e, WATER), 0);
  assert.ok(s.agents.includes(a) && a.saltStress > 0);
  assert.equal(fish.sample(e, a.x, a.y).salinity, 100);
  advance(s, 180);
  assert.equal(s.counters.saltDeaths, 1);
});
test('the gill cell determines exposure even before adjacent fresh and saline water mix', () => {
  const {e, s} = tank(12, 16, (x, y) => y >= 5 ? BRINE : 0);
  const i = 9 * e.width + 6;
  e.write(i, WATER);
  assert.equal(fish.sample(e, 6, 9).inBrine, false);
  assert.equal(fish.sample(e, 7, 9).inBrine, true);
  const a = release(s, 6, 9);
  const old = s.snapshot();
  old.agents[0].salinity = 73;
  s.restore(old);
  assert.equal(s.agents[0].salinity, 73, 'paused historical diagnostics round trip');
  assert.equal(s.agents[0].id, a.id);
  s.advance();
  assert.equal(s.agents[0].saltStress, 3);
  assert.equal(s.agents[0].salinity, 100);
});
test('fish in fresh and saline chambers separated by a sealed wall have opposite outcomes', () => {
  const { e, s } = tank(31, 22, (x, y) => (x === 15 ? MASONRY : y >= 5 ? (x < 15 ? WATER : BRINE) : 0));
  assert.equal(fish.sample(e, 14, 12).salinity, 0);
  assert.equal(fish.sample(e, 16, 12).salinity, 100);
  const left = release(s, 13, 12),
    right = release(s, 17, 12);
  advance(s, 12);
  assert.equal(right.health, 100);
  assert.ok(right.saltStress > 0);
  assert.equal(left.saltStress, 0);
  advance(s, 200);
  assert.equal(s.counters.saltDeaths, 1);
  assert.ok(s.agents.includes(left));
  assert.ok(!s.agents.includes(right));
  assert.equal(left.health, 100);
  assert.ok(left.x < 15);
});
test('real salt-water contact causes chronic damage; removing the brine permits recovery rather than delayed salt death', (t) => {
  const { e, s } = salineTank(),
    a = release(s, 7, 9),
    seen = [];
  for (let i = 0; i < 45; i++) {
    s.advance();
    if ([0, 10, 24, 44].includes(i)) seen.push([i + 1, a.health, a.saltStress, a.salinity]);
  }
  assert.ok(a.health > 0 && a.health < 100);
  assert.ok(a.saltStress >= 65);
  const low = a.health;
  // A water change removes actual brine (and undissolved excess salt), then
  // replaces each brine parcel with fresh water, leaving fish state untouched.
  for (let i = 0; i < e.cells.length; i++) {
    if (e.cells[i] === BRINE) e.write(i, WATER);
    else if (e.cells[i] === SALT) e.write(i, 0);
  }
  advance(s, 180);
  assert.ok(s.agents.includes(a));
  assert.equal(a.saltStress, 0);
  assert.ok(a.health > low);
  assert.equal(s.counters.saltDeaths, 0);
  const lethal = salineTank(),
    b = release(lethal.s, 7, 9);
  let time = 0;
  while (lethal.s.agents.includes(b) && time < 300) {
    lethal.s.advance();
    time++;
  }
  assert.ok(time > 45 && time < 300);
  assert.equal(lethal.s.counters.saltDeaths, 1);
  t.diagnostic(
    JSON.stringify({ trajectory: seen, healthAfterWaterChange: a.health, continuousBrineDeathTick: time }),
  );
});
test('salt exposure, pose and autonomous movement are reproducible after branching an active fish', () => {
  const original = salineTank(),
    a = release(original.s, 6, 9);
  advance(original.s, 30);
  assert.ok(a.saltStress > 0);
  const clone = tank(14, 14);
  clone.e.restore(original.e.snapshot());
  clone.s.restore(original.s.snapshot());
  advance(original.s, 25);
  advance(clone.s, 25);
  assert.deepEqual(clone.e.snapshot(), original.e.snapshot());
  assert.deepEqual(clone.s.snapshot(), original.s.snapshot());
  assert.notDeepEqual(fish.pose(a, 0), fish.pose(a, 5));
  assert.ok(fish.pose(a, 0).some((pixel) => pixel[2] === 'e'));
});

test('live contact on a tail pixel damages the fish even while the central gill cell remains cool', () => {
  const { e, s } = tank(),
    a = release(s, 14, 12),
    tail = fish.pose(a, s.tick).find((p) => Math.abs(p[0]) >= 4 && p[2] === 't');
  assert.ok(tail);
  const i = (a.y + tail[1]) * e.width + a.x + tail[0];
  e.write(i, 34);
  assert.equal(e.temperature[a.y * e.width + a.x], 20);
  s.advance();
  assert.ok(a.health < 100);
  assert.equal(a.condition, 'heat');
});
