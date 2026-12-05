'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
global.window = {};
require('../catalog.js');
require('../engine.js');

const {Engine, isFreshWater, isAqueousWater} = window.MatterSim;
const WATER=2, ICE=10, OIL=11, SALT=13, BRINE=35, SPRING=36, DEW=146, WALL=201;
function grid(w,h,material=()=>0) {
  const n=w*h;
  const cells=Uint8Array.from({length:n},(_,i)=>material(i%w,Math.floor(i/w)));
  const ctx={getImageData:()=>({data:new Uint8ClampedArray(n*4)}),putImageData(){}};
  return new Engine({getContext:()=>ctx},{width:w,height:h,cells,colors:new Uint32Array(n),seed:2073});
}
function count(e,accept){return e.cells.reduce((sum,id)=>sum+Number(accept(id)),0);}
const saltCount=e=>count(e,id=>id===BRINE);
const run=(e,steps)=>{for(let t=0;t<steps;t++)e.step();};

test('one saline parcel moves one material front per step through a sleeping fresh pool and a restored branch',()=>{
  const w=31,h=15,cx=14,cy=7;
  const e=grid(w,h,()=>WATER),site=cy*w+cx;
  e.rules.gravity=0;
  e.write(site,BRINE);
  e.active.fill(0);e.hasWork=false;
  // Existing saves carry only material cells, not transient work queues.
  const original=e.snapshot(),copy=grid(w,h);
  copy.restore(original);
  assert.equal(saltCount(copy),1);
  const discoveries=[];copy.onDiscover=key=>discoveries.push(key);
  for(let t=1;t<=25;t++){
    e.step();copy.step();
    for(let i=0;i<w*h;i++){
      const distance=Math.abs(i%w-cx)+Math.abs(Math.floor(i/w)-cy);
      assert.equal(copy.cells[i],distance<=t?BRINE:WATER, 'step '+t+' site '+i);
    }
    assert.equal(count(copy,isAqueousWater),w*h);
    assert.deepEqual(e.snapshot(),copy.snapshot());
  }
  assert.ok(discoveries.includes('brine-mixing'));
  assert.equal(saltCount(copy),w*h);
  assert.equal(copy.fluids.brineFront.length,0);
  assert.equal(count(copy,id=>id===SALT),0);
});

test('a right-angle passage opens locally; oil, walls, ice, steam, corners and row edges separate water',()=>{
  const e=grid(13,9,()=>WALL);e.rules.gravity=0;
  const a=(x,y)=>y*e.width+x;
  for(const [x,y] of [[2,2],[3,2],[4,2],[4,3],[4,4],[5,4],[6,4]])e.write(a(x,y),WATER);
  e.write(a(2,2),BRINE);
  e.write(a(7,5),WATER); // only a corner of the passage
  e.write(a(12,6),BRINE);e.write(a(0,7),WATER); // neighbouring flat indices across the screen edge
  for(const barrier of [WALL,OIL,ICE,12]){
    e.write(a(4,3),barrier);
    for(let t=0;t<12;t++)e.fluids.mixBrine();
    assert.equal(e.cells[a(6,4)],WATER);
  }
  e.write(a(4,3),WATER);
  for(let t=1;t<=4;t++){
    e.fluids.mixBrine();
    assert.equal(e.cells[a(6,4)],t===4?BRINE:WATER);
  }
  assert.equal(e.cells[a(7,5)],WATER);
  assert.equal(e.cells[a(0,7)],WATER);
});

test('queued water must still be touching brine, including after a moving parcel changes neighbours',()=>{
  const e=grid(12,8);e.rules.gravity=0;
  const src=4*12+4,waiting=src+1,remote=4*12+9;
  e.write(src,BRINE);e.write(waiting,WATER);e.write(remote+1,WATER);
  e.swap(src,remote);
  e.fluids.mixBrine();
  assert.equal(e.cells[waiting],WATER);assert.equal(e.cells[remote+1],BRINE);
  e.write(waiting-1,BRINE);e.write(waiting-1,0);
  e.fluids.mixBrine();assert.equal(e.cells[waiting],WATER);
  e.swap(remote,src);e.fluids.mixBrine();assert.equal(e.cells[waiting],BRINE);
});

test('water, spring water and dew retain their heat, oil, impulse and covering leaf through salinization',()=>{
  assert.deepEqual([WATER,SPRING,DEW,BRINE,OIL,ICE,12].map(isFreshWater),[true,true,true,false,false,false,false]);
  for(const id of [WATER,SPRING,DEW]){
    const e=grid(11,9),i=4*e.width+5;
    e.write(i,8);
    e.paint(5,4,0,id);
    assert.equal(e.cells[i],id);assert.equal(e.foliage.at(i).id,8);
    e.write(i-1,BRINE);
    e.temperature[i]=73;e.moisture[i]=87;e.charge[i]=18;e.oilResidue[i]=31;e.life[i]=132;
    const saved=JSON.stringify(e.foliage.at(i)),random=e.randomState,oldColor=e.colors[i];
    e.fluids.mixBrine();
    assert.equal(e.cells[i],BRINE);assert.notEqual(e.colors[i],oldColor);
    assert.deepEqual([e.temperature[i],e.moisture[i],e.charge[i],e.oilResidue[i],e.life[i]],[73,87,18,31,132]);
    assert.equal(JSON.stringify(e.foliage.at(i)),saved);
    assert.equal(e.randomState,random);
    assert.equal(e.support.counts[BRINE],2);assert.equal(e.support.counts[id],0);
  }
});

test('falling ice displaces water during mixing; each new contact follows real adjacent parcels and restores deterministically',()=>{
  const w=46,h=34;
  const e=grid(w,h,(x,y)=>{
    if(x===0||x===w-1||y===h-1)return WALL;
    if(y>=22)return x===3&&y===26?BRINE:WATER;
    if(y>=10&&y<=14&&x>=20&&x<=26)return ICE;
    return 0;
  });
  const initial=count(e,id=>isAqueousWater(id)||id===ICE);
  let deepest=0;
  for(let t=0;t<12;t++){e.step();assert.equal(count(e,id=>isAqueousWater(id)||id===ICE),initial);}
  const fork=grid(w,h);fork.restore(e.snapshot());
  for(let t=0;t<80;t++){
    e.step();fork.step();
    assert.equal(count(e,id=>isAqueousWater(id)||id===ICE),initial);
    for(let i=0;i<e.cells.length;i++)if(e.cells[i]===ICE)deepest=Math.max(deepest,Math.floor(i/w));
  }
  assert.ok(deepest>=22);
  assert.equal(count(e,isFreshWater),0);
  assert.deepEqual(e.snapshot(),fork.snapshot());
});

test('a full-size lake needs only its advancing front, then stops doing salt-contact work',t=>{
  const w=416,h=232,x=207,y=115,e=grid(w,h,()=>WATER);
  e.rules.gravity=0;
  const i=y*w+x;
  e.write(i,BRINE);
  const sol=e.fluids,old=sol.touchesBrine.bind(sol);
  let checks=0,steps=0,peak=0;
  sol.touchesBrine=j=>{checks++;return old(j);};
  const start=performance.now();
  while(sol.brineFront.length){
    peak=Math.max(peak,sol.brineFront.length);
    sol.mixBrine();
    assert.ok(++steps<=w+h);
  }
  const elapsed=performance.now()-start;
  assert.equal(steps,Math.max(x,w-1-x)+Math.max(y,h-1-y));
  assert.equal(saltCount(e),w*h);
  assert.equal(checks,w*h-1);
  const done=checks;for(let k=0;k<500;k++)sol.mixBrine();
  assert.equal(checks,done);
  t.diagnostic(JSON.stringify({size:[w,h],cells:w*h,steps,peak,checks,elapsedMs:Math.round(elapsed)}));
});
