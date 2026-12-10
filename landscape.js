/* Original pixel landscapes. Every foreground pixel carries a simulation material. */
(() => {
  'use strict';
  const W = 416, H = 232;
  const packed = {};
  function color(hex) {
    if (typeof hex === 'number') return hex;
    if (!packed[hex]) {
      const n = parseInt(hex, 16);
      packed[hex] = (0xff000000 | ((n & 255) << 16) | (n & 0xff00) | (n >>> 16)) >>> 0;
    }
    return packed[hex];
  }
  function mix(a, b, t) {
    a = color(a); b = color(b);
    const channel = shift => Math.round(((a >>> shift) & 255) * (1 - t) + ((b >>> shift) & 255) * t);
    return (0xff000000 | channel(16) << 16 | channel(8) << 8 | channel(0)) >>> 0;
  }
  function random(seed) {
    return () => {
      seed |= 0; seed = seed + 0x6d2b79f5 | 0;
      let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function hash(x, y, seed = 0) {
    let n = Math.imul(x | 0, 0x1f123bb5) ^ Math.imul(y | 0, 0x5f356495) ^ seed;
    n = Math.imul(n ^ n >>> 16, 0x45d9f3b);
    return ((n ^ n >>> 16) >>> 0) / 4294967296;
  }
  function noise(x, scale, seed) {
    const i = Math.floor(x / scale), f = x / scale - i;
    const t = f * f * (3 - 2 * f);
    return (hash(i, 0, seed) * (1 - t) + hash(i + 1, 0, seed) * t) * 2 - 1;
  }
  function profile(x, points) {
    for (let i = 1; i < points.length; i++) {
      if (x <= points[i][0]) {
        const a = points[i-1], b = points[i];
        return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
      }
    }
    return points[points.length-1][1];
  }
  function surface(pixels, materials, wrap = false) {
    const owners = materials && new Uint16Array(W*H), trees = [];
    let owner = 0;
    function dot(x, y, c, id = 0) {
      x = Math.round(x); y = Math.round(y);
      if (wrap) x = (x % W + W) % W;
      if (x < 0 || y < 0 || x >= W || y >= H) return;
      const i = x + y * W;
      pixels[i] = color(c);
      if (materials) { materials[i] = id; owners[i] = owner; }
    }
    function span(x0, x1, y, c, id = 0) {
      y = Math.round(y);
      if (wrap && (x0 < 0 || x1 >= W)) {
        for (let x = Math.ceil(x0); x <= Math.floor(x1); x++) dot(x, y, c, id);
        return;
      }
      if (y < 0 || y >= H || x1 < 0 || x0 >= W) return;
      const a = y * W + Math.max(0, Math.ceil(x0));
      const b = y * W + Math.min(W, Math.floor(x1) + 1);
      if (b <= a) return;
      pixels.fill(color(c), a, b);
      if (materials) { materials.fill(id, a, b); owners.fill(owner, a, b); }
    }
    function rect(x, y, w, h, c, id = 0) {
      for (let dy = 0; dy < h; dy++) span(x, x + w - 1, y + dy, c, id);
    }
    function poly(points, c, id = 0) {
      const ys = points.map(p => p[1]);
      for (let y = Math.max(0, Math.floor(Math.min(...ys))); y <= Math.min(H - 1, Math.ceil(Math.max(...ys))); y++) {
        const intersections = [];
        const row = y + 0.49;
        for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
          const a = points[i], b = points[j];
          if ((a[1] <= row && b[1] > row) || (b[1] <= row && a[1] > row)) {
            intersections.push(a[0] + (b[0] - a[0]) * (row - a[1]) / (b[1] - a[1]));
          }
        }
        intersections.sort((a, b) => a - b);
        for (let k = 1; k < intersections.length; k += 2) span(intersections[k-1], intersections[k], y, c, id);
      }
    }
    return { dot, span, rect, poly, owners, trees,
      startTree(x,y,kind) { trees.push({x:Math.round(x),y:Math.round(y),kind}); owner=trees.length; },
      endTree() { owner=0; } };
  }
  const biomes = {
    valley: {
      sky: ['67a7cb','b4dcdf','f0e8cd'], cloud: ['a8c9d0','d9e3dd','fff2d6','fff8e3'],
      peaks: ['a1c8d1','88b4c5','77a9bc','6096a7','80afba','a7cad1','d6e2de'],
      forest: ['70a4a5','559591','397d77','286966'],
      pine: ['1a423a','275748','376e50','559252','84a958','a9bb67'],
      turf: ['4f6939','6f8e42','9fb64f','cccf70'], water: ['80d8d0','49b1bc','348faa','2e778e','285d71'],
      air: 2, cap: 8
    },
    frost: {
      sky: ['7b99c9','c3d6eb','efeded'], cloud: ['a8bcd5','cbd6e1','f4edf0','fff8ed'],
      peaks: ['afc3dc','94acca','859ec1','6a86ab','91a5c3','bfcede','ecf2f3'],
      forest: ['92acbd','789ba9','527f93','406a80'],
      pine: ['254650','345967','47747c','80a9af','b9d6da','e7eff1'],
      turf: ['7994a3','aecbd2','d1e5e8','f1f7ed'], water: ['c4ecea','9fd8de','73bacf','488ca8','315c79'],
      air: 2, cap: 10
    },
    volcanic: {
      sky: ['8f7c9b','d7a4a5','f1c59e'], cloud: ['ad909f','d8a9aa','f1c6ae','ffe2ba'],
      peaks: ['c7a6ad','b994a6','a987a0','906d8a','ac8699','d5a2aa','e9bbc0'],
      forest: ['9c818b','876f81','765c71','624c5e'],
      pine: ['3c3946','4b4550','60525a','795e62','a17a6c','bb8771'],
      turf: ['574d53','7a6162','97756a','b78a70'], water: ['ffd385','ffac61','ee8149','ce5c45','9e4244'],
      air: 9, cap: 3
    }
  };
  function skyAndMountains(planes, palette, rng, variation) {
    const {sky, cloud, peaks, forest} = palette;
    for (let y = 0; y < H; y++) {
      const c = y < 84 ? mix(sky[0], sky[1], y / 84) : mix(sky[1], sky[2], Math.min(1,(y - 84) / 60));
      planes.sky.span(0, W - 1, y, c);
    }
    // Each bank of cloud has a broken, softly lit top and a long flat underside.
    function cloudBank(x, y, s, type) {
      const bg = s < .8 ? planes.far : planes.near;
      if(variation) {
        x += Math.round(noise(x+13,32,variation)*16);
        y += Math.round(noise(x+85,25,variation)*8);
        s *= 1 + noise(x-11,20,variation)*.12;
      }
      const shapes = [
        [[0,17],[7,16],[10,13],[16,13],[18,10],[24,10],[27,6],[32,6],[35,3],[46,3],[49,1],[57,1],[57,4],[63,4],[67,9],[74,9],[78,12],[89,12],[92,15],[101,16],[100,18],[73,19],[73,20],[28,20],[28,19],[0,19]],
        [[0,13],[7,12],[10,9],[17,9],[20,6],[29,6],[31,3],[35,3],[35,1],[48,1],[49,4],[54,4],[56,7],[60,7],[62,9],[72,9],[75,12],[84,12],[84,14],[96,15],[90,16],[30,16],[28,15],[2,15]]
      ];
      const points = shapes[type];
      const draw = (p, c, yo = 0) => bg.poly(p.map(([dx,dy]) => [x + dx*s, y + (dy+yo)*s]), c);
      draw(points, cloud[0], 2); draw(points, cloud[1]);
      if (!type) {
        draw([[6,16],[18,13],[24,12],[26,8],[33,8],[35,5],[45,5],[48,2],[56,2],[57,4],[60,5],[54,5],[53,7],[46,7],[43,10],[38,10],[33,13],[26,13],[23,15],[14,16]],cloud[3]);
        draw([[53,11],[57,8],[65,8],[68,11],[73,11],[76,13],[83,13],[87,15],[73,15],[70,13],[63,13],[61,11]],cloud[2]);
        draw([[19,17],[34,17],[38,15],[47,15],[50,13],[57,13],[60,15],[55,15],[51,17],[42,17],[38,18],[24,18]],cloud[2]);
      } else {
        draw([[7,12],[12,10],[19,10],[22,7],[31,7],[32,4],[37,4],[37,2],[47,2],[49,4],[44,5],[39,5],[33,9],[27,9],[25,11],[16,12]],cloud[3]);
        draw([[46,9],[51,6],[55,7],[59,10],[67,10],[72,12],[61,13],[57,11],[51,11]],cloud[2]);
      }
      bg.rect(x - 9*s, y + (type ? 17 : 20)*s, 11*s, 1, cloud[1]);
      bg.rect(x + 68*s, y + (type ? 18 : 22)*s, 21*s, 1, cloud[1]);
    }
    cloudBank(-23, 26, .93, 0);
    cloudBank(72, 12, .71, 1);
    cloudBank(151, 34, .46, 1);
    cloudBank(260, 13, .93, 0);
    cloudBank(363, 40, .92, 1);
    const bg = planes.land;
    const mountain = (points, c, roughness, seed) => {
      for (let x=0; x<W; x++) {
        const y = Math.round(profile(x, points) + noise(x, 4, seed)*roughness + noise(x, 11, seed+7)*roughness);
        bg.rect(x, y, 1, 131-y, c);
      }
    };
    mountain([[-1,89],[26,67],[46,74],[74,48],[86,56],[103,46],[128,72],[143,65],[159,76],[178,68],[201,53],[212,62],[227,49],[249,66],[272,50],[289,57],[316,33],[329,47],[342,44],[364,65],[381,58],[416,80]],peaks[0],1.1,48);
    // Crag faces and small discontinuous snowfields break up the ridgelines.
    function crag(x, y, left, right, depth, snowy) {
      if(variation) {
        y+=Math.round(noise(x,31,variation)*8);
        x+=Math.round(noise(x+22,17,variation)*12);
      }
      const p = (pts, c) => bg.poly(pts.map(([a,b]) => [x + a, y + b]), c);
      p([[-left,depth],[-left*.72,depth*.66],[-left*.58,depth*.64],[-left*.4,depth*.37],[-left*.33,depth*.39],[-left*.12,depth*.11],[-left*.07,depth*.13],[0,0],[right*.14,depth*.15],[right*.22,depth*.17],[right*.47,depth*.47],[right*.56,depth*.42],[right*.73,depth*.64],[right,depth],[right,depth+39],[-left,depth+39]], peaks[2]);
      p([[0,0],[right*.14,depth*.15],[right*.22,depth*.17],[right*.47,depth*.47],[right*.56,depth*.42],[right*.73,depth*.64],[right,depth],[right,depth+11],[right*.54,depth*.85],[right*.49,depth*.64],[right*.34,depth*.57],[right*.3,depth*.48],[right*.14,depth*.38],[right*.11,depth*.26],[-1,depth*.14]],peaks[3]);
      p([[-left*.8,depth*.78],[-left*.56,depth*.63],[-left*.39,depth*.4],[-left*.32,depth*.42],[-left*.34,depth*.57],[-left*.48,depth*.7],[-left*.46,depth*.74],[-left*.62,depth*.84]],peaks[4]);
      p([[-left*.52,depth*.89],[-left*.26,depth*.56],[-left*.18,depth*.51],[-left*.1,depth*.31],[-left*.07,depth*.37],[-left*.11,depth*.6],[-left*.19,depth*.68],[-left*.21,depth*.77]],peaks[4]);
      // Talus gullies and cold blue seams catch light on the broad rock faces.
      const gullies=[
        [[.08,.2],[.16,.32],[.17,.39],[.25,.49],[.21,.47],[.13,.35]],
        [[.21,.27],[.3,.38],[.32,.44],[.38,.5],[.35,.5],[.30,.46],[.28,.40]],
        [[.34,.52],[.44,.60],[.47,.67],[.43,.65],[.40,.6]],
        [[.46,.52],[.57,.62],[.59,.68],[.53,.63]],
        [[-.19,.34],[-.21,.44],[-.3,.55],[-.29,.51],[-.25,.44]],
        [[-.43,.56],[-.51,.70],[-.55,.73],[-.50,.63]]
      ];
      gullies.forEach((g,i)=>p(g.map(([a,b])=>[a<0?a*left:a*right,b*depth]), i>3?peaks[4]:mix(peaks[2],peaks[3],.55)));
      if (snowy) {
        p([[-left*.47,depth*.47],[-left*.39,depth*.36],[-left*.32,depth*.39],[-left*.12,depth*.11],[-left*.07,depth*.13],[0,0],[right*.12,depth*.13],[right*.19,depth*.16],[right*.26,depth*.24],[right*.13,depth*.2],[right*.09,depth*.23],[right*.025,depth*.13],[-left*.04,depth*.18],[-left*.08,depth*.31],[-left*.1,depth*.25],[-left*.18,depth*.29],[-left*.24,depth*.39],[-left*.31,depth*.42],[-left*.35,depth*.4]],peaks[5]);
        p([[-left*.22,depth*.27],[-left*.12,depth*.11],[-left*.08,depth*.14],[0,0],[right*.055,depth*.062],[0,depth*.052],[-left*.046,depth*.17],[-left*.09,depth*.16],[-left*.14,depth*.22]],peaks[6]);
      }
    }
    crag(59,64,73,70,69,false);
    crag(136,54,67,76,63,true);
    crag(217,38,82,88,74,true);
    crag(268,57,51,61,58,true);
    crag(348,61,60,79,61,false);
    const ridge = [[-2,96],[38,87],[84,104],[128,97],[164,104],[197,94],[219,89],[251,93],[277,81],[298,79],[332,91],[377,76],[418,85]];
    const low = [[-2,108],[34,99],[72,109],[109,101],[156,114],[201,106],[246,103],[291,98],[331,104],[373,94],[418,99]];
    mountain(ridge,forest[0],1.7,88);
    // Needles on the skyline are separate silhouettes even at one-pixel scale.
    const distantPine = (x,base,h,col) => {
      const w=Math.max(1,h*.25), top=base-h;
      bg.rect(x,top,1,h,col);
      bg.poly([[x,top],[x+w*.47,top+h*.43],[x+w*.3,top+h*.42],[x+w*.72,top+h*.63],[x+w*.44,top+h*.62],[x+w,top+h*.86],[x,top+h*.93],[x-w,top+h*.88],[x-w*.53,top+h*.61],[x-w*.76,top+h*.64],[x-w*.3,top+h*.41],[x-w*.47,top+h*.43]],col);
    };
    for (let x=-4;x<W+4;x+=2+rng()*3) {
      const y = profile(x,ridge) + noise(x,4,88)*1.7 + noise(x,11,95)*1.7;
      distantPine(Math.round(x), Math.round(y+1), 2+rng()*5,forest[0]);
    }
    mountain(low,forest[1],2.3,16);
    for (let x=-3;x<W+4;x+=2+rng()*3.4) {
      const y=profile(x,low)+noise(x,4,16)*2.3+noise(x,11,23)*2.3;
      distantPine(Math.round(x),Math.round(y+2),3+rng()*9,forest[1]);
    }
    // A string of far hills around the lake opens the view toward the main summit.
    const front = [[-2,104],[35,110],[81,116],[110,122],[145,127],[179,130],[213,124],[254,127],[290,118],[323,109],[361,105],[418,104]];
    for (let x=0;x<W;x++) {
      const base = profile(x,front)+noise(x,13,123)*3;
      bg.rect(x,base,1,H-base,forest[2]);
    }
    for (let x=-3;x<W+4;x+=2+rng()*4) {
      const y=profile(x,front)+noise(x,13,123)*3;
      distantPine(Math.round(x),Math.round(y+2),4+rng()*12,forest[2]);
    }
    for (let x=0;x<W;x++) {
      const yy=Math.round(143 + noise(x,29,75)*4 + Math.sin(x/63)*4);
      bg.rect(x,yy,1,H-yy,forest[3]);
    }
    for (let x=-3;x<W+4;x+=3+rng()*5) {
      const y=143+noise(x,29,75)*4+Math.sin(x/63)*4;
      distantPine(Math.round(x),Math.round(y+2),7+rng()*15,forest[3]);
    }
    // The far shore is backdrop; the pool below this horizon is cellular water.
    const shoreline = 147;
    for(let y=shoreline;y<=162;y++) {
      const t=(y-shoreline)/16;
      bg.span(0,W-1,y,mix(forest[2],palette.water[1],.28+t*.46));
      for(let k=0;k<25;k++) {
        const xx=Math.floor(hash(k,y,649)*W), len=1+Math.floor(hash(k,y,43)*(t*6+3));
        bg.rect(xx,y,len,1,mix(forest[2],palette.water[0],.18+hash(k,y,450)*.29));
      }
    }
    for(let x=0;x<W;x++) {
      const yy=shoreline-1+Math.round(noise(x,15,14)*1.6+noise(x,5,7));
      if(yy>=shoreline)bg.rect(x,shoreline,1,yy-shoreline+1,forest[3]);
      bg.dot(x,yy+1,mix(forest[2],palette.turf[2],.44));
    }
    const birds=[[160,36,1],[169,33,.7],[179,39,.6],[328,44,.82],[334,41,.55]];
    for (const [x,y,s] of birds) {
      bg.dot(x,y+1,peaks[3]); bg.dot(x-1,y,peaks[3]); bg.dot(x+1,y,peaks[3]);
      if (s>.75) {bg.rect(x-3,y-1,2,1,peaks[3]);bg.dot(x+2,y-1,peaks[3]);}
    }
  }
  function pineTree(fg,x,y,h,width,pal,rng) {
    fg.startTree(x,y,111);
    // Broad branch shelves are painted from the bottom up so the tiers overlap.
    const top=y-h, half=width/2;
    const bark=['433f39','655446','967456'];
    const lean=(rng()-.5)*3;
    fg.poly([[x-2,y],[x-.4,top+7],[x+.7,top+7],[x+2,y]],bark[0],5);
    if (h>28) fg.rect(x-1,y-Math.floor(h*.35),1,Math.floor(h*.35),bark[1],5);
    fg.span(x-3,x+2,y-1,bark[1],5);
    for (let level=5;level>=0;level--) {
      let t=(level+1)/6, cy=top+h*(.07+.66*t), center=x+lean*(1-t);
      let radius=half*(.14+.86*t), height=h*(.10+.19*t);
      const a=radius*(.85+rng()*.18), b=radius*(.82+rng()*.21);
      const pts=[
        [center+.4,cy-height],[center+b*.25,cy-height*.53],[center+b*.51,cy-height*.32],
        [center+b*.48,cy-height*.23],[center+b*.75,cy-height*.13],[center+b*.71,cy-height*.05],
        [center+b,cy+1],[center+b*.63,cy+.8],[center+b*.66,cy+height*.15],[center+b*.36,cy+height*.1],
        [center+b*.25,cy+height*.22],[center+.2,cy+height*.15],[center-a*.27,cy+height*.25],
        [center-a*.31,cy+height*.15],[center-a*.6,cy+height*.22],[center-a*.64,cy+height*.1],
        [center-a,cy+height*.1],[center-a*.74,cy-height*.08],[center-a*.78,cy-height*.16],
        [center-a*.45,cy-height*.34],[center-a*.46,cy-height*.43],[center-a*.19,cy-height*.62]
      ];
      fg.poly(pts,pal[0],8);
      fg.poly([[center,cy-height],[center+radius*.10,cy-height*.55],[center+b*.46,cy-height*.28],[center+b*.41,cy-height*.17],[center+b*.75,cy-height*.02],[center+b*.45,cy+height*.02],[center+b*.22,cy-height*.06],[center+.1,cy+height*.06],[center-a*.25,cy],[center-a*.34,cy+height*.08],[center-a*.53,cy+height*.03],[center-a*.83,cy+height*.08],[center-a*.63,cy-height*.06],[center-a*.69,cy-height*.11],[center-a*.39,cy-height*.36],[center-a*.44,cy-height*.41],[center-a*.17,cy-height*.58]],pal[2],8);
      fg.poly([[center,cy-height],[center,cy-height*.55],[center-a*.19,cy-height*.38],[center-a*.16,cy-height*.29],[center-a*.40,cy-height*.18],[center-a*.35,cy-height*.1],[center-a*.67,cy-height*.02],[center-a*.57,cy-height*.13],[center-a*.64,cy-height*.13],[center-a*.36,cy-height*.38],[center-a*.38,cy-height*.42],[center-a*.17,cy-height*.57]],pal[3],8);
      if (h>24) {
        for(let k=0;k<Math.ceil(radius*.36);k++) {
          const u=rng()*.64+.09, yy=cy-height*(1-u)*(.44+rng()*.42);
          fg.rect(center-a*u*.8,yy,1+(rng()>.58?1:0),1,rng()>.76?pal[4]:pal[3],8);
        }
      }
    }
    fg.dot(x+lean,top,pal[4],8);
    if(h>40) fg.rect(x+lean-1,top+2,1,2,pal[4],8);
    fg.endTree();
  }
  const groundShape = [[-1,125],[15,124],[34,123],[49,129],[62,132],[71,136],[82,136],[92,141],[101,142],[106,149],[118,150],[127,155],[137,155],[143,163],[153,166],[163,177],[180,180],[197,188],[214,189],[232,186],[249,189],[264,181],[279,177],[287,168],[302,166],[311,156],[324,155],[334,148],[348,146],[353,138],[368,136],[380,126],[394,125],[405,121],[416,119]];
  function earth(bg,fg,pixels,ids,palette,preset,rng,variation) {
    const heights=new Int16Array(W), waterline=160;
    const soil=['8a654c','936e50','835f49','785744','684d42'];
    const stone=['555259','615b5b','4c4b54','62595a','56535b','4c4a52','43444d','6d6460'];
    for(let x=0;x<W;x++) {
      const shiftedX=variation?x+noise(x+99,81,variation)*12:x;
      heights[x]=Math.round(profile(shiftedX,groundShape)+noise(x,7,117)*1.6+noise(x,3,194)*.65+(variation?noise(x,47,variation)*4:0));
    }
    const vortices=[];
    for(let gy=0;gy<25;gy++){
      vortices[gy]=[];
      for(let gx=0;gx<44;gx++) vortices[gy][gx]=[gx*10+(hash(gx,gy,12)-.5)*8, gy*10+(hash(gx,gy,3)-.5)*8,hash(gx,gy,8)];
    }
    for(let x=0;x<W;x++) {
      const floor=heights[x], turf=2+Math.floor(2*(noise(x,9,54)+1)), dirt=Math.round(9+noise(x,17,142)*4+noise(x,7,76)*2);
      for(let y=floor;y<H;y++) {
        const dy=y-floor, i=y*W+x;
        const n=hash(x,y,17), speck=hash(x>>1,y,42);
        let c, id;
        if (dy < turf && floor < waterline+1) {
          const p=palette.turf;
          c=dy===0?(n>.72?p[3]:p[2]):dy===1?(n>.26?p[1]:p[2]):(n>.26?p[0]:p[1]);
          id=palette.cap;
        } else if (dy<dirt) {
          const wet=floor>waterline-1;
          c=wet?(dy<2?(n>.55?'b3a570':'b9b980'):(n>.7?'98876a':'8f846c')):soil[speck<.15?0:speck<.39?1:speck<.72?2:3];
          id=wet?3:4;
          if(dy>dirt-2 && speck<.4)c=soil[4];
        } else {
          // Irregular rock faces share thin cracks, sparse seams, and broad planes.
          const gx=Math.round(x/10), gy=Math.round(y/10);
          let first=1e4, second=1e4, cell;
          for(let j=Math.max(0,gy-1); j<=Math.min(24,gy+1); j++) {
            for(let k=Math.max(0,gx-1); k<=Math.min(43,gx+1); k++) {
              const v=vortices[j][k], vx=(x-v[0])*.8, vy=(y-v[1])*1.15;
              const dist=vx*vx+vy*vy;
              if(dist<first){second=first; first=dist; cell=v;}else if(dist<second)second=dist;
            }
          }
          const near=second-first;
          let idx=Math.floor(cell[2]*6);
          if(near<5) idx=6;
          else if(near<13 && y<cell[1])idx=7;
          c=stone[idx];
          if(dy<dirt+8) c=mix(c,'805e4e',.51);
          if(y>205)c=mix(c,'373947',Math.min(.38,(y-205)*.012));
          if(n>.967)c=mix(c,'a89b89',.3);
          id=3;
        }
        if(preset==='volcanic' && id!==palette.cap)c=mix(c,'473e49',.35);
        pixels[i]=color(c);ids[i]=id;
        bg.dot(x,y,mix('343943','222833',Math.min(.9,dy/67)));
      }
      if(floor>waterline) {
        for(let y=waterline;y<floor;y++) {
          const depth=y-waterline, edge=floor-y, flicker=hash(x>>2,y,47);
          let c;
          if(!depth)c=palette.water[0];
          else if(depth<3)c=palette.water[1];
          else if(depth<8)c=palette.water[2];
          else if(depth<16)c=palette.water[3];
          else c=palette.water[4];
          if(y>waterline+1 && edge<=2)c=mix(c,'b5b983',.26);
          if(depth>1 && (y%5===1||y%7===0) && flicker>.82)c=mix(c,palette.water[0],depth<5?.49:.27);
          fg.dot(x,y,c,preset==='frost' && depth<2?10:palette.air);
        }
      }
    }
    // Running veins punctuate the broad rock beds.
    for(const [x,y,len,hue,shadow,id] of [[12,169,11,'b99362','877456',24],[119,195,15,'aa8a74','89726a',24],[255,215,24,'a28368','826b60',24],[361,175,17,'8dada7','658d8e',24],[289,197,11,'9aa3af','767781',24],[159,219,13,'9c8da5','756981',14],[385,214,12,'ae8d65','8d745f',24]]) {
      for(let k=0;k<len;k++) {
        const yy=y-Math.floor(k*.34)+Math.round(noise(k,4,x)*2);
        if(rng()>.22)fg.rect(x+k,yy,1,1+Math.round(rng()),rng()>.5?hue:shadow,id);
        if(rng()>.7)fg.dot(x+k,yy+3,shadow,id);
      }
    }
    function grotto(x0,x1,ceiling,base,gemX) {
      for(let x=x0;x<=x1;x++) {
        const u=x-x0;
        const top=Math.round(profile(u,ceiling)+noise(u,4,200)*2);
        const bottom=Math.round(profile(u,base)+noise(u,6,97)*1.3);
        for(let y=top;y<=bottom;y++) {
          const i=y*W+x,dtop=y-top,dbot=bottom-y, end=Math.min(dtop,dbot), glow=Math.max(0,1-Math.hypot((x-gemX)/22,(y-bottom+5)/17));
          let c=mix('272932','674a78',glow*.65);
          if(dtop<4)c=mix(c,'45404c',(4-dtop)/5);
          if(dbot<2)c=mix(c,'494352',.5);
          if(hash(x>>2,y>>1,51)>.88)c=mix(c,'605968',.12);
          if(end<1)c=mix(c,'5d5260',.28);
          bg.dot(x,y,c);
          ids[i]=0;pixels[i]=0;
        }
        if(bottom>=top && hash(x,0,92)>.79) fg.dot(x,bottom+1,'71646e',3);
      }
      // The old mine is carried by visible masonry frames, not by loose
      // surface stones glued to the cave roof.
      const piers=[x0-1,Math.round(x0+(x1-x0)*.30),Math.round(x0+(x1-x0)*.74),x1+1];
      for(let bay=0;bay<piers.length-1;bay++){
        const left=piers[bay],right=piers[bay+1];
        let lintel=H;
        for(let x=left;x<=right;x++)lintel=Math.min(lintel,Math.round(profile(x-x0,ceiling)+noise(x-x0,4,200)*2)-2);
        for(let x=left;x<=right;x++)for(let y=lintel;y<=lintel+1;y++)
          fg.dot(x,y,(x+bay)%7===0?'504956':(y===lintel?'827982':'645d69'),178);
        for(const x of [left,right]){
          for(let y=lintel+1;y<H;y++)for(let dx=0;dx<2;dx++)
            fg.dot(x+dx,y,y%5===0?'554e5a':dx?'696371':'827b83',178);
        }
      }
    }
    grotto(18,105,[[0,197],[7,195],[15,183],[23,184],[29,179],[34,179],[36,174],[48,176],[54,174],[62,179],[69,179],[75,187],[82,188],[87,194]],[[0,198],[7,200],[14,203],[26,200],[40,201],[57,202],[68,198],[78,197],[87,194]],65);
    grotto(313,371,[[0,205],[9,199],[15,190],[22,190],[29,183],[38,183],[45,190],[49,191],[56,198],[58,201]],[[0,205],[9,208],[20,207],[33,206],[46,203],[53,205],[58,201]],345);
    function gem(x,y,h,w,tilt,colors) {
      const tip=[x+tilt,y-h], l=[x+tilt-w*.53,y-h*.7], r=[x+tilt+w*.49,y-h*.69];
      fg.poly([[x-w*.5,y],l,tip,r,[x+w*.5,y]],colors[0],14);
      fg.poly([[x-w*.48,y-1],l,tip,[x+tilt+.2,y-h*.61],[x+.3,y]],colors[1],14);
      fg.poly([l,tip,[x+tilt+.2,y-h*.61],[x+tilt-1,y-h*.63]],colors[2],14);
      if(h>6)fg.dot(x+tilt-1,y-h+2,colors[3],14);
    }
    const violet=preset==='frost'?['547a9f','83c4da','d0e8ec','f1faff']:['674785','a375be','d6a6e3','f2daf3'];
    const aqua=['4a7b82','70a5a1','abd4c8','d8e9ce'];
    for(const [x,y,h,w,tilt] of [[46,200,5,4,-2],[52,200,10,5,-3],[59,201,6,5,3],[63,202,15,6,-1],[68,202,10,5,3],[74,201,6,4,4],[88,198,3,3,-1],[328,207,7,4,-3],[335,207,10,5,0],[339,207,6,4,2],[349,205,14,5,2],[354,204,8,4,3]]) gem(x,y,h,w,tilt,x<100?violet:aqua);
    for(const [x,y,len] of [[40,181,4],[73,177,4],[345,185,4],[334,189,3]]) fg.poly([[x-1,y],[x+2,y],[x,y+len]],'514955',3);
    const trees=[[-1,35,16],[7,23,11],[18,43,20],[32,58,28],[45,33,16],[62,48,22],[76,27,13],[89,22,11],[108,28,13],[122,14,8],[315,20,11],[325,26,13],[340,39,19],[352,30,16],[366,51,24],[384,37,19],[399,56,27],[416,42,23]];
    for(const [x,h,w] of trees) {
      const xi=Math.max(0,Math.min(W-1,x)), y=heights[xi];
      const colors = h<34 ? palette.pine.map(c=>mix(c,palette.forest[2],.24)) : palette.pine;
      pineTree(fg,x,y,h,w,colors,rng);
    }
    function boulder(x,y,w,h) {
      const left=x-w/2,top=y-h;
      fg.poly([[left,y-1],[left+1,top+h*.5],[x-w*.22,top],[x+w*.16,top-.5],[x+w*.42,top+h*.35],[x+w*.5,y],[x+w*.24,y+1]],'545852',3);
      fg.poly([[left+1,y-2],[left+2,top+h*.5],[x-w*.19,top],[x+w*.16,top],[x+w*.20,top+2],[x,top+h*.51],[x-w*.22,top+h*.65]],'9ba095',3);
      fg.poly([[x-w*.23,top+h*.55],[x,top+h*.48],[x+w*.18,top+2],[x+w*.35,top+h*.4],[x+w*.24,top+h*.66],[x,top+h*.85],[x-w*.31,y-1]],'747f74',3);
    }
    [[2,8,5],[53,11,6],[95,8,5],[129,6,3],[305,7,3],[333,10,5],[378,8,4],[409,11,5]].forEach(([x,w,h])=>boulder(x,heights[x]-1,w,h));
    // Clumps of grass, small meadow flowers, reeds and lily pads establish scale.
    for(let x=1;x<W-1;x++) {
      const y=heights[x], n=rng();
      if(y>=waterline)continue;
      if(n>.67) {
        const h=1+Math.floor(rng()*3);
        fg.rect(x,y-h,1,h,palette.turf[rng()>.5?1:2],palette.cap);
        if(h>2)fg.dot(x-1,y-2,palette.turf[1],palette.cap);
      }
      if(n>.963 && preset==='valley') {
        fg.dot(x,y-4,palette.turf[1],8);
        fg.dot(x,y-5,rng()>.53?'ebc577':'d8c1aa',38);
      }
    }
    if(preset==='valley') {
      for(const x of [141,144,147,149,291,294,297,299]){
        const y=heights[x];
        const h=4+Math.round(rng()*5);
        fg.rect(x,y-h,1,h,'6d8758',8);
        if(rng()>.42)fg.rect(x,y-h-2,1,3,'8c7251',8);
      }
      for(const [x,y] of [[161,160],[168,161],[277,161]]) {
        fg.rect(x,y,4,1,'689567',8);fg.rect(x+1,y-1,3,1,'91ac6c',8);
      }
    }
  }
  function floatingScene(planes,fg,rng,variation,supportPoints){
    const shift=(x,range)=>variation?Math.round(noise(x,27,variation)*range):0;
    const sunX=204+shift(150,19),sunY=38+shift(121,6);
    for(let y=0;y<H;y++) {
      const t=Math.min(1,y/161);
      const row=t<.6?mix('79aecf','d2d8d5',t/.6):mix('d2d8d5','ffe1b2',(t-.6)/.4);
      planes.sky.span(0,W-1,y,row);
      const dy=y-sunY;
      for(let x=sunX-42;x<=sunX+42;x++){
        const r=Math.hypot((x-sunX),dy);
        if(r<=35)planes.sky.dot(x,y,r<=12.2?'fff0aa':mix(row,'ffe5a1',.56*Math.max(0,(35-r)/23)**1.7));
      }
    }
    function cloud(x,y,w,h,n){
      const bg = w < 64 ? planes.far : planes.near;
      x+=shift(x,8);y+=shift(n,4);
      const lobes=Array.from({length:5},(_,i)=>[.12+i*.18,.21+hash(i,n,5)*.11,.27+hash(i,n,45)*.57]);
      for(let i=0;i<w;i++){
        const u=i/w;
        let arch=0;
        for(const [center,r,height] of lobes){
          const v=(u-center)/r;
          if(Math.abs(v)<1)arch=Math.max(arch,height*Math.sqrt(1-v*v));
        }
        const ramp=Math.min(1,Math.min(u,1-u)*8),cap=Math.round(y-h*arch*ramp);
        const bottom=y+Math.round(2*ramp+noise(i,6,n)*1.5);
        for(let yy=cap;yy<=bottom;yy++) {
          const rim=yy-cap,edge=bottom-yy;
          const shade=rim<=1?'fff4d7':edge<1?'c9bdc1':edge<3?'e1d0c9':rim<h*.24?'fae7cb':'eddbce';
          bg.dot(x+i,yy,shade);
        }
      }
      bg.rect(x-6,y+2,8,1,'e5d4ce');bg.rect(x+w*.57,y+6,w*.31,1,'e5d5ce');
    }
    cloud(-20,39,94,16,21);cloud(84,22,59,9,12);cloud(158,57,59,8,91);
    cloud(252,31,79,12,57);cloud(372,51,70,14,63);
    cloud(102,89,40,6,79);cloud(344,90,62,9,41);
    const bg = planes.land;
    function ridge(points,col,shade,rough,seed){
      const ys=[];
      for(let x=0;x<W;x++){
        let y=profile(x,points)+noise(x,10,seed)*rough+noise(x,3,seed+7)*rough*.48;
        ys[x]=Math.round(y);bg.rect(x,ys[x],1,H-ys[x],col);
      }
      for(let x=3;x<W-5;x++)if(ys[x]<=ys[x-2]&&ys[x+3]-ys[x]>=2&&hash(x,seed)>.62){
        let len=5+Math.floor(hash(x,seed,3)*15);
        bg.poly([[x,ys[x]+1],[x+2,ys[x+2]+1],[x+len*.40,ys[x]+len*.55],[x+len*.52,ys[x]+len*.67],[x+len*.61,ys[x]+len*.94],[x+len,ys[x]+len*1.45],[x+len*.55,ys[x]+len*1.13],[x+len*.48,ys[x]+len*.88],[x+len*.23,ys[x]+len*.62]],shade);
      }
    }
    ridge([[-1,117],[23,100],[35,105],[55,88],[84,111],[109,96],[133,105],[165,83],[181,94],[195,88],[218,111],[246,92],[258,94],[271,86],[298,100],[323,89],[349,104],[380,81],[416,105]],'c3bbca','cbbfcb',1.2,42);
    ridge([[-1,128],[20,115],[45,119],[66,110],[97,128],[116,122],[131,105],[141,105],[155,92],[166,100],[174,99],[194,112],[214,125],[237,116],[253,109],[270,111],[292,97],[302,99],[320,116],[336,119],[357,108],[376,113],[397,99],[416,112]],'a6a8b8','949eaf',1.7,95);
    ridge([[-1,137],[34,118],[69,125],[92,137],[119,131],[152,139],[171,126],[185,130],[220,145],[248,134],[270,131],[302,142],[332,122],[360,122],[386,130],[416,113]],'829da1','7a949a',2.4,73);
    ridge([[-1,148],[28,137],[54,140],[86,150],[124,145],[156,150],[184,142],[217,150],[250,143],[283,153],[310,138],[340,141],[377,130],[416,135]],'648c87','608781',1.7,193);
    // Distant woodland and its reflection bracket the bright, level lake horizon.
    for(let x=-2;x<W+3;x+=2+Math.floor(rng()*4)){
      const y=156+noise(x,24,102)*4,h=2+rng()*6;
      bg.poly([[x-2,y],[x,y-h],[x+2,y],[x+1,y+1]],'668b80');
    }
    for(let y=160;y<H;y++){
      bg.span(0,W-1,y,mix('90bbac','64a7a6',Math.min(1,(y-160)/30)));
      for(let i=0;i<19;i++){
        const x=Math.floor(hash(i,y,14)*W),n=hash(i,y,115);
        bg.rect(x,y,1+Math.floor(n*6),1,mix('91bcae','dbe1bd',.10+n*.38));
      }
    }
    const distantIsles=[[5,82,27,8],[143,64,24,10],[233,84,32,11],[369,69,17,8]];
    for(const [cx,cy,width,depth] of distantIsles){
      const x=cx+shift(cx,7),y=cy+shift(cy,6);
      bg.poly([[x-width/2,y],[x-width/3,y-1],[x+width*.3,y-2],[x+width/2,y],[x+width*.32,y+3],[x+width*.23,y+2],[x+width*.07,y+depth],[x-width*.03,y+depth-2],[x-width*.12,y+depth-3],[x-width*.23,y+5]],'9ca6ad');
      bg.rect(x-width*.35,y-1,width*.68,2,'aab8a6');
      bg.poly([[x-4,y-2],[x-3,y-6],[x,y-8],[x+2,y-6],[x+4,y-4],[x+3,y-3]],'a5acaf');
    }
    for(const [x,y] of [[175,49],[182,47],[189,51],[354,40]]){
      bg.dot(x,y,'969aa5');bg.dot(x-1,y-1,'969aa5');bg.dot(x+1,y-1,'969aa5');
    }
    const turf=['506e43','739348','9db753','c7cf69'];
    const soil=['9d7853','a7835a','957051','8a644e','78594b'];
    const rock=['6d5b5c','786760','62565b','806a61','66585b','544d56'];
    const terrain=(x,top,bottom,thickness,isle=false)=>{
      const contact=6+Math.floor(noise(x,7,36)*2.6+noise(x,19,18)*2);
      for(let y=top;y<=bottom;y++){
        const d=y-top,n=hash(x,y,143),block=hash(x>>1,y,92);
        let c,id;
        if(d===0||d<3&&n>.48){c=turf[d===0?(n>.70?3:2):1];id=8;}
        else if(d<4+Math.max(0,noise(x,3,14))*2){c=turf[n>.42?0:1];id=8;}
        else if(d<contact+5){
          c=soil[block<.17?0:block<.42?1:block<.73?2:3];id=4;
          if(d===contact+3||block>.92)c=soil[4];
        }else{
          const band=Math.floor((y+noise(x,11,68)*3+noise(x,41,92)*4)/5);
          const fault=Math.floor((x+y*.49+noise(y,7,51)*2)/10);
          c=rock[Math.floor(hash(fault,band,8)*5)];id=3;
          const seam=(y+Math.round(noise(x,9,68)*3+noise(x,41,92)*4))%7;
          if(seam===0&&hash(x>>2,band,77)>.37)c=mix(c,'a48e7d',.38);
          if((x+Math.floor(y*.49))%14===0&&hash(x>>2,y>>3)>.72)c=rock[5];
          if(d<thickness*.62 && !isle)c=mix(c,'ac805c',.24);
          if(isle)c=mix(c,'423f4c',Math.max(0,(d/thickness-.46)*.55));
          if(n>.978)c=mix(c,'c4aa8e',.37);
        }
        fg.dot(x,y,c,id);
      }
    };
    const grass=(x,y,k)=>{
      if(k>.57){const h=1+Math.floor(rng()*3);fg.rect(x,y-h,1,h,turf[rng()>.5?1:2],8);}
      if(k>.92){fg.rect(x,y-3,1,3,'647f48',8);fg.dot(x,y-4,rng()>.60?'f4d38a':'e9aac1',38);}
    };
    const bedShape=[[-2,151],[15,149],[36,152],[51,155],[66,156],[82,164],[96,164],[110,171],[118,174],[128,176],[137,185],[149,191],[171,195],[198,200],[223,198],[248,205],[265,201],[279,199],[297,187],[311,183],[321,176],[333,173],[345,166],[367,166],[383,159],[396,157],[416,158]];
    const heights=new Int16Array(W),waterline=177;
    for(let x=0;x<W;x++){
      let top=heights[x]=Math.round(profile(x,bedShape)+noise(x,5,61)*1.45+noise(x,17,variation||42)*1.8);
      terrain(x,top,H-1,H-top);
      if(top>waterline){
        for(let y=waterline;y<top;y++){
          const depth=y-waterline,d=top-y;
          let c=depth===0?'b1dfcb':depth<=2?'7bc8bd':depth<8?'53aab0':depth<14?'439399':'377a86';
          if(d<3)c=mix(c,'d1c392',.30);
          if(depth>1&&((y%4===0&&hash(x>>2,y,5)>.68)||(y%7===1&&hash(x>>3,y,4)>.82)))c=mix(c,'bfe1c7',.33);
          fg.dot(x,y,c,2);
        }
        for(let dy=0;dy<3;dy++)fg.dot(x,top+dy,hash(x,dy,149)>.55?'b4a777':'c3b787',3);
      }else grass(x,top,rng());
    }
    // Masses are a continuous editable lattice. Bare sky surrounds their tapered foot.
    function island(cx,base,width,depth,n){
      cx+=shift(n,6);base+=shift(n+31,6);
      const left=cx-width/2,topAt=x=>Math.round(base+noise(x,8,n)*1.6+noise(x,3,n+37)*.8+noise(x,21,n)*2.2+(x-cx)/width*(n===181?-5:5));
      const bearing={x:cx,y:topAt(cx)+Math.max(1,Math.floor(depth/2)),deck:topAt(cx)+4,width};
      supportPoints.push(bearing);
      const section=n===87?[[0,.07],[.1,.31],[.17,.26],[.28,.67],[.34,.54],[.41,.65],[.47,.64],[.54,.91],[.60,1],[.69,.58],[.74,.55],[.85,.27],[.9,.32],[1,.05]]:[[0,.07],[.065,.21],[.15,.23],[.21,.57],[.27,.52],[.33,.71],[.38,.68],[.45,.95],[.5,1],[.56,.78],[.62,.74],[.71,.46],[.77,.58],[.82,.34],[.90,.28],[1,.035]];
      for(let x=Math.round(left);x<=left+width;x++){
        const u=clamp01((x-left)/width),top=topAt(x),d=Math.max(1,Math.round(depth*profile(u,section)+noise(x,4,n+12)*2));
        if(x===Math.round(cx))bearing.foot=top+d-2;
        terrain(x,top,top+d,d+1,true);grass(x,top,rng());
        if(d>6&&hash(x,n,912)>.84){
          const len=2+Math.round(hash(x,n,64)*8);
          for(let i=0;i<len;i++){
            const drift=Math.round(Math.sin(i*.46+n)*.8);
            fg.dot(x+drift,top+d+i,i<len*.6?'546645':'668348',8);
            if(i%3===1)fg.dot(x+drift+(i%2?1:-1),top+d+i,'89984f',8);
          }
        }
      }
      return {cx,base,topAt,left:Math.round(left),right:Math.floor(left+width)};
    }
    function clamp01(v){return Math.max(0,Math.min(1,v));}
    function bloomingTree(x,y,h,green=false) {
      fg.startTree(x,y,106);
      const s=h/34,point=([dx,dy])=>[x+dx*s,y+dy*s];
      const b=(p,c,id=5)=>fg.poly(p.map(point),c,id);
      b([[-4,0],[-2,-2],[-2,-9],[-3,-14],[-8,-19],[-13,-22],[-14,-26],[-10,-23],[-6,-22],[-2,-19],[-2,-23],[0,-28],[1,-32],[3,-31],[2,-26],[1,-21],[0,-16],[3,-18],[7,-21],[9,-28],[11,-29],[10,-22],[13,-24],[14,-25],[14,-22],[10,-19],[6,-17],[1,-12],[1,-5],[2,-2],[5,0]],'624a4b');
      b([[-3,0],[-1,-4],[-1,-11],[-3,-16],[-6,-19],[-8,-20],[-5,-20],[-2,-18],[-1,-20],[0,-21],[0,-16],[-.5,-13],[0,-11],[0,-4],[1,0]],'9e775b');
      b([[0,-15],[4,-18],[8,-20],[10,-25],[9,-20],[6,-17],[2,-14]],'bd9169');
      const pal=green?['375d51','477756','63905b','8da759','b8ba68']:['654e74','8a5b84','ad7097','d48cac','f5b4c5'];
      function canopy(dx,dy,rx,ry,n){
        dx+=(hash(x,n,801)-.5)*3.8;dy+=(hash(x,n,900)-.5)*3.3;
        rx*=.94+hash(x,n,57)*.15;
        const cx=Math.round(x+dx*s),cy=Math.round(y+dy*s),a=Math.max(2,rx*s),b=Math.max(2,ry*s);
        for(let xx=Math.floor(-a);xx<=a;xx++){
          const r=xx/a,depth=Math.sqrt(Math.max(0,1-r*r));
          const bump=noise(xx,2,n)*1.2*s+noise(xx,4,n+38)*1.1*s;
          const crown=cy-Math.max(0,Math.round(b*depth+bump)),base=cy+Math.max(0,Math.round(b*.72*depth+noise(xx,3,n+611)*1.1*s));
          for(let yy=crown;yy<=base;yy++){
            const light=(yy-crown)/Math.max(2,base-crown), fleck=hash((cx+xx)>>1,yy>>1,n);
            const nearestTip=light+noise(xx,4,n+34)*.18+Math.max(0,r)*.20;
            let tone=nearestTip<.17?3:nearestTip<.49?2:nearestTip<.82?1:0;
            if(fleck>.84&&light<.78)tone=Math.min(4,tone+1);
            if(fleck<.17&&light>.23)tone=Math.max(0,tone-1);
            const petal=!green&&tone>=3&&hash(xx,yy,n)>.915;
            fg.dot(cx+xx,yy,petal?pal[4]:pal[tone],petal?38:8);
          }
        }
      }
      canopy(-11,-22,8,6,31);canopy(-5,-26,9,7,76);
      canopy(9,-24,10,7,241);canopy(16,-24,6,4,17);
      canopy(-1,-31,9,6,158);canopy(5,-29,9,6,57);
      canopy(-13,-25,7,5,95);canopy(-6,-28,7,5,83);
      canopy(11,-28,7,5,22);canopy(2,-33,7,5,341);
      if(!green){
        for(let k=0;k<6;k++){
          const dx=(rng()-.5)*29*s,dy=-(5+rng()*10)*s;
          fg.dot(x+dx,y+dy,'de9fb6',38);
        }
      }
      fg.endTree();
    }
    const west=island(71,89,85,32,87),east=island(315,78,90,33,181);
    const stepping=island(210,117,34,12,55);
    island(172,133,17,6,72);island(249,102,13,6,32);
    bloomingTree(west.cx-4,west.topAt(west.cx-4),33);
    pineTree(fg,west.cx+22,west.topAt(west.cx+22),18,9,['395d50','477454','59865b','7a9c5c','9bad67'],rng);
    bloomingTree(east.cx+7,east.topAt(east.cx+7),38);
    bloomingTree(east.cx-20,east.topAt(east.cx-20),19,true);
    bloomingTree(28,heights[28],28,true);bloomingTree(396,heights[396],27);
    pineTree(fg,4,heights[4],25,13,['385f52','4c7458','568460','799c68','aeb970'],rng);
    pineTree(fg,373,heights[373],20,11,['395f53','447657','5a8459','739562','a8b370'],rng);
    // Fallen limbs along the western shore double as accessible building timber.
    for(let x=99;x<=110;x++){
      const y=heights[x]-1;
      fg.dot(x,y,'82654c',5);if(x>100&&x<109)fg.dot(x,y-1,x%4===0?'ba986f':'a58260',5);
    }
    fg.dot(103,heights[103]-3,'99785a',5);fg.dot(102,heights[102]-4,'b49168',5);
    // Water tumbles over the western lip of the highest shelf. All of it can be diverted.
    for(let k=0;k<10;k++)fg.dot(east.left+k,east.topAt(east.left+k)-1,k%4===0?'d4e6c8':'79c9c4',2);
    const wx=east.left-1,wy=east.topAt(east.left),fall=[];
    for(let y=wy;y<waterline;y++){
      const t=y-wy;
      if(t<46||t%13<9){fg.dot(wx,y,t%9<4?'9ddbd5':'71bbc2',2);fall.push(y*W+wx);}
      if(t<20||t%11<5){fg.dot(wx-1,y,t%6<2?'cbe4d4':'90c8cb',2);fall.push(y*W+wx-1);}
      if(t>68&&t%15===0){fg.dot(wx+1,y,'cbe1ce',2);fall.push(y*W+wx+1);}
    }
    for(let i=0;i<10;i++){const x=wx-5+i;fg.dot(x,waterline-(i%4===0?1:0),'d3e7d4',2);}
    for(let k=0;k<6;k++){const x=stepping.cx-7+k*3;fg.dot(x,stepping.topAt(x)-3,k%2?'f1bdc3':'ecc772',38);}
    for(const x of [120,124,129,132,136,310,315,318,321]) {
      const y=heights[x],h=4+Math.floor(rng()*5);
      fg.rect(x,y-h,1,h,'719350',8);if(rng()>.38)fg.rect(x,y-h-2,1,3,'9d8258',8);
    }
    for(const [x,y,span] of [[37,196,12],[75,213,19],[133,225,14],[294,215,14],[357,192,19],[402,209,11]]){
      for(let i=0;i<span;i++)if(rng()>.2)fg.rect(x+i,y-Math.floor(i*.32)+Math.round(noise(i,4,x)*2),1,1+Math.floor(rng()*2),rng()>.49?'b69579':'938273',24);
    }
    const anchor={x:east.left+1,y:wy,color:color('a2a994')};
    fg.dot(anchor.x+1,anchor.y,'c0ba9f',28);fg.dot(anchor.x,anchor.y+1,'838c83',28);
    // A visibly fixed three-pixel socket carries the real, removable loose
    // limestone spring stone. The limestone itself still obeys gravity.
    for(let dx=-1;dx<=1;dx++)fg.dot(anchor.x+dx,anchor.y+1,dx?'9883a9':'c7add5',201);
    fg.dot(anchor.x,anchor.y,anchor.color,28);
    return {anchor,outlet:{x:wx,y:wy},intake:{x:wx-3,y:waterline+1},fall};
  }
  function nursery(planes, fg, rng, variation, plantings) {
    const palette = biomes.valley;
    skyAndMountains(planes, palette, rng, variation);
    const sunX = 170 + Math.round(noise(84, 16, variation) * 12);
    for (let dy = -11; dy <= 11; dy++) {
      const chord = Math.floor(Math.sqrt(121 - dy * dy));
      planes.sky.span(sunX - chord, sunX + chord, 42 + dy, 'fff0bd');
    }
    const bank = [[0,122],[30,128],[57,145],[82,151],[142,151],[163,156],[184,173],
      [208,185],[232,184],[256,177],[281,157],[300,150],[335,148],[365,139],[394,125],[416,122]];
    const heights = new Int16Array(W), waterline = 161;
    const rock = ['726765','806f67','89796c','675e61','796c67'];
    const dirt = ['98704d','a37d56','89694e','b08a59'];
    const loam = ['74533b','825f42','926b48','70553e'];
    for (let x = 0; x < W; x++) {
      const field = (x >= 71 && x <= 150) || (x >= 291 && x <= 318);
      const height = Math.round(profile(x, bank) + (field ? 0 : noise(x, 8, variation + 16) * 1.5));
      heights[x] = height;
      const depth = Math.round(11 + noise(x, 12, 14) * 3);
      for (let y = height; y < H; y++) {
        const d = y - height, grain = hash(x, y, variation + 72);
        if (d >= depth) {
          const band = Math.floor((y + 3 * Math.sin(x / 21) + x * .11 + noise(x, 9, 9) * 2) / 5);
          const joint = Math.floor((x - y * .42) / 15);
          let c = rock[Math.floor(hash(joint, band, 49) * rock.length)];
          const strata = y + Math.round(4*Math.sin(x/39) + x*.12 + 2*noise(x,10,4));
          if (strata%23 < 2) c = mix(c, 'b99278', .48);
          if (grain > .93 || (strata%8 === 0 && hash(x>>2,band,4) > .68)) c = mix(c, 'c2ac8c', .25);
          if (d > 32) c = mix(c, '524e61', .18);
          fg.dot(x, y, c, 3);
        } else if (height >= waterline - 2) {
          fg.dot(x, y, grain > .75 ? 'a09c78' : '8e8c72', 3);
        } else if (field && d < 5) {
          const dry = x < 79;
          fg.dot(x, y, d === 0 && x % 9 < 2 ? 'b28f5c' : (dry ? dirt : loam)[Math.floor(grain * 4)], dry ? 4 : 37);
        } else if (!field && d < 2) {
          fg.dot(x, y, palette.turf[d ? 1 : grain > .77 ? 3 : 2], 8);
        } else fg.dot(x, y, dirt[Math.floor(hash(x >> 1, y, 22) * 4)], 4);
      }
      for (let y = waterline; y < height; y++) {
        const d = y - waterline;
        let c = mix('67c7b8', '32787e', Math.min(1, d / 18));
        if (d === 0 || (d % 5 === 1 && hash(x >> 2, y, 7) > .85)) c = mix(c, 'bfe1bd', .45);
        fg.dot(x, y, c, 2);
      }
    }
    // The old pollard has a forked trunk and curtains of leaves. Its timber
    // and every hanging frond are editable material in the world.
    const x = 43, foot = heights[x];
    fg.startTree(x,foot,113);
    for (let y = foot - 28; y < foot; y++) fg.rect(x - 1, y, 3, 1, y % 5 ? '66523f' : '826749', 5);
    for (let dx = -20; dx <= 20; dx++) {
      const branch = foot - 28 - Math.round(Math.sin(Math.abs(dx) / 21 * Math.PI) * 6);
      fg.rect(x + dx, branch, 1, 2, '655944', 5);
      const lobes = Math.max(0, 1-((dx+10)/14)**2, 1.13-((dx-2)/13)**2, .94-((dx-13)/11)**2);
      const crown = foot - 29 - Math.round(12 * Math.sqrt(lobes) + noise(dx,3,52)*1.5);
      const hem = foot - 22 + Math.floor(noise(dx,3,15)*3 + hash(dx,2,13)*6);
      for (let y = crown; y <= hem; y++) {
        if (y > foot-24 && dx % 4 === 0) break;
        if ((y === branch || y === branch + 1) && Math.abs(dx)<14) continue;
        const patch = hash(Math.floor((dx+y*.28)/3), Math.floor(y/3), 21);
        const c = y < crown + 2 ? 'b2c57a' : y < crown + 5 && patch>.34 ? '9ab96b' :
          y < foot-30 && patch>.28 ? '85a65e' : dx%4 && patch>.28 ? '689457' : '507a53';
        fg.dot(x + dx, y, c, 8);
      }
    }
    fg.endTree();
    for (const [px, tall] of [[8,39],[19,29],[367,25],[388,45],[406,36]])
      pineTree(fg, px, heights[px], tall, tall * .58, palette.pine, rng);
    for (const gx of [60,64,68,152,157,282,286,304,310,315,351,354]) {
      const top = heights[gx] - 3 - Math.floor(rng() * 4);
      fg.rect(gx, top, 1, heights[gx] - top, '658849', 8);
      fg.dot(gx-1, top+1, 'd48981', 38); fg.dot(gx, top, 'f5c69a', 38);
      fg.dot(gx+1, top+1, 'edab81', 38);
    }
    for (const [gx, brush] of [[73,38],[83,113],[94,116],[105,38],[119,38],[142,111]])
      plantings.push({x:gx, y:heights[gx]-1, brush});
    // A violet sliding gate carries one load of ochre-marked ordinary stone.
    const gate = 120;
    for (const gx of [319,332]) {
      fg.rect(gx, 86, 2, gate - 86, '897789', 201);
      fg.rect(gx, 85, 2, 1, 'd6bfa6', 201);
    }
    fg.rect(334, gate, 2, heights[334] - gate, '8b776a', 176);
    for (let gx = 321; gx < 332; gx++) {
      const top = 93 + Math.floor(Math.abs(326-gx) * .9);
      for (let y = top; y < gate; y++) {
        const tone = hash(gx >> 1, y, 5);
        fg.dot(gx, y, tone < .28 ? '9d826a' : tone < .64 ? 'b8a186' : '8d7e74', 3);
      }
    }
    fg.rect(317, gate, 20, 2, 'aa89ad', 201);
    fg.rect(317, gate, 20, 1, 'd2acc5', 201);
    for (const gx of [319,332]) {
      fg.rect(gx-1, 85, 4, 2, 'b69b79', 201);
      for (const y of [92,102,112]) {
        fg.rect(gx, y, 2, 2, '746a66', 201); fg.dot(gx, y, 'd7b988', 201);
      }
    }
    // A head of limestone feeds the little cascade from the pool's own intake.
    const outlet = {x:267,y:148}, anchor = {x:269,y:148,color:color('b8b5a1')}, fall=[];
    for (let gx=268; gx<=282; gx++) {
      const crest=149+Math.floor((gx-268)*.54);
      for(let y=crest; y<=heights[gx]; y++) {
        const ridge=(y+Math.floor(gx*.3))%5===0;
        fg.dot(gx,y, y===crest?'a8ac93':ridge?'737d74':'8d9485',178);
      }
    }
    fg.rect(268,149,4,1,'909584',178);
    fg.dot(anchor.x,anchor.y,anchor.color,28);
    for (let y=outlet.y; y<waterline; y++) {
      fg.dot(outlet.x,y,y%4===0?'c4ece0':'89d0c3',2);
      fall.push(y*W+outlet.x);
    }
    return {anchor,outlet,intake:{x:242,y:waterline+2},fall};
  }

  // All planes use world pixels. Both cloud decks repeat horizontally and use
  // the same offsets for their image and their transmitted light.
  class Atmosphere {
    constructor(layers, width, height) {
      this.layers = layers;
      this.width = width;
      this.shade = [layers.far, layers.near].map(plane => {
        const sums = new Uint16Array(width);
        for (let i = 0; i < plane.length; i++) if (plane[i]) sums[i % width]++;
        return Uint8Array.from(sums, n => Math.min(18, Math.round(n * 232 / height)));
      });
    }
    advance(tick) {
      const far = Math.floor(tick / 24) % this.width, near = Math.floor(tick / 8) % this.width;
      if (far === this.far && near === this.near) return false;
      this.far = far; this.near = near;
      return true;
    }
    sunlight(x, daylight) {
      const w = this.width;
      return daylight - Math.round(this.shade[0][(x + w - this.far) % w] * .45 +
        this.shade[1][(x + w - this.near) % w] * .8);
    }
    draw(pixels, weather) {
      if (this.drawnFar === this.far && this.drawnNear === this.near && this.weather === weather) return;
      this.drawnFar = this.far; this.drawnNear = this.near; this.weather = weather;
      const {sky, far, near, land} = this.layers, w = this.width;
      const tones = weather === 'clear' ? null : new Map();
      const snow = weather === 'snow';
      for (let row = 0; row < pixels.length; row += w) {
        let f = (w - this.far) % w, n = (w - this.near) % w;
        for (let x = 0; x < w; x++) {
          const i = row + x, c = land[i] || near[row+n] || far[row+f] || sky[i];
          if (tones && !tones.has(c)) tones.set(c, mix(c, snow ? 'd5e0e6' : '617a86', snow ? .36 : .48));
          pixels[i] = tones ? tones.get(c) : c;
          if (++f === w) f = 0;
          if (++n === w) n = 0;
        }
      }
    }
  }
  function generate(preset='valley',width=W,height=H,seed) {
    const palette=biomes[preset]||biomes.valley;
    const defaultSeed=preset==='nursery'?621:preset==='hanging'?1729:preset==='frost'?985:preset==='volcanic'?738:512;
    const seedNumber=seed===undefined?defaultSeed:seed;
    if(!Number.isInteger(seedNumber)||seedNumber<0||seedNumber>0xffffffff)throw new Error('世界种子必须是 0 至 4294967295 之间的整数');
    const variation=seedNumber===defaultSeed?0:(seedNumber||1);
    const rng=random(seedNumber);
    const layers = {}, planes = {};
    for (const name of ['sky','far','near','land']) {
      layers[name] = new Uint32Array(W*H);
      planes[name] = surface(layers[name], null, name === 'far' || name === 'near');
    }
    const sourceColors=new Uint32Array(W*H), sourceCells=new Uint8Array(W*H);
    const fg=surface(sourceColors,sourceCells), plantings=[];
    let spring;
    const supportPoints=[];
    if(preset==='empty') {
      for(let y=0;y<H;y++)planes.sky.span(0,W-1,y,mix(palette.sky[0],palette.sky[2],y/H));
    } else if(preset==='hanging') {
      spring=floatingScene(planes,fg,rng,variation,supportPoints);
    } else if(preset==='nursery') {
      spring=nursery(planes,fg,rng,variation,plantings);
    } else {
      skyAndMountains(planes,palette,rng,variation);
      earth(planes.land,fg,sourceColors,sourceCells,palette,preset,rng,variation);
    }
    const background=document.createElement('canvas');
    background.width=width; background.height=height;
    const context=background.getContext('2d');
    const data=context.createImageData(width,height);
    const rgba=new Uint32Array(data.data.buffer);
    let cells=sourceCells, colors=sourceColors;
    let skyLayers = layers;
    if(width!==W || height!==H) {
      skyLayers = {};
      for (const key of Object.keys(layers)) skyLayers[key] = new Uint32Array(width*height);
      cells=new Uint8Array(width*height); colors=new Uint32Array(width*height);
      const sourceFall=new Set(spring?.fall),fall=[];
      for(let y=0;y<height;y++)for(let x=0;x<width;x++){
        const from=Math.floor(y*H/height)*W+Math.floor(x*W/width), to=y*width+x;
        for (const key of ['sky','far','near','land']) skyLayers[key][to] = layers[key][from];
        cells[to]=sourceCells[from];colors[to]=sourceColors[from];
        if(sourceFall.has(from))fall.push(to);
      }
      if(spring){
        const anchorIndex=colors.findIndex((c,i)=>c===spring.anchor.color&&cells[i]===28);
        const scale=p=>({x:Math.min(width-1,Math.ceil(p.x*width/W)),y:Math.min(height-1,Math.ceil(p.y*height/H))});
        spring=anchorIndex<0?undefined:{anchor:{x:anchorIndex%width,y:Math.floor(anchorIndex/width),color:spring.anchor.color},outlet:scale(spring.outlet),intake:scale(spring.intake),fall};
      }
    }
    for (let i = 0; i < rgba.length; i++) rgba[i] = skyLayers.land[i] || skyLayers.near[i] || skyLayers.far[i] || skyLayers.sky[i];
    context.putImageData(data,0,0);
    // Build visible wall masonry in the canonical grid, then sample it exactly
    // like the terrain. The native coordinates are also used to migrate old,
    // untouched island cores. Repainted soil can never become fixed on restore.
    const masonry=new Map(),legacyMasonry=new Map(),shelves=new Set();
    function findSocket(px,py){
      let hit=-1,score=Infinity;
      for(let y=Math.max(0,py-5);y<=Math.min(H-1,py+5);y++)for(let x=Math.max(0,px-5);x<=Math.min(W-1,px+5);x++){
        const i=y*W+x,id=sourceCells[i];if(id!==3&&id!==4&&id!==8)continue;
        const rank=(x-px)**2+(y-py)**2+(id===8?100:0)+((x%2||y%2)?250:0);
        if(rank<score){hit=i;score=rank;}
      }
      return hit;
    }
    function addMasonry(map,hit,legacyCore){
      if(hit<0)return;
      for(let dy=0;dy<2;dy++)for(let dx=-2;dx<=2;dx++){
        const i=hit+dy*W+dx;if(![3,4,8].includes(sourceCells[i]))continue;
        map.set(i,{oldId:sourceCells[i],oldColor:sourceColors[i],legacyCore,
          color:color((dx+2+dy*2)%4===0?'705e81':dy?'9883a9':'c7add5'),core:hit});
      }
    }
    for(const p of supportPoints){
      const px=Math.round(p.x),hit=findSocket(px,Math.round(p.foot??p.y));
      if(hit<0)continue;
      const postX=hit%W,postY=Math.floor(hit/W),deck=Math.min(postY-1,Math.round(p.deck));
      if(p.width>=22&&deck>=0){
        const nativeGround=i=>[3,4,8].includes(sourceCells[i]);
        for(let y=deck;y<postY;y++)for(let dx=-2;dx<=2;dx++){
          const i=y*W+postX+dx;if(nativeGround(i))shelves.add(i);
        }
        const levels=new Set([deck,postY-1]);
        for(let y=deck+7;y<postY-2;y+=7)levels.add(y);
        for(const y of levels){
          let span=0;
          for(let dx=1;dx<=p.width*.43;dx++){
            if(!nativeGround(y*W+postX-dx)||!nativeGround(y*W+postX+dx))break;
            span=dx;
          }
          for(let dx=-span;dx<=span;dx++)shelves.add(y*W+postX+dx);
        }
      }
      const lx=Math.min(width-1,Math.round(p.x*width/W)),ly=Math.min(height-1,Math.round(p.y*height/H));
      let previous=-1,previousScore=Infinity;
      for(let yy=Math.max(0,ly-Math.ceil(5*height/H));yy<=Math.min(height-1,ly+Math.ceil(5*height/H));yy++){
        for(let xx=Math.max(0,lx-Math.ceil(5*width/W));xx<=Math.min(width-1,lx+Math.ceil(5*width/W));xx++){
          const j=yy*width+xx,id=cells[j];
          if(![3,4,8].includes(id))continue;
          const rank=(xx-lx)**2+(yy-ly)**2+(id===8?100000:0);
          if(rank<previousScore){previous=j;previousScore=rank;}
        }
      }
      const legacyCore={index:previous,id:cells[previous],color:colors[previous]};
      addMasonry(masonry,hit,legacyCore);
      // Historical imports must locate the previously authored socket and
      // protect any player edit there, independently of the newer footings.
      addMasonry(legacyMasonry,findSocket(px,Math.round(p.y)),legacyCore);
    }
    const legacyWallSites=[],marks=new Map();
    for(let i=0;i<cells.length && masonry.size;i++){
      const x=i%width,y=Math.floor(i/width),from=Math.floor(y*H/height)*W+Math.floor(x*W/width);
      const wall=masonry.get(from);
      if(!wall&&shelves.has(from)){
        cells[i]=178;
        colors[i]=mix(colors[i],(from%W+2*(Math.floor(from/W)%3))%7===0?'514954':'9c9294',.48);
      }
      const legacy=legacyMasonry.get(from);
      if(legacy)legacyWallSites.push({index:i,oldId:legacy.oldId,oldColor:legacy.oldColor,color:legacy.color,core:legacy.legacyCore});
      if(!wall)continue;
      cells[i]=201;colors[i]=wall.color;
      if(!marks.has(wall.core)||from===wall.core)marks.set(wall.core,{index:i,id:201,color:wall.color});
    }
    const supportAnchors=[...marks.values()];
    const nativeTrees=fg.trees.map(p=>({x:Math.max(0,Math.min(width-1,Math.floor(p.x*width/W))),
      y:Math.max(0,Math.min(height-1,Math.floor(p.y*height/H))),kind:p.kind,pixels:[]}));
    for (let i=0;i<cells.length;i++) {
      const x=i%width, y=Math.floor(i/width), source=Math.floor(y*H/height)*W+Math.floor(x*W/width);
      const owner=fg.owners[source];
      if (owner && [5,8,38].includes(cells[i])) nativeTrees[owner-1].pixels.push([i,cells[i],colors[i]]);
    }
    return {background,skyLayers,cells,colors,nativeTrees,seed:seedNumber,spring,supportAnchors,legacyWallSites,
      nursery: preset === 'nursery' ? {
        bed: {x: Math.floor(130*width/W), y: Math.floor(138*height/H)},
        gate: {left:Math.ceil(317*width/W), right:Math.ceil(337*width/W)-1,
          top:Math.ceil(120*height/H), bottom:Math.ceil(122*height/H)-1},
      } : null,
      plantings:plantings.map(p => ({x:Math.floor(p.x*width/W),y:Math.floor(p.y*height/H),brush:p.brush})),
      ambientTemperature:preset==='frost'?-30:preset==='volcanic'?45:20};
  }
  window.MatterLandscape={generate,Atmosphere};
})();
