/* Planting profiles and ordered shoot development, shared by tools and living roots. */
(() => {
  'use strict';
  const WOOD = 5, LEAF = 8, FLOWER = 38;
  const native = new Map(),
    crops = new Map();
  function crop(brush, grain, kind, bed = 'land') {
    crops.set(brush, { grain, kind, bed });
    if (brush === grain) native.set(grain, kind);
  }
  crop(7, 7, 7);
  crop(8, 7, 8);
  crop(38, 7, 38);
  crop(18, 42, 18, 'moss');
  crop(39, 7, 39, 'fresh');
  crop(42, 42, 43, 'fungus');
  crop(43, 42, 43, 'fungus');
  crop(105, 105, 106);
  crop(106, 105, 106);
  crop(110, 110, 111);
  crop(111, 110, 111);
  crop(112, 110, 112);
  crop(113, 7, 113);
  crop(114, 7, 114);
  crop(115, 115, 116);
  crop(116, 115, 116);
  crop(117, 117, 118);
  crop(118, 117, 118);
  crop(119, 119, 120);
  crop(120, 119, 120);
  crop(121, 119, 121);
  crop(122, 7, 122, 'fresh');
  crop(123, 123, 124, 'marine');
  crop(124, 123, 124, 'marine');
  crop(125, 125, 126, 'marine');
  crop(126, 125, 126, 'marine');
  crop(127, 42, 127, 'moss');
  crop(129, 42, 129, 'fungus');
  crop(130, 42, 130, 'fungus');
  crop(131, 42, 131, 'fungus');
  crop(157, 157, 158);
  crop(158, 157, 158);
  crop(165, 165, 166);
  crop(166, 165, 166);
  crop(170, 170, 171);
  crop(171, 170, 171);
  crop(182, 42, 182, 'moss');
  crop(190, 42, 190, 'moss');
  crop(191, 191, 192, 'fungus');
  crop(192, 191, 192, 'fungus');
  const livingWood = 0xff497c64;
  const names = {7:'草籽 野花种子',8:'草 草坪 牧草 草丛',38:'花种 野花',105:'橡树 树种',
    106:'橡树 树苗',110:'松树 针叶树',111:'松树 针叶树',113:'柳树 垂柳',114:'柳树 垂柳',116:'蕨类 蕨草'};
  // Each row is a growth frame. Coordinates are relative to the original bud.
  // Parent 0 is the bud; subsequent numbers refer to earlier nodes in order.
  function shootForm(spacing, colors, frames) {
    const nodes = [null];
    const stages = frames.map(frame => frame.map(([x, y, parent, id = LEAF]) => {
      const tip = {x, y, parent, id, index:nodes.length,
        color: id === WOOD ? livingWood : colors[(nodes.length - 1) % colors.length]};
      nodes.push(tip);
      return tip;
    }));
    return {spacing, nodes, stages};
  }
  const willowForm = shootForm(9, [0xff59965e, 0xff78b19a], [
    [[0,-1,0,WOOD]], [[-1,-2,1],[1,-2,1]], [[-2,-2,2],[0,-3,2],[2,-2,3]],
    [[-3,-1,4],[3,-1,6]], [[-3,0,7],[3,0,8]], [[-3,1,9],[3,1,10]],
  ]);
  const fernForm = shootForm(7, [0xff57984c, 0xff68b77a], [
    [[0,-1,0]], [[-1,0,0],[1,0,0]], [[-2,-1,2],[2,-1,3]],
    [[-1,-2,1],[1,-2,1]], [[0,-3,6]],
  ]);
  const pineForm = shootForm(7, [0xff567043, 0xff718c5b], [
    [[0,-1,0,WOOD]], [[-1,0,0],[1,0,0],[0,-2,1,WOOD]], [[-2,1,2],[2,1,3]],
    [[-1,-2,4],[1,-2,4]], [[0,-3,4]], [[0,-4,9]],
  ]);
  const flowerForm = shootForm(3, [0xffaea0f0, 0xff9293e7, 0xffbbdcff], [
    [[-1,0,0,FLOWER],[1,0,0,FLOWER]], [[0,-1,0,FLOWER]],
  ]);
  const shootForms = new Map([[113,willowForm],[114,willowForm],[116,fernForm],[111,pineForm],[FLOWER,flowerForm]]);
  const maxSpacing = Math.max(...Array.from(shootForms.values(), form => form.spacing));
  // The species ID and one-based node number form a stable organ code in v4 seeds.
  const organs = new Map();
  for (const [kind, form] of shootForms) {
    for (const node of form.nodes.slice(1)) organs.set(kind*256+node.index, {kind, form, node});
  }
  window.MatterPlantSpecies = Object.freeze({crops, native, shootForms, organs, livingWood, maxSpacing, names});
})();
