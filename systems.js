/* The small worlds above the matter grid: circuits, wildlife and settlements. */
(() => {
  'use strict';
  if(typeof module!=='undefined' && module.exports){require('./respiration.js');require('./occupants.js');require('./aquatic.js');require('./electricity.js');}
  const list = rows => rows.map(([id,name,description]) => ({id,name,description}));
  const modes = list([
    ['sandbox','自由沙盒','自由绘制材料、搭建装置和观察野生动物。'],
    ['lab','反应实验室','亲手观察土壤、种子和水的连续反应。'],
    ['survival','资源生存','以 480 点物资培育生命。首次反应发现可补充 16 点物资。'],
    ['challenge','目标挑战','冶炼黑曜石、调水并完成热循环，逐项记录实绩。'],
    ['genesis','生态创世','建立有食物、传粉者和下一代的栖息地。'],
    ['civilization','文明演进','居民自寻食物、收集木料，并在聚落里建屋养育后代。']
  ]);
  const items = [
    ['generator','风力发电机','工程',32,'为 12 格内的节点或设备供电，也能给接触的铜、铁等导体充电。'],
    ['returnNode','回流端','工程',3,'把接触的导体接到参考电势，与发电机组成材料回路。用观察工具读取稳态电流和局部场强。'],
    ['wire','输电节点','工程',3,'在相距 12 格以内的节点间延长电路。'],
    ['pump','调水泵','工程',18,'通电后从左侧与下方 7 格内取水，将原液送到右侧出水口。'],
    ['heater','电热炉','工程',18,'通电后加热周围 5 格内的材料。'],
    ['grazer','林地鹿','生态',22,'感知并取食绿叶、花草和苔藓，有充足食物时繁衍。'],
    ['pollinator','斑纹蝶','生态',12,'飞向附近的花冠，以花蜜为食，传播花粉和种子。'],
    ['resident','拓荒居民','文明',30,'寻找食物与木料，建造住房后繁衍。']
  ].map(([id,name,group,cost,description])=>({id,name,group,cost,description}));
  items.push(window.MatterAquatic.item);
  const disasters = list([
    ['flood','洪水','在高空降下多轮密集雨带，水流将随真实地形汇集。'],
    ['cold','寒潮','使暴露水域逐步结冰，并在天空洒落冰雪。'],
    ['drought','干旱','蒸发水体表层，使草木凋落。']
  ]);
  const missions = [
    ['lab-soil','lab','堆肥还土','给堆肥浇水，亲自观察肥土生成。','soilcycle',1],
    ['lab-flower','lab','沃土开花','让种子落到肥土上，观察花朵形成。','bloom',1],
    ['lab-cycle','lab','收获下一代','为花朵浇水，观察花落成种。','reseed',1],
    ['survive-discover','survival','从发现获取补给','在物资限额内观察三项不同反应。','discoveries',3],
    ['survive-birth','survival','养活下一代','在本世界中迎来一次自然繁殖。','births',1],
    ['challenge-rock','challenge','骤冷造岩','让水与熔岩相遇，生成黑曜石。','quench',1],
    ['challenge-pump','challenge','水利工程','让已接电的水泵实际转移十格水。','pumped',10],
    ['challenge-heat','challenge','热交换','让已接电的热炉改变八格材料。','heated',8],
    ['genesis-forage','genesis','林间食物网','让生物从环境中自行取食十二次。','fed',12],
    ['genesis-pollen','genesis','迁徙的花粉','让斑纹蝶传播三粒种子。','pollinated',3],
    ['genesis-birth','genesis','新一代','让两只新生动物继承亲代性状。','births',2],
    ['civ-timber','civilization','储备木材','让居民在世界中采得四块木料。','harvested',4],
    ['civ-home','civilization','第一座小屋','居民会用四块公用木料建造住房。','homesBuilt',1],
    ['civ-grow','civilization','聚落延续','让聚落中诞生一名新居民。','residentBirths',1]
  ].map(([id,mode,name,description,metric,target])=>({id,mode,name,description,metric,target}));
  const inventory=new Map(items.map(i=>[i.id,i]));
  const species=new Set(['grazer','pollinator','resident','fish']);
  const deviceTypes=new Set(['wire','pump','generator','heater','returnNode']);
  const causes=['heat','cold','air','salt','oil','buried'];
  const ecologyCounters=causes.map(cause=>cause+'Deaths');
  const flags=['pumped','heated','fed','pollinated','births','harvested','homesBuilt','residentBirths','deaths',...ecologyCounters];
  const healthy=()=>({health:100,breath:90,chill:0,oilStress:0,oilExposure:0,burialDepth:0,burialLoad:0,airAccess:'open',condition:'normal',hurtTicks:0});
  const foods=new Set([7,8,18,38,39]);
  const nectar=new Set([38]);
  const water=new Set([2,35,36]);
  const ground=new Set([1,3,4,8,10,15,17,18,22,23,25,27,28,37,41,50,51,52]);
  const wood=new Set([5,40]);
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  // A silhouette can extend several cells past its anchor. Only unobstructed
  // contact contributes to heat, oil and breathing. The contacted wall cell
  // itself is reachable; material on its far side is not. Grid-center ray
  // traversal also closes a diagonal crack between two touching solid corners.
  function contactBlock(e,x,y){
    const id=e.cells[y*e.width+x];
    return !!id && (e.materialProperties[id].transport==='cohesive' || e.support.looseMinerals.has(id)) &&
      !window.MatterFoliage.isLeaf(id);
  }
  function clearContactRay(e,x,y,dx,dy){
    if(Math.abs(dx)+Math.abs(dy)<=1)return true;
    const sx=Math.sign(dx),sy=Math.sign(dy),nx=Math.abs(dx),ny=Math.abs(dy);
    let ix=0,iy=0;
    while(ix<nx||iy<ny){
      const tX=(2*ix+1)*ny,tY=(2*iy+1)*nx;
      if(tX===tY){
        if(contactBlock(e,x+sx,y)&&contactBlock(e,x,y+sy))return false;
        x+=sx;y+=sy;ix++;iy++;
      }else if(tX<tY){x+=sx;ix++;}
      else{y+=sy;iy++;}
      if(ix===nx&&iy===ny)return true;
      if(contactBlock(e,x,y))return false;
    }
    return true;
  }
  function contactVisible(e,x,y,dx,dy){
    if(clearContactRay(e,x,y,dx,dy))return true;
    const xx=x+dx,yy=y+dy;
    if(!contactBlock(e,xx,yy))return false;
    // A tall body pressed along a wall can touch its exposed near face high
    // above the anchor; the other side of the wall is still occluded.
    const sx=Math.sign(dx),sy=Math.sign(dy);
    if(sx&&!contactBlock(e,xx-sx,yy)&&clearContactRay(e,x,y,dx-sx,dy))return true;
    return !!sy&&!contactBlock(e,xx,yy-sy)&&clearContactRay(e,x,y,dx,dy-sy);
  }
  const safeInt=(x,a=0,b=0xffffffff)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
  const copy = object => JSON.parse(JSON.stringify(object));
  const ok=(message,changed=0)=>({ok:true,message,changed});
  const fail=message=>({ok:false,message,changed:0});
  const networkRange=12, maxAgents=96, maxDevices=256, maxHomes=40;
  class Session {
    constructor(engine,mode='sandbox',seed=512,{initialize=true}={}) {
      if(!modes.some(m=>m.id===mode)||!safeInt(seed))throw new Error('无效的玩法或世界种子');
      this.engine=engine; this.width=engine.width; this.height=engine.height;
      this.mode=mode; this.seed=seed; this.randomState=(seed^0x316fb32d)>>>0;
      this.tick=0; this.nextId=1; this.budget=mode==='survival'?480:null;
      this.agents=[]; this.devices=[]; this.homes=[]; this.links=[]; this.nectarSites=new Map(); this.stock=0;
      this.materialPower=new Set();
      this.counters=Object.fromEntries(flags.map(k=>[k,0]));
      this.seen=new Set(); this.completed=new Set(); this.event=null;
      this.respiration=new window.MatterRespiration.Respiration(engine);
      this.occupants=new window.MatterOccupants.Occupants(this,(o,tick)=>species.has(o.type)?animalPose(o,tick):silhouette(sprites[o.type||'home'],1,false));
      engine.collectLoads=()=>this.occupants.prepare();
      if(initialize)this.seedSettlement();
    }
    random() {
      this.randomState=(Math.imul(this.randomState,1664525)+1013904223)>>>0;
      return this.randomState/4294967296;
    }
    inside(x,y){return x>=0&&y>=0&&x<this.width&&y<this.height;}
    read(x,y){return this.inside(x,y)?this.engine.cells[y*this.width+x]:0;}
    write(x,y,id){if(!this.inside(x,y)||this.read(x,y)===id)return false;this.engine.write(y*this.width+x,id);return true;}
    free(x,y){return this.inside(x,y)&&this.read(x,y)===0;}
    seedSettlement() {
      if(!['sandbox','genesis','survival','civilization'].includes(this.mode))return;
      if(!this.engine.cells.some(id=>ground.has(id)))return;
      // Prefer open banks at ground level. A conifer canopy is habitat, not a launch pad.
      const bank=(fraction)=>{
        const base=Math.floor(this.width*fraction);
        let best=null, score=Infinity;
        for(let delta=-22;delta<=22;delta++){
          const x=clamp(base+delta,0,this.width-1);
          for(let y=5;y<this.height;y++) {
            if(!ground.has(this.read(x,y))||!this.free(x,y-1)||!this.free(x,y-3))continue;
            let earth=false;for(let dy=0;dy<9;dy++)if([1,3,4,22,37].includes(this.read(x,y+dy)))earth=true;
            if(!earth)continue;
            const rank=Math.abs(delta)+Math.max(0,y-this.height*.78)+(this.engine.skyLight[(y-1)*this.width+x]<22?65:0);
            if(rank<score){score=rank;best=[x,y-1];}break;
          }
        }
        return best;
      };
      const islands=this.engine.supportAnchors.length>0;
      const [grazing,flowers]=this.engine.nursery ? [.86,.37] : islands ? [.075,.935] : [.27,.76];
      const left=bank(grazing),right=bank(flowers);
      if(!left&&!right)return;
      const [x,y]=left||right,[u,v]=right||left;
      this.spawn('grazer',x,y);
      const nx=clamp(x+(x+17<this.width?17:-17),0,this.width-1);
      this.spawn('grazer',nx,this.stand(nx,y));
      this.spawn('pollinator',u,Math.max(0,v-5));
      if(this.mode==='genesis'||this.mode==='civilization'){
        let blossoms=0,lastPlant=null;
        // Seed a small, sunlit bank meadow with a hydrated bed for each flower.
        for(let spread=0;spread<=20&&blossoms<7;spread+=2){
          for(const gx of spread?[u+spread,u-spread]:[u]){
            if(gx<0 || gx>=this.width || blossoms>=7)continue;
            for(let gy=Math.max(2,v-14);gy<Math.min(this.height-3,v+20);gy++){
              if(!this.free(gx,gy)||!this.free(gx,gy-1))continue;
              const i=gy*this.width+gx,soil=this.read(gx,gy+1);
              if(![3,4,8,18,22,37].includes(soil)||this.engine.light[i]<30)continue;
              if(![1,3,4,8,18,22,37].includes(this.read(gx,gy+2)))continue;
              this.write(gx,gy+1,37);
              this.engine.moisture[i+this.width]=74;
              if(this.engine.vegetation.habitat){
                const plant=this.engine.vegetation.sprout(i,38);plant.mature=1;plant.buds=[];
                this.engine.vegetation.index();
              } else this.write(gx,gy,38);
              lastPlant=[gx,gy];blossoms++;break;
            }
          }
        }
        const [px,py]=lastPlant||[u,v];
        this.spawn('pollinator',px,Math.max(0,py-3));
      }
      if(this.mode==='civilization'){
        for(let k=0;k<3;k++)this.spawn('resident',clamp(x+k*2,0,this.width-1),y);
      }
    }
    stand(x,y){
      y=clamp(y,0,this.height-1);
      while(y>0&&!this.free(x,y))y--;
      while(y<this.height-1&&this.free(x,y+1))y++;
      return y;
    }
    spawn(type,x,y,parents) {
      const genes=parents?{}:{sight:10+Math.floor(this.random()*7),agility:2+Math.floor(this.random()*4),tint:Math.floor(this.random()*5)};
      if(parents)for(const [key,lo,hi] of [['sight',8,22],['agility',1,7],['tint',0,5]]){
        const inherited=parents[this.random()<.5?0:1].genes[key];
        genes[key]=clamp(inherited+(this.random()<.22?(this.random()<.5?-1:1):0),lo,hi);
      }
      const a={id:this.nextId++,type,x,y,genes,age:0,energy:parents?65:70+Math.floor(this.random()*12),
        cooldown:parents?90:12+Math.floor(this.random()*18),heading:this.random()<.5?-1:1,generation:parents?1+Math.max(parents[0].generation,parents[1].generation):0};
      Object.assign(a,healthy());
      if(type==='fish')Object.assign(a,window.MatterAquatic.spawn(this.read(x,y)));
      this.agents.push(a); return a;
    }
    canPaint(id,tool='brush'){return this.budget===null||!['brush','sow','scatter'].includes(tool)||id===0||this.budget>0;}
    charge(count){if(this.budget!==null)this.budget=Math.max(0,this.budget-count);}
    paint(x,y,radius,id,tool='brush'){
      if(!this.canPaint(id,tool))return fail('物资已用尽，观察新反应可获得补给');
      const paid=this.budget!==null&&['brush','sow','scatter'].includes(tool)&&id!==0;
      const changed=this.engine.paint(x,y,radius,id,tool,paid?this.budget:Infinity)||0;
      if(!changed && this.engine.paintBlocked)return fail(this.engine.paintBlocked);
      if(paid)this.charge(changed);
      return ok('',changed);
    }
    place(type,x,y){
      x=Math.round(x);y=Math.round(y);
      const item=inventory.get(type);
      if(!item||!this.inside(x,y))return fail('请在画布内放置');
      if(this.budget!==null&&this.budget<item.cost)return fail('物资不足，观察新反应可获得补给');
      if(species.has(type)){
        if(this.agents.length>=maxAgents)return fail('世界生物数量已达上限');
        const phase=this.engine.materialProperties[this.read(x,y)].transport;
        if(type==='fish'?!window.MatterAquatic.canPlace(this.engine,x,y):phase!=='gas'&&phase!=='liquid')
          return fail(type==='fish'?'请将鱼放在水中或池面上方':'请将生物放在空气或液体里');
        this.spawn(type,x,y);
      }else{
        if(this.devices.length>=maxDevices)return fail('装置数量已达上限');
        if(this.devices.some(d=>Math.abs(x-d.x)<=1&&Math.abs(y-d.y)<=1))return fail('这里已有装置');
        this.devices.push({id:this.nextId++,type,x,y,powered:false});
        this.connect();
      }
      this.charge(item.cost);return ok('已放置'+item.name);
    }
    remove(x,y){
      const body=this.creatureAt(x,y);
      if(body){this.agents.splice(this.agents.indexOf(body),1);return true;}
      const all=[...this.devices,...this.agents,...this.homes].map(o=>[o,(x-o.x)**2+(y-o.y)**2]).filter(([,d])=>d<=16).sort((a,b)=>a[1]-b[1]);
      if(!all.length)return false;
      const obj=all[0][0];
      for(const group of [this.devices,this.agents,this.homes]){
        const i=group.indexOf(obj);if(i>=0)group.splice(i,1);
      }
      this.connect();return true;
    }
    connect(){
      this.links=[];
      for(let i=0;i<this.devices.length;i++)for(let j=0;j<i;j++){
        const d=this.devices[i],b=this.devices[j];
        if((d.type==='wire'||d.type==='generator'||b.type==='wire'||b.type==='generator')&&Math.hypot(d.x-b.x,d.y-b.y)<=networkRange)this.links.push([d,b]);
      }
      for(const d of this.devices)d.powered=d.type==='generator';
      const queue=this.devices.filter(d=>d.powered);
      for(let i=0;i<queue.length;i++)for(const d of this.devices){
        if(d.powered||Math.hypot(queue[i].x-d.x,queue[i].y-d.y)>networkRange)continue;
        d.powered=true;if(d.type==='wire')queue.push(d);
      }
      this.refreshMaterialPower();
    }
    nearest(x,y,range,accept) {
      let best=null,closest=range*range+1;
      for(let yy=Math.max(0,y-range);yy<=Math.min(this.height-1,y+range);yy++){
        for(let xx=Math.max(0,x-range);xx<=Math.min(this.width-1,x+range);xx++){
          const d=(x-xx)**2+(y-yy)**2;
          if(d>=closest||!accept(this.read(xx,yy),xx,yy))continue;
          closest=d;best=[xx,yy];
        }
      }
      return best;
    }
    hasPower(device){
      return device.powered||this.materialPower.has(device.id);
    }
    refreshMaterialPower(){
      this.materialPower.clear();
      if(!this.devices.some(d=>d.type==='returnNode')||!this.devices.some(d=>d.type==='generator'))return;
      const cache=new Map();
      for(const d of this.devices){
        if(d.powered||(d.type!=='pump'&&d.type!=='heater'))continue;
        const reading=window.MatterElectric.measure(this.engine,this.devices,d.x,d.y,cache);
        if(reading.closed && reading.current>.01 && reading.potential>.1)this.materialPower.add(d.id);
      }
    }
    powerDevices(){
      this.refreshMaterialPower();
      for(const d of this.devices){
        if(!this.hasPower(d))continue;
        if(d.type==='generator' || d.type==='wire'){
          const at=d.y*this.width+d.x;
          for(const i of [at, ...[0,1,2,3].map(dir=>this.engine.neighbor(at,dir))]){
            if(i>=0)window.MatterPhysics.energize(this.engine,i);
          }
        }else if(d.type==='pump'){
          const src=this.nearest(d.x,d.y,7,(id,x)=>x<=d.x&&window.MatterSim.isAqueousWater(id));
          if(!src)continue;
          const out=[[4,-2],[4,-1],[5,-2],[5,-1],[4,0]].map(([x,y])=>[d.x+x,d.y+y]).find(([x,y])=>this.free(x,y));
          if(out){this.engine.swap(src[1]*this.width+src[0],out[1]*this.width+out[0]);this.engine.hasWork=true;this.counters.pumped++;}
        }else if(d.type==='heater'){
          for(let y=Math.max(0,d.y-5);y<=Math.min(this.height-1,d.y+5);y++)
            for(let x=Math.max(0,d.x-5);x<=Math.min(this.width-1,d.x+5);x++){
              const before=this.read(x,y);
              if(!before||(x-d.x)**2+(y-d.y)**2>25)continue;
              this.engine.thermal(y*this.width+x,true);
              if(before!==this.read(x,y))this.counters.heated++;
            }
        }
      }
      for(const terminal of this.devices){
        if(terminal.type!=='returnNode')continue;
        const e=this.engine,k=terminal.y*this.width+terminal.x;
        const contacts=e.materialProperties[e.cells[k]].conductivity?[k]:[0,1,2,3].map(d=>e.neighbor(k,d));
        for(const i of contacts)if(i>=0 && e.materialProperties[e.cells[i]].conductivity)e.charge[i]=0;
      }
    }
    headFits(a,x,y,heading) {
      const pose=animalPose({...a,heading},this.tick);
      return pose.some(([dx,dy,key])=>{
        if(key!=='e'||x+dx<0||x+dx>=this.width||y+dy>=this.height)return false;
        if(y+dy<0)return true;
        const id=this.read(x+dx,y+dy),phase=this.engine.materialProperties[id].transport;
        return phase==='gas'||phase==='liquid'||window.MatterFoliage.isLeaf(id);
      });
    }
    turn(a) {
      if(this.headFits(a,a.x,a.y,-a.heading))a.heading*=-1;
    }
    moveLand(a,dx) {
      let x=a.x+dx;
      if(!dx||x<0||x>=this.width){this.turn(a);return;}
      for(let rise=0;rise<=2;rise++){
        const y=a.y-rise;
        if(!this.inside(x,y))continue;
        const phase=this.engine.materialProperties[this.read(x,y)].transport;
        if(phase!=='gas'&&phase!=='liquid')continue;
        const footing=this.read(x,y+1);
        if(a.condition==='normal' && !water.has(this.read(a.x,a.y)) && water.has(footing) &&
            water.has(this.read(x,y+2)) && water.has(this.read(x,y+3)))continue;
        if(rise && this.engine.materialProperties[footing].transport!=='cohesive' &&
           !this.engine.support.isLooseDeposit(footing))continue;
        if(!this.headFits(a,x,y,dx))continue;
        a.x=x;a.y=y;a.heading=dx;return;
      }
      this.turn(a);
    }
    moveAir(a,tx,ty) {
      const dx=Math.sign(tx-a.x),dy=Math.sign(ty-a.y);
      for(const [cx,cy] of [[dx,dy],[dx,0],[0,dy]]){
        if((cx||cy)&&this.free(a.x+cx,a.y+cy)&&this.headFits(a,a.x+cx,a.y+cy,cx||a.heading)){a.x+=cx;a.y+=cy;if(cx)a.heading=cx;return;}
      }
      this.turn(a);
    }
    openFlight(x,y) {
      if (!this.inside(x,y)) return false;
      const id = this.read(x,y);
      return !id || this.engine.materialProperties[id].transport === 'gas' || window.MatterFoliage.isLeaf(id);
    }
    flowerInReach(a,x,y) {
      if (this.engine.materialProperties[this.read(x,y)].transport === 'liquid') return false;
      const dx = x-a.x, dy = y-a.y, length = Math.max(Math.abs(dx),Math.abs(dy));
      let lastX = a.x, lastY = a.y;
      for (let k=1; k<=length; k++) {
        const cx = a.x+Math.round(dx*k/length), cy = a.y+Math.round(dy*k/length);
        if (cx!==lastX && cy!==lastY && !this.openFlight(cx,lastY) && !this.openFlight(lastX,cy)) return false;
        if (k<length && !this.openFlight(cx,cy)) return false;
        lastX=cx; lastY=cy;
      }
      return true;
    }
    meadowHeight(a,x) {
      for (let y=Math.max(0,a.y-3); y<Math.min(this.height,a.y+a.genes.sight*2); y++) {
        const id = this.read(x,y);
        if (id && this.engine.materialProperties[id].transport !== 'gas') return Math.max(0,y-4);
      }
      return Math.min(this.height-1, a.y+2);
    }
    food(a){
      const diet=a.type==='pollinator'?nectar:foods;
      return this.nearest(a.x,a.y,a.genes.sight,(id,x,y)=>{
        const i=x+y*this.width;
        const tissue=this.engine.vegetation.organ[i];
        return diet.has(((!id||water.has(id)) && tissue)||this.engine.foliage.plantAt(i)||id)&&(a.type==='pollinator'?
          !this.nectarSites.has(window.MatterBotany.flowerSite(this.engine,i)) && this.flowerInReach(a,x,y):y>=a.y-5&&y<=a.y+2);
      });
    }
    feed(a,pos) {
      const [x,y]=pos;
      if(a.type==='pollinator'){
        this.nectarSites.set(window.MatterBotany.flowerSite(this.engine,x+y*this.width),this.tick+96);
        if(this.engine.rules.growth>0){
          const air=this.nearest(x,y,2,id=>!id);
          if(air && this.engine.vegetation.grain(air[1]*this.width+air[0],7))this.counters.pollinated++;
        }
      }else if(!this.engine.vegetation.erase(x+y*this.width) && !this.engine.foliage.consume(x+y*this.width))this.write(x,y,0);
      a.energy=Math.min(140,a.energy+23);this.counters.fed++;
    }
    build(a){
      if(this.stock<4||this.homes.length>=maxHomes)return;
      if(this.homes.length&&this.agents.filter(b=>b.type==='resident').length<this.homes.length*3)return;
      const pos=this.nearest(a.x,a.y,14,(id,x,y)=>!id&&y>=6&&this.inside(x-4,y)&&this.inside(x+4,y)&&ground.has(this.read(x,y+1))&&!this.homes.some(h=>Math.hypot(h.x-x,h.y-y)<9));
      if(!pos)return;
      this.stock-=4;this.homes.push({id:this.nextId++,x:pos[0],y:pos[1]});this.counters.homesBuilt++;
    }
    moveAgent(a){
      const growth=this.engine.rules.growth;
      if(a.cooldown>0)a.cooldown=Math.max(0,a.cooldown-growth);
      a.age++;
      a.energy-=a.age%3===0?1:0;
      if(a.energy<=0||a.age>1500+a.genes.agility*130){this.retire(a);return;}

      if(a.condition==='buried')return; // A trapped animal cannot eat or mate through the overburden.
      if(a.condition!=='normal' && this.seekRefuge(a))return;
      const builder=a.type==='resident';
      let target=null, intent='';
      if(a.energy<(builder?90:114)){target=this.food(a);intent='eat';}
      if(!target&&builder){
        target=this.nearest(a.x,a.y,a.genes.sight,(id,x,y)=>(wood.has(id)||(!id&&this.engine.vegetation.organ[y*this.width+x]===5))&&y>=a.y-5&&y<=a.y+2);intent='wood';this.build(a);
      }
      if(growth>0&&(!builder||this.homes.length)&&!a.cooldown&&a.energy>=95&&this.agents.length<maxAgents){
        const partner=this.agents.find(o=>o!==a&&o.type===a.type&&o.energy>=80&&!o.cooldown&&Math.hypot(o.x-a.x,o.y-a.y)<=a.genes.sight*2);
        if(partner){target=[partner.x,partner.y];intent='mate';}
      }
      // Land agents are anchored at their feet. Food and timber above their shoulders
      // are within reach when they stand beside them, even with identical x coordinates.
      const reached=target&&(a.type==='pollinator'?Math.hypot(a.x-target[0],a.y-target[1])<=2.5:Math.abs(a.x-target[0])<=2);
      if(reached){
        if(intent==='eat')this.feed(a,target);
        else if(intent==='wood'&&(this.read(...target)?this.write(...target,0):this.engine.vegetation.harvestWood(target[1]*this.width+target[0]))){this.stock++;this.counters.harvested++;this.build(a);}
      }else if(a.type==='pollinator'){
        if(!target && this.random()<.10)this.turn(a);
        const tx=target?target[0]:a.x+a.heading;
        const ty=target?target[1]:a.y+Math.sign(this.meadowHeight(a,clamp(tx,0,this.width-1))-a.y)+(Math.floor(this.random()*3)-1);
        this.moveAir(a,tx,ty);
      }else{
        if(!target && this.random()<.10)this.turn(a);
        this.moveLand(a,target?Math.sign(target[0]-a.x):a.heading);
      }
      if(!growth||a.cooldown||a.energy<90||a.health<65||a.breath<80||a.condition!=='normal'||this.agents.length>=maxAgents)return;
      if(builder&&(!this.homes.length||this.agents.filter(o=>o.type==='resident').length>=this.homes.length*4))return;
      const mate=this.agents.find(o=>o!==a&&o.type===a.type&&!o.cooldown&&o.energy>=80&&Math.hypot(o.x-a.x,o.y-a.y)<=a.genes.sight);
      if(!mate)return;
      this.spawn(a.type,a.x,a.y,[a,mate]);a.energy-=25;mate.energy-=20;
      a.cooldown=mate.cooldown=80;this.counters.births++;if(builder)this.counters.residentBirths++;
    }
    retire(a,cause){
      const idx=this.agents.indexOf(a);if(idx<0)return;
      this.agents.splice(idx,1);this.counters.deaths++;
      if(cause){
        this.counters[cause+'Deaths']++;
        this.lastLoss={id:a.id,type:a.type,cause,tick:this.tick};
      }
      const pos=this.nearest(a.x,a.y,3,id=>id===0);
      if(pos)this.write(...pos,cause==='heat'?16:41);
    }
    runDisaster(id){
      const d=disasters.find(item=>item.id===id);
      if(!d)return fail('未知的环境事件');
      this.event={id,remaining:18};this.weatherPulse();
      return ok(d.name+'已开始');
    }
    weatherPulse(){
      const e=this.event;if(!e)return;
      const columns=Math.max(4,Math.ceil(this.width/12));
      for(let i=0;i<columns;i++){
        const x=Math.floor(this.random()*this.width);
        if(e.id==='flood'||e.id==='cold'){
          const y=Math.floor(this.random()*Math.min(8,this.height));
          if(this.free(x,y))this.write(x,y,e.id==='cold'?17:2);
          if(e.id==='flood')continue;
        }
        for(let y=0;y<this.height;y++){
          const id=this.read(x,y);
          if(water.has(id)){this.write(x,y,e.id==='cold'?10:12);break;}
          if(e.id==='drought'&&[8,18,38].includes(id)){this.write(x,y,40);break;}
          if(ground.has(id)&&![8,17,18].includes(id))break;
        }
      }
      if(--e.remaining===0)this.event=null;
    }
    observe(id){
      if(typeof id!=='string'||!window.MatterSim.recipes.some(r=>r.id===id)||this.seen.has(id))return false;
      this.seen.add(id);if(this.budget!==null)this.budget+=16;this.settle();return true;
    }
    creatureAt(x,y){
      for(const a of [...this.agents].sort((a,b)=>b.y-a.y||b.id-a.id)){
        const pixels=animalPose(a,this.tick);
        if(pixels.some(([dx,dy])=>a.x+dx===x && a.y+dy===y))return a;
      }
      return null;
    }
    environment(a,tick){
      const e=this.engine,pixels=animalPose(a,tick);
      // Land actors are positioned at their soles. An open head and back
      // can protrude above a low foot guard, so their upper-body contacts
      // originate on the same side of the wall at chest/head height.
      // Fish already use a mid-body anchor and need no second reference.
      const upperOffset=a.type==='grazer'?(a.generation>0&&a.age<75?4:8):a.type==='resident'?4:0;
      const upperY=a.y-upperOffset,upperOpen=upperOffset>0&&upperY>=0&&!contactBlock(e,a.x,upperY);
      let peak=0,sum=0,cold=0,eyes=0,blocked=0,oil=0,oilPeak=0;
      for(const [dx,dy,key] of pixels){
        const x=a.x+dx,y=a.y+dy;
        if(!this.inside(x,y))continue;
        const i=y*this.width+x,id=e.cells[i],kind=e.materialProperties[id].transport;
        const t=e.temperature[i];
        const film=e.oilResidue[i]||0,coating=e.foliage.layers.size?e.foliage.at(i)?.oilResidue||0:0;
        const contact=Math.max(film,coating);
        const j=i+this.width;
        const soleHazard=dy===0 && j<e.cells.length && e.cells[j] &&
          (e.oilResidue[j] || e.temperature[j]>65 || e.temperature[j]<0);
        if((contact || t>55 || t<2 || key==='e' || soleHazard) && !contactVisible(e,a.x,a.y,dx,dy)){
          if(!upperOpen || -dy<upperOffset/2 || !contactVisible(e,a.x,upperY,dx,dy+upperOffset))continue;
        }
        oil+=contact;oilPeak=Math.max(oilPeak,contact);
        // Contact with liquid or hot solid transfers more heat than the same air temperature.
        const heat=Math.max(0,t-55)*(kind==='gas'?.30:1);
        peak=Math.max(peak,heat);sum+=heat;
        cold+=Math.max(0,2-t)*(kind==='gas'?.55:1);
        if(key==='e'){
          eyes++;
          if(kind==='liquid' || id===20 || id===12 || kind==='cohesive'&&!e.materialProperties[id].porosity)blocked++;
        }
        // The pixel underneath a visible sole can heat an animal standing on it.
        if(dy===0 && y+1<this.height){
          const j=i+this.width;
          if(e.cells[j]){
            const footOil=e.oilResidue[j]||0;oil+=footOil*.5;oilPeak=Math.max(oilPeak,footOil*.6);
            const sole=Math.max(0,e.temperature[j]-65)*.50;
            peak=Math.max(peak,sole);sum+=sole;
            cold+=Math.max(0,-e.temperature[j])*.45;
          }
        }
      }
      return {oil:Math.min(100,Math.round(oilPeak*.24+oil/pixels.length)),heat:Math.floor(peak*.013+sum/pixels.length*.080),cold:cold/pixels.length,submerged:eyes>0&&blocked===eyes};
    }
    seekRefuge(a){
      const measure=sample=>a.condition==='air' ? Number(sample.submerged) :
        a.condition==='cold' ? sample.cold : a.condition==='oil' ? sample.oil : sample.heat;
      let best=measure(this.environment(a,this.tick)),target=null;
      const swim=this.engine.materialProperties[this.read(a.x,a.y)].transport==='liquid';
      const directions=[[a.heading,0],[-a.heading,0]];
      if(a.type==='pollinator'&&!swim)directions.unshift([0,-1]);
      for(const [dx,dy] of directions){
        const x=a.x+dx,y=a.y+dy;
        if(!this.inside(x,y))continue;
        const phase=this.engine.materialProperties[this.read(x,y)].transport;
        if(phase!=='liquid'&&phase!=='gas')continue;
        if(!this.headFits(a,x,y,dx||a.heading))continue;
        const level=measure(this.environment({...a,x,y,heading:dx||a.heading},this.tick));
        if(level<best){target=[x,y,dx];best=level;}
      }
      if(!target)return false;
      a.x=target[0];a.y=target[1];if(target[2])a.heading=target[2];return true;
    }
    advance(){
      // A pour can cross the entire silhouette between two displayed frames.
      // Sample both ends of the physics step and charge the larger exposure once.
      const before=this.agents.map(a=>this.environment(a,this.tick));
      this.engine.step();
      this.step(before);
    }
    oilDamage(a,dose){
      a.oilExposure=clamp(Math.round(dose),0,100);
      const limit=a.type==='fish'?15:18;
      const increase=dose>65?3:dose>35?2:this.tick%2;
      a.oilStress=clamp((a.oilStress||0)+(dose>limit?increase:dose<8?-2:-1),0,100);
      return a.oilStress>=70 && this.tick%2===0?2:0;
    }
    survive(a,before,priorTick){
      const now=this.environment(a,priorTick);
      const heat=Math.max(now.heat,before?.heat||0);
      const cold=Math.max(now.cold,before?.cold||0);
      const air=this.respiration.sample(a,animalPose(a,priorTick),true);
      a.burialDepth=air.depth;a.burialLoad=Math.round(air.load);a.airAccess=air.access;
      const submerged=air.access==='submerged' && (before?.submerged??true);
      const suffocating=submerged || air.covered || air.access==='stale';
      const compression=air.covered && air.load>=90 && this.tick%3===0?2:0;
      const oil=this.oilDamage(a,Math.max(now.oil,before?.oil||0));
      const coldLoad=cold>(a.type==='pollinator'?2:5);
      a.chill=clamp(a.chill+(coldLoad?Math.min(7,Math.ceil(cold/10)):-3),0,90);
      a.breath=clamp(a.breath+(suffocating?(air.covered?-2:-1):4),0,90);
      a.condition=heat?'heat':air.covered?'buried':suffocating&&a.breath<80?'air':a.chill>=45?'cold':a.oilStress>=35?'oil':'normal';
      const damage=heat + oil + compression + (a.breath===0?3:0) + (a.chill>=60?2:0);
      a.hurtTicks=damage?8:Math.max(0,a.hurtTicks-1);
      a.health-=damage;
      if(a.health<=0){this.retire(a,heat?'heat':air.covered?'buried':!a.breath?'air':a.chill>=60?'cold':'oil');return false;}
      if(!damage && a.oilStress<20 && a.chill===0 && a.breath===90 && a.energy>=65 && this.tick%45===0)a.health=Math.min(100,a.health+1);
      return true;
    }
    step(before){
      this.tick++;
      before??=this.agents.map(a=>this.environment(a,this.tick-1));
      this.occupants.settle();
      this.respiration.begin();this.respiration.vent(this.tick);
      for(const [site,ripe] of this.nectarSites){
        // Keep a serializable absolute deadline while applying the live growth rate.
        const next=ripe+1-this.engine.rules.growth;
        if(next<=this.tick)this.nectarSites.delete(site);
        else if(next!==ripe)this.nectarSites.set(site,next);
      }
      if(this.tick%4===0)this.powerDevices();
      if(this.event&&this.tick%5===0)this.weatherPulse();
      const living=this.agents.slice();
      for(let i=0;i<living.length;i++){
        const a=living[i];
        if(a.type==='fish'){
          const now=this.environment(a,this.tick-1);
          const heat=Math.max(before[i]?.heat||0,now.heat);
          window.MatterAquatic.step(this,a,heat,Math.max(before[i]?.oil||0,now.oil));continue;
        }
        if(this.survive(a,before?.[i],this.tick-1) && (this.tick+a.id)%(9-a.genes.agility)===0)this.moveAgent(a);
      }
      this.settle();
    }
    value(metric){if(metric==='discoveries')return this.seen.size;return Object.hasOwn(this.counters,metric)?this.counters[metric]:Number(this.seen.has(metric));}
    settle(){
      for(const m of missions)if(m.mode===this.mode&&this.value(m.metric)>=m.target)this.completed.add(m.id);
    }
    progress(){return missions.filter(m=>m.mode===this.mode).map(m=>({...m,value:Math.min(m.target,this.value(m.metric)),complete:this.completed.has(m.id)}));}
    stats(){
      return {population:this.agents.length,grazers:this.agents.filter(a=>a.type==='grazer').length,pollinators:this.agents.filter(a=>a.type==='pollinator').length,residents:this.agents.filter(a=>a.type==='resident').length,powered:this.devices.filter(d=>(d.type==='heater'||d.type==='pump')&&this.hasPower(d)).length,devices:this.devices.length,homes:this.homes.length,births:this.counters.births,stock:this.stock,budget:this.budget,discoveries:this.seen.size,stage:this.completed.size};
    }
    snapshot(){
      return copy({version:4,airDebt:this.respiration.snapshot(),mode:this.mode,seed:this.seed,width:this.width,height:this.height,randomState:this.randomState,tick:this.tick,nextId:this.nextId,budget:this.budget,stock:this.stock,
        agents:this.agents,devices:this.devices,homes:this.homes,nectarSites:[...this.nectarSites],counters:this.counters,seen:[...this.seen],completed:[...this.completed],event:this.event});
    }
    restore(data){
      const bad=()=>{throw new Error('存档中的工程、生态或模式数据无效');};
      if(!data||![1,2,3,4].includes(data.version)||data.width!==this.width||data.height!==this.height||!modes.some(m=>m.id===data.mode)||!safeInt(data.seed)||!safeInt(data.tick)||!safeInt(data.randomState)||!safeInt(data.nextId,1)||!safeInt(data.stock))bad();
      if(data.mode==='survival'?!safeInt(data.budget):data.budget!==null)bad();
      if(!Array.isArray(data.agents)||data.agents.length>maxAgents||!Array.isArray(data.devices)||data.devices.length>maxDevices||!Array.isArray(data.homes)||data.homes.length>maxHomes)bad();
      if(data.version===1){
        data={...data,agents:data.agents.map(a=>({...a,...healthy()})),counters:{...data.counters,heatDeaths:0,coldDeaths:0,airDeaths:0,saltDeaths:0}};
      }
      if(data.version===2 && data.counters && data.counters.saltDeaths===undefined &&
         !data.agents.some(a=>a?.type==='fish'||a?.condition==='salt')){
        data={...data,counters:{...data.counters,saltDeaths:0}};
      }
      if(data.version<3){
        data={...data,agents:data.agents.map(a=>({...a,oilStress:0,oilExposure:0})),counters:{...data.counters,oilDeaths:0}};
      }
      if(data.version<4){
        data={...data,airDebt:[],agents:data.agents.map(a=>({...a,burialDepth:0,burialLoad:0,airAccess:'open'})),counters:{...data.counters,buriedDeaths:0}};
      }
      const ids=new Set();
      for(const o of [...data.agents,...data.devices,...data.homes]){
        if(!o||!safeInt(o.id,1,data.nextId-1)||ids.has(o.id)||!safeInt(o.x,0,this.width-1)||!safeInt(o.y,0,this.height-1))bad();
        ids.add(o.id);
      }
      for(const a of data.agents)if(!species.has(a.type)||!safeInt(a.energy,1,140)||!safeInt(a.cooldown,0,90)||!safeInt(a.age,0,3000)||!safeInt(a.generation)||![1,-1].includes(a.heading)||
        !a.genes||!safeInt(a.genes.sight,8,22)||!safeInt(a.genes.agility,1,7)||!safeInt(a.genes.tint,0,5))bad();
      for(const a of data.agents)if(!safeInt(a.burialDepth,0,32)||!safeInt(a.burialLoad,0,2048)||!['open','pocket','submerged','buried','stale','gills','stranded'].includes(a.airAccess))bad();
      for(const d of data.devices)if(!deviceTypes.has(d.type)||typeof d.powered!=='boolean')bad();
      if(!data.counters||flags.some(k=>!safeInt(data.counters[k])))bad();
      if(ecologyCounters.reduce((total,k)=>total+data.counters[k],0)>data.counters.deaths)bad();
      for(const a of data.agents)if(!safeInt(a.oilStress,0,100)||!safeInt(a.oilExposure,0,100)||!safeInt(a.health,1,100)||!safeInt(a.breath,0,90)||!safeInt(a.chill,0,90)||!safeInt(a.hurtTicks,0,8)||!['normal',...causes].includes(a.condition))bad();
      for(const a of data.agents)if(a.type==='fish'&&(!safeInt(a.saltStress,0,100)||!safeInt(a.salinity,0,100)))bad();
      if(!Array.isArray(data.nectarSites)||data.nectarSites.length>this.width*this.height||data.nectarSites.some(s=>!Array.isArray(s)||s.length!==2||!safeInt(s[0],0,this.width*this.height-1)||!safeInt(s[1],data.tick+1,data.tick+96))||new Set(data.nectarSites.map(s=>s[0])).size!==data.nectarSites.length)bad();
      const validIds=(items,allowed)=>Array.isArray(items)&&items.length<=allowed.length&&new Set(items).size===items.length&&items.every(id=>allowed.includes(id));
      if(!validIds(data.seen,window.MatterSim.recipes.map(r=>r.id))||!validIds(data.completed,missions.filter(m=>m.mode===data.mode).map(m=>m.id)))bad();
      const achieved=missions.filter(m=>m.mode===data.mode).filter(m=>{
        const v=m.metric==='discoveries'?data.seen.length:flags.includes(m.metric)?data.counters[m.metric]:Number(data.seen.includes(m.metric));
        return v>=m.target;
      });
      if(achieved.length!==data.completed.length||achieved.some(m=>!data.completed.includes(m.id)))bad();
      if(data.event!==null&&(!data.event||!disasters.some(d=>d.id===data.event.id)||!safeInt(data.event.remaining,1,18)))bad();
      const saved=copy(data);
      this.respiration.restore(saved.airDebt);
      for(const k of ['mode','seed','randomState','tick','nextId','budget','stock','agents','devices','homes','counters','event'])this[k]=saved[k];
      this.lastLoss=null;this.seen=new Set(saved.seen);this.completed=new Set(saved.completed);this.nectarSites=new Map(saved.nectarSites);this.connect();this.settle();return this;
    }
    draw(ctx){
      ctx.save();
      // Orthogonal cable runs are drawn a pixel wide and glow only on live circuits.
      for(const [d,b] of this.links){
          ctx.fillStyle=d.powered&&b.powered?'#dba575':'#565365';
          ctx.fillRect(Math.min(d.x,b.x),d.y,Math.abs(d.x-b.x)+1,1);ctx.fillRect(b.x,Math.min(d.y,b.y),1,Math.abs(d.y-b.y)+1);
      }
      const objects=[...this.homes,...this.devices,...this.agents].sort((a,b)=>a.y-b.y||a.id-b.id);
      for(const a of objects){
        if(!species.has(a.type)){
          stamp(ctx,a.x,a.y,sprites[a.type||'home'],this.engine);
          const mark=(x,y,color)=>{
            ctx.globalAlpha=opacity(this.engine,x,y,a.y);ctx.fillStyle=color;ctx.fillRect(x,y,1,1);ctx.globalAlpha=1;
          };
          if(a.type==='wire')mark(a.x,a.y-1,a.powered?'#ffcc76':'#556878');
          else if(this.hasPower(a))for(const dx of [1,2])mark(a.x+dx,a.y-2,this.tick%24<18?'#f8d882':'#90bc79');
          if(a.type==='generator'){
            const blades=[[[0,-3],[2,1],[-2,1]],[[2,-2],[1,2],[-2,0]],[[2,-1],[0,3],[-2,-1]],[[2,0],[-1,2],[-1,-2]]][Math.floor(this.tick/5)%4];
            for(const [x,y] of blades){mark(a.x+x,a.y-8+y,'#e2d7b5');mark(a.x+Math.round(x/2),a.y-8+Math.round(y/2),'#e2d7b5');}
          }
          continue;
        }
        const pixels=animalPose(a,this.tick);
        if(a.type==='fish')window.MatterAquatic.draw(ctx,a,this.tick,this.engine);
        else drawPixels(ctx,a.x,a.y,pixels,a.genes.tint,a.type,this.engine);
        if(a.hurtTicks && a.health<100){
          const top=a.y+pixels[0][1]-3;
          ctx.fillStyle='#443747';ctx.fillRect(a.x-4,top,9,2);
          ctx.fillStyle=a.condition==='cold'?'#a1d5ef':'#f9886b';
          ctx.fillRect(a.x-4,top,Math.max(1,Math.ceil(9*a.health/100)),1);
        }
      }
      ctx.restore();
    }
  }
  const palette={o:'#433b43',e:'#372e35',b:'#926448',c:'#be8b59',s:'#dfb678',i:'#fff0c5',h:'#6b4e42',t:'#c68a51',p:'#dbc9aa',
    v:'#77668f',d:'#536270',m:'#819299',l:'#bbc6b6',g:'#689979',k:'#335d60',a:'#e5ad56',f:'#ba7048',r:'#855459',u:'#64b7c1',n:'#384452',w:'#eadbbb'};
  const sprites={
    grazer:['..........p.p.','..........pp..','.........bcb..','.........sces.','........cc.cis','..s.....cc....','.ccsicsccc....','.bcciicbch....','..cccccbb.....','..hbbhhh......','..h..h.h......','..o..o.o......'],
    fawn:['......c..','.....cee.','....cc.ci','csiscc...','bcccb....','.h.hh....','.o..o....'],
    pollinator:['fa...fa','aff.faa','.siisf.','..eoe..','..a.a..'],
    wings:['..f.f..','.fafaf.','..ses..','...e...'],
    resident:['..hhh..','.bssh..','..se...','.vvv...','svvvbs.','..dd...','.o.o...'],
    generator:['..d..','..l..','..m..','..m..','..l..','.dld.','.mdm.','ddnnd'],
    returnNode:['..l..','..m..','ggmgg','.ggg.','..g..'],
    wire:['.l.','dmd','.n.'],
    pump:['.lll....','dmmd..mm','duud..m.','dmmdddd.','.n..nn..'],
    heater:['.d...d.','.laaal.','dmafamd','dmmmmd.','.n..n..'],
    home:['.....f.....','....faf....','...tftfr...','..tftftfr..','.tftftftfr.','ffrfrfrfrfr','.cscscscc.','.ccudccoc.','.cclccchc.','.ccccchhc.','..h..hhhh.']
  };
  const coats=['#b68553','#c18b59','#ac7954','#c49268','#bf9068','#a37655'];
  const wings=['#efa858','#daa46a','#dc947c','#eaba61','#d48ab0','#b79dd4'];
  const poseCache=new WeakMap();
  function silhouette(rows,face,stride){
    let variants=poseCache.get(rows);
    if(!variants){variants=[];poseCache.set(rows,variants);}
    const index=(face<0?2:0)+(stride?1:0);
    if(variants[index])return variants[index];
    const pixels=[],w=rows[0].length;
    for(let r=0;r<rows.length;r++)for(let c=0;c<rows[r].length;c++){
      const key=rows[r][c];if(key==='.')continue;
      let dx=face<0?w-1-c:c;
      if(stride&&r===rows.length-1)dx+=(c%2?1:-1);
      pixels.push([dx-Math.floor(w/2),r-rows.length+1,key]);
    }
    variants[index]=pixels;return pixels;
  }
  function animalPose(a,tick){
    if(a.type==='fish')return window.MatterAquatic.pose(a,tick);
    const phase=Math.floor((tick+a.id)/6)%2;
    let rows=sprites[a.type];
    if(a.type==='pollinator' && !phase)rows=sprites.wings;
    if(a.type==='grazer' && a.generation>0 && a.age<75)rows=sprites.fawn;
    return silhouette(rows,a.heading,phase && a.type!=='pollinator');
  }
  function opacity(engine,x,y,feet) {
    if(x<0||y<0||x>=engine.width||y>=engine.height)return 0;
    const i=y*engine.width+x,id=engine.cells[i],p=engine.materialProperties[id];
    if(engine.vegetation.inFrontOf(i,feet))return 0;
    if(p.transport==='liquid')return .18+.53*p.transmission;
    return id && !window.MatterFoliage.isLeaf(id) && (p.transport==='grain'||p.transport==='cohesive') ? p.transmission : 1;
  }
  function drawPixels(ctx,x,y,pixels,tint,type,engine){
    const base=ctx.globalAlpha??1;
    for(const [dx,dy,key] of pixels){
      if(engine)ctx.globalAlpha=base*opacity(engine,x+dx,y+dy,y);
      ctx.fillStyle=type==='grazer'&&key==='c'?coats[tint]:type==='pollinator'&&key==='a'?wings[tint]:palette[key];
      ctx.fillRect(x+dx,y+dy,1,1);
    }
    if(engine)ctx.globalAlpha=base;
  }
  function stamp(ctx,x,y,rows,engine){drawPixels(ctx,x,y,silhouette(rows,1,false),0,'',engine);}
  window.MatterSystems={Session,modes,items,missions,disasters};
})();
