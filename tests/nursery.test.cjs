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

test('overlapping planting pays for grains at the brush; the same root supports neighboring trees and turf',()=>{
  const e=blank(),s=new Session(e,'survival',123,{initialize:false}),w=e.width,y=e.height-4;
  bed(e);
  assert.equal(s.paint(30,12,1,8,'sow').changed,1);
  assert.equal(e.sample(30,12),7);advance(e,5);assert.equal(e.sample(30,17),7);
  advance(e,100);
  for(const x of [29,30,31,30,30]){
    assert.equal(s.paint(x,12,1,106,'sow').changed,1);
    advance(e,2);
  }
  assert.equal(s.budget,474);advance(e,100);
  const oak=e.vegetation.roots.get((y*w+30)*256+106);
  assert.equal(oak.mature,3);assert.ok(e.vegetation.roots.get((y*w+30)*256+8).mature);
  assert.ok(e.inspect(30,y).organism.overlapping>=4); // Neighboring tree silhouettes can overlap this root as well.
  for(const x of [29,31])assert.equal(e.vegetation.roots.get((y*w+x)*256+106).mature,1);
  assert.equal(e.cells[y*w+30],0);
  const snapshot=e.snapshot(),fork=blank();fork.restore(snapshot);
  assert.deepEqual(fork.snapshot(),snapshot);
  const invalid=structuredClone(snapshot);invalid.vegetation.groups[0].x=-1;
  assert.throws(()=>fork.restore(invalid));assert.deepEqual(fork.snapshot(),snapshot);
});

test('loose propagules float, burn and wait for actual ground; a grounded tree lets water occupy its trunk',()=>{
  const e=blank(),w=e.width,y=e.height-4;
  e.paint(30,8,1,106,'sow');advance(e,95);
  assert.equal(e.vegetation.groups.size,0);assert.equal(e.sample(30,e.height-1),105);
  const lake=blank();bed(lake);
  for(let row=20;row<=y;row++)for(let x=0;x<w;x++)lake.write(row*w+x,2);
  const before=lake.cells.filter(v=>v===2).length;
  assert.equal(lake.paint(30,26,1,106,'sow'),1);advance(lake,55);
  assert.equal(lake.cells.filter(v=>v===2).length,before);
  assert.ok(lake.cells.indexOf(105)<22*w);assert.equal(lake.vegetation.groups.size,0);
  const fire=blank();fire.write(15*w+15,6);assert.equal(fire.paint(15,15,1,106,'sow'),1);
  assert.equal(fire.sample(15,15),6);assert.ok(fire.cells.includes(16));assert.equal(fire.vegetation.seeds.size,0);
  const garden=blank();bed(garden);garden.paint(30,12,1,106,'sow');advance(garden,100);
  const tree=[...garden.vegetation.groups.values()][0], position=[tree.x,tree.y], mask=garden.vegetation.pixels(tree);
  for(let row=10;row<=y;row++)for(let x=0;x<w;x++)garden.write(row*w+x,2);
  const volume=garden.cells.filter(v=>v===2).length;
  advance(garden,140);assert.deepEqual([tree.x,tree.y],position);
  assert.equal(garden.vegetation.pixels(tree),mask);assert.equal(garden.cells.filter(v=>v===2).length,volume);
  const probe=garden.inspect(30,y-2);assert.equal(probe.frontId,2);assert.equal(probe.organism.organ,5);
  assert.ok(tree.wet>70);assert.equal(garden.vegetation.ignite((y-2)*w+30),false);
});

test('fixed species unfold to full size in sixty suitable growth steps, with a deterministic animated checkpoint',()=>{
  const masks=[];
  for(const id of [106,113,116,111]){
    const e=blank(),w=e.width,y=e.height-4;bed(e);
    e.paint(30,y,1,id,'sow');advance(e,1);
    const p=[...e.vegetation.groups.values()][0],early=e.vegetation.pixels(p);
    assert.equal(p.mature,0);advance(e,29);const mid=e.snapshot(),fork=blank();fork.restore(mid);
    advance(e,29);assert.equal(p.mature,0);advance(e,1);advance(fork,30);
    assert.equal(p.mature,1);assert.deepEqual(e.snapshot(),fork.snapshot());
    const adult=e.vegetation.pixels(p);assert.ok(adult.length>early.length);
    masks.push(JSON.stringify(adult));
    e.paint(30,y,1,id,'sow');advance(e,60);assert.equal(p.mature,2);assert.deepEqual(e.vegetation.pixels(p),adult);
    assert.equal(e.cells[y*w+30],0);
  }
  assert.equal(new Set(masks).size,4);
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

test('pruning a submerged leaf preserves its water and another tree, including through a portable checkpoint',()=>{
  const e=blank(),w=e.width,y=e.height-4;bed(e);
  e.paint(30,y,1,113,'sow');e.paint(48,y,1,111,'sow');advance(e,65);
  const tree=[...e.vegetation.groups.values()].find(p=>p.kind===113);
  const [dx,dy]=e.vegetation.pixels(tree).find(([dx,dy,id])=>dx < -6 && id===8);
  const i=(y+dy)*w+30+dx;e.rules.gravity=0;e.write(i,2);e.render();
  const before=e.snapshot(),branch=blank();branch.restore(before);
  assert.equal(branch.inspect(30+dx,y+dy).frontId,2);assert.equal(branch.vegetation.at(i).kind,113);
  assert.equal(e.paint(30+dx,y+dy,0,0,'erase-plants'),1);assert.equal(e.cells[i],2);e.render();
  assert.equal(e.vegetation.at(i),undefined);
  const edited=e.snapshot();branch.restore(edited);advance(e,30);advance(branch,30);assert.deepEqual(e.snapshot(),branch.snapshot());
  assert.ok([...e.vegetation.groups.values()].some(p=>p.kind===111));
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
  const dry=[...e.vegetation.seeds].find(i=>i%w===73);
  for(let tick=0;tick<210;tick++)s.advance();
  assert.ok(e.vegetation.seeds.has(dry));
  assert.match(window.MatterBotany.describe(e,dry).reason,/缺水/);
  assert.ok([...e.vegetation.groups.values()].some(p=>p.x===83 && p.kind===113 && p.mature));
  assert.ok(s.counters.pollinated>0);
  const wet=new Engine(canvas(),scene);wet.restore(e.snapshot());
  for(let pour=0;pour<3;pour++){wet.paint(73,Math.floor(dry/w)-10,2,2);advance(wet,25);advance(e,25);}
  advance(wet,100);advance(e,100);
  assert.ok(e.vegetation.seeds.has(dry));
  assert.ok([...wet.vegetation.groups.values()].some(p=>Math.abs(p.x-73)<=2 && p.kind===38 && p.mature));
  const {anchor,outlet}=scene.spring;
  e.paint(outlet.x,outlet.y,0,0,'erase');
  const before=e.cells.filter(id=>id===2).length;
  e.feedSpring();
  assert.equal(e.sample(outlet.x,outlet.y),2); assert.equal(e.cells.filter(id=>id===2).length,before);
  e.paint(anchor.x,anchor.y,0,0,'erase'); e.paint(outlet.x,outlet.y,0,0,'erase'); e.feedSpring();
  assert.equal(e.sample(outlet.x,outlet.y),0);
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

test('animals can share the same coordinates with one another, a rooted tree and flooding water',()=>{
  const e=blank(),s=new Session(e,'sandbox',7,{initialize:false}),y=e.height-4;
  bed(e);e.paint(30,y,1,106,'sow');advance(e,60);
  assert.equal(e.inspect(30,y).organism.kind,106);
  for(let k=0;k<4;k++)assert.ok(s.place('grazer',30,y).ok);
  const ids=s.agents.map(a=>a.id);
  assert.equal(new Set(ids).size,4);assert.ok(s.agents.every(a=>a.x===30&&a.y===y));
  e.write(y*e.width+30,2);
  assert.ok(s.place('grazer',30,y).ok);assert.equal(e.sample(30,y),2);
  e.write(y*e.width+30,201);assert.equal(s.place('grazer',30,y).ok,false);
});

test('128 seeds at one root keep every plant and the same final silhouette as a single oak',t=>{
  const e=blank(),one=blank(),y=e.height-4;bed(e);bed(one);
  for(let k=0;k<128;k++){
    assert.equal(e.paint(30,y,20,105,'sow'),1);
    if(!k)one.paint(30,y,1,105,'sow');
    e.step();one.step();
  }
  advance(e,60);advance(one,60);
  const root=y*e.width+30;
  assert.equal(e.vegetation.at(root).mature,128);assert.equal(e.vegetation.groups.size,1);
  assert.equal(e.vegetation.seeds.size,0);assert.deepEqual(e.vegetation.organ,one.vegetation.organ);
  e.render();one.render();assert.deepEqual(e.pixels,one.pixels);
  t.diagnostic('128 mature oaks, one shared root, identical per-pixel mature outline');
});
