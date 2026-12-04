'use strict';
// A narrow, grounded sediment core. A fertile wet bed can be built directly
// using the material brush. Its source acquires provenance from its material.
function core(e,source,depth=11,soil=37,useBrush=false){
  const x=Math.floor(e.width/2),y=e.height-3,w=e.width;
  for(let cx=x-3;cx<=x+3;cx++)e.paint(cx,e.height-1,0,176);
  for(let cy=y-depth;cy<e.height-1;cy++)for(const cx of [x-3,x+3])e.paint(cx,cy,0,176);
  for(let cy=y-depth;cy<e.height-1;cy++)for(let cx=x-2;cx<=x+2;cx++){
    if(cy!==y||cx!==x)e.paint(cx,cy,0,soil);
  }
  if(useBrush)e.paint(x,y,0,source);else e.write(y*w+x,source);
  return y*w+x;
}
module.exports={core};
