/* Living organisms occupy depth, while soil, water, fire and loose seeds occupy volume. */
(() => {
  'use strict';
  if (typeof module !== 'undefined' && module.exports) require('./plant-art.js');
  const {crops,native} = window.MatterPlantSpecies;
  const water = id => window.MatterSim.isAqueousWater(id);
  const ageOf = p => p.mature ? 60 : p.buds[0]?.[0] || 0;
  const countOf = p => p.buds.reduce((sum,row)=>sum+row[1],p.mature);
  const stageOf = p => p.mature ? '成熟' : ageOf(p)<12 ? '生根' : ageOf(p)<36 ? '抽芽' : '展叶';
  const blend = (a,b,f) => (0xff000000 | ((a&255)*(1-f)+(b&255)*f) |
    (((a>>>8&255)*(1-f)+(b>>>8&255)*f)<<8) | (((a>>>16&255)*(1-f)+(b>>>16&255)*f)<<16))>>>0;
  const depthOrder = (a,b) => a.y-b.y || depth(a.kind)-depth(b.kind) || a.id-b.id;
  const trees = new Set([106,111,112,113,114,158,166]);
  const depth = kind => trees.has(kind) ? 0 : 2;
  const coord = (dx,dy) => (dy+512)*1024+dx+512;
  class Vegetation {
    constructor(e, nativeTrees) {
      this.e=e; this.nativeTrees=nativeTrees||[]; this.habitat=Array.isArray(nativeTrees);
      this.seeds=new Set(); this.groups=new Map(); this.roots=new Map(); this.films=new Map(); this.nextId=1;
      const n=e.cells.length;
      this.front=new Int32Array(n); this.organ=new Uint8Array(n); this.color=new Uint32Array(n);
      this.overlaps=new Uint32Array(n); this.stacks=new Map(); this.visible=[]; this.dirty=true;
    }
    create(x,y,kind,art=null) {
      const p={id:this.nextId++,x,y,kind,art,mature:0,buds:[],cuts:new Set(),stress:0,cause:'',wet:0,burn:0,fruit:0,watered:false};
      this.groups.set(p.id,p);
      if(!art)this.roots.set((y*this.e.width+x)*256+kind,p);
      this.dirty=true; return p;
    }
    sprout(i,kind) {
      const e=this.e,key=i*256+kind;
      let p=this.roots.get(key);
      if(!p || p.cuts.size || p.burn)p=this.create(i%e.width,Math.floor(i/e.width),kind);
      const last=p.buds.at(-1);
      if(last?.[0]===0)last[1]++; else p.buds.push([0,1]);
      this.dirty=e.frameDirty=true;
      return p;
    }
    discard(p) {
      this.groups.delete(p.id);
      const key=(p.y*this.e.width+p.x)*256+p.kind;
      if(this.roots.get(key)===p){
        this.roots.delete(key);
        for(const other of this.groups.values())if(!other.art && other.x===p.x && other.y===p.y && other.kind===p.kind)this.roots.set(key,other);
      }
      this.dirty=this.e.frameDirty=true;
    }
    harvestWood(i) {
      this.index();const p=this.at(i),e=this.e;
      if(!p || this.organ[i]!==5)return false;
      if(i===p.y*e.width+p.x){
        this.uproot(p,i);
      }else{
        p.cuts.add(coord(i%e.width-p.x,Math.floor(i/e.width)-p.y));
        this.dirty=e.frameDirty=true;
      }
      return true;
    }
    uproot(p,harvest=-1) {
      const e=this.e;
      // Once severed, the woody parts really are timber. A water parcel needs a real outlet
      // before a log fragment can occupy its cell, including in a completely full tank.
      for(const [dx,dy,id,c] of this.pixels(p)){
        if(id!==5 || p.cuts.has(coord(dx,dy)))continue;
        const i=this.position(p,dx,dy);
        if(i<0 || i===harvest)continue;
        if(!e.cells[i] || (water(e.cells[i]) && e.fluids.makeRoom(i)))e.write(i,5,c);
      }
      if(!trees.has(p.kind)){this.retire(p,false);return;}
      if(harvest>=0 && countOf(p)>1){
        if(p.mature)p.mature--;else if(--p.buds[0][1]===0)p.buds.shift();
        this.dirty=e.frameDirty=true;
      }else this.discard(p);
    }
    pixels(p) {return p.art || window.MatterPlantArt.frame(p.kind,ageOf(p));}
    position(p,dx,dy) {
      const x=p.x+dx,y=p.y+dy,e=this.e;
      return x>=0&&y>=0&&x<e.width&&y<e.height ? y*e.width+x : -1;
    }
    index() {
      if(!this.dirty)return;
      const e=this.e;
      for(const i of this.visible){this.front[i]=this.organ[i]=this.overlaps[i]=0;if(e.lightDirty)e.lightDirty[i%e.width]=1;}
      this.visible.length=0;this.stacks.clear();
      for(const p of [...this.groups.values()].sort(depthOrder)){
        const project=(art,count)=>{
          for(const [dx,dy,id,color] of art){
            const i=this.position(p,dx,dy);
            if(i<0 || p.cuts.has(coord(dx,dy)))continue;
            if(!this.front[i])this.visible.push(i);
            else if(this.front[i]!==p.id){
              const ids=this.stacks.get(i);
              if(ids)ids.push(p.id);else this.stacks.set(i,[this.front[i],p.id]);
            }
            this.front[i]=p.id; this.organ[i]=id; this.color[i]=color;
            this.overlaps[i]+=count;
            if(e.lightDirty)e.lightDirty[i%e.width]=1;
          }
        };
        if(p.art)project(p.art,p.mature);
        else{
          // Co-located seeds still have independent growth clocks. Batch only equal frames.
          let stage=-1,total=0;
          for(let k=p.buds.length-1;k>=0;k--){
            const [age,count]=p.buds[k],next=Math.floor(age/6)*6;
            if(stage!==next && total){project(window.MatterPlantArt.frame(p.kind,stage),total);total=0;}
            stage=next;total+=count;
          }
          if(total)project(window.MatterPlantArt.frame(p.kind,stage),total);
          if(p.mature)project(window.MatterPlantArt.frame(p.kind,60),p.mature);
        }
      }
      this.dirty=false;
    }
    at(i) {return this.groups.get(this.front[i]);}
    wetContact(i) {
      if(!this.front[i])return;
      const touch=p=>{
        if(!p)return;
        p.wet=Math.max(20,p.wet);
        if(p.kind===38 && p.mature && !p.fruit && this.e.rules.growth)p.watered=true;
      };
      const ids=this.stacks.get(i);
      if(ids)for(const id of ids)touch(this.groups.get(id));else touch(this.at(i));
    }
    inFrontOf(i,footY) {
      const p=this.at(i);
      return !!p && (p.y>footY || (p.y===footY && depth(p.kind)>0));
    }
    describe(i) {
      this.index();
      const p=this.at(i); if(!p)return null;
      return {kind:p.kind,root:p.y*this.e.width+p.x,stage:stageOf(p),age:ageOf(p),stress:p.stress,
        reason:p.burn?'正在燃烧':p.cause||(p.stress?'正在恢复':''),depth:p.id,count:countOf(p),overlapping:this.overlaps[i],
        burning:p.burn,moisture:p.wet,organ:this.organ[i]};
    }
    filmAt(i) {
      const id=this.organ[i];
      let film=this.films.get(i);
      if(!id && !film?.oilResidue)return null;
      if(!film && this.e.oilResidue[i]){
        film={id,oilResidue:0,temperature:this.e.temperature[i]};
        this.films.set(i,film);
      }
      if(film){film.id=id||40;film.temperature=this.e.temperature[i];}
      return film;
    }
    erase(i,whole=false,indexed=false) {
      if(!indexed)this.index();
      const p=this.at(i); if(!p)return false;
      this.films.delete(i);
      if(whole || countOf(p)>1 || (i%this.e.width===p.x && Math.abs(Math.floor(i/this.e.width)-p.y)<=1)){
        if(p.buds.length){if(--p.buds.at(-1)[1]===0)p.buds.pop();}else p.mature--;
        if(!countOf(p))this.discard(p);
      } else p.cuts.add(coord(i%this.e.width-p.x,Math.floor(i/this.e.width)-p.y));
      this.dirty=this.e.frameDirty=true;return true;
    }
    tracks(i) {return this.seeds.has(i);}
    landingBed(i,kind) {
      const e=this.e,eco=crops.get(kind)?.bed;
      const above=e.neighbor(i,2);
      if(eco!=='fresh' && eco!=='marine' && above>=0 && water(e.cells[above]))return -1;
      return window.MatterBotany.seedBed(e,i,kind);
    }
    swapped(a,b) {
      if(!this.seeds.size)return;
      const from=this.seeds.delete(a),to=this.seeds.delete(b);
      if(from)this.seeds.add(b);if(to)this.seeds.add(a);
    }
    drop(x,y,radius,id,limit) {
      const e=this.e,profile=crops.get(id);if(!profile||x<0||x>=e.width||y<0||y>=e.height)return 0;
      if(!(limit>0))return 0;
      let i=y*e.width+x;
      // A point click emits one real particle independently of the scatter brush size.
      if(e.cells[i] && !water(e.cells[i]) && window.MatterBotany.acceptedBed(profile.kind,e.cells[i])){
        for(let n=0;n<2 && i>=e.width && window.MatterBotany.acceptedBed(profile.kind,e.cells[i]) && !water(e.cells[i]);n++)i-=e.width;
      }
      return Number(this.grain(i,id));
    }
    grain(i,id) {
      const e=this.e,current=e.cells[i];
      if(current===6 || current===9 || e.burning[i]){
        for(const dir of [2,0,1,3]){
          const n=e.neighbor(i,dir);if(n>=0 && !e.cells[n]){e.write(n,16);break;}
        }
        return true;
      }
      if(current && e.materialProperties[current].transport==='liquid'){
        if(!e.fluids.makeRoom(i))return false;
      }else if(current && e.materialProperties[current].transport!=='gas')return false;
      window.MatterBotany.paint(e,i,id);this.seeds.add(i);return true;
    }
    ignite(i) {
      this.index();const e=this.e;
      if(!this.front[i]||water(e.cells[i]))return false;
      let lit=false;
      for(const id of this.stacks.get(i)||[this.front[i]]){
        const p=this.groups.get(id);
        if(p && !p.burn && p.wet<=70){p.burn=30;lit=true;}
      }
      if(lit)this.dirty=e.frameDirty=true;
      return lit;
    }
    bed(p) {
      const e=this.e,root=p.y*e.width+p.x;
      for (const dx of [0,-1,1]){
        if(p.x+dx<0||p.x+dx>=e.width)continue;
        const i=root+e.width+dx;
        if(i<e.cells.length && (window.MatterBotany.acceptedBed(p.kind,e.cells[i]) ||
          (p.art && (e.materialProperties[e.cells[i]].transport==='grain'||e.materialProperties[e.cells[i]].transport==='cohesive'))))return i;
      }
      return -1;
    }
    settleRoots(p) {
      const e=this.e;
      if(!e.rules.gravity || p.y+1>=e.height || this.bed(p)>=0)return;
      // An eroding slope can settle several cells under an otherwise intact root ball.
      // Follow nearby soil downward; water at the crown never supplies upward force.
      let found=false;
      for(let y=p.y+1;y<Math.min(e.height,p.y+11);y++){
        const id=e.cells[y*e.width+p.x];
        if(!id || water(id) || e.materialProperties[id].transport==='gas')continue;
        found=window.MatterBotany.acceptedBed(p.kind,id) || !!p.art;
        break;
      }
      if(!found)return;
      const carried=[];
      if(this.films.size)for(const [dx,dy] of this.pixels(p)){
        const i=this.position(p,dx,dy),film=this.films.get(i);
        if(film && film.oilResidue && this.front[i]===p.id){carried.push([i,film]);this.films.delete(i);}
      }
      const key=(p.y*e.width+p.x)*256+p.kind;
      if(this.roots.get(key)===p)this.roots.delete(key);
      p.y++;if(!p.art)this.roots.set((p.y*e.width+p.x)*256+p.kind,p);
      for(const [i,film] of carried){
        const j=i+e.width, prior=this.films.get(j);
        // A saturated front leaf cannot absorb the rear organism's coating.
        if(j>=e.cells.length || (prior?.oilResidue||0)+film.oilResidue>100)this.films.set(i,film);
        else if(prior)prior.oilResidue+=film.oilResidue;
        else this.films.set(j,film);
        e.pollution?.touch(i);if(j<e.cells.length)e.pollution?.touch(j);
      }
      this.dirty=e.frameDirty=true;
    }
    environment(p) {
      const e=this.e, bed=this.bed(p);
      let hot=false, damp=0, exposed=0, light=0, frost=false, fire=false, oil=bed>=0?e.oilResidue[bed]:0;
      for(const [dx,dy] of this.pixels(p)){
        const i=this.position(p,dx,dy);
        if(i<0||p.cuts.has(coord(dx,dy)))continue;
        const id=e.cells[i];exposed++;
        if(water(id))damp++;
        else if(id===6||e.burning[i]||id===9||e.temperature[i]>=220)fire=true;
        light=Math.max(light,e.light[i]);hot ||= e.temperature[i]>65;frost ||= e.temperature[i]<-22;
        if(e.pollution?.activeCount)oil=Math.max(oil,this.films.get(i)?.oilResidue||0,e.oilResidue[i]);
      }
      const immersed=damp/Math.max(1,exposed);
      p.wet=immersed ? Math.min(100,p.wet+Math.ceil(immersed*32)) : Math.max(0,p.wet-6);
      if(immersed>.65)p.burn=0;else if(fire && p.wet<70 && !p.burn)p.burn=30;
      const ecology=crops.get(p.kind)?.bed,root=p.y*e.width+p.x;
      const near=[bed,root,e.neighbor(root,0),e.neighbor(root,1),e.neighbor(root,2)];
      const fresh=near.some(i=>i>=0 && window.MatterSim.isFreshWater(e.cells[i]));
      const saline=near.some(i=>i>=0 && e.cells[i]===35);
      const dry=!p.art && bed>=0 && e.moisture[bed]<19 && !damp && !fresh && !saline;
      const dark=ecology!=='fungus' && light<14 && (!p.art || window.MatterBotany.shadedByConstruction(e,root));
      p.cause=hot?'高温灼伤':frost?'低温冻伤':ecology==='fresh'&&!fresh?'缺少淡水栖地':
        ecology==='marine'&&!saline?'缺少盐水栖地':bed<0?'根系失去基质':oil>=36?'植株油污':dry?'根区缺水':dark?'光照不足':'';
      const harm=hot||frost?52:bed<0?20:oil>=36?15:p.cause?8:0;
      if(!p.art && p.mature && bed>=0 && !water(e.cells[bed]) && !fresh && !saline &&
          (Math.floor(e.tick/12)+p.id)%4===0 && e.moisture[bed]>0)e.moisture[bed]--;
      p.stress=Math.max(0,Math.min(255,p.stress+(harm||-14)));
      if(bed<0 && p.stress>=60 && e.rules.gravity){this.uproot(p);return;}
      if(p.stress>=224){this.retire(p,false);return;}
      if(p.kind===38 && p.mature && (damp||p.watered) && !p.fruit && e.rules.growth){
        const sites=[[-1,-6],[1,-6],[0,-7],[-2,-1],[2,-1]].map(([dx,dy])=>this.position(p,dx,dy)).filter(i=>i>=0);
        const i=sites.find(i=>!e.cells[i]) ?? sites.find(i=>water(e.cells[i]));
        if(i!==undefined && this.grain(i,7)){p.fruit=180;p.watered=false;e.unlock('reseed');}
      }
    }
    retire(p,burnt) {
      const e=this.e;
      const product=burnt?16:trees.has(p.kind)?128:crops.get(p.kind)?.bed==='fungus'?41:40;
      let wet=-1, released=false;
      for(const [dx,dy] of this.pixels(p)){
        const i=this.position(p,dx,dy);
        if(i<0 || p.cuts.has(coord(dx,dy)))continue;
        if(!e.cells[i]){e.write(i,product);released=true;break;}
        if(wet<0 && e.materialProperties[e.cells[i]].transport==='liquid')wet=i;
      }
      if(!released && wet>=0){
        if(e.fluids.makeRoom(wet))e.write(wet,product);
        else if(e.foliage.growLeaf(wet,8))e.foliage.wither(wet);
      }
      this.discard(p);
    }
    step() {
      const e=this.e,rate=e.rules.growth;
      // A restored branch must germinate simultaneous arrivals in the same depth order.
      for(const i of [...this.seeds].sort((a,b)=>a-b)){
        if(!native.has(e.cells[i])){this.seeds.delete(i);continue;}
        const kind=e.plantKind[i]||native.get(e.cells[i]);
        if(e.burning[i] || e.temperature[i]>=185 ||
            (e.moisture[i]<50 && [0,1,2,3].some(d=>e.cells[e.neighbor(i,d)]===6))){e.write(i,16);continue;}
        const bed=this.landingBed(i,kind);
        if(!rate || bed<0 || window.MatterBotany.limitations(e,i,kind,bed))continue;
        const substrate=e.cells[bed];
        const species=kind===7?([37,155].includes(substrate)?38:8):kind===43&&substrate===132?130:kind;
        e.write(i,0);this.sprout(bed-e.width,species);
        window.MatterBotany.discoverGrowth(e,species,substrate,false);
      }
      for(const p of this.groups.values()){
        this.settleRoots(p);
        let changed=false;
        if(rate && p.buds.length){
          for(const row of p.buds){
            const stage=Math.floor(row[0]/6);row[0]+=rate;
            if(stage!==Math.floor(row[0]/6))changed=true;
          }
          while(p.buds.length && p.buds[0][0]>=60){
            p.mature+=p.buds.shift()[1];
            const bed=this.bed(p);if(bed>=0)window.MatterBotany.discoverGrowth(e,p.kind,e.cells[bed],true);
          }
          if(changed)this.dirty=e.frameDirty=true;
        }
        if(p.fruit && rate)p.fruit=Math.max(0,p.fruit-rate);
        if((e.tick+p.id)%12===0)this.environment(p);
        else {
          const t=e.temperature[p.y*e.width+p.x];
          if(t<-16||t>58){
            p.stress=Math.min(255,p.stress+(t<-22||t>=65?13:5));p.cause=t<0?'持续低温':'持续高温';
            if(p.stress>=224)this.retire(p,false);
          }
        }
        if(this.groups.has(p.id) && p.burn){
          if(p.burn%6===0){
            const art=this.pixels(p);
            const [dx,dy]=art[(e.tick+p.id)%art.length],i=this.position(p,dx,dy);
            if(i>=0 && !e.cells[i] && !p.cuts.has(coord(dx,dy)) && window.MatterThermal.fuelAir(e,i))e.write(i,6);
          }
          if(--p.burn===0)this.retire(p,true);
        }
      }
      this.index();
    }
    draw(pixels) {
      this.index();
      const e=this.e;
      for(const i of this.visible) {
        const front=e.cells[i], prop=e.materialProperties[front];
        if(front && !prop.transmission && prop.transport!=='gas')continue;
        const p=this.at(i),film=this.films.get(i);
        let c=this.color[i];
        if(p.stress>48)c=blend(c,0xff487ba2,p.stress/560);
        if(film?.oilResidue)c=blend(c,0xff323241,Math.min(.7,film.oilResidue/110));
        if(p.burn && !water(front))c=(i+e.tick)%7<3?0xff2e93fd:0xff3257c4;
        pixels[i]=!front?c:blend(pixels[i],c,prop.transport==='gas'?.65:prop.transmission*.58);
      }
    }
    snapshot() {
      const groups=[...this.groups.values()].map(p=>({...p,buds:p.buds.map(row=>row.slice()),
        art:p.art?.map(row=>row.slice())||null,cuts:[...p.cuts].sort((a,b)=>a-b)}));
      const films=[...this.films].filter(([,f])=>f.oilResidue>0).map(([i,f])=>[i,f.oilResidue]).sort((a,b)=>a[0]-b[0]);
      return {version:1,next:this.nextId,seeds:[...this.seeds].filter(i=>native.has(this.e.cells[i])).sort((a,b)=>a-b),groups,films};
    }
    static decode(e,data,cells) {
      const bad=()=>{throw new Error('植被纵深存档无效');};
      const bound=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
      if(!data||data.version!==1||!bound(data.next,1,Number.MAX_SAFE_INTEGER)||
          ![data.groups,data.seeds,data.films].every(Array.isArray) || data.seeds.length>cells.length || data.films.length>cells.length)bad();
      const layer=new Vegetation(e,e.vegetation.habitat?e.vegetation.nativeTrees:undefined);
      layer.nextId=data.next;
      for(const i of data.seeds){
        if(!bound(i,0,cells.length-1)||!native.has(cells[i])||layer.seeds.has(i))bad();
        layer.seeds.add(i);
      }
      for(const source of data.groups){
        if(!source||!bound(source.id,1,data.next-1)||layer.groups.has(source.id)||!crops.has(source.kind)||
            !bound(source.x,0,e.width-1)||!bound(source.y,0,e.height-1)||!bound(source.mature,0,Number.MAX_SAFE_INTEGER)||
            !bound(source.stress,0,255)||typeof source.cause!=='string'||source.cause.length>32||
            !bound(source.wet,0,100)||!bound(source.burn,0,30)||!bound(source.fruit,0,180)||
            (source.watered!==undefined && typeof source.watered!=='boolean')||
            !Array.isArray(source.buds)||source.buds.length>60||!Array.isArray(source.cuts))bad();
        let previous=60;
        for(const row of source.buds){
          if(!Array.isArray(row)||row.length!==2||!bound(row[0],0,previous-1)||!bound(row[1],1,Number.MAX_SAFE_INTEGER))bad();
          previous=row[0];
        }
        if(!bound(countOf(source),1,Number.MAX_SAFE_INTEGER)||source.cuts.some(k=>!bound(k,0,1024*1024-1)))bad();
        if(source.art!==null && (!Array.isArray(source.art)||!source.art.length||source.art.length>cells.length||
          source.art.some(r=>!Array.isArray(r)||r.length!==4||!bound(r[0],-e.width,e.width)||!bound(r[1],-e.height,e.height)||
            ![5,8,18,38].includes(r[2])||!bound(r[3],0xff000000,0xffffffff))))bad();
        const p={...source,watered:source.watered===true,buds:source.buds.map(r=>r.slice()),art:source.art?.map(r=>r.slice())||null,cuts:new Set(source.cuts)};
        layer.groups.set(p.id,p);
        if(!p.art){
          const key=(p.y*e.width+p.x)*256+p.kind;layer.roots.set(key,p);
        }
      }
      // Build without touching the running world's light cache until the whole import succeeds.
      for(const r of data.films){
        if(!Array.isArray(r)||r.length!==2||!bound(r[0],0,cells.length-1)||!bound(r[1],1,100)||layer.films.has(r[0]))bad();
        layer.films.set(r[0],{id:8,oilResidue:r[1],temperature:20});
      }
      return layer;
    }
    adopt(legacy=false) {
      const e=this.e,w=e.width,n=e.cells.length;
      const tissue=i=>e.foliage.at(i)||{id:e.cells[i],color:e.colors[i],created:e.created[i],oilResidue:e.oilResidue[i],
        temperature:e.temperature[i],moisture:e.moisture[i],plantStress:e.plantStress[i],burning:e.burning[i]};
      const take=(i,keepFilm=true)=>{
        const cover=e.foliage.at(i),v=cover||tissue(i);
        if(keepFilm && v.oilResidue)this.films.set(i,{id:v.id,oilResidue:v.oilResidue,temperature:v.temperature??e.temperature[i]});
        if(cover)e.foliage.layers.delete(i);
        else{
          e.cells[i]=e.colors[i]=e.life[i]=e.created[i]=e.active[i]=0;
          for(const f of window.MatterPhysics.movingFields)e[f][i]=0;
          e.temperature[i]=20;e.moisture[i]=22;
        }
        return v;
      };
      if(legacy){
        const roots=new Map(),organs=[];
        for(let i=0;i<n;i++){
          const v=e.foliage.at(i), id=v?.id??e.cells[i], kind=v?.plantKind??e.plantKind[i],age=v?.growthAge??e.growthAge[i];
          if(crops.has(kind) && age>=16 && [5,8,18,43].includes(id))
            roots.set(i,{kind,age,stress:v?.plantStress??e.plantStress[i]});
          if(native.has(e.cells[i]) && (e.created[i]||kind))this.seeds.add(i);
        }
        for(let i=0;i<n && roots.size;i++){
          const v=tissue(i);if(!v.created || !(v.id===5||crops.has(v.id)))continue;
          const root=window.MatterBotany.describe(e,i)?.root;
          if(roots.has(root) && (v.id!==5||window.MatterBotany.isLivingWood(e,i)))organs.push(i);
        }
        for(const i of organs)take(i);
        for(const [i,r] of roots){
          const p=this.sprout(i,r.kind);p.stress=r.stress;
          if(r.age>=78){p.mature=1;p.buds=[];}else p.buds[0][0]=Math.floor(r.age*60/78);
        }
        e.seedBeds.clear();
      }
      if(!this.habitat)return;
      const pieces=[];
      for(const tree of this.nativeTrees){
        if(!tree.pixels.length)continue;
        const matches=(point,dy)=>{
          const i=point[0]+dy*w;if(i<0||i>=n)return false;
          const v=tissue(i);return !v.created && v.id===point[1] && v.color===point[2];
        };
        let offset=0;
        if(legacy){
          const samples=tree.pixels.filter((_,k)=>k%Math.max(1,Math.floor(tree.pixels.length/48))===0);
          let score=samples.filter(p=>matches(p,0)).length;
          if(score<samples.length)for(let d=1;d<e.height;d++)for(const dy of [-d,d]){
            const found=samples.filter(p=>matches(p,dy)).length;
            if(found>score){score=found;offset=dy;}
          }
        }
        const art=[];
        for(const point of tree.pixels)if(matches(point,offset)){
          const i=point[0]+offset*w, v=take(i,false);
          art.push([point[0]%w-tree.x,Math.floor(point[0]/w)-tree.y,v.id,v.color,v]);
        }
        if(art.length)pieces.push({x:tree.x,y:tree.y,kind:tree.kind,art});
      }
      // Turf belongs to the local bed in each column, even where the old lawn was several pixels thick.
      for(let x=0;x<w;x++)for(let y=e.height-1;y>=0;y--){
        const match=y=>{const v=tissue(y*w+x);return !v.created && [8,18,38].includes(v.id);};
        if(!match(y))continue;
        const bottom=y,art=[];let kind=8;
        while(y>=0 && match(y)){const v=take(y*w+x,false);if(v.id!==8)kind=v.id;art.push([0,y-bottom,v.id,v.color,v]);y--;}
        pieces.push({x,y:bottom,kind,art});y++;
      }
      for(const part of pieces){
        let y=Math.max(0,Math.min(e.height-1,part.y));
        // Resolve the root against volume after all living tissue has left that grid.
        const hard=at=>{const id=e.cells[at*w+part.x];return id && !water(id) && e.materialProperties[id].transport!=='gas';};
        while(y>0 && hard(y))y--;
        while(y<e.height-1 && !hard(y+1))y++;
        const p=this.create(part.x,y,part.kind,part.art.map(row=>row.slice(0,4)));p.mature=1;
        let wet=0;
        for(const [dx,dy,id,,v] of part.art){
          wet+=v.moisture||0;p.stress=Math.max(p.stress,v.plantStress||0);if(v.burning)p.burn=30;
          const i=this.position(p,dx,dy);
          if(i>=0 && v.oilResidue)this.films.set(i,{id,oilResidue:v.oilResidue,temperature:v.temperature});
        }
        p.wet=Math.round(wet/part.art.length);
      }
      this.index();
    }
  }
  window.MatterVegetation={Vegetation,ageOf,countOf};
})();
