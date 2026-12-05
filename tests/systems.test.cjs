'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
global.window = {};
global.document = {createElement() {
  const canvas = {getContext() {return {
    createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)};},
    drawImage(){},putImageData(){},
    getImageData(){return {data:new Uint8ClampedArray(canvas.width*canvas.height*4)};}
  };}};
  return canvas;
}};
if(fs.existsSync(path.join(__dirname,'../catalog.js')))require('../catalog.js');
require('../engine.js');
require('../landscape.js');
require('../systems.js');
const {Session,modes}=window.MatterSystems;
function create(mode,scene,seed=512,initialize=true){
  const engine=new window.MatterSim.Engine(document.createElement('canvas'),scene);
  const sys=new Session(engine,mode,seed,{initialize});
  engine.onDiscover=id=>sys.observe(id);
  return {engine,sys};
}
function blank(mode='sandbox',w=54,h=25){
  return create(mode,{width:w,height:h,cells:new Uint8Array(w*h),colors:new Uint32Array(w*h),seed:512});
}
function run({engine,sys},n){for(let i=0;i<n;i++){engine.step();sys.step();}}

test('all six modes have their own starting states, budgets or measurable objectives',()=>{
  assert.equal(modes.length,6);
  const scene=window.MatterLandscape.generate('valley',416,232);
  for(const {id} of modes){
    const {sys}=create(id,scene);
    assert.equal(sys.stats().budget,id==='survival'?480:null);
    assert.equal(sys.progress().length===0,id==='sandbox');
    assert.equal(sys.stats().residents>0,id==='civilization');
    if(id==='sandbox'){
      assert.equal(sys.stats().grazers,2);
      assert.equal(sys.stats().pollinators,1);
    }
  }
  assert.equal(blank().sys.stats().population,0);
});

test('survival charges only changed paint cells and stops the stroke exactly at the available budget',()=>{
  const {sys,engine}=blank('survival');
  assert.equal(sys.paint(0,0,0,3).changed,1);
  assert.equal(sys.paint(0,0,0,3).changed,0);
  assert.equal(sys.budget,479);
  assert.equal(sys.paint(23,11,40,3).changed,479);
  assert.equal(engine.cells.filter(Boolean).length,480);
  assert.equal(sys.budget,0);
  assert.equal(sys.paint(0,0,1,3).ok,false);
  assert.equal(sys.place('wire',32,18).ok,false);
  assert.equal(sys.paint(0,0,0,0,'erase').changed,1);
  assert.equal(sys.observe('freeze'),true);
  assert.equal(sys.observe('freeze'),false);
  assert.equal(sys.budget,16);
});

test('an actual connected circuit conveys material and heat; removing the relay cuts power',()=>{
  const world=blank('challenge'),{sys,engine}=world;
  engine.rules.gravity=0;
  sys.place('generator',4,12);sys.place('pump',25,12);sys.place('heater',22,5);
  engine.paint(22,13,0,2);engine.paint(22,4,0,10);
  run(world,4);
  assert.equal(sys.counters.pumped,0);assert.equal(engine.sample(22,4),10);
  sys.place('wire',15,12);run(world,4);
  assert.equal(sys.stats().powered,2);
  assert.equal(sys.counters.pumped,1);assert.equal(engine.sample(22,13),0);
  assert.equal(engine.sample(29,10),2);
  assert.equal(engine.sample(22,4),2);assert.equal(sys.counters.heated,1);
  assert.equal(sys.remove(15,12),true);
  assert.equal(sys.stats().powered,0);
  assert.equal(sys.counters.pumped,1);assert.equal(sys.progress().find(p=>p.metric==='pumped').value,1);
});

test('a powered pump carries saline water without filtering it into fresh water',()=>{
  const {sys,engine}=blank('challenge');
  engine.rules.gravity=0;
  sys.place('generator',4,12);sys.place('wire',15,12);sys.place('pump',25,12);
  const from=13*engine.width+22,out=10*engine.width+29;
  engine.write(from,35);engine.temperature[from]=61;
  sys.powerDevices();
  assert.equal(sys.counters.pumped,1);
  assert.equal(engine.cells[from],0);
  assert.equal(engine.cells[out],35);
  assert.equal(engine.temperature[out],61);
});

test('laboratory completion follows actual engine reactions',()=>{
  const world=blank('lab'),{sys,engine}=world;
  engine.rules.gravity=0;
  engine.paint(14,12,0,41);engine.paint(15,12,0,2);run(world,8);
  assert.ok(sys.progress().find(m=>m.metric==='soilcycle').complete);
  assert.equal(sys.progress().find(m=>m.metric==='bloom').complete,false);
  engine.paint(14,11,0,7);run(world,24);
  assert.equal(sys.progress().find(m=>m.metric==='bloom').complete,false);
  run(world,96);
  assert.ok(sys.progress().find(m=>m.metric==='bloom').complete);
  assert.equal(sys.observe('imaginary'),false);
});

test('deer forage, breed, pass down alleles and return compost when starved',()=>{
  const world=blank(),{sys,engine}=world;
  for(let x=0;x<engine.width;x++){engine.paint(x,21,0,3);engine.write(20*engine.width+x,8);}
  sys.place('grazer',11,19);sys.place('grazer',14,19);
  const parents=sys.agents.map(a=>({...a.genes}));
  run(world,480);
  assert.ok(sys.counters.fed>=2);assert.ok(sys.counters.births>0);
  const child=sys.agents.find(a=>a.generation===1);assert.ok(child);
  for(const key of ['tint','agility','sight'])assert.ok(parents.some(p=>Math.abs(child.genes[key]-p[key])<=1));
  const barren=blank();barren.sys.place('grazer',8,5);
  run(barren,2300);
  assert.equal(barren.sys.counters.deaths,1);assert.equal(barren.sys.agents.length,0);
  assert.ok(barren.engine.cells.includes(41));
});

test('butterflies feed, leave pollinated seeds and deplete a flower until its nectar regrows',()=>{
  const world=blank('genesis'),{sys,engine}=world;
  for(let x=2;x<40;x++)engine.paint(x,19,0,3);
  for(let y=20;y<engine.height;y++)for(let x=2;x<40;x++)engine.paint(x,y,0,176);
  engine.write(18*engine.width+15,38);sys.place('pollinator',15,17);
  run(world,8);
  assert.equal(sys.counters.pollinated,1);
  assert.equal(sys.nectarSites.size,1);
  assert.equal(engine.sample(15,18),38);
  assert.ok(engine.cells.includes(7));
});

test('growth settings pause reproduction and pollen, retain foraging and building, and advance biological clocks at double rate',()=>{
  function deerHabitat(rate){
    const world=blank(),{sys,engine}=world;
    engine.rules.growth=rate;
    for(let x=0;x<engine.width;x++){engine.paint(x,21,0,3);engine.write(20*engine.width+x,8);}
    for(let y=22;y<engine.height;y++)engine.write(y*engine.width+12,3);
    sys.place('grazer',11,19);sys.place('grazer',14,19);
    // Hold nutrition and breeding readiness equal while comparing both clocks.
    for(const a of sys.agents){a.energy=120;a.cooldown=24;}
    return world;
  }
  function firstBirth(world,max){
    for(let i=1;i<=max;i++){run(world,1);if(world.sys.counters.births)return i;}
    return 0;
  }
  const normal=firstBirth(deerHabitat(1),400), fast=firstBirth(deerHabitat(2),400);
  assert.ok(normal>fast&&fast>0,'Double growth shortens time to the first inherited offspring');
  const paused=deerHabitat(0);
  for(const a of paused.sys.agents)a.energy=75;
  assert.equal(firstBirth(paused,50),0);assert.ok(paused.sys.counters.fed>0);
  paused.engine.rules.growth=1;assert.ok(firstBirth(paused,400)>0);

  const blossom=blank('genesis',12,15),{sys,engine}=blossom;
  engine.rules.growth=0;
  for(let x=0;x<12;x++){engine.paint(x,13,0,3);if(x%2)engine.write(12*engine.width+x,38);}
  engine.write(14*engine.width+5,3);
  sys.place('pollinator',5,11);run(blossom,8);
  assert.ok(sys.counters.fed>0);assert.equal(sys.counters.pollinated,0);
  const [site,ripe]=[...sys.nectarSites][0];
  const remaining=ripe-sys.tick;run(blossom,8);
  assert.equal(sys.nectarSites.get(site)-sys.tick,remaining);
  engine.rules.growth=2;run(blossom,8);
  assert.equal(sys.nectarSites.get(site)-sys.tick,remaining-16);
  run(blossom,160);assert.ok(sys.counters.pollinated>0);

  const scene=window.MatterLandscape.generate('valley');
  const settlement=create('civilization',scene);
  settlement.engine.rules.growth=0;run(settlement,350);
  assert.ok(settlement.sys.counters.fed>0&&settlement.sys.homes.length>0);
  assert.equal(settlement.sys.counters.residentBirths,0);
  settlement.engine.rules.growth=2;run(settlement,450);
  assert.ok(settlement.sys.counters.residentBirths>0);
});

test('real valley and floating-island inhabitants reach their ecology and civilization goals unaided',()=>{
  for(const [biome,seed] of [['valley',512],['hanging',1729]]){
    const scene=window.MatterLandscape.generate(biome,416,232,seed);
    for(const mode of ['civilization','genesis']){
      const world=create(mode,scene,seed),{sys}=world;
      const deer=sys.agents.filter(a=>a.type==='grazer');
      assert.ok(Math.abs(deer[0].x-deer[1].x)>=14);
      run(world,2400);
      if(mode==='civilization'){
        assert.ok(sys.counters.harvested>=4);
        assert.ok(sys.homes.length);assert.ok(sys.counters.residentBirths>0);
      }
      assert.ok(sys.progress().every(m=>m.complete),biome+' '+mode+': '+JSON.stringify(sys.counters));
    }
  }
});

test('disasters change matter and restore identically alongside a live world branch',()=>{
  const world=blank(),{sys,engine}=world;
  for(let x=0;x<engine.width;x++)engine.paint(x,18,0,2);
  sys.runDisaster('cold');assert.ok(engine.cells.includes(10));
  sys.runDisaster('drought');assert.ok(engine.cells.includes(12));
  sys.runDisaster('flood');assert.equal(sys.event.id,'flood');
  sys.place('grazer',9,9);sys.place('generator',22,5);sys.place('heater',26,8);
  run(world,17);
  const checkpoint=JSON.parse(JSON.stringify({sys:sys.snapshot(),engine:engine.snapshot()}));
  const branch=blank();
  branch.engine.restore(checkpoint.engine);branch.sys.restore(checkpoint.sys);
  run(world,200);run(branch,200);
  assert.deepEqual(branch.engine.snapshot(),engine.snapshot());assert.deepEqual(branch.sys.snapshot(),sys.snapshot());
  const before=sys.snapshot();
  const invalid=structuredClone(before);invalid.agents[0].genes.sight=10000;
  assert.throws(()=>sys.restore(invalid));assert.deepEqual(sys.snapshot(),before);
});
