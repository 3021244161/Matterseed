'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
global.window={};require('../catalog.js');require('../engine.js');
function world(w=52,h=34){
  const context={getImageData:()=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(){}};
  return new window.MatterSim.Engine({getContext:()=>context},{width:w,height:h,seed:391,cells:new Uint8Array(w*h),colors:new Uint32Array(w*h)});
}
const at=(e,x,y)=>y*e.width+x;
test('the temperature ramp is transparent at room temperature and distinguishes cold, hot and very hot matter',()=>{
  const color=window.MatterFields.colorAt;
  assert.equal(color(20)[3],0);
  for(const t of [-100,-30,0]){const [r,,b,a]=color(t);assert.ok(b>r&&a>0);}
  for(const t of [60,100,235,600,1200]){const [r,,b,a]=color(t);assert.ok(r>b&&a>0);}
  assert.ok(color(-100)[3]>color(0)[3]);assert.ok(color(1200)[3]>color(100)[3]);
  assert.equal(new Set([-30,20,100,235,600,1200].map(t=>color(t).join(','))).size,6);
});
test('emitted light is local, reaches a solid face and is attenuated by glass or blocked behind an opaque sheet',()=>{
  const levels=[];
  for(const barrier of [0,19,201]){
    const e=world();
    e.paint(20,15,0,183);
    if(barrier)for(let y=0;y<e.height;y++)e.paint(23,y,0,barrier);
    window.MatterPhysics.updateLight(e);
    assert.equal(e.temperature[at(e,20,15)],20);
    assert.ok(e.incidentLight[at(e,23,15)]>0);
    assert.equal(e.incidentLight[at(e,20,31)],0);
    levels.push(e.incidentLight[at(e,24,15)]);
  }
  assert.ok(levels[0]>levels[1]&&levels[1]>0);assert.equal(levels[2],0);
});
test('removing an enclosed flame removes its emitted light while the adjoining copper remains hot',()=>{
  const e=world(),center=at(e,22,16),copper=center+1;
  e.rules.gravity=0;
  e.write(center,6);e.write(copper,32);
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)
    if((dx||dy)&&(dy!==0||dx!==1))e.write(center+dy*e.width+dx,3);
  for(let n=0;n<6;n++)e.step();
  window.MatterPhysics.updateLight(e);
  assert.equal(e.cells[center],6);assert.ok(e.temperature[copper]>80 && e.incidentLight[copper]>0);
  e.paint(22,16,0,0,'erase');window.MatterPhysics.updateLight(e);
  assert.equal(e.incidentLight[copper],0);
  assert.ok(e.temperature[copper]>80);
  e.step();assert.ok(e.temperature[copper]>60);
});
