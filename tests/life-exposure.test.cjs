'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
global.window={};
require('../catalog.js');require('../engine.js');require('../systems.js');
function world(){
  const width=64,height=40,n=width*height;
  const ctx={getImageData:()=>({data:new Uint8ClampedArray(n*4)}),putImageData(){}};
  const engine=new window.MatterSim.Engine({getContext:()=>ctx},{
    width,height,seed:27051,cells:new Uint8Array(n),colors:new Uint32Array(n)
  });
  const sys=new window.MatterSystems.Session(engine,'sandbox',27051,{initialize:false});
  for(let x=0;x<width;x++)engine.write((height-1)*width+x,50);
  return {engine,sys,width,height};
}
function silhouetteOf(sys,animal){
  const out=[];
  for(let y=animal.y-15;y<=animal.y;y++)
    for(let x=animal.x-10;x<=animal.x+10;x++)
      if(sys.creatureAt(x,y)===animal)out.push([x,y]);
  return out;
}
function upperPour(world,id,heading=1,type='grazer',juvenile=false){
  const {sys,engine}=world,a=sys.spawn(type,28,world.height-2);
  a.heading=heading;
  if(juvenile){a.generation=1;a.age=5;}
  const y=a.y, shape=silhouetteOf(sys,a);
  const upper=shape.filter(([x,yy])=>yy<=y-2);
  for(const [x,yy] of upper)engine.paint(x,yy,0,id);
  assert.equal(engine.sample(a.x,y),0);
  assert.ok(upper.length>4);
  return a;
}

test('a head/back pour of molten metal kills even with clear feet, in both orientations and body sizes',()=>{
  for(const [type,young] of [['grazer',false],['grazer',true],['pollinator',false],['resident',false]]){
    for(const heading of [-1,1]){
      const w=world(),a=upperPour(w,34,heading,type,young);
      assert.equal(a.health,100);
      for(let i=0;i<12&&w.sys.agents.includes(a);i++)w.sys.advance();
      assert.equal(w.sys.agents.includes(a),false,type+' '+heading+' survived');
      assert.equal(w.sys.counters.heatDeaths,1);assert.equal(w.sys.counters.deaths,1);
      assert.equal(w.sys.lastLoss.cause,'heat');
      assert.ok(w.engine.cells.includes(16));
    }
  }
});

test('cold water on the same silhouette does not burn, and transparent sprite corners are not hitboxes',()=>{
  const w=world(),a=upperPour(w,2);
  for(let i=0;i<20;i++)w.sys.advance();
  assert.equal(a.health,100);assert.equal(w.sys.counters.heatDeaths,0);
  const v=world(),b=v.sys.spawn('grazer',28,v.height-2);b.heading=1;
  assert.equal(v.sys.creatureAt(b.x-6,b.y-11),null);
  v.engine.paint(b.x-6,b.y-11,0,34);
  assert.equal(v.sys.environment(b,0).heat,0);
});

test('red-hot solid iron injures where room-temperature iron has no effect',()=>{
  const hot=world(),cold=world();
  const a=upperPour(hot,33),b=upperPour(cold,33);
  for(const [x,y] of silhouetteOf(hot.sys,a)){
    const i=y*hot.width+x;
    if(hot.engine.cells[i]===33){hot.engine.temperature[i]=520;window.MatterThermal.touch(hot.engine,i);}
  }
  hot.sys.advance();cold.sys.advance();
  assert.ok(a.health<100);assert.equal(b.health,100);
  assert.equal(a.condition,'heat');
});

test('short immersion is reversible; sustained immersion consumes breath before injury',()=>{
  const w=world(),a=w.sys.spawn('resident',28,30);
  const immerse=()=>{for(const [x,y] of silhouetteOf(w.sys,a))w.engine.write(y*w.width+x,2);};
  for(let i=0;i<12;i++){immerse();w.sys.step();}
  assert.ok(a.breath<90 && a.breath>0);assert.equal(a.health,100);
  for(let i=0;i<15;i++){for(let j=0;j<w.engine.cells.length;j++)if(w.engine.cells[j]===2)w.engine.write(j,0);w.sys.step();}
  assert.equal(a.breath,90);
  for(let i=0;i<180&&w.sys.agents.includes(a);i++){immerse();w.sys.step();}
  assert.equal(w.sys.counters.airDeaths,1);assert.equal(w.sys.counters.heatDeaths,0);
});

test('temperature exposure accumulates, eases after warming and continues identically from a checkpoint',()=>{
  const w=world(),a=w.sys.spawn('grazer',28,w.height-2);
  const chill=()=>{for(const [x,y] of silhouetteOf(w.sys,a)){
    const i=y*w.width+x;w.engine.temperature[i]=-55;window.MatterThermal.touch(w.engine,i);
  }};
  for(let i=0;i<10;i++){chill();w.sys.step();}
  assert.ok(a.chill>0&&a.health===100);
  const reserve=a.chill;
  w.engine.temperature.fill(20);for(let i=0;i<5;i++)w.sys.step();
  assert.ok(a.chill<reserve);
  for(let i=0;i<10;i++){chill();w.sys.step();}
  w.engine.rules.gravity=0;
  const fork=world();fork.engine.restore(w.engine.snapshot());fork.sys.restore(w.sys.snapshot());
  for(let i=0;i<30;i++){w.sys.advance();fork.sys.advance();}
  assert.deepEqual(fork.sys.snapshot(),w.sys.snapshot());assert.deepEqual(fork.engine.snapshot(),w.engine.snapshot());
});

test('unsupported devices and houses fall, and removal of their footing releases them',()=>{
  const w=world(),{engine,sys}=w;
  sys.place('pump',13,2);sys.homes.push({id:sys.nextId++,x:42,y:3});
  for(let y=21;y<w.height;y++){engine.write(y*w.width+13,176);engine.write(y*w.width+42,176);}
  for(let i=0;i<35;i++)sys.advance();
  assert.equal(sys.devices[0].y,20);assert.equal(sys.homes[0].y,20);
  for(let y=21;y<w.height-1;y++){engine.write(y*w.width+13,0);engine.write(y*w.width+42,0);}
  for(let i=0;i<25;i++)sys.advance();
  assert.equal(sys.devices[0].y,w.height-2);assert.equal(sys.homes[0].y,w.height-2);
});
