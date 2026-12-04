'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
global.window={};
require('../catalog.js');require('../engine.js');require('../systems.js');
function lab(){
  const w=48,h=40,n=w*h,ctx={getImageData:()=>({data:new Uint8ClampedArray(n*4)}),putImageData(){}};
  const e=new window.MatterSim.Engine({getContext:()=>ctx},{width:w,height:h,seed:22,cells:new Uint8Array(n),colors:new Uint32Array(n)});
  const s=new window.MatterSystems.Session(e,'sandbox',22,{initialize:false});
  e.rules.gravity=0;
  const probe=(x,y)=>window.MatterElectric.measure(e,s.devices,x,y);
  return {e,s,probe};
}
test('at the same held potential a metal point concentrates the external field, but an open circuit has no steady current',()=>{
  const {e,s,probe}=lab();
  for(let y=13;y<=26;y++)for(let x=12;x<=33;x++)e.paint(x,y,0,32);
  for(let y=7;y<13;y++)e.paint(22,y,0,32);
  s.place('generator',16,20);for(let i=0;i<22;i++)s.advance();
  const tip=probe(22,7), flat=probe(26,26), inside=probe(23,20);
  assert.equal(tip.potential,flat.potential);
  assert.ok(tip.field>flat.field*1.55,JSON.stringify({tip,flat}));
  assert.equal(inside.field,0);assert.equal(tip.current,0);assert.equal(tip.closed,false);
  e.paint(42,10,0,19);
  assert.equal(probe(42,10).current,0);
});
test('a source and a separate return drive current, insulation interrupts it, and an independent parallel path still carries current',()=>{
  const {e,s,probe}=lab();
  for(let x=5;x<=35;x++)e.paint(x,18,0,32);
  s.place('generator',5,18);s.place('returnNode',35,18);
  const straight=probe(16,18);
  assert.equal(straight.closed,true);assert.ok(Math.abs(straight.current-100/30)<.02);
  assert.ok(probe(6,18).potential>probe(33,18).potential);
  for(let x=5;x<=35;x++)e.paint(x,25,0,32);
  for(let y=19;y<25;y++)for(const x of [5,35])e.paint(x,y,0,32);
  const parallel=probe(16,25);
  assert.ok(parallel.current>2 && parallel.current<straight.current);
  e.write(18*e.width+19,19);
  assert.ok(probe(16,18).current<.02);assert.ok(probe(16,25).current>2);
  e.write(25*e.width+19,19);
  assert.equal(probe(16,18).current,0);assert.equal(probe(16,18).closed,false);
});
