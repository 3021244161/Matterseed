/* Inspect a copy of the most recent recorded world or a specified capture ID.
   Usage: node tools/inspect_capture.cjs [ID] [--at X Y] [--steps N] [--records DIR]
*/
'use strict';
const fs = require('node:fs'),
  path = require('node:path');
let directory = path.join(__dirname, '..', 'local-data', 'captures'),
  id = null,
  at = null,
  steps = 0;
const args = process.argv.slice(2);
for (let k = 0; k < args.length; k++) {
  if (args[k] === '--at') at = [Number(args[++k]), Number(args[++k])];
  else if (args[k] === '--steps') steps = Number(args[++k]);
  else if (args[k] === '--records') directory = path.resolve(args[++k]);
  else if (/^MS-[0-9]{8}-[a-f0-9]{32}$/.test(args[k])) id = args[k];
  else throw new Error('未知的参数或现场编号');
}
if (!Number.isInteger(steps) || steps < 0 || steps > 5000) throw new Error('续演步数须在 0–5000 之间');
const read = (name) => JSON.parse(fs.readFileSync(name, 'utf8'));
if (!id) {
  const all = fs.existsSync(directory)
    ? fs.readdirSync(directory).filter((k) => /^MS-[0-9]{8}-[a-f0-9]{32}$/.test(k))
    : [];
  const latest = all
    .map((k) => read(path.join(directory, k, 'context.json')))
    .sort((a, b) => b.capturedAt.localeCompare(a.capturedAt) || b.receivedAt.localeCompare(a.receivedAt))[0];
  if (!latest) {
    console.log('未找到本机现场记录');
    process.exit(0);
  }
  id = latest.id;
}
const dir = path.join(directory, id),
  note = read(path.join(dir, 'context.json')),
  seed = read(path.join(dir, 'state.matterseed.json'));
global.window = {};
global.document = {
  createElement() {
    const ctx = {
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData(img) {
        this.img = img;
      },
      drawImage(bg) {
        this.img = bg.getContext('2d').img;
      },
      getImageData() {
        return { data: this.img.data.slice() };
      },
    };
    return { getContext: () => ctx };
  },
};
require('../catalog.js');
require('../landscape.js');
require('../engine.js');
require('../systems.js');
const e = new window.MatterSim.Engine(
  document.createElement('canvas'),
  window.MatterLandscape.generate(seed.biome, 416, 232, seed.seed),
);
e.restore(seed.engine);
const s = new window.MatterSystems.Session(e, seed.mode, seed.seed, { initialize: false });
s.restore(seed.systems);
const discoveries = new Set();
e.onDiscover = (key) => {
  discoveries.add(key);
  s.observe(key);
};
for (let t = 0; t < steps; t++) s.advance();
at ??= note.ui.focus ? [note.ui.focus.x, note.ui.focus.y] : null;
if (at && (!at.every(Number.isInteger) || at[0] < 0 || at[0] >= 416 || at[1] < 0 || at[1] >= 232))
  throw new Error('坐标超出世界');
const sample = (x, y) => {
  const v = e.inspect(x, y);
  if (!v) return null;
  return {
    x,
    y,
    id: v.id,
    name: v.material.name,
    temperature: v.temperature,
    moisture: v.moisture,
    light: v.light,
    emittedLight: v.emittedLight,
    burning: v.burning,
    oilResidue: v.oilResidue,
    plant: v.plant,
    foliage: v.foliage
      ? {
          material: window.MatterSim.elements[v.foliage.id].name,
          temperature: v.foliage.temperature,
          oilResidue: v.foliage.oilResidue,
        }
      : null,
  };
};
const renders = path.join(dir, 'screen.png');
console.log(
  JSON.stringify(
    {
      id,
      world: seed.name,
      capturedAt: note.capturedAt,
      build: note.build,
      savedTick: note.tick,
      inspectedTick: e.tick,
      pausedAtCapture: !note.ui.playing,
      tool: note.ui.tool,
      selected: note.ui.material,
      fields: note.ui.fieldMode,
      screen: renders,
      at: at ? sample(...at) : null,
      neighbors: at
        ? [
            [0, -1],
            [1, 0],
            [0, 1],
            [-1, 0],
          ].map(([x, y]) => sample(at[0] + x, at[1] + y))
        : [],
      recent: note.ui.actions.slice(-6),
      discoveries: [...discoveries],
    },
    null,
    2,
  ),
);
