/* A moving hull must clear each leading liquid cell through a real channel.
   Plan the whole translation before touching the grid. */
(() => {
  'use strict';
  const LIQUID=2;
  const sprayIds=new Set([2,35,36,146]);
  class Displacement {
    constructor(e,motion){
      this.e=e;this.motion=motion;
      this.keys=['cells','colors','created','life',...window.MatterPhysics.movingFields];
      this.pass=0;this.search=0;
    }
    allocate(){
      const n=this.e.cells.length;
      this.hull=new Uint32Array(n);this.entire=new Uint32Array(n);this.used=new Uint32Array(n);
      this.filled=new Uint32Array(n);this.virtualType=new Uint8Array(n);
      this.origin=new Int32Array(n);this.scratch=new Float64Array(n);
      this.visited=new Uint32Array(n);this.parent=new Int32Array(n);this.queue=new Int32Array(n);
    }
    type(i){return this.filled[i]===this.pass?this.virtualType[i]:this.e.cells[i];}
    sourceIndex(i){return this.filled[i]===this.pass?this.origin[i]:i;}
    setParcel(plan,i,id,source){
      if(this.filled[i]!==this.pass)plan.affected.push(i);
      this.filled[i]=this.pass;this.virtualType[i]=id;this.origin[i]=source;
    }
    sides(i){
      const w=this.e.width,x=i%w,n=this.e.cells.length;
      return [x?i-1:-1,x<w-1?i+1:-1,i>=w?i-w:-1,i+w<n?i+w:-1];
    }
    submergedPath(start,port,dir){
      if(port<0)return null;
      const e=this.e,w=e.width,n=e.cells.length,pass=this.pass,q=this.queue;
      if(!this.treeStamp){
        this.treeStamp=new Uint32Array(n);this.treeRoot=new Int32Array(n);
        this.treeParent=new Int32Array(n);this.depth=new Int32Array(n);
      }
      const stamp=this.treeStamp,root=this.treeRoot,parent=this.treeParent,depth=this.depth;
      const outside=i=>i>=0&&this.hull[i]!==pass&&this.hull[i-dir*w]!==pass&&this.motion[e.cells[i]]===LIQUID;
      const destinations=this.sides(port).filter(outside);
      if(!destinations.length)return null;
      for(const a of this.sides(start)){
        if(!outside(a))continue;
        if(stamp[a]!==pass){
          q[0]=a;stamp[a]=pass;root[a]=a;parent[a]=a;depth[a]=0;
          let tail=1;
          for(let head=0;head<tail;head++){
            const i=q[head],x=i%w;
            for(let d=0;d<4;d++){
              if(d===0&&!x||d===1&&x===w-1)continue;
              const j=d===0?i-1:d===1?i+1:d===2?i-w:i+w;
              if(j<0||j>=n||stamp[j]===pass||!outside(j))continue;
              stamp[j]=pass;root[j]=a;parent[j]=i;depth[j]=depth[i]+1;q[tail++]=j;
            }
          }
        }
        for(const b of destinations){
          if(stamp[b]!==pass||root[a]!==root[b])continue;
          // The exterior tree is shared by every wet face of this translation.
          // Neither the rigid body nor its future footprint is in the tree.
          let u=a,v=b;const forward=[start],reverse=[port];
          while(depth[u]>depth[v]){forward.push(u);u=parent[u];}
          while(depth[v]>depth[u]){reverse.push(v);v=parent[v];}
          while(u!==v){forward.push(u);reverse.push(v);u=parent[u];v=parent[v];}
          reverse.push(u);
          for(let j=forward.length-1;j>=0;j--)reverse.push(forward[j]);
          return reverse;
        }
      }
      return null;
    }
    route(start,port,level,dir,energy,minX,maxX){
      const e=this.e,n=e.cells.length,w=e.width,pass=this.pass;
      if(++this.search>=0xffffffff){this.visited.fill(0);this.search=1;}
      const serial=this.search,q=this.queue,seen=this.visited,via=this.parent;
      let head=0,tail=1,goal=-1,fallback=-1,bestRow=-1;
      q[0]=start;seen[start]=serial;via[start]=-1;
      const center=(minX+maxX)/2;
      for(;head<tail&&goal<0;head++){
        const i=q[head],x=i%w,side=x<center?-1:1;
        for(const d of [side,-side,-dir*w,dir*w]){
          const j=i+d;
          if((d===-1&&x===0)||(d===1&&x===w-1)||j<0||j>=n||seen[j]===serial||this.used[j]===pass||
             j===port&&i===port+dir*w)continue;
          seen[j]=serial;via[j]=i;
          if(j===port){goal=j;break;}
          if(this.hull[j]===pass)continue;
          const id=this.type(j),material=e.materialProperties[id];
          if(this.motion[id]===LIQUID){q[tail++]=j;continue;}
          // A floating mat is porous. Pressure may shift its light grains
          // locally into an actual adjacent vacancy, never through bedrock.
          if(this.motion[id]===1&&!this.compressed?.has(j)&&material.density<e.materialProperties[e.cells[start]].density){q[tail++]=j;continue;}
          if(id!==0)continue;
          // An empty cell about to be occupied by another part of this hull
          // cannot receive water. It is not an exterior pressure outlet.
          if(this.hull[j-dir*w]===pass)continue;
          const row=Math.floor(j/w),rho=e.materialProperties[e.cells[start]].density;
          if(Math.max(0,level-row)*rho>energy)continue;
          if(port<0&&row>=level-1){goal=j;break;}
          // In a narrow open container the free surface can rise a second
          // row. Only an actual contiguous liquid path can reach that outlet.
          if(row>bestRow){fallback=j;bestRow=row;}
        }
      }
      if(goal<0)goal=fallback;
      if(goal<0)return null;
      const path=[];
      for(let i=goal;i>=0;i=via[i])path.push(i);
      return path; // free slot towards the leading liquid face, in swap order
    }
    prepare(carried,body,dir,compressed=null){
      this.compressed=compressed;
      const e=this.e,w=e.width,delta=dir*w;
      if(!this.hull)this.allocate();
      if(++this.pass>=0xffffffff){
        this.hull.fill(0);this.entire.fill(0);this.used.fill(0);this.filled.fill(0);this.treeStamp?.fill(0);this.pass=1;
      }
      const pass=this.pass;
      let minX=w,maxX=-1;
      for(const i of carried){
        this.entire[i]=pass;
        const soft=e.foliage?.plantAt(i) && !body.cargo?.has(i) &&
          (window.MatterFoliage.isLeaf(e.cells[i])||e.materialProperties[e.cells[i]].transport!=='cohesive');
        if(soft)continue;
        this.hull[i]=pass;
        const x=i%w;minX=Math.min(minX,x);maxX=Math.max(maxX,x);
      }
      const faces=[];
      for(const i of carried){
        const j=i+delta;
        if(this.hull[i]===pass&&this.hull[j]!==pass&&this.motion[e.cells[j]]===LIQUID)faces.push(j);
      }
      faces.sort((a,b)=>Math.abs(2*(a%w)-minX-maxX)-Math.abs(2*(b%w)-minX-maxX)||a-b);
      const plan={affected:[],ports:new Map(),jets:[],debris:[]};
      let energy=body.mass+body.load;
      for(const start of faces){
        let port=start-delta;
        while(this.hull[port-delta]===pass)port-=delta;
        const basin=e.support.liquid(start),level=basin.y;
        // Leaves and plant coatings have a second independent occupant. Use
        // exterior outlets for those columns rather than extracting the leaf.
        if(e.foliage?.at(port)||body.cargo?.has(port))port=-1;
        if(port>=0){
          const x=port%w,edge=[x>0?port-1:-1,x<w-1?port+1:-1,port-delta];
          if(!edge.some(i=>i>=0&&i<e.cells.length&&this.hull[i]!==pass&&e.cells[i]===e.cells[start]&&
              e.support.liquid(i)===basin))port=-1;
        }
        const path=this.submergedPath(start,port,dir)||this.route(start,port,level,dir,energy,minX,maxX);
        if(!path)return null;
        const outlet=path[0],row=Math.floor(outlet/w),id=e.cells[start];
        const vacancy=this.sourceIndex(outlet);
        for(let k=1;k<path.length;k++)this.setParcel(plan,path[k-1],this.type(path[k]),this.sourceIndex(path[k]));
        this.setParcel(plan,start,0,vacancy);
        this.used[start]=pass;
        if(outlet===port){
          this.used[port]=pass;
          plan.ports.set(port,this.keys.map(k=>e[k][port]));
        }else{
          energy-=Math.max(0,level-row)*e.materialProperties[id].density;
          const x=outlet%w;
          if(dir>0&&sprayIds.has(id)&&Math.floor(start/w)<=level+1&&row<=level&&
             (x<minX||x>maxX)&&plan.jets.length<2){
            const rise=Math.min(3,Math.floor(Math.max(0,energy)/(2*e.materialProperties[id].density)));
            if(rise>0){plan.jets.push([outlet,(x<minX?-1:1),rise]);energy-=rise*e.materialProperties[id].density;}
          }
        }
      }
      // A liquid cell can also contain a dead leaf or ash. Clearing the
      // carrier alone would expose that second parcel in the hull's path.
      // Shift it one accessible face into suspension or deposit it in air.
      const reserved=new Set();
      const layeredTargets=new Set(faces);
      if(e.foliage?.layers.size)for(const i of carried){
        if(e.foliage.plantAt(i)&&e.foliage.at(i+delta))layeredTargets.add(i+delta);
      }
      for(const i of layeredTargets){
        const leaf=e.foliage?.at(i);
        if(!leaf||window.MatterFoliage.isLeaf(leaf.id))continue;
        const target=this.sides(i).find(j=>j>=0&&this.entire[j]!==pass&&this.entire[j-delta]!==pass&&
          !e.foliage.at(j)&&!reserved.has(j)&&(this.type(j)===0||this.motion[this.type(j)]===LIQUID));
        if(target===undefined)return null;
        reserved.add(target);plan.debris.push([i,target,leaf]);
      }
      return plan;
    }
    blank(i){
      const e=this.e,old=e.cells[i];
      e.cells[i]=0;e.colors[i]=0;e.life[i]=0;e.created[i]=0;
      window.MatterPhysics.resetParticle(e,i,0,old);e.oilResidue[i]=0;
    }
    clearFront(plan){
      const e=this.e;
      // A trailing hull cell will be vacated in this very translation. Keep
      // its exact particle in escrow while the water enters from OUTSIDE.
      for(const i of plan.ports.keys())this.blank(i);
      for(const [i] of plan.debris)e.foliage.layers.delete(i);
      // Each predecessor above was an orthogonal edge. Compose overlapping
      // routes first so thermal, optical and movement caches are invalidated
      // once per changed cell rather than once per substep of every route.
      const sites=plan.affected,scratch=this.scratch;
      for(const field of this.keys){
        const values=e[field];
        for(let k=0;k<sites.length;k++)scratch[k]=values[this.origin[sites[k]]];
        for(let k=0;k<sites.length;k++)values[sites[k]]=scratch[k];
      }
      for(const i of sites){
        if(this.origin[i]===i)continue;
        e.active[i]=e.cells[i]?1:0;e.processed[i]=e.tick;e.wake(i);
        e.lightDirty[i%e.width]=1;window.MatterThermal.touch(e,i);
        e.foliage.afterWrite(i);e.geology.touch(i);e.pollution.touch(i);
      }
      for(const [i,to,leaf] of plan.debris){
        if(!e.cells[to])e.foliage.show(to,leaf);
        else e.foliage.layers.set(to,leaf);
        e.lightDirty[to%e.width]=1;e.pollution.touch(i);e.pollution.touch(to);e.wake(to);
      }
      if(sites.length)e.hasWork=e.frameDirty=true;
    }
    putBack(plan,from,to){
      const particle=plan.ports.get(from);
      if(!particle)return false;
      const e=this.e,old=e.cells[to];
      e.cells[to]=particle[0];
      window.MatterPhysics.resetParticle(e,to,particle[0],old);
      for(let k=0;k<this.keys.length;k++)e[this.keys[k]][to]=particle[k];
      e.active[to]=1;e.processed[to]=e.tick;e.frameDirty=e.hasWork=true;e.wake(to);
      window.MatterThermal.touch(e,to);e.geology.touch(to);e.pollution.touch(to);
      return true;
    }
    finish(plan){
      const e=this.e;
      for(const [i,outward,height] of plan.jets)if(sprayIds.has(e.cells[i])&&!e.life[i]){
        e.life[i]=128+(outward>0?64:0)+2*height;
        e.active[i]=1;e.hasWork=true;
      }
    }
    advanceSplash(i){
      const e=this.e,tag=e.life[i];
      if(!(tag&128)||!sprayIds.has(e.cells[i]))return false;
      const n=tag&31,x=i%e.width,side=tag&64?1:-1;
      const vertical=(n&1)===0;
      const to=vertical?i-e.width:i+side;
      if(!n||to<0||(!vertical&&(x+side<0||x+side>=e.width))||e.cells[to]!==0){
        e.life[i]=0;return false;
      }
      e.life[i]=n===1?0:(tag&192)|(n-1);
      e.swap(i,to);return true;
    }
    isSplash(i){return (this.e.life[i]&128)!==0 && sprayIds.has(this.e.cells[i]);}
  }
  window.MatterDisplacement={Displacement};
})();
