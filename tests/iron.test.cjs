'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
global.window={};require('../catalog.js');require('../engine.js');require('../systems.js');

function world(w=36,h=24){
  const events=[];
  const ctx={getImageData:()=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(){}};
  const e=new window.MatterSim.Engine({getContext:()=>ctx},{width:w,height:h,seed:411,
    cells:new Uint8Array(w*h),colors:new Uint32Array(w*h)},key=>events.push(key));
  return {e,events};
}
function run(e,n){for(let i=0;i<n;i++)e.step();}
const melt=1538,latent=150;
const energy=(e,i)=>e.temperature[i]+(e.cells[i]===34?latent-e.life[i]:e.life[i]);

test('a fire brush heats the exposed iron face but not an enclosed centre; prolonged fire cannot exceed its source temperature',()=>{
  const {e}=world(),w=e.width,x=14,y=10;
  for(let xx=x-2;xx<=x+2;xx++)for(let yy=y-2;yy<=y+2;yy++)e.paint(xx,yy,0,33);
  assert.equal(e.paint(x,y,0,6),0);assert.equal(e.temperature[y*w+x],20);
  const face=(y-2)*w+x;
  assert.equal(e.paint(x,y-2,0,6),1);assert.ok(e.temperature[face]>20);
  assert.equal(e.temperature[y*w+x],20);
  const {e:single}=world();single.paint(14,23,0,33);
  const i=23*w+14;let highest=20;
  for(let t=0;t<220;t++){if(t%2===0)single.paint(14,23,0,6);single.step();highest=Math.max(highest,single.temperature[i]);}
  assert.ok(highest>500 && highest<=single.materialProperties[6].spawnTemperature,highest);
  assert.equal(single.cells[i],33);assert.equal(single.burning[i],0);
});

test('both phase directions use the same plateau, preserve latent heat, and resume midway through a transition',()=>{
  const {e,events}=world(14,12),x=7,y=11,i=y*e.width+x;
  e.paint(x,y,0,33);
  for(let n=0;n<8;n++)e.paint(x,y,0,0,'heat');
  assert.equal(e.cells[i],33);assert.equal(e.temperature[i],melt);
  assert.ok(e.life[i]>0&&e.life[i]<latent);assert.match(window.MatterThermal.ironState(e,i),/熔化吸热/);
  const {e:copy}=world(14,12);copy.restore(e.snapshot());
  assert.equal(copy.life[i],e.life[i]);
  const before=energy(e,i);e.thermal(i,true);copy.thermal(i,true);
  assert.equal(e.cells[i],34);assert.ok(e.temperature[i]>melt);
  assert.ok(Math.abs(energy(e,i)-before-340/Math.sqrt(3))<=1);
  assert.deepEqual(e.snapshot(),copy.snapshot());
  const liquid=energy(e,i);e.thermal(i,false);
  assert.equal(e.cells[i],34);assert.equal(e.temperature[i],melt);
  assert.match(window.MatterThermal.ironState(e,i),/凝固放热/);
  assert.ok(Math.abs(energy(e,i)-liquid+375/Math.sqrt(3))<=1);
  e.thermal(i,false);assert.equal(e.cells[i],33);assert.ok(e.temperature[i]>1200);
  e.thermal(i,true);e.thermal(i,true);assert.equal(e.cells[i],34);
  assert.ok(events.includes('cast')&&events.includes('iron-remelt'));
  for(const key of ['iron-to-melt','melt-to-iron']){
    assert.ok(e.phaseEvents.some(p=>p.kind===key&&p.temperature===1538));
  }
});

test('same starting temperature, different metal mass: a larger reservoir retains some liquid after the isolated drop freezes',()=>{
  function cooling(radius){
    const {e}=world(35,24);e.rules.gravity=0;e.paint(16,12,radius,34);
    const volume=e.cells.filter(id=>id===34).length;
    assert.ok([...e.temperature].every((t,i)=>e.cells[i]!==34||t===1650));
    run(e,30);
    const liquid=e.cells.filter(id=>id===34).length;
    assert.equal(e.cells.filter(id=>id===33||id===34).length,volume);
    return {liquid,volume};
  }
  assert.equal(cooling(0).liquid,0);
  const large=cooling(5);assert.ok(large.liquid>large.volume/2);
});

test('iron remelted by a real brush flows into the mould at normal gravity and solidifies there',()=>{
  const {e,events}=world(34,28),x=16,y=16,w=e.width;
  for(let cx=x-3;cx<=x+3;cx++)e.paint(cx,23,0,201);
  for(let yy=18;yy<=23;yy++)for(const cx of [x-3,x+3])e.paint(cx,yy,0,201);
  e.paint(x,y+1,0,201);e.paint(x,y,0,33);
  for(let n=0;n<11;n++)e.paint(x,y,0,0,'heat');
  assert.equal(e.sample(x,y),34);
  e.paint(x,y+1,0,0,'erase');
  let reachedLiquid=false;
  for(let n=0;n<90;n++){e.step();if(e.sample(x,22)===34)reachedLiquid=true;}
  assert.ok(reachedLiquid,'the material must still be liquid when it reaches the mould floor');
  assert.equal(e.sample(x,22),33);
  assert.equal(e.cells.filter(id=>id===33||id===34).length,1);
  assert.ok(events.includes('cast')&&events.includes('iron-remelt'));
});

test('material rendering shows graded hot iron and preserves differences in the original surface grain',()=>{
  const {e}=world(12,12),i=61;
  e.write(i,33,0xff736653);e.write(i+1,33,0xffb3a99a);
  const samples=[];
  for(const temp of [20,250,700,1100,1450]){
    e.temperature[i]=e.temperature[i+1]=temp;
    e.frameDirty=true;e.render();samples.push(e.pixels[i]);
    assert.notEqual(e.pixels[i],e.pixels[i+1]);
  }
  assert.equal(samples[0],0xff736653);
  assert.equal(new Set(samples).size,5);
  e.lightDirty.fill(1);window.MatterPhysics.updateLight(e);
  assert.ok(e.incidentLight[i]>0);
  e.temperature[i]=e.temperature[i+1]=150;e.lightDirty.fill(1);window.MatterPhysics.updateLight(e);
  assert.equal(e.incidentLight[i],0);
});

test('an unpowered heater stays cold; connecting real power melts iron in a supported casting pocket',()=>{
  const {e,events}=world(42,24),x=22,y=20,i=y*e.width+x;
  for(let xx=x-3;xx<=x+3;xx++)e.paint(xx,y+1,0,201);
  for(const xx of [x-1,x+1])e.paint(xx,y,0,201);
  e.paint(x,y,0,33);
  const s=new window.MatterSystems.Session(e,'sandbox',411,{initialize:false});
  assert.ok(s.place('heater',x,y-1).ok);
  for(let n=0;n<70;n++)s.advance();
  assert.equal(e.cells[i],33);assert.equal(e.temperature[i],20);assert.equal(s.stats().powered,0);
  assert.ok(s.place('generator',x-5,y-1).ok);
  let ticks=0;
  while(!events.includes('iron-remelt')&&ticks++<180)s.advance();
  assert.ok(s.stats().powered>=1);assert.ok(events.includes('iron-remelt'));
  assert.equal(e.cells[i],34);assert.ok(ticks>=20);
});

test('legacy zero-mask, explicit delta and missing-field snapshots retain the old 1300 degree absolute anchor',()=>{
  const {e}=world(2,1);e.write(1,34);
  const fresh=e.snapshot();assert.equal(e.temperature[1],1650);
  const restored=world(2,1).e;restored.restore(fresh);assert.equal(restored.temperature[1],1650);
  restored.restore({...fresh,fields:Buffer.from([2,0,0]).toString('base64')});
  assert.equal(restored.temperature[1],1300);assert.equal(restored.cells[1],34);
  restored.step();assert.equal(restored.cells[1],33);
  restored.restore({...fresh,fields:Buffer.from([1,0,0,1,0,1,142,0]).toString('base64')});
  assert.equal(restored.temperature[1],1442);
  restored.restore({...fresh,version:1,fields:undefined});
  assert.equal(restored.temperature[1],1300);
});

test('copper and generic metal retain their own origin when using the shared liquid material',()=>{
  for(const id of [24,32]){
    const {e}=world(8,8),i=61;e.write(i,id);
    for(let n=0;n<10&&e.cells[i]!==34;n++)e.thermal(i,true);
    assert.equal(e.cells[i],34);assert.equal(e.life[i],id===24?254:255);
    assert.equal(window.MatterThermal.ironState(e,i),null);
    const saved=world(8,8).e;saved.restore(e.snapshot());assert.equal(saved.life[i],e.life[i]);
    saved.step();assert.ok(saved.cells.includes(34));assert.equal(saved.cells.includes(33),false);
    for(let n=0;n<12&&saved.cells.includes(34);n++)saved.thermal(saved.cells.indexOf(34),false);
    assert.ok(saved.cells.includes(id));assert.equal(saved.cells.includes(33),false);
  }
});

test('a metal bath held at 1030 degrees cannot maintain liquid iron',()=>{
  const {e}=world(19,16),i=7*e.width+8;e.rules.gravity=0;e.write(i,34);
  for(const j of [i-1,i+1,i-e.width,i+e.width])e.write(j,32);
  for(let n=0;n<70;n++){
    for(const j of [i-1,i+1,i-e.width,i+e.width]){e.temperature[j]=1030;window.MatterThermal.touch(e,j);}
    e.step();
  }
  assert.equal(e.cells[i],33);assert.ok(e.temperature[i]<melt);
});
