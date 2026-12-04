'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
global.window={};require('../catalog.js');require('../engine.js');
const W=64,H=46,LINE=25,LEFT=21,WIDTH=11,TOP=11,BASE=19,TAG=0xffcd7149;
function basin(shape='open'){
  const ctx={getImageData:()=>({data:new Uint8ClampedArray(W*H*4)}),putImageData(){}};
  const e=new window.MatterSim.Engine({getContext:()=>ctx},{width:W,height:H,seed:449,
    cells:new Uint8Array(W*H),colors:new Uint32Array(W*H)});
  const lo=shape==='sealed'?LEFT-1:3,hi=shape==='sealed'?LEFT+WIDTH:60;
  for(let y=0;y<H;y++)for(const x of [lo,hi])e.write(y*W+x,201);
  for(let y=LINE;y<H;y++)for(let x=lo+1;x<hi;x++)e.write(y*W+x,2);
  for(let y=TOP;y<=BASE;y++)for(let x=LEFT;x<LEFT+WIDTH;x++)e.write(y*W+x,10);
  if(shape==='bowl')for(let y=TOP-5;y<TOP;y++)for(const x of [LEFT,LEFT+WIDTH-1])e.write(y*W+x,10);
  e.colors[LINE*W+LEFT+5]=TAG;
  return e;
}
const count=(e,id)=>e.cells.filter(v=>v===id).length;
const rows=e=>{
  const result=[];
  for(let y=0;y<H;y++)if(e.sample(LEFT+5,y)===10)result.push(y);
  return result;
};
const crown=e=>{
  let water=0;
  for(let y=0;y<rows(e)[0];y++)for(let x=LEFT+1;x<LEFT+WIDTH-1;x++)if(e.sample(x,y)===2)water++;
  return water;
};

test('impact sends real water around the edge, not up the middle of a solid block or into a dry ice bowl',()=>{
  for(const shape of ['open','bowl']){
    const e=basin(shape),volume=count(e,2);let jets=0,maxAirHeight=0;
    for(let t=1;t<=48;t++){
      const previous=e.colors.indexOf(TAG);
      e.step();
      const next=e.colors.indexOf(TAG);
      assert.ok(next>=0);assert.ok(Math.floor(previous/W)-Math.floor(next/W)<4,'tagged bottom water crossed the ice');
      assert.equal(count(e,2),volume);
      if(t>=6)assert.equal(crown(e),0);
      for(let j=0;j<e.cells.length;j++)if(e.cells[j]===2&&e.life[j]>=128){
        jets++;maxAirHeight=Math.max(maxAirHeight,LINE-Math.floor(j/W));
        assert.ok(j%W<LEFT||j%W>=LEFT+WIDTH,'spray must leave the exterior edge');
      }
    }
    assert.ok(jets>0);assert.ok(maxAirHeight>=2 && maxAirHeight<=5);
    assert.ok(rows(e)[0]<LINE&&rows(e).at(-1)>=LINE+4);
    assert.equal(e.life.filter((t,i)=>e.cells[i]===2&&t>=128).length,0);
  }
});

test('an impermeable piston without a connected bypass cannot enter a full well',()=>{
  const e=basin('sealed'),volume=count(e,2),ice=count(e,10);
  for(let i=0;i<90;i++)e.step();
  assert.equal(rows(e).at(-1),LINE-1);assert.equal(crown(e),0);
  assert.equal(count(e,2),volume);assert.equal(count(e,10),ice);
  assert.equal(e.colors.indexOf(TAG),LINE*W+LEFT+5);
});

test('a connected side passage lets an immersed solid translate in a completely filled chamber',()=>{
  const e=basin(),top=4;
  for(let y=0;y<H;y++)for(let x=4;x<60;x++)e.write(y*W+x,y===top?201:y>top?2:0);
  for(let y=19;y<=24;y++)for(let x=22;x<=32;x++)e.write(y*W+x,24);
  const volume=count(e,2);
  for(let i=0;i<32;i++)e.step();
  assert.equal(e.sample(27,H-1),24);assert.equal(count(e,2),volume);
  for(let i=(top+1)*W;i<e.cells.length;i++)if(i%W>=4&&i%W<60)assert.notEqual(e.cells[i],0);
});

test('pre-existing bowl water is retained and a checkpoint preserves a moving edge splash',()=>{
  const e=basin('bowl');
  for(let x=LEFT+2;x<LEFT+WIDTH-2;x++)e.write((TOP-1)*W+x,2);
  const volume=count(e,2);
  let started=false;
  for(let n=0;n<16;n++){e.step();if(e.life.some((v,i)=>e.cells[i]===2&&v>=128)){started=true;break;}}
  assert.ok(started);
  const copy=basin('bowl');copy.restore(e.snapshot());
  for(let n=0;n<24;n++){e.step();copy.step();}
  assert.equal(count(e,2),volume);
  assert.ok(crown(e)>0,'water deliberately placed in the bowl remains possible');
  assert.deepEqual(copy.snapshot(),e.snapshot());
});

test('repeated ice strokes on a long stem cannot lift reservoir water into a dry elevated bowl',()=>{
  const e=basin('bowl'),shade=0xffd87d31;
  for(let y=LINE;y<39;y++)for(let x=4;x<60;x++)e.write(y*W+x,0);
  for(let y=20;y<=33;y++)for(let x=25;x<=27;x++)e.paint(x,y,0,10);
  for(let i=0;i<e.cells.length;i++)if(e.cells[i]===2)e.colors[i]=shade;
  const original=e.colors.filter(c=>c===shade).length;
  for(let cycle=0;cycle<4;cycle++){
    const deck=rows(e)[0];
    e.paint(LEFT+(cycle%2)*(WIDTH-1),deck-2,2,10);
    for(let t=0;t<17;t++){
      e.step();
      for(let y=0;y<32;y++)for(let x=4;x<60;x++)assert.notEqual(e.colors[y*W+x],shade);
    }
  }
  assert.equal(e.colors.filter(c=>c===shade).length,original);
});

test('both falling raw metal and a moving brick hull conserve a submerged piece of stained litter',()=>{
  for(const material of [24,176]){
    const e=basin(),x=42,y=32,i=y*W+x;
    e.write(i,8);e.write(i,2);e.foliage.wither(i);
    const residue=e.foliage.at(i);residue.oilResidue=82;
    for(let j=1;j<=3;j++)e.write(i-j*W,material);
    const water=count(e,2);
    e.step();
    assert.equal(e.cells[i],material);assert.equal(count(e,material),3);
    assert.equal(count(e,2),water);
    const displaced=[...e.foliage.layers].filter(([,leaf])=>leaf===residue);
    assert.equal(displaced.length,1);
    const j=displaced[0][0];
    // Loose metal passes the cell and retains its independent plant layer.
    // The coherent brick hull needs a distinct, local clearance for that layer.
    assert.equal(Math.abs(j%W-x)+Math.abs(Math.floor(j/W)-y),material===24?0:1);
    assert.equal(displaced[0][1].oilResidue,82);
  }
});
