'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {cultivate,baseBiology}=require('./greenhouse.cjs');
global.window = {};
require('../catalog.js');
require('../engine.js');
require('../landscape.js');
const {Engine, elements, recipes} = window.MatterSim;

function world(width = 24, height = 18, seed = 512, callback = () => {}) {
  const ctx = {
    drawImage() {},
    putImageData(frame) { this.frame = frame; },
    getImageData() { return {data: new Uint8ClampedArray(width * height * 4)}; }
  };
  const canvas = {getContext: () => ctx};
  const scene = {width, height, seed, cells: new Uint8Array(width * height), colors: new Uint32Array(width * height)};
  return new Engine(canvas, scene, callback);
}

function advance(engine, steps) {
  for (let i = 0; i < steps; i++) engine.step();
}

function memoryCanvas() {
  const context = {
    createImageData(w, h) { return {data: new Uint8ClampedArray(w * h * 4)}; },
    getImageData() { return {data: this.image.data.slice()}; },
    putImageData(image) { this.image = image; },
    drawImage(background) { this.image = background.getContext('2d').image; }
  };
  return {getContext: () => context};
}

test('each paintable material has an ID, properties and at least one described use', () => {
  assert.equal(elements.length, 202);
  for (const [i, element] of elements.entries()) {
    assert.equal(element.id, i);
    assert.ok(element.name && element.english && element.category && element.state && element.description);
    assert.match(element.color, /^#[0-9a-f]{6}$/i);
  }
  assert.equal(new Set(recipes.map(recipe => recipe.id)).size, recipes.length);
  for (const recipe of recipes) {
    assert.ok(recipe.inputs.every(i => elements[i]));
    assert.ok(elements[recipe.output]);
  }
});

test('powder falls, slides to the floor, and keeps its individual color', () => {
  const sim = world();
  for (let x = 0; x < sim.width; x++) sim.paint(x, 12, 0, 201);
  for (let y = 13; y < sim.height; y++) for (const x of [0, sim.width-1]) sim.paint(x,y,0,201);
  sim.paint(12, 1, 0, 1);
  const color = sim.colors[sim.width + 12];
  advance(sim, 30);
  assert.equal(sim.sample(12, 11), 1);
  assert.equal(sim.sample(12, 12), 201);
  assert.equal(sim.colors[11 * sim.width + 12], color);
  sim.paint(12, 12, 0, 0, 'erase');
  advance(sim, 15);
  assert.equal(sim.sample(12, 17), 1);
});

test('identical seeds reproduce scene pixels; the valley retains its bedrock as loose material settles', () => {
  global.document = {createElement: memoryCanvas};
  const generate = seed => window.MatterLandscape.generate('valley', 416, 232, seed);
  const scene = generate(1006);
  const second = generate(1006);
  assert.deepEqual(second.cells, scene.cells);
  assert.deepEqual(second.colors, scene.colors);
  assert.notDeepEqual(generate(1009).cells, scene.cells);
  assert.throws(() => generate(-1), /种子/);
  const sim = new Engine(memoryCanvas(), scene);
  advance(sim, 600);
  for(const id of [3,4,5,8,14]){
    const layered=[...sim.foliage.layers.values()].filter(leaf=>leaf.id===id).length;
    assert.equal(sim.cells.filter(v=>v===id).length+layered+[...sim.vegetation.groups.values()].reduce((n,p)=>n+sim.vegetation.pixels(p).filter(row=>row[2]===id).length,0),scene.cells.filter(v=>v===id).length);
  }
  assert.deepEqual(sim.cells.slice(-sim.width),scene.cells.slice(-sim.width));
  assert.deepEqual(sim.colors.slice(-sim.width),scene.colors.slice(-sim.width));
  let unchanged=0,terrain=0;
  for(let i=0;i<sim.cells.length;i++)if(scene.cells[i] && ![5,8,18,38].includes(scene.cells[i])){
    terrain++;if(scene.cells[i]===sim.cells[i]&&scene.colors[i]===sim.colors[i])unchanged++;
  }
  // Unsupported native scree is meant to settle; check the distinct mine
  // openings as well as the bulk of the editable landscape.
  assert.ok(unchanged > terrain * .88);
  for(const [left,right,roof,floor] of [[18,105,169,205],[313,371,178,210]]){
    let initialOpening=0,stillOpen=0;
    for(let y=roof;y<=floor;y++)for(let x=left;x<=right;x++){
      const i=y*sim.width+x;
      if(!scene.cells[i]){initialOpening++;if(!sim.cells[i])stillOpen++;}
    }
    assert.ok(initialOpening>500 && stillOpen>=initialOpening*.45);
  }
  const rock = sim.cells.indexOf(3), y = Math.floor(rock / sim.width);
  assert.notEqual(rock, -1);
  sim.paint(rock % sim.width, y, 0, 0, 'erase');
  sim.render();
  assert.equal(sim.sample(rock % sim.width, y), 0);
  assert.equal(sim.pixels[rock], sim.backdrop[rock]);
});

test('painting clips to boundaries, honors resource quota, and only charges changed targets', () => {
  const sim = world();
  assert.equal(sim.paint(0, 0, 3, 3, 'brush', 4), 4);
  assert.equal(sim.cells.filter(id => id === 3).length, 4);
  assert.equal(sim.paint(0, 0, 0, 7), 0);
  assert.equal(sim.paint(-8, 0, 3, 1), 0);
  assert.equal(sim.paint(0, 0, 3, 0, 'erase', 2), 2);
  assert.equal(sim.sample(-1, 0), 0);
  assert.equal(sim.sample(sim.width, 0), 0);
});

test('connected water columns equalize through a buried U-pipe and preserve their volume', () => {
  const sim = world(20, 20);
  for (let y = 2; y <= 15; y++) {
    sim.paint(4, y, 0, 201);
    sim.paint(12, y, 0, 201);
    if (y < 14) { sim.paint(6, y, 0, 201); sim.paint(10, y, 0, 201); }
  }
  for (let x = 4; x <= 12; x++) {
    sim.paint(x, 15, 0, 201);
    if (x >= 6 && x <= 10) sim.paint(x, 13, 0, 201);
  }
  for(let y=16;y<sim.height;y++)sim.paint(4,y,0,201);
  for(let x=4;x<=12;x++)sim.paint(x,1,0,201);
  for (let x = 5; x <= 11; x++) sim.paint(x, 14, 0, 2);
  for (let y = 6; y < 14; y++) sim.paint(5, y, 0, 2);
  advance(sim, 50);
  assert.equal(sim.cells.filter(id => id === 2).length, 15);
  for (const x of [5, 11]) {
    assert.equal(sim.sample(x, 9), 0);
    assert.equal(sim.sample(x, 10), 2);
  }
});

test('water sinks below oil and rising gas cannot cross a solid ceiling', () => {
  const sim = world(11, 12);
  for (let y = 0; y < 12; y++) for (const x of [4, 6]) sim.paint(x, y, 0, 201);
  sim.paint(5, 11, 0, 201);
  sim.paint(5, 3, 0, 201);
  sim.paint(5, 10, 0, 11);
  sim.paint(5, 8, 0, 2);
  sim.paint(5, 7, 0, 20);
  advance(sim, 12);
  assert.equal(sim.sample(5, 10), 2);
  assert.equal(sim.sample(5, 9), 11);
  assert.equal(sim.sample(5, 4), 20);
});

test('clear and zero-gravity settings permit stable experiments; gravity and snow change results', () => {
  const sim = world();
  sim.rules.gravity = 0;
  sim.paint(4, 2, 0, 1);
  advance(sim, 6);
  assert.equal(sim.sample(4, 2), 1);
  sim.rules.gravity = .5;
  advance(sim, 4);
  assert.equal(sim.sample(4, 4), 1);
  sim.rules.gravity = 2;
  sim.step();
  assert.equal(sim.sample(4, 6), 1);
  sim.rules.weather = 'snow';
  advance(sim, 12);
  assert.ok(sim.cells.some(id => id === 17));
});

test('pausing growth holds real planted acorns and duckweed, while material processing continues', () => {
  const seen = [];
  const sim = world(30, 16, 15, id => seen.push(id));
  sim.rules = {gravity: 0, growth: 0, weather: 'clear'};
  sim.paint(4, 7, 0, 37);
  sim.paint(4, 6, 0, 105);
  sim.write(6*sim.width+12,122);
  sim.paint(12, 7, 0, 37);
  sim.paint(13, 6, 0, 2);
  sim.paint(21, 6, 0, 9);
  sim.paint(22, 6, 0, 1);
  advance(sim, 16);
  assert.equal(sim.sample(4, 6), 105);
  assert.equal(sim.sample(4, 7), 37);
  assert.equal(sim.sample(13, 6), 2);
  assert.ok(seen.includes('vitrify'));
  assert.equal(seen.includes('contact-37-105'), false);
  const saved = sim.snapshot();
  const restored = world(30, 16);
  restored.restore(saved);
  advance(restored, 8);
  assert.equal(restored.sample(4, 6), 105);
  restored.rules.growth = 1;
  advance(restored, 120);
  assert.ok([...restored.vegetation.groups.values()].some(p=>p.kind===106 && p.mature));
  assert.equal(restored.sample(13, 6), 122);
});

test('doubled growth shortens the time from sowing to the mature plant', () => {
  function planted(speed) {
    const sim = world();
    sim.rules.gravity = 0;
    sim.rules.growth = speed;
    sim.paint(4, 7, 0, 37); sim.paint(4, 6, 0, 105);
    return sim;
  }
  const normal = planted(1), fast = planted(2);
  advance(normal,42); advance(fast,42);
  assert.ok(![...normal.vegetation.groups.values()].some(p=>p.kind===106 && p.mature));
  assert.ok([...fast.vegetation.groups.values()].some(p=>p.kind===106 && p.mature));
  advance(normal,48);
  assert.ok([...normal.vegetation.groups.values()].some(p=>p.kind===106 && p.mature));
});

test('direct watering stores actual water and seeds during a growth pause', () => {
  const sim = world();
  sim.rules.growth = 0;
  sim.rules.gravity = 0;
  sim.paint(5, 8, 0, 37);
  sim.paint(5, 7, 0, 7);
  assert.equal(sim.paint(5, 7, 0, 2, 'brush', 1), 1);
  advance(sim, 12);
  assert.equal(sim.sample(5, 7), 7);
  assert.equal(sim.cells.filter(id => id === 2).length, 1);
  sim.rules.growth = 2;
  advance(sim, 28);
  assert.ok(sim.vegetation.organ.includes(8));
});

test('floating-island waterfall circulates real lake water and resumes a deterministic branch', () => {
  global.document = {createElement: memoryCanvas};
  const scene = window.MatterLandscape.generate('hanging', 416, 232, 1729);
  const sim = new Engine(memoryCanvas(), scene);
  const {fall, anchor, outlet} = scene.spring;
  const water = grid => grid.filter(id => id === 2).length;
  const total = water(scene.cells);
  assert.ok(fall.every(i => sim.active[i] && !sim.created[i]));
  advance(sim, 60);
  assert.ok(fall.some(i => sim.cells[i] !== scene.cells[i]));
  assert.equal(water(sim.cells), total);
  const branch = new Engine(memoryCanvas(), scene);
  branch.restore(sim.snapshot());
  advance(sim, 125);
  advance(branch, 125);
  assert.deepEqual(sim.snapshot(), branch.snapshot());
  assert.equal(water(sim.cells), total);
  // Empty the outlet just before a tick, then check that the intake pays for the cell.
  const source = sim.snapshot();
  sim.paint(outlet.x, outlet.y, 0, 0, 'erase');
  const available = water(sim.cells);
  sim.step();
  assert.equal(sim.sample(outlet.x, outlet.y), 2);
  assert.equal(water(sim.cells), available);
  sim.restore(source);
  sim.paint(outlet.x,outlet.y,0,0,'erase');sim.paint(outlet.x,outlet.y,0,201);
  advance(sim,3);assert.equal(sim.sample(outlet.x,outlet.y),201);
  sim.paint(anchor.x,anchor.y,0,0,'erase');
  sim.paint(outlet.x,outlet.y,0,0,'erase');
  // A fixed sampling hood keeps unrelated lateral runoff out of the test
  // while leaving the missing spring aperture and its outlet unobstructed.
  for(const [dx,dy] of [[-1,0],[1,0],[0,-1]]){
    sim.paint(outlet.x+dx,outlet.y+dy,0,0,'erase');sim.paint(outlet.x+dx,outlet.y+dy,0,201);
  }
  sim.step();
  assert.equal(sim.sample(outlet.x, outlet.y), 0);
});

test('the island spring carries an actual saltwater parcel after its intake has turned saline', () => {
  global.document = {createElement: memoryCanvas};
  const scene = window.MatterLandscape.generate('hanging',416,232,1729);
  const sim = new Engine(memoryCanvas(),scene);
  const {intake,outlet} = scene.spring;
  const target = outlet.y*sim.width+outlet.x;
  for (let y=intake.y;y<=intake.y+5;y++) {
    for (let x=intake.x-6;x<=intake.x+6;x++) sim.write(y*sim.width+x,201);
  }
  const from=intake.y*sim.width+intake.x;
  sim.write(from,35);
  sim.temperature[from]=64;sim.oilResidue[from]=17;
  sim.write(target,0);
  sim.feedSpring();
  assert.equal(sim.cells[from],0);
  assert.equal(sim.cells[target],35);
  assert.equal(sim.temperature[target],64);assert.equal(sim.oilResidue[target],17);
  assert.equal(sim.cells.filter(id=>id===35).length,1);
});

test('adjacent matter reacts, continuously unlocks repeat attempts and allows multi-step chains', () => {
  const seen = [];
  const sim = world(42, 26, 27, id => seen.push(id));
  sim.rules.gravity = 0;
  sim.paint(3, 3, 0, 9);
  sim.paint(4, 3, 0, 2);
  sim.step();
  assert.ok(seen.includes('quench'));
  assert.ok(sim.cells.includes(23));
  assert.ok(sim.cells.includes(12));
  sim.paint(11, 4, 0, 9);
  sim.paint(12, 4, 0, 2);
  sim.step();
  assert.equal(seen.filter(key => key === 'quench').length, 2);
  sim.paint(20, 20, 0, 40);
  sim.write(20*sim.width+21,43);
  advance(sim, 60);
  assert.ok(seen.includes('decompose'));
  sim.paint(19, 20, 0, 2);
  advance(sim, 10);
  assert.ok(seen.includes('soilcycle'));
  sim.paint(20, 19, 0, 7);
  advance(sim, 100);
  assert.ok(seen.includes('bloom'));
  assert.ok(sim.vegetation.organ.includes(38));
});

test('cloud, rain and steam form a playable water cycle', () => {
  const seen = [];
  const sim = world(40, 30, 2, id => seen.push(id));
  sim.paint(8, 16, 0, 2);
  sim.paint(8, 16, 0, 0, 'heat');
  for (let n = 0; n < 200 && !seen.includes('cloud'); n++) sim.step();
  assert.ok(seen.includes('boil') && seen.includes('cloud'));
  const cloudIndex = sim.cells.indexOf(47);
  const x = cloudIndex % sim.width, y = Math.floor(cloudIndex / sim.width);
  sim.paint(x === 0 ? x + 1 : x - 1, y, 0, 12);
  advance(sim, 18);
  assert.ok(seen.includes('saturate') && seen.includes('rainfall'));
  assert.ok(sim.cells.includes(2));
});

test('all core journal entries can be observed using their listed materials or tools', () => {
  const base = recipes.filter(recipe => recipe.inputs.every(id => id <= 52));
  assert.ok(base.length >= 50);
  for (const recipe of base) {
    const seen = [];
    const sim = world(18, 18, 31, id => seen.push(id));
    const buried={ 'buried-wood':5,'buried-leaves':8,'peatbed':41,'coalification':44,'aquatic-silt':39 };
    if(Object.hasOwn(buried,recipe.id)){
      require('./geology-fixture.cjs').core(sim,buried[recipe.id]);
      for(let n=0;n<1600&&!seen.includes(recipe.id);n++)sim.step();
      assert.ok(seen.includes(recipe.id),recipe.id);continue;
    }
    if(baseBiology.includes(recipe.id)) {
      cultivate(sim,recipe);
      advance(sim,180);
      assert.ok(seen.includes(recipe.id),recipe.id);
      continue;
    }
    sim.rules.gravity = 0;
    const x = 8, y = recipe.id === 'cloud' ? 1 : 12;
    const a = y * sim.width + x, b = a + 1;
    if (recipe.id === 'mossbed') sim.paint(x + 1, y + 1, 0, 3);
    sim.write(a, recipe.inputs[0]);
    if (recipe.inputs.length > 1) sim.write(b, recipe.inputs[1]);
    for (let trial = 0; trial < 250 && !seen.includes(recipe.id); trial++) {
      if (recipe.inputs[1] === 6 && sim.cells[b] !== 6) sim.write(b,6);
      if (['conduction','desiccate','earthmelt','iron-remelt'].includes(recipe.id)) sim.paint(x, y, 0, 0, 'heat');
      if (recipe.id === 'freeze' || recipe.id === 'basalt') sim.paint(x, y, 0, 0, 'cool');
      advance(sim, 3);
    }
    assert.ok(seen.includes(recipe.id), recipe.id);
  }
});

test('an independently restored branch reproduces RNG, cell colors, matter and rules', () => {
  const source = world();
  source.rules.weather = 'rain';
  source.rules.growth = 2;
  source.paint(8, 2, 2, 1);
  source.paint(15, 7, 2, 12);
  advance(source, 11);
  const snap = JSON.parse(JSON.stringify(source.snapshot()));
  const copy = world(24, 18, 900);
  copy.restore(snap);
  assert.deepEqual(copy.snapshot(), snap);
  advance(source, 36);
  advance(copy, 36);
  assert.deepEqual(copy.snapshot(), source.snapshot());
  copy.rules.weather = 'snow';
  advance(source, 20);
  advance(copy, 20);
  assert.notEqual(copy.snapshot().data, source.snapshot().data);
});

test('rejects malformed seeds, corrupted material runs and incompatible dimensions atomically', () => {
  for (const seed of ['7', -4, NaN, Infinity, .5, 2 ** 32]) assert.throws(() => world(6, 5, seed), /种子/);
  const sim = world();
  sim.paint(5, 4, 0, 2);
  const initial = sim.snapshot();
  for (const patch of [{seed: -1}, {seed: '7'}, {tick: .5}, {width: 6}, {data: 'bad'},
    {rules: {gravity: 14, growth: 1, weather: 'rain'}},
    {data: Buffer.from([1, 0, 255]).toString('base64')}]) {
    assert.throws(() => sim.restore({...initial, ...patch}));
    assert.deepEqual(sim.snapshot(), initial);
  }
});

test('each extended contact produces its journal event with the required culture or reagents', () => {
  for (const reaction of window.MatterCatalog.reactions) {
    const seen = [];
    const sim = world(11, 10, 512, id => seen.push(id));
    sim.rules.gravity = 0;
    if(reaction.growth)cultivate(sim,reaction);
    else {
      sim.write(3*sim.width+3,reaction.inputs[0]);
      sim.write(3*sim.width+4,reaction.inputs[1]);
    }
    for(let n=0;n<(reaction.growth?180:8)&&!seen.includes(reaction.id);n++)sim.step();
    assert.ok(seen.includes(reaction.id), reaction.id);
  }
});
