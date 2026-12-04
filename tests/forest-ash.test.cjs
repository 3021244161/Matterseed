'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
global.window = {};
require('../catalog.js');require('../engine.js');

function tray() {
  const width=32,height=20;
  const ctx={getImageData:()=>({data:new Uint8ClampedArray(width*height*4)}),putImageData(){}};
  const e=new window.MatterSim.Engine({getContext:()=>ctx},{
    width,height,seed:52,cells:new Uint8Array(width*height),colors:new Uint32Array(width*height),
  });
  e.rules.gravity=0;e.rules.growth=0;
  return e;
}
function ready(e, i, id) {
  e.write(i,id);
  e.temperature[i]=780;e.burning[i]=1;e.moisture[i]=0;
  window.MatterThermal.touch(e,i);
}
const ashes=e=>e.cells.filter(id=>id===16).length+[...e.foliage.layers.values()].filter(o=>o.id===16).length;

test('visible plant residue rounds exactly once per five and survives saving after four',()=>{
  const e=tray(), row=e.width*9;
  for(let k=0;k<4;k++)ready(e,row+2*k,8);
  e.step();
  assert.equal(ashes(e),0);
  const fork=tray();fork.restore(e.snapshot());
  for(const sim of [e,fork]){
    ready(sim,row+16,40);sim.step();
    assert.equal(sim.cells[row+16],16,'the fifth burnout itself leaves the ash');
    for(let n=0;n<6;n++){ready(sim,row+2*n,8);sim.step();}
    assert.equal(ashes(sim),2);
  }
  assert.deepEqual(fork.snapshot(),e.snapshot());
});

test('wood embers keep their origin when moved and saved, across cooling, water and natural burnout',()=>{
  const source=tray(),row=8*source.width;
  const sites=[3,7,11,15,19].map(x=>row+x);
  for(const i of sites)ready(source,i,5);
  source.step();
  assert.equal(ashes(source),0);
  assert.ok(sites.every(i=>source.cells[i]===21));
  source.swap(sites[0],sites[0]-source.width);sites[0]-=source.width;
  for(const e of [source,(()=>{const fork=tray();fork.restore(source.snapshot());return fork;})()]){
    e.thermal(sites[0],false);
    e.write(sites[1]-1,2);assert.ok(e.react(sites[1],sites[1]-1));
    for(const i of sites.slice(2)){e.life[i]=0;e.update(i);}
    assert.equal(ashes(e),1);
    e.write(sites[0],21);e.thermal(sites[0],false);
    assert.equal(ashes(e),2,'a manually placed ember retains its own material rule');
  }
});

test('a covered crown shares the same residue budget without overwriting its carriers',()=>{
  const e=tray(),row=8*e.width;
  for(let k=0;k<3;k++)ready(e,row+2*k,8);
  e.step();
  const sites=[row+9,row+12,row+16,row+20,row+24,row+27,row+30];
  for(const i of sites){
    e.write(i,34);assert.ok(e.foliage.growLeaf(i,8));
    Object.assign(e.foliage.at(i),{burning:1,temperature:600,moisture:0});
  }
  e.foliage.step();
  assert.equal(ashes(e),2);
  assert.ok(sites.every(i=>e.cells[i]===34));
  assert.ok(sites.every(i=>!e.foliage.at(i)||e.foliage.at(i).id===16));
  const copy=tray();copy.restore(e.snapshot());assert.equal(ashes(copy),2);
  copy.rules.gravity=1;
  copy.foliage.step();
  assert.equal(ashes(copy),2);
  assert.ok(sites.every(i=>!copy.foliage.at(i) && copy.cells[i]===34));
  assert.equal(sites.filter(i=>copy.cells[i-copy.width]===16).length,2);
});

test('old ash stays in the tray, and invalid fractional yield cannot alter a loaded world',()=>{
  const e=tray();
  for(let x=0;x<9;x++)e.write(6*e.width+x,16);
  const legacy=e.snapshot();
  delete legacy.forestAshRemainder;
  const fork=tray();fork.restore(legacy);
  assert.equal(ashes(fork),9);
  ready(fork,5*e.width,8);fork.step();
  const before=fork.snapshot();
  assert.equal(before.forestAshRemainder,1);
  for(const value of [-1,5,1.5,null,'2']){
    assert.throws(()=>fork.restore({...before,forestAshRemainder:value}));
    assert.deepEqual(fork.snapshot(),before);
  }
});
