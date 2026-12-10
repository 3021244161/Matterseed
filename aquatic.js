/* Salt exposure follows the water material at the fish's gill cell. A local
   path search also finds reachable food and oil within swimming distance. */
(() => {
  'use strict';
  const BRINE = 35;
  const wet = (id) => window.MatterSim.isAqueousWater(id);
  const edible = (id) => id === 39 || id === 120 || id === 121 || id === 122;
  const radius = 8;
  const scratch = new WeakMap();
  const item = {
    id: 'fish',
    name: '淡水鱼',
    group: '生态',
    cost: 16,
    description:
      '小鱼以藻类和浮萍为食。鱼鳃所在格变成盐水后，应激会逐步累积，持续接触会损伤鱼体。回到淡水可逐渐恢复，离水太久会缺氧。',
  };
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

  function sample(e, x, y, forage = false) {
    if (x < 0 || y < 0 || x >= e.width || y >= e.height || !Number.isInteger(x) || !Number.isInteger(y))
      return { wet: false, inBrine: false, salinity: 0, count: 0 };
    const start = y * e.width + x;
    if (!wet(e.cells[start])) return { wet: false, inBrine: false, salinity: 0, count: 0 };
    const inBrine = e.cells[start] === BRINE;
    let q = scratch.get(e);
    if (!q) {
      const slots = 1 + 2 * radius * (radius + 1);
      q = {
        seen: new Uint32Array(e.cells.length),
        queue: new Uint32Array(slots),
        first: new Int32Array(slots),
        pass: 0,
      };
      scratch.set(e, q);
    }
    if (++q.pass > 0xffffffff) {
      q.seen.fill(0);
      q.pass = 1;
    }
    let head = 0,
      tail = 1,
      oilAmount = 0,
      foodStep = -1,
      found = false;
    q.queue[0] = start;
    q.first[0] = -1;
    q.seen[start] = q.pass;
    // Food routes and oil exposure cannot sample through a sealed wall.
    for (let distance = 0; distance <= radius; distance++) {
      const end = tail;
      for (; head < end; head++) {
        const i = q.queue[head];
        oilAmount += e.oilResidue[i];
        if (forage && !found && edible(e.vegetation?.organ[i]||e.foliage?.plantAt(i))) {
          found = true;
          foodStep = q.first[head];
        }
        if (distance === radius && !forage) continue;
        for (let d = 0; d < 4; d++) {
          const n = e.neighbor(i, d);
          if (n < 0) continue;
          if (
            forage &&
            !found &&
            (edible(e.cells[n]) || (wet(e.cells[n]) && edible(e.vegetation?.organ[n]||e.foliage?.plantAt(n))))
          ) {
            found = true;
            foodStep = q.first[head];
          }
          if (distance === radius || q.seen[n] === q.pass || !wet(e.cells[n])) continue;
          q.seen[n] = q.pass;
          q.first[tail] = head === 0 ? n : q.first[head];
          q.queue[tail++] = n;
        }
      }
      if (head === tail) break;
    }
    return {
      wet: true,
      oil: clamp(Math.round((oilAmount * 1.8) / tail), 0, 100),
      inBrine,
      salinity: inBrine ? 100 : 0, // Historical API and save field; future samples are categorical.
      count: tail,
      foodStep,
    };
  }

  const spawn = (id) => ({
    saltStress: 0,
    salinity: id === BRINE ? 100 : 0,
    airAccess: wet(id) ? 'gills' : 'stranded',
  });
  function canPlace(e, x, y) {
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= e.width || y >= e.height)
      return false;
    const id = e.cells[y * e.width + x];
    return wet(id) || id === 0;
  }
  function retire(s, a, cause) {
    const e = s.engine,
      i = a.y * e.width + a.x;
    // Make room for the organic material returned by Session.retire without
    // replacing a water parcel. In an entirely sealed tank, no matter is added.
    if (wet(e.cells[i])) e.fluids.makeRoom(i);
    s.retire(a, cause);
  }
  function feed(s, a) {
    if (a.energy >= 108) return;
    const e = s.engine,
      i = a.y * e.width + a.x;
    for (let d = 0; d < 5; d++) {
      const n = d === 4 ? i : e.neighbor(i, d);
      if (n < 0) continue;
      const cover = e.foliage?.at(n),
        id = cover ? cover.id : e.cells[n];
      if (!edible(id) || (cover && !wet(e.cells[n]))) continue;
      if (!e.vegetation?.erase(n) && !e.foliage?.consume(n)) e.write(n, 0);
      a.energy = Math.min(140, a.energy + 22);
      s.counters.fed++;
      return;
    }
  }
  function swim(s, a, habitat) {
    const e = s.engine,
      i = a.y * e.width + a.x;
    let choice = -1,
      high = -Infinity;
    const turn = s.random();
    const oilHere = Math.max(habitat.oil || 0, window.MatterPollution.exposure(e, a.x, a.y));
    for (let d = 0; d < 4; d++) {
      const n = e.neighbor(i, d);
      if (n < 0 || !wet(e.cells[n])) continue;
      const dx = (n % e.width) - a.x;
      let score = s.random() * 2;
      if (dx === a.heading) score += 1.15;
      if (!dx && turn < 0.34) score += 1.55;
      const nx = n % e.width,
        ny = Math.floor(n / e.width),
        nearOil = window.MatterPollution.exposure(e, nx, ny);
      const nextBrine = e.cells[n] === BRINE;
      if (a.energy < 98 && !habitat.inBrine && !nextBrine && oilHere < 20 && nearOil < 24 && n === habitat.foodStep)
        score += 8;
      if (nextBrine !== habitat.inBrine) score += nextBrine ? -32 : 32;
      if (oilHere > 10 || a.oilStress > 15) {
        const neighbor = sample(e, nx, ny);
        score += (oilHere - Math.max(nearOil, neighbor.oil || 0)) * 0.32;
      } else if (nearOil > oilHere + 8) {
        score -= (nearOil - oilHere) * 0.32;
      }
      if (score > high) {
        high = score;
        choice = n;
      }
    }
    if (choice < 0) return;
    const nx = choice % e.width;
    if (nx !== a.x) a.heading = nx > a.x ? 1 : -1;
    a.x = nx;
    a.y = Math.floor(choice / e.width);
  }
  function onLand(s, a) {
    const e = s.engine;
    if (!e.rules.gravity || (e.rules.gravity === 0.5 && s.tick % 2)) return;
    for (let n = 0; n < (e.rules.gravity === 2 ? 2 : 1); n++) {
      const y = a.y + 1;
      if (y >= e.height) return;
      const id = e.sample(a.x, y);
      if (!id || wet(id) || e.materialProperties[id].transport === 'gas') {
        a.y = y;
        if (wet(id)) return;
      } else {
        if (s.tick % 6 === 0)
          for (const dx of [a.heading, -a.heading]) {
            if (a.x + dx >= 0 && a.x + dx < e.width && wet(e.sample(a.x + dx, a.y))) {
              a.x += dx;
              a.heading = dx;
              break;
            }
          }
        return;
      }
    }
  }
  function breed(s, a) {
    if (
      !s.engine.rules.growth ||
      a.energy < 98 ||
      a.cooldown ||
      a.saltStress > 12 ||
      a.oilStress > 12 ||
      s.agents.length >= 96
    )
      return;
    const other = s.agents.find(
      (b) =>
        b !== a &&
        b.type === 'fish' &&
        !b.cooldown &&
        b.energy >= 88 &&
        b.saltStress <= 12 &&
        b.oilStress <= 12 &&
        Math.abs(b.x - a.x) + Math.abs(b.y - a.y) <= 1 &&
        wet(s.read(b.x, b.y)),
    );
    if (!other) return;
    s.spawn('fish', a.x, a.y, [a, other]);
    a.cooldown = other.cooldown = 85;
    a.energy -= 25;
    other.energy -= 20;
    s.counters.births++;
  }

  function step(s, a, heatContact = 0, oilContact = 0) {
    const e = s.engine,
      period = 9 - a.genes.agility,
      active = (s.tick + a.id) % period === 0;
    const habitat = sample(e, a.x, a.y, active && a.energy < 98);
    a.salinity = habitat.salinity;
    const burial=habitat.wet?null:s.respiration.sample(a,pose(a,s.tick));
    a.burialDepth=burial?.depth||0;a.burialLoad=Math.round(burial?.load||0);
    a.airAccess=habitat.wet?'gills':burial?.covered?'buried':'stranded';
    const dose = Math.max(oilContact, habitat.oil || 0, window.MatterPollution.exposure(e, a.x, a.y));
    const toxic = s.oilDamage(a, dose);
    const temp = e.temperature[a.y * e.width + a.x];
    if (habitat.inBrine) {
      a.saltStress = clamp(a.saltStress + 3, 0, 100);
    } else if (habitat.wet) {
      a.saltStress = Math.max(0, a.saltStress - 3);
    }
    a.breath = clamp(a.breath + (habitat.wet ? 3 : -2), 0, 90);
    a.chill = clamp(a.chill + (temp < 1 ? (temp <= -12 ? 3 : 1) : -3), 0, 90);
    const heat = Math.max(
      heatContact,
      temp > 40 && s.tick % 3 === 0 ? Math.min(15, 1 + Math.floor((temp - 40) / 10)) : 0,
    );
    const air = a.breath === 0 ? 2 : 0,
      cold = a.chill >= 65 && s.tick % 2 === 0 ? 2 : 0;
    const salt = habitat.inBrine && a.saltStress >= 65 && s.tick % 2 === 0 ? (a.saltStress >= 90 ? 2 : 1) : 0;
    const damage = heat + air + cold + salt + toxic;
    a.condition =
      heat || temp > 40
        ? 'heat'
        : burial?.covered
          ? 'buried'
          : !habitat.wet && a.breath < 85
          ? 'air'
          : a.chill >= 45
            ? 'cold'
            : a.oilStress >= 15 && a.oilStress >= a.saltStress
              ? 'oil'
              : a.saltStress >= 15
                ? 'salt'
                : 'normal';
    a.hurtTicks = damage ? 8 : Math.max(0, a.hurtTicks - 1);
    a.health -= damage;
    if (a.health <= 0) {
      const causes = [
        ['heat', heat],
        ['air', air],
        ['cold', cold],
        ['salt', salt],
        ['oil', toxic],
      ];
      const [cause] = causes.reduce((largest, candidate) =>
        candidate[1] > largest[1] ? candidate : largest,
      );
      retire(s, a, cause === 'air' && burial?.covered ? 'buried' : cause);
      return false;
    }
    if (
      !damage &&
      habitat.wet &&
      !habitat.inBrine &&
      a.saltStress === 0 &&
      a.oilStress === 0 &&
      a.oilExposure < 8 &&
      a.chill === 0 &&
      s.tick % 36 === 0
    )
      a.health = Math.min(100, a.health + 1);
    if (!habitat.wet && !burial?.covered) {
      onLand(s, a);
      a.salinity = e.cells[a.y * e.width + a.x] === BRINE ? 100 : 0;
    }
    if (!active) return true;
    a.age++;
    a.cooldown = Math.max(0, a.cooldown - e.rules.growth);
    if (a.age % 6 === 0) a.energy--;
    if (a.energy <= 0 || a.age > 1500 + a.genes.agility * 130) {
      retire(s, a);
      return false;
    }
    if (habitat.wet) {
      feed(s, a);
      swim(s, a, habitat);
      a.salinity = e.cells[a.y * e.width + a.x] === BRINE ? 100 : 0;
      breed(s, a);
    }
    return true;
  }

  const frames = [
    [
      '.......f....',
      '..t..sggg...',
      '.ttsbbbbgg..',
      '..tcbaiaabee',
      '.ttsllliiic.',
      '..t..sfccb..',
      '.......r....',
    ],
    [
      '......ff....',
      '.t...sggg...',
      '..tsbbbbgg..',
      '...cbaiaabee',
      '..tsllliiic.',
      '.t...sfccb..',
      '........r...',
    ],
  ];
  const palette = {
    t: '#c58052',
    s: '#525b57',
    b: '#849b83',
    g: '#597a73',
    c: '#bd9d68',
    a: '#ddae64',
    i: '#ffe3a4',
    l: '#d9c38d',
    f: '#ce8d54',
    r: '#c78356',
    e: '#373f44',
  };
  const variants = new Map();
  function pose(a, tick) {
    const frame = Math.floor((tick + (a.id || 0)) / 5) % 2,
      face = a.heading === -1 ? -1 : 1;
    const key = frame * 2 + (face < 0 ? 1 : 0);
    if (variants.has(key)) return variants.get(key);
    const pixels = [];
    frames[frame].forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        if (row[x] !== '.') pixels.push([face * (x - 6), y - 3, row[x]]);
      }
    });
    variants.set(key, pixels);
    return pixels;
  }
  function draw(ctx, a, tick, engine) {
    const alpha=ctx.globalAlpha;
    for (const [dx, dy, key] of pose(a, tick)) {
      if(engine){
        if(engine.vegetation.inFrontOf((a.y+dy)*engine.width+a.x+dx,a.y))continue;
        const id=engine.sample(a.x+dx,a.y+dy);
        const props=engine.materialProperties[id];
        ctx.globalAlpha=id && !window.MatterFoliage.isLeaf(id) &&
          (props.transport==='grain'||props.transport==='cohesive') ? alpha*props.transmission : alpha;
      }
      ctx.fillStyle =
        key === 'b' && a.oilStress >= 50
          ? '#746e57'
          : a.saltStress >= 65 && key === 'b'
            ? '#b18b78'
            : palette[key];
      ctx.fillRect(a.x + dx, a.y + dy, 1, 1);
    }
    if(engine)ctx.globalAlpha=alpha;
  }
  let fishIcon;
  function icon() {
    if (fishIcon) return fishIcon;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 24;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.scale(2, 2);
    draw(ctx, { id: 0, x: 6, y: 6, heading: 1, saltStress: 0 }, 0);
    fishIcon = canvas.toDataURL('image/png');
    return fishIcon;
  }
  window.MatterAquatic = Object.freeze({ item, spawn, canPlace, sample, step, pose, draw, icon });
})();
