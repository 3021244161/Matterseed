'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
global.window = {};
function canvas() {
  let image;
  return {getContext: () => ({
    createImageData: (w,h) => ({data:new Uint8ClampedArray(w*h*4)}),
    getImageData: (x,y,w,h) => image || {data:new Uint8ClampedArray(w*h*4)},
    putImageData: data => { image = data; },
    drawImage: source => { image = {data:source.getContext().getImageData().data.slice()}; },
  })};
}
global.document = {createElement:canvas};
require('../catalog.js'); require('../engine.js'); require('../landscape.js'); require('../systems.js');
const {Engine} = window.MatterSim;
const {Session} = window.MatterSystems;
const {generate} = window.MatterLandscape;
const blank = (w=60,h=42) => new Engine(canvas(), {width:w,height:h,seed:8231,
  cells:new Uint8Array(w*h),colors:new Uint32Array(w*h)});
const advance = (e,n) => { for (let i=0; i<n; i++) e.step(); };
function bed(e, soil=37, top=e.height-3) {
  for (let x=0; x<e.width; x++) {
    e.write(top*e.width+x,soil);
    e.write((top+1)*e.width+x,201);
  }
}

test('holding a planting brush spends one unit per vacant bed, through pause, sprouting and reload', t => {
  const e=blank(), s=new Session(e,'survival',123,{initialize:false});
  bed(e);
  e.rules.growth=0;
  const put=()=>s.paint(30,8,9,38,'sow');
  const first=put().changed, budget=s.budget;
  assert.ok(first>=5);
  for (let i=0;i<20;i++) { put(); advance(e,2); }
  assert.equal(s.budget,budget);
  assert.equal(e.seedBeds.size,first);
  assert.equal(e.cells.filter(id=>id===7).length,first);
  const saved=e.snapshot(), branch=blank();
  branch.restore(saved);
  assert.deepEqual([...branch.seedBeds].sort(),[...e.seedBeds].sort());
  assert.throws(()=>branch.restore({...saved, planting:{...saved.planting,beds:[1]}}));
  assert.deepEqual(branch.snapshot(),saved);
  e.rules.growth=branch.rules.growth=1;
  for(let i=0;i<60;i++) { put(); advance(e,2); advance(branch,2); }
  assert.deepEqual(branch.snapshot(),e.snapshot());
  assert.equal(e.plantKind.filter(id=>id===38).length,first);
  assert.ok(e.cells.filter(id=>id===38).length>=first*3);
  assert.equal(s.budget,budget);
  t.diagnostic(`20 repeated sowings, ${first} seeds, ${first} flowering roots, ${480-budget} units spent`);
});

test('sowing respects first contact, adjacent species spacing and releases a seed when its footing is removed',()=>{
  const e=blank(),w=e.width, root=30+(e.height-4)*w;
  assert.equal(e.paint(30,8,5,38,'sow'),0);
  bed(e);
  for(let x=20;x<41;x++) e.write(20*w+x,201);
  assert.equal(e.paint(30,8,5,38,'sow'),0);
  for(let x=20;x<41;x++) e.write(20*w+x,0);
  e.write(20*w+30,8);
  assert.equal(e.paint(30,8,0,38,'sow'),0);
  e.write(20*w+30,0);
  assert.equal(e.paint(30,8,0,113,'sow'),1);
  assert.equal(e.paint(37,8,0,38,'sow'),0);
  assert.equal(e.paint(40,8,0,38,'sow'),1);
  for(let x=28;x<33;x++) for(let dy=1;dy<=2;dy++)e.write(root+dy*w+x-30,0);
  advance(e,4);
  assert.ok(!e.seedBeds.has(root));
  assert.equal(e.cells[root],0);
  assert.ok(e.cells.includes(7));
});

test('willow, fern and pine unfold connected, distinct editable shoots on moist ground', t=>{
  const shapes=[];
  for (const [id, dx, dy] of [[113,-3,-1],[116,0,-5],[111,0,-6]]) {
    const e=blank(), w=e.width, y=e.height-4, root=y*w+30;
    bed(e); e.paint(30,8,0,id,'sow');
    advance(e,82);
    const checkpoint=e.snapshot(), branch=blank();
    branch.restore(checkpoint);
    advance(e,56); advance(branch,56);
    assert.deepEqual(branch.snapshot(),e.snapshot());
    const tip=(y+dy)*w+30+dx;
    assert.equal(e.cells[tip],8, id+' canopy');
    assert.equal(window.MatterBotany.describe(e,tip).root,root);
    const footprint = [];
    for (let yy=y-8;yy<=y;yy++)for(let xx=25;xx<=35;xx++)
      if(e.cells[yy*w+xx]) footprint.push([xx-30,yy-y,e.cells[yy*w+xx]]);
    shapes.push(JSON.stringify(footprint));
    assert.ok(e.foliage.erase(tip));
    assert.equal(e.cells[tip],0);
    t.diagnostic(`${window.MatterSim.elements[id].name}: ${footprint.length} cells at step ${e.tick}`);
  }
  assert.equal(new Set(shapes).size,3);
});

test('equal masses of dry sand and angular stone collapse to different repose slopes', t=>{
  const widths=[];
  for(const id of [1,3]) {
    const e=blank(90,68), w=e.width;
    for(let y=12;y<59;y+=5)e.paint(45,y,3,id);
    const quantity=e.cells.filter(v=>v===id).length;
    advance(e,180);
    const xs=[],ys=[];
    for(let i=0;i<e.cells.length;i++)if(e.cells[i]===id){xs.push(i%w);ys.push(Math.floor(i/w));}
    assert.equal(xs.length,quantity);
    const width=Math.max(...xs)-Math.min(...xs)+1;
    widths.push(width);
    t.diagnostic(`${window.MatterSim.elements[id].name}: ${quantity} grains, ${width} wide × ${e.height-Math.min(...ys)} high`);
  }
  assert.ok(widths[0]>widths[1]+3);
});

test('leaf ownership survives recoloring, flowing water and a covered checkpoint; cutting its parent severs only that branch',()=>{
  const e=blank(),w=e.width,y=e.height-4,root=y*w+30;
  bed(e); e.paint(30,8,0,113,'sow'); advance(e,138);
  const leaf=root-w-3, parent=leaf-w, other=root-w+3;
  const node=e.shootNode[leaf];
  assert.ok(node);
  e.colors[leaf]=0xff77654a;
  assert.equal(window.MatterBotany.describe(e,leaf).root,root);
  e.paint(27,y-1,0,2);
  assert.equal(e.cells[leaf],2); assert.equal(e.foliage.at(leaf).shootNode,node);
  assert.equal(e.shootNode[leaf],0);
  const fork=blank(), saved=e.snapshot(); fork.restore(saved);
  assert.equal(window.MatterBotany.describe(fork,leaf).root,root);
  assert.deepEqual(fork.snapshot(),saved);
  assert.throws(()=>fork.restore({...saved,planting:{...saved.planting,shoots:[[0,node]]}}));
  assert.deepEqual(fork.snapshot(),saved);
  advance(fork,20); advance(e,20); assert.deepEqual(fork.snapshot(),e.snapshot());
  assert.equal(e.shootNode[leaf],node); assert.equal(e.colors[leaf],0xff77654a);
  e.foliage.erase(parent);
  assert.equal(window.MatterBotany.describe(e,leaf).root,null);
  assert.equal(window.MatterBotany.describe(e,other).root,root);
});

test('the nursery gate holds its load until opened; mid-fall resume reproduces the deposits and the sky', t=>{
  const scene=generate('nursery'), e=new Engine(canvas(),scene), w=e.width;
  const {gate}=scene.nursery, mark=new Set();
  for(let y=90;y<gate.top;y++) for(let x=321;x<332;x++) if(e.cells[y*w+x]===3)mark.add(e.colors[y*w+x]);
  const positions=()=>Array.from(e.cells.keys()).filter(i=>e.cells[i]===3 && mark.has(e.colors[i]));
  const before=positions(); advance(e,32); assert.deepEqual(positions(),before);
  for(let y=gate.top;y<=gate.bottom;y++)for(let x=gate.left;x<=gate.right;x++)e.paint(x,y,0,0,'erase-matter');
  advance(e,12);
  const mid=positions(), checkpoint=e.snapshot(), branch=new Engine(canvas(),scene);
  branch.restore(checkpoint);
  assert.equal(mid.length,before.length);
  assert.ok(mid.some(i=>Math.floor(i/w)>gate.bottom));
  advance(e,96); advance(branch,96); e.render(); branch.render();
  assert.deepEqual(branch.snapshot(),e.snapshot()); assert.deepEqual(branch.pixels,e.pixels);
  const after=positions();
  assert.equal(after.length,before.length);
  assert.ok(after.every(i=>Math.floor(i/w)>gate.bottom));
  const xs=after.map(i=>i%w);
  t.diagnostic(`gate: ${before.length} original stones across 11 cells; settled width ${Math.max(...xs)-Math.min(...xs)+1}`);
});

test('clouds move behind fixed ridges and change measured daylight; roof and local lamp respond independently',()=>{
  const scene=generate('nursery',104,58),e=new Engine(canvas(),scene);
  e.render();
  const original=e.backdrop.slice(), light=e.skyLight.slice(0,e.width);
  e.tick=112; window.MatterPhysics.updateLight(e); e.render();
  assert.notDeepEqual(e.backdrop,original);
  assert.notDeepEqual(e.skyLight.slice(0,e.width),light);
  for(let i=0;i<scene.skyLayers.land.length;i++)if(scene.skyLayers.land[i])assert.equal(e.backdrop[i],original[i]);
  const x=32, clear=e.inspect(x,0).light;
  e.rules.weather='rain'; e.render();
  assert.equal(e.inspect(x,0).light,clear-40);
  e.paint(x,3,0,201); assert.equal(e.inspect(x,5).light,0);
  e.paint(x+1,5,0,183); assert.ok(e.inspect(x,5).light>30);
  const saved=e.snapshot(), branch=new Engine(canvas(),scene); branch.restore(saved);
  e.render(); assert.deepEqual(branch.pixels,e.pixels); assert.deepEqual(branch.light,e.light);
});

test('the playable creek has a water-fed spring, a dry flower bed and a neighboring garden that sustains pollination',t=>{
  const scene=generate('nursery'), e=new Engine(canvas(),scene), w=e.width;
  const s=new Session(e,'sandbox',scene.seed);
  const dry=[...e.seedBeds].find(i=>i%w===73), willow=[...e.seedBeds].find(i=>i%w===83);
  assert.ok(Number.isInteger(dry) && Number.isInteger(willow));
  for(let tick=0;tick<210;tick++)s.advance();
  assert.equal(e.growthAge[dry],0);
  assert.match(window.MatterBotany.describe(e,dry).reason,/缺水/);
  assert.equal(e.plantKind[willow],113); assert.equal(e.growthAge[willow],126);
  assert.ok(s.counters.pollinated>0);
  const wet=new Engine(canvas(),scene); wet.restore(e.snapshot());
  for(let pour=0;pour<3;pour++){
    wet.paint(73,Math.floor(dry/w)-10,2,2);
    advance(wet,25); advance(e,25);
  }
  advance(wet,100); advance(e,100);
  assert.equal(e.growthAge[dry],0);
  const watered=Array.from(wet.plantKind.keys()).find(i=>Math.abs(i%w-73)<=2 && wet.plantKind[i]===38 && wet.growthAge[i]>=78);
  assert.ok(Number.isInteger(watered));
  const {anchor,outlet}=scene.spring;
  e.paint(outlet.x,outlet.y,0,0,'erase');
  const before=e.cells.filter(id=>id===2).length;
  e.feedSpring();
  assert.equal(e.sample(outlet.x,outlet.y),2); assert.equal(e.cells.filter(id=>id===2).length,before);
  e.paint(anchor.x,anchor.y,0,0,'erase'); e.paint(outlet.x,outlet.y,0,0,'erase'); e.feedSpring();
  assert.equal(e.sample(outlet.x,outlet.y),0);
  t.diagnostic(`dry age 0, watered age ${wet.growthAge[watered]}, natural seed dispersals by step 210: ${s.counters.pollinated}`);
});

test('a butterfly can visit an exposed blossom but cannot feed through a partition',()=>{
  const e=blank(),s=new Session(e,'sandbox',7,{initialize:false}),w=e.width;
  e.write(20*w+30,38); s.place('pollinator',28,20); const a=s.agents[0];
  e.write(20*w+29,201);
  assert.equal(s.food(a),null);
  e.write(20*w+29,0);
  assert.deepEqual(s.food(a),[30,20]);
  s.moveAgent(a); assert.equal(s.counters.fed,1);
});
