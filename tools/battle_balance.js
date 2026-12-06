// Balance check for the battle levels. A passive pilot flies a loop 700 m from each fight's goal,
// draws fire, and never shoots. Each level is played for several seeds; the result, the time it
// took, the hits the plane took and its crashes are reported. Run: node tools/battle_balance.js [seeds]
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const code = fs.readFileSync(path.join(__dirname, '..', 'js', 'game.js'), 'utf8');
const ctx = { console, Math, Date };
vm.createContext(ctx);
vm.runInContext(code, ctx);
const PA = vm.runInContext('PA', ctx);

const SEEDS = Number(process.argv[2] || 6);
const LOOP_R = Number(process.env.LOOP_R || 400);   // metres from the fight's goal the passive pilot circles at (in gun reach)
const MAX_SECONDS = 1900;    // a little past the battle's own limit
const DT = 1 / 30;
const ALT = Number(process.env.ALT || 60);   // metres above the ground: low enough to be in the guns' reach

const settings = { mode: 'jet', control: 'drag', view: 'chase', difficulty: 'normal', sound: 0, forces: 0, showErrors: 0,
  safeFlight: 0, invincible: 0, autoReload: 1, volMusic: 0, volGun: 0, volTurn: 0, volWarn: 0, enemyWave: 1, allies: 0 };

// The battle levels, by their 1-based mission number.
const levels = [];
const ONLY = process.env.LEVEL ? String(process.env.LEVEL).split(',').map(Number) : null;   // e.g. LEVEL=14,17
PA.MISSIONS.forEach((m, i) => { if (m.goal === 'battle' && (!ONLY || ONLY.includes(i + 1))) levels.push({ number: i + 1, name: m.name }); });

function play(level, seed) {
  const g = new PA.Game(settings);
  g.onSound = () => {};
  g.missionNumber = level.number;
  g.newFlight(seed);
  let crashes = 0, wasCrashed = false, t = 0;
  const goal = g.mission.battles[0].goal;
  for (; t < MAX_SECONDS; t += DT) {
    const a = t * 0.12;
    const X = goal[0] + LOOP_R * Math.cos(a), Z = goal[1] + LOOP_R * Math.sin(a);
    // The plane is set to the loop as a whole: position, heading and speed along the circle, so the
    // enemy's lead on the plane (it uses the plane's velocity) matches where the plane is going.
    const speed = LOOP_R * 0.12;
    const dX = -speed * Math.sin(a), dZ = speed * Math.cos(a);
    g.plane.start(X, Z, PA.groundAt(X, Z) + ALT, speed, 0, Math.atan2(dX, dZ), 0);   // the pilot holds height: it draws fire
    g.update(DT);
    if (g.phase === 'crashed' && !wasCrashed) crashes++;
    wasCrashed = g.phase === 'crashed';
    if (g.mission.battles.every(b => b.result !== 'ongoing')) break;
  }
  const bs = g.mission.battles;
  const decided = bs.every(b => b.result !== 'ongoing');
  const alive = (side) => g.mission.targets.filter(x => x.side === side && x.alive && bs.some(b => b.id === x.bid)).length;
  return {
    result: decided ? (bs.every(b => b.result === 'won') ? 'won' : 'lost') : 'ongoing',
    seconds: t, hits: g.hits, crashes, waves: Math.max(...bs.map(b => b.waves)),
    ours: alive('ours'), theirs: alive('theirs'),
    flag: bs.map(b => b.flag ? Math.round(b.flag.control) : null).filter(v => v !== null).join('/'),
  };
}

const only = process.argv[3] ? process.argv[3].split(',').map(Number) : null;
for (const level of levels) {
  if (only && !only.includes(level.number)) continue;
  const rows = [];
  for (let s = 1; s <= SEEDS; s++) rows.push(play(level, s * 7 + 3));
  const won = rows.filter(r => r.result === 'won').length;
  const lost = rows.filter(r => r.result === 'lost').length;
  const avg = (k) => (rows.reduce((a, r) => a + r[k], 0) / rows.length).toFixed(1);
  console.log(`${String(level.number).padStart(2)} ${level.name.padEnd(16)} won ${won}/${SEEDS}  lost ${lost}  ongoing ${SEEDS - won - lost}` +
    `  avg time ${avg('seconds')}s  hits ${avg('hits')}  crashes ${avg('crashes')}  waves ${avg('waves')}` +
    `  left: ours ${avg('ours')} theirs ${avg('theirs')}` + (rows[0].flag ? `  flag ${rows.map(r => r.flag).join(' ')}` : ''));
}
