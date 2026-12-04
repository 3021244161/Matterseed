'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
global.window={};require('../catalog.js');require('../engine.js');
const {Engine}=window.MatterSim;
function world(w=60,h=48){
  const ctx={getImageData:()=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(){}};
  return new Engine({getContext:()=>ctx},{width:w,height:h,seed:421,cells:new Uint8Array(w*h),colors:new Uint32Array(w*h)});
}
function curtain(e,id){
  const anchor=id===8?5:176;
  for(let y=16;y<e.height;y++)e.write(y*e.width+4,anchor);
  // A solid comparison slab has piers beneath both ends. Loose rock cannot
  // serve as a suspended plate. The living curtain grows from timber.
  if(id!==8)for(let y=21;y<e.height;y++)for(const x of [5,54])e.write(y*e.width+x,anchor);
  for(let y=16;y<=20;y++)for(let x=5;x<=54;x++)e.write(y*e.width+x,id);
}
const water=e=>e.cells.filter(id=>id===2).length;
const leaves=e=>e.cells.filter(id=>id===8).length+[...e.foliage.layers.values()].filter(l=>l.id===8).length;
const run=(e,n)=>{for(let k=0;k<n;k++)e.step();};

test('one drop crosses every row of a living crown in sequence, wets the leaves and keeps their original colors',()=>{
  const e=world();curtain(e,8);
  const x=25,before=[],seen=[];
  for(let y=16;y<=20;y++)before.push(e.colors[y*e.width+x]);
  e.paint(x,11,0,2);
  for(let t=1;t<=24;t++){
    e.step();
    const i=e.cells.indexOf(2),y=Math.floor(i/e.width);
    if(y>=16&&y<=20){
      assert.equal(i%e.width,x);
      assert.equal(e.foliage.plantAt(i),8);
      assert.equal(e.foliage.at(i).color,before[y-16]);
      seen.push(y);
    }
  }
  assert.deepEqual(seen,[16,17,18,19,20]);
  assert.equal(water(e),1);assert.equal(leaves(e),250);
  for(let y=16;y<=20;y++){
    assert.equal(e.sample(x,y),8);assert.equal(e.colors[y*e.width+x],before[y-16]);
    assert.ok(e.moisture[y*e.width+x]>e.materialProperties[8].initialMoisture);
  }
});

test('a normal-size water brush falls through a leafy curtain; the same broad solid plate diverts it',()=>{
  const counts=[];
  for(const id of [8,176]){
    const e=world();curtain(e,id);let deposited=0,crossed=0,overlap=false;
    for(let t=0;t<34;t++){
      if(t<16&&t%4===0)deposited+=e.paint(28,9,3,2);
      e.step();
      for(let x=22;x<=34;x++)for(let y=21;y<=28;y++)if(e.sample(x,y)===2)crossed++;
      overlap ||= e.foliage.layers.size>0;
    }
    assert.equal(water(e),deposited);
    if(id===8){assert.ok(overlap);assert.equal(leaves(e),250);assert.equal(e.sample(4,21),5);}
    counts.push(crossed);
  }
  assert.ok(counts[0]>30);assert.equal(counts[1],0);
});

test('smoke and steam can rise through foliage while a supported masonry ceiling blocks the same stream',t=>{
  function trial(gas,cap,initialTemperature=20){
    const e=world();curtain(e,cap);
    if(initialTemperature!==20)for(let i=0;i<e.cells.length;i++)if(e.cells[i]===cap){
      e.temperature[i]=initialTemperature;window.MatterThermal.touch(e,i);
    }
    const rows=new Set();let entered=null,exited=null,condensedBeforeExit=0;
    // Give the continuing plume time to warm the initially cool canopy.
    // The solid control gets the same input and the same observation window.
    for(let frame=1;frame<=80;frame++){
      if((frame-1)%4===0)e.paint(26,24,1,gas);
      e.step();
      for(const [i,l] of e.foliage.layers)if(l.id===8&&e.cells[i]===gas){
        const y=Math.floor(i/e.width);
        if(y>=16&&y<=20){rows.add(y);entered??=frame;}
      }
      if(exited===null){
        for(let y=3;y<16;y++)for(let x=18;x<34;x++)if(e.sample(x,y)===gas)exited=frame;
        if(exited===null)condensedBeforeExit=Math.max(condensedBeforeExit,water(e));
      }
    }
    return {entered,exited,rows:rows.size,condensedBeforeExit};
  }
  for(const gas of [20,12]){
    const canopy=trial(gas,8),solid=trial(gas,176);
    assert.equal(canopy.rows,5,'the gas occupied every layer of the five-cell canopy');
    assert.ok(canopy.entered>0&&canopy.exited>canopy.entered);
    assert.equal(solid.entered,null);assert.equal(solid.exited,null);
    if(gas===12){
      const warm=trial(gas,8,50);
      assert.ok(canopy.condensedBeforeExit>0,'ambient leaves cool some steam to real liquid water');
      assert.ok(warm.exited>0&&warm.exited<canopy.exited,'a warmer canopy passes vapor earlier');
      t.diagnostic(JSON.stringify({ambientSteam:canopy,warmSteam:warm,stoneSteam:solid}));
    }
  }
});

test('direct watering, layer-specific grazing, undo snapshots and two successive erasures preserve the other occupant',()=>{
  const e=world();curtain(e,8);e.rules.gravity=0;
  const i=17*e.width+19,original=e.colors[i];
  e.plantKind[i]=8;e.growthAge[i]=88;e.plantStress[i]=31;
  assert.equal(e.paint(19,17,0,2),1);
  run(e,3);
  const record=e.foliage.at(i);
  assert.equal(record.id,8);assert.equal(record.color,original);
  assert.equal(record.plantKind,8);assert.equal(record.growthAge,88);assert.ok(record.moisture>17);
  e.foliage.setStress(i,37);
  const snap=e.snapshot(),mirror=world();mirror.restore(snap);
  assert.deepEqual(mirror.foliage.snapshot(),e.foliage.snapshot());
  for(const s of [e,mirror]){s.rules.gravity=1;run(s,25);}
  assert.deepEqual(e.snapshot(),mirror.snapshot());
  e.restore(snap);
  assert.equal(e.foliage.consume(i),true);assert.equal(e.sample(19,17),2);
  assert.equal(e.foliage.consume(i),false);
  e.restore(snap);e.paint(19,17,0,0,'erase');
  assert.equal(e.sample(19,17),8);assert.equal(e.colors[i],original);assert.equal(e.plantStress[i],37);
  e.paint(19,17,0,0,'erase');assert.equal(e.sample(19,17),0);
  assert.throws(()=>e.restore({...snap,foliage:[...snap.foliage,...snap.foliage]}));
});

test('a submerged branch stays connected until cut and carries its wet leaves as it falls',()=>{
  const e=world(32,32);
  for(let y=7;y<32;y++)e.write(y*32+9,5);
  for(let x=10;x<=21;x++)e.write(7*32+x,8);
  e.rules.gravity=0;
  for(let x=10;x<=21;x++)e.paint(x,7,0,2);
  assert.equal(e.foliage.layers.size,12);
  e.rules.gravity=1;run(e,12);
  for(let x=10;x<=21;x++)assert.equal(e.foliage.plantAt(7*32+x),8);
  // Cut the support while the entire branch is carrying a second water film.
  for(let x=10;x<=21;x++)e.paint(x,7,0,2);
  assert.equal(e.foliage.layers.size,12);
  for(let y=8;y<20;y++)e.paint(9,y,0,0,'erase');
  run(e,30);
  assert.equal(leaves(e),12);assert.equal(water(e),24);
  for(let x=10;x<=21;x++)assert.equal(e.foliage.plantAt(19*32+x),8);
});

test('hot metal sharing a leaf cell transfers heat and can ignite the retained tissue',()=>{
  const e=world();e.rules.gravity=0;
  const i=15*e.width+20;e.write(i,8);
  e.paint(20,15,0,34);
  let burning=false,maximum=0;
  for(let n=0;n<20;n++){
    e.step();const leaf=e.foliage.at(i);
    if(leaf){maximum=Math.max(maximum,leaf.temperature);burning ||=leaf.burning>0;}
  }
  assert.ok(maximum>195);assert.ok(burning);
  assert.ok(e.phaseEvents.some(event=>event.kind==='ignition' && event.layer==='foliage' &&
    event.material===8 && event.x===20 && event.y===15));
});
