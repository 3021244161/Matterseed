'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
global.window={};require('../catalog.js');require('../engine.js');
const WATER=2, WOOD=5, FIRE=6, STEAM=12, EMBER=21, BRINE=35, WALL=201;
function lab(){
  const w=36,h=26,n=w*h,ctx={getImageData:()=>({data:new Uint8ClampedArray(n*4)}),putImageData(){}};
  const e=new window.MatterSim.Engine({getContext:()=>ctx},{width:w,height:h,seed:190,cells:new Uint8Array(n),colors:new Uint32Array(n)});
  e.rules.gravity=0;
  return e;
}
function plate(e,water){
  for(let y=9;y<e.height;y++)for(let x=1;x<e.width-1;x++)e.write(y*e.width+x,water);
  const wood=[];
  for(let y=15;y<=19;y++)for(let x=15;x<=21;x++){const i=y*e.width+x;e.write(i,WOOD);wood.push(i);}
  return wood;
}
function light(e,i){
  const x=i%e.width,y=Math.floor(i/e.width);
  for(let k=0;k<12&&!e.burning[i];k++)e.paint(x,y,0,FIRE);
  assert.ok(e.burning[i],'an exposed, dry, heated wooden face must light');
}
test('inside a submerged wooden block neither neighbouring fuel nor the fire brush supplies oxygen',()=>{
  for(const liquid of [WATER,BRINE,36,146]){
    const e=lab(),wood=plate(e,liquid),i=17*e.width+18;
    for(let k=0;k<12;k++)e.paint(18,17,3,FIRE);
    assert.equal(e.temperature[i],20);
    for(let k=0;k<9;k++)e.thermal(i,true);
    assert.ok(e.temperature[i]>e.materialProperties[WOOD].ignitionPoint);
    assert.equal(e.burning[i],0);
    // A recorded old fire may have reached every interior pixel.
    for(const site of wood){e.temperature[site]=550;e.burning[site]=70;window.MatterThermal.touch(e,site);}
    const fork=lab();fork.restore(e.snapshot());
    for(const sim of [e,fork]){
      sim.step();
      assert.ok(wood.every(site=>sim.cells[site]===WOOD&&!sim.burning[site]));
      assert.ok(sim.temperature[i]>90,'stored heat survives the loss of the flame');
      for(let t=0;t<15;t++)sim.step();
      assert.equal(sim.cells.filter(id=>id===WOOD).length,wood.length);
    }
    assert.deepEqual(e.snapshot(),fork.snapshot());
  }
});
test('a bent vent supplies a wooden face; closing it leaves only the gas already in the pocket',()=>{
  const e=lab(),w=e.width,i=17*w+18;
  for(let y=0;y<e.height;y++)for(let x=0;x<w;x++)e.write(y*w+x,WALL);
  e.write(i,WOOD);
  for(let x=19;x<=23;x++)e.write(17*w+x,0);
  for(let y=0;y<17;y++)e.write(y*w+23,0);
  light(e,i);
  e.write(9*w+23,WALL);
  assert.ok(!window.MatterThermal.vented(e,i) && window.MatterThermal.fuelAir(e,i));
  e.step();assert.ok(e.cells.includes(20),'enclosed air was consumed at the fuel face');
  for(let t=0;t<140;t++)e.step();
  assert.equal(e.burning[i],0);assert.equal(e.cells[i],WOOD);
  e.write(9*w+23,0);light(e,i);
});
test('steam and an ember in a flooded cavity cannot restart a smothered log',()=>{
  const e=lab(),wood=plate(e,WATER),i=17*e.width+18;
  e.write(i+1,EMBER);e.write(i-1,STEAM);
  e.temperature[i]=670;window.MatterThermal.touch(e,i);
  for(let t=0;t<28;t++){
    e.step();
    assert.ok(wood.every(j=>e.cells[j]!==WOOD||!e.burning[j]));
    assert.equal(e.cells.includes(FIRE),false);
  }
});

test('extinguishing, moving, saving and relighting a log use the fuel actually left',()=>{
  const e=lab(),i=14*e.width+18,j=i+3;
  e.write(i,WOOD);light(e,i);
  for(let n=0;n<16;n++)e.step();
  const remaining=e.burning[i];
  assert.ok(remaining>0 && remaining<90);
  e.thermal(i,false);
  assert.equal(e.burning[i],0);assert.equal(e.life[i],remaining);
  e.swap(i,j);
  const restored=lab();restored.restore(e.snapshot());
  light(restored,j);
  assert.equal(restored.burning[j],remaining);
});
