/* Original pixel silhouettes. A species and an animation frame fully determine its geometry. */
(() => {
  'use strict';
  const cache = new Map();
  const rgb = hex => (0xff000000 | (hex&255)<<16 | (hex&0xff00) | hex>>>16) >>> 0;
  const wood = [0x69513f,0x89684c,0xa38157].map(rgb);
  const leaves = [0x426b49,0x588454,0x79a45e,0xa2bd70].map(rgb);
  const needles = [0x2c5748,0x3b7154,0x54885b,0x78a968].map(rgb);
  const petals = [0xc87794,0xec9eaa,0xffd4b1].map(rgb);
  function shape(kind) {
    const pixels = new Map();
    const dot = (x,y,id,color) => pixels.set(x+64+y*128,[x,y,id,color]);
    function line(x,y,tx,ty,id,color) {
      const n=Math.max(1,Math.abs(tx-x),Math.abs(ty-y));
      for(let k=0;k<=n;k++)dot(Math.round(x+(tx-x)*k/n),Math.round(y+(ty-y)*k/n),id,color);
    }
    function crown(cx,cy,rx,ry,pal) {
      for(let y=-ry;y<=ry;y++)for(let x=-rx;x<=rx;x++){
        const h=Math.abs(Math.imul(x+cx+31,137)^Math.imul(y+cy+19,317))%17;
        if(x*x/(rx*rx)+y*y/(ry*ry)>1-(h%3)*.045)continue;
        const shade=Math.max(0,Math.min(3,Math.floor(1.5-y/ry-x/(rx*2)+(h-8)/12)));
        dot(cx+x,cy+y,8,pal[shade]);
      }
    }
    if ([106,111,112,113,114,158,166].includes(kind)) {
      const pine=kind===111||kind===112, willow=kind===113||kind===114;
      const h=pine?27:willow?21:24;
      for(let y=0;y<h;y++){dot(0,-y,5,wood[0]);if(y<h-4)dot(1,-y,5,wood[y%5?1:2]);}
      if(pine) {
        for(let tier=0;tier<4;tier++){
          const top=-14-tier*4, span=8-tier*2;
          for(let dy=0;dy<=8;dy++){
            const half=Math.round(span*dy/8);
            for(let x=-half;x<=half;x++){
              const tuft=Math.abs((Math.floor((x+18)/2)*17+tier*13+dy*3)%7);
              if(dy===8 && (x+tier+11)%3===0)continue;
              const tone=dy===8?0:x>=half-1?1:x<0&&tuft>2?3:tuft<2?1:2;
              dot(x,top+dy,8,needles[tone]);
            }
          }
        }
      } else {
        line(0,-7,-6,-15,5,wood[1]);line(1,-10,7,-17,5,wood[2]);
        crown(-6,-16,6,4,leaves);crown(6,-17,6,5,leaves);crown(0,-20,8,5,leaves);
        if(willow)for(let x=-11;x<=11;x+=2){
          const y=-14-Math.floor((11-Math.abs(x))/4);
          line(x,y,x,y+4+(x*x%7),8,leaves[Math.abs(x)%3+1]);
        }
      }
    } else if(kind===38 || kind===121 || kind===171) {
      line(0,0,0,-5,8,leaves[1]);line(-1,-1,-3,-3,8,leaves[2]);line(0,-2,2,-3,8,leaves[2]);
      for(const [x,y,c] of [[-1,-5,0],[1,-5,1],[0,-6,2],[0,-5,2]])dot(x,y,kind,petals[c]);
    } else if([43,129,130,131,192].includes(kind)){
      line(0,0,0,-2,43,rgb(0xc3b292));
      for(let x=-3;x<=3;x++)dot(x,-2-Math.round(2*(1-Math.abs(x)/3)),kind,rgb(x%2?0xb27666:0xd69272));
    } else if([18,127,182,190,122,120].includes(kind)){
      for(let x=-2;x<=2;x++)dot(x,-(x===0?1:0),kind,leaves[(x+3)%4]);
      dot(0,0,kind,leaves[1]);
    } else {
      const h=[118,124,126].includes(kind)?10:kind===116?7:4;
      for(const [dx,dy] of [[-3,2],[0,0],[3,1]])line(0,0,dx,-h+dy,kind,leaves[(dx+4)%4]);
      if(kind===116)for(let y=-2;y>-7;y--)line(0,y,y%2?-2:2,y-1,kind,leaves[2]);
    }
    return [...pixels.values()];
  }
  function frame(kind,age) {
    const stage=Math.min(10,Math.floor(age/6)), key=kind*16+stage;
    if(cache.has(key))return cache.get(key);
    const adult=stage===10?shape(kind):frame(kind,60);
    if(stage===10){cache.set(key,adult);return adult;}
    const scale=(stage+1)/11, result=new Map();
    for(const [dx,dy,id,c] of adult){
      const x=Math.round(dx*scale),y=Math.round(dy*scale);
      const leafBud=(id===38||id===121||id===171) && stage<8;
      result.set(x+64+y*128,[x,y,leafBud?8:id,leafBud?leaves[2]:c]);
    }
    const pixels=[...result.values()]; cache.set(key,pixels);return pixels;
  }
  window.MatterPlantArt={frame};
})();
