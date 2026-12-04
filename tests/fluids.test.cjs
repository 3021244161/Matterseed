'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {performance}=require('node:perf_hooks');
global.window={};
require('../catalog.js');
require('../botany.js');
require('../engine.js');
const {Engine}=window.MatterSim;
const AIR=0,SAND=1,WATER=2,STONE=3,OIL=11,MUD=15;
function world(width=416,height=232) {
  const scene={width,height,seed:1948,cells:new Uint8Array(width*height),colors:new Uint32Array(width*height)};
  const ctx={getImageData:()=>({data:new Uint8ClampedArray(width*height*4)}),putImageData(){}};
  return new Engine({getContext:()=>ctx},scene);
}
function run(e,n){for(let t=0;t<n;t++)e.step();}
function walls(e,left,right,bottom){
  for(let y=0;y<e.height;y++)for(const x of [left,right])e.paint(x,y,0,STONE);
  for(let x=left+1;x<right;x++)e.paint(x,bottom,0,STONE);
}
function levels(e,left,right,bottom,which){
  const result=[];
  for(let x=left+1;x<right;x++){
    let y=0;while(y<bottom&&!which.has(e.sample(x,y)))y++;
    result.push(y);
  }
  return result;
}
const spread=values=>Math.max(...values)-Math.min(...values);
const count=(e,id)=>e.cells.reduce((n,v)=>n+Number(v===id),0);
test('a sustained large brush in a 384-column basin spreads across its entire floor and settles',t=>{
  for(const [id,name] of [[WATER,'water'],[OIL,'oil']]){
    const e=world(),left=15,right=400,bottom=213;
    walls(e,left,right,bottom);
    let deposited=0;
    for(let k=0;k<42;k++){
      deposited+=e.paint(128,158,10,id);
      run(e,3);
    }
    const afterPour=spread(levels(e,left,right,bottom,new Set([id])));
    const start=performance.now();
    run(e,440);
    const elapsed=performance.now()-start;
    const top=levels(e,left,right,bottom,new Set([id])),volume=count(e,id);
    t.diagnostic(name+' pour '+deposited+' cells, initial spread '+afterPour+', final '+spread(top)+', final volume '+volume+', 440 settling ticks '+elapsed.toFixed(1)+' ms');
    assert.ok(deposited>1200);assert.equal(volume,deposited);
    assert.ok(top.every(y=>y<bottom),'wet every reachable column');
    assert.ok(spread(top)<=1,'the liquid has a free level surface: '+spread(top));
  }
});
test('two immiscible phases conserve volume and level both the interface and free surface',()=>{
  const e=world(116,56),left=2,right=113,bottom=53;
  walls(e,left,right,bottom);
  let oil=0,water=0;
  for(let k=0;k<11;k++){oil+=e.paint(41,25,5,OIL);run(e,4);}
  for(let k=0;k<11;k++){water+=e.paint(68,13,5,WATER);run(e,4);}
  run(e,400);
  assert.equal(count(e,WATER),water);assert.equal(count(e,OIL),oil);
  const interfaceY=levels(e,left,right,bottom,new Set([WATER]));
  assert.ok(spread(interfaceY)<=1,'water/oil interface: '+spread(interfaceY));
  assert.ok(spread(levels(e,left,right,bottom,new Set([WATER,OIL])))<=1);
  for(let x=left+1;x<right;x++)for(let y=interfaceY[x-left-1];y<bottom;y++)assert.equal(e.sample(x,y),WATER);
});
test('oil and water cannot cross a sealed one-pixel wall or squeeze through a diagonal-only opening',()=>{
  for(const id of [OIL,WATER]){
    const e=world(48,28);
    walls(e,0,47,27);
    for(let y=0;y<27;y++)e.paint(22,y,0,STONE);
    e.paint(8,12,6,id);run(e,180);
    for(let y=0;y<27;y++)for(let x=23;x<47;x++)assert.equal(e.sample(x,y),0);
    const c=world(12,12);
    // The two load-bearing walls meet at one diagonal corner, leaving a real
    // lower-right vacancy opposite the filled upper-left cell.
    for(let y=0;y<12;y++){c.paint(11,y,0,STONE);c.paint(y<5?5:4,y,0,STONE);}
    for(let x=5;x<12;x++)c.paint(x,0,0,STONE);
    c.paint(2,3,2,id);run(c,110);
    for(let y=0;y<12;y++)for(let x=(y<5?6:5);x<11;x++)assert.notEqual(c.sample(x,y),id);
  }
});
test('dry sand remains sand until it touches water, which is incorporated into wet mud',()=>{
  const e=world(15,12),seen=[];e.onDiscover=id=>seen.push(id);
  e.rules.gravity=0;
  e.paint(4,4,0,SAND);e.paint(6,4,0,WATER);run(e,20);
  assert.equal(count(e,MUD),0);assert.equal(count(e,WATER),1);
  e.paint(5,4,0,SAND);run(e,50);
  assert.equal(count(e,MUD),1);assert.equal(count(e,SAND),1);assert.equal(count(e,WATER),0);
  assert.ok(seen.includes('wet-sand'));
  assert.ok(e.moisture[e.cells.indexOf(MUD)]>0);
  const natural=world(8,12);
  for(let y=0;y<12;y++)for(const x of [2,4])natural.paint(x,y,0,STONE);
  natural.paint(3,11,0,STONE);natural.paint(3,9,0,SAND);
  natural.paint(3,7,0,STONE);natural.paint(3,6,0,WATER);
  // These particles belong to the seed. The player's sole intervention is
  // removing the separating rock, which lets the spring reach the sand.
  natural.created.fill(0);run(natural,20);assert.equal(count(natural,MUD),0);
  natural.paint(3,7,0,0,'erase');run(natural,60);
  assert.equal(count(natural,MUD),1);
});

test('a 31,896-cell connected reservoir releases its head and then sleeps',t=>{
  const e=world(),left=9,right=406,bottom=218;
  walls(e,left,right,bottom);
  for(let x=left+1;x<right;x++)for(let y=x<154?70:176;y<bottom;y++)e.write(y*e.width+x,WATER);
  const volume=count(e,WATER),initialActive=e.active.reduce((sum,flag)=>sum+flag,0);
  const samples=[];
  let tick=0;
  for(;tick<220 && e.hasWork;tick++){
    const started=performance.now();e.step();samples.push(performance.now()-started);
  }
  samples.sort((a,b)=>a-b);
  t.diagnostic(initialActive+' initially active cells, '+tick+' settling ticks, median '+samples[tick>>1].toFixed(2)+' ms, p95 '+samples[Math.floor(tick*.95)].toFixed(2)+' ms, max '+samples[tick-1].toFixed(2)+' ms');
  assert.equal(volume,31896);
  assert.equal(count(e,WATER),volume);
  assert.equal(e.hasWork,false);
  assert.equal(e.active.some(Boolean),false);
  assert.ok(spread(levels(e,left,right,bottom,new Set([WATER])))<=1);
});

test('v1 sleeping liquid mounds wake and a v2 branch resumes the same pressure transfers',()=>{
  const e=world(88,36),left=2,right=85,bottom=34;
  walls(e,left,right,bottom);
  for(let x=left+1;x<right;x++)for(let y=x<27?11:30;y<bottom;y++)e.paint(x,y,0,WATER);
  const volume=count(e,WATER);
  e.active.fill(0);
  const {fields,...legacy}=e.snapshot();
  legacy.version=1;
  e.restore(legacy);
  assert.ok(e.hasWork);run(e,2);
  const branch=world(88,36);branch.restore(e.snapshot());
  run(e,90);run(branch,90);
  assert.deepEqual(branch.snapshot(),e.snapshot());
  assert.equal(count(e,WATER),volume);
  assert.ok(spread(levels(e,left,right,bottom,new Set([WATER])))<=1);
});
