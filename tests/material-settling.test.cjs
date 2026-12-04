'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
global.window = {};
const runtime = path.resolve(process.env.MATTERSEED_SETTLING_RUNTIME || path.join(__dirname, '..'));
require(path.join(runtime, 'catalog.js'));
require(path.join(runtime, 'engine.js'));
const { Engine, elements } = window.MatterSim;
const W = 38,
  H = 46,
  WALL = 201,
  X = 17,
  Y = 10;

function make() {
  const ctx = { getImageData: () => ({ data: new Uint8ClampedArray(W * H * 4) }), putImageData() {} };
  return new Engine(
    { getContext: () => ctx },
    { width: W, height: H, cells: new Uint8Array(W * H), colors: new Uint32Array(W * H), seed: 421 },
  );
}
function run(e, n) {
  for (let i = 0; i < n; i++) e.step();
}
function inventory(e, fixture) {
  const at = [],
    keys = [],
    types = {};
  for (let i = 0; i < e.cells.length; i++) {
    if (fixture.has(i)) continue;
    const id = e.cells[i];
    if (id) {
      at.push(i);
      keys.push(i * 256 + id);
      types[id] = (types[id] || 0) + 1;
    }
    const cover = e.foliage.at(i);
    if (cover) {
      at.push(i);
      keys.push(i * 256 + cover.id);
      types[cover.id] = (types[cover.id] || 0) + 1;
    }
  }
  return { at, keys, types };
}
function medianY(at) {
  if (!at.length) return null;
  const ys = at.map((i) => Math.floor(i / W)).sort((a, b) => a - b);
  return (ys[(ys.length - 1) >> 1] + ys[ys.length >> 1]) / 2;
}
function project(before, after) {
  const source = new Set(before.keys),
    median = medianY(after.at);
  const width = (at) =>
    at.length ? Math.max(...at.map((i) => i % W)) - Math.min(...at.map((i) => i % W)) + 1 : 0;
  return {
    count: after.at.length,
    produced: after.types,
    dy: median === null ? null : median - medianY(before.at),
    stayed: after.keys.reduce((n, k) => n + Number(source.has(k)), 0),
    from: before.at.length,
    originalWidth: width(before.at),
    finalWidth: width(after.at),
  };
}
function experiment(id, mode, wallMaterial = WALL) {
  const e = make(),
    fixture = new Set(),
    radius = mode === 'air' ? 5 : 1;
  if (mode === 'side') {
    // The left tip of a radius-one brush touches exactly one vertical
    // face. There is no support below the deposit, nor a diagonal step.
    for (let y = 0; y < H; y++) {
      const i = y * W + X - 2;
      e.write(i, wallMaterial);
      fixture.add(i);
    }
  } else if (mode === 'removed') {
    // The entire shelf, including both edges, is removed before measurement.
    // No unrelated material is painted or allowed to preserve a side bond.
    for (let x = 0; x < W; x++) {
      const i = (Y + 2) * W + x;
      e.write(i, WALL);
      fixture.add(i);
    }
  }
  const accepted = e.paint(X, Y, radius, id);
  assert.ok(accepted > 0, 'brush placed nothing: ' + id);
  const placed = inventory(e, fixture),
    actual = Object.keys(placed.types).map(Number);
  let before = placed,
    supported = false;
  if (mode === 'removed') {
    run(e, 18);
    before = inventory(e, fixture);
    supported = before.at.some((i) => fixture.has(i + W));
    for (const i of fixture) e.paint(i % W, Math.floor(i / W), 0, 0, 'erase');
    fixture.clear();
  }
  run(e, 64);
  const wallIntact = mode !== 'side' || Array.from(fixture).every((i) => e.cells[i] === wallMaterial);
  return {
    actual,
    initial: placed.types,
    phase: e.materialProperties[actual[0]].transport,
    supported,
    wallIntact,
    ...project(before, inventory(e, fixture)),
  };
}

function outcome(id, mode, z) {
  if (id === WALL) return z.count === z.from && z.stayed === z.from ? '固定墙' : '异常移动';
  if (z.phase === 'gas') {
    if (!z.count) return '气体消散';
    if (Object.keys(z.produced).some((key) => !z.actual.includes(Number(key)))) return '相变或耗散，仍有产物';
    if (z.stayed < z.from) return z.dy < 0 ? '气体上升' : '气体移动';
    return '未离开';
  }
  return z.count > 0 && z.dy >= 3 && z.stayed === 0 ? '下降' : z.stayed === z.from ? '原位悬挂' : '需检查';
}
const approved = new Set(['固定墙', '气体消散', '相变或耗散，仍有产物', '气体上升', '气体移动', '下降']);
function sideCases(row) {
  return ['side', 'brick', 'wood', 'ice'].filter(
    (k) => row[k]?.wallIntact && !approved.has(outcome(row.id, k, row[k])),
  );
}
function writeCsv(rows, file, previous) {
  const old = new Map(previous.map((r) => [r.id, r]));
  const labels = { side: '固定墙', wood: '接地木柱', brick: '接地砖柱', ice: '接地冰柱' };
  const header = [
    '编号',
    '笔刷',
    '实际落料（编号 名称×格，空投半径5）',
    '实际运动类型',
    '繁殖体转投',
    '空投64步结果',
    '空投中位下降格',
    '空投初宽',
    '空投64步后宽',
    '固定墙面64步结果',
    '墙面中位下降格',
    '原位同材质格/放置格',
    '接地砖柱单侧',
    '接地木柱单侧',
    '冰类接地冰柱单侧',
    '撤台前有真实底接触',
    '整台撤除后64步结果',
    '撤台中位下降格',
    '1.3.2曾悬挂的侧材质',
    '本版仍悬挂的侧材质',
  ];
  const rowsOut = [header];
  const phase = { cohesive: '成形体', liquid: '流体', gas: '气体/火焰', grain: '颗粒' };
  for (const r of rows) {
    const display = (k) =>
      !r[k] ? '不适用' : !r[k].wallIntact ? '柱体参与反应，分开观察' : outcome(r.id, k, r[k]);
    const previousRow = old.get(r.id);
    rowsOut.push([
      r.id,
      r.name,
      Object.entries(r.air.initial)
        .map(([id, num]) => id + ' ' + elements[id].name + '×' + num)
        .join('、'),
      r.id === WALL ? '固定构件' : phase[r.phase],
      r.isPropagule ? '是' : '否',
      display('air'),
      r.air.dy ?? '',
      r.air.originalWidth,
      r.air.finalWidth,
      display('side'),
      r.side.dy ?? '',
      r.side.stayed + '/' + r.side.from,
      display('brick'),
      display('wood'),
      display('ice'),
      r.removed.supported ? '是' : '否',
      display('removed'),
      r.removed.dy ?? '',
      previousRow
        ? sideCases(previousRow)
            .map((k) => labels[k])
            .join('、') || '无'
        : '未比较',
      sideCases(r)
        .map((k) => labels[k])
        .join('、') || '无',
    ]);
  }
  fs.writeFileSync(
    file,
    '\ufeff' +
      rowsOut.map((r) => r.map((v) => '"' + String(v).replaceAll('"', '""') + '"').join(',')).join('\r\n') +
      '\r\n',
  );
}
test('every actual brush is measured in dry air, against a single side face, and after removing its entire shelf', (t) => {
  const rows = [],
    failures = {},
    summaries = {};
  for (const material of elements.slice(1)) {
    const id = material.id;
    const air = experiment(id, 'air'),
      side = experiment(id, 'side'),
      removed = experiment(id, 'removed');
    const phase = air.phase;
    summaries[phase] = (summaries[phase] || 0) + 1;
    const isPropagule = air.actual.some((actual) => actual !== id);
    // Repeat the same geometric contact against grounded structural materials.
    // A burned or chemically changed pier no longer forms a side-only control.
    const brick = experiment(id, 'side', 176),
      wood = experiment(id, 'side', 5);
    const ice = [10, 17, 143, 144, 147, 148, 149].includes(id) ? experiment(id, 'side', 10) : null;
    const row = { id, name: material.name, phase, isPropagule, air, side, removed, brick, wood, ice };
    rows.push(row);
    for (const [mode, result] of Object.entries({ air, side, removed, brick, wood, ice })) {
      if (!result || !result.wallIntact) continue;
      if (!approved.has(outcome(id, mode, result))) (failures[mode] ??= []).push(id);
    }
  }
  assert.equal(rows.length, elements.length - 1);
  if (process.env.MATTERSEED_SETTLING_AUDIT)
    fs.writeFileSync(process.env.MATTERSEED_SETTLING_AUDIT, JSON.stringify(rows, null, 2));
  if (process.env.MATTERSEED_SETTLING_CSV) {
    const previous = process.env.MATTERSEED_SETTLING_BASELINE
      ? JSON.parse(fs.readFileSync(process.env.MATTERSEED_SETTLING_BASELINE, 'utf8'))
      : [];
    writeCsv(rows, process.env.MATTERSEED_SETTLING_CSV, previous);
  }
  t.diagnostic(
    JSON.stringify({
      brushes: rows.length,
      phases: summaries,
      propagules: rows.filter((r) => r.isPropagule).length,
      sideCases: [...new Set(rows.filter((r) => sideCases(r).length).map((r) => r.id))].length,
      failures,
    }),
  );
  if (process.env.MATTERSEED_SETTLING_132 === '1') {
    assert.equal(failures.air, undefined);
    assert.equal(failures.removed, undefined);
    assert.equal(failures.side.length, 65);
    assert.equal(failures.wood.length, 11);
  } else assert.deepEqual(failures, {});
});

test('the water surface, rooted living tissue and an intact deck are genuine supports in distinct controls', () => {
  function bath() {
    const e = make();
    for (let x = 0; x < W; x++) for (let y = 26; y < H; y++) e.write(y * W + x, 2);
    return e;
  }
  const sw = make(),
    wood = bath(),
    stone = bath();
  for (let x = 0; x < W; x++) sw.write((Y + 2) * W + x, WALL);
  sw.paint(X, Y, 1, 5);
  wood.paint(X, Y, 1, 5);
  stone.paint(X, Y, 1, 3);
  run(sw, 100);
  run(wood, 100);
  run(stone, 100);
  const woodY = (e) => medianY(Array.from(e.cells.keys()).filter((i) => e.cells[i] === 5));
  const stoneY = medianY(Array.from(stone.cells.keys()).filter((i) => stone.cells[i] === 3));
  assert.ok(woodY(sw) < Y + 2 && woodY(wood) > Y + 6 && woodY(wood) < H - 8);
  assert.ok(stoneY >= H - 4, 'the same water does not hold the dense specimen at its surface');
  const live = make();
  for (let x = 0; x < W; x++) for (let y = H - 3; y < H; y++) live.write(y * W + x, 37);
  live.paint(X, 8, 0, 38);
  run(live, 165);
  const roots = Array.from(live.plantKind.keys()).filter(
    (i) => live.plantKind[i] === 38 && live.growthAge[i] >= 78,
  );
  assert.ok(
    roots.length && live.cells.includes(38),
    'the flower actually grows from a propagule rooted in moist soil',
  );
  assert.ok(roots.every((i) => Math.floor(i / W) >= H - 5));
  const beam = make();
  for (let y = 19; y < H; y++) for (const x of [8, 28]) beam.write(y * W + x, WALL);
  for (let x = 8; x <= 28; x++) beam.paint(x, 18, 0, 176);
  run(beam, 40);
  assert.equal(beam.sample(18, 18), 176, 'a real two-pier deck keeps its span');
  for (let y = 19; y < H; y++) for (const x of [8, 28]) beam.paint(x, y, 0, 0, 'erase');
  run(beam, 48);
  assert.equal(beam.sample(18, 18), 0);
  assert.equal(beam.cells.filter((id) => id === 176).length, 21);
});
