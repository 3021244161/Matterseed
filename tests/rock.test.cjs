'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
global.window={};require('../catalog.js');require('../engine.js');require('../landscape.js');
function canvas(){let image;return {getContext:()=>({
  getImageData:(x,y,w,h)=>image||{data:new Uint8ClampedArray(w*h*4)},
  createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),drawImage:c=>{image=c.getContext().getImageData();},
  putImageData:img=>{image=img;}
})};}
const world=(w=54,h=34)=>new window.MatterSim.Engine(canvas(),{width:w,height:h,seed:311,cells:new Uint8Array(w*h),colors:new Uint32Array(w*h)});
const run=(e,n)=>{for(let i=0;i<n;i++)e.step();};
const locations=(e,id)=>Array.from(e.cells.keys()).filter(i=>e.cells[i]===id);
const sampleIds=[3,14,23,24,27,28,32,33,52,54,63,70,77,183,199,200];

test('an unsupported mineral or metal brush falls, spreads on landing, and does not weld to a side wall',()=>{
  for(const id of sampleIds){
    const e=world(),w=e.width;
    assert.equal(e.materialProperties[id].transport,'grain');
    for(let y=3;y<e.height;y++)e.paint(8,y,0,201);
    for(let x=9;x<38;x++)e.paint(x,7,0,id);
    const circle=e.paint(38,15,4,id),before=locations(e,id);
    run(e,75);
    const after=locations(e,id),foot=after.filter(i=>i%w>25).map(i=>i%w);
    assert.equal(after.length,before.length);assert.equal(circle,49);
    assert.ok(after.every(i=>Math.floor(i/w)>15),'stayed aloft '+id);
    assert.ok(Math.max(...foot)-Math.min(...foot)>=9,'retained circular stamp '+id);
  }
});

test('rock and iron fall from between pier sides but remain on an actual load-bearing floor until excavated',()=>{
  for(const id of [3,24,32,33,70]){
    const e=world(),w=e.width,h=e.height;
    for(let y=4;y<h;y++)for(const x of [9,39])e.paint(x,y,0,201);
    for(let x=10;x<39;x++){e.paint(x,13,0,id);e.paint(x,22,0,201);}
    run(e,40);
    assert.equal(e.sample(23,13),0); assert.equal(e.sample(23,21),id);
    for(let x=18;x<=30;x++)e.paint(x,22,0,0,'erase');
    run(e,45);
    assert.equal(e.sample(23,21),0);assert.ok(locations(e,id).some(i=>i>=w*(h-2)));
    assert.equal(locations(e,id).length,29);
  }
});

test('a mineral grain displaces a real water grain and arrives at the bottom',()=>{
  for(const id of [3,33,70]){
    const e=world(24,26);
    for(let y=14;y<e.height;y++)for(let x=0;x<e.width;x++)e.paint(x,y,0,2);
    const water=locations(e,2).length;e.paint(10,4,0,id);
    // Sample before prolonged wet exposure can corrode the iron grain.
    run(e,24);
    // Magnetite naturally hydrates to limonite on contact. Its mineral
    // product still settles and does not delete the surrounding water.
    assert.equal(e.sample(10,25),id===70?71:id);assert.equal(locations(e,2).length,water);
  }
});

test('old sleeping mineral cells keep their fields, wake on migration and resume a new-format checkpoint deterministically',()=>{
  const e=world();e.rules.gravity=0;
  const w=e.width,i=6*w+21;
  e.write(i,33,0xffa0918a);e.temperature[i]=86;e.moisture[i]=14;e.oilResidue[i]=9;
  e.write(i-3,3);e.active.fill(0);e.hasWork=false;
  const old=e.snapshot();delete old.rockMotion;
  const recovered=world();recovered.restore(old);
  assert.ok(recovered.active[i]&&recovered.active[i-3]);
  assert.deepEqual([recovered.cells[i],recovered.colors[i],recovered.temperature[i],recovered.moisture[i],recovered.oilResidue[i]],
    [33,0xffa0918a,86,14,9]);
  recovered.rules.gravity=1;run(recovered,4);
  const branch=world(),saved=recovered.snapshot();branch.restore(saved);
  assert.deepEqual(branch.snapshot(),saved);
  run(recovered,48);run(branch,48);assert.deepEqual(recovered.snapshot(),branch.snapshot());
  assert.equal(recovered.sample(21,e.height-1),33);
  const previous=branch.snapshot();
  assert.throws(()=>branch.restore({...saved,rockMotion:'1'}));
  assert.deepEqual(branch.snapshot(),previous);
});

test('natural mineral overhangs also fall; masonry is confined to authored supports and the island spring remains live',()=>{
  global.document={createElement:canvas};
  const seed=window.MatterLandscape.generate('hanging',416,232,1729);
  const e=new window.MatterSim.Engine(canvas(),seed),raw=locations(e,3).length,frames=locations(e,178).length;
  assert.ok(raw>15000&&frames>100&&frames<raw/10);
  const tag=0xfff10083;let patch=-1;
  for(let y=60;y<130&&patch<0;y++)for(let x=1;x<410;x++){
    const i=y*416+x;
    if([0,1,2,3].every(dx=>e.cells[i+dx]===3&&!e.created[i+dx])&&
      [1,2,3,4,5].every(dy=>[0,1,2,3].every(dx=>e.cells[i+dx+dy*416]!==201))){patch=i;break;}
  }
  assert.ok(patch>=0);for(let dx=0;dx<4;dx++)e.colors[patch+dx]=tag;
  for(let dy=1;dy<=5;dy++)for(let dx=0;dx<4;dx++)e.paint(patch%416+dx,Math.floor(patch/416)+dy,0,0,'erase');
  run(e,4);assert.equal(e.colors.filter(col=>col===tag).length,4);
  assert.ok(Array.from(e.colors.keys()).filter(j=>e.colors[j]===tag).every(j=>Math.floor(j/416)>Math.floor(patch/416)));
  run(e,196);const {anchor,outlet}=seed.spring;assert.equal(e.sample(anchor.x,anchor.y),28);
  e.paint(outlet.x,outlet.y,0,0,'erase');e.step();assert.equal(e.sample(outlet.x,outlet.y),2);
});

test('a rooted living canopy keeps its own branches but cannot glue newly painted lumber to its trunk',()=>{
  const w=48,h=32,scene={width:w,height:h,seed:458,cells:new Uint8Array(w*h),colors:new Uint32Array(w*h)};
  const mark=(x,y,id)=>{scene.cells[y*w+x]=id;scene.colors[y*w+x]=id===5?0xff765536:0xff568654;};
  for(let y=5;y<h;y++)mark(15,y,5);
  for(let x=11;x<=20;x++)mark(x,5,8);
  for(let x=16;x<=19;x++)mark(x,8,5); // original branch, connected to a rooted trunk
  const e=new window.MatterSim.Engine(canvas(),scene);run(e,15);
  for(let x=16;x<=24;x++)e.paint(x,16,0,5); // ordinary wood, no biological ownership
  run(e,65);
  for(let x=16;x<=24;x++){assert.equal(e.sample(x,16),0);assert.equal(e.sample(x,h-1),5);}
  for(let x=16;x<=19;x++)assert.equal(e.sample(x,8),5);
  for(let x=11;x<=20;x++)assert.equal(e.sample(x,5),8);
});
