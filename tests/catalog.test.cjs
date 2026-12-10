'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {cultivate} = require('./greenhouse.cjs');
global.window = {};
require('../catalog.js');
require('../engine.js');
require('../sprites.js');

const {materials,reactions,feedstocks} = window.MatterCatalog;
const {elements,recipes,Engine} = window.MatterSim;

test('201 selectable specimens have distinct names, permanent IDs and described uses', () => {
  assert.equal(elements.length-1,201);
  const names = new Set(), englishNames = new Set();
  for (let id=1;id<elements.length;id++) {
    const m=elements[id];
    assert.equal(m.id,id);
    assert.ok(m.description.length>=12, m.name);
    assert.match(m.name,/\p{Script=Han}/u);
    assert.match(m.english,/[A-Za-z]/);
    assert.ok(m.category && m.state);
    assert.match(m.color,/^#[a-f\d]{6}$/i);
    names.add(m.name);englishNames.add(m.english.toLowerCase());
  }
  assert.equal(names.size,201);assert.equal(englishNames.size,201);
  assert.deepEqual(materials.map(m=>m.id),Array.from({length:149},(_,i)=>i+53));
  assert.ok(new Set(materials.map(m=>m.shape)).size>=40);
  for (const m of materials) {
    assert.ok([0,1,2,3].includes(m.motion) && Number.isInteger(m.density) && m.density>0,m.name);
    assert.ok(new Set(m.swatches).size>=3 && m.swatches.every(x=>/^[a-f\d]{6}$/i.test(x)),m.name);
  }
});

test('unique reagent pairs produce declared products and connect every specimen to the field guide', () => {
  const ids=new Set(), pairs=new Set(), involved=new Set(), results=new Set();
  for (const recipe of recipes) {
    assert.ok(!ids.has(recipe.id),recipe.id); ids.add(recipe.id);
  }
  assert.ok(reactions.length>=120);
  for (const r of reactions) {
    const pair=[...r.inputs].sort((a,b)=>a-b).join('/');
    assert.ok(ids.has(r.id),r.name);
    assert.ok(r.inputs.some(id=>id>=53),'overlaps the original reaction namespace: '+r.name);
    assert.ok(!pairs.has(pair),pair); pairs.add(pair);
    assert.equal(r.inputs.length,2);
    assert.notEqual(r.inputs[0],r.inputs[1]);
    assert.equal(r.products.length,2);
    assert.ok(r.products.includes(r.output) && r.output>0);
    assert.ok(r.products.some((p,index)=>p!==null && p!==r.inputs[index]),r.name);
    assert.ok(r.chance>0 && r.chance<=1);
    for(const id of [...r.inputs,...r.products]) {
      if(id!==null) {assert.ok(elements[id],r.name);involved.add(id);}
    }
    results.add(r.output);
  }
  assert.ok(results.size>=120);
  assert.deepEqual(materials.filter(m=>m.id!==201 && !involved.has(m.id)).map(m=>m.name),[]);
});

test('natural minerals and native seeds let players reach every crafted product without a circular dependency', () => {
  const seen=new Set([...Array.from({length:53},(_,i)=>i),...feedstocks]);
  let priorSize;
  do {
    priorSize=seen.size;
    for(const r of reactions) {
      if (r.inputs.every(id=>seen.has(id))) {
        for(const p of r.products) if(p!==null && p>0) seen.add(p);
      }
    }
  }while(seen.size!==priorSize);
  assert.deepEqual(materials.filter(m=>m.id!==201 && !seen.has(m.id)).map(m=>m.name),[]);
});

test('only germination, maturation and reproductive products follow the growth control', () => {
  // Each cultivated product may have multiple viable inputs (e.g. acorns in two soils).
  const growingProducts=new Set([
    '橡树苗','树皮','松苗','松针','柳芽','绿叶','蕨叶','芦苇','莲叶','睡莲','莲子',
    '浮萍','海带','海草','地衣','木耳','菇盖','菌褶','孢子','竹节','亚麻茎','棉花',
    '微光苔','月苔','冷光孢','蓝灯菇'
  ]);
  const covered=new Set();
  for(const rule of reactions) {
    const product=elements[rule.output].name;
    assert.equal(rule.growth,growingProducts.has(product),rule.name);
    if(rule.growth) covered.add(product);
  }
  assert.deepEqual(covered,growingProducts);
});

function makeEngine(onDiscover,width=2,height=1) {
  const ctx={getImageData:()=>({data:new Uint8ClampedArray(width*height*4)}),putImageData(){}};
  return new Engine({getContext:()=>ctx},{width,height,seed:200,
    cells:new Uint8Array(width*height),colors:new Uint32Array(width*height)},onDiscover);
}

test('extended entries unlock with actual products in both orientations, including cultivated specimens', () => {
  for(const r of reactions) {
    for (const reverse of [false,true]) {
      const before=reverse ? [...r.inputs].reverse() : r.inputs;
      const after=r.products.map((p,i)=>p===null ? r.inputs[i] : p);
      if (reverse) after.reverse();
      let observed;
      const engine=makeEngine(id=>{
        if(id===r.id && !observed) observed=[...engine.cells,...Array.from(engine.vegetation.groups.values()).filter(p=>p.mature).map(p=>p.kind)];
      },r.growth?11:2,r.growth?10:1);
      if(r.growth) {
        cultivate(engine,r,reverse);
      } else {
        // The bench starts from the harvested reagents named by this recipe.
        engine.write(0,before[0]);engine.write(1,before[1]);
      }
      for(let i=0;i<(r.growth?180:8) && !observed;i++)engine.step();
      const label=r.name+(reverse?' (reversed)':'');
      if(r.growth)assert.ok(observed?.includes(r.output),label);
      else assert.deepEqual(observed,after,label);
    }
  }
});

function rasterCanvas() {
  const canvas={width:0,height:0},pixels=new Map();
  const ctx={fillStyle:'#000000',fillRect(x,y,w,h) {
    for (let yy=y;yy<y+h;yy++) {
      for(let xx=x;xx<x+w;xx++) {
        assert.ok(xx>=0 && yy>=0 && xx<canvas.width && yy<canvas.height,'clipped sprite');
        pixels.set(yy*canvas.width+xx,this.fillStyle);
      }
    }
  }};
  canvas.getContext=()=>ctx;
  canvas.toDataURL=()=>{
    assert.ok(pixels.size>=25 && pixels.size<canvas.width*canvas.height);
    assert.ok(new Set(pixels.values()).size>=3);
    const image=new Uint32Array(canvas.width*canvas.height);
    for (const [i,hue] of pixels) image[i]=0xff000000|parseInt(hue.slice(1),16);
    return crypto.createHash('sha256').update(Buffer.from(image.buffer)).digest('hex');
  };
  return canvas;
}

test('all 201 material icons and the brand mark draw distinct, transparent pixel designs', () => {
  global.document={createElement:rasterCanvas};
  const digests=new Map();
  for(let id=1;id<=201;id++) {
    const image=window.MatterArt.sprite(id);
    assert.ok(!digests.has(image),'identical images for IDs '+digests.get(image)+' and '+id);
    digests.set(image,id);
    assert.equal(window.MatterArt.sprite(id),image);
  }
  assert.ok(!digests.has(window.MatterArt.logo()));
});
