// A WALL IS PART OF THE FIGHT, and the fight that gets RUN has to be the one
// that was drawn.
//
//   · THE WALL TOOL DRAWS ONE, as a segment with a thickness, and it is ink on
//     the floor at the thickness the request will charge.
//   · IT IS SELECTABLE, and the panel says what a shot has to get through.
//   · THE REQUEST CARRIES IT — and, because a 3D scene has no floor to put
//     walls on, a walled fight leaves the scene out instead of sending a field
//     nothing reads.
//   · THE SERVER OBEYS IT: a wall between the two of them stops a shot with no
//     punch through, and the same fight without the wall does not.
//
//   WFSIM_BASE=http://127.0.0.1:<port> node scripts/check_walls.mjs
import { openApp } from "./cdp.mjs";

const app = await openApp({ boot: 14000 });
const { evaluate, check, finish } = app;

const r = await evaluate(`(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = {};
  localStorage.clear();
  history.pushState({}, '', '/weapons/Braton/simulator'); route(); await sleep(3500);

  // AN EDITABLE FIGHT: an official ruler pins its scene, and a pinned scene
  // refuses the wall tool for the same reason it refuses a drag.
  const add = document.querySelector('#preset-bar-simulator-scenarios .pchip.add');
  if (add) { add.click(); await sleep(1500); }
  out.editable = typeof officialScenarioActive === 'function' && !officialScenarioActive();

  const host = () => document.querySelector('#sim-target-arena');
  const cv = () => host().querySelector('.arc-cv');
  const arena = () => host().__arena;
  const at = (p) => {
    const [x, y] = arena().px(p);
    const b = cv().getBoundingClientRect();
    return [b.left + x, b.top + y];
  };
  const ink = (cx, cy) => {
    const c = cv(), b = c.getBoundingClientRect();
    const g = c.getContext('2d');
    const sx = (cx - b.left) * (c.width / b.width);
    const sy = (cy - b.top) * (c.height / b.height);
    const bg = g.getImageData(2, 2, 1, 1).data;
    const px = g.getImageData(Math.round(sx), Math.round(sy), 1, 1).data;
    return Math.abs(px[0] - bg[0]) + Math.abs(px[1] - bg[1]) + Math.abs(px[2] - bg[2]) > 12;
  };
  const ev = (c) => (t, p) => c.dispatchEvent(new PointerEvent(t,
    { clientX: p[0], clientY: p[1], bubbles: true, cancelable: true, pointerId: 1, button: 0 }));

  // ROOM BETWEEN THEM, so a wall fits. The scene is told these positions are
  // the fight's own, which is what a drag does — otherwise the preset places
  // the pair at its standard distance instead of the ones on the floor.
  sim.player_at = [0, 0]; sim.target_at = [0, 10]; sim.aim_at = null;
  sim.scene_3d = { preset: "source_standard", placement: { kind: "supplied" } };
  markScenarioDirty(); renderSim(); await sleep(500);

  // 1. THE WALL TOOL DRAWS ONE.
  arena().tool('wall');
  const c = cv(); c.setPointerCapture = () => {};
  const fire = ev(c);
  const A = at([-3, 5]), B = at([3, 5]);
  fire('pointerdown', A); fire('pointermove', B); fire('pointerup', B);
  await sleep(500);
  out.walls = (sim.walls || []).length;
  out.wall = (sim.walls || [])[0] || null;
  out.wallInk = ink(...at([0, 5]));
  // OFF THE SHOT LINE, which runs from you to the target and is ink itself.
  // OFF THE SHOT LINE, OFF THE 2 m GRID, and off the wall itself.
  out.floorInk = ink(...at([2.5, 7.3]));
  out.thickness = out.wall && out.wall.thickness_m;

  // 2. IT IS SELECTABLE, and the panel reads what a shot has to cross.
  arena().tool('select');
  const M = at([0, 5]);
  fire('pointerdown', M); fire('pointerup', M);
  await sleep(400);
  out.inspHead = (host().querySelector('.arc-insp .ai-h') || {}).textContent || '';
  out.inspText = (host().querySelector('.arc-insp') || {}).textContent || '';

  // 3. THE REQUEST CARRIES IT — and a walled fight is the FLOOR-MAP one.
  const req = { ...currentSimulationRequest(), runs: 2, seed: 7, duration: 6 };
  out.sentWalls = (req.walls || []).length;
  out.sentScene = req.scene_3d === undefined ? 'absent' : 'present';
  const walled = await api('/api/simulate', req);
  out.walledError = (walled && walled.error) || null;
  out.walledDps = walled && walled.dps;
  const open = await api('/api/simulate', { ...req, walls: [] });
  out.openDps = open && open.dps;

  // 4. THE LEVEL BOX REPAINTS THE PANEL — the body's pools are the engine's
  //    answer at THIS level, and the frame it was drawn in is not the answer.
  sim.walls = []; sim.enemy = 'corrupted_heavy_gunner'; sim.eximus = null;
  delete sim.scene_3d; markScenarioDirty(); renderSim(); await sleep(600);
  const before = (host().querySelector('.ai-who') || {}).textContent || '';
  const lv = host().querySelector('input[data-k="level"]');
  lv.value = '500'; lv.dispatchEvent(new Event('change', { bubbles: true }));
  await sleep(1800);
  out.levelBefore = before;
  out.levelAfter = (host().querySelector('.ai-who') || {}).textContent || '';

  // 5. THE EXIMUS SWITCH IS PART OF THE SAME ANSWER: unticked, the label and
  //    the pools are the ordinary unit's.
  const ex = host().querySelector('input[data-k="eximus"]');
  out.eximusOffered = !!ex;
  if (ex) {
    ex.checked = false; ex.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(1800);
    out.eximusText = (host().querySelector('.ai-who') || {}).textContent || '';
  }

  // 6. TWO CUSTOM TARGETS IN ONE FIGHT. The aimed one AND the one on the floor
  //    both have to travel, or the server refuses the formation's unit.
  const ps = loadPresetList(ENEMIES);
  ps.push(presetEntry('wall-check-a', blankEnemy()), presetEntry('wall-check-b', blankEnemy()));
  storePresetList(ENEMIES, ps);
  const [ca, cb] = ps.slice(-2);
  sim.enemy = 'custom:' + ca.id;
  sim.formation = [{ at: [3, 10], enemy: 'custom:' + cb.id }];
  sim.eximus = null;
  renderSim(); await sleep(600);
  const two = { ...currentSimulationRequest(), runs: 1, seed: 7, duration: 2 };
  out.sentCustom = (two.custom_enemies || []).length;
  const twoRun = await api('/api/simulate', two);
  out.customError = (twoRun && twoRun.error) || null;
  return out;
})()`);

check("a new scenario is editable", r.editable === true, JSON.stringify(r));
check("the wall tool draws a wall", r.walls === 1, JSON.stringify({ walls: r.walls, wall: r.wall }));
check("…at the thickness the fight will charge", Math.abs((r.thickness || 0) - 0.5) < 1e-9, String(r.thickness));
check("…and it is ink on the floor, where it was drawn", r.wallInk === true, JSON.stringify({ wallInk: r.wallInk, floorInk: r.floorInk }));
check("the floor beside it is still the floor", r.floorInk === false, String(r.floorInk));
check("selecting it says what a shot crosses", /wall/i.test(r.inspHead) && /thickness/i.test(r.inspText), JSON.stringify({ head: r.inspHead, text: r.inspText }));
check("the request carries the wall", r.sentWalls === 1, String(r.sentWalls));
check("a walled fight keeps the scene it is fought in", r.sentScene === 'present', r.sentScene);
check("the server accepts the walled fight", r.walledError === null, String(r.walledError));
check("it stops a shot with no punch through", r.walledDps === 0, JSON.stringify({ walled: r.walledDps, open: r.openDps }));
check("…and the same fight without the wall does not", r.openDps > 0, String(r.openDps));
check("a new level repaints the panel", /500/.test(r.levelAfter) && !/500/.test(r.levelBefore), JSON.stringify({ before: r.levelBefore, after: r.levelAfter }));
check("the Eximus switch is on the same answer", r.eximusOffered === false || !/Eximus/.test(r.eximusText), JSON.stringify({ offered: r.eximusOffered, text: r.eximusText }));
check("a fight with two custom targets ships both", r.sentCustom === 2, String(r.sentCustom));
check("…and the server runs it", r.customError === null, String(r.customError));

await finish("walls are geometry the fight runs under");
