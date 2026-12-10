'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
global.window = {};
require('../catalog.js');
require('../engine.js');
require('../systems.js');
const { Engine } = window.MatterSim,
  { Session } = window.MatterSystems;
const W = 2,
  MASONRY = 176,
  OIL = 11,
  BRINE = 35;
function make(width, height, read) {
  const cells = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) cells[y * width + x] = read(x, y);
  const ctx = { getImageData: () => ({ data: new Uint8ClampedArray(cells.length * 4) }), putImageData() {} };
  const e = new Engine(
    { getContext: () => ctx },
    { width, height, cells, colors: new Uint32Array(cells.length), seed: 294 },
  );
  const s = new Session(e, 'sandbox', 294, { initialize: false });
  e.onDiscover = (id) => s.observe(id);
  return { e, s };
}
const waterway = (width = 25, split = false) =>
  make(width, 16, (x, y) => {
    if (x === 0 || x === width - 1 || y >= 14 || (split && x === Math.floor(width / 2))) return MASONRY;
    if (y === 13) return W;
    return y >= 10 && (!split || x < Math.floor(width / 2)) ? OIL : 0;
  });
const count = (e, id) => e.cells.reduce((sum, v) => sum + (v === id), 0);
const run = (s, ticks) => {
  for (let t = 0; t < ticks; t++) s.advance();
};
function fishIn(s, x, y) {
  assert.equal(s.place('fish', x, y).ok, true);
  return s.agents.at(-1);
}
function skim(e) {
  for (let i = 0; i < e.cells.length; i++) if (e.cells[i] === OIL) e.write(i, 0);
}
function refresh(e) {
  for (let i = 0; i < e.cells.length; i++)
    if (e.cells[i] === W && e.oilResidue[i]) {
      e.write(i, 0);
      e.write(i, W);
    }
}
function dryTerminal() {
  const v = make(37, 26, (x, y) => (x === 0 || x === 36 || y >= 24 ? MASONRY : y >= 21 ? OIL : 0));
  assert.ok(v.s.place('resident', 18, 14).ok);
  return v;
}

test('subsurface oil residues alone in fresh water cause chronic injury and death with full breath and zero salt', (t) => {
  const { e, s } = waterway();
  run(s, 610);
  skim(e);
  const a = fishIn(s, 12, 13),
    seen = [];
  assert.equal(count(e, OIL), 0);
  assert.equal(count(e, BRINE), 0);
  const initial = window.MatterAquatic.sample(e, 12, 13);
  assert.ok(initial.wet && initial.oil >= 32);
  assert.equal(initial.salinity, 0);
  let time = 0;
  while (s.agents.includes(a) && time < 400) {
    s.advance();
    time++;
    assert.equal(a.breath, 90);
    assert.equal(a.salinity, 0);
    assert.equal(a.saltStress, 0);
    if ([1, 20, 60].includes(time)) seen.push([time, a.oilExposure, a.oilStress, a.health, a.condition]);
  }
  assert.equal(s.counters.oilDeaths, 1);
  assert.equal(s.counters.airDeaths, 0);
  assert.equal(s.counters.saltDeaths, 0);
  assert.ok(time > 45 && time < 400);
  t.diagnostic(JSON.stringify({ initialOil: initial.oil, trajectory: seen, deathAfter: time }));
});
test('fish recover in real replaced clean water and a saved exposed branch still dies from the retained pollution', () => {
  const original = waterway();
  run(original.s, 610);
  skim(original.e);
  const a = fishIn(original.s, 12, 13);
  run(original.s, 55);
  assert.ok(a.health < 100 && a.health > 50 && a.oilStress >= 70);
  const checkpoint = JSON.parse(
    JSON.stringify({ engine: original.e.snapshot(), systems: original.s.snapshot() }),
  );
  const saved = waterway();
  saved.e.restore(checkpoint.engine);
  saved.s.restore(checkpoint.systems);
  assert.deepEqual(saved.s.agents[0], a);
  const clean = waterway();
  clean.e.restore(checkpoint.engine);
  clean.s.restore(checkpoint.systems);
  refresh(clean.e);
  run(original.s, 180);
  run(saved.s, 180);
  let lowestHealth=clean.s.agents[0].health;
  for(let k=0;k<180;k++){
    const before=clean.s.agents[0].health;
    clean.s.advance();
    const recovering=clean.s.agents[0];
    assert.ok(recovering);
    if(recovering.oilStress>0)assert.ok(recovering.health<=before);
    lowestHealth=Math.min(lowestHealth,recovering.health);
  }
  assert.equal(saved.s.counters.oilDeaths, 1);
  assert.deepEqual(saved.e.snapshot(), original.e.snapshot());
  assert.deepEqual(saved.s.snapshot(), original.s.snapshot());
  const survivor = clean.s.agents[0];
  assert.ok(survivor);
  assert.equal(survivor.oilStress, 0);
  assert.ok(survivor.health>lowestHealth);
  assert.equal(survivor.condition, 'normal');
  assert.equal(clean.s.counters.oilDeaths, 0);
});
test('a solid barrier protects the adjacent clean chamber, while a pure brine control dies of salt and never acquires oil stress', () => {
  const { e, s } = waterway(43, true);
  run(s, 610);
  skim(e);
  const toxic = fishIn(s, 9, 13),
    protectedFish = fishIn(s, 33, 13);
  run(s, 270);
  assert.ok(!s.agents.includes(toxic));
  assert.ok(s.agents.includes(protectedFish));
  assert.equal(protectedFish.health, 100);
  assert.equal(protectedFish.oilStress, 0);
  assert.equal(s.counters.oilDeaths, 1);
  const brine = make(24, 16, (x, y) => (x === 0 || x === 23 || y >= 14 ? MASONRY : y >= 8 ? BRINE : 0));
  const saltFish = fishIn(brine.s, 10, 10);
  run(brine.s, 210);
  assert.equal(saltFish.oilStress, 0);
  assert.equal(brine.s.counters.saltDeaths, 1);
  assert.equal(brine.s.counters.oilDeaths, 0);
});
test('a fish confined immediately beside a one-pixel partition cannot sense oil through the wall with its tail', () => {
  const { e, s } = make(15, 16, (x, y) =>
    x === 0 || x === 10 || x >= 12 || y >= 14 ? MASONRY : y === 13 ? W : x < 10 && y >= 10 ? OIL : 0,
  );
  run(s, 610);
  const a = fishIn(s, 11, 13);
  assert.equal(window.MatterAquatic.sample(e, 11, 13).oil, 0);
  for (let t = 0; t < 230; t++) {
    s.advance();
    assert.equal(a.oilExposure, 0);
  }
  assert.ok(s.agents.includes(a));
  assert.equal(a.health, 100);
  assert.equal(a.oilStress, 0);
});
test('blocked plume pixels are excluded in each pose, but direct contact with the hot wall and an unobstructed hot pixel still hurt', () => {
  const { e, s } = make(23, 24, (x, y) => (x === 10 || y >= 22 ? MASONRY : x < 10 ? OIL : 0));
  for (let i = 0; i < e.cells.length; i++) if (e.cells[i] === OIL) e.temperature[i] = 650;
  for (const type of ['fish', 'resident', 'grazer']) {
    const a = s.spawn(type, 11, 18);
    for (const heading of [-1, 1])
      for (const tick of [0, 7]) {
        a.heading = heading;
        const quiet = s.environment(a, tick);
        assert.equal(quiet.oil, 0);
        assert.equal(quiet.heat, 0);
        for (let y = 0; y < 22; y++) e.temperature[y * e.width + 10] = 520;
        assert.ok(s.environment(a, tick).heat > 0, 'hot wall contact ' + type);
        for (let y = 0; y < 22; y++) e.temperature[y * e.width + 10] = 20;
      }
  }
  const exposed = s.spawn('grazer', 17, 19);
  exposed.heading = 1;
  const upper = Array.from({ length: 10 }, (_, dy) => 19 - dy).find(
    (y) => y < 16 && s.creatureAt(17, y) === exposed,
  );
  assert.ok(upper);
  e.write(upper * e.width + 17, 34);
  assert.ok(s.environment(exposed, s.tick).heat > 0);
});
test('a fish follows an open connecting channel away from pre-existing contaminated water', () => {
  const { e, s } = waterway(31, true);
  run(s, 610);
  skim(e);
  for (let y = 0; y < 13; y++) e.write(y * e.width + 15, 0);
  e.write(13 * e.width + 15, W);
  const a = fishIn(s, 14, 13);
  a.heading = -1;
  const first = window.MatterAquatic.sample(e, 14, 13).oil;
  run(s, 90);
  assert.ok(a.x > 15);
  assert.ok(window.MatterAquatic.sample(e, a.x, a.y).oil < first);
  assert.equal(a.health, 100);
});
test('a shallow slick oils land-animal feet without drowning them; short contact is reversible and sustained contact is toxic', (t) => {
  const bad = dryTerminal(),
    doomed = bad.s.agents[0];
  let ticks = 0,
    minBreath = 90,
    near = 0;
  while (bad.s.agents.includes(doomed) && ticks < 400) {
    bad.s.advance();
    ticks++;
    minBreath = Math.min(minBreath, doomed.breath);
    near = Math.max(near, doomed.oilExposure);
  }
  assert.equal(minBreath, 90);
  assert.equal(bad.s.counters.oilDeaths, 1);
  assert.equal(bad.s.counters.airDeaths, 0);
  assert.ok(ticks > 40);
  const brief = dryTerminal(),
    rescued = brief.s.agents[0];
  run(brief.s, 24);
  const hit = rescued.oilStress;
  assert.ok(hit > 0 && rescued.health === 100);
  skim(brief.e);
  run(brief.s, 140);
  assert.ok(brief.s.agents.includes(rescued));
  assert.equal(rescued.oilStress, 0);
  assert.equal(rescued.health, 100);
  t.diagnostic(JSON.stringify({ maxCoating: near, death: ticks, minBreath, shortExposure: hit }));
});
test('a fish body touching a surface slick responds before waterborne oil reaches its clean gill cell', () => {
  const { e, s } = waterway(),
    a = fishIn(s, 12, 13);
  assert.equal(e.oilResidue[13 * e.width + 12], 0);
  assert.equal(window.MatterAquatic.sample(e, 12, 13).oil, 0);
  s.advance();
  assert.ok(a.oilExposure > 25 && a.oilStress > 0);
  assert.equal(a.health, 100);
  assert.equal(a.breath, 90);
  assert.equal(a.saltStress, 0);
  skim(e);
  refresh(e);
  run(s, 50);
  assert.equal(a.oilStress, 0);
  assert.equal(a.health, 100);
});
test('oil-bearing water touching a wading resident causes chronic injury without a remaining free slick; deeper immersion can instead kill from lack of air', () => {
  for (const depth of [4, 5]) {
    const { e, s } = make(23, 22, (x, y) =>
      x === 0 || x === 22 || y >= 20 ? MASONRY : y >= 20 - depth ? W : y >= 8 ? OIL : 0,
    );
    run(s, 2200);
    skim(e);
    assert.equal(count(e, OIL), 0);
    assert.equal(count(e, BRINE), 0);
    assert.ok(s.place('resident', 11, 13).ok);
    const a = s.agents[0];
    let minBreath = 90,
      time = 0;
    for (; time < 500 && s.agents.includes(a); time++) {
      s.advance();
      minBreath = Math.min(minBreath, a.breath);
    }
    assert.ok(!s.agents.includes(a));
    if (depth === 4) {
      assert.equal(minBreath, 90);
      assert.equal(s.counters.oilDeaths, 1);
      assert.equal(s.counters.airDeaths, 0);
    } else {
      assert.equal(minBreath, 0);
      assert.equal(s.counters.airDeaths, 1);
      assert.equal(s.counters.oilDeaths, 0);
    }
  }
});
test('rain rinses a stained leaf into real water and soil; residual plus weathered units never change without collection', (t) => {
  function garden() {
    const v = make(23, 24, (x, y) => (x === 0 || x === 22 || y >= 22 ? MASONRY : y === 21 ? 37 : 0));
    v.e.rules.gravity = 0;
    v.e.paint(11, 20, 0, 38);
    run(v.s, 100);
    return v;
  }
  const rain = garden(),
    crown = 15 * rain.e.width + 11;
  rain.e.paint(11, 15, 0, OIL);
  run(rain.s, 12);
  rain.e.write(crown, 0);
  const leafId = rain.e.vegetation.organ[crown],
    initial = rain.e.vegetation.filmAt(crown).oilResidue;
  assert.equal(leafId, 38);
  assert.ok(initial > 10);
  const saved = rain.e.snapshot(),
    dry = garden();
  dry.e.restore(saved);
  dry.s.restore(rain.s.snapshot());
  rain.e.rules.growth = 0;
  dry.e.rules.growth = 0;
  rain.e.rules.gravity = dry.e.rules.gravity = 1;
  rain.e.rules.weather = 'rain';
  function inventory(e) {
    let arrived = 0,
      mass = e.oilWeathered;
    for (let i = 0; i < e.cells.length; i++) {
      mass += e.oilResidue[i];
      if (e.cells[i] === W) arrived += e.oilResidue[i];
    }
    for (const p of [...e.foliage.layers.values(),...e.vegetation.films.values()]) mass += p.oilResidue;
    return { mass, arrived };
  }
  const baseline = inventory(rain.e).mass;
  let peakRunoff = 0,
    contactTicks = 0;
  for (let k = 0; k < 520; k++) {
    rain.s.advance();
    dry.s.advance();
    if (rain.e.cells[crown] === W) contactTicks++;
    peakRunoff = Math.max(peakRunoff, inventory(rain.e).arrived);
  }
  const leafOil = (e) => e.vegetation.filmAt(crown)?.oilResidue || 0;
  const rainStats = inventory(rain.e),
    dryStats = inventory(dry.e);
  assert.equal(rainStats.mass, baseline);
  assert.equal(dryStats.mass, baseline);
  assert.ok(leafOil(rain.e) < leafOil(dry.e));
  assert.ok(contactTicks > 0 && peakRunoff > dryStats.arrived);
  t.diagnostic(
    JSON.stringify({
      afterSkim: initial,
      afterRain: leafOil(rain.e),
      dryControl: leafOil(dry.e),
      peakRunoff,
      contactTicks,
      retainedPlusWeathered: baseline,
    }),
  );
});
