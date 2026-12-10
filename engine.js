/* Matterseed's editable matter grid. Each cell owns its material and its pixel color. */
(() => {
  'use strict';

  // The browser loads these classic scripts first. Node tests exercise the same engine.
  if (typeof module !== 'undefined' && module.exports) {
    require('./fields.js');
    require('./pollution.js');
    require('./physics.js');
    require('./botany.js');
    require('./vegetation.js');
    require('./thermal.js');
    require('./respiration.js');
    require('./fluids.js');
    require('./support.js');
    require('./displacement.js');
    require('./foliage.js');
    require('./geology.js');
  }
  const physics = window.MatterPhysics;

  const AIR = 0, SAND = 1, WATER = 2, STONE = 3, SOIL = 4, WOOD = 5;
  const FIRE = 6, SEED = 7, LEAF = 8, LAVA = 9, ICE = 10, OIL = 11;
  const STEAM = 12, SALT = 13, CRYSTAL = 14, MUD = 15, ASH = 16;
  const SNOW = 17, MOSS = 18, GLASS = 19, SMOKE = 20, EMBER = 21;
  const CLAY = 22, OBSIDIAN = 23, METAL = 24;
  const GRAVEL = 25, CHALK = 26, SANDSTONE = 27, LIMESTONE = 28, COAL = 29, CHARCOAL = 30;
  const RUST = 31, COPPER = 32, IRON = 33, MOLTEN = 34, BRINE = 35, SPRING = 36;
  const LOAM = 37, FLOWER = 38, ALGAE = 39, LITTER = 40, COMPOST = 41, SPORE = 42;
  const MYCELIUM = 43, PEAT = 44, WAX_LIQUID = 45, WAX = 46, CLOUD = 47, RAINCLOUD = 48;
  const SPORE_DUST = 49, CERAMIC = 50, PUMICE = 51, BASALT = 52;

  const records = [
    ['空气', 'Air', '气体', '气体', '可容纳其他物质的空间。', '91b7c8'],
    ['沙子', 'Sand', '地质', '颗粒', '细小的砂砾会沿坡面堆积，遇水形成湿泥，接触熔岩时熔成玻璃。', 'dfba73 f7d798 cfa160 eac67e'],
    ['水', 'Water', '液体', '液体', '沿地势流向低处，可以滋养种子、浸软泥土，也能冷却熔岩。', '4ba9df 61b7dc 399aca 51b1db'],
    ['岩石', 'Stone', '地质', '颗粒', '沉重的石粒会沿坡滚落，在水中沉底。挖开底层后，堆积的岩石会塌落。', '8592a2 a6b2be 788895 657484'],
    ['泥土', 'Soil', '地质', '颗粒', '土粒落在地面堆成斜坡，挖去底层会塌落。水渗入裸露土壤后会形成泥浆。', '936747 a5744d 81563c 72503d'],
    ['木材', 'Wood', '生命', '固体', '树干可以搭桥、分流。遇火后，它会留下发热的余烬。', 'a37145 c09054 98603b 795237'],
    ['火焰', 'Fire', '能量', '能量', '短暂跃动的火苗。靠近木材或油面时，会引燃相邻的燃料。', 'ffa94d f9d873 f98737 f05c36'],
    ['种子', 'Seed', '生命', '颗粒', '播进湿润的土里。温度与光照适宜时，种子将生根、抽芽、展叶。肥土能支持开花。', 'a4ad60 c7ca7f 878e49 ac9957'],
    ['绿叶', 'Leaf', '生命', '固体', '绘制时播下叶株种子。种粒落在湿土后抽出茎和绿叶，成熟的叶片能供动物采食。', '77a953 8cb75a 639c52 52834b'],
    ['熔岩', 'Lava', '液体', '液体', '缓慢移动的灼热岩浆。遇水骤冷成黑曜石，也能将沙子熔成玻璃。', 'fa753c ff9f42 e64e37 fbc45e'],
    ['冰', 'Ice', '地质', '固体', '冻结的水可以铺成冰桥。用热量融冰，也可以让盐在冰面开出水路。', '91d5e4 b9e9ee 86cadf 73b9d1'],
    ['油', 'Oil', '液体', '液体', '油会浮在水面。油面刚点燃时，附近的空气中会闪出一圈亮焰，随后火势沿相连的油层蔓延。', '977444 b18d52 806442 685539'],
    ['蒸汽', 'Steam', '气体', '气体', '温热的水汽向上漂浮，遇冰会凝结成水滴。', 'c5dce0 d3e6e5 adced8 bad4dc'],
    ['盐', 'Salt', '地质', '颗粒', '细白的晶粒能够融化冰雪，重新释放液态水。', 'e3dddd f9f1e3 d3d0d9 e8e6d8'],
    ['水晶', 'Crystal', '地质', '固体', '带有棱面的晶体。在水汽中，它的边缘会结出新的晶簇。', 'ac8ce0 cca4ed 9671c9 8065b3'],
    ['泥浆', 'Mud', '液体', '黏液', '浸水的土壤会缓缓淌落，遇火烘干后会形成黏土。', '8c6a4b a07c54 795c47 765942'],
    ['灰烬', 'Ash', '地质', '颗粒', '木余烬和草叶每燃尽五格留下一格轻灰。灰会沿坡堆积，遇水沉降为泥浆。', '959094 aba6a5 807e86 696b75'],
    ['雪', 'Snow', '地质', '颗粒', '松软的白色晶粒会轻轻飘落，受热后重新融为水。', 'e4f3f1 f2f6ed d0e7ec c3dee5'],
    ['苔藓', 'Moss', '生命', '固体', '细密的绿色植被。附近有水时，它能沿岩面长出新的绒毯。', '8ba768 a0b76e 729556 648457'],
    ['玻璃', 'Glass', '地质', '固体', '由熔融沙粒形成的透亮固体，适合给水渠筑起边墙。', 'a5d5ca c7e5d9 87beb7 73aba8'],
    ['烟', 'Smoke', '气体', '气体', '燃烧产生的轻烟会上浮、扩散并逐渐消散。', '837e90 95909d 756f85 686677'],
    ['余烬', 'Ember', '能量', '固体', '缓慢冷却的炭火，仍能点燃枝叶。用水可以让它熄灭。', 'de7953 f19a62 b65d4a 854a45'],
    ['黏土', 'Clay', '地质', '黏聚颗粒', '泥浆烘干后留下的黏土颗粒能堆出较陡的坡面。在熔岩旁会烧结为岩石。', 'bc8265 d29a77 ab755e 986754'],
    ['黑曜石', 'Obsidian', '地质', '固体', '熔岩急速冷却形成的深色岩石，断面带有细微紫光。', '6b5c80 847391 5b536e 48445d'],
    ['金属', 'Metal', '地质', '固体', '金属能传热。试着加热一段金属条，再观察另一端的冰块。', 'aab2bc c6cbd1 909ba8 778391'],
    ['砾石', 'Gravel', '地质', '颗粒', '粗重的石粒会沉入水底，与细沙压实成砂岩。', '979087 b3a698 847e79 736f6e'],
    ['粉笔灰', 'Chalk dust', '地质', '颗粒', '细白的矿物粉末会在水中沉积，渐渐结出石灰岩。', 'e5ddcc f0e9d4 d0c9be c3c2b8'],
    ['砂岩', 'Sandstone', '地质', '固体', '颗粒胶结成的岩石，水沿其边缘流动时可冲刷出细沙。', 'c5956c dcb384 b38361 a97b5c'],
    ['石灰岩', 'Limestone', '地质', '固体', '富含矿物的浅色岩层，可以把流经表面的清水转成矿泉水。', 'c4bba3 d4ceb8 aea78e b9b29b'],
    ['煤', 'Coal', '地质', '固体', '地层中的黑色燃料。接触热源后会缓慢燃成余烬。', '454a54 5c5e6a 383e48 4c4d58'],
    ['木炭', 'Charcoal', '地质', '颗粒', '疏松的黑色炭粒会滚落堆积，也可以过滤矿泉水。', '55505a 65626a 47434c 393a41'],
    ['锈', 'Rust', '地质', '颗粒', '潮湿铁面掉下的锈屑。熔岩能够把锈屑熔成金属液。', 'b46443 cb7a51 a0543b 8c4d38'],
    ['铜', 'Copper', '地质', '固体', '红色的导热金属。用它把热量从火边传到远处的冰块。', 'c68966 d89c77 b47a5d a26349'],
    ['铁', 'Iron', '地质', '固体', '普通火能使铁表面红热。持续用加热笔或通电的电热炉供热，铁在 1538°C 吸热熔化。盐水会使铁生锈。', '8d98a5 adb4bb 75818d 626f7d'],
    ['熔融金属', 'Molten iron', '液体', '液体', '直接放置的是铁水，可在模槽中放热凝固为铁。由铜或通用金属熔出的液滴会保留原材质。', 'ffc77e ffe1a1 f6ae67 ef8f52'],
    ['盐水', 'Brine', '液体', '液体', '接触盐水的清水、矿泉水和露珠会逐层变成盐水。加热盐水可重新收集盐。', '669dbd 78adc7 5691b6 4985aa'],
    ['矿泉水', 'Mineral water', '液体', '液体', '流经石灰岩的清水，在晶体旁能沉淀出新的矿物。', '72bfb6 88cec0 67b4b0 589f9f'],
    ['肥土', 'Loam', '生命', '颗粒', '湿润堆肥形成的肥沃土粒会沿坡落下。种子落在土层上可以生根、开花。', '715a41 896d49 624e3c 594938'],
    ['花', 'Flower', '生命', '固体', '绘制时播下花种。把它播在湿润的肥土表面，等幼株生根、长叶、开花，再浇水结籽。', 'e69cb1 f1bbbe d883a0 c9718e'],
    ['藻', 'Algae', '生命', '固体', '可以在淡水边缘延伸的绿色藻群，离开水体并加热后会枯萎。', '64a37c 79b187 52906f 458768'],
    ['枯叶', 'Leaf litter', '生命', '颗粒', '落下的叶片可以燃烧，也能在菌丝附近慢慢分解成堆肥。', 'bd9156 d5a664 aa794d 976748'],
    ['堆肥', 'Compost', '生命', '颗粒', '碎叶分解留下的有机颗粒，吸水后会成为可供花芽生长的肥土。', '806449 927755 73563e 624c3c'],
    ['孢子', 'Spore', '生命', '颗粒', '落在潮湿泥土上的微小孢子会萌发出菌丝。', 'c0ac8e d3c1a0 ae9985 a18c77'],
    ['菌丝', 'Mycelium', '生命', '固体', '浅色的细密菌丝会分解邻近枯叶，并在水汽中散出孢子尘。', 'd4c2ae e3d4be c8b6ab b7a599'],
    ['泥炭', 'Peat', '地质', '固体', '长期浸透的有机层。烘热这些深色土块，会留下可燃的炭粒。', '655740 7c684c 584b3b 4b4338'],
    ['熔蜡', 'Molten wax', '液体', '液体', '温热的蜡会慢慢流动，在冰面上凝成固态蜂蜡。', 'e8b86d f2ca82 dba45e ca9453'],
    ['蜂蜡', 'Beeswax', '地质', '固体', '受热时会融化，可反复熔铸出不同形状。', 'e9c480 f4d99b dcb674 c8a164'],
    ['白云', 'Cloud', '气体', '气体', '缓慢漂移的云团会收集蒸汽，饱和后凝成雨云。', 'e0ece9 f4f4e8 d4e3e6 c3d7dd'],
    ['雨云', 'Rain cloud', '气体', '气体', '沉重的云团会向下方释放水滴，降雨后逐渐消散。', '9cafb8 b2c1c6 8a9dae 8797a8'],
    ['孢子尘', 'Spore dust', '气体', '气体', '轻盈的孢子尘在空中漂浮，触到水珠时沉降为孢子。', 'c4c889 dbd9a1 afba79 a1af71'],
    ['陶瓷', 'Ceramic', '地质', '固体', '将泥料靠着灼热的金属烧制，可得到坚固的陶瓷壁。', 'c9a991 e2c8ac b99582 a78778'],
    ['浮石', 'Pumice', '地质', '颗粒', '多孔的轻石会落在水面。在熔岩中会重新熔融。', 'a5a39d bdbbb0 969490 838486'],
    ['玄武岩', 'Basalt', '地质', '固体', '熔岩冷却留下的深色基岩，适合修筑岩壁和水池。', '636975 79808b 565c69 4a525d']
  ];
  const extras = window.MatterCatalog || {materials: [], reactions: []};
  for (const material of extras.materials) {
    if (material.id !== records.length || material.id > 255) throw new Error('扩展材质编号不连续');
    records.push([material.name, material.english, material.category, material.state,
      material.description, material.swatches.join(' ')]);
  }
  const pack = (r, g, b) => (r | (g << 8) | (b << 16) | (255 << 24)) >>> 0;
  const parse = hex => pack(parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16));
  const palettes = records.map(row => row[5].split(' ').map(parse));
  // Saved pigments also include hand-coloured frost terrain. Apply one display
  // tint to every ID-10 particle without repainting its stored color on load.
  const iceChannel = Uint8Array.from({length:256}, (_,value) => Math.round(value + (255 - value) * 0.20));
  const iceAppearance = color => pack(iceChannel[color & 255], iceChannel[(color >>> 8) & 255], iceChannel[(color >>> 16) & 255]);
  const iceSwatch = '#' + [0,8,16].map(shift =>
    iceChannel[(palettes[ICE][0] >>> shift) & 255].toString(16).padStart(2,'0')).join('');
  const elements = records.map(([name, english, category, state, description, swatches], id) => ({
    id, name, english, category, state, description, color: id===ICE ? iceSwatch : '#' + swatches.split(' ')[0]
  }));

  const recipes = [
    ['germination', '种子萌发', [SEED, WATER], LEAF, '把种子落在有光的土面，用水润湿根部。经过生根与抽芽阶段后，茎尖将展开新叶。'],
    ['quench', '熔岩骤冷', [LAVA, WATER], OBSIDIAN, '把水引到熔岩旁，骤冷的熔岩会结成黑曜石并放出蒸汽。'],
    ['vitrify', '熔沙成玻', [SAND, LAVA], GLASS, '让流沙落到熔岩表面，沙粒会熔结成玻璃。'],
    ['desiccate', '干土沙化', [SOIL], SAND, '持续加热泥土，先蒸发其中水分，再将干土加热到耐热上限。'],
    ['earthmelt', '地层熔融', [SAND], LAVA, '持续加热干沙，直到超过耐热上限，沙层将熔融为岩浆。'],
    ['loam', '土壤吸水', [SOIL, WATER], MUD, '让水渗进泥土，观察土壤变成黏稠的泥浆。'],
    ['wet-sand', '沙水成泥', [SAND, WATER], MUD, '把水引到沙粒上。水渗入后，两者合成一格含水湿泥。'],
    ['boil', '沸腾', [WATER, FIRE], STEAM, '接触火焰或持续加热时，液态水会变成上升的蒸汽。'],
    ['condense', '冷凝', [STEAM, ICE], WATER, '在蒸汽上方放置冰层，收集凝结的水滴。'],
    ['thaw', '春融', [ICE, FIRE], WATER, '用火焰或加热工具融开冰块，让水重新流淌。'],
    ['freeze', '结冰', [WATER], ICE, '用冷却工具轻扫水面，形成坚实的冰层。'],
    ['brine', '盐融冰雪', [SALT, ICE], WATER, '把细盐洒在冰块或积雪上，融出一条水道。'],
    ['char', '木材炭化', [WOOD, FIRE], EMBER, '点燃一块木材，它会先变成仍有热度的余烬。'],
    ['oilfire', '油面燃烧', [OIL, FIRE], FIRE, '让火苗接触油面。注意刚点燃时的亮焰，以及随后逐段蔓延的火线。'],
    ['extinguish', '余烬熄灭', [EMBER, WATER], ASH, '用水浇熄余烬会冒出蒸汽。木余烬按植物燃尽量累计留下少量灰。'],
    ['dry', '烘干泥浆', [MUD, FIRE], CLAY, '在火边烘干泥浆，软泥会逐渐定形成黏土。'],
    ['kiln', '黏土烧结', [CLAY, LAVA], STONE, '让黏土与熔岩接触，高热会将它烧结成岩石。'],
    ['settle', '灰烬沉降', [ASH, WATER], MUD, '用水冲洗灰烬，让它沉降成一层泥浆。'],
    ['crystallize', '水晶增生', [CRYSTAL, STEAM], CRYSTAL, '将蒸汽送到晶体边缘，水汽会析出一簇新晶体。'],
    ['mossbed', '苔毯扩张', [MOSS, WATER], MOSS, '将水引到紧邻岩石的苔藓边，让新苔沿石面长出。'],
    ['conduction', '金属导热', [METAL, ICE], WATER, '加热金属的一端，让沿金属传来的热量融化冰块。'],
    ['lithify', '砂砾胶结', [GRAVEL, SAND], SANDSTONE, '将沙子倾倒在砾石间，让颗粒挤压胶结。'],
    ['erode', '水蚀砂岩', [SANDSTONE, WATER], SAND, '水流能从砂岩边缘慢慢剥落砂砾。'],
    ['chalkbed', '石灰沉积', [CHALK, WATER], LIMESTONE, '把粉笔灰放入水中，沉积出一片浅白岩层。'],
    ['mineralize', '矿泉出露', [LIMESTONE, WATER], SPRING, '让水贴着石灰岩流动，溶入细微的矿物。'],
    ['filter', '木炭过滤', [CHARCOAL, SPRING], WATER, '让矿泉水通过木炭层，滤出清水。'],
    ['dissolve', '盐晶溶解', [SALT, WATER], BRINE, '将盐投入水中，观察淡水变为盐水。'],
    ['brine-mixing','咸淡水混合',[BRINE,WATER],BRINE,'使盐水与淡水共边，连通的清水、矿泉水或露珠将从接触面逐层转为盐水。'],
    ['saltpan', '盐田结晶', [BRINE, FIRE], SALT, '加热盐水，蒸发水分后重新取得盐晶。'],
    ['oxidize', '盐水锈蚀', [IRON, BRINE], RUST, '用盐水浸润铁块，使铁表面逐步锈蚀。'],
    ['smelt', '矿砂熔融', [RUST, LAVA], MOLTEN, '将锈屑投入熔岩，加热成明亮的金属液。'],
    ['iron-remelt', '铁的回熔', [IRON], MOLTEN, '持续用加热笔或已供电的电热炉加热铁；达到 1538°C 后继续供热，完成熔化。'],
    ['cast', '金属铸形', [MOLTEN, WATER], IRON, '让铁水在模槽中冷却，或用冷却笔、冷水吸热；在 1538°C 凝固放热后留下热铁。'],
    ['coalbed', '煤层发热', [COAL, FIRE], EMBER, '使煤层接触火源，得到持久的炽热余烬。'],
    ['soilcycle', '堆肥还土', [COMPOST, WATER], LOAM, '让堆肥吸水，形成适合开花的肥土。'],
    ['bloom', '沃土开花', [SEED, LOAM], FLOWER, '在肥土上方播种，让土壤保持湿润，给枝条预留向上的空间。幼株展叶后会继续开花。'],
    ['reseed', '花落成种', [FLOWER, WATER], SEED, '为花朵浇水，使它们结出种子，并留下枯叶。'],
    ['algae', '藻群繁生', [ALGAE, WATER], ALGAE, '在清水边缘播入藻，观察藻群延伸。'],
    ['withering', '枝叶凋落', [LEAF, EMBER], LITTER, '将叶片靠近余烬烘干，收集落下的枯叶。'],
    ['decompose', '林地分解', [LITTER, MYCELIUM], COMPOST, '让枯叶触到菌丝，重新回到土壤循环。'],
    ['mycelium', '菌丝萌生', [SPORE, MUD], MYCELIUM, '让细小孢子落入潮湿的泥浆。'],
    ['sporulate', '孢子飞散', [MYCELIUM, STEAM], SPORE_DUST, '温暖的水汽会带起菌丝上的孢子尘。'],
    ['sporefall', '孢子沉降', [SPORE_DUST, WATER], SPORE, '水珠能够捕集飘浮的孢子尘。'],
    ['buried-wood', '埋木腐化', [WOOD, SOIL], 128, '将木材埋在至少四格湿润沉积层下，让它避光腐化成腐木。'],
    ['buried-leaves', '埋叶腐解', [LEAF, SOIL], LITTER, '把叶片长期埋入四格以上潮湿的沉积物，等待组织死亡并形成枯叶。'],
    ['peatbed', '泥炭沉积', [COMPOST, MUD], PEAT, '枯叶、腐木、腐殖质或堆肥在至少四格的湿润沉积盖层下，经过长期避光埋藏形成泥炭。'],
    ['coalification', '泥炭成煤', [PEAT, SOIL], COAL, '保持泥炭湿润，将其埋在至少九格厚的沉积层下。持续埋藏会逐渐形成煤。'],
    ['aquatic-silt', '藻质沉积', [ALGAE, SOIL], 133, '藻类或海草在四格以上潮湿盖层下死亡、分解并留下含水生有机质的细淤泥。'],
    ['organic-oil', '有机泥生油', [133, SOIL], OIL, '将含水生有机质的细淤泥埋在至少十格厚的盖层下，保持湿润和适温，等待其成熟生油。'],
    ['charcoal', '泥炭炭化', [PEAT, FIRE], CHARCOAL, '用火烘热泥炭，使它炭化。'],
    ['meltwax', '蜂蜡熔化', [WAX, FIRE], WAX_LIQUID, '加热蜂蜡，让热蜡流入新的形状。'],
    ['waxcast', '冷凝蜡模', [WAX_LIQUID, ICE], WAX, '用冰冷却熔蜡，将蜡模定形。'],
    ['cloud', '水汽成云', [STEAM], CLOUD, '露天蒸汽升至高空或逐渐冷却，就会凝成云。'],
    ['saturate', '云团饱和', [CLOUD, STEAM], RAINCLOUD, '向云团补充蒸汽，形成能够降雨的雨云。'],
    ['rainfall', '云中落雨', [RAINCLOUD], WATER, '让雨云下方留出空间，接住落下的雨水。'],
    ['pottery', '陶坯烧制', [CLAY, MOLTEN], CERAMIC, '把黏土贴近熔融金属，用高温将它烧制成陶瓷。'],
    ['pumice', '气孔浮石', [LAVA, STEAM], PUMICE, '将蒸汽通入熔岩，生成带气孔的轻石。'],
    ['basalt', '熔岩成岩', [LAVA], BASALT, '使用冷却工具使熔岩凝固，获得玄武岩。']
  ].map(([id, name, inputs, output, description]) => ({id, name, inputs, output, description}));
  for (const {id, name, inputs, output, description} of extras.reactions) {
    recipes.push({id, name, inputs, output, description});
  }

  const density = new Int8Array(elements.length);
  const motion = new Uint8Array(elements.length);
  for (const [type, mass] of [[SAND, 9], [SOIL,9], [LOAM,9], [CLAY,9], [SALT, 9], [ASH, 5], [SEED, 4], [SNOW, 4],
    [GRAVEL, 11], [CHALK, 7], [CHARCOAL, 5], [RUST, 10], [LITTER, 3], [COMPOST, 8], [SPORE, 4], [PUMICE, 4]]) {
    density[type] = mass; motion[type] = 1;
  }
  for (const [type, mass] of [[MUD, 8], [LAVA, 9], [WATER, 6], [OIL, 3], [MOLTEN, 11],
    [BRINE, 7], [SPRING, 6], [WAX_LIQUID, 4]]) { density[type] = mass; motion[type] = 2; }
  for (const type of [STEAM, SMOKE, FIRE, CLOUD, RAINCLOUD, SPORE_DUST]) { density[type] = 1; motion[type] = 3; }
  for (const {id, density: mass, motion: kind} of extras.materials) { density[id] = mass; motion[id] = kind; }
  const looseMinerals=new Set(extras.materials.filter(m=>m.rawMineral).map(m=>m.id));
  for(const [id,mass] of [[STONE,11],[CRYSTAL,11],[EMBER,11],[OBSIDIAN,11],[METAL,14],[SANDSTONE,11],
      [LIMESTONE,11],[COAL,11],[COPPER,14],[IRON,14],[PEAT,9],[WAX,11],[BASALT,11]]){
    looseMinerals.add(id);motion[id]=1;density[id]=mass;elements[id].state='颗粒';
  }
  density[66]=9; // Fine kaolin is a mineral sediment, denser than water.
  const materialProperties = physics.materialProperties(elements, motion, density);
  const isGas = id => motion[id] === 3;
  const isLoose = id => motion[id] === 1;
  const isLiquid = id => motion[id] === 2;
  const isMetal = id => id === METAL || id === COPPER || id === IRON;
  const tint = (c, n) => pack(Math.min(255, (c & 255) + n), Math.min(255, ((c >>> 8) & 255) + n), Math.min(255, ((c >>> 16) & 255) + n));
  const base64 = bytes => {
    let str = '';
    for (let i = 0; i < bytes.length; i += 16384) str += String.fromCharCode(...bytes.subarray(i, i + 16384));
    return btoa(str);
  };
  const LEFT = 0, RIGHT = 1, ABOVE = 2, BELOW = 3;
  const biology = new Set(['germination', 'mossbed', 'bloom', 'reseed', 'algae', 'mycelium', 'sporulate']);
  const sides = [LEFT, RIGHT, ABOVE, BELOW];
  const againstRock = (engine, i) => sides.some(dir => engine.cells[engine.neighbor(i, dir)] === STONE);
  const atSurface = (engine, i) => !engine.cells[engine.neighbor(i, ABOVE)];
  // First two columns are inputs; the output columns correspond to their locations.
  // null preserves a catalyst. The optional hook grows a structure or emits a byproduct.
  const contactRules = [
    [WATER, LAVA, STEAM, OBSIDIAN, 'quench', 1, (e,a,b)=>e.temperature[b]>=590 && e.temperature[a]<100, (e,a,b) => {
      e.temperature[a]=135; e.temperature[b]=168;
      window.MatterThermal.touch(e,a); window.MatterThermal.touch(e,b);
    }],
    [WATER, SEED, null, null, 'germination'],
    [SOIL, WATER, MUD, AIR, 'loam', .12],
    [SAND, WATER, MUD, AIR, 'wet-sand', .22, null, (e, sand) => { e.moisture[sand]=90; }],
    [STEAM, ICE, WATER, null, 'condense',1,(e,a,b)=>e.temperature[b]<=0 && (e.temperature[a]+2*e.temperature[b])/3<85,
      (e,a,b)=>{e.temperature[a]=Math.max(1,Math.min(40,22+Math.round(e.temperature[b]/4)));window.MatterThermal.touch(e,a);}],
    [SALT, ICE, AIR, WATER, 'brine'], [SALT, SNOW, AIR, WATER, 'brine'],
    [WATER, EMBER, STEAM, ASH, 'extinguish'],
    [ASH, WATER, MUD, AIR, 'settle'],
    [CRYSTAL, STEAM, null, CRYSTAL, 'crystallize'],
    [CLAY, LAVA, STONE, null, 'kiln'],
    [WATER, MOSS, MOSS, null, 'mossbed', .12, againstRock],
    [GRAVEL, SAND, SANDSTONE, SANDSTONE, 'lithify', .16],
    [SANDSTONE, WATER, SAND, null, 'erode', .025],
    [CHALK, WATER, LIMESTONE, AIR, 'chalkbed', .75],
    [LIMESTONE, WATER, null, SPRING, 'mineralize', .4],
    [CHARCOAL, SPRING, null, WATER, 'filter'],
    [SALT, WATER, AIR, BRINE, 'dissolve'],
    [RUST, LAVA, MOLTEN, null, 'smelt', .65],
    [MOLTEN, CLAY, null, CERAMIC, 'pottery'],
    [COMPOST, WATER, LOAM, AIR, 'soilcycle'],
    [SEED, LOAM, null, null, 'bloom'],
    [FLOWER, WATER, LITTER, SEED, 'reseed', .50],
    [WATER, ALGAE, ALGAE, null, 'algae', .035, atSurface],
    [LITTER, MYCELIUM, COMPOST, null, 'decompose', .6],
    [SPORE, MUD, MYCELIUM, null, 'mycelium'],
    [MYCELIUM, STEAM, null, SPORE_DUST, 'sporulate'],
    [SPORE_DUST, WATER, SPORE, null, 'sporefall'],
    [WAX_LIQUID, ICE, WAX, null, 'waxcast'],
    [CLOUD, STEAM, RAINCLOUD, RAINCLOUD, 'saturate',1,(e,a,b)=>e.temperature[a]<92&&(3*e.temperature[a]+e.temperature[b])/4<100],
    [LAVA, STEAM, PUMICE, AIR, 'pumice', .35],
    [LAVA, PUMICE, null, LAVA, null, .05],
    [SPRING, CRYSTAL, CRYSTAL, null, 'crystallize', .4],
  ];
  for (const {inputs, products, id, chance, growth} of extras.reactions) {
    contactRules.push([inputs[0], inputs[1], products[0], products[1], id, chance]);
    if (growth) biology.add(id);
  }
  const ruleWidth = elements.length;
  const contactTable = new Array(ruleWidth * ruleWidth);
  for (const rule of contactRules) {
    const [a, b] = rule;
    contactTable[a * ruleWidth + b] = contactTable[b * ruleWidth + a] = rule;
  }
  const climates = [-30,5,20,45,120];
  const defaults = () => ({gravity: 1, weather: 'clear', growth: 1, ambientTemperature:20});
  const validSeed = seed => Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff;

  class Engine {
    constructor(canvas, scene, onDiscover = () => {}) {
      this.canvas = canvas;
      this.width = scene.width || scene.background?.width || 416;
      this.height = scene.height || scene.background?.height || 232;
      if (scene.seed !== undefined && !validSeed(scene.seed)) throw new Error('世界种子须为 0 到 4294967295 的整数');
      const size = this.width * this.height;
      if (scene.cells.length !== size || scene.colors.length !== size) throw new Error('世界网格尺寸不匹配');
      canvas.width = this.width;
      canvas.height = this.height;
      this.ctx = canvas.getContext('2d', {alpha: false});
      this.ctx.imageSmoothingEnabled = false;
      if (scene.background) this.ctx.drawImage(scene.background, 0, 0, this.width, this.height);
      this.frame = this.ctx.getImageData(0, 0, this.width, this.height);
      this.pixels = new Uint32Array(this.frame.data.buffer, this.frame.data.byteOffset, size);
      this.backdrop = this.pixels.slice();
      this.atmosphere = scene.skyLayers ? new window.MatterLandscape.Atmosphere(scene.skyLayers, this.width, this.height) : null;
      this.nursery = scene.nursery || null;
      this.cells = new Uint8Array(scene.cells);
      this.seedBeds = new Set();
      this.materialProperties = materialProperties;
      Object.assign(this, physics.allocate(this.cells, materialProperties));
      this.colors = new Uint32Array(scene.colors);
      this.active = new Uint8Array(size);
      this.created = new Uint8Array(size);
      this.life = new Uint8Array(size);
      this.processed = new Uint32Array(size);
      this.randomState = (Number(scene.seed) >>> 0) || 0x2468ace;
      this.hasWork = false;
      this.frameDirty = true;
      this.lastPhase = -1;
      this.fluids = new window.MatterFluids.FluidSolver(this,motion);
      this.foliage=new window.MatterFoliage.Layer(this);
      this.vegetation=new window.MatterVegetation.Vegetation(this,scene.nativeTrees);
      this.supportAnchors = scene.supportAnchors || [];
      this.legacyWallSites=scene.legacyWallSites || [];
      this.rules = defaults();
      if(climates.includes(scene.ambientTemperature))this.rules.ambientTemperature=scene.ambientTemperature;
      this.lastGrowth = this.rules.growth;
      this.spring = scene.spring || null;
      this.tick = 0;
      this.phaseEvents=[];this.eventTiles=new Map();this.eventTick=-1;
      this.forestAshRemainder=0;
      this.onDiscover = onDiscover;
      this.discovered = new Set();
      for (let i = 0; i < size; i++) {
        const id = this.cells[i];
        if(window.MatterBotany.isSeed(id)){this.vegetation.seeds.add(i);this.active[i]=1;this.hasWork=true;}
        if (id && !this.colors[i]) this.colors[i] = this.color(id);
        if (isGas(id) || id === EMBER) {
          this.active[i] = 1;
          this.hasWork = true;
          this.life[i] = this.duration(id);
        }
        if(id===LAVA && sides.some(d=>this.cells[this.neighbor(i,d)]===WATER)){
          this.active[i]=1;this.hasWork=true;
        }
      }
      for (const i of this.spring?.fall || []) {
        if (this.cells[i] === WATER) { this.active[i] = 1; this.hasWork = true; }
      }
      this.vegetation.adopt();
      physics.rebuild(this);
      window.MatterThermal.rebuild(this);
      this.support = new window.MatterSupport.Solver(this,motion,looseMinerals);
      this.support.wakeSoil();
      this.support.wakeMinerals();
      this.fluids.rebuildBrineFront();
      this.geology = new window.MatterGeology.Solver(this);
      this.oilWeathered=0;
      this.pollution=new window.MatterPollution.Field(this);
      for (const p of scene.plantings || []) this.paint(p.x, p.y, 0, p.brush, 'sow');
      this.render();
    }

    random() {
      let s = this.randomState;
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      this.randomState = s >>> 0;
      return this.randomState / 4294967296;
    }

    color(id) {
      const options = palettes[id];
      return options[Math.floor(this.random() * options.length)];
    }

    duration(id) {
      if (id === FIRE) return 14 + Math.floor(this.random() * 26);
      if (id === EMBER) return 55 + Math.floor(this.random() * 95);
      if (id === STEAM || id === SMOKE) return 70 + Math.floor(this.random() * 110);
      if (id === CLOUD || id === RAINCLOUD) return 60 + Math.floor(this.random() * 65);
      if (id === SPORE_DUST) return 80 + Math.floor(this.random() * 110);
      if (isGas(id)) return 90 + Math.floor(this.random() * 140);
      return 0;
    }

    neighbor(i, dir) {
      if (dir === LEFT) return i % this.width === 0 ? -1 : i - 1;
      if (dir === RIGHT) return i % this.width === this.width - 1 ? -1 : i + 1;
      if (dir === ABOVE) return i < this.width ? -1 : i - this.width;
      return i + this.width >= this.cells.length ? -1 : i + this.width;
    }

    wake(i) {
      window.MatterThermal.invalidateAir(this);
      this.fluids.noteBrineContact(i);
      for (let dir = 0; dir < 4; dir++) {
        const n = this.neighbor(i, dir);
        if (n >= 0 && this.cells[n]) this.active[n] = 1;
      }
    }

    convertToBrine(i) {
      // Salinization relabels this same parcel. Its absorbed oil, heat,
      // impulse, canopy, provenance and other carried fields travel with it.
      const old=this.cells[i],color=this.colors[i],from=palettes[old][0],to=palettes[BRINE][0];
      const tintChannel=shift=>Math.max(0,Math.min(255,((color>>>shift)&255)+((to>>>shift)&255)-((from>>>shift)&255)));
      this.cells[i]=BRINE;this.colors[i]=pack(tintChannel(0),tintChannel(8),tintChannel(16));
      this.support.changed(i,old,BRINE);this.frameDirty=true;
      if(this.rules.gravity){
        this.active[i]=1;this.hasWork=true;this.wake(i);
      }else{
        this.fluids.noteBrineContact(i);
      }
    }

    write(i, id, customColor) {
      if (!Number.isInteger(i) || i < 0 || i >= this.cells.length || !Number.isInteger(id) || !elements[id]) return;
      this.hasWork = true;
      this.frameDirty = true;
      const newOil=window.MatterPollution.replacement(this,i,id);
      this.foliage.beforeWrite(i,id);
      const old = this.cells[i], previousBurial=this.burialAge[i],previousOrigin=this.organicOrigin[i]||
        (old===SEED?window.MatterGeology.originOf(this.plantKind[i]):0);
      this.seedBeds.delete(i);
      this.vegetation.seeds.delete(i);
      if(window.MatterBotany.isSeed(id))this.vegetation.seeds.add(i);
      this.cells[i] = id;
      physics.resetParticle(this, i, id, old);
      this.oilResidue[i]=newOil;
      window.MatterThermal.touch(this, i);
      this.colors[i] = id ? (customColor ?? this.color(id)) : 0;
      this.created[i] = id ? 1 : 0;
      this.active[i] = id ? 1 : 0;
      this.life[i] = this.duration(id);
      this.processed[i] = this.tick;
      this.wake(i);
      this.support.changed(i,old,id);
      this.foliage.afterWrite(i);
      this.geology.changed(i,old,this.cells[i],previousOrigin,previousBurial);
      this.pollution.touch(i);
      if(window.MatterSim.isAqueousWater(this.cells[i]))this.vegetation.wetContact(i);
      if(id===FIRE && this.vegetation.groups.size)this.vegetation.ignite(i);
    }

    unlock(id) {
      if (!this.discovered.has(id)) {
        this.discovered.add(id);
        this.onDiscover(id);
      }
    }

    recordPhase(kind, i, material, temperature = this.temperature[i], layer = 'matter') {
      if (this.eventTick !== this.tick) {
        this.eventTiles.clear();
        this.eventTick = this.tick;
      }
      const x = i % this.width, y = Math.floor(i / this.width);
      const key = [kind, layer, material, x >> 4, y >> 4].join('/');
      const prior = this.eventTiles.get(key);
      if (prior) { prior.count++; return; }
      const event = {tick: this.tick, kind, x, y, material, layer, temperature, count: 1};
      this.eventTiles.set(key, event);
      this.phaseEvents.push(event);
      if (this.phaseEvents.length > 192) this.phaseEvents.shift();
    }
    recordTransition(i, product) {
      const original=this.cells[i];
      if(original===IRON&&product===MOLTEN)this.recordPhase('iron-to-melt',i,original);
      if(original===MOLTEN&&product===IRON)this.recordPhase('melt-to-iron',i,original);
      if(product===STEAM && [WATER,SPRING,BRINE,146].includes(original))this.recordPhase('water-to-steam',i,original);
      if(product===WATER && original===ICE)this.recordPhase('ice-to-water',i,original);
    }

    forestResidue() {
      this.forestAshRemainder++;
      if (this.forestAshRemainder < 5) return AIR;
      this.forestAshRemainder = 0;
      return ASH;
    }

    emberResidue(i) {
      return this.organicOrigin[i] === 1 ? (this.forestResidue() || SMOKE) : ASH;
    }

    sample(x, y) {
      x = Math.floor(x);
      y = Math.floor(y);
      if (x < 0 || y < 0 || x >= this.width || y >= this.height) return AIR;
      return this.cells[y * this.width + x];
    }

    inspect(x, y) {
      if (!Number.isInteger(x) || !Number.isInteger(y) || x<0 || y<0 || x>=this.width || y>=this.height) return null;
      const i=y*this.width+x, frontId=this.cells[i];
      const organism=this.vegetation.describe(i), id=frontId || organism?.organ || AIR;
      physics.updateLight(this);
      const under=organism && frontId ? {id:organism.organ,temperature:this.temperature[i],moisture:organism.moisture,
        plantStress:organism.stress,oilResidue:this.vegetation.films.get(i)?.oilResidue||0} : null;
      return {x,y,id,frontId,organism,material:elements[id],properties:materialProperties[id],temperature:this.temperature[i],
        moisture:this.moisture[i],light:this.light[i],charge:this.charge[i],corrosion:this.corrosion[i],
        burning:this.burning[i],burialAge:this.burialAge[i],organicOrigin:this.organicOrigin[i],oilResidue:this.oilResidue[i],emittedLight:this.incidentLight[i],
        plant:window.MatterBotany.isSeed(frontId)?window.MatterBotany.describe(this,i):organism||window.MatterBotany.describe(this,i),foliage:this.foliage.at(i)||under};
    }

    vapor(i, id = STEAM) {
      const up = this.neighbor(i, ABOVE);
      if (up < 0) return;
      const side = this.random() < 0.5 ? LEFT : RIGHT;
      for (const pos of [up, this.neighbor(up, side), this.neighbor(up, 1 - side)]) {
        if (pos >= 0 && !this.cells[pos]) {
          this.write(pos, id);
          return;
        }
      }
    }


    thermal(i, heat) {
      window.MatterThermal.apply(this, i, heat);
    }

    paint(x, y, radius, id, tool = 'brush', maxChanges = Infinity) {
      this.paintBlocked = '';
      x = Math.round(x);
      y = Math.round(y);
      radius = Math.max(0, Math.min(64, Number(radius) || 0));
      if (!Number.isFinite(x + y) || !elements[id] || !(maxChanges > 0)) return 0;
      if (tool === 'sow') return this.vegetation.drop(x,y,radius,id,maxChanges);
      if(tool.startsWith('erase') || id===AIR)this.vegetation.index();
      let changed = 0;
      const x0 = Math.max(0, Math.ceil(x - radius)), x1 = Math.min(this.width - 1, Math.floor(x + radius));
      const y0 = Math.max(0, Math.ceil(y - radius)), y1 = Math.min(this.height - 1, Math.floor(y + radius));
      for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) {
        if ((gx - x) ** 2 + (gy - y) ** 2 > radius ** 2) continue;
        if((tool==='brush'||tool==='scatter') && window.MatterBotany.isCrop(id) && !window.MatterBotany.sowAt(gx,gy,x,y,radius))continue;
        const i = gy * this.width + gx;
        if(tool==='scatter' || (tool==='brush' && window.MatterBotany.isCrop(id))){
          if(window.MatterBotany.isCrop(id) && this.vegetation.grain(i,id))changed++;
          if(changed>=maxChanges)return changed;
          continue;
        }
        const current = this.cells[i];
        const oldLife = this.life[i], oldTemperature = this.temperature[i];
        if(tool==='erase-plants'){
          if(this.vegetation.erase(i,false,true)||this.foliage.erase(i))changed++;
          if(changed>=maxChanges)return changed;
          continue;
        }
        if(tool==='erase-matter' && window.MatterFoliage.isLeaf(current))continue;
        if (tool === 'erase' || tool==='erase-matter' || (id === AIR && tool === 'brush')) {
          if (current !== AIR) this.write(i, AIR);
          else if(tool!=='erase-matter' && this.vegetation.erase(i,false,true))changed++;
        } else if (tool === 'heat' || tool === 'cool') {
          this.thermal(i, tool === 'heat');
        } else if (tool === 'charge') {
          if (physics.energize(this,i)) { changed++; this.frameDirty=true; }
        } else if (tool === 'brush') {
          if (current === AIR || this.foliage.accepts(i,id) || (isGas(current) && current !== id)) {
            if (id===FIRE && !window.MatterThermal.fuelAir(this,i)) continue;
            if (!window.MatterBotany.paint(this,i,id)) this.write(i,id);
          }
          else if (id===FIRE && current===IRON)window.MatterThermal.flameOnIron(this,i);
          else if (id === FIRE && this.materialProperties[current].flammability) window.MatterThermal.exposeFlame(this, i);
          else if (window.MatterBotany.isCrop(id) && isLiquid(current)) window.MatterBotany.sowSubmerged(this,i,id);
          else if (id === WATER && window.MatterBotany.isSeed(current)) {
            // Place real water next to the grain. Normal growth timing and contact rules
            // then apply, including when the player planted during a growth pause.
            const beside = sides.map(dir => this.neighbor(i, dir)).find(n => n >= 0 && this.cells[n] === AIR);
            if (beside !== undefined) { this.write(beside, WATER); changed++; }
          }
        }
        if (current !== this.cells[i] || oldLife !== this.life[i] || oldTemperature !== this.temperature[i]) changed++;
        if (changed >= maxChanges) return changed;
      }
      return changed;
    }

    react(first, second) {
      if (second < 0 || !this.cells[second]) return false;
      const low = this.cells[first], high = this.cells[second];
      if((low===LAVA && this.temperature[first]<590)||(high===LAVA && this.temperature[second]<590)||
         (low===MOLTEN && this.temperature[first]<570)||(high===MOLTEN && this.temperature[second]<570))return false;
      // Corrosion accumulates surface damage even after a metal comes to rest.
      if ((low===IRON && high===BRINE) || (low===BRINE && high===IRON)) return false;
      const wetSandContact = (low === SAND && high === WATER) || (low === WATER && high === SAND);
      const quenching=(low===LAVA && high===WATER) || (low===WATER && high===LAVA);
      if (!quenching && !wetSandContact && !this.created[first] && !this.created[second] &&
          (!this.life[first]||this.support.displacement.isSplash(first)) &&
          (!this.life[second]||this.support.displacement.isSplash(second))) return false;
      const rule = contactTable[low * ruleWidth + high];
      if (rule) {
        const [source, , nextA, nextB, key, chance = 1, condition, effect] = rule;
        const a = low === source ? first : second;
        const b = low === source ? second : first;
        if (biology.has(key)) return window.MatterBotany.react(this,a,b,rule);
        if (condition && !condition(this, a, b)) return false;
        if (chance < 1 && this.random() >= chance) {
          this.retryContact = true;
          return false;
        }
        const oilBefore=(low!==OIL && high!==OIL)?this.pollution.massAt(a)+this.pollution.massAt(b):0;
        if (nextA !== null) { this.recordTransition(a,nextA); this.write(a, nextA); }
        if (nextB !== null) {
          const product = key === 'extinguish' ? this.emberResidue(b) : nextB;
          this.recordTransition(b,product); this.write(b,product);
        }
        if (effect) effect(this, a, b);
        if(oilBefore)this.pollution.conserveReaction(a,b,oilBefore);
        if (key) this.unlock(key);
        return true;
      }
      return false;
    }

    swap(from, to) {
      this.vegetation.swapped(from,to);
      this.seedBeds.delete(from);
      this.seedBeds.delete(to);
      this.foliage.beforeSwap(from,to);
      const cells = this.cells, colors = this.colors, life = this.life, created = this.created;
      const id = cells[to], color = colors[to], time = life[to], made = created[to];
      cells[to] = cells[from]; colors[to] = colors[from]; life[to] = life[from]; created[to] = created[from];
      cells[from] = id; colors[from] = color; life[from] = time; created[from] = made;
      this.active[to] = 1;
      this.frameDirty = true;
      this.lastMoved = to;
      this.active[from] = id ? 1 : 0;
      this.processed[from] = this.processed[to] = this.tick;
      this.wake(from);
      this.wake(to);
      physics.exchange(this, from, to);
      window.MatterThermal.touch(this, from);
      window.MatterThermal.touch(this, to);
      this.support.exchanged(from,to,cells[to],cells[from]);
      this.foliage.afterSwap(from,to);
      if(window.MatterSim.isAqueousWater(cells[to]))this.vegetation.wetContact(to);
      if(window.MatterSim.isAqueousWater(cells[from]))this.vegetation.wetContact(from);
      this.geology.touch(from);this.geology.touch(to);
      this.pollution.touch(from);this.pollution.touch(to);
    }

    canSink(id, to) { return this.fluids.canSink(id, to); }
    flow(i, id, side) { return this.fluids.flow(i, id, side); }

    gas(i, id, side) {
      if (id === RAINCLOUD || id === CLOUD) {
        if (this.life[i] > 0) this.life[i]--;
        if (id === RAINCLOUD && this.tick % 6 === 0 || !this.life[i]) {
          const below = this.neighbor(i, BELOW);
          const temp=this.temperature[i], target=below>=0&&(!this.cells[below]||this.foliage.accepts(below,WATER))?below:i;
          if(target!==i)this.write(i,AIR);
          this.write(target,WATER);
          this.temperature[target]=Math.max(1,Math.min(98,temp));
          window.MatterThermal.touch(this,target);
          if(id===RAINCLOUD)this.unlock('rainfall');
          return;
        }
        if (this.tick % 8 === 0) {
          const drift = this.neighbor(i, RIGHT);
          if (drift >= 0 && (!this.cells[drift]||this.foliage.accepts(drift,id))) this.swap(i, drift);
        }
        return;
      }
      if (id === SPORE_DUST && this.life[i] <= 1) { this.write(i, SPORE); return; }
      if (id !== STEAM && (this.life[i] === 0 || (i < this.width && this.random() < .2)) &&
          (id!==SMOKE || window.MatterThermal.vented(this,i))) {
        const result = id === FIRE && (!window.MatterThermal.vented(this,i) || this.random() < .22) ? SMOKE : id === SPORE_DUST ? SPORE : AIR;
        this.write(i, result);
        return;
      }
      if(this.life[i])this.life[i]--;
      if (id === FIRE && (window.MatterThermal.cling(this, i) || this.random() < .57)) return;
      const above = this.neighbor(i, ABOVE);
      const lateral = this.neighbor(i, side);
      const diagonal = lateral >= 0 ? this.neighbor(lateral, ABOVE) : -1;
      const drift = this.random() < .28;
      const open = n => n>=0 && (this.cells[n]===AIR || this.foliage.accepts(n,id));
      const sealed = n => n<0 || (this.materialProperties[this.cells[n]].transport==='cohesive' &&
        !window.MatterFoliage.isLeaf(this.cells[n]));
      for (const target of drift ? [diagonal, above, lateral] : [above, diagonal, lateral]) {
        if(!open(target))continue;
        if(target===diagonal&&sealed(above)&&sealed(lateral))continue;
        this.swap(i,target);return;
      }
    }

    update(i) {
      const id = this.cells[i];
      if (!id) return;
      this.processed[i] = this.tick;
      this.retryContact = false;
      const side = this.random() < .5 ? LEFT : RIGHT;
      const start = Math.floor(this.random() * 4);
      for (let n = 0; n < 4; n++) {
        if (this.react(i, this.neighbor(i, (start + n) % 4)) && this.cells[i] !== id) return;
      }
      if (isGas(id)) { this.gas(i, id, side); return; }
      if (id === EMBER) {
        if (!this.life[i]) this.write(i, this.emberResidue(i));
        else {
          if (!window.MatterThermal.spendFuelAir(this,i)) {
            this.write(i,this.emberResidue(i));
            return;
          }
          this.life[i]--;
          if (this.random() < .025 && window.MatterThermal.fuelAir(this,i)) this.vapor(i, FIRE);
          if(this.rules.gravity && (this.rules.gravity!==.5 || !(this.tick%2)))this.flow(i,id,side);
        }
        return;
      }
      if ((isLiquid(id) && this.tick % Math.round(1+2.5*this.materialProperties[id].viscosity)) ||
        id === SNOW && !this.cells[i+this.width] && ((this.tick+this.fluids.porePhase(i))&1)) return;
      if (isLoose(id) || isLiquid(id)) {
        if (this.rules.gravity === 0 || !this.materialProperties[id].gravity || (this.rules.gravity === .5 && this.tick % 2)) return;
        if (this.seedBeds.size && window.MatterBotany.holdsSeed(this, i)) return;
        if (this.vegetation.seeds.size && this.vegetation.tracks(i) &&
            this.vegetation.landingBed(i,this.plantKind[i]||window.MatterPlantSpecies.native.get(id))>=0) return;
        if(isLiquid(id) && this.support.displacement.advanceSplash(i))return;
        if (this.flow(i, id, side)) {
          if (this.rules.gravity === 2) this.flow(this.lastMoved, id, side);
          return;
        }
      }
      this.active[i] = this.retryContact ? 1 : 0;
    }

    feedSpring() {
      if (!this.spring || !this.rules.gravity) return;
      const {anchor, outlet, intake} = this.spring, w = this.width;
      const rock = anchor.y * w + anchor.x, target = outlet.y * w + outlet.x;
      if (this.cells[rock] !== LIMESTONE || this.colors[rock] !== anchor.color ||
          this.created[rock] || this.cells[target] !== AIR) return;
      // The waterfall recirculates actual reservoir water. An empty intake, a
      // plugged outlet, or removal of the original limestone cuts off delivery.
      for (let dy = 0; dy <= 5 && intake.y + dy < this.height; dy++) {
        for (let n = 0; n < 13; n++) {
          const x = intake.x + (n + this.tick) % 13 - 6;
          if (x < 0 || x >= w) continue;
          const from = (intake.y + dy) * w + x;
          if (window.MatterSim.isAqueousWater(this.cells[from])) {
            this.swap(from, target);
            this.hasWork = true;
            return;
          }
        }
      }
    }

    step() {
      this.tick = (this.tick + 1) >>> 0;
      while(this.fluids.ripples.length && ((this.tick-this.fluids.ripples[0][1])>>>0)>=16){
        this.fluids.ripples.shift();this.frameDirty=true;
      }
      this.discovered.clear();
      this.fluids.mixBrine();
      physics.step(this);
      window.MatterThermal.step(this);
      this.foliage.step();
      this.pollution.step();
      this.vegetation.step();
      window.MatterBotany.step(this);
      this.geology.step();
      if(this.collectLoads)this.externalLoads=this.collectLoads();
      this.support.step();
      if (!this.tick) { this.processed.fill(0); this.tick = 1; }
      if (this.lastGrowth !== this.rules.growth) {
        this.lastGrowth = this.rules.growth;
        for (let i = 0; i < this.cells.length; i++) {
          if (this.created[i]) { this.active[i] = 1; this.hasWork = true; }
        }
      }
      if (this.rules.weather !== 'clear' && this.tick % 3 === 0) {
        const precipitation = this.rules.weather === 'snow' ? SNOW : WATER;
        for (let n = 0; n < Math.max(1, Math.round(this.width / 100)); n++) {
          const x = Math.floor(this.random() * this.width);
          if (!this.cells[x]) this.write(x, precipitation);
        }
      }
      if (!this.hasWork) { this.feedSpring(); window.MatterThermal.afterTransport(this); return; }
      this.hasWork = false;
      for (let y = this.height - 1; y >= 0; y--) {
        const row = y * this.width;
        const forward = ((this.tick + y) & 1) === 0;
        let i = forward ? row : row + this.width - 1;
        const increment = forward ? 1 : -1;
        for (let x = 0; x < this.width; x++, i += increment) {
          if (this.active[i]) {
            this.hasWork = true;
            if (this.processed[i] !== this.tick) this.update(i);
          }
        }
      }
      // Refill after gravity vacates the lip so a running spring makes a
      // continuous sheet instead of emitting only on alternate frames.
      this.fluids.settle();
      this.feedSpring();
      window.MatterThermal.afterTransport(this);
    }

    render() {
      const w = this.width, phase = Math.floor(this.tick / 4);
      if (!this.frameDirty && this.lastPhase === phase && this.lastWeather === this.rules.weather && !this.fluids.ripples.length) return;
      this.lastPhase = phase;
      this.lastWeather = this.rules.weather;
      this.frameDirty = false;
      if (this.atmosphere) {
        this.atmosphere.advance(this.tick);
        this.atmosphere.draw(this.backdrop, this.rules.weather);
      }
      this.pixels.set(this.backdrop);
      const flares = [];
      for (let i = 0; i < this.cells.length; i++) {
        const id = this.cells[i];
        if (!id) continue;
        let color = id===ICE ? iceAppearance(this.colors[i]) : this.colors[i];
        if(id===IRON||id===MOLTEN)color=window.MatterThermal.ironColor(color,this.temperature[i]);
        if (this.burning[i]) {
          if (id === OIL && this.burning[i] > window.MatterThermal.oilFuel - window.MatterFields.flareSteps) flares.push(i);
          const flicker=(i*11+phase*7)%13;
          color=flicker<3?pack(255,211,100):flicker<8?pack(245,119,43):pack(192,70,38);
        } else if (this.charge[i]>15 && materialProperties[id].conductivity) {
          if((i+phase)%5<2)color=tint(color,Math.round(this.charge[i]*.45));
        } else if (id === FIRE || id === EMBER || id === LAVA) {
          if (((i * 7 + phase) % 17) < 3) color = tint(color, 22);
        } else if (this.temperature[i]>350 && !isGas(id) && id!==IRON && id!==MOLTEN) {
          const glow=Math.min(.85,(this.temperature[i]-350)/1150);
          color=pack((color&255)*(1-glow)+255*glow,((color>>>8)&255)*(1-glow)+108*glow,
            ((color>>>16)&255)*(1-glow)+34*glow);
        } else if ((id===SAND || id===SOIL || id===LOAM || id===WOOD) && this.moisture[i]>materialProperties[id].initialMoisture+6) {
          const wet=1-Math.min(.25,(this.moisture[i]-materialProperties[id].initialMoisture)/320);
          color=pack((color&255)*wet,((color>>>8)&255)*wet,((color>>>16)&255)*wet);
        } else if (isGas(id)) {
          const bg = this.backdrop[i];
          const opacity = .32 + Math.min(1, this.life[i] / 65) * .41;
          color = pack((color & 255) * opacity + (bg & 255) * (1 - opacity),
            (color >>> 8 & 255) * opacity + (bg >>> 8 & 255) * (1 - opacity),
            (color >>> 16 & 255) * opacity + (bg >>> 16 & 255) * (1 - opacity));
        }
        if(this.plantStress[i]>32){
          const fade=this.plantStress[i]/420;
          color=pack((color&255)*(1-fade)+155*fade,((color>>>8)&255)*(1-fade)+118*fade,((color>>>16)&255)*(1-fade)+64*fade);
        }
        if(id!==OIL && this.oilResidue[i]>1 && !this.burning[i]){
          const coat=Math.min(.74,this.oilResidue[i]/105);
          color=pack((color&255)*(1-coat)+69*coat,((color>>>8)&255)*(1-coat)+54*coat,
            ((color>>>16)&255)*(1-coat)+47*coat);
        }
        this.pixels[i] = color;
      }
      for(const [i,leaf] of this.foliage.layers){
        const front=this.pixels[i],coat=Math.min(.74,(leaf.oilResidue||0)/105);
        const back=coat?pack((leaf.color&255)*(1-coat)+69*coat,((leaf.color>>>8)&255)*(1-coat)+54*coat,
          ((leaf.color>>>16)&255)*(1-coat)+47*coat):leaf.color;
        const through=materialProperties[this.cells[i]].transmission*.62;
        if(through>0)this.pixels[i]=pack((front&255)*(1-through)+(back&255)*through,
          ((front>>>8)&255)*(1-through)+((back>>>8)&255)*through,((front>>>16)&255)*(1-through)+((back>>>16)&255)*through);
      }
      this.vegetation.draw(this.pixels);
      this.fluids.drawRipples(this.pixels,tint);
      if (flares.length) window.MatterFields.drawOilFlares(this, flares);
      this.ctx.putImageData(this.frame, 0, 0);
    }

    snapshot() {
      // Run-length encode contiguous cells, including authored colors and material state.
      const bytes = [];
      const cells = this.cells, colors = this.colors;
      for (let i = 0; i < cells.length;) {
        let end = i + 1;
        while (end < cells.length && end - i < 65535 && cells[end] === cells[i] &&
          (!cells[i] || colors[end] === colors[i] && this.life[end] === this.life[i] &&
            this.created[end] === this.created[i] && this.active[end] === this.active[i])) end++;
        const run = end - i;
        bytes.push(run & 255, run >> 8, cells[i]);
        if (cells[i]) bytes.push(colors[i] & 255, colors[i] >>> 8 & 255, colors[i] >>> 16 & 255,
          this.life[i], this.active[i] | this.created[i] << 1);
        i = end;
      }
      const geologyFields=[];
      for(let i=0;i<this.cells.length;i++)if(this.burialAge[i]||this.organicOrigin[i])geologyFields.push([i,this.burialAge[i],this.organicOrigin[i]]);
      const oilFields=[];
      for(let i=0;i<this.cells.length;i++)if(this.oilResidue[i] !== (this.cells[i]===11?100:0))oilFields.push([i,this.oilResidue[i]]);
      const planting = window.MatterBotany.checkpoint(this);
      return {version: 5, vegetation:this.vegetation.snapshot(), ripples:this.fluids.ripples.map(r=>r.slice()), rockMotion:1, ...(planting ? {planting} : {}), ...(this.forestAshRemainder ? {forestAshRemainder:this.forestAshRemainder} : {}), oilFields,oilWeathered:this.oilWeathered,fields:physics.encode(this), geologyFields, foliage:this.foliage.snapshot(), width: this.width, height: this.height, tick: this.tick,
        seed: this.randomState, rules: {...this.rules}, lastGrowth: this.lastGrowth, data: base64(Uint8Array.from(bytes))};
    }

    restore(snapshot) {
      if(snapshot?.rockMotion!==undefined&&snapshot.rockMotion!==1)throw new Error('存档中的矿粒运动版本无效');
      if (!snapshot || ![1,2,3,4,5].includes(snapshot.version) || (snapshot.version >= 2 && typeof snapshot.fields !== 'string') || !validSeed(snapshot.seed) || !validSeed(snapshot.tick) ||
        snapshot.width !== this.width || snapshot.height !== this.height ||
        typeof snapshot.data !== 'string' || snapshot.data.length > this.cells.length * 12) throw new Error('存档与当前世界不兼容');
      if ((snapshot.lastGrowth !== undefined && ![0, 1, 2].includes(snapshot.lastGrowth)) ||
        snapshot.rules !== undefined && (!snapshot.rules || ![0, .5, 1, 2].includes(snapshot.rules.gravity) ||
        !['clear', 'rain', 'snow'].includes(snapshot.rules.weather) || ![0, 1, 2].includes(snapshot.rules.growth) ||
        (snapshot.rules.ambientTemperature!==undefined && !climates.includes(snapshot.rules.ambientTemperature)))) {
        throw new Error('存档中的世界规则无效');
      }
      const bytes = Uint8Array.from(atob(snapshot.data), c => c.charCodeAt(0));
      const ashRemainder = snapshot.forestAshRemainder === undefined ? 0 : snapshot.forestAshRemainder;
      if (!Number.isInteger(ashRemainder) || ashRemainder < 0 || ashRemainder > 4) throw new Error('森林灰烬余量无效');
      const size = this.cells.length;
      const ripples=snapshot.version<5?[]:snapshot.ripples;
      if(!Array.isArray(ripples)||ripples.length>96||ripples.some(r=>!Array.isArray(r)||r.length!==2||
         !r.every(validSeed)||r[0]>=size||((snapshot.tick-r[1])>>>0)>=16))throw new Error('水面接触记录无效');
      const cells = new Uint8Array(size), colors = new Uint32Array(size), life = new Uint8Array(size);
      const active = new Uint8Array(size), created = new Uint8Array(size);
      let i = 0, pos = 0;
      while (pos < bytes.length) {
        if (pos + 3 > bytes.length) throw new Error('存档数据不完整');
        const run = bytes[pos++] | bytes[pos++] << 8;
        const id = bytes[pos++];
        const end = i + run;
        if (id >= elements.length || !run || end > size) throw new Error('存档中的粒子无效');
        if (id) {
          if (pos + 5 > bytes.length) throw new Error('存档数据不完整');
          const color = pack(bytes[pos++], bytes[pos++], bytes[pos++]);
          const lifetime = bytes[pos++], flags = bytes[pos++];
          if (flags > 3) throw new Error('存档中的粒子状态无效');
          cells.fill(id, i, end); colors.fill(color, i, end); life.fill(lifetime, i, end);
          active.fill(flags & 1, i, end); created.fill(flags >> 1 & 1, i, end);
        }
        i = end;
      }
      if (i !== size) throw new Error('存档中的世界尺寸不正确');
      const restoredFields=physics.decode(cells,materialProperties,snapshot.version>=2?snapshot.fields:undefined,snapshot.version);
      if(snapshot.version>=3 && snapshot.geologyFields!==undefined){
        const rows=snapshot.geologyFields;let previous=-1;
        if(!Array.isArray(rows)||rows.length>size)throw new Error('地质记录长度无效');
        for(const row of rows){
          if(!Array.isArray(row)||row.length!==3||!row.every(Number.isInteger))throw new Error('无效的地质记录');
          const [index,age,origin]=row;
          if(index<=previous||index>=size||age<0||age>65535||origin<0||origin>2||!cells[index])throw new Error('地质记录超出范围');
          restoredFields.burialAge[index]=age;restoredFields.organicOrigin[index]=origin;previous=index;
        }
      }
      if(snapshot.version>=3 && !Array.isArray(snapshot.foliage))throw new Error('存档缺少植被层');
      const restoredFoliage=this.foliage.decode(snapshot.version>=3?snapshot.foliage:undefined,cells);
      const beds = window.MatterBotany.restorePlanting(snapshot.planting, cells, restoredFields, restoredFoliage,snapshot.version<5);
      const vegetation = snapshot.version>=5 ? window.MatterVegetation.Vegetation.decode(this,snapshot.vegetation,cells) :
        new window.MatterVegetation.Vegetation(this,this.vegetation.habitat?this.vegetation.nativeTrees:undefined);
      if(snapshot.version>=4){
        if(!Array.isArray(snapshot.oilFields) || snapshot.oilFields.length>size || !Number.isSafeInteger(snapshot.oilWeathered) || snapshot.oilWeathered<0)throw new Error('油污记录无效');
        let previous=-1;
        for(const row of snapshot.oilFields){
          if(!Array.isArray(row)||row.length!==2||!row.every(Number.isInteger))throw new Error('油污像素记录无效');
          const [j,amount]=row;
          if(j<=previous||j>=size||amount<0||amount>100||!cells[j]||(cells[j]===11&&!amount))throw new Error('油污数据超出范围');
          restoredFields.oilResidue[j]=amount;previous=j;
        }
      }else{
        const intact=new Set(this.legacyWallSites.map(s=>s.core).filter(c=>c.index>=0 && !created[c.index] && cells[c.index]===c.id && colors[c.index]===c.color));
        for(const site of this.legacyWallSites){
          const j=site.index;
          if(intact.has(site.core)&&!created[j]&&cells[j]===site.oldId&&colors[j]===site.oldColor){cells[j]=201;colors[j]=site.color;}
        }
      }
      if(snapshot.version===1){
        for(let j=0;j<size;j++)if(isMetal(cells[j]) && life[j]) {
          restoredFields.temperature[j]=20+life[j];
          life[j]=0;
        }
      }
      this.cells = cells; this.colors = colors; this.life = life; this.active = active; this.created = created;
      this.seedBeds = beds;
      Object.assign(this,restoredFields);
      this.foliage.layers=restoredFoliage;
      this.vegetation=vegetation;
      this.fluids.ripples=ripples.map(r=>r.slice());
      this.tick = snapshot.tick >>> 0;
      if(snapshot.version<5)for(let j=0;j<size;j++){
        if(cells[j]===107 || materialProperties[cells[j]].porousSnow ||
           (j+this.width<size && cells[j] && materialProperties[cells[j+this.width]].porousSnow))active[j]=1;
      }
      this.forestAshRemainder = ashRemainder;
      this.phaseEvents.length=0;this.eventTiles.clear();this.eventTick=-1;
      this.randomState = (snapshot.seed >>> 0) || 0x2468ace;
      if(snapshot.version<4){
        // Reevaluate suspended grains and fluid piles written by earlier movement rules.
        for(let j=0;j<size;j++)if(isLiquid(cells[j]) || isLoose(cells[j]))active[j]=1;
      }
      this.hasWork = active.includes(1);
      this.frameDirty = true;
      this.rules = defaults();
      if ([0, .5, 1, 2].includes(snapshot.rules?.gravity)) this.rules.gravity = snapshot.rules.gravity;
      if (['clear', 'rain', 'snow'].includes(snapshot.rules?.weather)) this.rules.weather = snapshot.rules.weather;
      if ([0, 1, 2].includes(snapshot.rules?.growth)) this.rules.growth = snapshot.rules.growth;
      if(climates.includes(snapshot.rules?.ambientTemperature))this.rules.ambientTemperature=snapshot.rules.ambientTemperature;
      this.lastGrowth = snapshot.lastGrowth ?? this.rules.growth;
      if(snapshot.version<5)this.vegetation.adopt(true);
      this.vegetation.index();
      this.discovered.clear();
      this.processed.fill(0);
      physics.rebuild(this);
      window.MatterThermal.rebuild(this);
      this.support.rebuild();
      this.fluids.rebuildBrineFront();
      if(snapshot.version<4)this.support.wakeSoil();
      if(snapshot.rockMotion!==1)this.support.wakeMinerals();
      this.geology.rebuild();
      this.oilWeathered=snapshot.version>=4?snapshot.oilWeathered:0;this.pollution.rebuild();
      this.render();
    }
  }

  window.MatterSim = {Engine, elements, recipes, materialProperties,
    isFreshWater:window.MatterFluids.isFreshWater,isAqueousWater:window.MatterFluids.isAqueousWater};
})();
