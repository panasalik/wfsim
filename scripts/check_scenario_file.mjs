// A FIGHT CAN LEAVE THE BROWSER, and come back as the same fight.
//
//   · EXPORT writes the whole scenario — level, places, walls, formation —
//     plus the custom targets it names, because a fight that pointed at one
//     would otherwise arrive pointing at nothing.
//   · IMPORT opens it as a NEW scenario, so the auto-save has somewhere to
//     write and an official ruler stays read-only.
//   · A FILE THAT IS NOT A FIGHT IS REFUSED and leaves the one on screen alone.
//
//   WFSIM_BASE=http://127.0.0.1:<port> node scripts/check_scenario_file.mjs
import { openApp } from "./cdp.mjs";

const app = await openApp({ boot: 14000 });
const { evaluate, check, finish } = app;

const r = await evaluate(`(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = {};
  localStorage.clear();
  history.pushState({}, '', '/weapons/Braton/simulator'); route(); await sleep(3500);
  const add = document.querySelector('#preset-bar-simulator-scenarios .pchip.add');
  if (add) { add.click(); await sleep(1300); }

  // A FIGHT WORTH CARRYING: a level, two walls, a body of its own.
  sim.player_at = [0, 0]; sim.target_at = [0, 10]; sim.aim_at = null;
  sim.level = 4321;
  sim.walls = [{ a: [-2, 5], b: [2, 5], thickness_m: 1.5 }];
  sim.formation = [{ id: 'e2', at: [3, 10], enemy: sim.enemy }];
  sim.scene_3d = { preset: 'source_standard', placement: { kind: 'supplied' } };
  markScenarioDirty(); renderSim(); await sleep(700);

  // 1. EXPORT — take the blob the download would carry.
  let blob = null;
  const original = URL.createObjectURL;
  URL.createObjectURL = (b) => { blob = b; return 'blob:check'; };
  const outBtn = document.querySelector('#preset-bar-simulator-scenarios [data-scenario-out]');
  out.hasExport = !!outBtn;
  if (outBtn) outBtn.click();
  await sleep(250);
  URL.createObjectURL = original;
  const text = blob ? await blob.text() : '';
  let file = null;
  try { file = JSON.parse(text); } catch { file = null; }
  out.format = file && file.format;
  out.fileWalls = file && file.state && Array.isArray(file.state.walls) ? file.state.walls.length : -1;
  out.fileLevel = file && file.state ? file.state.level : -1;
  out.fileFormation = file && file.state && Array.isArray(file.state.formation) ? file.state.formation.length : -1;

  // 2. IMPORT — the same file at another level, as its own scenario.
  const pack = {
    format: 'wfsim-scenario', version: 1, name: 'carried fight',
    state: Object.assign({}, file.state, { level: 777, walls: [{ a: [-1, 4], b: [1, 4], thickness_m: 0.5 }] }),
    enemies: [],
  };
  let said = null;
  scenarioImport(new File([JSON.stringify(pack)], 'carried.json', { type: 'application/json' }), (m) => { said = m; });
  await sleep(1400);
  out.said = said;
  out.levelAfter = sim.level;
  out.wallsAfter = (sim.walls || []).length;
  out.nameAfter = (scenarioNamed(activeScenario) || {}).name || '';
  out.activeAfter = !!activeScenario;

  // 3. GARBAGE IS REFUSED, and changes nothing.
  const keep = sim.level;
  let refused = null;
  scenarioImport(new File(['{"nope":1}'], 'bad.json', { type: 'application/json' }), (m) => { refused = m; });
  await sleep(700);
  out.refused = refused;
  out.levelKept = sim.level === keep;
  return out;
})()`);

check("the bar offers an export", r.hasExport === true, JSON.stringify(r.hasExport));
check("it is a scenario file", r.format === "wfsim-scenario", String(r.format));
check("…with the walls it was drawn with", r.fileWalls === 1, String(r.fileWalls));
check("…the level it was fought at", r.fileLevel === 4321, String(r.fileLevel));
check("…and the formation", r.fileFormation === 1, String(r.fileFormation));
check("importing says so", typeof r.said === "string" && r.said.length > 0, String(r.said));
check("…and lands the file's level", r.levelAfter === 777, String(r.levelAfter));
check("…its walls", r.wallsAfter === 1, String(r.wallsAfter));
check("…as a scenario of its own", r.activeAfter === true && r.nameAfter === "carried fight", JSON.stringify({ active: r.activeAfter, name: r.nameAfter }));
check("a file that is not a fight is refused", typeof r.refused === "string" && r.refused.length > 0, String(r.refused));
check("…and leaves the fight on screen alone", r.levelKept === true, String(r.levelKept));

// 4. AND IT IS STILL THERE AFTER A RELOAD — the point of the file is that the
// fight outlives the page, not that it is repainted once.
await app.load("/weapons/Braton/simulator", 4000);
const after = await evaluate(`({ level: sim.level, walls: (sim.walls || []).length,
  name: (scenarioNamed(activeScenario) || {}).name || '' })`);
check("the imported fight survives a reload", after.level === 777 && after.walls === 1 && after.name === "carried fight",
  JSON.stringify(after));

await finish("a fight can leave the browser and come back");
