'use strict';

// Shared physical fixture for the field-guide experiments. Direct writes represent
// harvested, mature specimens. The seed paths below always sow via the player's brush.
const seedExperiments={
  germination:[7,4],bloom:[7,37],mycelium:[42,15],
  'contact-37-105':[105,37],'contact-105-155':[105,155],'contact-15-110':[110,15],
  'contact-15-115':[115,15],'contact-117-133':[117,133],'contact-15-119':[119,15],
  'contact-35-123':[123,35],'contact-35-125':[125,35],'contact-37-157':[157,37],
  'contact-37-165':[165,37],'contact-155-170':[170,155],'contact-42-132':[42,132],
  'contact-128-191':[191,128]
};
const baseBiology=['germination','bloom','reseed','mossbed','algae','mycelium','sporulate'];
function cultivate(engine,recipe,reverse=false) {
  const x=reverse?5:4,y=5,p=y*engine.width+x,n=p+(reverse?-1:1);
  engine.rules.gravity=0;
  if(seedExperiments[recipe.id]) {
    const [seed,soil]=seedExperiments[recipe.id];
    engine.write(p+engine.width,soil);
    // Side irrigation hydrates the propagule; simulate the second constituent listed
    // for marine seeds with brine and for all others with fresh water.
    engine.write(n,soil===35?35:2);
    engine.paint(x,y,0,seed);
  } else {
    const [a,b]=recipe.inputs;
    engine.write(p+engine.width,recipe.id==='mossbed'?3:37);
    engine.write(n+engine.width,recipe.id==='mossbed'?3:37);
    if(recipe.inputs.includes(12)) {
      const steam=a===12?p:n;
      for(let dx=-1;dx<=1;dx++)engine.write(steam-engine.width+dx,19);
      engine.write(steam+(steam===n?(reverse?-1:1):(reverse?1:-1)),19);
      // Mature the mushroom before admitting a brief puff of steam. Steam may
      // condense much sooner than a newly placed cap can finish developing.
      engine.write(a===12?n:p,a===12?b:a);
      for(let tick=0;tick<28;tick++)engine.step();
      engine.write(steam,12);
      return {first:p,second:n};
    }
    engine.write(p,a);engine.write(n,b);
  }
  return {first:p,second:n};
}

module.exports={cultivate,baseBiology};
