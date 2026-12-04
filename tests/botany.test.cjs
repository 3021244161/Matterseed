'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
global.window={};
require('../catalog.js');
require('../engine.js');
const {Engine}=window.MatterSim;

function bed(width=23,height=22) {
  const data=new Uint8ClampedArray(width*height*4);
  const surface={getImageData:()=>({data}),putImageData(){}};
  const events=[];
  const engine=new Engine({getContext:()=>surface},{width,height,seed:314159,
    cells:new Uint8Array(width*height),colors:new Uint32Array(width*height)},id=>events.push(id));
  return {engine,events};
}

function advance(e,n) {for(let t=0;t<n;t++)e.step();}

test('a flower or foliage brush sows falling propagules; unsupported grains cannot turn into adult tissue',()=>{
  for(const id of [8,38,39,43,106,111,116,118,120,121,122,124,126,129,130,158,166,171,182,190,192]) {
    const {engine:e}=bed();
    const quantity=e.paint(10,5,2,id);
    assert.ok(quantity>1);
    assert.equal(e.cells.includes(id),false,'air painting created '+id);
    const start=Array.from(e.cells).reduce((y,m,i)=>m?Math.max(y,Math.floor(i/e.width)):y,-1);
    advance(e,100);
    assert.equal(e.cells.includes(id),false,'unsupported grain matured '+id);
    const end=Array.from(e.cells).reduce((y,m,i)=>m?Math.max(y,Math.floor(i/e.width)):y,-1);
    assert.ok(end>start);
  }
});

test('flower has a rooted seed, visible shoot, leaves and then a blossom at separate times',()=>{
  const {engine:e,events}=bed(),x=11,floor=17;
  for(let gx=0;gx<e.width;gx++)e.paint(gx,floor,0,37);
  // Granular loam needs a real planter base; a single post cannot suspend an
  // entire bed through the soil's side faces.
  for(let gx=0;gx<e.width;gx++)e.paint(gx,floor+1,0,176);
  for(let y=floor+2;y<e.height;y++)for(const pier of [0,e.width-1])e.paint(pier,y,0,176);
  e.paint(x,2,0,38);
  const root=(floor-1)*e.width+x;
  advance(e,20);
  assert.equal(e.cells[root],7);
  assert.ok(e.growthAge[root]>0 && e.growthAge[root]<16);
  advance(e,16);
  assert.equal(e.cells[root],5);
  assert.ok(!e.cells.includes(8) && !e.cells.includes(38));
  advance(e,30);
  assert.ok(e.cells.includes(8));
  assert.ok(!e.cells.includes(38));
  assert.ok(events.includes('germination') && !events.includes('bloom'));
  advance(e,40);
  const flower=e.cells.indexOf(38);
  assert.ok(flower>=0 && events.includes('bloom'));
  assert.equal(window.MatterBotany.describe(e,flower).root,root);
  assert.equal(window.MatterBotany.describe(e,flower).stage,'成熟');
});

test('dry, cold and shaded seed beds pause their clocks; restoring conditions resumes the same seed',()=>{
  for(const cause of ['dry','cold','shade']) {
    const {engine:e}=bed();e.rules.gravity=0;
    const x=11,y=10,i=y*e.width+x;
    e.paint(x,y+1,0,cause==='dry'?4:37);
    e.paint(x,y,0,38);
    const choose=(env,soil,air)=>{
      e.temperature.fill(env);e.moisture.fill(soil);e.light.fill(air);
    };
    // Maintain exact field conditions while isolating the growth clock from the
    // heat/light diffusion solver; end-to-end planting above uses the real solver.
    choose(cause==='cold'?0:21,cause==='dry'?8:55,cause==='shade'?0:100);
    for(let t=0;t<110;t++){e.tick++;window.MatterBotany.step(e);}
    assert.equal(e.cells[i],7,cause);assert.equal(e.growthAge[i],0,cause);
    choose(20,60,86);
    for(let t=0;t<90;t++){
      e.tick++;window.MatterBotany.step(e);
      e.moisture[i+e.width]=60;
    }
    assert.ok(e.cells.includes(38),cause);
  }
});

test('digging out a root or its stem prevents the pending blossom',()=>{
  for(const cut of ['root','stem','soil']) {
    const {engine:e}=bed(),x=11,y=15;e.rules.gravity=0;
    e.paint(x,y+1,0,37);e.paint(x,y,0,38);advance(e,48);
    assert.ok(e.cells.includes(8));
    const removeY=cut==='root'?y:cut==='stem'?y-1:y+1;
    e.paint(x,removeY,0,0,'erase');
    advance(e,100);
    assert.ok(!e.cells.includes(38),cut);
  }
});

test('watering activates a dry bed and an opaque roof stops growth until the sky is reopened',()=>{
  const {engine:e}=bed(),x=11,y=14,root=y*e.width+x;e.rules.gravity=0;
  e.paint(x,y+1,0,4);e.paint(x,y,0,38);
  advance(e,90);
  assert.equal(e.growthAge[root],0);
  for(let gx=0;gx<e.width;gx++)e.paint(gx,6,0,176);
  e.paint(x-1,y,0,2);advance(e,90);
  assert.equal(e.light[root],0);
  assert.equal(e.growthAge[root],0);
  for(let gx=x-2;gx<=x+2;gx++)e.paint(gx,6,0,0,'erase');
  advance(e,96);
  assert.ok(e.cells.includes(38));
});

test('a cooling brush delays a seeded plant until heat diffusion restores its temperature',()=>{
  const {engine:e}=bed(),x=11,y=14,i=y*e.width+x;e.rules.gravity=0;
  e.paint(x,y+1,0,37);e.paint(x,y,0,38);
  for(let tick=0;tick<42;tick++) {
    if(tick%6===0)e.paint(x,y,0,0,'cool');
    e.step();
  }
  assert.ok(e.temperature[i]<5);assert.equal(e.growthAge[i],0);
  advance(e,420);
  assert.ok(e.temperature[i]>=5 && e.cells.includes(38));
});

test('aquatic propagules require their water habitat and fungi can mature without sunlight',()=>{
  for(const [crop,wrong,right] of [[122,37,2],[124,2,35]]) {
    const {engine:e}=bed();e.rules.gravity=0;
    e.paint(11,13,0,wrong);e.paint(11,12,0,crop);
    advance(e,110);
    assert.ok(!e.cells.includes(crop));
    e.paint(11,13,0,0,'erase');e.paint(11,13,0,right);
    advance(e,100);assert.ok(e.cells.includes(crop));
  }
  const {engine:e}=bed();e.rules.gravity=0;
  for(let x=0;x<e.width;x++)e.paint(x,4,0,176);
  e.paint(11,13,0,15);e.paint(11,12,0,42);
  advance(e,100);
  assert.equal(e.light[12*e.width+11],0);assert.ok(e.cells.includes(43));
});

test('a seed checkpoint preserves root identity, branch timing and the remaining time to flower',()=>{
  const {engine:e}=bed(),x=11,y=15;e.rules.gravity=0;
  e.paint(x,y+1,0,37);e.paint(x,y,0,38);advance(e,36);
  const checkpoint=e.snapshot(),{engine:branch}=bed();
  branch.restore(checkpoint);
  const root=y*e.width+x;
  assert.equal(branch.growthAge[root],e.growthAge[root]);
  assert.equal(branch.plantKind[root],38);
  advance(e,60);advance(branch,60);
  assert.deepEqual(e.snapshot(),branch.snapshot());
  assert.ok(e.cells.includes(38));
});

test('the widest sowing brush leaves space for seedlings on real turf and for light to reach their roots',()=>{
  const {engine:e}=bed(64,46);
  for(let gx=0;gx<64;gx++) {
    e.paint(gx,39,0,37);
    e.write(38*64+gx,8); // An existing one-cell turf layer.
  }
  const seeds=e.paint(32,16,20,38);
  assert.ok(seeds>30 && seeds<120);
  advance(e,190);
  assert.ok(e.cells.filter(id=>id===38).length>=5);
  const {engine:air}=bed();
  air.rules.gravity=0;air.write(13*air.width+11,8);
  air.paint(11,12,0,38);air.paint(10,12,0,2);advance(air,120);
  assert.ok(!air.cells.includes(38),'an unsupported canopy is not a soil bed');
});

test('default-size pours complete the compost, germination, flower and reseeding experiment under gravity',()=>{
  const {engine:e,events}=bed(64,45);
  for(let x=0;x<64;x++)e.paint(x,38,0,176);
  for(let y=15;y<38;y++){e.paint(8,y,0,176);e.paint(56,y,0,176);}
  e.paint(31,26,5,41);advance(e,65);
  e.paint(31,16,5,2);advance(e,100);
  assert.ok(events.includes('soilcycle'));
  e.paint(31,8,5,7);advance(e,200);
  const flower=e.cells.indexOf(38);assert.ok(flower>=0);
  e.paint(flower%e.width,Math.floor(flower/e.width)-6,5,2);advance(e,180);
  const stages=['soilcycle','germination','bloom','reseed'].map(key=>events.indexOf(key));
  assert.ok(stages.every((index,i)=>index>=0 && (i===0||index>stages[i-1])));
});
