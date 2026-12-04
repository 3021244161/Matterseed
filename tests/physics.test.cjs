'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
global.window = {};
require('../catalog.js');
require('../engine.js');
const {Engine, elements, materialProperties} = window.MatterSim;
function make(w=24,h=18){
  const ctx={getImageData:()=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(){}};
  return new Engine({getContext:()=>ctx},{width:w,height:h,seed:42,cells:new Uint8Array(w*h),colors:new Uint32Array(w*h)});
}
const run=(e,n)=>{for(let i=0;i<n;i++)e.step();};

test('all materials expose their intrinsic properties and the probe measures live state',()=>{
  assert.equal(materialProperties.length,elements.length);
  const e=make();
  for(const p of materialProperties){
    for(const key of ['conductivity','magneticResponse','magneticStrength','porosity','transmission','insulation','flammability','thermalConductivity','corrosivity','corrosionResistance','viscosity']){
      assert.ok(Number.isFinite(p[key]) && p[key]>=0 && p[key]<=1,key);
    }
    assert.ok(p.mass>0 && p.heatCapacity>0 && p.heatResistance>0);
  }
  e.paint(9,4,0,35);
  const s=e.inspect(9,4);
  assert.equal(s.id,35);assert.equal(s.moisture,100);assert.equal(s.light,100);
  assert.ok(s.properties.conductivity>materialProperties[2].conductivity);
  assert.equal(e.inspect(-1,5),null);
});

test('actual water wets porous soil; removing a roof restores the measured light',()=>{
  const e=make();e.rules.gravity=0;
  e.paint(10,9,0,37);e.paint(11,9,0,2);
  const initial=e.inspect(10,9);
  e.paint(10,7,0,3);assert.equal(e.inspect(10,9).light,0);
  run(e,48);assert.ok(e.inspect(10,9).moisture>initial.moisture);
  e.paint(10,7,0,0,'erase');assert.equal(e.inspect(10,9).light,100);
  e.paint(10,7,0,19);assert.ok(e.inspect(10,9).light>70 && e.inspect(10,9).light<100);
});

test('charge propagates along copper, stops at insulation and can be sourced by a real powered device',()=>{
  const e=make();e.rules.gravity=0;
  for(let x=1;x<=12;x++)e.paint(x,5,0,x===7?19:32);
  assert.equal(e.paint(1,5,0,32,'charge'),1);
  run(e,7);
  assert.ok(e.inspect(5,5).charge>30);assert.equal(e.inspect(8,5).charge,0);
  e.paint(7,5,0,0,'erase');e.paint(7,5,0,32);
  const {Session}=requireSystems();
  const s=new Session(e,'sandbox',42,{initialize:false});s.place('generator',1,5);
  for(let i=0;i<20;i++){e.step();s.step();}
  assert.ok(e.inspect(11,5).charge>30);
  function requireSystems(){require('../systems.js');return window.MatterSystems;}
});

test('saltwater exposure accumulates damage, and copper resists longer than iron',()=>{
  const e=make();e.rules.gravity=0;
  e.paint(4,8,0,33);e.paint(5,8,0,35);
  e.paint(14,8,0,32);e.paint(15,8,0,35);
  run(e,12);
  const iron=e.inspect(4,8), copper=e.inspect(14,8);
  assert.equal(iron.id,33);assert.ok(iron.corrosion>copper.corrosion && copper.corrosion>0);
  run(e,60);assert.equal(e.inspect(4,8).id,31);assert.equal(e.inspect(14,8).id,32);
});

test('magnetite attracts an isolated iron particle, while a fixed beam remains anchored',()=>{
  const e=make(),floor=e.height-1;
  e.paint(5,floor,0,70);e.paint(10,floor,0,33);
  for(let y=floor-1;y<=floor;y++)e.paint(8,y,0,3);
  e.paint(8,floor-2,0,33);
  run(e,18);
  assert.equal(e.sample(8,floor-2),33);
  // The anchored sample above is in the way of a straight path; test the free
  // grain on a second bare stretch of the same floor.
  e.paint(17,floor,0,70);e.paint(22,floor,0,33);run(e,18);
  assert.equal(e.sample(18,floor),33);assert.equal(e.sample(22,floor),0);
});

test('particle fields move with fluid and survive branches, invalid data and legacy migration',()=>{
  const e=make();e.paint(10,6,0,2);const i=6*24+10;
  e.temperature[i]=53;e.moisture[i]=84;e.charge[i]=27;
  e.swap(i,i+24);
  assert.equal(e.inspect(10,7).temperature,53);assert.equal(e.inspect(10,7).charge,27);
  const snapshot=e.snapshot();assert.equal(snapshot.version,4);
  const clone=make();clone.restore(snapshot);
  assert.deepEqual(clone.snapshot(),snapshot);
  const malformed={...snapshot,fields:'AAAB'};
  assert.throws(()=>clone.restore(malformed));assert.deepEqual(clone.snapshot(),snapshot);
  const legacy={...snapshot,version:1};delete legacy.fields;
  clone.restore(legacy);
  const migrated=clone.inspect(10,7);
  assert.equal(migrated.id,2);assert.equal(migrated.temperature,20);assert.equal(migrated.moisture,100);
});

test('a powered heater dries and melts soil inside a heat-resistant ceramic trough',()=>{
  const e=make(44,30);
  const ticks=new Map();e.onDiscover=id=>{if(!ticks.has(id))ticks.set(id,e.tick);};
  require('../systems.js');
  const s=new window.MatterSystems.Session(e,'sandbox',12,{initialize:false});
  for(let x=8;x<33;x++)for(const y of [22,23])e.write(y*e.width+x,50);
  for(const x of [15,25])for(let y=17;y<=21;y++)e.write(y*e.width+x,50);
  e.write(21*e.width+20,4);
  s.place('generator',12,18);s.place('heater',20,18);
  for(let i=0;i<150&&!ticks.has('earthmelt');i++){e.step();s.step();}
  assert.ok(ticks.get('desiccate')>1 && ticks.get('earthmelt')>ticks.get('desiccate'),JSON.stringify([...ticks]));
});

test('a conductive pixel path powers a distant pump, an insulating break drains its potential',()=>{
  const e=make(48,22);e.rules.gravity=0;
  require('../systems.js');
  const s=new window.MatterSystems.Session(e,'sandbox',42,{initialize:false});
  s.place('generator',4,11);s.place('pump',24,11);
  for(let x=4;x<=32;x++)e.write(11*e.width+x,32);
  e.write(12*e.width+23,2);
  for(let i=0;i<32;i++){e.step();s.step();}
  assert.equal(s.stats().powered,0);assert.equal(s.counters.pumped,0);
  s.place('returnNode',32,11);
  for(let i=0;i<8;i++){e.step();s.step();}
  assert.equal(s.stats().powered,1);assert.equal(s.counters.pumped,1);
  e.write(11*e.width+15,19);
  for(let i=0;i<65;i++){e.step();s.step();}
  assert.equal(s.stats().powered,0);
});
