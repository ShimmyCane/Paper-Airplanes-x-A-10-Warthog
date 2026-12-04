namespace PA {
  // ---- Battles: two forces with an objective, support, retreat and waves ------------------
  // A theatre's fight is laid out once, from its seed (makeBattles). While it is undecided,
  // stepBattle moves the units along their routes or at sea, lets each unit fire at the nearest
  // enemy in reach, has nearby allies draw on the same target, pulls a badly hit unit back to rest,
  // and launches a fresh wave on each side every WAVE_EVERY seconds.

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

  const MOVERS: { [k: string]: 'road' | 'sea' | 'static' } = {
    tank_mbt: 'road', tank_light: 'road', apc: 'road',
    destroyer: 'sea', sam_ship: 'sea', battleship: 'sea', carrier: 'sea',
    bunker: 'static', flak: 'static', sam: 'static',
  };
  const SEA_SPEED: { [k: string]: number } = { destroyer: 11, sam_ship: 9, battleship: 7, carrier: 0 };
  const RETREATS = (k: string) => k === 'tank_mbt' || k === 'tank_light' || k === 'apc' || k === 'destroyer' || k === 'sam_ship';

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
    for (const dx of [-240, -120, 120, 240]) out.push(unit('bunker', 'theirs', [ox + dx, tz + 5], id, rand));
    for (const dx of [-60, 0, 60]) out.push(unit('tank_mbt', 'theirs', [ox + dx, tz + 40], id, rand));
    out.push(unit('flak', 'theirs', [ox - 140, tz + 60], id, rand));
    out.push(unit('sam', 'theirs', [ox + 140, tz + 60], id, rand));
    const flag: Target = { kind: 'flag', X: ox, Z: tz - 20, alive: true, points: 0, hp: 1, cool: 0 };
    out.push(flag);
    // Our start: out of the airbase, onto the boulevard. Ours drive up to the trench.
    const sx = ox - 60, sz = oz + 180;
    out.push(unit('tank_mbt', 'ours', [sx, sz], id, rand, [[ox - 14, tz - 40]]));
    out.push(unit('tank_mbt', 'ours', [sx - 14, sz - 20], id, rand, [[ox, tz - 40]]));
    out.push(unit('tank_light', 'ours', [sx + 14, sz - 20], id, rand, [[ox + 14, tz - 40]]));
    out.push(unit('apc', 'ours', [ox + 80, oz + 200], id, rand, [[ox + 28, tz - 40]]));
    out.push(unit('flak', 'ours', [ox + 80, oz + 230], id, rand));
    return {
      id, name: 'City base', kind: 'flag', t: 0, nextWave: WAVE_EVERY, waves: 1, result: 'ongoing',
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
      target: theirCarrier, guard: ourCarrier,
      spawns: { ours: sea(-250, 1600), theirs: sea(1100, 3900) },
    };
  }

  // The fights of a theatre: a city base, an island sea, or both, with the countryside in the free-for-all.
  export function makeBattles(theatre: Theatre, rand: () => number): { targets: Target[]; battles: Battle[] } {
    const targets: Target[] = [], battles: Battle[] = [];
    if (theatre === 'city') battles.push(cityBattle(CITY_ORIGIN, 1, rand, targets));
    if (theatre === 'island') battles.push(islandBattle({ x: 0, z: 0 }, 1, rand, targets));
    if (theatre === 'free') {
      battles.push(cityBattle(CITY_FREE, 1, rand, targets));
      battles.push(islandBattle(SEA_FREE, 2, rand, targets));
    }
    return { targets, battles };
  }

  // A fresh wave for each side: two tanks and an APC on the road, or two destroyers at sea.
  function launchWave(b: Battle, targets: Target[], rand: () => number): void {
    if (b.flag) {
      const f = b.flag;
      const kinds: [string, number][] = [['tank_mbt', -14], ['tank_light', 14], ['apc', 0]];
      for (const [kind, lane] of kinds) {
        targets.push(unit(kind, 'ours', [b.spawns.ours[0] + lane, b.spawns.ours[1]], b.id, rand, [[f.X + lane / 2, f.Z - 30]]));
        targets.push(unit(kind, 'theirs', [b.spawns.theirs[0] + lane, b.spawns.theirs[1]], b.id, rand, [[f.X + lane / 2, f.Z + 70]]));
      }
    } else {
      targets.push(unit('destroyer', 'ours', [b.spawns.ours[0], b.spawns.ours[1] + 30], b.id, rand));
      targets.push(unit('destroyer', 'ours', [b.spawns.ours[0] + 40, b.spawns.ours[1]], b.id, rand));
      targets.push(unit('destroyer', 'theirs', [b.spawns.theirs[0], b.spawns.theirs[1] - 30], b.id, rand));
      targets.push(unit('destroyer', 'theirs', [b.spawns.theirs[0] + 40, b.spawns.theirs[1]], b.id, rand));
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

  // Advance a road unit along its route; once at the last waypoint it holds.
  function advanceRoute(u: Target, dt: number): void {
    if (!u.route || u.ri === undefined || u.ri >= u.route.length) return;
    const [wx, wz] = u.route[u.ri];
    if (moveTo(u, wx, wz, DRIVES[u.kind] * ROAD_SPEED, dt) === 0) u.ri++;
  }

  // Each side's goal at sea: their carrier (for ours) or our carrier (for theirs), while it lives.
  function seaGoal(b: Battle, u: Target): Target | undefined {
    if (b.kind !== 'sink') return undefined;
    const g = u.side === 'ours' ? b.target : b.guard;
    return g && g.alive ? g : undefined;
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
      if (!gun) continue;
      u.cool = (u.cool ?? 0) - dt;
      if (u.bstate === 'rest') {
        u.stateT = (u.stateT ?? 0) - dt;
        if (u.stateT <= 0) { u.bstate = 'advance'; u.hp = Math.max(1, Math.ceil((u.maxHp ?? 1) / 2)); }
        continue;
      }
      if (u.bstate !== 'retreat' && RETREATS(u.kind) && u.hp <= (u.maxHp ?? 1) * RETREAT_AT) u.bstate = 'retreat';

      // The target: the one it is already on, or the nearest enemy in reach, or one a friend close by is on.
      const inReach = (e: Target) => e.alive && e.side !== u.side && e.bstate !== 'rest' && Math.hypot(e.X - u.X, e.Z - u.Z) <= gun.range;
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
      } else if (mover === 'road') {
        if (!tgt || Math.hypot(tgt.X - u.X, tgt.Z - u.Z) > gun.range * 0.8) advanceRoute(u, dt);
      } else if (mover === 'sea') {
        const goal = seaGoal(b, u);
        const speed = SEA_SPEED[u.kind] ?? 0;
        if (goal && speed > 0 && (!tgt || Math.hypot(tgt.X - u.X, tgt.Z - u.Z) > gun.range * 0.7)) seaStep(u, goal.X, goal.Z, speed, dt);
      }

      // Fire: at the target if there is one, otherwise at the plane when it is in reach.
      if (tgt) {
        if (mover !== 'road' || !u.route) u.vH = Math.atan2(tgt.X - u.X, tgt.Z - u.Z);
        if (u.cool <= 0 && Math.hypot(tgt.X - u.X, tgt.Z - u.Z) <= gun.range) {
          u.cool = gun.cool * (0.7 + host.rand() * 0.6);
          if (host.rand() < HIT_CHANCE) host.hit(tgt, 1);
          else host.puff(tgt.X, tgt.Z);
        }
      } else if (u.cool <= 0 && host.fire(u, gun)) {
        u.cool = gun.cool * (0.7 + host.rand() * 0.6);
      }
    }

    // The result: a flag held, a carrier sunk, or the time run out.
    if (b.flag) {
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
