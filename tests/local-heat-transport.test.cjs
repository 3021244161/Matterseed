'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
global.window = {};
require('../catalog.js');
require('../engine.js');
const { Engine } = window.MatterSim;
const WIDTH = 416,
  HEIGHT = 232,
  WATER = 2,
  WOOD = 5,
  FIRE = 6,
  OIL = 11,
  STEAM = 12,
  SMOKE = 20,
  WALL = 201;
function build(read = () => 0) {
  const size = WIDTH * HEIGHT,
    cells = new Uint8Array(size);
  for (let i = 0; i < size; i++) cells[i] = read(i % WIDTH, Math.floor(i / WIDTH));
  const ctx = {
    getImageData() {
      return { data: new Uint8ClampedArray(size * 4) };
    },
    putImageData() {},
  };
  return new Engine(
    { getContext: () => ctx },
    { width: WIDTH, height: HEIGHT, cells, colors: new Uint32Array(size), seed: 1948 },
  );
}
function advance(e, n) {
  for (let i = 0; i < n; i++) e.step();
}
function line(e, y, x1, x2, r, id) {
  for (let x = x1; x <= x2; x += Math.max(1, Math.floor(r * 0.65))) e.paint(x, y, r, id);
  e.paint(x2, y, r, id);
}
function inspect(e, left, right) {
  let fire = 0,
    steam = 0,
    burning = 0,
    hot = -273;
  for (let y = 0; y < e.height; y++)
    for (let x = left; x <= right; x++) {
      const i = y * e.width + x,
        id = e.cells[i];
      if (id === FIRE) fire++;
      if (id === STEAM) steam++;
      if (e.burning[i]) burning++;
      hot = Math.max(hot, e.temperature[i]);
    }
  return { fire, steam, burning, hot };
}
test('a real-size right-bank fire beside an unlevel 416-wide water surface does not launch hot gas to the far shore', (t) => {
  const e = build();
  line(e, 171, 0, 415, 3, WALL);
  line(e, 156, 0, 415, 12, WATER);
  advance(e, 70);
  line(e, 139, 16, 106, 7, WATER);
  const baseline = e.snapshot(),
    control = build();
  control.restore(baseline);
  e.paint(398, 142, 8, FIRE);
  const first = { rightFire: 0, rightSteam: null, leftFire: null, leftSteam: null };
  const motion = { water: 0, fire: 0, steam: 0 };
  for (let frame = 1; frame <= 110; frame++) {
    // Re-label parcels each step. A phase change ends the old label; the new
    // material is separately counted in its actual shoreline region.
    for (let i = 0; i < e.cells.length; i++)
      if ([WATER, FIRE, STEAM].includes(e.cells[i])) e.colors[i] = 0xffc00000 + i;
    e.step();
    control.step();
    for (let i = 0; i < e.cells.length; i++) {
      const back = e.colors[i] - 0xffc00000;
      if (back < 0 || back >= e.cells.length) continue;
      const id = e.cells[i],
        key = id === WATER ? 'water' : id === FIRE ? 'fire' : id === STEAM ? 'steam' : null;
      if (key)
        motion[key] = Math.max(
          motion[key],
          Math.abs((i % WIDTH) - (back % WIDTH)),
          Math.abs(Math.floor(i / WIDTH) - Math.floor(back / WIDTH)),
        );
    }
    const left = inspect(e, 0, 205),
      right = inspect(e, 300, 415);
    if (left.fire && first.leftFire === null) first.leftFire = frame;
    if (left.steam && first.leftSteam === null) first.leftSteam = frame;
    if (right.steam && first.rightSteam === null) first.rightSteam = frame;
    assert.equal(left.burning, 0);
    assert.ok(left.hot <= 21);
  }
  assert.equal(first.leftFire, null);
  assert.equal(first.leftSteam, null);
  assert.ok(first.rightSteam > 0);
  assert.ok(motion.water <= 6 && motion.fire <= 6 && motion.steam <= 6, JSON.stringify(motion));
  assert.deepEqual(inspect(control, 0, 415), { fire: 0, steam: 0, burning: 0, hot: 20 });
  t.diagnostic(JSON.stringify({ first, motion }));
});
test('underwater insertion moves tagged hot water and brine through real neighboring sites, not from the brush straight to the surface', () => {
  const e = build((x, y) =>
    x === 12 || x === 52 || y >= 210 ? WALL : x > 12 && x < 52 && y >= 82 ? WATER : 0,
  );
  const colors = [0xff432111, 0xff432112],
    start = [185 * WIDTH + 31, 184 * WIDTH + 31];
  e.write(start[1],35);
  for (let k = 0; k < 2; k++) {
    e.colors[start[k]] = colors[k];
    e.temperature[start[k]] = 70 + k;
  }
  assert.equal(e.paint(31, 185, 0, 113), 1);
  for (let k = 0; k < 2; k++) {
    const next = e.colors.indexOf(colors[k]);
    assert.ok(next >= 0);
    assert.equal(e.temperature[next], 70 + k);
    assert.ok(
      Math.abs((next % WIDTH) - (start[k] % WIDTH)) +
        Math.abs(Math.floor(next / WIDTH) - Math.floor(start[k] / WIDTH)) <=
        1,
    );
  }
});

test('deep insertion vents a hot air pocket locally; an enclosed hot pocket with no outlet keeps its heat and liquid', () => {
  const e = build((x, y) => (x === 90 && y >= 105 && y < 121 ? (y === 105 ? 0 : WATER) : WALL));
  const cap = 105 * WIDTH + 90,
    deep = 119 * WIDTH + 90;
  e.temperature[cap] = 414;
  window.MatterThermal.touch(e, cap);
  const old = e.snapshot();
  assert.equal(e.paint(90, 119, 0, 113), 0);
  assert.match(e.paintBlocked, /排气/);
  assert.deepEqual(e.snapshot(), old);
  e.write(cap + 1, 0);
  assert.equal(e.paint(90, 119, 0, 113), 1);
  assert.equal(e.cells[deep], 7);
  assert.equal(e.temperature[deep], 20);
  assert.equal(e.cells[cap], WATER);
  assert.equal(e.temperature[cap + 1], 414);
});
test('orthogonal heat conduction does not wrap from the last screen column to the next row', () => {
  const e = build();
  e.rules.gravity = 0;
  e.paint(415, 115, 0, 3);
  e.paint(0, 116, 0, 5);
  for (let frame = 0; frame < 90; frame++) {
    e.paint(415, 115, 0, 3, 'heat');
    e.step();
  }
  assert.equal(inspect(e, 0, 2).hot, 20);
  assert.equal(inspect(e, 0, 2).burning, 0);
  assert.ok(inspect(e, 414, 415).hot > 100);
});

test('fire on a two-bank wood, oil and soil bridge reaches successive sections over time, not the distant tree ahead of the front', (t) => {
  function terrain(mode, x, y) {
    if (mode === 'sealed' && x === 344) return WALL;
      if (y >= 201) return 176;
    const bank = x < 47 || x > 366;
      if (bank && y >= 151) return y < 156 ? 4 : 176;
    if (!bank && y >= 175) return WATER;
    const span = x >= 24 && x <= 394 && (mode !== 'gap' || x < 340 || x > 361);
    if (span && y >= 148 && y <= 150) return WOOD;
    if (span && y === 147) return x % 31 < 4 ? 4 : OIL;
    if (((x >= 23 && x <= 26) || (x >= 385 && x <= 388)) && y >= 121 && y < 148) return WOOD;
    if ((Math.abs(x - 25) < 12 || Math.abs(x - 386) < 12) && y >= 118 && y <= 125) return 8;
    return 0;
  }
  const history = {};
  for (const mode of ['open', 'gap', 'sealed', 'unlit']) {
    const e = build((x, y) => terrain(mode, x, y)),
      first = [null, null, null, null];
    const bands = [
      [380, 398],
      [355, 363],
      [320, 328],
      [15, 36],
    ];
    // Soil islands on the deck interrupt the exposed oil. Give the wood
    // fire time to advance around them before checking the far segment.
    for (let step = 1; step <= 800; step++) {
      if (mode !== 'unlit' && step <= 25 && step % 3 === 1) e.paint(385, 144, 4, FIRE);
      e.step();
      for (let j = 0; j < bands.length; j++) {
        if (first[j] !== null) continue;
        for (let y = 112; y < 155; y++)
          for (let x = bands[j][0]; x <= bands[j][1]; x++) {
            if (e.burning[y * WIDTH + x]) first[j] = step;
          }
      }
    }
    if (mode === 'open') assert.ok(first[0] > 0 && first[1] > first[0] && first[2] > first[1]);
    if (mode === 'gap' || mode === 'sealed')
      assert.equal(first[2], null, 'fuel beyond the break remains unlit');
    if (mode === 'unlit') assert.deepEqual(first, [null, null, null, null]);
    assert.equal(first[3], null, mode + ' far-bank tree');
    if (mode === 'sealed') assert.equal(inspect(e, 0, 325).hot, 20);
    history[mode] = first;
  }
  t.diagnostic(JSON.stringify(history));
});

test('a hot oil parcel and the gases displaced by its unlevel surface move locally in both directions', () => {
  const e = build((x, y) => (y >= 192 ? WALL : y >= 175 ? WATER : y >= 170 ? OIL : 0));
  line(e, 167, 12, 108, 6, OIL);
  for (let t = 0; t < 75; t++) {
    if (t < 8 && t % 2 === 0) e.paint(392, 164, 7, FIRE);
    for (let i = 0; i < e.cells.length; i++)
      if ([OIL, FIRE, STEAM, SMOKE].includes(e.cells[i])) e.colors[i] = 0xffc00000 + i;
    e.step();
    for (let i = 0; i < e.cells.length; i++) {
      const origin = e.colors[i] - 0xffc00000;
      if (origin < 0 || origin >= e.cells.length || ![OIL, FIRE, STEAM, SMOKE].includes(e.cells[i])) continue;
      assert.ok(
        Math.abs((i % WIDTH) - (origin % WIDTH)) <= 6 &&
          Math.abs(Math.floor(i / WIDTH) - Math.floor(origin / WIDTH)) <= 6,
      );
    }
    assert.equal(inspect(e, 0, 155).burning, 0);
  }
});

test('a warm tagged water parcel does reach downstream stations, with a measurable travel time', (t) => {
  const floor = (x) => Math.min(229, 62 + Math.max(0, 395 - x));
  const e = build((x, y) => (y >= floor(x) ? WALL : 0));
  const x = 375,
    y = floor(x) - 2,
    i = y * WIDTH + x,
    mark = 0xff2468ab;
  e.paint(x, y, 0, WATER);
  e.colors[i] = mark;
  // Known input temperature for this advection-only experiment. The other
  // tests start the actual fire brush and measure new steam or burning fuel.
  e.temperature[i] = 85;
  window.MatterThermal.touch(e, i);
  const gates = [366, 350, 331],
    arrivals = [];
  for (let tick = 1; tick <= 90; tick++) {
    e.step();
    const at = e.colors.indexOf(mark);
    assert.notEqual(at, -1);
    if (arrivals.length < gates.length && at % WIDTH <= gates[arrivals.length])
      arrivals.push([tick, e.temperature[at]]);
  }
  assert.equal(arrivals.length, 3);
  assert.ok(arrivals[0][0] >= 4 && arrivals[0][1] > 20);
  assert.ok(arrivals[1][0] > arrivals[0][0] && arrivals[2][0] > arrivals[1][0]);
  assert.equal(inspect(e, 0, 100).hot, 20);
  t.diagnostic(JSON.stringify({ gates, arrivals }));
});
