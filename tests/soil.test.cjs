'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
global.window={};require('../catalog.js');require('../engine.js');require('../landscape.js');
function canvas(){
  let image;
  return {getContext:()=>({getImageData:(x,y,w,h)=>image||{data:new Uint8ClampedArray(w*h*4)},
    drawImage(c){image=c.getContext().getImageData();},putImageData(v){image=v;},
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)})})};
}
function world(w=52,h=36,source){
  return new window.MatterSim.Engine(canvas(),source||{width:w,height:h,seed:512,cells:new Uint8Array(w*h),colors:new Uint32Array(w*h)});
}
const run=(e,n)=>{for(let k=0;k<n;k++)e.step();};
const indices=(e,id)=>Array.from(e.cells.keys()).filter(i=>e.cells[i]===id);
function paintLine(e,id,x1,x2,y){for(let x=x1;x<=x2;x++)e.paint(x,y,0,id);}

test('unsupported soil brushes fall and flatten into a pile instead of keeping the shape of the stamp',()=>{
  for(const id of [4,37,22,66,132,153,154,155]){
    const e=world(),qty=e.paint(24,7,4,id);
    assert.equal(qty,49);run(e,95);
    const cells=indices(e,id),xs=cells.map(i=>i%e.width);
    assert.equal(cells.length,qty);assert.equal(e.sample(24,7),0);
    assert.ok(Math.max(...xs)-Math.min(...xs)+1>9,'material '+id+' spreads when it hits the floor');
    assert.ok(cells.some(i=>Math.floor(i/e.width)===e.height-1));
    const dot=world();dot.paint(24,3,0,id);run(dot,55);
    assert.equal(dot.sample(24,dot.height-1),id);
  }
});
test('rock walls, ceilings and two real abutments cannot hold up a thirty-cell horizontal earth seam',()=>{
  for(const id of [4,37,22]){
    for(const shape of ['ledge','ceiling','bridge']){
      const e=world();
      for(let y=6;y<e.height;y++){e.paint(8,y,0,201);if(shape==='bridge')e.paint(39,y,0,201);}
      if(shape==='ceiling')paintLine(e,3,8,38,7);
      paintLine(e,id,9,38,8);
      run(e,90);
      assert.equal(e.cells.slice(8*e.width+9,8*e.width+39).filter(v=>v===id).length,0,shape);
      assert.equal(indices(e,id).length,30);
    }
  }
  const masonry=world();
  for(let y=9;y<masonry.height;y++)for(const x of [9,38])masonry.paint(x,y,0,201);
  paintLine(masonry,176,9,38,8);run(masonry,90);
  assert.equal(masonry.sample(38,8),176);
});
test('supported earth stays on a floor; excavating an opening releases it and an old sleeping save wakes',()=>{
  const e=world(),w=e.width;
  for(let y=18;y<e.height;y++)for(const x of [4,45])e.paint(x,y,0,201);
  paintLine(e,176,4,45,17);paintLine(e,4,5,44,16);run(e,24);
  assert.equal(e.sample(24,16),4);
  for(let x=19;x<=29;x++)e.paint(x,17,0,0,'erase');
  // The older solver could save every one of these unsupported soil cells asleep.
  e.active.fill(0);e.hasWork=false;
  const legacy=e.snapshot();legacy.version=3;
  const recovered=world();recovered.restore(legacy);
  assert.ok(recovered.active[16*w+24]);run(recovered,75);
  assert.equal(recovered.sample(24,16),0);
  assert.ok(indices(recovered,4).some(i=>Math.floor(i/w)>24));
  assert.equal(indices(recovered,4).length,40);
});
test('soil crosses living foliage without erasing it; a full timber or stone deck bears the same load',()=>{
  for(const cap of [8,5,176]){
    const e=world();
    for(let y=15;y<e.height;y++)e.write(y*e.width+6,cap===8?5:201);
    if(cap!==8)for(let y=16;y<e.height;y++)for(const x of [7,43])e.write(y*e.width+x,201);
    for(let x=7;x<=43;x++)e.write(15*e.width+x,cap);
    const amount=e.paint(22,5,3,4);run(e,75);
    const below=indices(e,4).filter(i=>Math.floor(i/e.width)>15);
    assert.equal(below.length,cap===8?amount:0);
    if(cap===8)assert.equal(indices(e,8).length+[...e.foliage.layers.values()].filter(l=>l.id===8).length,37);
  }
});
test('soil sinks in a lake and wets into mud; loose earth, wet silt and fired brick occupy different states',()=>{
  const e=world();
  for(let y=22;y<e.height;y++)for(let x=0;x<e.width;x++)e.paint(x,y,0,2);
  const amount=e.paint(25,7,3,4);run(e,120);
  const soil=indices(e,4),mud=indices(e,15);
  assert.ok(mud.length>0);assert.equal(soil.length+mud.length,amount);
  assert.ok([...soil,...mud].every(i=>Math.floor(i/e.width)>=22));
  for(const id of [4,22,37,66,132,153,154,155])assert.equal(e.materialProperties[id].transport,'grain');
  for(const id of [15,133])assert.equal(e.materialProperties[id].transport,'liquid');
  for(const id of [175,176])assert.equal(e.materialProperties[id].transport,'cohesive');
});
test('walls are the only ungrounded fixed material; native earth and newly attached dirt both lose an unsupported lip',()=>{
  const w=40,h=28,scene={width:w,height:h,seed:11,cells:new Uint8Array(w*h),colors:new Uint32Array(w*h)};
  const center=8*w+8;scene.cells[center]=201;
  for(let x=9;x<=20;x++)scene.cells[8*w+x]=4;
  scene.supportAnchors=[{index:8*w+15,id:4,color:0xffa38a71}];
  for(let i=0;i<scene.cells.length;i++)if(scene.cells[i])scene.colors[i]=0xffa38a71;
  const e=world(w,h,scene);paintLine(e,37,9,20,7);
  run(e,80);
  assert.equal(e.cells[center],201);
  assert.equal(e.sample(15,8),0);
  assert.ok([...indices(e,4),...indices(e,37)].every(i=>Math.floor(i/w)>8));
  assert.equal(indices(e,4).length,12);assert.equal(indices(e,37).length,12);
});
test('a soil column weighs down floating timber and breaks through a single floating seed, while conserving the deposit',()=>{
  const e=world(52,38);
  for(let y=21;y<e.height;y++)for(let x=0;x<e.width;x++)e.paint(x,y,0,2);
  for(let x=16;x<32;x++)for(let y=8;y<10;y++)e.paint(x,y,0,5);
  run(e,55);
  const surface=()=>Math.min(...indices(e,5).map(i=>Math.floor(i/e.width)));
  const unloaded=surface();
  for(let y=unloaded-4;y<unloaded;y++)paintLine(e,37,17,30,y);
  const deposited=indices(e,37).length;
  assert.ok(deposited>=35);
  let deepest=unloaded;
  for(let n=0;n<90;n++){e.step();deepest=Math.max(deepest,surface());}
  assert.ok(deepest>=unloaded+3,'a granular load must be carried by the actual raft');
  assert.equal(indices(e,37).length,deposited);

  const c=world(25,32);c.rules.growth=0; // Isolate the floating seed from germination on the newly arriving loam.
  for(let y=0;y<c.height;y++)for(const x of [11,13])c.paint(x,y,0,201);
  for(let y=16;y<c.height;y++)c.paint(12,y,0,2);
  c.paint(12,14,0,113);run(c,25);
  assert.equal(c.plantKind.filter(v=>v===113).length,1);
  c.paint(12,5,0,37);run(c,75);
  assert.equal(c.sample(12,c.height-1),37);
  assert.equal(c.plantKind.filter(v=>v===113).length,1);
  assert.equal(indices(c,2).length,16);
});
test('undercutting native island topsoil releases the original grains while visible island walls remain in place',()=>{
  global.document={createElement:canvas};
  const scene=window.MatterLandscape.generate('hanging',416,232,1729),e=world(416,232,scene);
  const walls=indices(e,201);
  assert.ok(walls.length>=5);
  run(e,100);
  const w=e.width;
  let start=-1;
  for(let y=70;y<128&&start<0;y++)for(let x=10;x<398;x++){
    const i=y*w+x;
    const soilRow=Array.from({length:5},(_,k)=>i+k).every(j=>e.cells[j]===4&&!e.created[j]);
    if(!soilRow)continue;
    let clear=true;
    for(let d=1;d<=7;d++)for(let k=0;k<5;k++)if(e.cells[i+d*w+k]===201)clear=false;
    if(clear){start=i;break;}
  }
  assert.ok(start>=0,'an actual strip of native soil above an excavatable island bed');
  // Mark only colors so the five original grains can be followed through the
  // cut; no material, provenance, support or movement flags change.
  const color=0xffe51db6;
  for(let k=0;k<5;k++)e.colors[start+k]=color;
  for(let d=1;d<=7;d++)for(let k=0;k<5;k++)e.paint(start%w+k,Math.floor(start/w)+d,0,0,'erase');
  run(e,5);
  const traced=Array.from(e.colors.keys()).filter(i=>e.colors[i]===color);
  assert.equal(traced.length,5);
  assert.ok(traced.every(i=>Math.floor(i/w)>Math.floor(start/w)));
  assert.ok(walls.every(i=>e.cells[i]===201));
});
