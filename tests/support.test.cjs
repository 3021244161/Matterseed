'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
global.window={};
require('../catalog.js');
require('../engine.js');
require('../landscape.js');
const {Engine}=window.MatterSim;

function canvas(){
  let image;
  return {getContext:()=>({
    getImageData(x,y,w,h){return image||{data:new Uint8ClampedArray(w*h*4)};},
    drawImage(c){image=c.getContext().getImageData();},
    createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)};},
    putImageData(v){image=v;},
  })};
}
global.document={createElement:canvas};
function world(w=52,h=40,scene){
  return new Engine(canvas(),scene||{width:w,height:h,seed:421,cells:new Uint8Array(w*h),colors:new Uint32Array(w*h)});
}
function run(e,n){for(let i=0;i<n;i++)e.step();}
const count=(e,id)=>e.cells.reduce((s,c)=>s+(c===id),0);
function fillBath(e,left=2,right=e.width-3,line=22){
  for(let y=0;y<e.height;y++)for(const x of [left,right])e.paint(x,y,0,3);
  for(let x=left+1;x<right;x++){
    e.paint(x,e.height-1,0,3);
    for(let y=line;y<e.height-1;y++)e.paint(x,y,0,2);
  }
  run(e,12);
}
function bounds(e,id){
  let top=e.height,bottom=-1;
  for(let i=0;i<e.cells.length;i++)if(e.cells[i]===id){
    const y=Math.floor(i/e.width);top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
  return {top,bottom};
}

test('unsupported stone, soil, ice and metal leave their painted position when gravity resumes',()=>{
  for(const id of [3,4,10,24]){
    const e=world();e.rules.gravity=0;
    e.paint(20,6,3,id);
    const n=count(e,id);
    run(e,20);assert.equal(e.sample(20,6),id);
    e.rules.gravity=1;run(e,45);
    assert.equal(e.sample(20,6),0);
    if(id===4){
      assert.equal(bounds(e,id).bottom,e.height-1);
      assert.ok(bounds(e,id).top>e.height-7,'loose earth spreads on impact');
    }else assert.deepEqual(bounds(e,id),{top:e.height-7,bottom:e.height-1});
    assert.equal(count(e,id),n);
  }
});

test('a mixed-material cantilever transmits its load to a grounded pier, then drops after a cut',()=>{
  const e=world();
  for(let y=11;y<e.height;y++)e.paint(9,y,0,3);
  for(let x=10;x<=28;x++)e.paint(x,11,0,24);
  run(e,24);
  assert.equal(e.sample(28,11),24);
  for(let y=12;y<=19;y++)e.paint(9,y,0,0,'erase');
  run(e,24);
  assert.equal(e.sample(28,11),0);
  for(let x=10;x<=28;x++)assert.equal(e.sample(x,19),24);
  assert.equal(count(e,24),19);
});

test('dropping a stone block displaces real water without losing volume or splitting the block',()=>{
  const e=world();fillBath(e);
  const water=count(e,2);
  e.paint(22,6,3,3);
  run(e,85);
  assert.equal(count(e,2),water);
  assert.equal(e.sample(22,6),0);
  for(let dy=-3;dy<=3;dy++)for(let dx=-3;dx<=3;dx++)
    if(dx*dx+dy*dy<=9)assert.equal(e.sample(22+dx,e.height-5+dy),3);
});

test('ice falls to a partial draft from above and rises from below without sticking to a stone wall',()=>{
  for(const start of [4,30]){
    const e=world();fillBath(e);
    for(let y=start;y<start+6;y++)for(let x=3;x<11;x++){
      e.paint(x,y,0,0,'erase');e.paint(x,y,0,10);
    }
    const water=count(e,2);
    run(e,135);
    assert.equal(count(e,2),water);
    assert.equal(count(e,10),48);
    const level=Array.from({length:12},(_,k)=>{
      let y=0;while(e.sample(20+k,y)!==2&&y<e.height-1)y++;return y;
    }).sort((a,b)=>a-b)[6];
    const {top,bottom}=bounds(e,10);
    assert.ok(top<level&&bottom>=level+3&&bottom<=level+5,JSON.stringify({top,bottom,level,start}));
  }
});

test('a heavy block breaks through a mat of buoyant willow propagules and leaves dry grains supported',()=>{
  const e=world(64,44);fillBath(e,2,61,25);
  for(let x=4;x<61;x+=2)e.paint(x,22,2,113);
  run(e,90);
  const willow=()=>e.plantKind.reduce((n,id)=>n+(id===113),0);
  const planted=willow(),water=count(e,2);
  assert.ok(planted>90);
  e.paint(30,12,3,3);run(e,180);
  assert.equal(e.sample(30,e.height-2),3);
  assert.equal(willow(),planted);
  assert.equal(count(e,2),water);
  const dry=world(21,19);
  for(let x=0;x<dry.width;x++)for(let y=15;y<dry.height;y++)dry.paint(x,y,0,1);
  dry.paint(10,6,2,3);run(dry,45);
  assert.equal(dry.sample(10,14),3);
  assert.equal(dry.sample(10,15),1);
});

test('every displaced cell keeps its original color, thermal state and simulation fields',()=>{
  const e=world(12,12),tail=4*e.width+5,front=tail+e.width,liquid=front+e.width;
  e.write(tail,24,0xff483d32);e.write(front,24,0xff62574c);e.write(liquid,2,0xffe0ac86);
  const fields=['cells','colors','temperature','moisture','burning','charge','corrosion','growthAge','plantKind','life','created'];
  for(const [k,i] of [tail,front,liquid].entries()){
    e.temperature[i]=20+k*55;e.moisture[i]=35+k*10;e.life[i]=k+1;
    e.charge[i]=k+3;e.corrosion[i]=k+4;e.growthAge[i]=k+30;e.created[i]=k===1?0:1;
  }
  const state=i=>fields.map(key=>e[key][i]);
  const before=[tail,front,liquid].map(state);
  e.tick=1;e.support.step();
  const displaced=e.colors.indexOf(before[2][1]);
  assert.ok(displaced>=0 && displaced!==tail,'liquid leaves by the side, not through the metal');
  assert.deepEqual([front,liquid,displaced].map(state),before);
});

test('a propagule under a tall slab moves locally under compression, without passing through the slab',()=>{
  const e=world(40,35);fillBath(e,2,37,20);
  e.write(19*e.width+19,7);e.plantKind[19*e.width+19]=113;
  for(let x=16;x<=22;x++)for(let y=6;y<=18;y++)e.paint(x,y,0,3);
  const water=count(e,2);
  e.step();
  const at=e.plantKind.indexOf(113), x=at%e.width, y=Math.floor(at/e.width);
  assert.ok(at>=0 && Math.abs(x-19)<=1 && Math.abs(y-19)<=1,JSON.stringify({x,y}));
  assert.equal(e.sample(19,19),3);
  assert.equal(count(e,2),water);
});

test('only a real wall holds a suspended structure, and removing it releases neighbouring masonry',()=>{
  const w=28,h=20,scene={width:w,height:h,seed:3,cells:new Uint8Array(w*h),colors:new Uint32Array(w*h)};
  for(const [x,y] of [[5,3],[6,3],[7,3],[20,4]]){scene.cells[y*w+x]=3;scene.colors[y*w+x]=0xffa38a71;}
  scene.cells[3*w+5]=201;
  scene.supportAnchors=[{index:4*w+20,id:3,color:0xffa38a71}]; // Legacy coordinate has no mechanical effect.
  const e=world(w,h,scene);run(e,25);
  assert.equal(e.sample(7,3),3);
  assert.equal(e.sample(20,h-1),3); // This ungrounded seed cell also had created=0.
  e.paint(5,3,0,0,'erase');
  e.write(3*w+5,3,0xffa38a71); // A rock of the same color is still an ordinary rock.
  run(e,5);
  assert.equal(e.sample(7,3),0);
  const copy=world(w,h,scene);copy.restore(e.snapshot());
  run(e,22);run(copy,22);
  assert.equal(e.sample(7,h-1),3);
  assert.deepEqual(copy.snapshot(),e.snapshot());
});
