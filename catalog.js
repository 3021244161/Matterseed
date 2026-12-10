/* Matterseed field collection. IDs are permanent because saved worlds contain them. */
(() => {
  'use strict';

  // Display name, physical phase, motion (fixed, powder, liquid, gas), relative density.
  const bodies = {
    mineral:['地质','固体',0,12], grit:['地质','颗粒',1,9], heavy:['地质','颗粒',1,11],
    dust:['地质','颗粒',1,5], stone:['地质','固体',0,11], clay:['地质','固体',0,8],
    glaze:['液体','黏液',2,8], fluid:['液体','液体',2,6], syrup:['液体','黏液',2,7],
    leaf:['生命','固体',0,4], seed:['生命','颗粒',1,4], fiber:['生命','颗粒',1,3],
    wood:['生命','固体',0,6], bark:['生命','颗粒',1,4], organism:['生命','固体',0,4], soil:['地质','颗粒',1,8],
    snow:['地质','颗粒',1,4], air:['气体','气体',3,1], crafted:['地质','固体',0,10],
    cloth:['生命','固体',0,3], lumina:['能量','固体',0,9], spark:['能量','颗粒',1,5]
  };

  // Four tones ordered from shadow through body colour to the brightest facet.
  const pigments = {
    quartz:'667484 929fa7 bed0d2 e4ecdf', ivory:'837e70 adaa91 d4cfb1 f0e7cd',
    milk:'838397 b5b3c2 d9d8d7 f3eee3', lilac:'62547e 8f71ab b38fcd e8c6eb',
    agate:'805852 b0776d d79e87 f3c8a9', aqua:'4b7b7f 72a6a3 a3c9bb d5ecd2',
    copper:'774f46 a77158 d4946b f4c29a', blue:'475d8d 627fb2 8eacda c4d2ee',
    ultramarine:'393f75 5359a2 7788c6 b4bce3', malachite:'3f6556 568b6c 81b18a b9d6a0',
    ochre:'775240 a5754d c89962 eac18a', amber:'96613e c28b49 e2ae62 ffda90',
    black:'45404c 5c5763 797282 a49ba8', steel:'485767 697a87 91a0aa bbc8c6',
    earth:'574333 7d5a41 a27a51 c69b68', humus:'443b34 635144 857059 b29772',
    fern:'3d654b 578951 86ad63 c2ce86', pine:'365952 4c7560 75a079 a2c395',
    straw:'81754c aca064 d1bf77 e7d897', bark:'634c42 8b654d b28a63 d3b58c',
    petal:'915e78 bd8298 dfa9ad fbd6c2', olive:'586343 798050 9ea167 c4c18b',
    red:'844b41 ad6350 cf8669 eab79a', cyan:'47758a 6498ac 97c7cf cfe6dc',
    ice:'64859b 92b6c6 bbdce0 e5efea', pollen:'927c50 b8a069 d5c392 f5dfaa',
    silver:'687583 8e9aa1 b6bec0 e1e4db', plum:'665472 897393 b5a3b7 d4c7c9',
    lime:'607752 899851 b2bf70 d7db92', glow:'638e75 87b586 b6dc98 e3f5bc',
    dusk:'424665 615b82 8780a9 b2aacf', luminous:'537a9b 71a1c0 91c9dc c6efee',
    rose:'916670 b78a88 d2aca0 f0cec0', linen:'877866 b1a18d d2c5ac ece4c9',
    cherry:'824960 a66077 d7899c f6bcc3', teal:'426b72 548f91 7eb9ac b3d9c5'
  };

  // ID | Chinese | English | physical profile | silhouette | palette | field note
  const entries = `
53|石英砂|Quartz sand|grit|grains|quartz|半透明的砂粒会沉入水底。把它们撒进熔岩边缘，冷却出石英。
54|石英|Quartz|mineral|prism|quartz|浅色六方晶簇。在矿泉水旁能沉淀出细腻的玉髓层。
55|玛瑙|Agate|mineral|agate|agate|玉髓沿赭石表面结出红褐色条带，层层围住晶核。
56|玉髓|Chalcedony|mineral|geode|aqua|乳绿色的细晶，在赭石旁可以长出玛瑙纹。
57|紫晶|Amethyst|mineral|prism|lilac|紫色石英晶体。放在星玻璃旁，能形成共鸣石。
58|萤石|Fluorite|mineral|cubic|aqua|青绿色立方晶。它的晶面能够接收光尘，形成蓄光石。
59|方解石|Calcite|mineral|rhomboid|ivory|菱面矿晶。矿泉水流过裸露晶面会留下钟乳石。
60|钟乳石|Flowstone|mineral|icicle|ivory|奶白色的柱状沉积物。蒸汽凝结时还能长出新的方解石。
61|白云石|Dolomite|mineral|rhomboid|rose|略带粉色的菱面石。贴近熔岩时重结晶为大理石。
62|大理石|Marble|stone|veined|milk|受热重结晶的纹理石材。与方解石一起可作浅色砌块。
63|花岗岩|Granite|stone|freckled|rose|粗粒岩体夹杂云母。水长期冲刷它的表层会剥出长石。
64|云母|Mica|mineral|flakes|silver|可剥离的亮片矿物。砾石的接触能将云母碾成银粉。
65|长石|Feldspar|mineral|rhomboid|agate|肉红色的块状晶体。在水边风化生成细白高岭土。
66|高岭土|Kaolin|dust|grains|milk|纯净的白色瓷土。靠近熔岩会烧出坚硬的白瓷。
67|滑石|Talc|mineral|veined|aqua|质地柔软的浅绿矿石，砾石碾过会留下一层滑石粉。
68|滑石粉|Talc powder|dust|powder|aqua|柔软而细腻的矿粉。在白釉中起柔光作用。
69|赤铁矿|Hematite|mineral|seam|red|红褐色铁矿。以砾石研磨能得到赭红色矿粉。
70|磁铁矿|Magnetite|mineral|geode|steel|磁铁矿结成深色的多面晶体。潮湿处会形成褐铁矿。
71|褐铁矿|Limonite|mineral|freckled|earth|在湿润矿面慢慢沉积。烘干表层可得到暖色赭石。
72|孔雀石|Malachite|mineral|agate|malachite|同心绿色环带围绕矿核。用砾石研磨可收集石绿粉。
73|蓝铜矿|Azurite|mineral|geode|blue|蓝色矿粒嵌在岩面，研磨后可作为深蓝色颜料。
74|赭石|Ochre|mineral|seam|ochre|天然暖色矿料。可给玉髓染出条带，也可磨成绘画用粉。
75|青金石|Lapis lazuli|mineral|freckled|ultramarine|深青色石料里点着金色微粒。研磨它可制成群青粉。
76|石墨|Graphite|mineral|flakes|black|深灰晶片沿纹理剥落，和纸接触能留下成片的墨迹。
77|板岩|Slate|stone|strata|steel|岩层沿平整裂面劈开。云母沿层间排列后形成千层岩。
78|页岩|Shale|stone|strata|earth|细泥堆叠而成的薄层岩。热量可以使它变成板岩。
79|千层岩|Schist|stone|strata|silver|云母在板岩上排出浅色层纹，接触长石会形成粗带片麻岩。
80|片麻岩|Gneiss|stone|strata|plum|浅深相间的矿物条带十分坚硬。被水侵蚀后释放河沙。
81|群青粉|Ultramarine powder|dust|powder|ultramarine|从青金石磨出的群青粉。加水能调出蓝色绘料。
82|石绿粉|Malachite pigment|dust|powder|malachite|从孔雀石剥下的绿色粉末。浸湿后可调成青绿颜料。
83|石青粉|Azurite pigment|dust|powder|blue|蓝铜矿的细粉。水将它调和成浓蓝的绘画颜料。
84|朱赭粉|Red ochre pigment|dust|powder|red|赤铁矿或赭石研磨而成的红粉。水会把它润成琥珀色浆。
85|炭黑粉|Carbon black|dust|powder|black|木炭和石墨研磨出的细黑粉。和水调匀可得到炭墨。
86|云母粉|Mica powder|dust|flakes|silver|细小云母鳞片能反光。湿润之后可以调出银光浆。
87|白垩浆|Chalk slip|glaze|drop|ivory|细白的矿物悬浆。高岭土能让它调成乳白釉。
88|云青墨|Sky blue ink|fluid|ink|cyan|由群青粉与水调成的墨，可给纸纤维染上云青纹路。
89|青绿颜料|Jade pigment|glaze|ink|malachite|湿润的石绿颜料，可用作青瓷釉或纤维染料。
90|靛蓝颜料|Deep blue pigment|glaze|ink|ultramarine|以石青粉调成的深蓝绘料，适合作蓝瓷釉的底色。
91|琥珀颜料|Amber pigment|glaze|ink|amber|赭色矿料调成的暖色颜料，可做蜜黄釉和染色纸。
92|炭墨|Carbon ink|fluid|ink|black|细炭粉漂在水里，能够给纸面印上深色纹路。
93|银光浆|Pearl luster|glaze|ink|silver|悬浮云母闪着细光，可让玻璃表面呈现磨砂效果。
94|乳白釉|Ivory glaze|glaze|drip|milk|高岭土调和的瓷釉。可以烧成白瓷，或加入矿物颜料调色。
95|青瓷釉|Celadon glaze|glaze|drip|aqua|青绿色釉料。让釉料靠近熔岩，使青瓷定形。
96|蓝瓷釉|Cobalt glaze|glaze|drip|blue|浓蓝釉料受热会烧成深蓝色瓷片。
97|蜜黄釉|Honey glaze|glaze|drip|amber|蜂蜜色釉浆受热后留下透亮的琥珀瓷。
98|黑瓷釉|Tenmoku glaze|glaze|drip|black|含细炭的深色釉浆，烧制后会形成黑瓷。
99|白瓷|Porcelain|crafted|tile|milk|以高岭土烧成的白色瓷片。滑石粉能把它打磨成透光瓷。
100|青瓷|Celadon|crafted|tile|aqua|淡青色的烧成瓷片，适合搭出耐水的青色渠壁。
101|蓝瓷|Blue porcelain|crafted|tile|blue|由蓝瓷釉烧出的深色瓷片，可拿来铺设固定地形。
102|琥珀瓷|Amberware|crafted|tile|amber|蜜黄釉烧结后的成品，表面的深浅色代表釉层厚度。
103|黑瓷|Blackware|crafted|tile|black|深色釉面包住坚硬的瓷体，可砌成池壁。
104|透光瓷|Translucent porcelain|crafted|tile|ice|用细粉打磨过的薄胎白瓷，有珍珠般的反光边缘。
105|橡实|Acorn|seed|nut|bark|带壳的橡树种子。落在肥土上会发出橡树苗。
106|橡树苗|Oak sapling|leaf|sprout|fern|嫩树苗被水灌溉后木质化，形成可用的树皮。
107|树皮|Tree bark|bark|bark|bark|剥落的轻薄树皮会散落、漂浮。用橡实或橡树苗画笔可以种出整棵活树。
108|树脂|Tree resin|syrup|drop|amber|黏稠的金色树液。被泥岩包住时会养成琥珀。
109|琥珀|Amber|mineral|geode|amber|封存树脂形成的金色矿块，晶面可以聚集光尘。
110|松果|Pinecone|seed|cone|bark|鳞片包着的树种，在湿土里可以长出松苗。
111|松苗|Pine sapling|leaf|sprig|pine|有新生针叶的幼苗。水分充足时会抽出松针。
112|松针|Pine needles|fiber|sprig|pine|细长的针叶散落在地面，接触菌丝时转为腐殖质。
113|柳条|Willow cutting|wood|reed|olive|枝条插在泥浆里可以生根，发出柳芽。
114|柳芽|Willow bud|leaf|bud|lime|柳条上生出的嫩芽，浇水会展开为绿叶。
115|蕨孢|Fern spore|seed|spores|ochre|孢子遇湿土萌发生长，展开一片蕨叶。
116|蕨叶|Fern frond|leaf|fern|fern|羽状叶片沿中轴成对排列。靠近余烬会干枯成落叶。
117|芦苇穗|Reed seedhead|seed|catkin|straw|金色穗子适合落在浅水边的淤泥里萌发。
118|芦苇|Reedbed|leaf|reed|olive|扎根在淤泥里的水生植物。成熟芦苇可加工成纸浆。
119|莲子|Lotus seed|seed|nut|olive|圆润的莲子落入泥里会长出一片浮水莲叶。
120|莲叶|Lotus leaf|leaf|lily|malachite|圆形叶片需要水。叶面接触露珠时会孕出睡莲。
121|睡莲|Water lily|organism|flower|petal|水面展开的花朵。生长在矿泉水旁可以继续结出莲子。
122|浮萍|Duckweed|organism|lily|lime|紧贴水面的浮生小叶，在清水中可以继续扩散。
123|海带苗|Kelp sporeling|seed|bud|olive|盐水中的细小苗芽会舒展成带状海带。
124|海带|Kelp|leaf|ribbon|olive|宽阔的带状叶片，被菌丝分解后成为湿地养分。
125|海草籽|Seagrass seed|seed|grain|olive|近海的长形种子在盐水中生出海草。
126|海草|Seagrass|leaf|ribbon|pine|海草长叶随水铺开。接近余烬后会留下干叶。
127|地衣|Lichen|organism|patch|lime|在苔藓和岩石表面共生的斑块。遭水蚀后可逐渐形成泥土。
128|腐木|Rotten wood|wood|bark|earth|埋在腐殖质中逐渐分解的木段，湿润后可以培育木耳。
129|木耳|Wood ear|organism|shelf|plum|耳形菌体贴在湿木上，枯叶邻近时会释放腐殖质。
130|菇盖|Mushroom cap|organism|cap|red|菌盖在潮湿基质上张开，蒸汽会湿润并展开它的菌褶。
131|菌褶|Mushroom gills|organism|shelf|rose|层层褶皱是孢子发育的位置，水能把成熟孢子冲出。
132|腐殖质|Humus|soil|grains|humus|由落叶和菌体分解成的黑色有机质，可与沉积土混成黑土。
133|细淤泥|Silt|glaze|puddle|earth|缓流留下的细泥。接触沉积岩壁时会压实成泥岩。
134|沉积泥岩|Mudstone|stone|strata|humus|由细泥沉积成的岩层。与页岩叠在一起可促进新的薄层生成。
135|河沙|River sand|grit|grains|ochre|流水分选出的圆砂，碰到砾石会沿岸堆成砂洲。
136|砂洲|Sandbar|stone|bank|straw|由河沙堆积成的低平沙岸，清水会冲走它的边缘。
137|贝壳屑|Shell grit|grit|shell|ivory|微小的弯曲壳片。泥岩压在壳屑旁可形成贝壳岩。
138|贝壳岩|Coquina|stone|freckled|ivory|贝壳碎片胶结成的多孔岩。水流可从中淘出白沙。
139|珊瑚砂|Coral sand|grit|grains|rose|暖色钙质砂粒，在矿泉水边能结成珊瑚石。
140|珊瑚石|Coralstone|stone|porous|rose|砂粒胶结形成的多孔石。被砾石磨碎后会回到珊瑚砂。
141|泉华|Travertine|stone|strata|ivory|矿泉在钟乳石边铺下的浅色沉积层。
142|矿物胶|Mineral gel|glaze|puddle|aqua|玉髓和水形成的胶质悬液。沉在河沙上能加固砂层。
143|冰晶芽|Ice nucleus|snow|star|ice|雾中最先凝成的晶核，引来水汽后会长成霜花。
144|霜花|Frost fern|snow|fern|ice|细小的冰枝像蕨叶一样分叉。遇到余烬便会化成清露。
145|雾|Mist|air|wisp|ice|近地面的轻雾缓缓上浮，碰到冰面时析出冰晶芽。
146|露珠|Dew|fluid|drop|cyan|水汽冷凝的小水滴。落在莲叶上时可以催开花朵。
147|雹粒|Hail|heavy|pebbles|ice|雨云碰到冰晶后形成的密实冰粒，落地遇水生成雪泥。
148|雪泥|Slush|glaze|puddle|ice|冰粒混进水后成为湿雪泥。冰面能把它重新冻紧。
149|冰川冰|Glacier ice|stone|cubic|cyan|长期压实的冰体，可夹带砾石留下冰碛。
150|冰碛|Glacial till|heavy|pebbles|steel|冰川消融后留下的混杂砂石，水流会洗出细淤泥。
151|细尘|Fine dust|dust|powder|linen|干燥的细小尘粒。被蒸汽带入空气可以形成扬尘。
152|扬尘|Dust haze|air|wisp|ochre|浮在空气中的微尘，被雨水捕集后落成黄土。
153|黄土|Loess|soil|powder|ochre|细尘沉积留下的黄土。与含铁矿物相遇会变成暖红壤土。
154|红壤|Red earth|soil|grains|red|富含铁质的红色土壤，加入腐殖质可改善为黑土。
155|黑土|Black earth|soil|grains|humus|腐殖质充分混入的肥沃土层，能让橡实和棉籽萌发。
156|白沙|White sand|grit|grains|ivory|贝壳岩风化形成的浅白细沙，可用来打磨玻璃。
157|竹笋|Bamboo shoot|seed|cone|olive|节节包裹的嫩笋，种进肥土后会抬升成竹节。
158|竹节|Bamboo|wood|stem|fern|中空的茎秆一节节生长，砾石可将它打散成竹纤维。
159|竹纤维|Bamboo fiber|fiber|strand|straw|细韧的竹丝，用水浸泡可制成纸浆。
160|纸浆|Paper pulp|glaze|puddle|linen|漂浮纤维混成的湿浆。放在余烬旁干燥就会得到纸。
161|纸|Paper|cloth|sheet|ivory|晾干的植物纤维薄片，吸收墨水之后会留下颜色。
162|染色纸|Dyed paper|cloth|sheet|cyan|墨与颜料都能渗入纸面，制成带纹路的染色纸。
163|软木|Cork|wood|bark|ochre|富有孔隙的轻质树皮，经砾石研磨可分出细纤维。
164|树皮纤维|Bast fiber|fiber|strand|linen|树皮泡软后留下的韧皮丝，泡水后可制成纸浆。
165|亚麻籽|Flaxseed|seed|grain|earth|小颗粒油亮的种子。置于肥土上可长出亚麻茎。
166|亚麻茎|Flax stem|wood|stem|straw|水可以软化茎秆，使细长麻纤维从中分离。
167|麻纤维|Flax fiber|fiber|strand|linen|纤维束在木制梭面接触后织成粗麻布。
168|麻布|Linen cloth|cloth|woven|linen|植物纤维交错成的织物，可吸收深蓝或青绿颜料。
169|染色麻布|Dyed linen|cloth|woven|teal|麻布吸收染料后的成品，保留交错的线纹。
170|棉籽|Cottonseed|seed|nut|earth|棉籽在富含腐殖质的土壤中育成棉花。
171|棉花|Cotton boll|fiber|boll|milk|柔软的白纤维，靠近竹制纺杆时能够纺成棉纱。
172|棉纱|Cotton yarn|fiber|spool|linen|纺出的细棉线，接触木梭后可织成棉布。
173|棉布|Cotton cloth|cloth|woven|milk|柔软的浅色布匹，适合用云青墨和琥珀颜料染色。
174|染色棉布|Dyed cotton|cloth|woven|cherry|吸过颜料的棉布，用来搭建色彩清晰的图案。
175|红砖坯|Green brick|clay|brick|red|红壤与黏土混成的砖坯，靠近熔岩后能烧成红砖。
176|红砖|Fired brick|crafted|brick|copper|烧结后的砖块坚实耐水，灰浆能够把砖块固定起来。
177|灰浆|Lime mortar|glaze|puddle|ivory|细矿粉和水制成的砌筑浆料，能够把砖料粘合成墙。
178|凝灰砌块|Tuff block|crafted|brick|silver|用灰浆黏结砌料制成的固定块体，适合建造堤岸。
179|磨砂玻璃|Frosted glass|crafted|pane|ice|打磨后的玻璃表面带有细微颗粒，光尘可以附着其上。
180|彩色玻璃|Stained glass|crafted|pane|plum|颜料附在透光表面形成的彩片，星砂可使其进一步结晶。
181|光尘|Glow dust|spark|spark|pollen|幻想生态里的发光微粒。落在普通苔藓上能培育微光苔。
182|微光苔|Glow moss|organism|patch|glow|吸收光尘的苔面会发亮，将它浸入夜露可培育月苔。
183|蓄光石|Sunstone|lumina|geode|pollen|萤石收集光尘形成的储光晶体，露珠可以洗出流光浆。
184|流光浆|Glow syrup|syrup|drip|glow|蓄光石渗出的微光液。接触石英后会将亮纹封成光晶。
185|光晶|Light crystal|lumina|prism|glow|明亮晶棱储存了流光浆，暗晶接触它时会释放星砂。
186|暗晶|Dusk crystal|lumina|prism|dusk|吸收夜露的紫色晶体，和光晶相遇会析出细亮的星砂。
187|星砂|Star sand|spark|grains|luminous|亮暗两种晶体相遇时析出的幻想矿砂，可以烧成星玻璃。
188|星玻璃|Star glass|crafted|pane|dusk|细亮星砂封在玻璃内，触到紫晶边缘会生成共鸣石。
189|夜露|Night dew|fluid|drop|dusk|接触暗晶的露水会染上夜色，可以供养月苔和冷光孢。
190|月苔|Moon moss|organism|patch|luminous|在夜露中生长的浅蓝苔毯，接触菌丝会长出冷光孢。
191|冷光孢|Glow spore|seed|spores|luminous|微微发光的蓝色孢子，落到腐木上会长成蓝灯菇。
192|蓝灯菇|Lantern mushroom|organism|cap|luminous|靠腐木维持的蓝色发光菌。接触露水会再度散出光尘。
193|云绒|Cloud fleece|fiber|boll|ice|雾附着在棉花时结出的幻想纤维，水汽能把它拉成长丝。
194|雾丝|Mist thread|fiber|strand|ice|水汽牵引成的轻盈丝线，借竹节为梭可织成云织布。
195|云织布|Cloudcloth|cloth|woven|cyan|会收集云滴的轻薄织物。雨云经过时能留下凝结的雨石。
196|雨石|Rainstone|lumina|geode|cyan|云织布截住的凝水晶石，靠近余烬可让周围落下细雾。
197|风纹砂|Ripple sand|grit|bank|amber|扬尘在沙粒间落定后形成的波纹砂，能在石壁刻下纹路。
198|风蚀岩|Windstone|stone|veined|ochre|长期风蚀留下弯曲纹路，和石英相遇会形成回声晶核。
199|回声晶|Echo crystal|lumina|prism|plum|从风蚀岩裂隙生出的幻想晶体，与光晶会合能生成共鸣石。
200|共鸣石|Resonance stone|lumina|geode|lilac|凝结多种晶体特性的终点矿物，接触夜露可重新释放光尘。
201|墙|Wall|crafted|brick|lilac|固定在绘制位置的建筑材料。只有墙可以悬空固定，擦除后由它承托的材料会重新受力。
`.trim().split('\n');

  const materials = entries.map(line => {
    const [number, name, english, profile, shape, hue, description] = line.split('|');
    const [category,state,motion,density] = bodies[profile];
    const [shadow,base,light,highlight] = pigments[hue].split(' ');
    const rawMineral=profile==='mineral'||profile==='stone'||profile==='lumina';
    return { id:Number(number),name,english,category,state:rawMineral?'颗粒':state,description,shape,
      motion:rawMineral?1:motion,density,rawMineral,
      swatches:[base,shadow,light,highlight] };
  });

  // Recipe name | A | B | product at A | product at B | optional growth flag.
  // A dot preserves the catalyst. Growth covers germination, maturation and propagation.
  // Consume one pixel of reagent per conversion unless the rule explicitly preserves it.
  const transformations = `
砂粒结晶|53|9|54|.
石英沉淀|54|36|.|56
条带玛瑙|56|74|55|.
紫晶孕育|54|14|57|.
洞壁滴石|59|36|.|60
白云析晶|61|36|.|59
滴石复晶|60|12|.|59
碳酸盐变质|61|9|62|.
浅石砌筑|62|59|178|.
花岗岩剥落|63|2|65|.
剥离云母|63|25|64|.
研磨亮片|64|25|86|.
长石风化|65|2|66|.
砂砾淘洗|65|25|135|.
滑石研磨|67|25|68|.
赤铁磨粉|69|25|84|.
磁矿风化|70|2|71|.
褐矿干燥|71|21|74|.
绿色研磨|72|25|82|.
蓝矿研磨|73|25|83|.
赭石研磨|74|25|84|.
青金淘粉|75|25|81|.
石墨留痕|76|161|.|162
板岩起层|77|64|79|.
页岩变质|78|9|77|.
片麻粗带|79|65|80|.
片麻磨蚀|80|2|135|.
群青调墨|81|2|88|0
石绿调浆|82|2|89|0
石青调浆|83|2|90|0
赭色调和|84|2|91|0
木炭碾粉|30|76|85|.
炭粉入墨|85|2|92|0
云母悬浆|86|2|93|0
白垩成浆|26|146|87|0
瓷釉调和|87|66|94|0
青釉配色|94|89|95|0
蓝釉配色|94|90|96|0
蜜釉配色|94|91|97|0
黑釉配色|94|92|98|0
瓷土烧成|66|9|99|.
白釉烧成|94|9|99|.
青瓷入窑|95|9|100|.
蓝瓷入窑|96|9|101|.
琥珀窑变|97|9|102|.
黑瓷入窑|98|9|103|.
白瓷抛光|99|68|104|0
釉面柔化|94|68|104|0
橡实破土|105|37|106|.|growth
黑土育橡|105|155|106|.|growth
树苗木质化|106|2|107|0|growth
树皮渗脂|107|21|108|.
树脂封存|108|134|109|.
松果出苗|110|15|111|.|growth
松枝抽针|111|2|112|0|growth
针叶还田|112|43|132|.
柳条扦插|113|15|114|.|growth
柳芽舒展|114|2|8|0|growth
蕨孢萌发|115|15|116|.|growth
蕨叶凋落|116|21|40|.
苇穗萌芽|117|133|118|.|growth
苇秆浸浆|118|12|160|0
莲子萌芽|119|15|120|.|growth
露润睡莲|120|146|121|0|growth
睡莲结籽|121|36|119|.|growth
浮萍繁茂|122|2|.|122|growth
育海带苗|123|35|124|0|growth
海带分解|124|43|132|.
海草萌生|125|35|126|0|growth
海草晒干|126|21|40|.
地衣结壳|18|77|127|.|growth
地衣造土|127|2|4|.
木材菌解|5|132|128|.
腐木生耳|128|2|129|.|growth
木耳分解|129|40|132|41
湿地出菇|42|132|130|.|growth
菌褶张开|130|12|131|0|growth
褶中散孢|131|2|.|42|growth
细泥压实|133|3|134|.
冲积细泥|53|15|.|133
泥岩叠层|134|78|78|.
沉积成页|134|25|78|.
河滩堆积|135|25|136|.
砂洲侵蚀|136|2|135|.
壳片胶结|137|134|138|.
壳岩淘沙|138|2|156|.
海滩磨砂|137|35|139|.
珊瑚砂结岩|139|36|140|.
珊瑚石磨解|140|25|139|.
矿泉铺阶|60|36|141|.
凝胶浸出|56|2|142|0
胶结砂层|142|135|27|0
霜晶成核|145|10|143|.
水汽结霜|143|12|144|0
霜花化露|144|21|146|.
云底降雾|47|149|145|.
雾凝清露|145|19|146|.
晶面结露|54|12|.|146
露滴成雾|146|47|145|.
冰核降雹|143|48|147|0
碎冰化泥|147|2|148|0
雪泥冻实|148|10|149|.
冰川沉碛|149|25|150|0
冰碛冲积|150|2|133|.
干土起尘|153|21|151|.
磨石起尘|74|53|151|.
蒸汽扬尘|151|12|152|0
雨洗黄土|152|2|153|0
含铁红壤|153|69|154|.
腐殖育土|154|132|155|0
淤土增肥|133|132|155|0
笋尖拔节|157|37|158|.|growth
竹节开丝|158|25|159|.
竹丝浸浆|159|2|160|0
湿浆造纸|160|21|161|.
云青染纸|161|88|162|0
赭色染纸|161|91|162|0
炭墨拓印|161|92|162|0
软木开丝|163|25|164|.
树皮泡软|107|2|164|0
韧皮成浆|164|2|160|0
亚麻萌芽|165|37|166|.|growth
亚麻沤麻|166|2|167|0
木梭织麻|167|5|168|.
靛蓝染麻|168|90|169|0
青绿染麻|168|89|169|0
棉籽发芽|170|155|171|.|growth
竹杆纺棉|171|158|172|.
棉纱织布|172|5|173|.
青墨染棉|173|88|174|0
琥珀染棉|173|91|174|0
红土制坯|154|22|175|0
砖坯烧结|175|9|176|.
灰浆和制|87|68|177|0
砖浆砌筑|176|177|178|0
白沙磨玻|156|19|0|179
云母磨砂|93|19|0|179
彩片着色|179|90|180|0
苔面聚光|181|18|0|182|growth
萤石余辉|58|21|181|.
萤石蓄光|58|181|183|0
琥珀集光|109|181|183|0
露洗光浆|183|146|.|184
流光结晶|184|54|185|.
紫晶染夜|57|189|186|0
烟染暮晶|57|20|186|0
明暗析砂|185|186|187|187
星砂熔玻|187|9|188|.
星砂嵌玻|180|187|188|0
暗晶凝露|186|146|.|189
月苔养成|182|189|190|0|growth
月苔育孢|190|43|191|.|growth
蓝灯出菇|191|128|192|.|growth
灯菇散光|192|146|.|181
棉花收雾|171|145|193|0
云绒抽丝|193|12|194|0
雾丝成布|194|158|195|.
云布结雨|195|48|.|196
雨石回雾|196|21|145|.
沙面起纹|152|1|0|197
风刻岩纹|197|3|0|198
岩隙回声|198|54|199|.
晶核共鸣|199|185|200|0
星玻辉映|188|57|200|0
共鸣释光|200|189|.|181
`.trim().split('\n');

  const baseNames = '空气 沙子 水 岩石 泥土 木材 火焰 种子 绿叶 熔岩 冰 油 蒸汽 盐 水晶 泥浆 灰烬 雪 苔藓 玻璃 烟 余烬 黏土 黑曜石 金属 砾石 粉笔灰 砂岩 石灰岩 煤 木炭 锈 铜 铁 熔融金属 盐水 矿泉水 肥土 花 藻 枯叶 堆肥 孢子 菌丝 泥炭 熔蜡 蜂蜡 白云 雨云 孢子尘 陶瓷 浮石 玄武岩'.split(' ');
  const names = [...baseNames, ...materials.map(m=>m.name)];
  const reactions = transformations.map(line => {
    const [name, aValue, bValue, outA, outB, flag] = line.split('|');
    const a = Number(aValue), b = Number(bValue);
    const products = [outA,outB].map(token => token === '.' ? null : Number(token));
    const changes = products.filter(value => value !== null && value !== 0);
    const result = [...new Set(changes)].map(i=>names[i]).join('和');
    const id = 'contact-' + Math.min(a,b) + '-' + Math.max(a,b);
    return {id,name,inputs:[a,b],output:changes[0],products,chance:1,growth:flag==='growth',
      description:`让${names[a]}接触${names[b]}，形成${result}。`};
  });
  // Naturally occurring feedstocks for the collection's production graph. In free
  // play every specimen is paintable; these seeds also reach all crafted products.
  const feedstocks = [53,58,61,63,67,69,70,72,73,75,76,105,110,113,115,117,119,
    122,123,125,137,157,163,165,170];
  window.MatterCatalog = Object.freeze({materials,reactions,feedstocks});
})();
