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

test('camera phase events retain the local reaction site and ignore direct placement and seed restores',()=>{
  const {e}=world(), x=18, y=9, site=y*e.width+x;
  e.write(site,10);e.write(site,2);e.write(site,12);
  assert.equal(e.phaseEvents.length,0);
  e.write(site,2);e.thermal(site,true);
  assert.equal(e.cells[site],12);
  assert.deepEqual(e.phaseEvents.map(({kind,x,y,count})=>[kind,x,y,count]),[['water-to-steam',x,y,1]]);
  e.write(site+1,2);e.thermal(site+1,true);
  assert.equal(e.phaseEvents[0].count,2);
  e.restore(e.snapshot());
  assert.equal(e.phaseEvents.length,0);
});

test('fire and smoke cannot cut diagonally between two closed faces; opening a side lets them escape',()=>{
  for(const id of [6,20]){
    const {e}=world(),x=12,y=13,i=y*e.width+x;
    for(const j of [i-1,i+1,i-e.width,i+e.width])e.write(j,201);
    e.write(i,id);run(e,8);
    assert.equal(e.cells[i],id);
    assert.equal(e.cells.filter(v=>v===id).length,1);
    e.paint(x,y-1,0,0,'erase');
    let escaped=false;
    for(let n=0;n<25;n++){e.step();if(e.cells.some((v,j)=>j!==i&&v===id)){escaped=true;break;}}
    assert.ok(escaped);
  }
});

test('one local flame advances along exposed brush-sized bands of wood and oil before their cores ignite',t=>{
  for(const fuel of [5,11]){
    const {e,discoveries}=world(100,30);
    for(let x=8;x<=87;x+=2)e.paint(x,18,3,fuel);
    e.paint(3,18,2,6);
    const samples=[7,18,36,60,80].map(x=>({x,i:18*e.width+x,core:0,surface:0}));
    let residual;
    // In zero gravity these bands keep their shape. Their cores acquire
    // an air face only after some of the surrounding material burns away.
    for(let tick=1;tick<=1100;tick++){
      e.step();
      for(const s of samples)if(!s.surface){
        for(let y=15;y<=21;y++)if(e.burning[y*e.width+s.x]){s.surface=tick;break;}
      }
      for(const s of samples)if(!s.core&&e.burning[s.i]){
        assert.equal(e.cells[s.i],fuel,'a newly ignited cell still contains fuel');
        s.core=tick;
      }
      if(tick===100)residual=e.cells[samples.at(-1).i];
    }
    const first=samples.map(s=>s.surface);
    assert.ok(first.every((t,n)=>n===0?t>1:t>first[n-1]+5),JSON.stringify({fuel,first}));
    assert.ok(samples.every(s=>s.core>s.surface),JSON.stringify({fuel,samples}));
    t.diagnostic(JSON.stringify({fuel,surface:first,core:samples.map(s=>s.core)}));
    assert.equal(residual,fuel);
    assert.ok(discoveries.includes(fuel===5?'char':'oilfire'));
    assert.notEqual(e.cells[samples[0].i],fuel);
  }
});

test('radiation between stepped bark faces follows a local open pore and cannot cross a solid or liquid corner',()=>{
  function firstTick(corner) {
    const {e}=world(),w=e.width,source=10*w+10,target=source+w+1;
    e.write(source,5);e.temperature[source]=740;e.moisture[source]=0;e.burning[source]=90;
    e.write(target,5);
    e.write(source+1,corner);e.write(source+w,corner);
    window.MatterThermal.touch(e,source);
    e.step();
    return {warmth:e.temperature[target],burn:e.burning[target]};
  }
  const open=firstTick(0);
  assert.ok(open.warmth>20&&open.warmth<230,'a dry, exposed diagonal face warms before it can ignite');
  assert.equal(open.burn,0);
  for(const barrier of [2,35,201]){
    const closed=firstTick(barrier);
    assert.deepEqual(closed,{warmth:20,burn:0});
  }
});

test('at normal gravity a local spark traverses both a settled oil trough and a fixed timber band',()=>{
  for(const fuel of [11,5]){
    const {e}=world(100,42);
    e.rules.gravity=1;
    for(let x=5;x<=94;x++)e.paint(x,32,0,176);
    for(let y=33;y<e.height;y++)for(const x of [5,94])e.paint(x,y,0,176);
    for(let y=18;y<32;y++){e.paint(5,y,0,176);e.paint(94,y,0,176);}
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

test('a hot ceiling retains steam regardless of its age, while a cooled surface collects liquid',()=>{
  const hot=world(15,12),cold=world(15,12);
  for(const [experiment,keepHot] of [[hot,true],[cold,false]]){
    const {e}=experiment,i=7;
    for(const j of [i-1,i+1,i+e.width])e.write(j,32);
    e.write(i,12);e.temperature[i]=190;e.life[i]=1;window.MatterThermal.touch(e,i);
    for(let n=0;n<85;n++){
      if(n%5===0)for(const j of [i-1,i+1,i+e.width])e.thermal(j,keepHot);
      e.step();
      if(!keepHot && experiment.discoveries.includes('condense'))break;
    }
    if(keepHot){
      assert.equal(e.cells[i],12);
      assert.ok(e.temperature[i]>100);
      assert.ok(!experiment.discoveries.includes('cloud'));
    }else{
      assert.equal(e.cells[i],2);
      assert.ok(experiment.discoveries.includes('condense'));
    }
  }
});

test('ordinary and glacier ice, hail and snow all thaw beside an energized copper heater',()=>{
  for(const id of [10,17,143,144,147,149]){
    function experiment(heat){
      const {e,discoveries}=world(18,14),i=7*18+8;
      e.write(i,id);e.temperature[i]=-65;window.MatterThermal.touch(e,i);
      for(const j of [i-1,i+1,i+18])e.write(j,32);
      for(let n=0;n<100;n++){
        if(n%7===0)for(const j of [i-1,i+1,i+18])e.thermal(j,heat);
        e.step();
        if(discoveries.includes('thaw'))return e.cells[i];
      }
      return e.cells[i];
    }
    assert.equal(experiment(false),id);
    assert.equal(experiment(true),2,'frozen material '+id);
  }
});

test('rainfall converts stored cloud water into drops instead of multiplying or discarding it',()=>{
  const {e,discoveries}=world();
  e.rules.gravity=1;
  e.write(5*e.width+16,47);e.write(5*e.width+17,12);
  const inventory=()=>e.cells.reduce((n,id)=>n+Number([2,10,12,17,47,48].includes(id)),0);
  assert.equal(inventory(),2);
  for(let i=0;i<180;i++){e.step();assert.equal(inventory(),2);}
  assert.ok(discoveries.includes('saturate')&&discoveries.includes('rainfall'));
  assert.equal(e.cells.filter(id=>id===2).length,2);
});

test('cooling molten rock or metal solidifies it, while a maintained hot bath stays molten',()=>{
  for(const [molten,solid] of [[9,52],[34,33]]){
    for(const hot of [false,true]){
      const {e}=world(19,16),i=7*e.width+8;
      e.write(i,molten);
      for(const j of [i-1,i+1,i+e.width,i-e.width])e.write(j,32);
      for(let n=0;n<85;n++){
        if(n%4===0)for(const j of [i-1,i+1,i+e.width,i-e.width]){
          if(hot){
            const hotBath=molten===34?1700:1030;
            while(e.temperature[j]<hotBath)e.thermal(j,true);
          }else e.thermal(j,false);
        }
        e.step();
      }
      assert.equal(e.cells[i],hot?molten:solid);
    }
  }
});

test('changing the world climate gradually boils exposed water, freezes another sample and thaws it on return to room temperature',()=>{
  function sample(){
    const {e,discoveries}=world(22,15),i=9*22+10;
    e.write(i,2);return {e,i,discoveries};
  }
  const hot=sample(),cold=sample(),mild=sample();
  hot.e.rules.ambientTemperature=120;cold.e.rules.ambientTemperature=-30;
  mild.e.rules.ambientTemperature=45;
  for(const {e,i} of [hot,cold,mild]){
    e.step();assert.equal(e.cells[i],2);
  }
  run(hot.e,260);run(cold.e,140);run(mild.e,260);
  assert.ok(hot.discoveries.includes('boil'),'a 120 °C exposed sample eventually boils');
  assert.ok(hot.e.cells.includes(12));
  assert.equal(cold.e.cells[cold.i],10);
  assert.equal(mild.e.cells[mild.i],2);
  assert.ok(mild.e.temperature[mild.i]>30 && mild.e.temperature[mild.i]<50);
  cold.e.rules.ambientTemperature=20;
  run(cold.e,30);assert.equal(cold.e.cells[cold.i],10);
  run(cold.e,2600);assert.equal(cold.e.cells[cold.i],2);
  assert.ok(cold.discoveries.includes('freeze')&&cold.discoveries.includes('thaw'));
});

test('a supported open basin at normal gravity eventually boils or freezes its entire measured water load',()=>{
  for(const [ambient,final] of [[120,12],[-30,10],[45,2]]){
    const {e}=world(26,18);e.rules.gravity=1;
    for(let x=0;x<e.width;x++)e.paint(x,e.height-1,0,176);
    for(let y=0;y<e.height;y++)for(const x of [1,24])e.paint(x,y,0,176);
    for(let x=2;x<24;x++)e.paint(x,e.height-2,0,2);
    e.rules.ambientTemperature=ambient;
    run(e,10);
    assert.equal(e.cells.filter(id=>id===2).length,22);
    run(e,190);
    assert.equal(e.cells.filter(id=>id===final).length,22);
    assert.equal(e.cells.filter(id=>[2,10,12,17,47,48].includes(id)).length,22);
  }
});

test('lava at the same starting temperature melts a clast only with sufficient reservoir energy; a cold wall arrests a finite flow',()=>{
  const central=(quantity)=>{
    const {e}=world(44,32),x=20,y=16,i=y*e.width+x;
    e.write(i,3);
    if(quantity===1)e.write(i+1,9);
    else for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)if(dx||dy)e.write((y+dy)*e.width+x+dx,9);
    assert.equal(e.cells.filter(id=>id===9).length,quantity);
    assert.equal(e.temperature[i+1],1260);
    let firstMelt=0,peak=20;
    for(let n=1;n<=220;n++){
      e.step();peak=Math.max(peak,e.temperature[i]);
      if(!firstMelt&&e.cells[i]===9)firstMelt=n;
    }
    return {firstMelt,peak,final:e.cells[i]};
  };
  const lone=central(1),reservoir=central(24);
  assert.equal(lone.firstMelt,0);assert.equal(lone.final,3);assert.ok(lone.peak<550);
  assert.ok(reservoir.firstMelt>1&&reservoir.firstMelt<40);
  assert.ok(reservoir.peak>=1100);assert.equal(reservoir.final,52);
  const {e}=world(44,32);
  for(let y=6;y<26;y++)for(let x=18;x<27;x++)e.write(y*e.width+x,3);
  for(let y=7;y<25;y++)for(let x=11;x<18;x++)e.write(y*e.width+x,9);
  let hotFace=20,backFace=20;
  for(let n=0;n<600;n++){
    e.step();
    hotFace=Math.max(hotFace,e.temperature[16*e.width+18]);
    backFace=Math.max(backFace,e.temperature[16*e.width+26]);
  }
  assert.ok(hotFace>400&&backFace<70);
  assert.equal(e.cells.filter(id=>id===3).length,180);
  assert.equal(e.cells.filter(id=>id===9).length,0);
});
