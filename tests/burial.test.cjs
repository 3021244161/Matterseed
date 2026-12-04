'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
global.window={};require('../catalog.js');require('../engine.js');require('../systems.js');
function pen(type='grazer',w=48,h=38){
  const n=w*h,ctx={getImageData:()=>({data:new Uint8ClampedArray(n*4)}),putImageData(){}};
  const e=new window.MatterSim.Engine({getContext:()=>ctx},{width:w,height:h,seed:11,cells:new Uint8Array(n),colors:new Uint32Array(n)});
  const s=new window.MatterSystems.Session(e,'sandbox',11,{initialize:false});e.rules.growth=0;
  for(let x=0;x<w;x++)e.write((h-1)*w+x,3);
  const a=s.spawn(type,24,h-2);a.heading=1;
  return {e,s,a,w,h};
}
const run=(g,n)=>{for(let k=0;k<n;k++)g.s.advance();};
function fill(g,id,from,to=g.h-2){
  for(let y=from;y<=to;y++)for(let x=0;x<g.w;x++)g.e.write(y*g.w+x,id);
}

test('a normally falling soil heap covers both sides of the head and suffocates a trapped land animal',()=>{
  for(const type of ['grazer','resident','pollinator']){
    for(const heading of [-1,1]){
      const g=pen(type);g.a.heading=heading;
      // A basin prevents the mobile species leaving the affected site before exposure.
      for(let y=12;y<g.h-1;y++)for(const x of [15,34])g.e.write(y*g.w+x,201);
      for(let y=13;y<g.h-1;y++)for(let x=16;x<=33;x++)g.e.write(y*g.w+x,4);
      run(g,12);
      assert.equal(g.a.condition,'buried',type+' '+heading);
      assert.ok(g.a.breath<90 && g.a.burialDepth>0);
      for(let k=0;k<170 && g.s.agents.includes(g.a);k++)g.s.advance();
      assert.equal(g.s.counters.buriedDeaths,1,type+' '+heading);
      assert.equal(g.s.counters.heatDeaths,0);
      assert.equal(g.s.agents.length,0);
    }
  }
});

test('buried feet with an open head keep breathing, and clearing a shallow burial in time saves the animal',()=>{
  const g=pen();
  fill(g,1,g.h-5);
  run(g,28);
  assert.equal(g.a.breath,90);assert.equal(g.a.health,100);
  fill(g,1,15);run(g,24);
  assert.equal(g.a.airAccess,'buried');
  const low=g.a.breath;
  for(let y=12;y<g.h-6;y++)for(let x=0;x<g.w;x++)g.e.write(y*g.w+x,0);
  run(g,40);
  assert.ok(g.s.agents.includes(g.a));assert.ok(g.a.breath>low);
  assert.equal(g.a.airAccess,'open');assert.equal(g.s.counters.buriedDeaths,0);
});

test('a closed air space supplies only its finite shared reserve, and venting restores breathing',()=>{
  const g=pen('resident',18,18);
  g.a.x=9;g.a.y=15;g.a.heading=1;
  // Keep the resident and a small contiguous air cavity inside an impermeable shell.
  for(let y=0;y<g.h;y++)for(let x=0;x<g.w;x++){
    if(x<7||x>11||y<8||y>15)g.e.write(y*g.w+x,201);
  }
  run(g,28);assert.equal(g.a.airAccess,'pocket');assert.equal(g.a.breath,90);
  for(let k=0;k<230 && g.a.breath>=72;k++)g.s.advance();
  assert.ok(g.a.breath<72 && g.a.health>0);
  const state=g.e.snapshot(),life=g.s.snapshot();
  assert.ok(life.airDebt.length>0);
  const fork=pen('resident',18,18);fork.e.restore(state);fork.s.restore(life);
  for(let y=0;y<8;y++)g.e.write(y*g.w+9,0);
  run(g,45);assert.equal(g.a.breath,90);assert.equal(g.a.airAccess,'open');
  run(fork,180);assert.equal(fork.s.counters.airDeaths,1);
});

test('an interrupted burial and pressure-driven death replay identically from a saved checkpoint',()=>{
  const g=pen();fill(g,4,8);
  run(g,19);
  const fork=pen();
  fork.e.restore(g.e.snapshot());fork.s.restore(g.s.snapshot());
  assert.equal(fork.s.agents[0].burialLoad,g.a.burialLoad);
  run(g,140);run(fork,140);
  assert.deepEqual(fork.s.snapshot(),g.s.snapshot());
  assert.equal(g.s.counters.buriedDeaths,1);
});

test('a fish buried in sediment loses access to water and counts as a burial death',()=>{
  const g=pen('fish');
  fill(g,2,12);run(g,8);
  assert.equal(g.a.airAccess,'gills');
  fill(g,1,6);run(g,12);
  assert.equal(g.a.airAccess,'buried');
  assert.equal(g.a.condition,'buried');
  run(g,100);
  assert.equal(g.s.counters.buriedDeaths,1);
  assert.equal(g.s.counters.airDeaths,0);
});
