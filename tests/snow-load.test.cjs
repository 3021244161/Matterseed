'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
global.window={};require('../catalog.js');require('../engine.js');require('../systems.js');
function world(w=70,h=62){
  const e=new window.MatterSim.Engine({getContext:()=>({getImageData:()=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(){}})},
    {width:w,height:h,seed:315,cells:new Uint8Array(w*h),colors:new Uint32Array(w*h)});
  return e;
}
const run=(e,n)=>{for(let t=0;t<n;t++)e.step();};
const count=(e,id)=>e.cells.filter(v=>v===id).length;
function snowBed(e,base=17){
  const w=e.width;
  e.rules.ambientTemperature=-30;
  for(let x=0;x<w;x++)e.write((e.height-1)*w+x,201);
  for(let y=44;y<e.height-1;y++)for(let x=12;x<=58;x++)e.write(y*w+x,base);
  run(e,60);
}
function center(e,id){let mass=0,total=0;for(let i=0;i<e.cells.length;i++)if(e.cells[i]===id){mass++;total+=Math.floor(i/e.width);}return total/mass;}
test('snow above a settled cold bed causes no early water rows or animated surface signal',()=>{
  const e=world();snowBed(e);const control=world();control.restore(e.snapshot());
  e.paint(35,4,5,17);
  for(let t=0;t<32;t++){
    run(e,1);run(control,1);
    assert.deepEqual(e.cells.slice(38*e.width),control.cells.slice(38*e.width));
    assert.equal(e.fluids.ripples.length,0);
  }
  assert.equal(count(e,2),0);
});
test('a contact wave begins on the struck pool and cannot cross a divider or keep rippling after settling',()=>{
  const e=world(),w=e.width;
  for(let y=36;y<e.height;y++)for(let x=0;x<w;x++)e.write(y*w+x,x===38?201:2);
  e.paint(32,10,0,3);let first=-1;
  for(let t=0;t<90;t++){
    e.step();
    if(e.fluids.ripples.length&&first<0){first=t;assert.ok(center(e,3)>=34);}
    if(t<14)assert.equal(e.fluids.ripples.length,0);
    if(e.fluids.ripples.length){
      const shade=new Uint32Array(e.cells.length);
      e.fluids.drawRipples(shade,()=>1);
      assert.ok(shade.every((v,i)=>!v||i%w<38));
    }
  }
  assert.ok(first>=0);assert.equal(e.fluids.ripples.length,0);
});

test('a landed snow layer in warm air can form real meltwater even with no incoming particle or impact wave',t=>{
  const e=world(40,42),w=e.width,y=e.height-2;
  for(let x=0;x<w;x++){e.write((y+1)*w+x,201);e.write(y*w+x,17);}
  let step=0;
  while(step<350 && !count(e,2)){e.step();step++;}
  assert.ok(count(e,2)>0);assert.equal(count(e,2)+count(e,17),w);
  assert.equal(e.fluids.ripples.length,0);
  t.diagnostic(`20 °C, first actual meltwater at step ${step}, no fresh snowfall`);
});
test('a brush load of rock penetrates loose snow, conserves both materials and replays partway',t=>{
  const e=world();snowBed(e);const snow=count(e,17),before=e.cells.slice();
  e.paint(35,30,4,3);const stone=count(e,3);
  run(e,14);const mid=e.snapshot(),copy=world();copy.restore(mid);
  run(e,66);run(copy,66);assert.deepEqual(e.snapshot(),copy.snapshot());
  assert.equal(count(e,3),stone);assert.equal(count(e,17),snow);
  assert.ok(center(e,3)>53);assert.ok(e.cells.some((v,i)=>v===3 && before[i]===17));
  const firm=world();snowBed(firm,201);firm.paint(35,30,4,3);run(firm,80);
  assert.ok(center(firm,3)<44);
  t.diagnostic(`rock center on snow ${center(e,3).toFixed(1)}, on masonry ${center(firm,3).toFixed(1)}, grains ${stone}`);
});
test('a solid ice block and a machine load yield unconfined snow while real masonry supports the same footprint',()=>{
  for(const base of [17,201]){
    const e=world();snowBed(e,base);e.paint(35,33,4,10);run(e,75);
    assert.ok(base===17?center(e,10)>44:center(e,10)<44, 'ice '+base+' '+center(e,10));
    const other=world();snowBed(other,base);const s=new window.MatterSystems.Session(other,'sandbox',315,{initialize:false});
    s.place('generator',35,38);
    for(let k=0;k<100;k++)s.advance();
    assert.ok(base===17?s.devices[0].y>=45:s.devices[0].y<44,'machine '+base+' '+s.devices[0].y);
  }
});

test('compressing a snow corridor cannot extract a distant water parcel through its dry interior',()=>{
  const e=world(35,26),w=e.width,y=19;
  for(let x=0;x<w;x++){
    e.write((y+1)*w+x,201);e.write(y*w+x,x<10?201:x<25?17:2);
  }
  const mark=0xff768ad1;
  e.colors[y*w+25]=mark;
  assert.equal(e.fluids.yieldPath(y*w+14,95),null);
  e.paint(14,y-1,0,3);
  e.step();
  const i=e.colors.indexOf(mark);
  assert.ok(i>=0);assert.ok(i%w>=24);
  assert.equal(count(e,2),10);assert.equal(count(e,17),15);
});
