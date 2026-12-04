'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
global.window={};require('../catalog.js');require('../engine.js');require('../landscape.js');

function canvas(){
  let image;return {getContext:()=>({getImageData:(x,y,w,h)=>image||{data:new Uint8ClampedArray(w*h*4)},
    putImageData(v){image=v;},createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),drawImage(c){image=c.getContext().getImageData();}})};
}
function basin(w=86,h=46){
  const e=new window.MatterSim.Engine(canvas(),{width:w,height:h,seed:602,cells:new Uint8Array(w*h),colors:new Uint32Array(w*h)});
  for(let x=0;x<w;x++){e.paint(x,h-1,0,3);for(let y=24;y<h-1;y++)e.paint(x,y,0,2);}
  return e;
}
function raft(e,id,width,height){
  for(let x=10;x<10+width;x++)for(let y=6;y<6+height;y++)e.paint(x,y,0,id);
}
const run=(e,n)=>{for(let i=0;i<n;i++)e.step();};
function top(e,id,x){for(let y=0;y<e.height;y++)if(e.sample(x,y)===id)return y;throw Error('missing raft');}
const count=(e,id)=>e.cells.reduce((s,v)=>s+(v===id),0);
function load(e,id,mass,n){
  let netShift=0;
  for(let k=0;k<n;k++){
    const y=top(e,id,15),i=y*e.width+15;
    e.externalLoads=[{x:15,y,mass:mass*.4},{x:16,y,mass:mass*.6}];
    e.step();const delta=e.support.shiftAt(i);
    assert.equal(top(e,id,15)-y,delta,'rider follows its pre-step contact');
    netShift+=delta;
  }
  return netShift;
}
test('two feet share finite buoyancy; thin wood and ice sink and return when unloaded',()=>{
  for(const id of [5,10]){
    const e=basin(),water=count(e,2);
    raft(e,id,16,2);run(e,45);
    const initial=top(e,id,15);
    assert.ok(load(e,id,80,33)>12);
    assert.equal(top(e,id,15),e.height-3);
    e.externalLoads=[];run(e,42);
    assert.equal(top(e,id,15),initial);assert.equal(count(e,2),water);assert.equal(count(e,id),32);
  }
});
test('a broad deep raft accepts an adult load without accumulating it again each tick',()=>{
  const e=basin(),water=count(e,2);raft(e,5,64,10);run(e,70);
  const empty=top(e,5,15);
  load(e,5,460,90);const loaded=top(e,5,15);
  assert.ok(loaded>=empty&&loaded<e.height-15);
  load(e,5,460,60);assert.equal(top(e,5,15),loaded);
  e.externalLoads=[];run(e,60);
  assert.equal(top(e,5,15),empty);assert.equal(count(e,2),water);
});
test('a stone load travels down with its raft, through a second bearing material, and releases after removal',()=>{
  const e=basin(),water=count(e,2);raft(e,5,18,2);
  for(let x=11;x<=22;x++)e.paint(x,5,0,10);
  for(let x=13;x<=20;x++)for(let y=1;y<5;y++)e.paint(x,y,0,3);
  run(e,60);
  const bottom=top(e,5,15);
  assert.equal(bottom,e.height-3);assert.equal(e.sample(15,bottom-1),10);
  assert.equal(e.sample(15,bottom-2),3);assert.equal(count(e,3),e.width+32);
  for(let i=0;i<e.cells.length-e.width;i++)if(e.cells[i]===3)e.write(i,0);
  const clone=basin();clone.restore(e.snapshot());
  run(e,55);run(clone,55);
  assert.ok(top(e,5,15)<26);
  assert.deepEqual(e.snapshot(),clone.snapshot());assert.equal(count(e,2),water);
});
test('a real shore pier supports a loaded span until it is cut',()=>{
  const e=basin();for(let y=18;y<e.height-1;y++)for(const x of [10,30])e.write(y*e.width+x,201);
  for(let x=10;x<=30;x++)e.paint(x,17,0,5);
  for(let k=0;k<30;k++){e.externalLoads=[{x:26,y:17,mass:400}];e.step();}
  assert.equal(e.sample(26,17),5);
  for(let y=18;y<e.height-1;y++)for(const x of [10,30])e.paint(x,y,0,0,'erase');
  for(let k=0;k<45;k++){e.externalLoads=[{x:26,y:top(e,5,26),mass:400}];e.step();}
  assert.equal(top(e,5,26),e.height-2);
});

test('submerged slurry loads a thin deck by its excess density; connected water adds no cargo load',()=>{
  for(const [height,mud,expected] of [[1,false,-1],[1,true,1],[5,true,-1]]){
    const e=basin(),first=31,left=28,right=46,y=32;
    for(let yy=y;yy<y+height;yy++)for(let x=left;x<=right;x++)e.write(yy*e.width+x,5);
    if(mud){
      for(let x=left;x<left+17;x++)e.write((y-1)*e.width+x,15);
      e.write((y-1)*e.width+right-1,37);
    }
    const water=count(e,2),slurry=count(e,15),earth=count(e,37),foot=y*e.width+first;
    e.step();
    assert.equal(e.support.shiftAt(foot),expected,JSON.stringify({height,mud}));
    assert.equal(count(e,2),water);assert.equal(count(e,15),slurry);assert.equal(count(e,37),earth);
  }
});

test('the default floating-island lake carries a rider down with its overloaded tagged raft and replays a loaded saved branch',()=>{
  global.document={createElement:canvas};
  const scene=window.MatterLandscape.generate('hanging',416,232,1729);
  const make=()=>new window.MatterSim.Engine(canvas(),scene);
  const e=make(),tag=0xff4a331a,x=190;
  const surface=sim=>{
    for(let y=145;y<sim.height;y++)if(sim.colors[y*sim.width+x]===tag&&sim.sample(x,y)===5)return y;
    throw Error('raft went missing');
  };
  for(let y=164;y<=165;y++)for(let xx=x-6;xx<=x+6;xx++)e.write(y*e.width+xx,5,tag);
  run(e,46);const empty=surface(e);
  const ride=sim=>{
    const foot=surface(sim),i=foot*sim.width+x;
    sim.externalLoads=[{x,y:foot,mass:125}];sim.step();
    assert.equal(sim.support.shiftAt(i),surface(sim)-foot);
  };
  for(let i=0;i<9;i++)ride(e);
  assert.ok(surface(e)>empty+4);
  const restored=make();restored.restore(e.snapshot());
  for(let i=0;i<38;i++){ride(e);ride(restored);}
  assert.deepEqual(restored.snapshot(),e.snapshot());
  e.externalLoads=[];run(e,80);
  assert.ok(surface(e)<=empty+1);
});
