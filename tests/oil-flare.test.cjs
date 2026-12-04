'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
global.window = {};
require('../catalog.js');
require('../engine.js');
const fields = window.MatterFields;

function basin() {
  const width=32, height=18, n=width*height;
  const ctx={getImageData:()=>({data:new Uint8ClampedArray(n*4)}),putImageData(){}};
  const e=new window.MatterSim.Engine({getContext:()=>ctx},{
    width,height,seed:234,cells:new Uint8Array(n),colors:new Uint32Array(n),
  });
  for(let x=4;x<22;x++)e.write(12*width+x,201);
  for(let y=0;y<height;y++)e.write(y*width+16,10);
  return e;
}
function ignition(e, x=13, y=11) {
  const i=e.width*y+x;
  e.paint(x,y,0,11);
  for(let n=0;n<16 && !e.burning[i];n++)e.paint(x,y,0,11,'heat');
  assert.equal(e.burning[i],window.MatterThermal.oilFuel);
  return i;
}
function litPixels(e) {
  e.frameDirty=true;e.render();
  const rendered=e.pixels.slice(), draw=fields.drawOilFlares;
  try {
    fields.drawOilFlares=()=>{};
    e.frameDirty=true;e.render();
    return Array.from(rendered.keys()).filter(i=>rendered[i]!==e.pixels[i]);
  } finally {
    fields.drawOilFlares=draw;
    e.frameDirty=true;e.render();
  }
}

test('fresh oil ignition lights local gas on the oil side of an ice wall and the effect fades during combustion',()=>{
  const e=basin(),i=ignition(e),state=e.snapshot(), first=litPixels(e);
  assert.ok(first.length>=8);
  assert.deepEqual(e.snapshot(),state,'drawing cannot alter any particle or random state');
  const restored=basin();restored.restore(state);
  assert.deepEqual(litPixels(restored),first);
  let sawWider=false;
  for(let t=0;t<70;t++){
    e.step();
    const hits=litPixels(e);
    assert.ok(hits.every(j=>j%e.width<16));
    sawWider ||= hits.some(j=>Math.abs(i%e.width-j%e.width)+Math.abs(Math.floor(i/e.width)-Math.floor(j/e.width))>3);
  }
  assert.ok(sawWider,'the flash advances beyond its initial footprint');
  assert.deepEqual(litPixels(e),[]);
});

test('cold oil, isolated fire, and a closed water layer cannot put a flash in the air above them',()=>{
  const e=basin(), x=7, y=11, i=y*e.width+x;
  e.paint(x,y,0,11);e.paint(24,4,0,6);
  assert.equal(e.burning[i],0);
  assert.deepEqual(litPixels(e),[]);
  ignition(e,x,y);
  for(let j=0;j<e.width;j++)e.write((y-1)*e.width+j,2);
  assert.ok(litPixels(e).every(j=>Math.floor(j/e.width)>=y));
});

test('hot oil completely covered by solid cannot ignite or keep an old surface flame alive',()=>{
  const e=basin(),x=13,y=11,i=y*e.width+x;
  e.rules.gravity=0;
  ignition(e);
  for(let side=0;side<4;side++)e.write(e.neighbor(i,side),201);
  e.step();
  assert.equal(e.cells[i],11);assert.equal(e.burning[i],0);
  for(let n=0;n<4;n++)e.paint(x,y,0,11,'heat');
  assert.ok(e.temperature[i]>e.materialProperties[11].ignitionPoint);
  assert.equal(e.burning[i],0);
  e.write(i+1,0);e.paint(x,y,0,11,'heat');
  assert.equal(e.burning[i],window.MatterThermal.oilFuel);
});
