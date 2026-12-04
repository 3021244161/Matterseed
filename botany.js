/* Propagules fall with the particle grid. Each living root owns its development clock. */
(() => {
  'use strict';
  const SOIL = 4,
    WOOD = 5,
    SEED = 7,
    LEAF = 8,
    MOSS = 18,
    LOAM = 37,
    FLOWER = 38,
    SPORE = 42;
  const terrestrial = new Set([SOIL, 15, 37, 41, 44, 132, 133, 153, 154, 155]);
  const fresh = new Set([2, 36, 146]);
  const saltWater = new Set([35]);
  const organic = new Set([...terrestrial, WOOD, 40, 43, 107, 112, 128, 163]);
  const rock = new Set([3, 27, 28, 52, 60, 62, 63, 77, 78, 79, 80, 134, 138, 140, 141, 178]);
  const water = new Set([...fresh, ...saltWater]);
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
  const growthKeys = new Map([
    [
      106,
      [
        [37, 'contact-37-105'],
        [155, 'contact-105-155'],
      ],
    ],
    [111, [[15, 'contact-15-110']]],
    [116, [[15, 'contact-15-115']]],
    [118, [[133, 'contact-117-133']]],
    [120, [[15, 'contact-15-119']]],
    [124, [[35, 'contact-35-123']]],
    [126, [[35, 'contact-35-125']]],
    [158, [[37, 'contact-37-157']]],
    [166, [[37, 'contact-37-165']]],
    [171, [[155, 'contact-155-170']]],
    [192, [[128, 'contact-128-191']]],
    [43, [[15, 'mycelium']]],
    [130, [[132, 'contact-42-132']]],
  ]);
  const seedRules = new Set([
    'germination',
    'bloom',
    'mycelium',
    ...Array.from(growthKeys.values())
      .flat()
      .map((row) => row[1]),
  ]);
  const rootStage = 16,
    stemStage = 28,
    leafStage = 42,
    crownStage = 58,
    matureStage = 78;
  const tissue = new Uint8Array(256);
  for (const id of [WOOD, 107, 128, ...crops.keys()]) tissue[id] = 1;
  const matures = new Uint8Array(256);
  for (const id of [18, 38, 39, 43, 106, 111, 113, 114, 120, 121, 122, 128, 130, 131, 182, 190])
    matures[id] = 1;

  function acceptedBed(kind, id) {
    const bed = crops.get(kind)?.bed;
    if (bed === 'marine') return saltWater.has(id);
    if (bed === 'fresh') return fresh.has(id) || terrestrial.has(id);
    if (bed === 'moss') return rock.has(id) || terrestrial.has(id) || id === WOOD;
    if (bed === 'fungus') return organic.has(id);
    return terrestrial.has(id);
  }

  function position(e, i, dx, dy) {
    const x = (i % e.width) + dx,
      y = Math.floor(i / e.width) + dy;
    return x >= 0 && x < e.width && y >= 0 && y < e.height ? y * e.width + x : -1;
  }
  function seedBed(e, i, kind) {
    let below = e.neighbor(i, 3);
    if (below < 0 || acceptedBed(kind, e.cells[below])) return below;
    // Grass and moss are a permeable surface only when there is real soil beneath
    // them. A leaf suspended in a tree does not become a planting bed.
    for (
      let depth = 0;
      depth < 2 && below >= 0 && (e.cells[below] === LEAF || e.cells[below] === MOSS);
      depth++
    ) {
      below = e.neighbor(below, 3);
      if (below >= 0 && terrestrial.has(e.cells[below]) && acceptedBed(kind, e.cells[below])) return below;
    }
    return -1;
  }

  function limitations(e, i, kind, bed) {
    if (!e.rules.growth) return '世界已暂停生长';
    if (bed < 0 || !acceptedBed(kind, e.cells[bed])) return '需要合适的基质';
    const ecology = crops.get(kind)?.bed;
    if (e.temperature[i] < 5 || e.temperature[i] > 38) return '温度不适';
    let damp = Math.max(e.moisture[i], e.moisture[bed]);
    let light = e.light[i];
    let freshWater = fresh.has(e.cells[bed]);
    for (const [x, y] of [
      [0, -1],
      [-1, 0],
      [1, 0],
    ]) {
      const n = position(e, i, x, y);
      if (n < 0) continue;
      if (water.has(e.cells[n])) damp = 100;
      if (fresh.has(e.cells[n])) freshWater = true;
      // Only sample exposed positions next to the stem; light above an opaque roof
      // cannot be borrowed by the seed below it.
      if (!e.cells[n] || water.has(e.cells[n]) || tissue[e.cells[n]]) light = Math.max(light, e.light[n]);
    }
    if (water.has(e.cells[bed])) damp = 100;
    if (ecology === 'fresh' && !freshWater) return '需要淡水边缘';
    if (damp < 26) return '基质缺水';
    if (ecology !== 'fungus' && light < 24) return '光照不足';
    return '';
  }

  function paint(e, i, id) {
    const profile = crops.get(id);
    if (!profile) return false;
    e.write(i, profile.grain);
    e.plantKind[i] = profile.kind;
    return true;
  }
  function sowAt(gx, gy, x, y, radius) {
    if (radius < 3 || (gx === x && gy === y)) return true;
    // A large sowing brush broadcasts a handful of grains across its footprint.
    // Stable jitter leaves space for light and shoots even when a stroke overlaps.
    const stride = radius > 10 ? 4 : 3;
    const cx = Math.floor(gx / stride),
      cy = Math.floor(gy / stride);
    let mix = (Math.imul(cx + 17, 73856093) ^ Math.imul(cy + 23, 19349663)) >>> 0;
    mix = (mix ^ (mix >>> 12)) >>> 0;
    return gx % stride === mix % stride && gy % stride === Math.floor(mix / stride) % stride;
  }
  function seedKind(e, i) {
    return e.plantKind[i] || (e.created[i] ? native.get(e.cells[i]) : 0);
  }
  function growInto(e, i, id, kind) {
    if (i < 0) return false;
    const old = e.cells[i],
      aquatic = ['fresh', 'marine'].includes(crops.get(kind)?.bed);
    if (old !== 0 && !native.has(old) && !(aquatic && water.has(old))) return false;
    e.write(i, id);
    return true;
  }
  function stalk(kind) {
    const bed = crops.get(kind)?.bed;
    if (bed === 'fungus') return 43;
    if (bed === 'moss') return MOSS;
    if (bed === 'fresh' || bed === 'marine') return LEAF;
    return WOOD;
  }
  function seedProgress(e, i, kind, amount) {
    const soil = seedBed(e, i, kind);
    if (limitations(e, i, kind, soil)) return;
    const substrate = e.cells[soil];
    if (kind === 7) kind = substrate === 37 || substrate === 155 ? FLOWER : LEAF;
    // Spores in humus produce a fruiting body. Ordinary moist mud produces mycelium.
    if (kind === 43 && substrate === 132) kind = 130;
    const old = e.growthAge[i];
    if (old >= matureStage) return;
    const next = Math.min(old + amount, matureStage);
    const crossing = (t) => old < t && next >= t;
    const stem = position(e, i, 0, -1),
      crown = position(e, i, 0, -2);
    const axis = stalk(kind),
      tip = axis === 43 ? 43 : LEAF;
    // Keep the seed in place until it has actually rooted. Later writes are done
    // one cell per milestone, and an excavated or obstructed stem cannot grow a crown.
    if (crossing(rootStage)) {
      e.write(i, axis, axis === WOOD ? 0xff497c64 : undefined);
    } else if (crossing(stemStage)) {
      if (!growInto(e, stem, axis, kind)) return;
    } else if (crossing(leafStage)) {
      if (e.cells[stem] !== axis) return;
      if (!growInto(e, crown, tip, kind)) return;
      if (kind === LEAF || kind === FLOWER) e.unlock('germination');
    } else if (crossing(crownStage)) {
      if (e.cells[stem] !== axis || e.cells[crown] !== tip) return;
      const side = i % 2 === 0 ? 1 : -1;
      let leaf = position(e, i, side, -1);
      if (!growInto(e, leaf, tip, kind)) {
        leaf = position(e, i, -side, -1);
        growInto(e, leaf, tip, kind);
      }
    } else if (crossing(matureStage)) {
      if (e.cells[stem] !== axis || e.cells[crown] !== tip) return;
      e.write(crown, kind);
      if (kind === FLOWER && (substrate === LOAM || substrate === 155)) e.unlock('bloom');
      const key = growthKeys.get(kind)?.find(([bed]) => bed === substrate)?.[1];
      if (key) e.unlock(key);
    }
    e.growthAge[i] = next;
    e.plantKind[i] = kind;
  }

  // A touching reagent can prompt an established plant or fungal tissue to mature.
  // Only marked roots and a short, continuous column of living tissue can anchor it.
  function support(e, i, kind) {
    let here = i;
    for (let depth = 0; depth < 5; depth++) {
      const below = e.neighbor(here, 3);
      if (below < 0) return -1;
      if (acceptedBed(kind, e.cells[below])) return below;
      if (!tissue[e.cells[below]] || (e.cells[below] !== WOOD && !e.plantKind[below])) return -1;
      here = below;
    }
    return -1;
  }

  function react(e, a, b, rule) {
    const [, , productA, productB, key, , condition] = rule;
    if (seedRules.has(key)) return false; // Seedling development records these at the real milestone.
    if (!e.rules.growth || (condition && !condition(e, a, b))) return false;
    const source = key === 'mossbed' || key === 'algae' || key === 'contact-18-181' ? b : a;
    const kind = e.cells[source];
    const bed = support(e, source, kind);
    if (limitations(e, source, kind, bed)) return false;
    if (e.plantKind[source]) return false;
    if (!e.growthAge[source]) e.growthAge[source] = 1;
    e.retryContact = true;
    if (e.growthAge[source] < 24) return false;
    e.growthAge[source] = 0;
    if (productA !== null) e.write(a, productA);
    if (productB !== null) e.write(b, productB);
    e.unlock(key);
    return true;
  }

  function step(e) {
    if (!e.rules.growth || e.tick % 2) return;
    const amount = 2 * e.rules.growth;
    for (let i = e.cells.length - 1; i >= 0; i--) {
      const kind = seedKind(e, i);
      if (kind) {
        seedProgress(e, i, kind, amount);
      } else if (e.growthAge[i] < 24 && (e.growthAge[i] || (e.created[i] && matures[e.cells[i]]))) {
        const bed = support(e, i, e.cells[i]);
        if (!limitations(e, i, e.cells[i], bed)) {
          e.growthAge[i] = Math.min(24, e.growthAge[i] + amount);
          if (e.growthAge[i] === 24) {
            e.active[i] = 1;
            e.hasWork = true;
          }
        }
      }
    }
  }

  function describe(e, i) {
    if (i < 0 || i >= e.cells.length) return null;
    let kind = seedKind(e, i);
    if (!kind && tissue[e.cells[i]]) {
      // All visible shoots emitted by a root lie on its stem, crown or first side branch.
      for (const [dx, dy] of [
        [0, 1],
        [0, 2],
        [1, 1],
        [-1, 1],
      ]) {
        const root = position(e, i, dx, dy);
        if (root < 0 || !e.plantKind[root] || e.growthAge[root] < stemStage) continue;
        if (dy === 2 && e.cells[root - e.width] !== stalk(e.plantKind[root])) continue;
        i = root;
        kind = e.plantKind[i];
        break;
      }
    }
    if (!kind) return null;
    const age = e.growthAge[i],
      bed = seedBed(e, i, kind);
    const stage =
      age < rootStage
        ? '种子'
        : age < stemStage
          ? '生根'
          : age < leafStage
            ? '抽芽'
            : age < matureStage
              ? '展叶'
              : '成熟';
    return { kind, stage, age, root: i, reason: age < matureStage ? limitations(e, i, kind, bed) : '' };
  }
  window.MatterBotany = Object.freeze({
    paint,
    sowAt,
    react,
    step,
    describe,
    sowingHint(id) {
      const habitats = {
        land: '撒在湿润、有光的土层上',
        moss: '将孢子撒在湿润的岩面或土层',
        fungus: '将孢子撒到潮湿的有机基质上，菌类也能在暗处生长',
        fresh: '在淡水边缘播种',
        marine: '在盐水中播种',
      };
      return habitats[crops.get(id)?.bed] + '。按 V 点击种粒可查看生长条件。';
    },
    isCrop: (id) => crops.has(id),
    isSeed: (id) => native.has(id),
  });
})();
