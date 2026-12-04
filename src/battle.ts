namespace PA {
  // ---- Battles: two forces with an objective, support, retreat and waves ------------------
  // A theatre's fights are laid out once, from their seeds (makeBattles). While one is undecided,
  // stepBattle moves the units along their routes or at sea, lets each armed unit fire at the nearest
  // enemy in reach, has nearby allies draw on the same target, pulls a badly hit unit back to rest,
  // and launches a fresh wave on each side every WAVE_EVERY seconds.
  // Four kinds of fight: a flag (hold a ring), a sink (their carrier), a convoy (stop it, or get one
  // through to its destination) and a raid (destroy the targets).

  export const BATTLE_EXPECT = 600;   // seconds: a battle is expected to be over in ten minutes
  export const WAVE_EVERY = 900;      // seconds: a fresh wave every fifteen minutes while it is undecided
  export const BATTLE_RESULT_TIME = 6;   // seconds the result banner shows before the level ends
  export const BATTLE_LIMIT = 1800;   // seconds: after this the fight is decided by what is held
  const SUPPORT_RANGE = 600;          // metres: an ally this close, under fire, is helped
  const HIT_CHANCE = 0.35;            // the share of shots that land on a unit (the rest fall short)
  const RETREAT_AT = 1 / 3;           // a unit below this share of its hits falls back
  const REST_TIME = 90;               // seconds a retreated unit rests before it rejoins
  const FLAG_TAKE = 45;               // seconds of uncontested control to take the flag
  const ROAD_SPEED = 4;               // battle vehicles drive this many times faster than traffic
  // Speeds on a route, metres a second, where a unit is not a battle vehicle (convoys, boats).
  const ROUTE_SPEED: { [k: string]: number } = { truck: 9, riverboat: 10, fastboat: 9, merchant: 6, destroyer: 6 };
  export const CONVOY_KINDS = ['truck', 'merchant'];
  export const CITY_ORIGIN = { x: 0, z: 0 };
  export const CITY_FREE = { x: -1560, z: 2640 };   // multiples of 120, so the streets line up on the origin
  const SEA_FREE = { x: 2200, z: 0 };
  export const TRENCH_DZ = 1900;      // the city trench lies this far north of its origin
  export const TRENCH_HALF = 360;     // and is this long either side

  export interface BattleHost {
    rand: () => number;
    plane: { X: number; Z: number; h: number };
    hit: (t: Target, dmg: number) => void;       // a unit takes a hit (the game keeps score)
    fire: (t: Target, gun: Gun) => boolean;      // a gun fires at the plane if it is in reach
    puff: (X: number, Z: number) => void;        // a shot that falls short
    decided: (b: Battle) => void;
  }

  const MOVERS: { [k: string]: 'road' | 'sea' | 'boat' | 'static' } = {
    tank_mbt: 'road', tank_light: 'road', apc: 'road', truck: 'road',
    destroyer: 'sea', sam_ship: 'sea', battleship: 'sea', carrier: 'sea', fastboat: 'sea', merchant: 'sea',
    riverboat: 'boat',
    bunker: 'static', flak: 'static', sam: 'static', searchlight: 'static', transformer: 'static',
  };
  const SEA_SPEED: { [k: string]: number } = { destroyer: 11, sam_ship: 9, battleship: 7, carrier: 0, fastboat: 9 };
  const RETREATS = (k: string) => k === 'tank_mbt' || k === 'tank_light' || k === 'apc' || k === 'destroyer' || k === 'sam_ship';

  // What a unit may shoot at, by its strengths and weaknesses. Anti-aircraft guns (flak, SAM) and
  // searchlights shoot only at the plane. Tanks and armoured cars hit the ground and river boats, never
  // ships at sea. Bunkers and other static guns hit the ground and boats, never ships. Ships hit ships,
  // boats and shore positions, never tanks inland. River boats hit the bank as well.
  export function canHit(u: Target, e: Target, gun: Gun): boolean {
    if (gun.type === 'flak' || gun.type === 'sam' || u.kind === 'searchlight') return false;
    const m = MOVERS[e.kind];
    if (!m) return false;
    const mover = MOVERS[u.kind];
    if (mover === 'sea') return m !== 'road';
    if (mover === 'boat') return true;
    return m !== 'sea';
  }

  // The nearest water (or land) to a point, found by a ring search: a planned position that falls on the
  // wrong surface is moved to the closest right one.
  export function nearSea(X: number, Z: number): [number, number] {
    return nearWhere(X, Z, true);
  }
  export function nearLand(X: number, Z: number): [number, number] {
    return nearWhere(X, Z, false);
  }
  function nearWhere(X: number, Z: number, sea: boolean): [number, number] {
    for (let r = 0; r <= 900; r += 25) {
      const n = r === 0 ? 1 : Math.round(2 * Math.PI * r / 25);
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        const x = X + Math.sin(a) * r, z = Z + Math.cos(a) * r;
        if (isSea(x, z) === sea) return [x, z];
      }
    }
    return [X, Z];
  }

  function unit(kind: string, side: 'ours' | 'theirs', pos: [number, number], bid: number, rand: () => number, route?: [number, number][]): Target {
    const [X, Z] = pos;
    const t = target(kind, X, Z, rand);
    t.side = side;
    t.start = [X, Z];
    t.maxHp = t.hp;
    t.bstate = 'advance';
    t.stateT = 0;
    t.bid = bid;
    t.vH = side === 'ours' ? 0 : Math.PI;
    if (route) { t.route = route; t.ri = 0; }
    return t;
  }

  // The city base: a flat city of towers on a grid of blocks, our airbase in the south, and a trench
  // to the north with bunkers, guns and three tanks, its flag in the middle. Each side drives down the boulevard.
  function cityBattle(o: { x: number; z: number }, id: number, rand: () => number, out: Target[]): Battle {
    const ox = o.x, oz = o.z, tz = oz + TRENCH_DZ;
    for (let kx = -5; kx <= 5; kx++) {
      for (let kz = 0; kz <= 12; kz++) {
        const X = ox + kx * 120 + 60, Z = oz + 240 + kz * 120;
        if (Math.abs(X - ox) < 40 || rand() < 0.35) continue;     // the boulevard stays clear
        out.push(target('city', X, Z, rand));
      }
    }
    // Our airbase, south of the runway: neutral buildings.
    out.push(target('hangar', ox - 200, oz - 60, rand));
    out.push(target('fuel', ox - 120, oz - 100, rand));
    // The trench: bunkers, two guns and three tanks holding the line, and the flag.
    for (const dx of [-100, 100]) out.push(unit('bunker', 'theirs', [ox + dx, tz + 5], id, rand));
    for (const dx of [0]) out.push(unit('tank_mbt', 'theirs', [ox + dx, tz + 40], id, rand));
    out.push(unit('flak', 'theirs', [ox - 140, tz + 60], id, rand));
    out.push(unit('flak', 'theirs', [ox + 140, tz + 60], id, rand));
    const flag: Target = { kind: 'flag', X: ox, Z: tz - 20, alive: true, points: 0, hp: 1, cool: 0 };
    out.push(flag);
    // Our start: out of the airbase, onto the boulevard. Ours drive up to the trench.
    const sx = ox - 60, sz = oz + 180;
    out.push(unit('tank_mbt', 'ours', [sx, sz], id, rand, [[ox - 14, tz - 40]]));
    out.push(unit('tank_mbt', 'ours', [sx - 14, sz - 20], id, rand, [[ox, tz - 40]]));
    out.push(unit('tank_light', 'ours', [sx + 14, sz - 20], id, rand, [[ox + 14, tz - 40]]));
    out.push(unit('apc', 'ours', [ox + 80, oz + 200], id, rand, [[ox + 28, tz - 40]]));
    out.push(unit('tank_light', 'ours', [ox + 80, oz + 230], id, rand, [[ox + 42, tz - 40]]));
    return {
      id, name: 'City base', kind: 'flag', t: 0, nextWave: WAVE_EVERY, waves: 1, result: 'ongoing',
      wave: 'tanks', goal: [ox, tz - 20],
      flag: { X: ox, Z: tz - 20, r: 36, control: -FLAG_TAKE, holder: 'theirs' },
      spawns: { ours: [sx, sz], theirs: [ox, oz + 3000] },
    };
  }

  // The island sea: our carrier group in the west against theirs in the east, with shore batteries
  // on an island between. Sink their carrier before they sink ours.
  function islandBattle(o: { x: number; z: number }, id: number, rand: () => number, out: Target[]): Battle {
    const ox = o.x, oz = o.z;
    const sea = (dx: number, dz: number) => nearSea(ox + dx, oz + dz);
    const ourCarrier = unit('carrier', 'ours', sea(-300, 1700), id, rand);
    out.push(ourCarrier);
    out.push(unit('battleship', 'ours', sea(-420, 1600), id, rand, [[ox - 60, oz + 1300]]));
    out.push(unit('destroyer', 'ours', sea(-200, 1500), id, rand, [[ox - 40, oz + 1500]]));
    out.push(unit('destroyer', 'ours', sea(-380, 1850), id, rand, [[ox - 100, oz + 1700]]));
    const theirCarrier = unit('carrier', 'theirs', sea(1100, 3600), id, rand);
    out.push(theirCarrier);
    out.push(unit('battleship', 'theirs', sea(900, 3400), id, rand, [[ox + 700, oz + 2600]]));
    out.push(unit('battleship', 'theirs', sea(1300, 3300), id, rand, [[ox + 1000, oz + 2600]]));
    out.push(unit('destroyer', 'theirs', sea(1000, 3700), id, rand, [[ox + 800, oz + 2800]]));
    out.push(unit('destroyer', 'theirs', sea(1250, 3800), id, rand, [[ox + 1000, oz + 2900]]));
    out.push(unit('sam_ship', 'theirs', sea(1050, 3250), id, rand, [[ox + 900, oz + 2700]]));
    const [lx, lz] = nearLand(ox + 900, oz + 2400);
    out.push(unit('flak', 'theirs', [lx, lz], id, rand));
    out.push(unit('sam', 'theirs', nearLand(ox + 950, oz + 2360), id, rand));
    return {
      id, name: 'Island battle', kind: 'sink', t: 0, nextWave: WAVE_EVERY, waves: 1, result: 'ongoing',
      wave: 'boats', goal: sea(0, 2600),
      target: theirCarrier, guard: ourCarrier,
      spawns: { ours: sea(-250, 1600), theirs: sea(1100, 3900) },
    };
  }

  // The desert convoy: six trucks, two armoured cars and two light tanks drive north to the town across
  // the dunes. SAM sites on the dunes cover the road; our tanks, an APC and flak come from the south to stop it.
  function desertBattle(o: { x: number; z: number }, id: number, rand: () => number, out: Target[]): Battle {
    const ox = o.x, oz = o.z;
    const dest: [number, number] = [ox - 150, oz + 1000];
    const route: [number, number][] = [dest];
    const cx = ox - 150, cz = oz - 1000;
    for (let i = 0; i < 6; i++) {
      out.push(unit('truck', 'theirs', [cx + (i % 3 - 1) * 14, cz - Math.floor(i / 3) * 18], id, rand, route));
    }
    out.push(unit('apc', 'theirs', [cx, cz - 40], id, rand, route));
    out.push(unit('tank_light', 'theirs', [cx - 30, cz - 70], id, rand, route));
    out.push(unit('tank_light', 'theirs', [cx + 30, cz - 70], id, rand, route));
    out.push(unit('sam', 'theirs', [ox - 420, oz + 200], id, rand));
    out.push(unit('sam', 'theirs', [ox + 380, oz + 520], id, rand));
    out.push(unit('flak', 'theirs', [ox + 120, oz + 160], id, rand));
    out.push(unit('tank_mbt', 'theirs', [ox - 150, oz + 260], id, rand));
    const sx = ox + 300, sz = oz - 1300;
    out.push(unit('tank_mbt', 'ours', [sx, sz], id, rand, [[ox + 60, oz - 300], [ox - 60, oz + 100]]));
    out.push(unit('tank_mbt', 'ours', [sx + 20, sz - 20], id, rand, [[ox + 60, oz - 300], [ox - 60, oz + 100]]));
    out.push(unit('tank_light', 'ours', [sx - 20, sz - 20], id, rand, [[ox + 40, oz - 300], [ox - 40, oz + 100]]));
    out.push(unit('apc', 'ours', [sx + 40, sz - 40], id, rand, [[ox + 60, oz - 300], [ox - 60, oz + 100]]));
    out.push(unit('tank_light', 'ours', [sx + 60, sz - 70], id, rand, [[ox + 60, oz - 300], [ox - 60, oz + 100]]));
    return {
      id, name: 'Desert convoy', kind: 'convoy', t: 0, nextWave: WAVE_EVERY, waves: 1, result: 'ongoing',
      convoySide: 'theirs', dest, wave: 'tanks', goal: [ox - 150, oz + 300],
      spawns: { ours: [sx, sz], theirs: [cx, cz] },
    };
  }

  // The mountain pass: a valley road between ridges. Their guns are on the slopes, and their tanks hold
  // the flag at the pass. Our tanks come up the valley from the south.
  function mountainBattle(o: { x: number; z: number }, id: number, rand: () => number, out: Target[]): Battle {
    const ox = o.x, oz = o.z;
    const fx = ox, fz = oz + 60;
    out.push(unit('tank_mbt', 'theirs', [ox - 60, oz + 260], id, rand));
    out.push(unit('tank_light', 'theirs', [ox - 16, oz + 92], id, rand));
    out.push(unit('bunker', 'theirs', [ox - 120, oz + 120], id, rand));
    out.push(unit('bunker', 'theirs', [ox + 120, oz + 120], id, rand));
    out.push(unit('flak', 'theirs', [ox - 300, oz + 200], id, rand));
    out.push(unit('sam', 'theirs', [ox + 300, oz + 200], id, rand));
    const flag: Target = { kind: 'flag', X: fx, Z: fz, alive: true, points: 0, hp: 1, cool: 0 };
    out.push(flag);
    const sx = ox, sz = oz - 700;
    out.push(unit('tank_mbt', 'ours', [sx - 40, sz], id, rand, [[fx - 30, fz - 20]]));
    out.push(unit('tank_mbt', 'ours', [sx + 40, sz], id, rand, [[fx + 30, fz - 20]]));
    out.push(unit('tank_light', 'ours', [sx, sz - 30], id, rand, [[fx, fz - 30]]));
    out.push(unit('tank_light', 'ours', [sx - 80, sz - 30], id, rand, [[fx - 40, fz - 30]]));
    out.push(unit('tank_light', 'ours', [sx + 80, sz - 30], id, rand, [[fx + 40, fz - 30]]));
    out.push(unit('apc', 'ours', [sx, sz - 60], id, rand, [[fx, fz - 40]]));
    return {
      id, name: 'Mountain pass', kind: 'flag', t: 0, nextWave: WAVE_EVERY, waves: 1, result: 'ongoing',
      wave: 'tanks', goal: [fx, fz],
      flag: { X: fx, Z: fz, r: 36, control: -FLAG_TAKE, holder: 'theirs' },
      spawns: { ours: [sx, sz], theirs: [ox, oz + 700] },
    };
  }

  // The river crossing: our force on the south bank drives over the two bridges to take the flag on the
  // north bank. Their bunkers, tanks and flak hold the far bank, and two riverboats patrol the water.
  function riverBattle(o: { x: number; z: number }, id: number, rand: () => number, out: Target[]): Battle {
    const ox = o.x, oz = o.z;
    const fx = ox, fz = oz + 960;
    out.push(unit('bunker', 'theirs', [ox - 120, oz + 1040], id, rand));
    out.push(unit('tank_mbt', 'theirs', [ox - 40, oz + 1000], id, rand));
    out.push(unit('tank_light', 'theirs', [ox + 15, oz + 975], id, rand));
    out.push(unit('flak', 'theirs', [ox + 200, oz + 1000], id, rand));
    out.push(unit('sam', 'theirs', [ox - 200, oz + 1080], id, rand));
    const patrol = (u: number): [number, number] => [ox + u, oz + riverV(u)];
    out.push(unit('riverboat', 'theirs', patrol(-200), id, rand, [patrol(-300), patrol(300)]));
    const flag: Target = { kind: 'flag', X: fx, Z: fz, alive: true, points: 0, hp: 1, cool: 0 };
    out.push(flag);
    const sz = oz - 300;
    out.push(unit('tank_mbt', 'ours', [ox + 150, sz], id, rand, [[ox + 150, oz + 400], [ox + 150, oz + 900], [fx, fz - 30]]));
    out.push(unit('tank_mbt', 'ours', [ox - 150, sz], id, rand, [[ox - 150, oz + 400], [ox - 150, oz + 900], [fx, fz - 30]]));
    out.push(unit('tank_light', 'ours', [ox, sz - 40], id, rand, [[ox + 150, oz + 400], [ox + 150, oz + 900], [fx, fz - 30]]));
    out.push(unit('apc', 'ours', [ox, sz - 80], id, rand, [[ox - 150, oz + 400], [ox - 150, oz + 900], [fx, fz - 30]]));
    return {
      id, name: 'River crossing', kind: 'flag', t: 0, nextWave: WAVE_EVERY, waves: 1, result: 'ongoing',
      wave: 'tanks', goal: [fx, fz],
      flag: { X: fx, Z: fz, r: 36, control: -FLAG_TAKE, holder: 'theirs' },
      spawns: { ours: [ox, sz], theirs: [ox, oz + 1500] },
    };
  }

  // The night raid: three transformers at the power station, with searchlights and flak round them and
  // two tanks on guard. Our tanks come up from the south. Destroy the three before the time runs out.
  function nightBattle(o: { x: number; z: number }, id: number, rand: () => number, out: Target[]): Battle {
    const ox = o.x, oz = o.z;
    const raid: Target[] = [];
    for (const [dx, dz] of [[-120, 650], [0, 700], [120, 650]]) {
      const t = unit('transformer', 'theirs', [ox + dx, oz + dz], id, rand);
      raid.push(t);
      out.push(t);
    }
    out.push(unit('searchlight', 'theirs', [ox - 300, oz + 450], id, rand));
    out.push(unit('flak', 'theirs', [ox - 200, oz + 760], id, rand));
    out.push(unit('tank_mbt', 'theirs', [ox - 60, oz + 820], id, rand));
    out.push(unit('tank_light', 'theirs', [ox + 60, oz + 820], id, rand));
    const sz = oz - 300;
    out.push(unit('tank_mbt', 'ours', [ox - 40, sz], id, rand, [[ox - 40, oz + 300], [ox - 60, oz + 560]]));
    out.push(unit('tank_mbt', 'ours', [ox + 40, sz], id, rand, [[ox + 40, oz + 300], [ox + 60, oz + 560]]));
    out.push(unit('apc', 'ours', [ox, sz - 40], id, rand, [[ox, oz + 300]]));
    out.push(unit('tank_light', 'ours', [ox + 20, sz - 70], id, rand, [[ox + 20, oz + 300]]));
    return {
      id, name: 'Night raid', kind: 'raid', t: 0, nextWave: WAVE_EVERY, waves: 1, result: 'ongoing',
      wave: 'tanks', goal: [ox, oz + 700], raid,
      spawns: { ours: [ox, sz], theirs: [ox, oz + 1500] },
    };
  }

  // The harbour escort: three merchant ships leave the quay for the open sea to the north, with two
  // destroyers. Their fast boats come out of the east to stop them. Keep one merchant through to the exit.
  function harbourBattle(o: { x: number; z: number }, id: number, rand: () => number, out: Target[]): Battle {
    const ox = o.x, oz = o.z;
    const exit: [number, number] = [ox + 260, oz + 1400];
    out.push(unit('merchant', 'ours', [ox + 260, oz - 800], id, rand, [exit]));
    out.push(unit('merchant', 'ours', [ox + 300, oz - 780], id, rand, [exit]));
    out.push(unit('merchant', 'ours', [ox + 240, oz - 760], id, rand, [exit]));
    out.push(unit('destroyer', 'ours', [ox + 340, oz - 700], id, rand, [[ox + 300, oz + 1300]]));
    out.push(unit('destroyer', 'ours', [ox + 220, oz - 660], id, rand, [[ox + 260, oz + 1300]]));
    out.push(unit('fastboat', 'theirs', [ox + 640, oz - 200], id, rand, [[ox + 330, oz + 250]]));
    out.push(unit('fastboat', 'theirs', [ox + 700, oz - 60], id, rand, [[ox + 330, oz + 250]]));
    out.push(unit('fastboat', 'theirs', [ox + 600, oz + 120], id, rand, [[ox + 330, oz + 250]]));
    out.push(unit('fastboat', 'theirs', [ox + 680, oz + 200], id, rand, [[ox + 330, oz + 250]]));
    return {
      id, name: 'Harbour escort', kind: 'convoy', t: 0, nextWave: WAVE_EVERY, waves: 1, result: 'ongoing',
      convoySide: 'ours', dest: exit, wave: 'boats', goal: [ox + 300, oz + 400],
      spawns: { ours: [ox + 300, oz - 700], theirs: [ox + 900, oz + 200] },
    };
  }

  // The fights of a theatre: one level's fight, or in the free-for-all, all of them on the map.
  const LAYOUTS: [Theatre, (o: { x: number; z: number }, id: number, rand: () => number, out: Target[]) => Battle][] = [
    ['city', cityBattle], ['island', islandBattle], ['desert', desertBattle], ['mountain', mountainBattle],
    ['river', riverBattle], ['night', nightBattle], ['harbour', harbourBattle],
  ];
  export function makeBattles(theatre: Theatre, rand: () => number): { targets: Target[]; battles: Battle[] } {
    const targets: Target[] = [], battles: Battle[] = [];
    if (theatre === 'free') {
      LAYOUTS.forEach(([th, make], i) => battles.push(make(ZONE_ORIGIN[th], i + 1, rand, targets)));
    } else {
      const found = LAYOUTS.find(([th]) => th === theatre);
      if (found) battles.push(found[1]({ x: 0, z: 0 }, 1, rand, targets));
    }
    return { targets, battles };
  }

  // A fresh wave for each side: tanks on the road, or boats at sea (a sink fight sends destroyers).
  function launchWave(b: Battle, targets: Target[], rand: () => number): void {
    const [gx, gz] = b.goal;
    if (b.wave === 'tanks') {
      const kinds: [string, number][] = [['tank_mbt', -14], ['tank_light', 14], ['apc', 0]];
      for (const [kind, lane] of kinds) {
        targets.push(unit(kind, 'ours', [b.spawns.ours[0] + lane, b.spawns.ours[1]], b.id, rand, [[gx + lane / 2, gz - 30]]));
        targets.push(unit(kind, 'theirs', [b.spawns.theirs[0] + lane, b.spawns.theirs[1]], b.id, rand, [[gx + lane / 2, gz + 70]]));
      }
    } else if (b.kind === 'sink') {
      targets.push(unit('destroyer', 'ours', [b.spawns.ours[0], b.spawns.ours[1] + 30], b.id, rand));
      targets.push(unit('destroyer', 'ours', [b.spawns.ours[0] + 40, b.spawns.ours[1]], b.id, rand));
      targets.push(unit('destroyer', 'theirs', [b.spawns.theirs[0], b.spawns.theirs[1] - 30], b.id, rand));
      targets.push(unit('destroyer', 'theirs', [b.spawns.theirs[0] + 40, b.spawns.theirs[1]], b.id, rand));
    } else {
      targets.push(unit('fastboat', 'ours', [b.spawns.ours[0], b.spawns.ours[1]], b.id, rand, [[gx, gz]]));
      targets.push(unit('fastboat', 'theirs', [b.spawns.theirs[0], b.spawns.theirs[1]], b.id, rand, [[gx, gz]]));
    }
  }

  // Move a unit toward a point at a speed (metres a second); returns the distance still to go.
  function moveTo(u: Target, X: number, Z: number, speed: number, dt: number): number {
    const dx = X - u.X, dz = Z - u.Z, d = Math.hypot(dx, dz);
    if (d < 1e-6) return 0;
    u.vH = Math.atan2(dx, dz);
    const step = speed * dt;
    if (d <= step) { u.X = X; u.Z = Z; return 0; }
    u.X += (dx / d) * step;
    u.Z += (dz / d) * step;
    return d - step;
  }

  // At sea a unit steers round land: it turns off its course by the least it needs to stay on the water.
  function seaStep(u: Target, X: number, Z: number, speed: number, dt: number): void {
    const base = Math.atan2(X - u.X, Z - u.Z);
    const step = speed * dt;
    for (const off of [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4, 1.9, -1.9, 2.5, -2.5]) {
      const h = base + off;
      if (isSea(u.X + Math.sin(h) * (step + 30), u.Z + Math.cos(h) * (step + 30))) {
        u.X += Math.sin(h) * step;
        u.Z += Math.cos(h) * step;
        u.vH = h;
        return;
      }
    }
  }

  // Advance a road or river unit along its route. A riverboat patrols: back to the first waypoint at the end.
  function advanceRoute(u: Target, dt: number): void {
    if (!u.route || u.ri === undefined) return;
    if (u.ri >= u.route.length && u.kind === 'riverboat') u.ri = 0;
    if (u.ri >= u.route.length) return;
    const [wx, wz] = u.route[u.ri];
    const speed = ROUTE_SPEED[u.kind] ?? DRIVES[u.kind] * ROAD_SPEED;
    if (moveTo(u, wx, wz, speed, dt) === 0) u.ri++;
  }

  // At sea along a route: steer round the land toward the next waypoint.
  function seaRoute(u: Target, dt: number): void {
    if (!u.route || u.ri === undefined || u.ri >= u.route.length) return;
    const [wx, wz] = u.route[u.ri];
    if (Math.hypot(wx - u.X, wz - u.Z) < 30) { u.ri++; return; }
    seaStep(u, wx, wz, ROUTE_SPEED[u.kind] ?? SEA_SPEED[u.kind] ?? 8, dt);
  }

  // Each side's goal at sea: their carrier (for ours) or our carrier (for theirs), while it lives.
  function seaGoal(b: Battle, u: Target): Target | undefined {
    if (b.kind !== 'sink') return undefined;
    const g = u.side === 'ours' ? b.target : b.guard;
    return g && g.alive ? g : undefined;
  }

  // An unarmed unit (a truck, a merchant ship) still drives or sails its route.
  function moveUnarmed(u: Target, dt: number): void {
    const mover = MOVERS[u.kind];
    if (mover === 'road' || mover === 'boat') advanceRoute(u, dt);
    else if (mover === 'sea') seaRoute(u, dt);
  }

  // Step one battle: flag control, each unit's firing, movement and state, the waves, and the result.
  export function stepBattle(b: Battle, targets: Target[], dt: number, host: BattleHost): void {
    if (b.result !== 'ongoing') return;
    b.t += dt;
    if (b.t >= b.nextWave) {
      b.nextWave += WAVE_EVERY;
      b.waves++;
      launchWave(b, targets, host.rand);
    }
    const mine = targets.filter(t => t.alive && t.side && t.bid === b.id);
    if (b.flag) {
      const f = b.flag;
      let ours = 0, theirs = 0;
      for (const u of mine) {
        if (u.bstate === 'rest' || Math.hypot(u.X - f.X, u.Z - f.Z) > f.r) continue;
        if (u.side === 'ours') ours++; else theirs++;
      }
      if (ours > 0 && theirs === 0) f.control = Math.min(FLAG_TAKE, f.control + dt);
      else if (theirs > 0 && ours === 0) f.control = Math.max(-FLAG_TAKE, f.control - dt);
      if (f.control >= FLAG_TAKE) f.holder = 'ours';
      else if (f.control <= -FLAG_TAKE) f.holder = 'theirs';
    }
    for (const u of mine) {
      if (!u.alive) continue;
      const gun = KINDS[u.kind].gun;
      if (!gun) { moveUnarmed(u, dt); continue; }
      u.cool = (u.cool ?? 0) - dt;
      if (u.bstate === 'rest') {
        u.stateT = (u.stateT ?? 0) - dt;
        if (u.stateT <= 0) { u.bstate = 'advance'; u.hp = Math.max(1, Math.ceil((u.maxHp ?? 1) / 2)); }
        continue;
      }
      if (u.bstate !== 'retreat' && RETREATS(u.kind) && u.hp <= (u.maxHp ?? 1) * RETREAT_AT) u.bstate = 'retreat';

      // The target: the one it is already on, or the nearest enemy in reach, or one a friend close by is on.
      const inReach = (e: Target) => e.alive && e.side !== u.side && e.bstate !== 'rest' && canHit(u, e, gun) && Math.hypot(e.X - u.X, e.Z - u.Z) <= gun.range;
      let tgt: Target | undefined = u.engage && inReach(u.engage) ? u.engage : undefined;
      if (!tgt) {
        let best = Infinity;
        for (const e of mine) if (inReach(e)) {
          const d = Math.hypot(e.X - u.X, e.Z - u.Z);
          if (d < best) { best = d; tgt = e; }
        }
      }
      if (!tgt) {
        for (const f of mine) {
          if (f === u || f.side !== u.side || !f.alive || !f.engage || !inReach(f.engage)) continue;
          if (Math.hypot(f.X - u.X, f.Z - u.Z) <= SUPPORT_RANGE) { tgt = f.engage; break; }
        }
      }
      u.engage = tgt;
      const mover = MOVERS[u.kind] ?? 'static';

      // Movement: back to the start when retreating; otherwise along the route, or toward the goal at sea.
      if (u.bstate === 'retreat') {
        const left = mover === 'sea' ? moveTo(u, u.start![0], u.start![1], SEA_SPEED[u.kind] || 8, dt)
          : moveTo(u, u.start![0], u.start![1], DRIVES[u.kind] * ROAD_SPEED, dt);
        if (left < 30) { u.bstate = 'rest'; u.stateT = REST_TIME; }
      } else if (mover === 'road' || mover === 'boat') {
        if (!tgt || Math.hypot(tgt.X - u.X, tgt.Z - u.Z) > gun.range * 0.8) advanceRoute(u, dt);
      } else if (mover === 'sea') {
        // Along its route first; once it has finished, it steers for its goal (the enemy carrier, in a sink).
        const onRoute = !!u.route && u.ri !== undefined && u.ri < u.route.length;
        if (!tgt || Math.hypot(tgt.X - u.X, tgt.Z - u.Z) > gun.range * 0.7) {
          if (onRoute) seaRoute(u, dt);
          else {
            const goal = seaGoal(b, u);
            const speed = SEA_SPEED[u.kind] ?? 0;
            if (goal && speed > 0) seaStep(u, goal.X, goal.Z, speed, dt);
          }
        }
      }

      // Fire. An enemy shoots the plane when the plane is in its reach and nearer than its target: the
      // plane draws the fire away from our units. Otherwise it fires at its target, or at the plane if
      // there is none in reach. Our units never fire at the plane. Anti-aircraft guns (flak, SAM) fire
      // only at the plane: they do not shoot at tanks or ships.
      const planeD = Math.hypot(host.plane.X - u.X, host.plane.Z - u.Z);
      const tgtD = tgt ? Math.hypot(tgt.X - u.X, tgt.Z - u.Z) : Infinity;
      if (gun.type === 'flak' || gun.type === 'sam' || u.kind === 'searchlight') {
        if (u.side === 'theirs' && planeD <= gun.range && u.cool <= 0 && host.fire(u, gun)) u.cool = gun.cool * (0.7 + host.rand() * 0.6);
      } else if (u.side === 'theirs' && planeD <= gun.range && planeD < tgtD) {
        if (u.cool <= 0 && host.fire(u, gun)) u.cool = gun.cool * (0.7 + host.rand() * 0.6);
      } else if (tgt) {
        if (mover !== 'road' || !u.route) u.vH = Math.atan2(tgt.X - u.X, tgt.Z - u.Z);
        if (u.cool <= 0 && tgtD <= gun.range) {
          u.cool = gun.cool * (0.7 + host.rand() * 0.6);
          if (host.rand() < HIT_CHANCE) host.hit(tgt, 1);
          else host.puff(tgt.X, tgt.Z);
        }
      } else if (u.side === 'theirs' && u.cool <= 0 && host.fire(u, gun)) {
        u.cool = gun.cool * (0.7 + host.rand() * 0.6);
      }
    }

    // The result: a flag held, a carrier sunk, a convoy stopped or through, the raid done, or the time run out.
    if (b.kind === 'convoy' && b.dest && b.convoySide) {
      const cv = targets.filter(t => t.bid === b.id && t.side === b.convoySide && CONVOY_KINDS.includes(t.kind));
      const [dx, dz] = b.dest;
      const theirs = b.convoySide === 'theirs';
      if (cv.some(t => t.alive && Math.hypot(t.X - dx, t.Z - dz) < 60)) decide(b, theirs ? 'lost' : 'won', host);
      else if (!cv.some(t => t.alive)) decide(b, theirs ? 'won' : 'lost', host);
      else if (b.t >= BATTLE_LIMIT) decide(b, 'lost', host);
    } else if (b.kind === 'raid') {
      if (b.raid && b.raid.every(t => !t.alive)) decide(b, 'won', host);
      else if (b.t >= BATTLE_LIMIT) decide(b, 'lost', host);
    } else if (b.flag) {
      if (b.flag.holder === 'ours') decide(b, 'won', host);
      else if (b.t >= BATTLE_LIMIT) decide(b, 'lost', host);
    } else if (b.target && !b.target.alive) decide(b, 'won', host);
    else if (b.guard && !b.guard.alive) decide(b, 'lost', host);
    else if (b.t >= BATTLE_LIMIT) decide(b, 'lost', host);
  }

  function decide(b: Battle, result: 'won' | 'lost', host: BattleHost): void {
    b.result = result;
    host.decided(b);
  }
}
