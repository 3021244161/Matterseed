'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
global.window={};
global.document={createElement(){
  const canvas={getContext(){return {
    createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)};},
    putImageData(image){canvas.pixels=image.data;}
  };}};
  return canvas;
}};
require('../landscape.js');
const {generate}=window.MatterLandscape;

test('terrain, editable colors and background art reproduce the world seed at both grid sizes',()=>{
  for(const [biome,seed] of [['nursery',621],['hanging',1729],['valley',512],['frost',985],['volcanic',738],['empty',512]]){
    const a=generate(biome),b=generate(biome,416,232,seed);
    assert.equal(a.seed,seed);assert.deepEqual(a.cells,b.cells);assert.deepEqual(a.colors,b.colors);
    assert.deepEqual(a.background.pixels,b.background.pixels);
    const mini=generate(biome,208,116,seed);
    for(let y=0;y<116;y++)for(let x=0;x<208;x++){
      const i=y*208+x,origin=y*2*416+x*2;
      assert.equal(mini.cells[i],a.cells[origin]);assert.equal(mini.colors[i],a.colors[origin]);
    }
    if(biome!=='empty'){
      const alt=generate(biome,416,232,411111);
      assert.notDeepEqual(a.cells,alt.cells);assert.notDeepEqual(a.colors,alt.colors);
      assert.notDeepEqual(a.background.pixels,alt.background.pixels);
    }else assert.equal(a.cells.some(Boolean),false);
  }
  for(const invalid of [null,NaN,-1,3.5,4294967296,'1729'])assert.throws(()=>generate('hanging',416,232,invalid));
});

test('floating isles, living trees and the lake belong to the material grid',()=>{
  const {cells,colors}=generate('hanging'),w=416,h=232,seen=new Uint8Array(w*h);
  const pieces=[];
  for(let i=0;i<cells.length;i++){
    assert.equal(colors[i]>>>24,cells[i]?255:0);
    if(!cells[i]||cells[i]===2||seen[i])continue;
    const queue=[i];seen[i]=1;let bottom=0,soil=0,living=0,timber=0;
    for(let k=0;k<queue.length;k++){
      const idx=queue[k],x=idx%w,y=Math.floor(idx/w),id=cells[idx];
      bottom=Math.max(bottom,y);if(id===4)soil++;if(id===8||id===38)living++;if(id===5)timber++;
      for(const j of [x>0?idx-1:-1,x<w-1?idx+1:-1,idx-w,idx+w])if(j>=0&&j<cells.length&&!seen[j]&&cells[j]&&cells[j]!==2){seen[j]=1;queue.push(j);}
    }
    pieces.push({bottom,soil,living,timber});
  }
  assert.ok(pieces.filter(p=>p.bottom<145&&p.soil>200&&p.living>200&&p.timber>10).length>=2);
  assert.ok(cells.slice(175*w).filter(id=>id===2).length>2000);
  assert.ok(cells.slice(80*w,155*w).filter(id=>id===2).length>25);
  assert.ok(cells.filter(id=>id===38).length>30);
});

test('only the floating-island preset supplies five editable native anchor cells',()=>{
  for(const [w,h] of [[416,232],[208,116]]){
    for(const seed of [1729,0,51,411111]){
      const scene=generate('hanging',w,h,seed);
      assert.equal(scene.supportAnchors.length,5);
      assert.equal(new Set(scene.supportAnchors.map(a=>a.index)).size,5);
      for(const a of scene.supportAnchors){
        assert.equal(a.id,201);assert.equal(scene.cells[a.index],a.id);assert.equal(scene.colors[a.index],a.color);
      }
      assert.deepEqual(generate('valley',w,h,seed).supportAnchors,[]);
    }
  }
});
