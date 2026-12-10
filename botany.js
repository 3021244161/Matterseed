/* Propagules fall with the particle grid. Each living root owns its development clock. */
(() => {
  'use strict';
  if (typeof module !== 'undefined' && module.exports) require('./plant-species.js');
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
  const {crops, native, shootForms, organs, livingWood, maxSpacing} = window.MatterPlantSpecies;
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
  const foliage = new Uint8Array(256);
  for (const id of crops.keys()) if (!native.has(id)) foliage[id] = 1;
  const LITTER = 40,
    COMPOST = 41,
    ROTTEN = 128;
  const OK = 0,
    DRY = 1,
    DARK = 2,
    NO_BED = 3,
    FRESH_LOST = 4,
    SALT_LOST = 5;
  const CHILL = 6,
    HEAT = 7,
    FROST_DAMAGE = 8,
    HEAT_DAMAGE = 9;
  const OIL_TRACE = 10,
    OIL_ROOT = 11,
    OIL_LEAF = 12;
  const reasons = [
    '',
    '根区缺水',
    '光照不足',
    '根系失去基质',
    '缺少淡水栖地',
    '缺少盐水栖地',
    '持续低温',
    '持续高温',
    '低温冻伤',
    '高温灼伤',
    '轻度油污暴露',
    '根区油污',
    '叶面覆油',
  ];
  const stressRate = [0, 9, 8, 16, 14, 14, 9, 12, 64, 80, 4, 17, 14];
  const stronger = (a, b) => (stressRate[a] >= stressRate[b] ? a : b);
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
      depth < 5 && below >= 0 && (e.cells[below] === LEAF || e.cells[below] === MOSS);
      depth++
    ) {
      below = e.neighbor(below, 3);
      if (below >= 0 && terrestrial.has(e.cells[below]) && acceptedBed(kind, e.cells[below])) return below;
    }
    return -1;
  }
  function establishedBed(e, i, kind) {
    const bed = seedBed(e, i, kind);
    if (bed >= 0 && acceptedBed(kind, e.cells[bed])) return bed;
    // A grown plant can root through a thicker mat of turf, provided it is
    // continuous all the way to real soil. A suspended crown supplies no bed.
    let below = e.neighbor(i, 3);
    for (let depth = 0; depth < 6 && below >= 0; depth++) {
      if (acceptedBed(kind, e.cells[below])) return below;
      if (e.cells[below] !== LEAF && e.cells[below] !== MOSS) break;
      below = e.neighbor(below, 3);
    }
    return -1;
  }

  function limitations(e, i, kind, bed) {
    if (!e.rules.growth) return '世界已暂停生长';
    if (bed < 0 || !acceptedBed(kind, e.cells[bed])) return '需要合适的基质';
    if (e.pollution?.activeCount && Math.max(e.oilResidue[bed], e.oilResidue[i]) >= 35) return '油污抑制生根';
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
  function sowSubmerged(e, i, id) {
    if (!crops.has(id) || !e.fluids.makeRoom(i)) return false;
    return paint(e, i, id);
  }
  // Follow a single exposed surface. A roof, another seed or an unsuitable
  // liquid ends the ray, even if good soil lies farther down this column.
  function surfaceSite(e, x, y, radius, kind) {
    let i = y * e.width + x;
    for (let up = 0; e.cells[i] && up <= radius && i >= e.width; up++) {
      const id = e.cells[i];
      if (!acceptedBed(kind, id) && id !== LEAF && id !== MOSS) return -1;
      i -= e.width;
    }
    if (e.cells[i]) return -1;
    while (i + e.width < e.cells.length && !e.cells[i + e.width]) i += e.width;
    return seedBed(e, i, kind) >= 0 ? i : -1;
  }

  function plantingSites(e, x, y, radius, id, limit = Infinity) {
    const profile = crops.get(id);
    const sites = [];
    if (!profile || x < 0 || x >= e.width || y < 0 || y >= e.height) return sites;
    const spacing = shootForms.get(profile.kind)?.spacing || 3;
    const consider = (gx) => {
      if (gx < 0 || gx >= e.width || sites.length >= limit) return;
      const site = surfaceSite(e, gx, y, radius, profile.kind);
      if (site < 0 || covered(e, site)) return;
      const gy = Math.floor(site / e.width);
      for (let row = Math.max(0, gy - 2); row <= Math.min(e.height - 1, gy + 2); row++) {
        for (let col = Math.max(0, gx - maxSpacing + 1); col <= Math.min(e.width - 1, gx + maxSpacing - 1); col++) {
          const neighbor = row * e.width + col;
          const other = e.plantKind[neighbor] || covered(e, neighbor)?.plantKind;
          if (other && Math.abs(col - gx) < Math.max(spacing, shootForms.get(other)?.spacing || 3)) return;
        }
      }
      if (sites.some(i => Math.abs(i % e.width - gx) < spacing && Math.abs(Math.floor(i / e.width) - gy) <= 2)) return;
      sites.push(site);
    };
    consider(x);
    for (let d = 1; d <= radius && sites.length < limit; d++) {
      consider(x - d);
      consider(x + d);
    }
    return sites;
  }

  function plant(e, x, y, radius, id, limit) {
    const sites = plantingSites(e, x, y, radius, id, limit);
    for (const i of sites) {
      paint(e, i, id);
      e.seedBeds.add(i);
    }
    if (!sites.length) e.paintBlocked = '笔下没有空着的适生床位';
    return sites.length;
  }

  function holdsSeed(e, i) {
    if (!e.seedBeds.has(i)) return false;
    if (seedBed(e, i, e.plantKind[i]) >= 0) return true;
    e.seedBeds.delete(i);
    return false;
  }

  function checkpoint(e) {
    const shoots = [];
    for (let i=0; i<e.shootNode.length; i++) if (e.shootNode[i]) shoots.push([i, e.shootNode[i]]);
    const canopy = [];
    for (const [i, leaf] of e.foliage.layers) if (leaf.shootNode) canopy.push([i, leaf.shootNode]);
    if (!shoots.length && !canopy.length && !e.seedBeds.size) return undefined;
    const beds = [...e.seedBeds].sort((a,b) => a-b);
    canopy.sort((a,b) => a[0]-b[0]);
    return {version:1, beds, shoots, canopy};
  }

  function restorePlanting(data, cells, fields, foliage) {
    if (data === undefined) return new Set();
    const bad = () => { throw new Error('存档中的植株组织或床位无效'); };
    if (!data || data.version !== 1) bad();
    for (const rows of [data.beds, data.shoots, data.canopy]) if (!Array.isArray(rows) || rows.length > cells.length) bad();
    let last = -1;
    for (const i of data.beds) {
      const kind = fields.plantKind[i], profile = crops.get(kind);
      if (!Number.isInteger(i) || i <= last || i >= cells.length || !kind || profile?.grain !== cells[i] ||
          fields.growthAge[i] >= rootStage) bad();
      last = i;
    }
    for (const [rows, lower] of [[data.shoots,false],[data.canopy,true]]) {
      last = -1;
      for (const row of rows) {
        if (!Array.isArray(row) || row.length !== 2 || !row.every(Number.isInteger)) bad();
        const [i, code] = row, organ = organs.get(code);
        if (i <= last || i >= cells.length || !organ || organ.node.id !== (lower ? foliage.get(i)?.id : cells[i])) bad();
        if (lower) foliage.get(i).shootNode = code;
        else fields.shootNode[i] = code;
        last = i;
      }
    }
    return new Set(data.beds);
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
    if (water.has(old) && window.MatterFoliage.isLeaf(id)) return e.foliage.growLeaf(i, id);
    if (old !== 0 && (!native.has(old) || e.seedBeds.has(i)) && !(aquatic && water.has(old))) return false;
    // Growing into submerged space must displace its real water and cannot
    // overwrite a different plant hidden in the same cell.
    if (water.has(old) && (covered(e, i) || !e.fluids.makeRoom(i))) return false;
    e.write(i, id, id === WOOD ? livingWood : undefined);
    return true;
  }
  function stalk(kind) {
    const bed = crops.get(kind)?.bed;
    if (bed === 'fungus') return 43;
    if (bed === 'moss') return MOSS;
    if (bed === 'fresh' || bed === 'marine') return LEAF;
    return WOOD;
  }
  function covered(e, i) {
    return i >= 0 && e.foliage?.layers.size ? e.foliage.at(i) : null;
  }
  function livingAt(e, i) {
    return i < 0 ? 0 : e.foliage?.plantAt(i) || e.cells[i];
  }
  function isLivingWood(e, i) {
    return i >= 0 && e.cells[i] === WOOD && (e.colors[i] === livingWood || !!e.shootNode[i] ||
      (!!e.plantKind[i] && e.growthAge[i] >= rootStage));
  }
  function attached(e, root, kind, form, node) {
    while (node) {
      const i = position(e, root, node.x, node.y - 2);
      if (i < 0 || livingAt(e, i) !== node.id || (covered(e, i)?.shootNode ?? e.shootNode[i]) !== kind*256+node.index) return false;
      node = form.nodes[node.parent];
    }
    return livingAt(e, position(e, root, 0, -1)) === stalk(kind) &&
      livingAt(e, position(e, root, 0, -2)) === kind;
  }
  function extendShoot(e, root, kind, amount) {
    const form = shootForms.get(kind);
    const age = e.growthAge[root];
    if (!form || age >= matureStage + form.stages.length * 8) return;
    if (rootCondition(e, root, kind, establishedBed(e, root, kind)) !== OK) return;
    const next = Math.min(age + amount, matureStage + form.stages.length * 8);
    const stage = Math.floor((next - matureStage) / 8);
    if (stage > Math.floor((age - matureStage) / 8)) {
      for (const node of form.stages[stage - 1]) {
        const i = position(e, root, node.x, node.y - 2);
        if (i < 0 || !attached(e, root, kind, form, form.nodes[node.parent])) continue;
        if (!e.cells[i] && !covered(e, i)) {
          e.write(i, node.id, node.color);
          e.shootNode[i] = kind*256+node.index;
        }
        else if (water.has(e.cells[i]) && e.foliage.growLeaf(i, node.id)) {
          const leaf = e.foliage.at(i);
          leaf.color = node.color;
          leaf.shootNode = kind*256+node.index;
        }
      }
    }
    e.growthAge[root] = next;
  }
  function seedProgress(e, i, kind, amount) {
    const old = e.growthAge[i];
    if (old >= matureStage) return extendShoot(e, i, kind, amount);
    const soil = seedBed(e, i, kind);
    if (limitations(e, i, kind, soil)) return;
    const substrate = e.cells[soil];
    if (kind === 7) kind = substrate === 37 || substrate === 155 ? FLOWER : LEAF;
    // Spores in humus produce a fruiting body. Ordinary moist mud produces mycelium.
    if (kind === 43 && substrate === 132) kind = 130;
    const next = Math.min(old + amount, matureStage);
    const crossing = (t) => old < t && next >= t;
    const stem = position(e, i, 0, -1),
      crown = position(e, i, 0, -2);
    const axis = stalk(kind),
      tip = axis === 43 ? 43 : LEAF;
    // Keep the seed in place until it has actually rooted. Later writes are done
    // one cell per milestone, and an excavated or obstructed stem cannot grow a crown.
    if (crossing(rootStage)) {
      e.write(i, axis, axis === WOOD ? livingWood : undefined);
    } else if (crossing(stemStage)) {
      if (!growInto(e, stem, axis, kind)) return;
    } else if (crossing(leafStage)) {
      if (livingAt(e, stem) !== axis) return;
      if (!growInto(e, crown, tip, kind)) return;
      if (kind === LEAF || kind === FLOWER) e.unlock('germination');
    } else if (crossing(crownStage)) {
      if (livingAt(e, stem) !== axis || livingAt(e, crown) !== tip) return;
      const side = i % 2 === 0 ? 1 : -1;
      let leaf = position(e, i, side, -1);
      if (!growInto(e, leaf, tip, kind)) {
        leaf = position(e, i, -side, -1);
        growInto(e, leaf, tip, kind);
      }
    } else if (crossing(matureStage)) {
      if (livingAt(e, stem) !== axis || livingAt(e, crown) !== tip) return;
      if (covered(e, crown)) {
        if (!e.foliage.changeLeaf?.(crown, kind)) return;
      } else e.write(crown, kind);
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
    const oilBefore = e.pollution?.activeCount ? e.pollution.massAt(a) + e.pollution.massAt(b) : 0;
    if (productA !== null) e.write(a, productA);
    if (productB !== null) e.write(b, productB);
    if (oilBefore) e.pollution.conserveReaction(a, b, oilBefore);
    e.unlock(key);
    return true;
  }

  function temperatureCause(temperature) {
    if (temperature >= 62) return HEAT_DAMAGE;
    if (temperature <= -22) return FROST_DAMAGE;
    if (temperature > 42) return HEAT;
    if (temperature < 2) return CHILL;
    return OK;
  }

  function owner(e, i) {
    if (e.plantKind[i] && e.growthAge[i] >= rootStage) return i;
    const organ = organs.get(covered(e, i)?.shootNode ?? e.shootNode[i]);
    if (organ) {
      const {kind, form, node} = organ;
      const root = position(e, i, -node.x, 2 - node.y);
      return root >= 0 && e.plantKind[root] === kind && e.growthAge[root] >= matureStage &&
        attached(e, root, kind, form, node) ? root : -1;
    }
    const rootAt = (dx, dy) => {
      const root = position(e, i, dx, dy);
      if (root < 0) return -1;
      const layer = covered(e, root),
        kind = layer?.plantKind ?? e.plantKind[root];
      if (!kind || (layer?.growthAge ?? e.growthAge[root]) < stemStage) return -1;
      if (dy === 2 && livingAt(e, root - e.width) !== stalk(kind)) return -1;
      return root;
    };
    for (const [dx, dy] of [
      [0, 1],
      [0, 2],
      [1, 1],
      [-1, 1],
    ]) {
      const root = rootAt(dx, dy);
      if (root >= 0) return root;
    }
    return -1;
  }

  function waterBeside(e, i, bed, accepted) {
    if (bed >= 0 && accepted.has(e.cells[bed])) return true;
    for (let d = 0; d < 4; d++) {
      const n = e.neighbor(i, d);
      if (n >= 0 && accepted.has(e.cells[n])) return true;
    }
    return false;
  }

  function rootCondition(e, i, kind, bed) {
    let cause = temperatureCause(covered(e, i)?.temperature ?? e.temperature[i]);
    if (cause === FROST_DAMAGE || cause === HEAT_DAMAGE) return cause;
    const ecology = crops.get(kind)?.bed;
    if (ecology === 'fresh' && !waterBeside(e, i, bed, fresh)) return stronger(cause, FRESH_LOST);
    if (ecology === 'marine' && !waterBeside(e, i, bed, saltWater)) return stronger(cause, SALT_LOST);
    if (bed < 0 || !acceptedBed(kind, e.cells[bed])) return stronger(cause, NO_BED);
    if (e.pollution?.activeCount) {
      const rootOil = Math.max(e.oilResidue[bed], window.MatterPollution.dose(e, i));
      if (rootOil >= 36) return OIL_ROOT;
      let leaves = 0,
        coating = 0;
      for (const [dx, dy] of [
        [0, -1],
        [0, -2],
        [-1, -1],
        [1, -1],
      ]) {
        const at = position(e, i, dx, dy);
        if (at < 0 || !foliage[livingAt(e, at)]) continue;
        leaves++;
        coating += window.MatterPollution.dose(e, at);
      }
      const mean = leaves ? coating / leaves : 0;
      if (mean >= 36) cause = stronger(cause, OIL_LEAF);
      else if (rootOil >= 18 || mean >= 18) cause = stronger(cause, OIL_TRACE);
    }
    const damp = e.moisture[bed];
    if (damp < (ecology === 'fungus' ? 26 : 19) && !waterBeside(e, i, bed, water))
      cause = stronger(cause, DRY);
    if (ecology !== 'fungus') {
      let light = e.light[i];
      // A mature plant captures light at its actual leaves, not just at its
      // shaded root. Opaque objects above the stem cannot donate their incident light.
      for (const [dx, dy] of [
        [0, -1],
        [0, -2],
        [-1, -1],
        [1, -1],
      ]) {
        const at = position(e, i, dx, dy);
        if (at >= 0 && (foliage[livingAt(e, at)] || isLivingWood(e, at)))
          light = Math.max(light, e.light[at]);
      }
      const form = shootForms.get(kind);
      if (light < 18 && form && e.growthAge[i] > matureStage) {
        for (const node of form.nodes.slice(1)) {
          if (node.id !== WOOD && attached(e, i, kind, form, node))
            light = Math.max(light, e.light[position(e, i, node.x, node.y - 2)]);
        }
      }
      if (light < 18) cause = stronger(cause, DARK);
    }
    return cause;
  }

  function shadedByConstruction(e, i) {
    if (e.light[i] >= 7) return false;
    // Overlapping crowns share the same skylight column. Inspect it at most
    // once during this tick, even if an entire grove lies under one new roof.
    const x = i % e.width;
    if (!e.nativeShade || e.nativeShade.cells !== e.cells)
      e.nativeShade = {
        cells: e.cells,
        tick: new Float64Array(e.width).fill(-1),
        mask: new Uint8Array(e.cells.length),
      };
    const cache = e.nativeShade;
    if (cache.tick[x] !== e.tick) {
      let constructed = 0;
      for (let at = x; at < e.cells.length; at += e.width) {
        cache.mask[at] = constructed;
        const id = e.cells[at];
        if (!tissue[id] && e.materialProperties[id].transmission < 0.12) constructed = e.created[at];
      }
      cache.tick[x] = e.tick;
    }
    return !!cache.mask[i];
  }

  function looseCondition(e, i, id, layer) {
    let cause = temperatureCause(layer?.temperature ?? e.temperature[i]);
    if (cause === FROST_DAMAGE || cause === HEAT_DAMAGE) return cause;
    if (e.pollution?.activeCount) {
      const oil = window.MatterPollution.dose(e, i);
      if (oil >= 36) cause = stronger(cause, OIL_LEAF);
      else if (oil >= 18) cause = stronger(cause, OIL_TRACE);
      if (!(layer?.created ?? e.created[i]) && (id === LEAF || id === FLOWER)) {
        const bed = establishedBed(e, i, id);
        if (bed >= 0 && e.oilResidue[bed] >= 36) return OIL_ROOT;
      }
    }
    // Authored canopies represent established habitat. Their disconnected
    // pixel highlights are still vulnerable to a lethal climate or a new roof.
    if (!(layer?.created ?? e.created[i])) {
      if ((layer?.moisture ?? e.moisture[i]) < 4) cause = stronger(cause, DRY);
      if (crops.get(id)?.bed !== 'fungus' && shadedByConstruction(e, i)) cause = stronger(cause, DARK);
      return cause;
    }
    const parent = owner(e, i);
    if (parent >= 0) return cause; // Its marked root accounts for shared soil and light.
    if (layer?.shootNode ?? e.shootNode[i]) return stronger(cause, NO_BED);
    const below = e.neighbor(i, 3);
    if (
      isLivingWood(e, i) || isLivingWood(e, below)
    )
      return stronger(cause, NO_BED);
    const kind = id === WOOD ? LEAF : id,
      soil = establishedBed(e, i, kind);
    const bed = soil >= 0 ? soil : support(e, i, kind);
    return stronger(cause, rootCondition(e, i, kind, bed));
  }

  function retireTissue(e, i) {
    if (covered(e, i)) {
      e.foliage.wither(i);
      return;
    }
    const id = e.cells[i];
    e.write(i, id === WOOD ? ROTTEN : crops.get(id)?.bed === 'fungus' ? COMPOST : LITTER);
  }

  function retireRoot(e, i, kind) {
    const form = shootForms.get(kind);
    if (form) for (let k=form.nodes.length-1; k>0; k--) {
      const node = form.nodes[k];
      if (attached(e, i, kind, form, node)) retireTissue(e, position(e, i, node.x, node.y-2));
    }
    // Only the local shoot made by this root is affected. An adjoining
    // independent root and the surrounding meadow keep their own life cycles.
    const axis = stalk(kind),
      stem = position(e, i, 0, -1),
      crown = position(e, i, 0, -2);
    const s = covered(e, stem),
      c = covered(e, crown);
    if (
      stem >= 0 &&
      livingAt(e, stem) === axis &&
      (s?.created ?? e.created[stem]) &&
      !(s?.plantKind ?? e.plantKind[stem])
    ) {
      if (
        crown >= 0 &&
        (c?.created ?? e.created[crown]) &&
        !(c?.plantKind ?? e.plantKind[crown]) &&
        (livingAt(e, crown) === kind || livingAt(e, crown) === LEAF || livingAt(e, crown) === 43)
      )
        retireTissue(e, crown);
      retireTissue(e, stem);
    }
    // Other side leaves lose support after the root is gone and decay on their own clocks.
    retireTissue(e, i);
  }

  function environment(e) {
    // Visit a stripe each tick. Each living cell takes one observation every
    // twelve simulation steps, including while the world's growth clock is paused.
    const state = e.plantStress;
    if (!state) return;
    for (let y = e.tick % 12; y < e.height; y += 12) {
      const end = (y + 1) * e.width;
      for (let i = y * e.width; i < end; i++) {
        const layer = covered(e, i),
          id = layer ? livingAt(e, i) : e.cells[i];
        const kind = layer?.plantKind ?? e.plantKind[i],
          age = layer?.growthAge ?? e.growthAge[i];
        const root = kind && age >= rootStage && !native.has(id);
        if (!root && !foliage[id] && !isLivingWood(e, i)) continue;
        let cause;
        if (root) {
          const bed = establishedBed(e, i, kind);
          cause = rootCondition(e, i, kind, bed);
          // Transpiration slowly consumes bound water. A nearby watercourse
          // replenishes the bed through the existing moisture solver.
          if (
            age >= matureStage &&
            bed >= 0 &&
            !water.has(e.cells[bed]) &&
            e.moisture[bed] > 0 &&
            (Math.floor(e.tick / 12) + i) % 4 === 0
          )
            e.moisture[bed]--;
        } else {
          cause = looseCondition(e, i, id, layer);
        }
        const old = layer?.plantStress ?? state[i],
          next = cause ? Math.min(255, old + stressRate[cause]) : Math.max(0, old - 12);
        if (next === old) continue;
        if (old >> 5 !== next >> 5) e.frameDirty = true;
        if (layer) e.foliage.setStress(i, next);
        else state[i] = next;
        if (next >= 224) {
          if (root) retireRoot(e, i, kind);
          else retireTissue(e, i);
        }
      }
    }
  }

  function step(e) {
    environment(e);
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
    const sampled = i,
      cell = covered(e, i),
      sampledId = livingAt(e, i);
    let kind = cell?.plantKind || seedKind(e, i);
    if (!kind && tissue[sampledId]) {
      const root = owner(e, i);
      if (root >= 0) {
        i = root;
        kind = covered(e, i)?.plantKind || e.plantKind[i];
      }
    }
    if (!kind) {
      const id = sampledId;
      if (!foliage[id] && !isLivingWood(e, i)) return null;
      const stress = cell?.plantStress ?? e.plantStress?.[i] ?? 0;
      return {
        kind: id,
        stage: '成株组织',
        age: cell?.growthAge ?? e.growthAge[i],
        root: null,
        stress,
        reason: reasons[looseCondition(e, i, id, cell)] || (stress ? '正在恢复' : ''),
      };
    }
    const rootLayer = covered(e, i);
    const age = rootLayer?.growthAge ?? e.growthAge[i],
      bed = age >= rootStage ? establishedBed(e, i, kind) : seedBed(e, i, kind);
    const stage =
      age < rootStage
        ? (e.seedBeds.has(i) ? '着床待萌发' : '种子')
        : age < stemStage
          ? '生根'
          : age < leafStage
            ? '抽芽'
            : age < matureStage
              ? '展叶'
              : '成熟';
    const stress = Math.max(
      rootLayer?.plantStress ?? e.plantStress?.[i] ?? 0,
      cell?.plantStress ?? e.plantStress?.[sampled] ?? 0,
    );
    const sampledTemperature =
      sampled !== i ? temperatureCause(cell?.temperature ?? e.temperature[sampled]) : OK;
    const reason =
      age < rootStage
        ? limitations(e, i, kind, bed)
        : reasons[sampledTemperature || rootCondition(e, i, kind, bed)] ||
          (stress ? '正在恢复' : age < matureStage ? limitations(e, i, kind, bed) : '');
    return { kind, stage, age, root: i, stress, reason };
  }
  window.MatterBotany = Object.freeze({
    paint,
    plant,
    plantingSites,
    holdsSeed,
    checkpoint,
    restorePlanting,
    flowerSite(e, i) {
      const root = owner(e, i);
      return root >= 0 && e.plantKind[root] === FLOWER ? root : i;
    },
    sowAt,
    sowSubmerged,
    react,
    step,
    describe,
    isLivingWood,
    sowingHint(id, scatter = false) {
      const habitats = {
        land: '撒在湿润、有光的土层上',
        moss: '将孢子撒在湿润的岩面或土层',
        fungus: '将孢子撒到潮湿的有机基质上，菌类也能在暗处生长',
        fresh: '在淡水边缘播种',
        marine: '在盐水中播种',
      };
      return (scatter ? '散撒的种粒会随重力和水流移动。' : '沿床面播种，浅绿色标记是可用床位。') +
        habitats[crops.get(id)?.bed] + '。';
    },
    isCrop: (id) => crops.has(id),
    isSeed: (id) => native.has(id),
  });
})();
