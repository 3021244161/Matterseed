'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {core}=require('./geology-fixture.cjs');
global.window={};require('../catalog.js');require('../engine.js');
function world(w=25,h=22){
  const ctx={getImageData:()=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(){}},events=[];
  const e=new window.MatterSim.Engine({getContext:()=>ctx},
    {width:w,height:h,seed:712,cells:new Uint8Array(w*h),colors:new Uint32Array(w*h)},id=>events.push([e.tick,id]));
  return {e,events};
}
const run=(e,n)=>{for(let i=0;i<n;i++)e.step();};
test('long, wet, dark burial converts terrestrial leaves and rotting timber to peat and then coal',()=>{
  for(const [source,first] of [[5,'buried-wood'],[8,'buried-leaves'],[128,null],[40,null]]){
    const {e,events}=world(),i=core(e,source);
    run(e,40);assert.equal(e.cells[i],source);
    run(e,700);assert.equal(e.cells[i],44);
    run(e,1050);assert.equal(e.cells[i],29);assert.equal(e.organicOrigin[i],1);
    const records=Object.fromEntries(events.map(([tick,key])=>[key,tick]));
    if(first)assert.ok(records[first]<records.peatbed);
    assert.ok(records.peatbed>=300 && records.coalification>=records.peatbed+900);
    assert.ok(!events.some(([,id])=>id==='organic-oil'));
  }
});
test('water-grown material leaves marked silt before oil; plain silt and a thin cover cannot make petroleum',()=>{
  for(const [source,viaBrush] of [[39,false],[39,true],[124,true],[126,true]]){
    const {e,events}=world(),i=core(e,source,11,37,viaBrush);
    run(e,70);assert.notEqual(e.cells[i],11);
    run(e,36);assert.equal(e.cells[i],40);assert.equal(e.organicOrigin[i],2);
    run(e,354);assert.equal(e.cells[i],133);assert.equal(e.organicOrigin[i],2);
    assert.ok(e.burialAge[i]>0);
    const {e:copy}=world();copy.restore(e.snapshot());
    for(let n=0;n<1400&&!events.some(([,id])=>id==='organic-oil');n++){e.step();copy.step();}
    assert.deepEqual(e.snapshot(),copy.snapshot());
    const oil=e.cells.indexOf(11);assert.ok(oil>=0);assert.equal(e.organicOrigin[oil],2);
    const transition=Object.fromEntries(events.map(([tick,key])=>[key,tick]));
    assert.ok(transition['organic-oil']>=transition['aquatic-silt']+1100);
  }
  for(const [source,depth] of [[133,11],[39,1],[128,1]]){
    const {e}=world(),i=core(e,source,depth);run(e,1700);
    assert.notEqual(e.cells[i],11);assert.equal(e.burialAge[i],0);
  }
});
test('exposing an immature core interrupts its clock; dry, cold and overheated cores do not mature',()=>{
  const {e}=world(),i=core(e,40);run(e,120);
  assert.ok(e.burialAge[i]>80);
  for(let y=0;y<Math.floor(i/e.width);y++)for(let dx=-2;dx<=2;dx++)e.paint(i%e.width+dx,y,0,0,'erase');
  run(e,16);assert.equal(e.burialAge[i],0);
  const dry=world().e,j=core(dry,128,11,4);run(dry,1650);
  assert.equal(dry.cells[j],128);assert.equal(dry.burialAge[j],0);
  for(const temp of [-15,150]){
    const climate=world().e,k=core(climate,44);
    for(let n=0;n<1300;n++){
      // Maintain the rock and the entire neighbouring core at a controlled
      // temperature; the geological solver reads its actual cell temperature.
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
        const p=k+dy*climate.width+dx;climate.temperature[p]=temp;window.MatterThermal.touch(climate,p);
      }
      climate.step();
    }
    assert.equal(climate.cells[k],44);
    assert.equal(climate.burialAge[k],0);
  }
});

test('marine silt keeps its parent material and exposure age through compaction into mudstone',()=>{
  const {e,events}=world(),i=core(e,124,11,37,true);run(e,470);
  assert.equal(e.cells[i],133);const age=e.burialAge[i];
  e.write(i+1,3);run(e,2);
  assert.equal(e.cells[i],134);assert.equal(e.organicOrigin[i],2);assert.ok(e.burialAge[i]>=age);
  for(let n=0;n<1120&&!events.some(([,id])=>id==='organic-oil');n++)e.step();
  assert.ok(e.cells.includes(11));
});
