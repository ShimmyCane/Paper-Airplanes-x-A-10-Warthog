// The land and the sea, and what is on them. Same seed, same start.
namespace PA {
  export type Mode = 'jet' | 'glider' | 'drone';

  // A seeded random number generator (mulberry32). Returns 0 up to 1.
  export function random(seed: number): () => number {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  export const SEA_X = 1300;   // the coast runs north near here; east of it is the sea
  export const ROAD_X = -120;  // the main road runs north, meandering about this line
  export const ROAD_W = 7;     // half its width, metres, on average
  // The road is not straight: its centre swings east and west, and it widens and narrows.
  export function roadX(Z: number): number {
    return ROAD_X + 70 * Math.sin(Z / 700);
  }
  export function roadHalf(Z: number): number {
    return ROAD_W + 2.5 * Math.sin(Z / 380 + 1.3);   // about 4.5 to 9.5 m either side
  }
  // One gentle wind for the whole world (metres a second): smoke and flags lean with it.
  export const WIND = { X: 2.2, Z: -1.2 };
  export const RAIL_X = -320;  // the railway runs north along this line

  // The land rolls: hills up to about 75 m, from two octaves of value noise. It is flat at the
  // runway and at the coast, so the start and the sea stay level. Lakes only lie on the low
  // ground (see isLake), so the water is level and its shore is a gentle slope.
  // Objects, the plane and the painted ground all read this one height.
  export function hillRise(X: number, Z: number): number {
    const t = Math.min(1, Math.max(0, (noise2(X / 640 + 7.1, Z / 640 - 3.3) - 0.46) / 0.4));
    return t * t * (3 - 2 * t);                       // 0 on the low ground, 1 on the hilltops
  }
  // Mountain ranges: broad, high ridges well apart (0 in the lowland, 1 on the peaks). Their
  // flanks are gentle (a wide ramp over a long wavelength), so the slope stays walkable by eye.
  export function mountainRise(X: number, Z: number): number {
    const t = Math.min(1, Math.max(0, (noise2(X / 2200 - 41.3, Z / 2200 + 17.9) - 0.62) / 0.3));
    return t * t * (3 - 2 * t);
  }
  // ---- Theatres --------------------------------------------------------------------------
  // The countryside is the default. A level may be a city base or an island sea; the free-for-all
  // puts all of them on one map, in zones that meet at wandering edges. THEATRE.active is set by the
  // flight that is running, so the ground, the sea and the painting all follow it.
  export type Theatre = 'country' | 'city' | 'island' | 'free' | 'desert' | 'mountain' | 'river' | 'harbour' | 'night';
  export const THEATRE: { active: Theatre } = { active: 'country' };
  export function setTheatre(t: Theatre): void { THEATRE.active = t; }
  export const CITY_ZONE = { x0: -2400, x1: -800, z0: 2500, z1: 6000 };   // free-for-all: the city block
  export const ISLAND_ZONE_X = 1500;                                       // free-for-all: the sea east of here
  // The city base: a flat grid of streets every 120 m (so the streets line up on the origin).
  // The island home: a disc of land round the origin, where the plane starts.
  export const HOME_ISLAND_R = 700;
  export function theatreAt(X: number, Z: number): Theatre {
    const a = THEATRE.active;
    if (a !== 'free') return a;
    const w = noise2(Z / 300 + 3.3, X / 300 - 1.1) * 240 - 120;   // the zone edges wander by up to 120 m
    if (X > ISLAND_ZONE_X + w) return 'island';
    for (const th of ZONE_ORDER) {
      const r = ZONE_RECT[th];
      if (X > r.x0 - w && X < r.x1 + w && Z > r.z0 - w && Z < r.z1 + w) return th;
    }
    return 'country';
  }

  // Islands in the sea: a noise field high enough makes land (up to about 15 m), with a beach at the edge.
  export function islandH(X: number, Z: number): number {
    if (THEATRE.active === 'island' && Math.hypot(X, Z) < HOME_ISLAND_R) return 3;
    const n = noise2(X / 420 + 13.3, Z / 420 - 5.9);
    const t = Math.min(1, Math.max(0, (n - 0.57) / 0.1));
    return 15 * t * t * (3 - 2 * t);
  }

  // The island noise where islandH reaches 0.5 (the sea line, see isSea): smoothstep t = 0.1095 there.
  const ISLAND_SHORE_N = 0.5809;
  // Metres to the nearest shore, estimated from the island noise (about 800 m per unit of noise near
  // the sea line). In the island battle the home island's disc is land too, so its edge counts as a shore.
  export function shoreDepth(X: number, Z: number): number {
    const n = (x: number, z: number) => noise2(x / 420 + 13.3, z / 420 - 5.9);
    const v = n(X, Z);
    const gx = (n(X + 10, Z) - n(X - 10, Z)) / 20, gz = (n(X, Z + 10) - n(X, Z - 10)) / 20;
    const slope = Math.max(Math.hypot(gx, gz), 2e-4);
    let d = Math.max(0, ISLAND_SHORE_N - v) / slope;
    if (THEATRE.active === 'island') d = Math.min(d, Math.max(0, Math.hypot(X, Z) - HOME_ISLAND_R));
    return Math.min(d, 1000);
  }

  // The runway of a city base or the island home: a strip along Z through the origin.
  export function onRunway(X: number, Z: number): boolean {
    return THEATRE.active !== 'country' && Math.abs(X) < 14 && Math.abs(Z) < 260;
  }

  // The countryside's own height: hills, mountains, the sea fade and the runway flatten.
  function countryBase(X: number, Z: number): number {
    const c01 = (v: number) => Math.min(1, Math.max(0, v));
    const small = noise2(X / 170 + 1.9, Z / 170 + 5.2);
    const rise = hillRise(X, Z);
    const h = 72 * rise + 12 * (small - 0.5) * rise + 230 * mountainRise(X, Z) + 70 * mountainRise(X, Z) * (noise2(X / 420 + 5.5, Z / 420 - 9.1) - 0.5) * 2;
    const seaFade = c01((coastX(Z) - 120 - X) / 520); // 0 at the coast, 1 inland (a long ramp, so the mountains do not cliff)
    const runwayD = Math.max(Math.max(0, Math.abs(X) - 220) / 500, Math.max(0, -150 - Z) / 500, Math.max(0, Z - 1400) / 500);
    return h * seaFade * c01(runwayD);
  }

  export function groundAt(X: number, Z: number): number {
    const th = theatreAt(X, Z);
    if (th === 'island') return islandH(X, Z);
    const base = countryBase(X, Z);
    if (isCountryTh(th)) return base;
    // A zone's own ground fades into the countryside over its edge.
    const w = zoneWeight(th, X, Z);
    const z = zoneGround(th, X, Z);
    return w >= 1 ? z : w * z + (1 - w) * base;
  }

  // A repeatable pseudo-random number from a cell (so the same place always looks the same).
  export function cellNoise(i: number, j: number, salt: number): number {
    let h = (i * 374761393 + j * 668265263 + salt * 2246822519) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  // Integer hash of a grid point, 0 up to 1.
  export function hash2(ix: number, iz: number): number {
    let h = (ix * 374761393 + iz * 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  // Smooth value noise, 0 up to 1: the same place always gives the same value.
  export function noise2(x: number, z: number): number {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = x - ix, fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
    const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
    return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
  }

  // The coastline wanders a little east and west as it runs north.
  export function coastX(Z: number): number {
    return SEA_X - 45 + 90 * noise2(Z / 380, 13.7);
  }

  export function isSea(X: number, Z = 0): boolean {
    const th = theatreAt(X, Z);
    if (th === 'island') return islandH(X, Z) < 0.5;
    if (th === 'city' || th === 'desert' || th === 'mountain' || th === 'river') return false;
    if (th === 'harbour') { const o = originOf('harbour'); return X - o.x > quayU(Z - o.z); }
    return X > coastX(Z);
  }

  // One field shapes both lakes and forests: lakes at its peaks, forests on the slopes round them.
  export function wildValue(X: number, Z: number): number {
    return noise2(X / 300 + 31.1, Z / 300 - 7.3) * 0.72 + noise2(X / 90 + 3.7, Z / 90 + 1.9) * 0.28;
  }

  // The kind of country: farms where it is low, towns where it is high, open grass between.
  export function regionValue(X: number, Z: number): number {
    return noise2(X / 900 + 50.5, Z / 900 - 20.25);
  }

  export const LAKE_LEVEL = 0.74;      // wildValue above this is a lake
  export const FOREST_LEVEL = 0.6;     // between this and the lake level is forest

  // A small pond in the farmland: 0 none, 1 water, 2 the sandy rim. Ponds sit on a 60 m grid,
  // each one at a random spot in its cell, so they are placed the same way every flight.
  // Each cell's pond is worked out once and kept in a small table (a cell's slot is reused by
  // another cell only when that cell is asked for: the entry is tagged with its cell).
  // Per entry: centre X, centre Z, radius (0 for no pond), cell i, cell j.
  const PN = 256;
  const pondTab = new Float64Array(PN * PN * 5).fill(NaN);
  function pondSlot(i: number, j: number): number {
    const k = ((i & (PN - 1)) + (j & (PN - 1)) * PN) * 5;
    if (pondTab[k + 3] !== i || pondTab[k + 4] !== j) {
      pondTab[k + 3] = i; pondTab[k + 4] = j;
      pondTab[k + 2] = cellNoise(i, j, 103) > 0.12 ? 0 : 6 + 6 * cellNoise(i, j, 113);
      pondTab[k] = (i + 0.2 + 0.6 * cellNoise(i, j, 107)) * 60;
      pondTab[k + 1] = (j + 0.2 + 0.6 * cellNoise(i, j, 109)) * 60;
    }
    return k;
  }
  export function pondAt(X: number, Z: number): number {
    const ci = Math.floor(X / 60), cj = Math.floor(Z / 60);
    let rim = 0;
    for (let i = ci - 1; i <= ci + 1; i++) {
      for (let j = cj - 1; j <= cj + 1; j++) {
        const k = pondSlot(i, j), r = pondTab[k + 2];
        if (r === 0) continue;
        const d = Math.hypot(X - pondTab[k], Z - pondTab[k + 1]) / r;
        if (d < 1) return 1;
        if (d < 1.25) rim = 2;
      }
    }
    return rim;
  }

  export function isLake(X: number, Z: number): boolean {
    if (!isCountryTh(theatreAt(X, Z))) return false;
    if (isSea(X, Z) || Math.abs(X - roadX(Z)) < 30 || Math.abs(X - RAIL_X) < 20) return false;
    return wildValue(X, Z) > LAKE_LEVEL && hillRise(X, Z) === 0 && mountainRise(X, Z) === 0;
  }

  export function isForest(X: number, Z: number): boolean {
    if (!isCountryTh(theatreAt(X, Z))) return false;
    if (isSea(X, Z) || Math.abs(X - roadX(Z)) < 16 || Math.abs(X - RAIL_X) < 10) return false;
    const w = wildValue(X, Z);
    return w > FOREST_LEVEL && w < LAKE_LEVEL - 0.02;
  }

  export function biomeAt(X: number, Z: number): 'sea' | 'lake' | 'farm' | 'town' | 'army' | 'forest' {
    if (isSea(X, Z)) return 'sea';
    const th = theatreAt(X, Z);
    if (th === 'city') return 'town';
    if (th === 'island' || (th !== 'country' && th !== 'night')) return 'army';
    if (isLake(X, Z)) return 'lake';
    if (isForest(X, Z)) return 'forest';
    const r = regionValue(X, Z);
    if (r < 0.42) return 'farm';
    if (r > 0.66) return 'town';
    return 'army';
  }

  // Where a thing is in the air, or its ground height when it is on the ground.
  export function altOf(t: { X: number; Z: number; h?: number }): number {
    return t.h !== undefined ? t.h : groundAt(t.X, t.Z);
  }

  // Every kind of thing that can be hit.
  //   r, height: the hit box in metres; hp: hits to destroy; points: score
  //   gun: it shoots at the plane (range in m, seconds between shots, shell speed), with
  //   type (mg: a machine gun, weak and scattered; flak: an anti-aircraft gun that bursts;
  //   cannon: a ship's or base turret's gun; sam: it launches a homing missile), hull damage
  //   per hit (of 100), and the highest angle it can aim up (radians). A tank's gun cannot
  //   aim up at a plane overhead; flak and SAMs can.
  export type GunType = 'mg' | 'flak' | 'cannon' | 'sam';
  export interface Gun { range: number; cool: number; speed: number; type: GunType; dmg: number; elev: number; spread: number }
  export interface KindInfo {
    r: number; height: number; hp: number; points: number;
    gun?: Gun;
    hostile?: boolean;   // an enemy unit or gun: the only things the missile can lock on to
    group: 'army' | 'farm' | 'town' | 'airfield' | 'port' | 'rail' | 'air';
  }

  export const KINDS: { [k: string]: KindInfo } = {
    tank_mbt:   { r: 3.2, height: 2.6, hp: 2, points: 100, hostile: true, group: 'army', gun: { range: 350, cool: 1.4, speed: 320, type: 'mg', dmg: 4, elev: 0.3, spread: 0.05 } },
    tank_light: { r: 2.6, height: 2.0, hp: 1, points: 60, hostile: true, group: 'army', gun: { range: 320, cool: 1.6, speed: 320, type: 'mg', dmg: 4, elev: 0.3, spread: 0.05 } },
    apc:        { r: 2.8, height: 2.2, hp: 1, points: 50, hostile: true, group: 'army', gun: { range: 320, cool: 1.2, speed: 320, type: 'mg', dmg: 4, elev: 0.6, spread: 0.06 } },
    truck:      { r: 2.4, height: 2.6, hp: 1, points: 40, group: 'farm' },
    fuel:       { r: 2.6, height: 2.6, hp: 1, points: 60, group: 'airfield' },
    sam:        { r: 3.5, height: 3.5, hp: 2, points: 150, hostile: true, group: 'army', gun: { range: 1100, cool: 10, speed: 170, type: 'sam', dmg: 45, elev: 1.5, spread: 0 } },
    flak:       { r: 2.6, height: 3.0, hp: 1, points: 80, hostile: true, group: 'army', gun: { range: 650, cool: 1.8, speed: 240, type: 'flak', dmg: 12, elev: 1.5, spread: 0.025 } },
    farm:       { r: 4.0, height: 4.0, hp: 1, points: 30, group: 'farm' },
    barn:       { r: 6, height: 3.5, hp: 1, points: 40, group: 'farm' },
    city:       { r: 5.4, height: 12, hp: 3, points: 120, group: 'town' },
    barracks:   { r: 8, height: 3.0, hp: 2, points: 120, group: 'army' },
    hangar:     { r: 18, height: 5.0, hp: 3, points: 200, group: 'airfield' },
    jet:        { r: 5, height: 2.5, hp: 1, points: 150, hostile: true, group: 'airfield' },
    ship:       { r: 33, height: 3.0, hp: 4, points: 250, hostile: true, group: 'port', gun: { range: 800, cool: 2.6, speed: 280, type: 'cannon', dmg: 20, elev: 1.2, spread: 0.015 } },
    rail:       { r: 2.5, height: 2.5, hp: 1, points: 40, group: 'rail' },
    fighter:    { r: 6.5, height: 3.0, hp: 1, points: 200, hostile: true, group: 'air', gun: { range: 380, cool: 2.6, speed: 330, type: 'mg', dmg: 6, elev: 1.6, spread: 0.03 } },
    ally:       { r: 5, height: 2.5, hp: 1, points: -300, group: 'air' },
    // The battle units (level and free-for-all fights). Several hits to sink the big ones.
    flag:       { r: 6, height: 7, hp: 1, points: 0, group: 'army' },   // a marker: nothing fires at it
    bunker:     { r: 4, height: 2.8, hp: 2, points: 150, hostile: true, group: 'army', gun: { range: 400, cool: 1.3, speed: 300, type: 'mg', dmg: 5, elev: 0.5, spread: 0.04 } },
    transformer: { r: 5, height: 5, hp: 3, points: 300, hostile: true, group: 'army' },
    searchlight: { r: 2.5, height: 7, hp: 2, points: 120, hostile: true, group: 'army', gun: { range: 650, cool: 2.2, speed: 300, type: 'mg', dmg: 4, elev: 1.4, spread: 0.04 } },
    riverboat:  { r: 6, height: 2, hp: 2, points: 150, hostile: true, group: 'port', gun: { range: 520, cool: 2.4, speed: 280, type: 'cannon', dmg: 10, elev: 1.2, spread: 0.02 } },
    fastboat:   { r: 7.5, height: 2, hp: 2, points: 150, hostile: true, group: 'port', gun: { range: 560, cool: 2.0, speed: 280, type: 'cannon', dmg: 10, elev: 1.2, spread: 0.02 } },
    merchant:   { r: 39, height: 5, hp: 4, points: 0, group: 'port' },
    carrier:    { r: 99, height: 6, hp: 6, points: 800, hostile: true, group: 'port', gun: { range: 900, cool: 4, speed: 280, type: 'cannon', dmg: 12, elev: 1.0, spread: 0.02 } },
    battleship: { r: 78, height: 6, hp: 10, points: 900, hostile: true, group: 'port', gun: { range: 1400, cool: 3, speed: 300, type: 'cannon', dmg: 25, elev: 1.2, spread: 0.02 } },
    destroyer:  { r: 45, height: 4, hp: 2, points: 300, hostile: true, group: 'port', gun: { range: 900, cool: 2, speed: 280, type: 'cannon', dmg: 12, elev: 1.2, spread: 0.02 } },
    sam_ship:   { r: 45, height: 5, hp: 2, points: 320, hostile: true, group: 'port', gun: { range: 1100, cool: 3, speed: 260, type: 'flak', dmg: 14, elev: 1.5, spread: 0.03 } },
    rival1:     { r: 0.5, height: 0.3, hp: 1, points: 0, group: 'air' },
    rival2:     { r: 0.5, height: 0.3, hp: 1, points: 0, group: 'air' },
    rival3:     { r: 0.5, height: 0.3, hp: 1, points: 0, group: 'air' },
  };

  // Which kinds drive along the road (and how fast, metres per second).
  export const DRIVES: { [k: string]: number } = { tank_mbt: 3, tank_light: 6, apc: 6, truck: 9, fuel: 7 };

  // Is this a mission target? Ground places and vehicles count; ships, rail and the air do not.
  // Is this a mission target? Enemy vehicles, guns and jets on the ground count; buildings,
  // civilians, ships and the air do not (ships have their own mission).
  export function isObjective(t: { kind: string; faction?: string }): boolean {
    if (t.faction || !KINDS[t.kind].hostile) return false;
    const group = KINDS[t.kind].group;
    return group === 'army' || group === 'airfield';
  }

  // Can the plane lock a missile on it? Only enemies: fighters, and hostile ground and sea units.
  // Buildings, farms, towns, trucks, rail, fuel, allies and rivals are neutral.
  export function isHostile(t: { kind: string; faction?: string; side?: 'ours' | 'theirs' }): boolean {
    if (t.side) return t.side === 'theirs';
    if (t.faction) return t.faction === 'enemy';
    return !!KINDS[t.kind]?.hostile;
  }

  export interface Target {
    kind: string;
    X: number;
    Z: number;
    alive: boolean;
    points: number;
    hp: number;
    cool: number;      // gun: seconds until the next shot
    vZ?: number;       // a vehicle on the road moves this fast
    roadOff?: number;  // a vehicle on the road: how far it sits from the road's centre
    h?: number;        // in the air: the altitude (undefined on the ground)
    vX?: number;       // in the air: flight velocity
    vZa?: number;
    vH?: number;       // in the air: the path it flies (for allies: an orbit)
    orbit?: { cx: number; cz: number; r: number; ang: number; w: number };
    faction?: 'enemy' | 'ally';
    age?: number;
    state?: 'approach' | 'attack' | 'break';   // enemy fighters: the phase of their flight
    stateT?: number;                           // seconds in that phase
    // Battle units (a fight on the ground or at sea): which side, its start, its route, and its state.
    side?: 'ours' | 'theirs';
    start?: [number, number];
    route?: [number, number][];
    ri?: number;                               // the next waypoint on the route
    bstate?: 'advance' | 'engage' | 'retreat' | 'rest';   // stateT also counts a battle unit's rest after a retreat
    maxHp?: number;
    cool2?: number;                            // seconds until the next shot at the plane
    engage?: Target;                           // the battle unit it is firing at
    bid?: number;                              // which battle it belongs to
  }

  // A battle: two forces on the ground or at sea. 'flag': take the flag in the trench (hold it).
  // 'sink': sink their carrier before they sink ours. Waves come every WAVE_EVERY seconds while it is undecided.
  export interface Battle {
    id: number;
    name: string;
    kind: 'flag' | 'sink' | 'convoy' | 'raid';
    wave: 'tanks' | 'boats';                   // what a fresh wave is made of
    goal: [number, number];                    // where the waves drive to
    convoySide?: 'ours' | 'theirs';            // convoy: whose convoy it is (theirs must not arrive; ours must)
    dest?: [number, number];                   // convoy: where it is going
    raid?: Target[];                           // raid: the targets to destroy
    t: number;                                 // battle time, seconds
    nextWave: number;                          // battle time of the next wave
    waves: number;                             // waves launched so far, the first one included
    result: 'ongoing' | 'won' | 'lost';
    flag?: { X: number; Z: number; r: number; control: number; holder: 'ours' | 'theirs' };   // control: -45 theirs … +45 ours
    target?: Target;                           // sink: their carrier
    guard?: Target;                            // sink: our carrier
    spawns: { ours: [number, number]; theirs: [number, number] };
  }

  export interface Hoop {
    X: number;
    Z: number;
    h: number;
    r: number;
    passed: boolean;
    yaw?: number;        // drone gates face along the course (radians); glider rings face the plane
    dot?: boolean;       // a training dot: flown roughly over, height does not count
  }

  export interface Mission {
    mode: Mode;
    targets: Target[];
    hoops: Hoop[];
    battles?: Battle[];
  }

  export function target(kind: string, X: number, Z: number, rand: () => number): Target {
    const info = KINDS[kind];
    return {
      kind, X, Z, alive: true, points: info.points, hp: info.hp,
      cool: info.gun ? 1 + rand() * info.gun.cool : 0,
    };
  }

  // A place on land for a cluster. It keeps off the road and the railway, so no house or
  // barn ends up sitting on a line.
  export function landSite(rand: () => number, Z = 0): number {
    let X = 0;
    for (let tries = 0; tries < 8; tries++) {
      X = (rand() - 0.5) * 900;
      if (Math.abs(X - roadX(Z)) > 40 && Math.abs(X - RAIL_X) > 40) break;
    }
    return X;
  }

  // Clusters of things in front of baseZ. Each cluster is one kind of place.
  // guns: whether the army, town and coast have anti-aircraft guns (missions decide this).
  // Clusters are spread this far apart along the route, so a flight has room between them.
  export const SPACING = 220;
  export function spawnTargets(rand: () => number, baseZ: number, count: number, guns = true): Target[] {
    const out: Target[] = [];
    for (let i = 0; i < count; i++) {
      const Z = baseZ + i * SPACING + rand() * 80;
      const roll = rand();
      const landX = landSite(rand, Z);
      // Some vehicles drive along the road, north or south.
      const driver = (kind: string, X: number, Z: number): Target => {
        const t = target(kind, X, Z, rand);
        if (DRIVES[kind] !== undefined && rand() < 0.5) {
          t.vZ = (rand() < 0.5 ? -1 : 1) * DRIVES[kind];
          t.roadOff = X - roadX(Z);
        }
        return t;
      };
      if (roll < 0.32) {
        // Army: tanks, carriers, a SAM site or a flak gun.
        const X = landX;
        out.push(driver('tank_mbt', roadX(Z) + 4, Z));
        out.push(driver(rand() < 0.5 ? 'tank_light' : 'apc', roadX(Z) - 6, Z + 4));
        if (!guns) continue;
        if (rand() < 0.5) out.push(target('sam', X - 10, Z + 10, rand));
        else out.push(target('flak', X + 14, Z - 6, rand));
      } else if (roll < 0.5) {
        // Farm: houses, barns and a lorry.
        const X = landX;
        out.push(target('farm', X, Z, rand));
        out.push(target('barn', X + 12, Z + 9, rand));
        out.push(driver('truck', roadX(Z + 6) + 3, Z + 6));
      } else if (roll < 0.66) {
        // Town: towers, barracks and a SAM site.
        const X = landX;
        out.push(target('city', X, Z, rand));
        out.push(target('city', X + 8, Z + 6, rand));
        out.push(target('city', X - 7, Z + 9, rand));
        if (guns) out.push(target('sam', X + 14, Z - 4, rand));
      } else if (roll < 0.78) {
        // Airfield: a hangar, parked jets and a fuel tanker.
        const X = Math.min(SEA_X - 120, landX);
        out.push(target('hangar', X, Z, rand));
        out.push(target('jet', X + 12, Z + 8, rand));
        out.push(target('jet', X + 18, Z + 8, rand));
        out.push(target('fuel', X - 10, Z + 10, rand));
      } else if (roll < 0.9) {
        // Port: a ship on the sea, with a flak gun on the coast.
        const X = SEA_X + 80 + rand() * 300;
        out.push(target('ship', X, Z, rand));
        if (guns) out.push(target('flak', SEA_X - 30, Z, rand));
      } else {
        // Railway: wagons on the line.
        const X = RAIL_X;
        out.push(target('rail', X, Z, rand));
        out.push(target('rail', X, Z + 6, rand));
        out.push(target('barracks', X + 40, Z + 12, rand));
      }
    }
    return out;
  }

  // An enemy fighter or an ally, flying in from far off.
  export function spawnAir(rand: () => number, px: number, pz: number, enemy: boolean): Target {
    const bearing = (rand() - 0.5) * 1.2;           // radians either side of the nose
    const dist = 1500 + rand() * 300;
    const X = px + Math.sin(bearing) * dist;
    const Z = pz + Math.cos(bearing) * dist;
    const h = 80 + rand() * 40;
    if (enemy) {
      return { kind: 'fighter', X, Z, h, alive: true, points: KINDS.fighter.points, hp: 1,
        cool: 1 + rand() * 2, faction: 'enemy', age: 0 };
    }
    // Allies orbit a point near the front, at a steady height.
    const cx = px + (rand() - 0.5) * 600, cz = pz + 500 + rand() * 500;
    return { kind: 'ally', X: cx + 900, Z: cz, h: 90, alive: true, points: KINDS.ally.points, hp: 1, cool: 0,
      faction: 'ally', orbit: { cx, cz, r: 900, ang: rand() * Math.PI * 2, w: 0.09 }, age: 0 };
  }

  // The missions, in order. Mission 1 is a calm range day: no fighters and no guns, so the
  // first flight is about learning the controls. Later ones add fighters, guns and ships.
  // start: 'takeoff' from the runway, or 'return': already flying home, hull down, with
  // fighters on the tail (the first wave of them is there from the start).
  // wave: fighters per wave at the normal setting (2); the setting scales it.
  // The training goals: fly the dots or rings one after another. (The race has its own order.)
  export function isOrderedGoal(goal: MissionSpec['goal']): boolean {
    return goal === 'dots' || goal === 'rings';
  }

  export interface MissionSpec {
    name: string;
    brief: string;
    sunStart: number;   // the solar clock at the start, hours (the sun then moves on in real time)
    goal: 'ground' | 'air' | 'ship' | 'dots' | 'rings' | 'race' | 'battle';   // dots and rings: training in order; race: laps of a circuit; battle: the fights of a theatre
    count: number;      // how many to destroy
    ships: number;      // ships placed at sea (ship missions)
    guns: boolean;      // anti-aircraft guns on the ground and the coast
    start: 'takeoff' | 'return';
    firstWave: number;  // seconds before the first fighter wave
    waveEvery: number;  // seconds between waves
    wave: number;       // fighters per wave
    theatre?: Theatre;  // the map: the countryside (default), a city base, an island sea, or all of them
  }

  export const MISSIONS: MissionSpec[] = [
    { name: 'Dots', sunStart: 6.6, brief: 'Fly roughly over each dot, in order, up to fifty. The next one is lit on the radar. End mission moves on.', goal: 'dots', count: 50, ships: 0, guns: false, start: 'takeoff', firstWave: 0, waveEvery: 60, wave: 0 },
    { name: 'Rings', sunStart: 9.5, brief: 'Fly through each ring, in order. They start huge and high, and get smaller as you go. Nothing shoots at you.', goal: 'rings', count: 20, ships: 0, guns: false, start: 'takeoff', firstWave: 0, waveEvery: 60, wave: 0 },
    { name: 'Circuit', sunStart: 13.5, brief: 'Two laps of the circuit against two friends and two allied planes. Hold your speed.', goal: 'race', count: 2, ships: 0, guns: false, start: 'takeoff', firstWave: 0, waveEvery: 60, wave: 0 },
    { name: 'Range Day', sunStart: 15.2, brief: 'Practice on the range. Three ground targets, no fighters, no guns.', goal: 'ground', count: 3, ships: 0, guns: false, start: 'takeoff', firstWave: 0, waveEvery: 60, wave: 0 },
    { name: 'First Contact', sunStart: 16.8, brief: 'One fighter now and then. Hold the nose on a target until it locks.', goal: 'ground', count: 4, ships: 0, guns: false, start: 'takeoff', firstWave: 90, waveEvery: 90, wave: 2 },
    { name: 'Coast Watch', sunStart: 17.9, brief: 'Two ships off the coast, with flak on the shore.', goal: 'ship', count: 2, ships: 2, guns: true, start: 'takeoff', firstWave: 100, waveEvery: 80, wave: 2 },
    { name: 'Armour Strike', sunStart: 18.6, brief: 'Tanks on the move. Six of them, with a fighter now and then.', goal: 'ground', count: 6, ships: 0, guns: true, start: 'takeoff', firstWave: 120, waveEvery: 100, wave: 2 },
    { name: 'Intercept', sunStart: 19.4, brief: 'Enemy fighters are coming in. Shoot down three.', goal: 'air', count: 3, ships: 0, guns: false, start: 'takeoff', firstWave: 30, waveEvery: 45, wave: 3 },
    { name: 'Heading Home', sunStart: 20.3, brief: 'Flying home with a fighter on your tail. Break it off, then finish the job.', goal: 'ground', count: 3, ships: 0, guns: false, start: 'return', firstWave: 40, waveEvery: 60, wave: 1 },
    { name: 'Town Watch', sunStart: 7.9, brief: 'The town has SAM sites. Five targets, and stay out of the missiles.', goal: 'ground', count: 5, ships: 0, guns: true, start: 'takeoff', firstWave: 120, waveEvery: 90, wave: 2 },
    { name: 'Air Superiority', sunStart: 11.0, brief: 'Five fighters over the sea lane. Guns and missiles both help.', goal: 'air', count: 5, ships: 0, guns: true, start: 'takeoff', firstWave: 30, waveEvery: 40, wave: 3 },
    { name: 'Port Strike', sunStart: 14.2, brief: 'Three ships in the harbour, with the shore guns awake.', goal: 'ship', count: 3, ships: 3, guns: true, start: 'takeoff', firstWave: 60, waveEvery: 60, wave: 2 },
    { name: 'Last Light', sunStart: 19.1, brief: 'Eight targets before dark, with everything they have. Coming home under fire.', goal: 'ground', count: 8, ships: 0, guns: true, start: 'return', firstWave: 30, waveEvery: 45, wave: 3 },
    // The theatres, one at a time: the city base, then the island sea, then all of them together.
    { name: 'City Base', sunStart: 15.6, brief: 'Your airbase in the city. Take the trench to the north: its flag is in the middle, with bunkers either side. Allies drive with you. Reinforcements come every fifteen minutes.', goal: 'battle', count: 0, ships: 0, guns: true, start: 'takeoff', firstWave: 0, waveEvery: 60, wave: 0, theatre: 'city' },
    { name: 'Island Battle', sunStart: 10.4, brief: 'A carrier battle at sea. Sink their carrier before they sink yours. Battleships and destroyers on both sides; big ships take several hits.', goal: 'battle', count: 0, ships: 0, guns: true, start: 'takeoff', firstWave: 0, waveEvery: 60, wave: 0, theatre: 'island' },
    { name: 'Desert Convoy', sunStart: 9.8, brief: 'A convoy of trucks is driving to the town across the dunes, with escorts. Stop it before it arrives. SAM sites on the dunes.', goal: 'battle', count: 0, ships: 0, guns: true, start: 'takeoff', firstWave: 0, waveEvery: 60, wave: 0, theatre: 'desert' },
    { name: 'Mountain Pass', sunStart: 13.2, brief: 'Take the pass in the valley, with ridges high on both sides. Their guns are on the slopes and their tanks hold the flag.', goal: 'battle', count: 0, ships: 0, guns: true, start: 'takeoff', firstWave: 0, waveEvery: 60, wave: 0, theatre: 'mountain' },
    { name: 'River Crossing', sunStart: 8.6, brief: 'Cross the river at the bridges and take the flag on the far bank. Their boats patrol the water.', goal: 'battle', count: 0, ships: 0, guns: true, start: 'takeoff', firstWave: 0, waveEvery: 60, wave: 0, theatre: 'river' },
    { name: 'Night Raid', sunStart: 21.3, brief: 'At night, destroy the three transformers at the power station. Searchlights follow you, and reinforcements come.', goal: 'battle', count: 0, ships: 0, guns: true, start: 'takeoff', firstWave: 0, waveEvery: 60, wave: 0, theatre: 'night' },
    { name: 'Harbour Escort', sunStart: 16.4, brief: 'Escort the merchant ships out of the harbour. Their fast boats come from the east: keep the convoy alive until it clears the harbour.', goal: 'battle', count: 0, ships: 0, guns: true, start: 'takeoff', firstWave: 0, waveEvery: 60, wave: 0, theatre: 'harbour' },
    { name: 'Free-for-All', sunStart: 12.8, brief: 'Everything at once: all eight theatres on one map, the city, the desert, the mountains, the river, the night, the harbour, the island sea and the countryside. Win every battle.', goal: 'battle', count: 0, ships: 0, guns: true, start: 'takeoff', firstWave: 0, waveEvery: 60, wave: 0, theatre: 'free' },
  ];

  // The spec for mission number n (from 1). After the list, it starts again, a little harder.
  export function missionFor(n: number): MissionSpec {
    const base = MISSIONS[(n - 1) % MISSIONS.length];
    const loop = Math.floor((n - 1) / MISSIONS.length);
    return { ...base, count: base.count + loop, wave: base.wave > 0 ? base.wave + loop : 0 };
  }

  // Training courses (jet). Dots are flown roughly over, in order; rings are flown through, in order.
  // They run north from the runway. Dots get further apart and smaller as you go (up to 50 of
  // them), so the first few are easy and the later ones ask for more distance and precision.
  export const DOT_MAX = 50;
  // The course is not a straight line: it wanders left and right, and the rings are higher and
  // bigger at the start. A ring's size shrinks as you go on (70 m at first, 12 m at the end).
  // The ring settings (⚙️): the size scale for small, normal and big, and whether they fly high.
  export const RING_SIZES = [0.6, 1, 1.45];
  export interface RingOpts { size: number; high: boolean }
  export function trainingCourse(rand: () => number, count: number, dot: boolean, rings: RingOpts = { size: 1, high: true }): Hoop[] {
    const out: Hoop[] = [];
    let Z = dot ? 380 : 520;
    for (let i = 0; i < count; i++) {
      const X = Math.sin(i * 0.9) * (dot ? 120 : 220) + (rand() - 0.5) * 60;
      const last = dot && i === count - 1;
      if (dot && !last) {
        out.push({ X, Z: Z + rand() * 60, h: groundAt(X, Z), r: Math.max(24, 40 - i * 0.3), passed: false, dot: true });
        Z += 420 + Math.min(i, 25) * 18;   // further apart, up to about 870 m
      } else if (last) {
        // The end of the dots is a big ring to fly through, not a dot.
        out.push({ X, Z, h: groundAt(X, Z) + 50, r: 60, passed: false });
      } else {
        const r = Math.max(12, 70 - i * 3) * rings.size;
        // High: at least 200 m above where the 60–110 m rings used to be. Low: the old height.
        const lift = rings.high ? 260 + rand() * 50 : 70 + rand() * 40;
        out.push({ X, Z, h: groundAt(X, Z) + lift, r, passed: false });
        Z += 420;
      }
    }
    // Each ring faces the next one, so the course reads as a path through the air.
    for (let i = 0; i < out.length; i++) {
      const a = out[i], b = out[Math.min(i + 1, out.length - 1)];
      const prev = out[Math.max(i - 1, 0)];
      const dx = i + 1 < out.length ? b.X - a.X : a.X - prev.X, dz = i + 1 < out.length ? b.Z - a.Z : a.Z - prev.Z;
      if (!a.dot) a.yaw = Math.atan2(dx, dz || 1);
    }
    return out;
  }

  // The race circuit: a loop about 3.8 km round, to the west of the runway. The plane starts
  // heading north on it, and the last gate sits on the start line, so one lap ends where it began.
  export const RACE_GATES = 8;
  export const RACE_OPTIMUM = 60;    // m/s, about 115 knots: the speed the racers' pace is set against
  export function raceCircuit(): Hoop[] {
    const R = 600, cx = -600, cz = 0;
    const out: Hoop[] = [];
    for (let i = 0; i < RACE_GATES; i++) {
      const a = ((i + 1) / RACE_GATES) * Math.PI * 2;
      const X = cx + R * Math.cos(a), Z = cz + R * Math.sin(a);
      // The gate faces along the course: the tangent of the circle at this point.
      const yaw = Math.atan2(-Math.sin(a), Math.cos(a));
      out.push({ X, Z, h: groundAt(X, Z) + 60 + 15 * Math.sin(a * 2), r: 45, passed: false, yaw });
    }
    return out;
  }

  export function makeMission(mode: Mode, seed: number, spec: MissionSpec = MISSIONS[0], rings?: RingOpts): Mission {
    const rand = random(seed);
    if (mode === 'glider') {
      const hoops: Hoop[] = [];
      for (let i = 0; i < 24; i++) {
        const X = (rand() - 0.5) * 60;
        const Z = 220 + i * 110 + rand() * 30;
        hoops.push({ X, Z, h: groundAt(X, Z) + 12 + rand() * 40, r: 6, passed: false });
      }
      return { mode, targets: [], hoops };
    }
    if (mode === 'drone') return { mode, targets: [], hoops: droneCourse() };
    if (spec.goal === 'battle' && mode === 'jet') {
      // A theatre's fights, and in the free-for-all also the countryside clusters.
      const b = makeBattles(spec.theatre ?? 'city', rand);
      const targets = spec.theatre === 'free' ? spawnTargets(rand, 520, 12, spec.guns) : [];
      return { mode, targets: targets.concat(b.targets), hoops: [], battles: b.battles };
    }
    // The first clusters start well out, so there is room to fly before anything is in reach.
    const targets = spawnTargets(rand, 520, 12, spec.guns);
    for (let i = 0; i < spec.ships; i++) {
      targets.push(target('ship', SEA_X + 140 + rand() * 160, 620 + i * 220 + rand() * 60, rand));
    }
    const hoops = spec.goal === 'race' ? raceCircuit()
      : isOrderedGoal(spec.goal) ? trainingCourse(rand, spec.count, spec.goal === 'dots', rings)
      : [];
    return { mode, targets, hoops };
  }

  // The drone race: a closed loop of gates over open fields, about 700 m round, low and high.
  // Gate 0 is just ahead of the start pad, which is at (0, 0) facing north.
  export const DRONE_GATES = 14;
  export function droneCourse(): Hoop[] {
    const pts: [number, number, number][] = [];
    for (let i = 0; i < DRONE_GATES; i++) {
      const a = (i / DRONE_GATES) * Math.PI * 2;
      const R = 100 + 28 * Math.sin(a * 3 + 0.6);
      // A loop that starts heading north from the pad and comes back round to it.
      const X = -Math.cos(a) * R * 1.25 + 125;
      const Z = Math.sin(a) * R + 40;
      const h = 3 + 4 * (1 + Math.sin(a * 2)) + (i % 4 === 2 ? 4 : 0);
      pts.push([X, Z, h]);
    }
    return pts.map((p, i) => {
      const prev = pts[(i + DRONE_GATES - 1) % DRONE_GATES], next = pts[(i + 1) % DRONE_GATES];
      return { X: p[0], Z: p[1], h: groundAt(p[0], p[1]) + p[2], r: 3.2, passed: false, yaw: Math.atan2(next[0] - prev[0], next[1] - prev[1]) };
    });
  }
}
