'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
global.window={};
for(const script of ['catalog','physics','botany','fluids','engine','thermal']) require('../'+script+'.js');

function world(width=36,height=25) {
  const size=width*height, discoveries=[];
  const context={getImageData:()=>({data:new Uint8ClampedArray(size*4)}),putImageData(){}};
  const e=new window.MatterSim.Engine({getContext:()=>context},
    {width,height,seed:512,cells:new Uint8Array(size),colors:new Uint32Array(size)},id=>discoveries.push(id));
  e.rules.gravity=0;
  return {e,discoveries};
}
function run(e,n){for(let i=0;i<n;i++)e.step();}

test('one local flame advances across brush-sized bands of wood and oil over time',()=>{
  for(const fuel of [5,11]){
    const {e,discoveries}=world(100,30);
    for(let x=8;x<=87;x+=2)e.paint(x,18,3,fuel);
    e.paint(3,18,2,6);
    const samples=[7,18,36,60,80].map(x=>({i:18*e.width+x,first:0}));
    let residual;
    for(let tick=1;tick<=450;tick++){
      e.step();
      for(const s of samples)if(!s.first&&e.burning[s.i]){
        assert.equal(e.cells[s.i],fuel,'a newly ignited cell still contains fuel');
        s.first=tick;
      }
      if(tick===100)residual=e.cells[samples.at(-1).i];
    }
    const first=samples.map(s=>s.first);
    assert.ok(first.every((t,n)=>n===0?t>1:t>first[n-1]+5),JSON.stringify({fuel,first}));
    assert.equal(residual,fuel);
    assert.ok(discoveries.includes(fuel===5?'char':'oilfire'));
    assert.notEqual(e.cells[samples[0].i],fuel);
  }
});

test('at normal gravity a local spark traverses both a settled oil trough and a fixed timber band',()=>{
  for(const fuel of [11,5]){
    const {e}=world(100,42);
    e.rules.gravity=1;
    for(let x=5;x<=94;x++)e.paint(x,32,0,3);
    for(let y=18;y<32;y++){e.paint(5,y,0,3);e.paint(94,y,0,3);}
    for(let x=6;x<=93;x+=2)e.paint(x,28,3,fuel);
    run(e,180);
    const positions=[9,23,43,66,84];
    const surface=x=>{
      for(let y=1;y<32;y++)if(e.cells[y*e.width+x]===fuel)return y;
      assert.fail('no fuel remained in the trough at column '+x);
    };
    if(fuel===11)assert.ok(Math.max(...positions.map(surface))-Math.min(...positions.map(surface))<=1);
    const firstFire=new Map();
    e.paint(9,surface(9)-1,1,6);
    for(let t=1;t<=480;t++){
      e.step();
      for(const x of positions){
        if(firstFire.has(x))continue;
        for(let y=15;y<32;y++){
          const i=y*e.width+x;
          if(e.cells[i]===fuel&&e.burning[i]){firstFire.set(x,t);break;}
        }
      }
    }
    const arrivals=positions.map(x=>firstFire.get(x));
    assert.ok(arrivals.every((t,n)=>t>0&&(n===0||t>=arrivals[n-1]+5)),JSON.stringify({fuel,arrivals}));
  }
});

test('repeated heat lights oil without a painted flame; overpainting cold fuel cannot ignite it in one operation',()=>{
  const {e,discoveries}=world(), i=10*e.width+9;
  e.paint(9,10,3,11);
  e.paint(9,10,2,6);
  assert.equal(e.burning[i],0);
  assert.equal(e.cells[i],11);
  const isolated=world(), parcel=10*isolated.e.width+18;
  isolated.e.paint(18,10,0,11);
  isolated.e.paint(18,10,0,0,'heat');
  assert.equal(isolated.e.cells[parcel],11);
  assert.equal(isolated.e.burning[parcel],0);
  for(let n=0;n<12&&!isolated.e.burning[parcel];n++){
    isolated.e.paint(18,10,0,0,'heat');isolated.e.step();
  }
  assert.ok(isolated.e.burning[parcel]>0);
  assert.ok(isolated.discoveries.includes('oilfire'));
  assert.equal(discoveries.includes('oilfire'),false);
});

test('water absorbed by wood delays ignition under the same sustained heat',()=>{
  function measure(wet){
    const {e}=world(20,15), k=8*e.width+8;
    e.write(k,5);
    if(wet)e.write(k+1,2);
    run(e,240);
    if(wet)e.write(k+1,0);
    const moisture=e.moisture[k];
    for(let t=1;t<=100;t++){
      if(e.cells[k-1]!==6)e.write(k-1,6);
      e.step();
      if(e.burning[k])return {moisture,t};
    }
    assert.fail('the exposed timber never caught fire');
  }
  const dry=measure(false), wet=measure(true);
  assert.ok(wet.moisture>=dry.moisture+50);
  assert.ok(wet.t>=dry.t+5,JSON.stringify({dry,wet}));
});

test('a controlled low-temperature source conducts through copper but is insulated by timber',()=>{
  function track(id){
    const {e}=world(25,15), start=7*e.width+4;
    for(let x=0;x<13;x++)e.write(start+x,id);
    for(let n=0;n<120;n++){
      e.temperature[start]=160;window.MatterThermal.touch(e,start);e.step();
    }
    return e.temperature.slice(start,start+9);
  }
  const copper=track(32),wood=track(5);
  assert.ok(copper[1]>copper[4] && copper[4]>=wood[4]+16);
  assert.ok(copper[1]>=wood[1]+45);
  const {e}=world(), metal=10*e.width+5, water=metal+8;
  e.write(metal,32);e.write(water,2);
  // The same brush energy raises the temperature of a lower-capacity solid more.
  e.thermal(metal,true); e.thermal(water,true);
  assert.ok(e.temperature[metal]>e.temperature[water]);
});

test('soil dries, turns to sand, then melts under continued heating; water quenches lava into steam and rock',()=>{
  const {e,discoveries}=world(), i=9*e.width+10;
  e.write(i,4);e.moisture[i]=80;
  const stages=[4];
  for(let n=0;n<30&&e.cells[i]!==9;n++){
    e.thermal(i,true);
    if(e.cells[i]!==stages.at(-1))stages.push(e.cells[i]);
    if(stages.length===1&&n===0)assert.ok(e.moisture[i]>0&&e.moisture[i]<80);
    e.step();
  }
  assert.deepEqual(stages,[4,1,9]);
  assert.ok(discoveries.includes('desiccate')&&discoveries.includes('earthmelt'));
  e.write(i+1,2);e.step();
  assert.equal(e.cells[i],23);
  assert.ok(e.cells.includes(12)&&discoveries.includes('quench'));
  assert.ok(e.temperature[i]>80);
});

test('a saved hot, partially burned strip continues with identical temperatures and fuel',()=>{
  const {e}=world();
  for(let x=3;x<31;x++)e.write(12*e.width+x,5);
  e.write(12*e.width+2,6);
  run(e,24);
  assert.ok(e.burning.some(Boolean));
  const {e:copy}=world();
  copy.restore(e.snapshot());
  run(e,70);run(copy,70);
  assert.deepEqual(copy.temperature,e.temperature);
  assert.deepEqual(copy.burning,e.burning);
  assert.deepEqual(copy.snapshot(),e.snapshot());
});
