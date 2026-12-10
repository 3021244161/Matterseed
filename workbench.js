(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const escape = (value) =>
    String(value).replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  const icon = (name) =>
    '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">' + (MatterIcons[name] || '') + '</svg>';
  const img = (id, cls = 'sprite') =>
    '<img class="' + cls + '" src="' + MatterArt.sprite(id) + '" alt="" draggable="false">';
  const button = (id, text, glyph, cls = '') =>
    '<button class="button ' + cls + '" id="' + id + '">' + (glyph ? icon(glyph) : '') + text + '</button>';
  const choices = (entries, value) =>
    entries
      .map(
        ([id, name]) =>
          '<option value="' +
          escape(id) +
          '"' +
          (String(id) === String(value) ? ' selected' : '') +
          '>' +
          escape(name) +
          '</option>',
      )
      .join('');
  const elements = MatterSim.elements;
  const recipes = new Map(MatterSim.recipes.map((r) => [r.id, r]));
  const modeInfo = (id) => MatterSystems.modes.find((m) => m.id === id);
  const toolDefs = [
    ['brush', '绘制', 'edit-2', 'B'],
    ['erase', '擦除', 'delete', 'E'],
    ['sample', '取样', 'crosshair', 'I'],
    ['heat', '加热', 'sun', 'H'],
    ['cool', '冷却', 'droplet', 'C'],
    ['probe', '观察', 'eye', 'V'],
    ['charge', '通电', 'zap', 'Q'],
  ];
  const tasks = [
    {
      id: 'garden',
      name: '让荒土开花',
      kind: '生态循环',
      sprite: 38,
      tint: '#354538',
      steps: ['soilcycle', 'bloom', 'reseed'],
      picks: [41, 7, 2],
    },
    {
      id: 'forge',
      name: '熔岩的两种结局',
      kind: '地质反应',
      sprite: 9,
      tint: '#52382e',
      steps: ['quench', 'vitrify'],
      picks: [9, 1],
    },
    {
      id: 'watercycle',
      name: '追踪一滴水',
      kind: '气候实验',
      sprite: 47,
      tint: '#314454',
      steps: ['boil', 'cloud', 'rainfall'],
      picks: [2, 12, 48],
    },
  ];
  const groupTools = {
    generator: 'zap',
    wire: 'activity',
    returnNode: 'disc',
    pump: 'droplet',
    heater: 'sun',
    grazer: 'feather',
    pollinator: 'wind',
    resident: 'navigation',
    fish: 'droplet',
  };
  const defaultSeeds = { nursery: 621, valley: 512, hanging: 1729, frost: 985, volcanic: 738, empty: 512 };
  const canvas = $('world'),
    dialog = $('dialog');
  let engine,
    session,
    world,
    view = 'sandbox',
    selected = 1,
    selectedItem = null,
    activeTool = 'brush';
  let radius = 5,
    playing = true,
    speed = 1,
    category = '全部',
    query = '',
    libraryTab = 'materials';
  let sound = false,
    audioContext,
    activeMission = null,
    completed = [],
    localDiscoveries = new Set();
  let journalFilter = 'all',
    journalQuery = '',
    records = [],
    bankVersion = 0,
    toastTimeout,
    endedNotice = '';
  let point = null,
    gesture = null,
    lastDrop = 0,
    accumulator = 0,
    lastFrame = 0,
    statsAt = 0,
    lastLabel = '';
  const history = [],
    redo = [];
  const actionTrail = [];
  const appliedSamples=[];
  let fieldMode = 'material',
    lastWorldPoint = null,
    captureBusy = 0;
  function logAction(kind, details = {}) {
    if (actionTrail.length >= 64) actionTrail.shift();
    actionTrail.push({ kind, tick: engine.tick, ...details });
  }
  function setFields(mode) {
    fieldMode = ['both', 'heat', 'light', 'material'].includes(mode) ? mode : 'both';
    $('field-mode').value = fieldMode;
    $('heat-scale').hidden = fieldMode === 'material' || fieldMode === 'light';
    draw();
  }
  const fit = (n, low, high) => Math.max(low, Math.min(high, n));
  function personalBook() {
    try {
      return new Set(
        JSON.parse(localStorage.getItem('matterseed.book.v1') || '[]').filter((id) => recipes.has(id)),
      );
    } catch {
      return new Set();
    }
  }
  const personal = personalBook();
  function persistBook() {
    try {
      localStorage.setItem('matterseed.book.v1', JSON.stringify([...personal]));
    } catch {
      /* World seeds also preserve discoveries. */
    }
  }
  function tone(freq = 440) {
    if (!sound) return;
    try {
      audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
      if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
      const osc = audioContext.createOscillator(),
        level = audioContext.createGain();
      const t = audioContext.currentTime;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.8, t + 0.09);
      level.gain.setValueAtTime(0.035, t);
      level.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
      osc.connect(level).connect(audioContext.destination);
      osc.start(t);
      osc.stop(t + 0.11);
    } catch {
      /* Some browsers disable audio output. */
    }
  }
  function toast(message) {
    $('toast').textContent = message;
    $('toast').classList.add('show');
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => $('toast').classList.remove('show'), 2650);
  }
  function showDialog(title, html, wide = false) {
    dialog.classList.toggle('wide', wide);
    $('dialog-content').innerHTML =
      '<div class="dialog-inner"><div class="dialog-top"><h2 id="dialog-title">' +
      escape(title) +
      '</h2><button class="icon-button" aria-label="关闭" id="dialog-close">' +
      icon('x') +
      '</button></div>' +
      html +
      '</div>';
    $('dialog-close').onclick = () => dialog.close();
    if (!dialog.open) dialog.showModal();
  }
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    lastFrame = 0;
    accumulator = 0;
  });
  function discover(id) {
    if (!recipes.has(id)) return;
    localDiscoveries.add(id);
    session?.observe(id);
    const fresh = !personal.has(id);
    if (fresh) {
      personal.add(id);
      persistBook();
    }
    if (activeMission) {
      const task = tasks.find((t) => t.id === activeMission.id);
      if (task?.steps[activeMission.stage] === id) {
        activeMission.stage++;
        if (activeMission.stage === task.steps.length) {
          if (!completed.includes(task.id)) completed.push(task.id);
          activeMission = null;
          tone(760);
          toast('实验完成 · ' + task.name);
        } else {
          tone(615);
          toast('实验进展 · ' + recipes.get(id).name);
        }
        updateHUD();
        return;
      }
    }
    if (fresh) {
      tone(550);
      toast('发现新反应 · ' + recipes.get(id).name);
    }
  }
  function createWorld(biome, seed, mode, name) {
    appliedSamples.length=0;
    actionTrail.length = 0;
    lastWorldPoint = null;
    const scene = MatterLandscape.generate(biome, 416, 232, seed);
    engine = new MatterSim.Engine(document.createElement('canvas'), scene, discover);
    session = new MatterSystems.Session(engine, mode, seed);
    world = { name, biome, seed, mode, parent: null };
    selected = biome === 'nursery' ? 38 : 1;
    selectedItem = null;
    activeTool = 'brush';
    $('sowing-mode').value = 'sow';
    activeMission = null;
    completed = [];
    localDiscoveries = new Set();
    playing = true;
    speed = 1;
    history.length = redo.length = 0;
    $('undo').disabled = true;
    lastFrame = accumulator = 0;
    endedNotice = '';
    $('world-name').textContent = name;
    renderTools();
    refreshPlayback();
    updateHUD();
    draw();
  }
  function compose(sim, sys, target) {
    sim.render();
    const ctx = target.getContext('2d', { alpha: false });
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(sim.canvas, 0, 0);
    sys.draw(ctx);
  }
  function draw() {
    compose(engine, session, canvas);
    window.MatterFields.draw(engine, canvas.getContext('2d'), fieldMode);
    if (activeTool === 'probe' && engine.supportAnchors.length) {
      const ctx = canvas.getContext('2d');
      ctx.save();
      ctx.fillStyle = '#edc5ff';
      for (const { index } of engine.supportAnchors) {
        if (engine.cells[index] !== 201) continue;
        const x = index % engine.width,
          y = Math.floor(index / engine.width);
        ctx.fillRect(x - 2, y, 1, 1);
        ctx.fillRect(x + 2, y, 1, 1);
        ctx.fillRect(x, y - 2, 1, 1);
        ctx.fillRect(x, y + 2, 1, 1);
      }
      ctx.restore();
    }
  }
  function stepWorld() {
    session.advance();
    const loss = session.lastLoss;
    if (loss && loss.tick === session.tick) {
      const species = MatterSystems.items.find((it) => it.id === loss.type)?.name || '生物';
      toast(
        species +
          '因' +
          { heat: '高温', cold: '持续低温', air: '缺氧', salt: '持续接触盐水', oil: '油污暴露', buried:'掩埋' }[loss.cause] +
          '死亡',
      );
    }
  }
  function worldSnapshot() {
    return {
      format: MatterSeeds.FORMAT,
      version: 5,
      ...world,
      engine: engine.snapshot(),
      systems: session.snapshot(),
      discoveries: [...localDiscoveries],
      mission: activeMission ? { ...activeMission } : null,
      completed: [...completed],
    };
  }
  // Validate and hydrate on a detached canvas before replacing the running session.
  function prepare(seed) {
    MatterSeeds.validate(seed);
    const mission = seed.mission && tasks.find((t) => t.id === seed.mission.id);
    if (
      (seed.mission && (!mission || seed.mission.stage >= mission.steps.length)) ||
      seed.completed.some((id) => !tasks.some((t) => t.id === id))
    )
      throw new Error('实验进度无效');
    const scratch = document.createElement('canvas');
    const scene = MatterLandscape.generate(seed.biome, 416, 232, seed.seed);
    const sim = new MatterSim.Engine(scratch, scene);
    sim.restore(seed.engine);
    const sys = new MatterSystems.Session(sim, seed.mode, seed.seed, { initialize: false });
    sys.restore(seed.systems);
    return { sim, sys };
  }
  function loadSeed(seed, parent, asBranch = false) {
    const { sim, sys } = prepare(seed);
    appliedSamples.length = 0;
    actionTrail.length = 0;
    lastWorldPoint = null;
    sim.onDiscover = discover;
    engine = sim;
    session = sys;
    world = {
      name: asBranch ? seed.name.slice(0, 41) + ' · 分支' : seed.name,
      mode: seed.mode,
      biome: seed.biome,
      seed: seed.seed,
      parent: parent || seed.parent || null,
    };
    localDiscoveries = new Set(seed.discoveries);
    for (const key of localDiscoveries) personal.add(key);
    persistBook();
    completed = [...seed.completed];
    activeMission = seed.mission ? { ...seed.mission } : null;
    playing = false;
    speed = 1;
    history.length = redo.length = 0;
    $('undo').disabled = true;
    endedNotice = '';
    lastFrame = accumulator = 0;
    $('world-name').textContent = world.name;
    refreshPlayback();
    updateHUD();
    draw();
  }
  function remember() {
    if (history.length >= 6) history.shift();
    history.push({
      engine: engine.snapshot(),
      systems: session.snapshot(),
      mission: activeMission ? { ...activeMission } : null,
      completed: [...completed],
      discovered: [...localDiscoveries],
    });
    redo.length = 0;
    $('undo').disabled = false;
  }
  function undo(forward = false) {
    const source = forward ? redo : history,
      dest = forward ? history : redo;
    if (!source.length) {
      toast(forward ? '没有可重做的操作' : '没有可撤销的操作');
      return;
    }
    dest.push({
      engine: engine.snapshot(),
      systems: session.snapshot(),
      mission: activeMission ? { ...activeMission } : null,
      completed: [...completed],
      discovered: [...localDiscoveries],
    });
    const previous = source.pop();
    engine.restore(previous.engine);
    session.restore(previous.systems);
    appliedSamples.length = 0;
    actionTrail.length = 0;
    logAction(forward ? 'redo' : 'undo');
    activeMission = previous.mission;
    completed = previous.completed;
    localDiscoveries = new Set(previous.discovered);
    $('undo').disabled = !history.length;
    updateHUD();
    draw();
    toast(forward ? '已重做' : '已撤销');
  }
  function refreshPlayback() {
    $('play').innerHTML = icon(playing ? 'pause' : 'play');
    $('play').setAttribute('aria-label', playing ? '暂停模拟' : '继续模拟');
    $('play').title = playing ? '暂停（空格）' : '继续（空格）';
    $('run-state').classList.toggle('paused', !playing);
    $('run-state').innerHTML = '<b></b>' + (playing ? '运行中' : '已暂停');
    $('speed').textContent = speed + '×';
    lastFrame = accumulator = 0;
  }
  function updateHUD() {
    $('nursery-actions').hidden = !engine.nursery;
    const task = activeMission && tasks.find((t) => t.id === activeMission.id);
    const budget = world?.mode === 'survival' ? ' · 余量 ' + session.stats().budget : '';
    const modeName = modeInfo(world?.mode)?.name || '';
    const text = task
      ? task.name +
        ' · ' +
        (activeMission.stage + 1) +
        '/' +
        task.steps.length +
        ' ' +
        recipes.get(task.steps[activeMission.stage]).name
      : world?.mode !== 'sandbox'
        ? modeName + budget
        : '';
    const hud = $('mission-hud');
    hud.hidden = !text;
    if (text !== lastLabel) {
      hud.innerHTML = icon('target') + escape(text);
      lastLabel = text;
    }
  }
  function setSize(value) {
    radius = fit(Math.round(value), 1, 20);
    $('brush-size').value = radius;
    $('brush-value').textContent = radius + ' px';
    updateCursor();
  }
  function updateCursor() {
    if (point) lastWorldPoint = { x: point.x, y: point.y };
    const el = $('brush-cursor');
    const preview = $('plant-sites');
    const sites = point && view === 'sandbox' && planting() && $('sowing-mode').value === 'sow'
      ? MatterBotany.plantingSites(engine, point.x, point.y, radius, selected, session.budget ?? Infinity) : [];
    const signature = sites.join(',');
    if (preview.dataset.sites !== signature) {
      preview.dataset.sites = signature;
      preview.innerHTML = sites.map(i => '<i style="left:' + (i % engine.width + .5) * 100 / engine.width +
        '%;top:' + (Math.floor(i / engine.width) + 1) * 100 / engine.height + '%"></i>').join('');
    }
    $('probe-readout').hidden = activeTool !== 'probe' || !point || view !== 'sandbox';
    if (!point || view !== 'sandbox') {
      el.style.display = 'none';
      return;
    }
    const rect = canvas.getBoundingClientRect(),
      diameter =
        ((selectedItem ? 7 : planting() && $('sowing-mode').value==='sow' ? 1 :
          ['probe', 'sample'].includes(activeTool) ? 2 : radius * 2) * rect.width) / 416;
    el.style.cssText =
      'display:block;left:' +
      ((point.x + 0.5) / 416) * 100 +
      '%;top:' +
      ((point.y + 0.5) / 232) * 100 +
      '%;width:' +
      Math.max(5, diameter) +
      'px;height:' +
      Math.max(5, diameter) +
      'px';
    if (activeTool === 'brush' && !selectedItem && selected === 10) {
      el.style.borderColor = elements[selected].color;
      el.style.backgroundColor = elements[selected].color + '24';
    }
    $('world-coords').textContent =
      'X ' + String(point.x).padStart(3, '0') + '  Y ' + String(point.y).padStart(3, '0');
    if (activeTool === 'probe') {
      const s = engine.inspect(point.x, point.y);
      $('probe-readout').textContent =
        s.material.name +
        ' · ' +
        s.temperature +
        ' °C · 湿度 ' +
        s.moisture +
        '% · 光照 ' +
        s.light +
        '%' +
        (s.plant ? ' · ' + s.plant.stage : '');
    }
  }
  function inspectPixel(pos) {
    const s = engine.inspect(pos.x, pos.y);
    if (!s) return;
    const p = s.properties,
      percent = (n) => Math.round(n * 100) + '%';
    const rows = (list) =>
      list
        .map(
          ([label, value]) =>
            '<div class="probe-stat"><span>' +
            escape(label) +
            '</span><strong>' +
            escape(value) +
            '</strong></div>',
        )
        .join('');
    const newlyLitOil = s.id === 11 && s.burning > MatterThermal.oilFuel - MatterFields.flareSteps;
    const fuelStatus = s.burning ? (newlyLitOil ? '刚点燃，剩余 ' : '剩余 ') + s.burning + ' 步' : '未燃烧';
    const dynamic = [
      ['坐标', pos.x + ', ' + pos.y],
      ['当前图层', window.MatterFoliage.isLeaf(s.id) ? '植被' : '地形与流体'],
      ['温度', s.temperature + ' °C'],
      ['湿度', s.moisture + '%'],
      ['光照', s.light + '%'],
      ['局部光圈', s.emittedLight + '%'],
      ['油污残留', s.oilResidue + ' 单位'],
      ['电势', s.charge + '%'],
      ['腐蚀进度', s.corrosion + '%'],
      ['燃烧', fuelStatus],
    ];
    const site = pos.y * engine.width + pos.x;
    if (s.properties.woody) {
      const airSupply=MatterThermal.vented(engine,site) ? '连通外界' :
        MatterThermal.fuelAir(engine,site) ? '局部气腔存气' : '缺氧';
      dynamic.push(['燃烧面的供气',airSupply],
        ['点燃温度',s.properties.ignitionPoint+' °C']);
      if (!s.burning && engine.life[site]) dynamic.push(['剩余可燃时间',engine.life[site]+' 步']);
    }
    const otherMelt=s.id===34&&(engine.life[site]===254||engine.life[site]===255);
    const meltOrigin=otherMelt?(engine.life[site]===255?32:24):null;
    if(s.id===33||s.id===34){
      const iron=MatterThermal.ironState(engine,site);
      if(iron)dynamic.push(['铁的热状态',iron],['固液相变温度','1538 °C'],
        ['加热方式','普通火可预热；加热笔或通电热炉可回熔。']);
      else dynamic.push(['金属来源',meltOrigin===32?'铜':'金属'],['凝固阈值（游戏）','570 °C']);
    }
    if (engine.organicOrigin[site] || engine.burialAge[site]) {
      dynamic.push(
        ['有机母质', ['未区分', '陆源有机质', '水生有机质'][engine.organicOrigin[site]]],
        ['有效埋藏步数', engine.burialAge[site]],
      );
    }
    const circuit = window.MatterElectric.measure(engine, session.devices, pos.x, pos.y);
    if (s.properties.conductivity || circuit.field > 0) {
      dynamic.push(
        ['导体表面场强', circuit.field.toFixed(2) + ' 相对单位'],
        ['稳态电流', circuit.current.toFixed(2) + ' 相对单位'],
        ['材料回路', circuit.short ? '端子重合' : circuit.closed ? '已接通' : '无持续回流'],
      );
    }
    if (s.foliage) {
      dynamic.push(
        ['下层植被', elements[s.foliage.id].name],
        ['叶片温度', s.foliage.temperature + ' °C'],
        ['叶片湿度', s.foliage.moisture + '%'],
        ['叶面油污', (s.foliage.oilResidue || 0) + ' 单位'],
        ['叶片胁迫', Math.round((s.foliage.plantStress * 100) / 255) + '%'],
      );
    }
    if(s.organism)dynamic.push(['前景物质',elements[s.frontId].name],['此处重叠植株',s.organism.overlapping+' 株'],
      ['根点坐标',(s.organism.root%engine.width)+'，'+Math.floor(s.organism.root/engine.width)]);
    if (s.plant) {
      dynamic.push(['品种', elements[s.plant.kind].name]);
      dynamic.push(['生长阶段', s.plant.stage], ['有效生长步', s.plant.age]);
      if (s.plant.reason) dynamic.push(['限制条件', s.plant.reason]);
      if (s.plant.stress !== undefined)
        dynamic.push(['植株胁迫', Math.round((100 * s.plant.stress) / 255) + '%']);
    }
    const inhabitant = session.creatureAt(pos.x, pos.y);
    if (inhabitant) {
      const name = MatterSystems.items.find((it) => it.id === inhabitant.type)?.name;
      dynamic.push(
        ['生物', name],
        ['健康', inhabitant.health + ' / 100'],
        ['接触油污', inhabitant.oilExposure + '%'],
        ['油污胁迫', inhabitant.oilStress + '%'],
        ['呼吸储备', inhabitant.breath + ' / 90'],
        ['呼吸通路',({open:'通风',pocket:'封闭气腔',buried:'头部被覆盖',submerged:'呼吸口被淹',stale:'气腔耗尽',gills:'水中鳃呼吸',stranded:'离水'})[inhabitant.airAccess]||'通风'],
        ['头部覆土深度',inhabitant.burialDepth+' 格'],
        [
          '身体状态',
          { normal: '正常', heat: '受热', cold: '受冻', air: '缺氧', salt: '盐水应激', oil: '油污暴露', buried:'掩埋' }[
            inhabitant.condition
          ],
        ],
      );
    }
    if (inhabitant?.type === 'fish') {
      const water = engine.sample(inhabitant.x, inhabitant.y);
      const inBrine = water === 35, inFresh = MatterSim.isFreshWater(water);
      const type = inBrine ? '盐水' : inFresh ? '淡水' : '离水';
      const contact = inBrine ? '接触盐水' : inFresh && inhabitant.saltStress > 0 ? '淡水恢复中' : '未接触盐水';
      dynamic.push(['鱼鳃所在水体',type], ['盐水应激',inhabitant.saltStress+' / 100 · '+contact]);
    }
    if (inhabitant && inhabitant.type !== 'fish') {
      const load = session.occupants.measure(inhabitant);
      dynamic.push(
        ['浸入液体', Math.round(100 * load.immersed) + '%'],
        ['实际承载重量', load.load.toFixed(1) + ' 相对单位'],
      );
    }
    if (s.id === 201) dynamic.push(['支撑来源', '固定墙']);
    const constants = [
      ['单位格质量', p.mass + ' 相对单位'],
      ['相对密度', p.density],
      [
        '运动方式',
        { gas: '气体漂移', liquid: '流动', grain: '散粒沉浮', cohesive: '成块承重与沉浮' }[p.transport],
      ],
      ['受重力下落', p.gravity ? '是' : '否'],
      ['流动黏度', percent(p.viscosity)],
      ['热容量', p.heatCapacity],
      ['导热性', percent(p.thermalConductivity)],
      ['隔热性', percent(p.insulation)],
      ['耐热阈值',(otherMelt?engine.materialProperties[meltOrigin].heatResistance:p.heatResistance)+' °C'],
      ['可燃性', percent(p.flammability)],
      ['着火温度', p.flammability ? p.ignitionPoint + ' °C' : '不可燃'],
      ['导电性', percent(p.conductivity)],
      ['腐蚀性', percent(p.corrosivity)],
      ['耐腐蚀性', percent(p.corrosionResistance)],
      ['透光性', percent(p.transmission)],
      ['孔隙吸水率', percent(p.porosity)],
      ['磁场强度', percent(p.magneticStrength)],
      ['磁响应', percent(p.magneticResponse)],
    ];
    showDialog(
      s.material.name + ' · 像素观察',
      '<h3>当前状态</h3><div class="probe-grid">' +
        rows(dynamic) +
        '</div><h3>材料性质</h3><div class="probe-grid">' +
        rows(constants) +
        '</div>',
      true,
    );
  }
  function locationOf(event) {
    const r = canvas.getBoundingClientRect();
    return {
      x: fit(Math.floor(((event.clientX - r.left) / r.width) * 416), 0, 415),
      y: fit(Math.floor(((event.clientY - r.top) / r.height) * 232), 0, 231),
    };
  }
  function deposit(p, tool, report = false) {
    if (tool === 'brush' && planting()) tool = $('sowing-mode').value === 'sow' ? 'sow' : 'scatter';
    if(!['probe','sample'].includes(tool)){
      if(appliedSamples.length>=640)appliedSamples.shift();
      appliedSamples.push([engine.tick,p.x,p.y,tool,selectedItem||selected,radius]);
    }
    lastWorldPoint = { x: p.x, y: p.y };
    if (report) logAction('apply', { x: p.x, y: p.y, tool, material: selected, item: selectedItem, radius });
    if (tool === 'probe') {
      if (report) inspectPixel(p);
      return;
    }
    if (tool === 'sample') {
      const sample=engine.inspect(p.x,p.y);
      const id=sample.frontId || sample.organism?.kind || sample.id;
      if (id) {
        selectMaterial(id, true);
      } else if (report) toast('此处是空气');
      return;
    }
    if (tool === 'brush' && selectedItem) {
      const result = session.place(selectedItem, p.x, p.y);
      if (report && !result.ok) toast(result.message);
      return;
    }
    if (tool === 'erase') {
      const layer = $('erase-layer').value;
      if (layer === 'objects') {
        session.remove(p.x, p.y);
        return;
      }
      const front=engine.sample(p.x,p.y),phase=engine.materialProperties[front].transport;
      if(layer==='auto' && (phase==='gas'||window.MatterFoliage.isLeaf(front)) && session.remove(p.x,p.y))return;
      if (layer === 'matter') tool = 'erase-matter';
      if (layer === 'plants') tool = 'erase-plants';
    }
    const result = session.paint(p.x, p.y, radius, selected, tool);
    if (report && !result.ok) toast(result.message);
  }
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    if (gesture || ![0, 1, 2].includes(e.button)) return;
    e.preventDefault();
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(e.pointerId);
    point = locationOf(e);
    const tool = e.button === 2 ? 'erase' : e.button === 1 ? 'sample' : activeTool;
    if (tool !== 'sample' && tool !== 'probe') remember();
    gesture = {
      id: e.pointerId,
      last: point,
      tool,
      discrete:
        tool === 'probe' ||
        tool === 'sample' ||
        (tool === 'brush' && !!selectedItem && selectedItem !== 'wire'),
    };
    deposit(point, tool, true);
    tone(220 + selected * 2);
    lastDrop = performance.now();
    draw();
    updateCursor();
    updateHUD();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (gesture && gesture.id !== e.pointerId) return;
    point = locationOf(e);
    updateCursor();
    if (!gesture || gesture.discrete) return;
    const prior = gesture.last,
      dx = point.x - prior.x,
      dy = point.y - prior.y;
    const pointSeed=gesture.tool==='brush' && planting() && $('sowing-mode').value==='sow';
    const n = pointSeed ? Math.max(Math.abs(dx),Math.abs(dy)) : Math.ceil(Math.hypot(dx, dy) / Math.max(1, radius * 0.65));
    for (let k = 1; k <= n; k++)
      deposit({ x: Math.round(prior.x + (dx * k) / n), y: Math.round(prior.y + (dy * k) / n) }, gesture.tool);
    gesture.last = point;
    lastDrop = performance.now();
    draw();
  });
  const endGesture = (e) => {
    if (gesture?.id === e.pointerId && gesture.last)
      logAction('release', { ...gesture.last, tool: gesture.tool });
    if (gesture?.id === e.pointerId) gesture = null;
    if (e.pointerType !== 'mouse') {
      point = null;
      updateCursor();
    }
  };
  canvas.addEventListener('pointerup', endGesture);
  canvas.addEventListener('pointercancel', endGesture);
  canvas.addEventListener('lostpointercapture', endGesture);
  canvas.addEventListener('pointerleave', () => {
    if (!gesture) {
      point = null;
      updateCursor();
      $('world-coords').textContent = '416 × 232';
    }
  });
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      setSize(radius + Math.sign(-e.deltaY));
    },
    { passive: false },
  );
  function frame(now) {
    if (view === 'sandbox' && !dialog.open && !document.hidden) {
      const delta = lastFrame ? Math.min(110, now - lastFrame) : 0;
      lastFrame = now;
      let changed = false;
      if (playing) {
        accumulator += delta * speed;
        for (let n = 0; accumulator >= 1000 / 30 && n < 7; n++) {
          stepWorld();
          accumulator -= 1000 / 30;
          changed = true;
        }
      }
      if (gesture && !gesture.discrete && now - lastDrop > 85) {
        deposit(gesture.last, gesture.tool);
        lastDrop = now;
        changed = true;
      }
      if (changed) draw();
      if (now - statsAt > 650) {
        updateHUD();
        if (point && (activeTool === 'probe' || planting())) updateCursor();
        statsAt = now;
        if (world.mode !== 'sandbox') {
          const goals = session.progress();
          const key = world.mode + '-' + world.seed;
          if (goals.length && goals.every((g) => g.complete) && endedNotice !== key) {
            endedNotice = key;
            toast(modeInfo(world.mode).name + ' · 本局目标达成');
          }
        }
      }
    } else {
      lastFrame = accumulator = 0;
    }
    requestAnimationFrame(frame);
  }
  function planting() {
    return activeTool === 'brush' && !selectedItem && MatterBotany.isCrop(selected);
  }
  function renderTools() {
    $('layer-tools').hidden = activeTool !== 'erase';
    $('plant-tools').hidden = !planting();
    updateCursor();
    if (engine && session) draw();
    if (activeTool !== 'probe') $('probe-readout').hidden = true;
    $('tools').innerHTML = toolDefs
      .map(
        ([key, label, glyph, hotkey]) =>
          '<button class="tool ' +
          (activeTool === key ? 'active' : '') +
          '" data-tool="' +
          key +
          '" aria-pressed="' +
          (activeTool === key) +
          '" aria-label="' +
          label +
          '" title="' +
          label +
          '（' +
          hotkey +
          '）">' +
          icon(glyph) +
          '<span>' +
          label +
          '</span></button>',
      )
      .join('');
  }
  function selectMaterial(id, fromSample = false) {
    const element = elements[id];
    if (!element || !id) return;
    selected = id;
    selectedItem = null;
    activeTool = 'brush';
    libraryTab = 'materials';
    if (fromSample) {
      query = '';
      category = '全部';
      $('search-input').value = '';
    }
    renderTools();
    renderLibrary();
    if (fromSample)
      $('materials')
        .querySelector('[data-material="' + id + '"]')
        ?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }
  function renderLibrary() {
    const isMaterials = libraryTab === 'materials';
    $('library-tabs').innerHTML = [
      ['materials', '物质'],
      ['devices', '工程与生命'],
    ]
      .map(
        ([key, name]) =>
          '<button class="' +
          (libraryTab === key ? 'active' : '') +
          '" data-library="' +
          key +
          '" aria-pressed="' +
          (libraryTab === key) +
          '">' +
          name +
          '</button>',
      )
      .join('');
    $('material-count').textContent = elements.length - 1;
    $('search-toggle').hidden = !isMaterials;
    if (!isMaterials) $('element-search').hidden = true;
    const allCats = ['全部', ...new Set(elements.slice(1).map((m) => m.category))];
    $('filters').hidden = !isMaterials;
    $('filters').innerHTML = allCats
      .map(
        (cat) =>
          '<button class="' +
          (category === cat ? 'active' : '') +
          '" data-category="' +
          escape(cat) +
          '" aria-pressed="' +
          (category === cat) +
          '">' +
          escape(cat) +
          '</button>',
      )
      .join('');
    if (isMaterials) {
      const label = query.trim().toLowerCase();
      const list = elements
        .slice(1)
        .filter(
          (m) =>
            (category === '全部' || m.category === category) &&
          (!label || (m.name + ' ' + m.english + ' ' + (MatterPlantSpecies.names[m.id]||'') +
            (m.id===34?' 铁水 molten metal':'')).toLowerCase().includes(label)),
        );
      $('materials').className = 'material-grid';
      $('materials').innerHTML = list.length
        ? list
            .map(
              (m) =>
                '<button data-material="' +
                m.id +
                '" class="material ' +
                (selected === m.id && !selectedItem ? 'active' : '') +
                '" aria-label="' +
                escape(m.name) +
                '" title="' +
                escape(m.name + ' · ' + m.state) +
                '" aria-pressed="' +
                (selected === m.id && !selectedItem) +
                '">' +
                img(m.id) +
                '<span>' +
                escape(m.name) +
                '</span></button>',
            )
            .join('')
        : '<div class="empty-state">没有找到匹配的元素</div>';
    } else {
      $('materials').className = 'tool-box-grid';
      $('materials').innerHTML = MatterSystems.items
        .map(
          (it) =>
            '<button data-item="' +
            it.id +
            '" class="device-item ' +
            (selectedItem === it.id ? 'active' : '') +
            '">' +
            (it.id === 'fish'
              ? '<img class="device-fish" alt="" src="' + window.MatterAquatic.icon() + '">'
              : icon(groupTools[it.id])) +
            '<span>' +
            it.name +
            '<small>' +
            it.group +
            (world.mode === 'survival' ? ' · ' + it.cost + ' 点' : '') +
            '</small></span></button>',
        )
        .join('');
    }
    const it = MatterSystems.items.find((it) => it.id === selectedItem),
      m = elements[selected];
    $('quick-pick').value = selectedItem ? 'item-' + selectedItem : String(selected);
    $('selection').innerHTML = it
      ? '<div class="selection-tool">' +
        (it.id === 'fish'
          ? '<img class="device-fish" alt="" src="' + window.MatterAquatic.icon() + '">'
          : icon(groupTools[it.id])) +
        '</div><div><div class="selection-head"><strong>' +
        it.name +
        '</strong><span class="kind">' +
        it.group +
        '</span></div><p>' +
        it.description +
        '</p></div>'
      : img(m.id) +
        '<div><div class="selection-head"><strong>' +
        m.name +
        '</strong><small>' +
        escape(m.english) +
        '</small><span class="kind">' +
        m.state +
        '</span></div><p>' +
        (window.MatterBotany.isCrop(m.id) ? window.MatterBotany.sowingHint(m.id, $('sowing-mode').value === 'scatter') : escape(m.description)) +
        '</p></div>';
  }
  function renderTasks() {
    $('experiment-list').innerHTML = tasks
      .map(
        (t) =>
          '<button class="experiment" data-task="' +
          t.id +
          '"><span class="challenge-art" style="--art-bg:' +
          t.tint +
          '">' +
          img(t.sprite) +
          '</span><span><strong>' +
          t.name +
          '</strong><small>' +
          t.kind +
          ' · ' +
          t.steps.length +
          ' 个步骤</small></span><span class="arrow">' +
          icon('arrow-up-right') +
          '</span></button>',
      )
      .join('');
  }
  function playNursery(action) {
    const place = engine.nursery;
    if (!place) return;
    const {bed, gate} = place;
    let message;
    if (action === 'gate') {
      const tiles = [];
      for (let y = gate.top; y <= gate.bottom; y++) for (let x = gate.left; x <= gate.right; x++) {
        const i = y * engine.width + x;
        if (engine.cells[i] === 201 && !engine.created[i]) tiles.push(i);
      }
      if (!tiles.length) return toast('石闸已经打开');
      remember();
      for (const i of tiles) session.paint(i % engine.width, Math.floor(i / engine.width), 0, 0, 'erase-matter');
      message = '石闸已开，看看石料在哪里停下';
    } else if (action === 'flowers' || action === 'grove') {
      const grove=action==='grove', brush=grove?105:38;
      $('sowing-mode').value = 'sow';
      selectMaterial(brush);
      if (!session.canPaint(brush, 'sow')) return toast('物资已用尽');
      remember();
      let count=0;
      for(const dx of grove?[-13,-12,-11,-10,-9]:[-9,-4,0,4,9])
        count+=session.paint(bed.x+dx,grove?bed.y-12:bed.y,1,brush,'sow').changed||0;
      message = count ? '投下 ' + count + (grove?' 颗橡实':' 粒花种') : '笔尖的种粒还在下落';
    } else if (action === 'butterfly') {
      const air = session.nearest(bed.x, bed.y+5, 12, (id) => id === 0);
      if (!air) return toast('花床上方需要一处空位');
      remember();
      const result = session.place('pollinator', air[0], air[1]);
      message = result.ok ? '一只斑纹蝶飞进了花圃' : result.message;
    }
    logAction('nursery', {action});
    draw(); updateCursor(); updateHUD();
    toast(message);
  }
  function taskDialog(id) {
    const task = tasks.find((t) => t.id === id);
    const done = activeMission?.id === id ? activeMission.stage : 0;
    showDialog(
      task.name,
      '<p>' +
        task.kind +
        ' · 在当前世界依次完成这些反应。每一步都会记录实际产生的结果。</p>' +
        task.steps
          .map((key, i) => {
            const r = recipes.get(key);
            return (
              '<div class="task-step"><span class="step-count">' +
              (i < done ? icon('check') : String(i + 1).padStart(2, '0')) +
              '</span><div><strong>' +
              r.name +
              '</strong><p>' +
              escape(r.description) +
              '</p></div>' +
              img(r.output) +
              '</div>'
            );
          })
          .join('') +
        '<div class="dialog-actions">' +
        (activeMission ? button('cancel-task', '停止追踪', 'x') : '') +
        button('begin-task', activeMission?.id === id ? '选择本步材料' : '开始实验', 'play', 'primary') +
        '</div>',
    );
    $('begin-task').onclick = () => {
      if (activeMission?.id !== id) activeMission = { id, stage: 0 };
      category = '全部';
      query = '';
      $('search-input').value = '';
      selectMaterial(task.picks[activeMission.stage]);
      dialog.close();
      showView('sandbox');
      updateHUD();
      toast('正在追踪 · ' + task.name);
    };
    if ($('cancel-task'))
      $('cancel-task').onclick = () => {
        activeMission = null;
        dialog.close();
        updateHUD();
      };
  }
  function journal() {
    const content = $('journal-view');
    content.innerHTML =
      '<header class="page-title"><div><h1>反应图鉴</h1><p>已观察 ' +
      personal.size +
      ' / ' +
      recipes.size +
      ' 种反应。亲手触发后会留下发现记录。</p></div>' +
      button('journal-back', '返回工作台', 'layers') +
      '</header><div class="page-tools">' +
      [
        ['all', '全部反应'],
        ['known', '已发现'],
        ['unknown', '待探索'],
      ]
        .map(
          ([id, label]) =>
            '<button class="filter-chip ' +
            (journalFilter === id ? 'active' : '') +
            '" data-journal-filter="' +
            id +
            '">' +
            label +
            '</button>',
        )
        .join('') +
      '<input class="journal-search" type="search" id="journal-search" aria-label="搜索反应" placeholder="搜索反应或材料" value="' +
      escape(journalQuery) +
      '"></div><div id="recipe-grid" class="journal-grid"></div>';
    $('journal-back').onclick = () => showView('sandbox');
    $('journal-search').oninput = (e) => {
      journalQuery = e.target.value;
      drawRecipes();
    };
    drawRecipes();
  }
  function formula(r) {
    return (
      '<div class="recipe-art">' +
      r.inputs.map((id) => img(id)).join('<span>+</span>') +
      icon('arrow-right') +
      img(r.output) +
      '</div>'
    );
  }
  function drawRecipes() {
    const needle = journalQuery.trim().toLowerCase();
    const matches = [...recipes.values()].filter(
      (r) =>
        (journalFilter === 'all' || personal.has(r.id) === (journalFilter === 'known')) &&
        (!needle ||
          (
            r.name +
            ' ' +
            [...r.inputs, r.output].map((id) => elements[id]?.name + ' ' + elements[id]?.english).join(' ')
          )
            .toLowerCase()
            .includes(needle)),
    );
    $('recipe-grid').innerHTML = matches.length
      ? matches
          .map(
            (r) =>
              '<button class="recipe-card" data-recipe="' +
              escape(r.id) +
              '">' +
              formula(r) +
              '<div class="selection-head"><h3>' +
              escape(r.name) +
              '</h3><span class="tiny-tag">' +
              (personal.has(r.id) ? '已发现' : '待探索') +
              '</span></div><p>' +
              r.inputs.map((n) => elements[n].name).join(' + ') +
              ' → ' +
              elements[r.output].name +
              '</p></button>',
          )
          .join('')
      : '<div class="empty-state">这里还没有符合条件的反应。</div>';
  }
  function recipeDialog(key) {
    const r = recipes.get(key);
    if (!r) return;
    showDialog(
      r.name,
      formula(r) +
        '<p>' +
        escape(r.description) +
        '</p><div class="field"><span>选择材料并返回工作台</span><div class="tool-box-grid">' +
        r.inputs
          .map(
            (id) =>
              '<button class="device-item" data-pick-recipe="' +
              id +
              '">' +
              img(id) +
              elements[id].name +
              '</button>',
          )
          .join('') +
        '</div></div>',
    );
  }
  function help() {
    showDialog(
      '操作指南 · 1.5.0',
      '<p>选择右侧的元素，在世界中按住并拖动。挖开河岸、为种子浇水，或从下方的探索实验开始。</p>' +
        [
          ['绘制或放置', '鼠标左键 / 触摸'],
          ['擦除 / 取样', '右键 / 中键'],
          ['绘制 · 擦除 · 取样', 'B · E · I'],
          ['加热 / 冷却', 'H / C'],
          ['记录当前画面与完整现场', 'F8 / 相机按钮'],
          ['像素观察 / 通电', 'V / Q'],
          ['笔刷大小', '滚轮 / [ ]'],
          ['暂停 / 单步', '空格 / .'],
          ['撤销 / 重做', 'Ctrl Z / Ctrl Y'],
          ['全屏 / 世界规则', 'F / R'],
          ['键盘画布', '方向键移动，回车绘制'],
        ]
          .map(
            ([label, key]) => '<div class="guide-row"><span>' + label + '</span><kbd>' + key + '</kbd></div>',
          )
          .join('') +
        '<div class="dialog-actions">' +
        button('undo-now', '撤销操作', 'rotate-ccw') +
        button('redo-now', '重做', 'chevron-right') +
        button('photo', '保存画面', 'image') +
        '</div>',
    );
    $('undo-now').onclick = () => {
      dialog.close();
      undo();
    };
    $('redo-now').onclick = () => {
      dialog.close();
      undo(true);
    };
    $('photo').onclick = () => {
      const link = document.createElement('a');
      link.href = canvas.toDataURL();
      link.download = world.name + '.png';
      link.click();
    };
  }
  function newWorldDialog() {
    let mode = 'sandbox';
    showDialog(
      '新建世界',
      '<form id="new-form"><div class="field"><span>游戏模式</span><div class="choices" id="mode-options">' +
        MatterSystems.modes
          .map(
            (m) =>
              '<button type="button" class="choice ' +
              (m.id === mode ? 'active' : '') +
              '" data-mode="' +
              m.id +
              '">' +
              m.name +
              '</button>',
          )
          .join('') +
        '</div><p id="mode-description">' +
        modeInfo(mode).description +
        '</p></div><div class="form-grid"><label class="field"><span>初始地形</span><select id="biome">' +
        choices(Object.entries(MatterSeeds.BIOMES), 'valley') +
        '</select></label><label class="field"><span>地形种子</span><input id="seed-number" type="number" min="0" max="4294967295" step="1" required value="512"></label></div><label class="field"><span>世界名称</span><input id="new-name" type="text" maxlength="48" required value="翡翠山谷"></label><p>新世界会替换当前画布。可以先保存当前世界，之后继续演化。</p><div class="dialog-actions"><button class="button" type="button" id="cancel-new">取消</button><button type="submit" class="button primary">' +
        icon('plus') +
        '创建世界</button></div></form>',
    );
    $('mode-options').onclick = (e) => {
      const item = e.target.closest('[data-mode]');
      if (!item) return;
      mode = item.dataset.mode;
      $('mode-options')
        .querySelectorAll('button')
        .forEach((b) => b.classList.toggle('active', b === item));
      $('mode-description').textContent = modeInfo(mode).description;
    };
    $('biome').onchange = (e) => {
      const key = e.target.value;
      $('new-name').value = MatterSeeds.BIOMES[key];
      $('seed-number').value = defaultSeeds[key];
    };
    $('cancel-new').onclick = () => dialog.close();
    $('new-form').onsubmit = (e) => {
      e.preventDefault();
      const name = $('new-name').value.trim();
      if (!name) {
        $('new-name').setCustomValidity('请输入世界名称');
        $('new-name').reportValidity();
        return;
      }
      createWorld($('biome').value, Number($('seed-number').value), mode, name);
      dialog.close();
      showView('sandbox');
      renderLibrary();
      toast('已创建 · ' + name);
    };
    $('new-name').oninput = (e) => e.target.setCustomValidity('');
  }
  function rulesDialog() {
    const stats = session.stats(),
      goals = session.progress(),
      m = modeInfo(world.mode);
    const ruleField = (id, name, options, value) =>
      '<label class="field"><span>' +
      name +
      '</span><select id="' +
      id +
      '">' +
      choices(options, value) +
      '</select></label>';
    showDialog(
      '世界规则',
      '<p>' +
        escape(world.name) +
        ' · ' +
        m.name +
        ' · 种子 ' +
        world.seed +
        '</p>' +
        (world.biome === 'hanging'
          ? '<p>浮岛由可见的墙承托。只有墙能在空中固定；擦掉墙后，岛体会重新受力。</p>'
          : '') +
        '<div class="rule-fields">' +
        ruleField(
          'gravity',
          '重力倍率',
          [
            [0, '失重'],
            [0.5, '0.5×'],
            [1, '1×'],
            [2, '2×'],
          ],
          engine.rules.gravity,
        ) +
        ruleField(
          'growth',
          '生长速率',
          [
            [0, '停止生长'],
            [1, '自然'],
            [2, '快速'],
          ],
          engine.rules.growth,
        ) +
        ruleField(
          'weather',
          '天气',
          [
            ['clear', '晴朗'],
            ['rain', '降雨'],
            ['snow', '降雪'],
          ],
          engine.rules.weather,
        ) +
        ruleField(
          'ambient-temperature',
          '环境温度',
          [-30, 5, 20, 45, 120].map((t) => [t, t + ' °C']),
          engine.rules.ambientTemperature,
        ) +
        '</div>' +
        '<div class="field"><span>环境事件</span><div class="actions">' +
        MatterSystems.disasters
          .map(
            (d) =>
              '<button class="button" data-disaster="' +
              d.id +
              '" title="' +
              escape(d.description) +
              '">' +
              d.name +
              '</button>',
          )
          .join('') +
        '</div></div>' +
        '<div class="info-row"><span>世界观察</span><span class="mono">生命 ' +
        stats.population +
        ' · 供电 ' +
        stats.powered +
        ' · 房屋 ' +
        stats.homes +
        ' · 高温死亡 ' +
        session.counters.heatDeaths +
        '</span></div>' +
        (session.counters.deaths
          ? '<div class="info-row"><span>生态死亡记录</span><span class="mono">共 ' + session.counters.deaths +
            ' · 掩埋 ' + session.counters.buriedDeaths + ' · 缺氧 ' + session.counters.airDeaths +
            ' · 低温 ' + session.counters.coldDeaths + ' · 高盐 ' + session.counters.saltDeaths +
            ' · 油污 ' + session.counters.oilDeaths + '</span></div>'
          : '') +
        (world.mode === 'survival'
          ? '<div class="info-row"><span>可用物资</span><strong>' + stats.budget + '</strong></div>'
          : '') +
        goals
          .map(
            (g) =>
              '<div class="goal-row"><div><strong>' +
              escape(g.name) +
              '</strong><p>' +
              escape(g.description) +
              '</p></div><span class="mono">' +
              (g.complete ? '✓' : g.value + '/' + g.target) +
              '</span></div>',
          )
          .join('') +
        '<div class="dialog-actions">' +
        button('apply-rules', '应用规则', 'check', 'primary') +
        '</div>',
    );
    const readRules = () => ({
      gravity: Number($('gravity').value),
      growth: Number($('growth').value),
      weather: $('weather').value,
      ambientTemperature: Number($('ambient-temperature').value),
    });
    $('apply-rules').onclick = () => {
      remember();
      engine.rules = readRules();
      dialog.close();
      draw();
      updateCursor();
      toast('世界规则已更新');
    };
    dialog.querySelectorAll('[data-disaster]').forEach(
      (btn) =>
        (btn.onclick = () => {
          remember();
          engine.rules = readRules();
          const r = session.runDisaster(btn.dataset.disaster);
          dialog.close();
          toast(r.message);
          draw();
        }),
    );
  }
  let saving = false;
  async function saveWorld() {
    if (saving) return;
    saving = true;
    $('save-world').disabled = true;
    try {
      const snapshot = worldSnapshot(),
        thumb = canvas.toDataURL('image/png');
      const owner = world;
      const id = await MatterSeeds.store(snapshot, thumb);
      if (world === owner) world.parent = id;
      if (view === 'worlds') await worldsPage();
      tone(605);
      toast('世界种子已保存在此浏览器');
    } catch (e) {
      toast('保存失败，请在世界种子页导出当前世界。');
    } finally {
      saving = false;
      $('save-world').disabled = false;
    }
  }
  const recordTime = (stamp) =>
    new Intl.DateTimeFormat('zh-CN', {
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(stamp));
  function statsFrom(seed) {
    return {
      time: seed.engine.tick,
      life: seed.systems.agents.length,
      devices: seed.systems.devices.length,
      houses: seed.systems.homes.length,
      book: seed.discoveries.length,
    };
  }
  async function worldsPage() {
    const request = ++bankVersion;
    $('worlds-view').innerHTML =
      '<header class="page-title"><div><h1>世界种子</h1><p>从一个存档继续演化、创建平行分支，或分享种子文件。</p></div><div class="actions">' +
      button('capture-list', '现场记录', 'camera') +
      button('import', '导入种子', 'upload') +
      button('export-current', '导出当前世界', 'download') +
      '</div></header><div class="section-head"><div><h2>本地存档</h2><span class="count" id="save-count">…</span></div>' +
      button('compare', '对比两个存档', 'columns') +
      '</div><div class="saves-grid" id="save-grid"></div>';
    $('import').onclick = () => $('import-file').click();
    $('export-current').onclick = () => MatterSeeds.download(worldSnapshot());
    $('compare').onclick = compareDialog;
    $('capture-list').onclick = async () => {
      showDialog('现场记录', '<p>正在读取本机记录…</p>');
      const entries = await MatterCapture.list();
      if (!dialog.open) return;
      const html = entries
        .map(
          (r) =>
            '<div class="info-row"><span>' +
            escape(r.world) +
            ' · 第 ' +
            escape(r.tick) +
            ' 步<br><small>' +
            escape(new Date(r.capturedAt).toLocaleString()) +
            ' · ' +
            escape(r.id.slice(0, 21)) +
            '</small></span>' +
            (r.queued
              ? '<button class="button" data-pending-id="' + escape(r.id) + '">下载待补传现场</button>'
              : '<a class="button" target="_blank" rel="noopener" href="?capture=' +
                encodeURIComponent(r.id) +
                '#sandbox">复现现场</a>') +
            '</div>',
        )
        .join('');
      showDialog('现场记录', html || '<p>尚未读取到本机记录。点击工作台的相机可记录当前现场。</p>');
      dialog
        .querySelectorAll('[data-pending-id]')
        .forEach((b) => (b.onclick = () => MatterCapture.downloadPending(b.dataset.pendingId)));
    };
    try {
      const result = await MatterSeeds.list();
      if (request !== bankVersion || view !== 'worlds') return;
      records = result.sort((a, b) => b.created - a.created);
      $('save-count').textContent = records.length;
      $('compare').disabled = records.length < 2;
      $('save-grid').innerHTML = records.length
        ? records
            .map((r) => {
              const s = r.seed,
                info = statsFrom(s),
                name = modeInfo(s.mode)?.name || '';
              const action = (act, caption, glyph) =>
                '<button class="button" data-save-action="' +
                act +
                '" data-record="' +
                escape(r.id) +
                '" aria-label="' +
                caption +
                '">' +
                icon(glyph) +
                caption +
                '</button>';
              return (
                '<article class="world-card"><img src="' +
                escape(r.thumbnail) +
                '" alt="' +
                escape(s.name) +
                '的存档画面"><div class="world-card-body"><h3>' +
                escape(s.name) +
                '</h3><p>' +
                escape(name) +
                ' · ' +
                recordTime(r.created) +
                ' · 第 ' +
                info.time +
                ' 步</p><p>种子 ' +
                s.seed +
                ' · 反应 ' +
                info.book +
                ' · 生命 ' +
                info.life +
                '</p><div class="world-card-actions">' +
                action('load', '载入', 'play') +
                action('branch', '分支', 'layers') +
                action('lineage', '历史', 'clock') +
                action('download', '导出', 'download') +
                action('delete', '删除', 'trash-2') +
                '</div></div></article>'
              );
            })
            .join('')
        : '<div class="empty-state">还没有存档。<br>在工作台点击「保存种子」，或导入一份世界文件。</div>';
    } catch {
      if (view === 'worlds')
        $('save-grid').innerHTML =
          '<div class="empty-state">本地存储暂不可用。你仍可导出当前世界文件。</div>';
    }
  }
  function compareDialog() {
    const opts = records.map((r) => [r.id, r.seed.name + ' · ' + recordTime(r.created)]);
    showDialog(
      '对比世界种子',
      '<p>比较两个存档时刻的地形、环境与生态。</p><div class="compare-grid">' +
        ['a', 'b']
          .map(
            (side, i) =>
              '<div><label class="field"><span>世界 ' +
              side.toUpperCase() +
              '</span><select id="compare-' +
              side +
              '">' +
              choices(opts, records[i].id) +
              '</select></label><div id="compare-view-' +
              side +
              '"></div></div>',
          )
          .join('') +
        '</div>',
      true,
    );
    function render() {
      for (const side of ['a', 'b']) {
        const r = records.find((r) => r.id === $('compare-' + side).value),
          s = r.seed,
          v = statsFrom(s);
        $('compare-view-' + side).innerHTML =
          '<img class="compare-image" src="' +
          escape(r.thumbnail) +
          '" alt="世界预览">' +
          [
            ['地形种子', s.seed],
            ['模拟步', v.time],
            ['天气', { clear: '晴朗', rain: '降雨', snow: '降雪' }[s.engine.rules.weather]],
            ['重力', s.engine.rules.gravity + '×'],
            ['生命 / 房屋', v.life + ' / ' + v.houses],
            ['工程设施', v.devices],
            ['已发现反应', v.book],
          ]
            .map(([k, n]) => '<div class="info-row"><span>' + k + '</span><strong>' + n + '</strong></div>')
            .join('');
      }
    }
    $('compare-a').onchange = render;
    $('compare-b').onchange = render;
    render();
  }
  function recordAction(act, id) {
    const record = records.find((r) => r.id === id);
    if (!record) return;
    if (act === 'download') {
      MatterSeeds.download({ ...record.seed, checkpoint: record.seed.checkpoint || record.id });
      return;
    }
    if (act === 'lineage') {
      const lineage = [],
        visited = new Set();
      const checkpoints = new Map(records.map((r) => [r.seed.checkpoint || r.id, r]));
      let cursor = record;
      while (cursor && !visited.has(cursor.id)) {
        visited.add(cursor.id);
        lineage.push(cursor);
        cursor = checkpoints.get(cursor.seed.parent);
      }
      const list = lineage
        .map(
          (r) =>
            '<div class="lineage-row"><img alt="" src="' +
            escape(r.thumbnail) +
            '"><div><strong>' +
            escape(r.seed.name) +
            '</strong><p>第 ' +
            r.seed.engine.tick +
            ' 步 · ' +
            recordTime(r.created) +
            '</p></div><button class="button" data-save-action="branch" data-record="' +
            escape(r.id) +
            '">在此分支</button></div>',
        )
        .join('');
      const missing =
        lineage.at(-1).seed.parent && !cursor
          ? '<p>更早的存档未保存在此浏览器。导入对应种子文件后可连接历史。</p>'
          : '';
      showDialog('世界历史', list + missing);
      return;
    }
    if (act === 'delete') {
      showDialog(
        '删除本地存档',
        '<p>删除「' +
          escape(record.seed.name) +
          '」在 ' +
          recordTime(record.created) +
          ' 的存档。已导出的文件和其他分支会保留。</p><div class="dialog-actions">' +
          button('cancel-delete', '取消', 'x') +
          button('confirm-delete', '删除存档', 'trash-2') +
          '</div>',
      );
      $('cancel-delete').onclick = () => dialog.close();
      $('confirm-delete').onclick = async () => {
        try {
          await MatterSeeds.remove(id);
          dialog.close();
          await worldsPage();
          toast('存档已删除');
        } catch {
          toast('删除失败，请重试');
        }
      };
      return;
    }
    const action = act === 'branch' ? '从这里分支' : '载入存档';
    showDialog(
      action,
      '<p>将「' +
        escape(record.seed.name) +
        '」恢复到第 ' +
        record.seed.engine.tick +
        ' 步。当前画布会被替换，恢复后处于暂停状态。</p><div class="dialog-actions">' +
        button('cancel-load', '取消', 'x') +
        button('confirm-load', action, 'play', 'primary') +
        '</div>',
    );
    $('cancel-load').onclick = () => dialog.close();
    $('confirm-load').onclick = () => {
      try {
        loadSeed(record.seed, record.seed.checkpoint || record.id, act === 'branch');
        dialog.close();
        showView('sandbox');
        renderLibrary();
        toast(act === 'branch' ? '平行分支已创建，保存后可与原存档对比' : '种子已恢复');
      } catch (e) {
        toast(e.message || '存档无法恢复');
      }
    };
  }
  async function importFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      if (file.size > 56 * 1024 * 1024) throw new Error('文件超过 56 MB');
      const container = JSON.parse(await file.text());
      const data = container.format === MatterCapture.FORMAT ? container.seed : container;
      const { sim, sys } = prepare(data);
      const thumb = document.createElement('canvas');
      thumb.width = 416;
      thumb.height = 232;
      compose(sim, sys, thumb);
      // Persist canonical fields only. A local copy never trusts supplied thumbnails or IDs.
      const clean = {
        format: MatterSeeds.FORMAT,
        version: 5,
        name: data.name,
        biome: data.biome,
        seed: data.seed,
        mode: data.mode,
        parent: data.parent || null,
        checkpoint: data.checkpoint || null,
        engine: sim.snapshot(),
        systems: sys.snapshot(),
        discoveries: [...new Set(data.discoveries)],
        mission: data.mission ? { id: data.mission.id, stage: data.mission.stage } : null,
        completed: [...new Set(data.completed)],
      };
      await MatterSeeds.store(clean, thumb.toDataURL());
      await worldsPage();
      toast('世界种子已导入');
    } catch (err) {
      toast('导入失败 · ' + (err instanceof SyntaxError ? 'JSON 格式无效' : err.message));
    }
  }
  function showView(next, updateURL = true) {
    if (!['sandbox', 'journal', 'worlds'].includes(next)) next = 'sandbox';
    view = next;
    gesture = null;
    point = null;
    updateCursor();
    lastFrame = accumulator = 0;
    for (const tab of ['sandbox', 'journal', 'worlds']) $(tab + '-view').hidden = tab !== next;
    document.querySelectorAll('.main-nav [data-nav]').forEach((el) => {
      el.classList.toggle('active', el.dataset.nav === next);
      if (el.dataset.nav === next) el.setAttribute('aria-current', 'page');
      else el.removeAttribute('aria-current');
    });
    if (updateURL && location.hash !== '#' + next) location.hash = next;
    if (next === 'journal') journal();
    else if (next === 'worlds') worldsPage();
    else draw();
    if (updateURL) window.scrollTo(0, 0);
  }
  async function fullscreen() {
    const target = $('world-panel');
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (target.classList.contains('full-window')) target.classList.remove('full-window');
      else if (target.requestFullscreen) await target.requestFullscreen();
      else target.classList.add('full-window');
    } catch {
      target.classList.toggle('full-window');
    }
    updateCursor();
  }
  function onAction(e) {
    const el = e.target.closest('button');
    if (!el) return;
    const d = el.dataset;
    if (d.nursery) return playNursery(d.nursery);
    if (d.nav) {
      showView(d.nav);
      return;
    }
    if (d.library) {
      libraryTab = d.library;
      renderLibrary();
      return;
    }
    if (d.tool) {
      activeTool = d.tool;
      if (activeTool !== 'brush') selectedItem = null;
      renderTools();
      renderLibrary();
      return;
    }
    if (d.category) {
      category = d.category;
      renderLibrary();
      document.querySelector('.material-scroll').scrollTop = 0;
      return;
    }
    if (d.material) {
      selectMaterial(Number(d.material));
      tone(330);
      return;
    }
    if (d.item) {
      selectedItem = d.item;
      activeTool = 'brush';
      renderTools();
      renderLibrary();
      return;
    }
    if (d.task) {
      taskDialog(d.task);
      return;
    }
    if (d.journalFilter) {
      journalFilter = d.journalFilter;
      journal();
      return;
    }
    if (d.recipe) {
      recipeDialog(d.recipe);
      return;
    }
    if (d.pickRecipe) {
      dialog.close();
      category = '全部';
      query = '';
      $('search-input').value = '';
      selectMaterial(Number(d.pickRecipe));
      showView('sandbox');
      return;
    }
    if (d.saveAction) recordAction(d.saveAction, d.record);
  }
  function shortcuts(e) {
    if (
      dialog.open ||
      e.target.matches('input,textarea,select,[contenteditable="true"]') ||
      view !== 'sandbox'
    )
      return;
    if (e.altKey || e.metaKey || e.ctrlKey) {
      if ((e.ctrlKey || e.metaKey) && ['z', 'y'].includes(e.key.toLowerCase())) {
        e.preventDefault();
        undo(e.key.toLowerCase() === 'y' || e.shiftKey);
      }
      return;
    }
    const key = e.key.toLowerCase();
    if (e.target === canvas && key.startsWith('arrow')) {
      e.preventDefault();
      point ||= { x: 208, y: 116 };
      const d = e.shiftKey ? 5 : 1;
      if (key === 'arrowleft') point.x -= d;
      if (key === 'arrowright') point.x += d;
      if (key === 'arrowup') point.y -= d;
      if (key === 'arrowdown') point.y += d;
      point.x = fit(point.x, 0, 415);
      point.y = fit(point.y, 0, 231);
      updateCursor();
      return;
    }
    if (e.target === canvas && key === 'enter') {
      e.preventDefault();
      point ||= { x: 208, y: 116 };
      if (!e.repeat && !['probe', 'sample'].includes(activeTool)) remember();
      deposit(point, activeTool, true);
      draw();
      updateCursor();
      return;
    }
    if (key === ' ' && e.target.closest('button,a')) return;
    const tool = toolDefs.find((t) => t[3].toLowerCase() === key);
    if (tool) {
      activeTool = tool[0];
      selectedItem = null;
      renderTools();
      renderLibrary();
    } else if (key === ' ') {
      e.preventDefault();
      playing = !playing;
      refreshPlayback();
    } else if (key === '.') $('step').click();
    else if (key === '[' || key === ']') {
      e.preventDefault();
      setSize(radius + (key === ']' ? 1 : -1));
    } else if (key === 'f') fullscreen();
    else if (key === 'r') rulesDialog();
    else if (key === 'escape') $('world-panel').classList.remove('full-window');
  }
  document.querySelectorAll('[data-icon]').forEach((el) => (el.outerHTML = icon(el.dataset.icon)));
  $('brand-mark').src = MatterArt.logo();
  const fav = document.createElement('link');
  fav.rel = 'icon';
  fav.href = MatterArt.logo();
  document.head.append(fav);
  $('new-world').onclick = newWorldDialog;
  $('save-world').onclick = saveWorld;
  $('help').onclick = help;
  $('quick-pick').innerHTML =
    [...new Set(elements.slice(1).map((m) => m.category))]
      .map(
        (cat) =>
          '<optgroup label="' +
          escape(cat) +
          '">' +
          choices(
            elements
              .slice(1)
              .filter((m) => m.category === cat)
              .map((m) => [m.id, m.name]),
            selected,
          ) +
          '</optgroup>',
      )
      .join('') +
    '<optgroup label="工程与生命">' +
    choices(
      MatterSystems.items.map((it) => ['item-' + it.id, it.name]),
      '',
    ) +
    '</optgroup>';
  $('quick-pick').onchange = (e) => {
    const val = e.target.value;
    if (val.startsWith('item-')) {
      selectedItem = val.slice(5);
      libraryTab = 'devices';
      activeTool = 'brush';
      renderTools();
      renderLibrary();
    } else selectMaterial(Number(val));
  };
  $('undo').onclick = () => undo();
  $('sound').onclick = () => {
    sound = !sound;
    $('sound').innerHTML = icon(sound ? 'volume-2' : 'volume-x');
    const label = sound ? '关闭音效' : '开启音效';
    $('sound').title = label;
    $('sound').setAttribute('aria-label', label);
    tone();
  };
  $('play').onclick = () => {
    playing = !playing;
    refreshPlayback();
  };
  $('step').onclick = () => {
    playing = false;
    stepWorld();
    draw();
    refreshPlayback();
    updateHUD();
  };
  $('speed').onclick = () => {
    const cycle = [0.5, 1, 2];
    speed = cycle[(cycle.indexOf(speed) + 1) % cycle.length];
    refreshPlayback();
  };
  $('rules').onclick = rulesDialog;
  $('fullscreen').onclick = fullscreen;
  $('mission-hud').onclick = () => (activeMission ? taskDialog(activeMission.id) : rulesDialog());
  $('brush-size').oninput = (e) => setSize(Number(e.target.value));
  $('sowing-mode').onchange = () => {
    logAction('sowing-mode', {mode: $('sowing-mode').value});
    renderLibrary();
    updateCursor();
  };
  $('brush-smaller').onclick = () => setSize(radius - 1);
  $('brush-larger').onclick = () => setSize(radius + 1);
  $('search-toggle').onclick = () => {
    const area = $('element-search');
    if (!area.hidden) {
      $('search-close').click();
      return;
    }
    area.hidden = false;
    $('search-input').focus();
  };
  $('search-close').onclick = () => {
    $('element-search').hidden = true;
    query = '';
    $('search-input').value = '';
    renderLibrary();
  };
  $('search-input').oninput = (e) => {
    query = e.target.value;
    renderLibrary();
    document.querySelector('.material-scroll').scrollTop = 0;
  };
  async function captureScene() {
    captureBusy++;
    $('capture-scene').setAttribute('aria-busy', 'true');
    try {
      draw();
      const seed = worldSnapshot(),
        focus = lastWorldPoint ? { ...lastWorldPoint } : null;
      const ui = {
        build: document.querySelector('meta[name="application-version"]').content,
        tick: engine.tick,
        materialName: elements[selected].name,
        category,
        libraryTab,
        query,
        playing,
        speed,
        tool: activeTool,
        material: selected,
        item: selectedItem,
        radius,
        fieldMode,
        eraseLayer: $('erase-layer').value,
        sowingMode: $('sowing-mode').value,
        focus,
        probe: focus ? engine.inspect(focus.x, focus.y) : null,
        actions: actionTrail.map((a) => ({ ...a })),
        inputColumns:['tick','x','y','tool','materialOrItem','radius'],
        brushSamples:appliedSamples.map(row=>row.slice()),
        phaseEvents:engine.phaseEvents.map(event=>({...event})),
        viewport: {
          width: innerWidth,
          height: innerHeight,
          scrollY: window.scrollY,
          fullscreen: !!document.fullscreenElement || $('world-panel').classList.contains('full-window'),
        },
      };
      const data = await MatterCapture.capture(seed, ui, canvas);
      const short = data.id.slice(0, 21);
      $('capture-scene').title = '最近现场 ' + data.id;
      toast(
        data.status === 'archived'
          ? '已保存到本机后台 · ' + short
          : data.status === 'pending'
            ? '现场已保存在浏览器，后台恢复后自动补传'
            : '现场文件已下载 · ' + short,
      );
    } catch (err) {
      toast('现场记录失败 · ' + (err.message || '请重试'));
    } finally {
      captureBusy--;
      $('capture-scene').setAttribute('aria-busy', String(captureBusy > 0));
    }
  }
  $('capture-scene').onclick = captureScene;
  window.addEventListener('matterseed-capture-synced', (e) =>
    toast('离线现场已补传到后台 · ' + e.detail.slice(0, 21)),
  );
  $('field-mode').onchange = (e) => {
    setFields(e.target.value);
    logAction('view', { mode: fieldMode });
  };
  document.addEventListener('keydown', (e) => {
    if (e.key === 'F8' && view === 'sandbox' && !e.repeat) {
      e.preventDefault();
      captureScene();
    }
  });
  $('import-file').onchange = importFile;
  document.addEventListener('click', onAction);
  document.addEventListener('keydown', shortcuts);
  window.addEventListener('hashchange', () => {
    const next = location.hash.slice(1) || 'sandbox';
    if (next !== view) showView(next, false);
  });
  createWorld('nursery', defaultSeeds.nursery, 'sandbox', MatterSeeds.BIOMES.nursery);
  renderLibrary();
  renderTasks();
  setSize(5);
  showView(location.hash.slice(1) || 'sandbox', false);
  MatterCapture.resume();
  const captureId = new URLSearchParams(location.search).get('capture');
  if (captureId)
    MatterCapture.replay(captureId)
      .then(({ seed, ui }) => {
        loadSeed(seed, null);
        if (elements[ui.material]) selectMaterial(ui.material);
        if (ui.item && MatterSystems.items.some((it) => it.id === ui.item)) {
          selectedItem = ui.item;
          libraryTab = 'devices';
        }
        if (toolDefs.some((t) => t[0] === ui.tool)) activeTool = ui.tool;
        if (Number.isFinite(ui.radius)) setSize(ui.radius);
        if ([0.5, 1, 2].includes(ui.speed)) speed = ui.speed;
        if (['auto', 'matter', 'plants', 'objects'].includes(ui.eraseLayer))
          $('erase-layer').value = ui.eraseLayer;
        $('sowing-mode').value = ui.sowingMode === 'sow' ? 'sow' : 'scatter';
        if (['materials', 'devices'].includes(ui.libraryTab)) libraryTab = ui.libraryTab;
        category = typeof ui.category === 'string' ? ui.category : '全部';
        query = typeof ui.query === 'string' ? ui.query : '';
        $('search-input').value = query;
        $('element-search').hidden = !query;
        point = ui.focus;
        setFields(ui.fieldMode);
        renderTools();
        renderLibrary();
        refreshPlayback();
        updateCursor();
        toast('现场已恢复 · 第 ' + engine.tick + ' 步，已暂停');
      })
      .catch((e) => toast('现场读取失败 · ' + e.message));
  requestAnimationFrame(frame);
})();
