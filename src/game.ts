// Game state and rules. Two modes: "normal" (limited ammo and missiles, three hits and the
// plane is down, mission objectives restock it) and "felix" (easy: never goes down, unlimited
// supplies). Targeting takes a moment to lock. Enemy fighters fire homing missiles; a tag
// warns of them, and a tight turn or chaff can break them off.
namespace PA {
  export type Phase = 'flying' | 'crashed' | 'landed';
  export type SoundName = 'gun' | 'boom' | 'thud' | 'chime' | 'land' | 'crash' | 'warn' | 'beep' | 'chaff' | 'lock';
  export type Control = 'drag' | 'stick';
  export type View = 'chase' | 'top' | 'cockpit';
  export type Difficulty = 'normal' | 'felix';

  export interface Settings {
    mode: Mode;
    control: Control;
    pullBack: number;     // 1 = pull the stick back (down) to climb, as in a real plane; 0 = push up to climb
    view: View;
    difficulty: Difficulty;
    sound: number;
    volMusic: number;     // 0-100
    volGun: number;
    volTurn: number;
    volWarn: number;
    forces: number;
    flightHelp: number;   // 1 = the flight helper: the plane levels itself, never stalls, and keeps its speed
    safeFlight: number;   // 1 = a floor above the ground: the plane levels out and pulls up
    invincible: number;   // 1 = hits do no harm (the damage still shows)
    graphics: number;     // graphics level 1-5 (bare minimum to high-end): how finely the ground and sky are painted, and whether they are flat
    autoReload: number;   // 1 = missiles come back over time
    enemyWave: number;    // enemy fighter density: 0 none, 1 half, 2 full (0-6 on the slider)
    allies: number;       // allied fighters that fly around (0-4)
    droneKind?: DroneKind;   // drone flight: which drone
    stickMode?: StickMode;   // drone flight: which transmitter layout (Mode 2, 1 or 3)
    ringSize: number;     // the Rings mission: 0 small, 1 normal, 2 big (RING_SIZES in world.ts)
    ringHeight: number;   // the Rings mission: 0 low (70–110 m up), 1 high (260–310 m up)
    showErrors: number;
  }

  // The drone race: two laps of the gates, against three rival racers.
  export interface Race {
    laps: number;
    lap: number;          // 1, 2 …
    next: number;         // the next gate to fly through
    time: number;         // seconds since the start (crashes add a penalty)
    countdown: number;    // seconds before the start
    crashes: number;
    place: number;        // 1 = first, counting rivals ahead
    finished: boolean;
    results: { name: string; time: number }[];   // finishers in order, the player included
  }

  export interface Rival {
    t: Target;            // drawn as a target (kind rival1-3), never shot at
    name: string;
    vmax: number;         // its top pace, m/s
    v: number;
    dir: [number, number, number];
    lap: number;
    next: number;
    done: boolean;
    vary: number;         // 0-1: how far this racer is off its pace right now (jet race)
    varyT: number;        // seconds until the next change in pace
  }

  const RACE_VARY = 0.15;          // a jet racer's pace drops by up to this share, now and then
  const RACE_SKILL = [0.5, 0.9];   // a jet racer's pace: this range of the optimum speed
  const RACE_NAMES = ['Swift', 'Comet', 'Ace', 'Bolt'];   // two friends, then two allied planes

  const DRONE_LAPS = 2;
  const DRONE_CRASH_PENALTY = 3;
  const RIVALS = [
    { name: 'Swift', kind: 'rival1', pace: 0.88 },
    { name: 'Comet', kind: 'rival2', pace: 0.97 },
    { name: 'Pixel', kind: 'rival3', pace: 1.06 },
  ];

  export interface Held {
    fire: boolean;
    boost: boolean;
    missile: boolean;
  }

  export interface Axes {
    yaw: number;      // the stick sideways: -1 left … +1 right
    pitch: number;    // -1 dive … +1 climb
    rudder?: number;  // the pedals: -1 left … +1 right
  }

  // A homing missile. The player's ones home on a target; an enemy's on the plane (or a chaff decoy).
  export interface Missile {
    X: number;
    Z: number;
    h: number;
    vX: number;
    vY: number;
    vZ: number;
    life: number;
    target: Target | null;   // the player's: a ground or air target
    enemy?: boolean;         // the enemy's: aims at the plane or a decoy
    src?: Target;            // who launched it (a SAM site or a fighter): the red arrow points there
    broken?: boolean;        // the lock was broken: it flies on and dies
  }

  export interface Shot {
    X: number;
    Z: number;
    h: number;
    vX: number;
    vY: number;
    vZ: number;
    life: number;
    warn?: boolean;
    friendly?: boolean;   // an ally's bullet: it only hits enemies
    dmg?: number;         // hull damage if it hits the plane (default: a third)
    r?: number;           // how close counts as a hit, metres (flak bursts near the plane)
    flak?: boolean;       // a flak round: it bursts by its fuse, and the burst dazzles the pilot
  }

  const WRECK_LIFE = 50;     // seconds a wreck burns and smokes

  export interface Puff {
    X: number;
    Z: number;
    h: number;
    vX: number;
    vY: number;
    vZ: number;
    life: number;
    max: number;
    color: string;
    size: number;          // metres
    kind?: 'fire' | 'smoke' | 'spark' | 'dust';
  }

  // A mark where the plane was hit: x and y in plane units (x across, y up from the centre).
  export interface Mark {
    x: number;
    y: number;
    age: number;
  }

  // Chaff: a decoy that draws missiles away from the plane for a few seconds.
  export interface Decoy {
    X: number;
    Z: number;
    h: number;
    vX: number;
    vY: number;
    vZ: number;
    life: number;
  }

  export interface Aim {
    yaw: number;
    pitch: number;
    mode: 'straight' | 'ground' | 'air';
    dir: [number, number, number];   // the unit direction the gun fires in
  }

  // The player's lock: the target and how far the lock has got (0 to 1).
  export interface Lock {
    target: Target | null;
    progress: number;
  }

  export const MISSILE_MAX = 6;
  export const AMMO_MAX = 240;
  export const CHAFF_MAX = 4;
  export const HITS_TO_DOWN = 3;         // normal mode: three hits and the plane is down
  const HIT_DAMAGE = 100 / HITS_TO_DOWN; // a heavy hit takes a third of the hull
  const MISSILE_DAMAGE = 45;             // a SAM or a fighter's missile: the most dangerous
  const AMMO_RECHARGE = 4;               // rounds per second, always coming back
  const RESUPPLY_COOL = 45;              // seconds between reloads from ⚙️
  const SHOT_SPEED = 260;
  const CRUISE_THROTTLE = 0.4;    // the default lever: about 250 knots level, at the cruise altitude below
  const CRUISE_ALT = 300;         // metres above the ground (about 1000 feet), the jet starts and resumes here
  const BULLET_LIFE = 1.6;
  const SHELL_LIFE = 4;
  const BLINK_SECONDS = 1.2;
  const MISSILE_COOL = 1;
  const MISSILE_RELOAD = 3;
  const MISSILE_SPEED = 180;
  const MISSILE_TURN = 2.2;
  const MISSILE_RANGE = 900;
  const MISSILE_CONE = 0.45;
  const LOCK_TIME = 1.2;                 // seconds of steady aim before a missile locks
  const ENEMY_MISSILE_SPEED = 170;
  const ENEMY_MISSILE_TURN = 2.5;
  const ENEMY_MISSILE_RANGE = 1000;
  const ENEMY_MISSILE_COOL = 7;
  const BREAK_TURN = 0.6;                // a yaw this hard, held this long, breaks the enemy's lock
  const BREAK_LOAD = 2.5;                // or this many g, in a bank
  const BREAK_TIME = 0.6;
  const TAG_ARROW_DELAY = 0.5;           // seconds the red arrow to the launcher lags behind
  const CHAFF_LIFE = 4;
  const CHAFF_DECOY_RANGE = 320;
  const FLOOR = 30;
  const FLOOR_MIN = 8;
  const PATH_CLEAR = 18;                 // metres the path ahead must stay above the ground
  const LOOK_AHEAD = 3;                  // seconds of path checked in level flight (hills)
  const PULL_OUT = 34;                   // m/s²: the pull the floor counts on (about 3.5 g)
  const AIR_RANGE = 900;
  const GROUND_RANGE = 700;
  const FIGHTER_SPEED = 120;
  const FIGHTER_TURN = 0.7;
  const FIGHTER_FIRE_RANGE = 380;
  const SHELL_WARN_RANGE = 300;
  const FRIEND_RESPAWN = 40;
  const ATTACK_RANGE = 700;      // a fighter starts its attack run inside this distance
  const BREAK_RANGE = 180;       // and breaks off this close, or after BREAK_AFTER seconds
  const BREAK_AFTER = 3;
  const BREAK_FOR = 3.5;         // it flies straight away this long, then comes back
  const ALLY_GUN_RANGE = 700;    // allies shoot at enemy fighters inside this range
  const ALLY_COOL = 0.35;
  const FLAK_FUSE = 18;          // metres: a flak round bursts this close to the plane
  const SHAKE_PER_DAMAGE = 1 / 40; // screen shake per point of hull damage (a missile shakes hard)
  const SHAKE_DECAY = 1.5;       // shake lost per second
  const DAZZLE_DECAY = 0.25;     // share of the pilot's vision lost to smoke that clears per second
  const BASE_SPACING = 2000;     // a defended base every this many metres along the route
  const KEEP_AHEAD = 6;

  export class Game {
    phase: Phase = 'flying';
    paused = false;
    plane!: Aircraft;
    mission!: Mission;
    seed = 1;
    score = 0;
    kills = 0;
    hull = 100;
    hits = 0;
    hoopsPassed = 0;
    time = 0;
    fireCool = 0;
    blink = 0;
    ammo = AMMO_MAX;
    missileStock = MISSILE_MAX;
    missileCool = 0;
    reloadTimer = 0;
    chaff = CHAFF_MAX;
    resupplyCool = 0;
    waveTimer = 0;
    nextBaseZ = BASE_SPACING;
    enemyMissileCool = 0;
    allyTimers: number[] = [];
    aim: Aim = { yaw: 0, pitch: 0, mode: 'straight', dir: [0, 0, 1] };
    lock: Lock = { target: null, progress: 0 };
    tagged = false;            // an enemy missile is after the plane
    tagDist = 0;              // its distance, metres
    tagSource: Target | null = null;   // who launched it: a SAM site or a fighter
    tagArrow: number | null = null;    // bearing to the launcher (0 ahead, + right), shown half a second late
    tagSrcDist = 0;
    private tagHistory: { t: number; b: number; d: number }[] = [];
    breakTimer = 0;
    beepTimer = 0;
    objectiveGoal = 0;
    objectiveDone = 0;
    objectiveKind: MissionSpec['goal'] = 'ground';
    missionSpec: MissionSpec = MISSIONS[0];   // the mission in progress
    missionNumber = 1;
    resupplied = 0;            // seconds left of the "resupplied" banner
    missionCard = 0;           // seconds left of the mission pop-up card
    floorActive = false;
    shots: Shot[] = [];
    shells: Shot[] = [];
    missiles: Missile[] = [];
    decoys: Decoy[] = [];
    puffs: Puff[] = [];
    wrecks: { X: number; Z: number; size: number; age: number }[] = [];   // burning remains
    bases: { X: number; Z: number }[] = [];                                 // where each base's flag stands
    marks: Mark[] = [];
    shake = 0;                 // 0-1: how hard the screen is shaking (damage)
    dazzle = 0;                // 0-1: how much the flak smoke hides the view
    warned = false;
    held: Held = { fire: false, boost: false, missile: false };
    axes: Axes = { yaw: 0, pitch: 0 };
    throttleSet = CRUISE_THROTTLE;   // the throttle lever, used when the flight helper is off
    clock = START_HOUR;              // the solar clock, hours from midnight: each mission starts at its own time
    weather: Weather = 'clear';      // this flight's weather (light.ts WEATHER)
    climate = 'temperate';           // this map's climate (light.ts CLIMATES)
    wind: [number, number] = [WIND.X, WIND.Z];   // this map's wind, metres per second
    flashT = 0;                      // seconds of lightning flash left
    private thunderIn = 8;           // seconds until the next strike
    private boomIn = 0;              // seconds until its thunder is heard
    pads: Pads = { lx: 0, ly: 0, rx: 0, ry: 0 };   // drone flight: the two sticks
    race: Race | null = null;
    rivals: Rival[] = [];
    onSound: (name: SoundName) => void = () => {};
    private rand = random(1);
    private battleEnd: number | null = null;   // counts down after a battle result, then the level ends

    constructor(public settings: Settings) {
      this.newFlight(Math.floor(Math.random() * 100000));
    }

    get felix(): boolean {
      return this.settings.difficulty === 'felix';
    }

    // A new flight or mission: new targets, full health; supplies are kept (or refilled).
    newFlight(seed: number, keepScore = false, refill = true): void {
      const score = this.score, kills = this.kills;
      const ammo = this.ammo, missiles = this.missileStock, chaff = this.chaff;
      this.seed = seed;
      this.missionSpec = missionFor(this.missionNumber);
      this.clock = this.missionSpec.sunStart;
      this.weather = weatherFor(seed);
      this.climate = climateFor(seed);
      this.wind = windFor(seed);
      const rings = { size: RING_SIZES[this.settings.ringSize] ?? 1, high: this.settings.ringHeight !== 0 };
      // The map: the level's theatre (jet only; gliders and drones fly the countryside).
      setTheatre(this.settings.mode === 'jet' ? (this.missionSpec.theatre ?? 'country') : 'country');
      this.battleEnd = null;
      this.mission = makeMission(this.settings.mode, seed, this.missionSpec, rings);
      this.rand = random(seed + 7);
      this.plane = this.settings.mode === 'drone' ? new Drone(this.settings.droneKind || 'camera') : new Aircraft(this.settings.mode === 'jet');
      this.race = null;
      this.rivals = [];
      if (this.settings.mode === 'drone') {
        this.startRace();
      } else if (this.settings.mode === 'glider') {
        this.plane.start(0, 0, 90, 40, 0.08, 0, 0);
      } else if (this.missionSpec.start === 'return') {
        // Already flying home, a little way north of the field.
        this.plane.start(0, 900, groundAt(0, 900) + CRUISE_ALT, 130, 0, 0, CRUISE_THROTTLE);
      } else {
        this.plane.start(0, 0, groundAt(0, 0) + CRUISE_ALT, 130, 0, 0, CRUISE_THROTTLE);
      }
      this.phase = 'flying';
      if (this.missionSpec.goal === 'race') this.startJetRace();
      this.score = keepScore ? score : 0;
      this.kills = keepScore ? kills : 0;
      this.hull = this.missionSpec.start === 'return' && this.settings.mode === 'jet' ? 60 : 100;
      this.hits = 0;
      this.hoopsPassed = 0;
      this.time = 0;
      this.fireCool = 0;
      this.blink = 0;
      this.ammo = refill || this.felix ? AMMO_MAX : ammo;
      this.missileStock = refill || this.felix ? MISSILE_MAX : missiles;
      this.chaff = refill || this.felix ? CHAFF_MAX : chaff;
      this.missileCool = 0;
      this.reloadTimer = 0;
      this.waveTimer = this.missionSpec.firstWave;
      this.wrecks = [];
      this.bases = [];
      this.nextBaseZ = BASE_SPACING;
      this.enemyMissileCool = 6;
      this.allyTimers = [];
      this.lock = { target: null, progress: 0 };
      this.tagged = false;
      this.breakTimer = 0;
      this.objectiveGoal = this.missionSpec.count;
      this.objectiveKind = this.missionSpec.goal;
      this.objectiveDone = 0;
      this.missionCard = this.settings.mode === 'jet' ? 5 : 0;
      // Training and the race use their own planes; the allies are for the fights.
      for (let i = 0; i < (this.isTraining() ? 0 : this.settings.allies); i++) {
        this.mission.targets.push(spawnAir(this.rand, 0, 0, false));
      }
      if (this.missionSpec.start === 'return' && this.settings.mode === 'jet') {
        // The fighters that catch the plane on its way home come in from behind.
        for (let i = 0; i < this.missionSpec.wave; i++) {
          const t = spawnAir(this.rand, this.plane.X, this.plane.Z, true);
          t.X = 2 * this.plane.X - t.X;
          t.Z = 2 * this.plane.Z - t.Z;
          this.mission.targets.push(t);
        }
      }
      this.shots = [];
      this.shells = [];
      this.missiles = [];
      this.decoys = [];
      this.puffs = [];
      this.marks = [];
      this.shake = 0;
      this.dazzle = 0;
    }

    // A reload from ⚙️ (normal mode only): the gun and missiles come back, with a cooldown.
    reloadFromSettings(): boolean {
      if (this.felix || this.resupplyCool > 0) return false;
      this.ammo = AMMO_MAX;
      this.missileStock = Math.min(MISSILE_MAX, this.missileStock + 2);
      this.resupplyCool = RESUPPLY_COOL;
      this.onSound('chime');
      return true;
    }

    fireChaff(): void {
      if (this.phase !== 'flying' || this.settings.mode !== 'jet') return;
      if (!this.felix && this.chaff < 1) return;
      if (!this.felix) this.chaff--;
      const p = this.plane;
      for (let i = 0; i < 2; i++) {
        this.decoys.push({
          X: p.X - Math.sin(p.yaw) * 6 + (i ? 3 : -3), Z: p.Z - Math.cos(p.yaw) * 6, h: p.h,
          vX: p.vx * Math.sin(p.yaw) * 0.5, vY: -3, vZ: p.vx * Math.cos(p.yaw) * 0.5, life: CHAFF_LIFE,
        });
      }
      for (let i = 0; i < 12; i++) this.puffs.push(sparkle(this.rand, p.X, p.h, p.Z));
      this.onSound('chaff');
    }

    get light(): Light {
      return lightAt(this.clock);
    }

    update(dtIn: number): void {
      if (this.paused) return;
      const dt = Math.min(dtIn, 1 / 30);
      this.clock = wrapHours(this.clock + dt / 3600);   // real time: an hour is an hour
      this.updateWeather(dt);
      this.updatePuffs(dt);
      this.burnWrecks(dt);
      this.updateMarks(dt);
      this.blink = Math.max(0, this.blink - dt);
      this.resupplied = Math.max(0, this.resupplied - dt);
      this.missionCard = Math.max(0, this.missionCard - dt);
      this.resupplyCool = Math.max(0, this.resupplyCool - dt);
      this.shake = Math.max(0, this.shake - dt * SHAKE_DECAY);
      this.dazzle = Math.max(0, this.dazzle - dt * DAZZLE_DECAY);

      if (this.phase === 'crashed') {
        // A battle goes on: the plane is repaired and flies back up from the airbase into the same fight.
        // Any other mission is a full reset: the plane is restocked and the mission starts again.
        if (this.blink > 0) return;
        if (this.missionSpec.goal === 'battle') this.backIntoBattle();
        else this.newFlight(this.seed + 1, true, true);
        return;
      }
      if (this.phase !== 'flying') return;

      if (this.settings.mode === 'drone') {
        this.updateDrone(dt);
        return;
      }
      this.time += dt;
      const jet = this.settings.mode === 'jet';
      const pilot: Pilot = {
        pitch: clamp(this.axes.pitch),
        yaw: clamp(this.axes.yaw),
        throttle: jet ? (this.held.boost ? 1 : this.throttleSet) : 0,
        rudder: jet ? clamp(this.axes.rudder ?? 0) : 0,
      };
      this.plane.assist = this.settings.flightHelp === 1;
      this.floorActive = false;
      if (jet && this.settings.safeFlight === 1) this.applyFloor(pilot);

      const touched = this.plane.step(dt, pilot, groundAt);
      if (touched) {
        if (!jet) {
          this.phase = 'landed';
          this.onSound('land');
          return;
        }
        if (this.settings.invincible === 1 || this.felix) {
          this.plane.h = groundAt(this.plane.X, this.plane.Z) + 4;
          this.plane.vy = Math.max(this.plane.vy, 6);
        } else {
          this.crash();
          return;
        }
      }

      if (jet) {
        this.updateReload(dt);
        this.updateWaves(dt);
        this.updateAir(dt);
        this.updateGuns(dt);
        this.updateLock(dt);
        this.updateMissiles(dt);
        this.updateEnemyMissiles(dt);
        this.updateDecoys(dt);
        this.updateShots(dt);
        this.updateShells(dt);
        this.updateGunners(dt);
        this.updateBattles(dt);
        this.updateTag(dt);
        if (this.race) {
          this.race.time += dt;
          this.checkGate();
          this.updateRivals(dt);
          this.updatePlace();
        } else {
          this.checkTraining();
        }
        this.updateObjective();
        this.updateBattleEnd(dt);
        this.keepTargets();
        this.emitDust();
        if (this.hull <= 0 && !this.felix && this.settings.invincible !== 1) this.crash();
      } else {
        this.checkRings();
      }
    }

    // ---- Drone race ------------------------------------------------------------

    get drone(): Drone {
      return this.plane as Drone;
    }

    // Where a racer starts: on the ground behind gate 0, facing it. Rivals line up beside.
    private startPad(i: number): [number, number, number] {
      const g0 = this.mission.hoops[0];
      const yaw = g0.yaw ?? 0;
      const back = 30, side = (i - 1.5) * 3;
      const X = g0.X - Math.sin(yaw) * back + Math.cos(yaw) * side;
      const Z = g0.Z - Math.cos(yaw) * back - Math.sin(yaw) * side;
      return [X, Z, yaw];
    }

    private startRace(): void {
      const [X, Z, yaw] = this.startPad(0);
      this.drone.place(X, Z, groundAt(X, Z), yaw);
      this.race = { laps: DRONE_LAPS, lap: 1, next: 0, time: 0, countdown: 3, crashes: 0, place: RIVALS.length + 1, finished: false, results: [] };
      const pace = this.drone.spec.raceSpeed;
      RIVALS.forEach((r, i) => {
        const [rx, rz, ry] = this.startPad(i + 1);
        const t: Target = { kind: r.kind, X: rx, Z: rz, h: groundAt(rx, rz) + 0.15, alive: true, points: 0, hp: 1, cool: 0, vH: ry };
        this.mission.targets.push(t);
        this.rivals.push({ t, name: r.name, vmax: pace * r.pace, v: 0, dir: [Math.sin(ry), 0, Math.cos(ry)], lap: 1, next: 0, done: false, vary: 0, varyT: Infinity });
      });
    }

    private updateDrone(dt: number): void {
      const race = this.race!;
      const d = this.drone;
      const sp = d.spec;
      const raw = sticksFrom(this.pads, this.settings.stickMode || 'mode2');
      if (race.countdown > 0) {
        race.countdown -= dt;
        if (race.countdown <= 0) this.onSound('chime');
        return;
      }
      this.time += dt;
      race.time += dt;
      d.sticks = {
        // The racer's throttle is a position (bottom = off); the others spring to the middle.
        throttle: sp.assist === 'none' ? (raw.thr + 1) / 2 : raw.thr,
        yaw: raw.yaw, pitch: raw.pitch, roll: raw.roll,
      };
      if (d.step(dt, { pitch: 0, yaw: 0, throttle: 0 }, groundAt)) {
        // A crash: back over the last gate passed, with a time penalty.
        race.crashes++;
        race.time += DRONE_CRASH_PENALTY;
        this.explode(d.X, d.h, d.Z, 6);
        this.onSound('thud');
        const hs = this.mission.hoops;
        const last = hs[(race.next + hs.length - 1) % hs.length];
        if (race.next === 0 && race.lap === 1) {
          const [X, Z, yaw] = this.startPad(0);
          d.place(X, Z, groundAt(X, Z), yaw);
        } else {
          d.place(last.X, last.Z, last.h, last.yaw ?? d.yaw);
        }
      }
      this.checkGate();
      this.updateRivals(dt);
      this.updatePlace();
    }

    // Gates count only in order. The next one is lit; a lap is all of them.
    private checkGate(): void {
      const race = this.race!;
      if (race.finished) return;
      const hs = this.mission.hoops;
      const gate = hs[race.next];
      const p = this.plane;
      if (Math.hypot(p.X - gate.X, p.h - gate.h, p.Z - gate.Z) > gate.r) return;
      gate.passed = true;
      this.hoopsPassed++;
      this.onSound('chime');
      race.next++;
      if (race.next >= hs.length) {
        race.next = 0;
        race.lap++;
        for (const h of hs) h.passed = false;
        if (race.lap > race.laps) {
          race.finished = true;
          race.results.push({ name: 'You', time: race.time });
          race.place = race.results.length;
          this.phase = 'landed';
        }
      }
    }

    // Rivals fly the gates in order: they aim between the next gate and the one after,
    // speed up on the straights and slow for the bends.
    private updateRivals(dt: number): void {
      const hs = this.mission.hoops;
      const race = this.race!;
      for (const r of this.rivals) {
        if (r.done) {
          r.v = Math.max(0, r.v - 6 * dt);
        }
        const a = hs[r.next], b = hs[(r.next + 1) % hs.length];
        const t = r.t;
        const da = Math.hypot(a.X - t.X, a.h - (t.h ?? 0), a.Z - t.Z);
        const k = Math.max(0, Math.min(1, 1 - da / 12)) * 0.25;
        const ax = a.X + (b.X - a.X) * k, ah = a.h + (b.h - a.h) * k, az = a.Z + (b.Z - a.Z) * k;
        let dx = ax - t.X, dy = ah - (t.h ?? 0), dz = az - t.Z;
        const dl = Math.hypot(dx, dy, dz) || 1;
        dx /= dl; dy /= dl; dz /= dl;
        const bend = r.dir[0] * dx + r.dir[1] * dy + r.dir[2] * dz;
        r.varyT -= dt;
        if (r.varyT <= 0) {
          r.vary = this.rand();
          r.varyT = 1.5 + this.rand() * 2;
        }
        const want = r.done ? 0 : r.vmax * (1 - RACE_VARY * r.vary) * (0.55 + 0.45 * Math.max(0, bend));
        r.v += Math.max(-8 * dt, Math.min(5 * dt, want - r.v));
        const turn = Math.min(1, 3.5 * dt);
        r.dir = [r.dir[0] + (dx - r.dir[0]) * turn, r.dir[1] + (dy - r.dir[1]) * turn, r.dir[2] + (dz - r.dir[2]) * turn];
        const n = Math.hypot(r.dir[0], r.dir[1], r.dir[2]) || 1;
        r.dir = [r.dir[0] / n, r.dir[1] / n, r.dir[2] / n];
        t.X += r.dir[0] * r.v * dt;
        t.Z += r.dir[2] * r.v * dt;
        t.h = Math.max(groundAt(t.X, t.Z) + 0.15, (t.h ?? 0) + r.dir[1] * r.v * dt);
        t.vH = Math.atan2(r.dir[0], r.dir[2]);
        // Through the gate: across its plane, near the middle.
        const gy = a.yaw ?? 0;
        const along = (t.X - a.X) * Math.sin(gy) + (t.Z - a.Z) * Math.cos(gy);
        if (!r.done && (da < a.r || (along > 0 && da < a.r * 2.2))) {
          r.next++;
          if (r.next >= hs.length) {
            r.next = 0;
            r.lap++;
            if (r.lap > race.laps) {
              r.done = true;
              race.results.push({ name: r.name, time: race.time });
            }
          }
        }
      }
    }

    // The place: how many racers are further round the course.
    private updatePlace(): void {
      const race = this.race!;
      if (race.finished) return;
      const hs = this.mission.hoops;
      const progress = (lap: number, next: number, X: number, h: number, Z: number) => {
        const g = hs[next];
        return (lap - 1) * hs.length + next - Math.min(0.99, Math.hypot(g.X - X, g.h - h, g.Z - Z) / 200);
      };
      const me = progress(race.lap, race.next, this.plane.X, this.plane.h, this.plane.Z);
      let ahead = 0;
      for (const r of this.rivals) {
        if (r.done || progress(r.lap, r.next, r.t.X, r.t.h ?? 0, r.t.Z) > me) ahead++;
      }
      race.place = ahead + 1;
    }

    // A show roll (the BARREL ROLL and TUMBLE buttons): it goes the way the stick leans, or right.
    trick(kind: TrickKind): void {
      if (this.phase === 'flying' && !this.paused && this.settings.mode === 'jet') this.plane.startTrick(kind, this.axes.yaw);
    }

    private applyFloor(pilot: Pilot): void {
      const p = this.plane;
      const agl = p.h - groundAt(p.X, p.Z);
      let strength = agl < FLOOR && p.vy < 0 ? 0.35 + 0.65 * Math.min(1, (FLOOR - agl) / (FLOOR - FLOOR_MIN)) : 0;
      // Look along the flight path, as far ahead as the pull-out takes: a dive needs an early start,
      // and so does a hill in the way.
      const steep = Math.max(0, -Math.atan2(p.vy, Math.max(1, p.vx)));
      const look = Math.max(LOOK_AHEAD, 1 + steep * p.speed / PULL_OUT);
      const sinY = Math.sin(p.yaw), cosY = Math.cos(p.yaw);
      for (let i = 1; i <= 5; i++) {
        const t = (look * i) / 5;
        const clear = p.h + p.vy * t - groundAt(p.X + p.vx * sinY * t, p.Z + p.vx * cosY * t);
        if (clear < PATH_CLEAR) strength = Math.max(strength, Math.min(1, 0.4 + (PATH_CLEAR - clear) / 40));
      }
      if (strength <= 0) return;
      this.floorActive = true;
      // Wings level first, then up: a pull in a steep bank only turns.
      p.assist = true;
      pilot.yaw *= 1 - strength;
      pilot.rudder = 0;
      pilot.pitch = Math.max(pilot.pitch, strength);
      if (agl < FLOOR_MIN) p.vy = Math.max(p.vy, 0);
    }

    // Downed (normal mode): the plane blinks once, then carries on with full health.
    private crash(): void {
      this.phase = 'crashed';
      this.hull = 0;
      this.blink = BLINK_SECONDS;
      this.shake = 1;
      this.explode(this.plane.X, this.plane.h, this.plane.Z, 26);
      this.onSound('crash');
    }

    // A hit: the damage shows as a mark on the wing; in normal mode it takes a third of the hull.
    private takeHit(dmg = HIT_DAMAGE): void {
      this.marks.push({ x: (this.rand() < 0.5 ? -1 : 1) * (5 + this.rand() * 6), y: -1 + this.rand() * 2, age: 0 });
      if (this.marks.length > 12) this.marks.shift();
      this.hits++;
      this.shake = Math.min(1, this.shake + dmg * SHAKE_PER_DAMAGE);   // the harder the hit, the harder the screen shakes
      if (this.settings.invincible !== 1 && !this.felix) {
        this.hull = Math.max(0, this.hull - dmg);
      }
    }

    private updateMarks(dt: number): void {
      for (const m of this.marks) m.age += dt;
    }

    // Dust is kicked up when the plane is low and moving fast.
    private emitDust(): void {
      const p = this.plane;
      const agl = p.h - groundAt(p.X, p.Z);
      if (agl > 6 || p.speed < 40 || this.rand() > 0.35) return;
      this.puffs.push({
        X: p.X + (this.rand() - 0.5) * 10, Z: p.Z + (this.rand() - 0.5) * 10, h: groundAt(p.X, p.Z) + 0.5,
        vX: (this.rand() - 0.5) * 6, vY: 2 + this.rand() * 3, vZ: (this.rand() - 0.5) * 6,
        life: 0.6, max: 0.6, color: '#e6dcc0', size: 2 + this.rand() * 2, kind: 'dust',
      });
    }

    private updateReload(dt: number): void {
      if (this.felix) {
        this.ammo = AMMO_MAX;
        this.missileStock = MISSILE_MAX;
        this.chaff = CHAFF_MAX;
        return;
      }
      this.ammo = Math.min(AMMO_MAX, this.ammo + AMMO_RECHARGE * dt);
      if (this.settings.autoReload !== 1 || this.missileStock >= MISSILE_MAX) {
        this.reloadTimer = 0;
        return;
      }
      this.reloadTimer += dt;
      if (this.reloadTimer >= MISSILE_RELOAD) {
        this.reloadTimer = 0;
        this.missileStock++;
      }
    }

    isTraining(): boolean {
      const goal = this.missionSpec.goal;
      return isOrderedGoal(goal) || goal === 'race';
    }

    // Lightning now and then in a thunderstorm: a flash at once, the thunder a second or two later.
    private updateWeather(dt: number): void {
      this.flashT = Math.max(0, this.flashT - dt);
      if (this.boomIn > 0) {
        this.boomIn -= dt;
        if (this.boomIn <= 0) this.onSound('boom');
      }
      if (!WEATHER[this.weather].thunder) return;
      this.thunderIn -= dt;
      if (this.thunderIn <= 0) {
        this.flashT = 0.6;
        this.boomIn = 1 + this.rand() * 1.5;
        this.thunderIn = 6 + this.rand() * 10;
      }
    }

    // A downed plane in a battle: repaired, back up from the airbase, and the fight carries on.
    private backIntoBattle(): void {
      this.phase = 'flying';
      this.hull = 100;
      this.blink = 0;
      this.plane.start(0, 0, groundAt(0, 0) + CRUISE_ALT, 130, 0, 0, CRUISE_THROTTLE);
    }

    // Finishing a mission (or the End mission button): the next one starts, fully restocked.
    endMission(): void {
      this.missionNumber++;
      this.newFlight(this.seed + 1, true, true);
    }

    // Mission objective: destroy a number of ground targets. Finishing restocks everything.
    private updateObjective(): void {
      if (this.missionSpec.goal === 'battle') return;   // a battle is decided by its own rule
      if (this.objectiveDone < this.objectiveGoal) return;
      this.score += 500;
      this.resupplied = 4;
      this.onSound('chime');
      this.endMission();
    }

    // ---- Battles -------------------------------------------------------------------------
    // The fights of a level: each battle's units move, fire, support, retreat and wave (battle.ts).
    private updateBattles(dt: number): void {
      const bs = this.mission.battles;
      if (!bs || bs.length === 0) return;
      for (const b of bs) stepBattle(b, this.mission.targets, dt, this.battleHost());
      if (this.battleEnd === null && bs.every(b => b.result !== 'ongoing')) {
        this.battleEnd = BATTLE_RESULT_TIME;
        this.score += bs.filter(b => b.result === 'won').length * 1000;
      }
    }

    // After the result the banner shows for a while: a win moves on, a loss flies the same level again.
    private updateBattleEnd(dt: number): void {
      if (this.battleEnd === null) return;
      this.battleEnd -= dt;
      if (this.battleEnd > 0) return;
      this.battleEnd = null;
      const bs = this.mission.battles ?? [];
      if (bs.some(b => b.result === 'lost')) this.newFlight(this.seed + 1, true, true);
      else this.endMission();
    }

    private battleHost(): BattleHost {
      return {
        rand: this.rand,
        plane: this.plane,
        hit: (t, dmg) => this.battleHit(t, dmg),
        fire: (t, gun) => {
          const p = this.plane;
          const dist = Math.hypot(p.X - t.X, p.Z - t.Z);
          if (dist > gun.range || Math.atan2(p.h - altOf(t), dist) > gun.elev) return false;
          this.fireAt(t, gun, false);
          return true;
        },
        puff: (X, Z) => this.dust(X, groundAt(X, Z), Z),
        decided: (b) => this.onSound(b.result === 'won' ? 'chime' : 'boom'),
      };
    }

    // A battle unit takes a hit. Theirs score as kills; ours lose hits silently (no score).
    private battleHit(t: Target, dmg: number): void {
      if (!t.alive) return;
      if (t.side === 'theirs') {
        this.hitTarget(t, dmg, altOf(t));
        return;
      }
      t.hp -= dmg;
      if (t.hp > 0) {
        this.explode(t.X, altOf(t) + 1, t.Z, 5);
        this.onSound('thud');
        return;
      }
      t.alive = false;
      this.explode(t.X, altOf(t) + 1, t.Z, KINDS[t.kind].height > 5 ? 26 : 16);
      this.onSound('boom');
    }

    // Training in order: the next dot or ring counts once the plane is close enough to it.
    private checkTraining(): void {
      const next = this.mission.hoops.find(h => !h.passed);
      if (!next) return;
      const p = this.plane;
      const dx = p.X - next.X, dz = p.Z - next.Z, dh = next.dot ? 0 : p.h - next.h;
      if (dx * dx + dz * dz + dh * dh > next.r * next.r) return;
      next.passed = true;
      this.hoopsPassed++;
      this.objectiveDone++;
      this.score += 100;
      this.onSound('chime');
    }

    // The jet race: two friends and two allied planes, each at its own share of the optimum speed.
    private startJetRace(): void {
      this.race = { laps: 2, lap: 1, next: 0, time: 0, countdown: 0, crashes: 0, place: RACE_NAMES.length + 1, finished: false, results: [] };
      RACE_NAMES.forEach((name, i) => {
        const X = (i % 2 ? 8 : -8), Z = -16 - i * 14;
        const h = groundAt(X, Z) + 60;
        const vmax = RACE_OPTIMUM * (RACE_SKILL[0] + (RACE_SKILL[1] - RACE_SKILL[0]) * this.rand());
        const t: Target = { kind: 'ally', X, Z, h, alive: true, points: 0, hp: 1, cool: 0, faction: 'ally', vH: 0 };
        this.mission.targets.push(t);
        this.rivals.push({ t, name, vmax, v: vmax * 0.8, dir: [0, 0, 1], lap: 1, next: 0, done: false, vary: 0, varyT: 0 });
      });
    }

    // Fighters in one wave: the mission's number, scaled by the setting (2 is full, 1 is half).
    // Felix (easy) has half of that again, but never fewer than one.
    private waveSize(): number {
      const base = this.missionSpec.wave;
      if (this.settings.enemyWave === 0 || base === 0) return 0;
      const n = Math.max(1, Math.round(base * this.settings.enemyWave / 2));
      return this.felix ? Math.max(1, Math.floor(n / 2)) : n;
    }

    // Does this target count toward the mission? Ground: the places and vehicles. Air: an
    // enemy fighter. Ship: a ship at sea.
    countsForObjective(t: Target): boolean {
      if (this.objectiveKind === 'air') return t.faction === 'enemy';
      if (this.objectiveKind === 'ship') return t.kind === 'ship';
      return isObjective(t);
    }

    private updateWaves(dt: number): void {
      this.waveTimer -= dt;
      if (this.waveTimer <= 0) {
        this.waveTimer = this.missionSpec.waveEvery;
        const wave = this.waveSize();
        for (let i = 0; i < wave; i++) {
          this.mission.targets.push(spawnAir(this.rand, this.plane.X, this.plane.Z, true));
        }
      }
      if (this.isTraining()) return;
      const allies = this.mission.targets.filter(t => t.faction === 'ally' && t.alive).length;
      if (allies + this.allyTimers.length < this.settings.allies) {
        this.allyTimers.push(FRIEND_RESPAWN);
      }
      this.allyTimers = this.allyTimers.map(t => t - dt).filter(t => {
        if (t > 0) return true;
        this.mission.targets.push(spawnAir(this.rand, this.plane.X, this.plane.Z, false));
        return false;
      });
    }

    private updateAir(dt: number): void {
      const p = this.plane;
      for (const t of this.mission.targets) {
        if (!t.alive) continue;
        t.age = (t.age || 0) + dt;
        if (t.faction === 'enemy') {
          this.flyFighter(t, dt);
          if (t.age > 150 || Math.hypot(t.X - p.X, t.Z - p.Z) > 3000) t.alive = false;
        } else if (t.faction === 'ally' && t.orbit) {
          const o = t.orbit;
          o.ang += o.w * dt;
          t.X = o.cx + Math.cos(o.ang) * o.r;
          t.Z = o.cz + Math.sin(o.ang) * o.r;
          t.h = 90;
          // Allies defend: they shoot at an enemy fighter that is close to them.
          t.cool -= dt;
          if (t.cool <= 0) {
            const foe = this.nearestEnemy(t, ALLY_GUN_RANGE);
            if (foe) {
              t.cool = ALLY_COOL * (0.8 + this.rand() * 0.4);
              this.friendlyShot(t, foe);
            }
          }
        }
      }
      // Enemy fighters also fire a homing missile now and then, when the plane is in front and near.
      this.enemyMissileCool -= dt;
      if (this.enemyMissileCool <= 0) {
        for (const t of this.mission.targets) {
          if (t.faction !== 'enemy' || !t.alive || t.h === undefined) continue;
          const d = Math.hypot(p.X - t.X, p.Z - t.Z);
          if (d < ENEMY_MISSILE_RANGE && d > 250) {
            this.enemyMissileCool = ENEMY_MISSILE_COOL;
            this.launchEnemyMissile(t);
            break;
          }
        }
      }
    }

    // An enemy fighter's flight: approach, make an attack run (firing), break off, come back.
    private flyFighter(t: Target, dt: number): void {
      const p = this.plane;
      const dx = p.X - t.X, dz = p.Z - t.Z;
      const dist = Math.hypot(dx, dz);
      t.stateT = (t.stateT ?? 0) + dt;
      if (!t.state) t.state = 'approach';
      if (t.state === 'approach' && dist < ATTACK_RANGE) { t.state = 'attack'; t.stateT = 0; }
      if (t.state === 'attack' && (dist < BREAK_RANGE || t.stateT > BREAK_AFTER)) {
        // Break away: the nose goes the way it came, and the fighter keeps going for a while.
        t.state = 'break'; t.stateT = 0;
        t.vH = Math.atan2(-dx, -dz);
      }
      if (t.state === 'break' && t.stateT > BREAK_FOR) { t.state = 'approach'; t.stateT = 0; }

      const cur = t.vH ?? Math.atan2(dx, dz);
      let want = Math.atan2(dx, dz);
      let rate = FIGHTER_TURN;
      let speed = FIGHTER_SPEED * 0.85;
      if (t.state === 'attack') { rate = 1.6; speed = FIGHTER_SPEED; }
      if (t.state === 'break') { want = cur; rate = 0.4; speed = FIGHTER_SPEED; }
      let diff = want - cur;
      while (diff > Math.PI) diff -= 2 * Math.PI;
      while (diff < -Math.PI) diff += 2 * Math.PI;
      const turn = Math.max(-rate * dt, Math.min(rate * dt, diff));
      t.vH = cur + turn;
      t.X += Math.sin(t.vH) * speed * dt;
      t.Z += Math.cos(t.vH) * speed * dt;
      // Fighters settle toward the plane's height slowly, so a shot can be led.
      t.h = (t.h ?? p.h) + (p.h + 10 - (t.h ?? p.h)) * Math.min(1, dt * 0.15);

      const gun = KINDS.fighter.gun!;
      t.cool -= dt;
      if (t.state === 'attack' && t.cool <= 0 && dist < FIGHTER_FIRE_RANGE) {
        t.cool = gun.cool * (0.8 + this.rand() * 0.4);
        this.fireAt(t, gun, true);
      }
    }

    private nearestEnemy(from: Target, range: number): Target | null {
      let best: Target | null = null;
      let bestD = range;
      for (const t of this.mission.targets) {
        if (!t.alive || t.faction !== 'enemy') continue;
        const d = Math.hypot(t.X - from.X, t.Z - from.Z, (t.h ?? 0) - (from.h ?? 0));
        if (d < bestD) { best = t; bestD = d; }
      }
      return best;
    }

    // An ally's bullet toward an enemy fighter, led to where the fighter will be.
    private friendlyShot(from: Target, foe: Target): void {
      const sp = 260;
      const vf = this.targetVelocity(foe);
      const fromH = from.h ?? 90;
      let tt = Math.hypot(foe.X - from.X, (foe.h ?? 0) - fromH, foe.Z - from.Z) / sp;
      let dir: [number, number, number] = [0, 0, 1];
      for (let it = 0; it < 4; it++) {
        const rx = foe.X + vf[0] * tt - from.X;
        const ry = (foe.h ?? 0) + vf[1] * tt - fromH + 0.5 * GRAVITY * tt * tt;
        const rz = foe.Z + vf[2] * tt - from.Z;
        const d = Math.hypot(rx, ry, rz) || 1;
        dir = [rx / d, ry / d, rz / d];
        tt = d / sp;
      }
      this.shots.push({
        X: from.X, Z: from.Z, h: fromH,
        vX: dir[0] * sp, vY: dir[1] * sp, vZ: dir[2] * sp,
        life: 1.6, friendly: true,
      });
    }

    // A defended base: towns, guns and a SAM site, with allies circling it.
    private spawnBase(z: number): void {
      const X = (this.rand() - 0.5) * 600;
      const m = this.mission.targets;
      this.bases.push({ X: X + 22, Z: z - 2 });
      if (this.bases.length > 8) this.bases.shift();
      m.push(target('city', X, z, this.rand), target('city', X + 10, z + 7, this.rand), target('city', X - 9, z + 10, this.rand));
      m.push(target('sam', X + 14, z - 6, this.rand), target('flak', X - 14, z - 8, this.rand), target('flak', X + 6, z + 16, this.rand));
      for (let i = 0; i < 2; i++) {
        m.push({
          kind: 'ally', X: X + 450, Z: z, h: 90, alive: true, points: KINDS.ally.points, hp: 1, cool: 0,
          faction: 'ally', orbit: { cx: X, cz: z, r: 450, ang: i * Math.PI, w: 0.12 }, age: 0,
        });
      }
    }

    // A homing missile from a fighter, or from a SAM site on the ground (it climbs out of the launcher).
    private launchEnemyMissile(t: Target): void {
      const p = this.plane;
      const fromH = t.h ?? altOf(t) + 4;
      const dx = p.X - t.X, dz = p.Z - t.Z, dh = p.h - fromH;
      const d = Math.hypot(dx, dz, dh) || 1;
      this.missiles.push({
        X: t.X, Z: t.Z, h: fromH,
        vX: dx / d * ENEMY_MISSILE_SPEED, vY: dh / d * ENEMY_MISSILE_SPEED, vZ: dz / d * ENEMY_MISSILE_SPEED,
        life: 9, target: null, enemy: true, src: t,
      });
      this.flash(t.X, fromH, t.Z, '#fff1c0');
      this.onSound('thud');
    }

    // A muzzle flash and a puff of smoke at the gun, so every shot shows where it came from.
    private flash(X: number, h: number, Z: number, color: string): void {
      this.puffs.push({ X, Z, h, vX: 0, vY: 1, vZ: 0, life: 0.18, max: 0.18, color, size: 3, kind: 'spark' });
      this.puffs.push({ X, Z, h: h + 0.5, vX: 0, vY: 2, vZ: 0, life: 0.9, max: 0.9, color: '#cfcac0', size: 2.5, kind: 'smoke' });
    }

    // A shot at the plane from a gun on the ground, a ship or a fighter, led to where the plane is going.
    // A machine gun scatters (spread), so most of its rounds miss.
    private fireAt(t: Target, gun: Gun, warn: boolean): void {
      const p = this.plane;
      const gy = t.h ?? altOf(t) + 2;
      const dist = Math.hypot(p.X - t.X, p.Z - t.Z);
      const T = Math.max(0.4, Math.hypot(dist, p.h - gy) / gun.speed);
      const sinY = Math.sin(p.yaw), cosY = Math.cos(p.yaw);
      const miss = () => (this.rand() - 0.5) * 2 * gun.spread * dist;
      const aimX = p.X + p.vx * sinY * T + miss();
      const aimZ = p.Z + p.vx * cosY * T + miss();
      const aimY = p.h + p.vy * T + miss();
      this.shells.push({
        X: t.X, Z: t.Z, h: gy,
        vX: (aimX - t.X) / T,
        vZ: (aimZ - t.Z) / T,
        vY: (aimY - gy) / T + 0.5 * GRAVITY * T,
        life: SHELL_LIFE,
        warn,
        dmg: gun.dmg,
        r: gun.type === 'flak' ? FLAK_FUSE : gun.type === 'cannon' ? 4 : 3,
        flak: gun.type === 'flak',
      });
      this.flash(t.X, gy, t.Z, '#ffd27a');
      this.onSound('thud');
    }

    // Targeting: hold MISSILE on a target in front for LOCK_TIME to lock; then a missile goes.
    private candidate(): Target | null {
      const p = this.plane;
      const sinY = Math.sin(p.yaw), cosY = Math.cos(p.yaw);
      let best: Target | null = null;
      let bestD = MISSILE_RANGE;
      for (const t of this.mission.targets) {
        if (!t.alive || !isHostile(t)) continue;
        const dx = t.X - p.X, dz = t.Z - p.Z;
        const d = Math.hypot(dx, dz);
        if (d > bestD || d < 1) continue;
        const ahead = (dx * sinY + dz * cosY) / d;
        const side = Math.acos(Math.max(-1, Math.min(1, ahead)));
        if (ahead > 0 && side < MISSILE_CONE) {
          best = t;
          bestD = d;
        }
      }
      return best;
    }

    private updateLock(dt: number): void {
      this.missileCool -= dt;
      if (!this.held.missile) {
        this.lock = { target: null, progress: 0 };
        return;
      }
      const cand = this.missileStock > 0 && this.missileCool <= 0 ? this.candidate() : null;
      if (!cand) {
        this.lock = { target: null, progress: 0 };
        return;
      }
      if (this.lock.target !== cand) {
        this.lock = { target: cand, progress: 0 };
        this.onSound('lock');
      }
      this.lock.progress = Math.min(1, this.lock.progress + dt / LOCK_TIME);
      if (this.lock.progress >= 1) {
        this.fireMissile(cand);
        this.lock = { target: null, progress: 0 };
      }
    }

    private fireMissile(target: Target): void {
      const p = this.plane;
      this.missileCool = MISSILE_COOL;
      this.missileStock--;
      const sinY = Math.sin(p.yaw), cosY = Math.cos(p.yaw);
      this.missiles.push({
        X: p.X + sinY * 3, Z: p.Z + cosY * 3, h: p.h,
        vX: p.vx * sinY + MISSILE_SPEED * sinY, vZ: p.vx * cosY + MISSILE_SPEED * cosY, vY: p.vy,
        life: 6, target,
      });
      this.onSound('gun');
    }

    private updateMissiles(dt: number): void {
      const keep: Missile[] = [];
      for (const m of this.missiles) {
        if (m.enemy) {
          keep.push(m);
          continue;
        }
        m.life -= dt;
        const target = m.target;
        if (target && target.alive) {
          const tg = altOf(target) + 1;
          const dx = target.X - m.X, dy = tg - m.h, dz = target.Z - m.Z;
          this.steer(m, dx, dy, dz, MISSILE_SPEED, MISSILE_TURN, dt);
        }
        m.X += m.vX * dt;
        m.Z += m.vZ * dt;
        m.h += m.vY * dt;
        this.trail(m.X, m.h, m.Z);
        if (target && target.alive) {
          const info = KINDS[target.kind];
          const tg = altOf(target);
          const dx = m.X - target.X, dz = m.Z - target.Z;
          if (dx * dx + dz * dz < info.r * info.r * 2.2 && m.h <= tg + info.height + 2 && m.h >= tg - 1) {
            this.hitTarget(target, 2, tg);
            continue;
          }
        }
        if (m.life <= 0 || m.h <= groundAt(m.X, m.Z)) {
          if (m.h <= groundAt(m.X, m.Z)) this.explode(m.X, m.h, m.Z, 8);
          continue;
        }
        keep.push(m);
      }
      this.missiles = keep;
    }

    // Turns a missile's velocity toward (dx, dy, dz) at most at the turn rate.
    private steer(m: { vX: number; vY: number; vZ: number }, dx: number, dy: number, dz: number, speed: number, turn: number, dt: number): void {
      const d = Math.hypot(dx, dy, dz) || 1;
      const sp = Math.hypot(m.vX, m.vY, m.vZ) || speed;
      const want = [dx / d * sp, dy / d * sp, dz / d * sp];
      const cur = [m.vX, m.vY, m.vZ];
      const step = turn * dt * sp;
      const diff = [want[0] - cur[0], want[1] - cur[1], want[2] - cur[2]];
      const dl = Math.hypot(diff[0], diff[1], diff[2]) || 1;
      const k = Math.min(1, step / dl);
      m.vX = cur[0] + diff[0] * k;
      m.vY = cur[1] + diff[1] * k;
      m.vZ = cur[2] + diff[2] * k;
    }

    // Enemy missiles: home on the plane, or on a chaff decoy if one is nearer. A hard turn breaks the lock.
    private updateEnemyMissiles(dt: number): void {
      const p = this.plane;
      const keep: Missile[] = [];
      for (const m of this.missiles) {
        if (!m.enemy) {
          keep.push(m);
          continue;
        }
        m.life -= dt;
        let aimX = p.X, aimY = p.h, aimZ = p.Z;
        if (!m.broken) {
          let best: Decoy | null = null;
          let bestD = Math.hypot(m.X - p.X, m.h - p.h, m.Z - p.Z);
          for (const d of this.decoys) {
            const dd = Math.hypot(m.X - d.X, m.h - d.h, m.Z - d.Z);
            if (dd < bestD && dd < CHAFF_DECOY_RANGE * 2) { best = d; bestD = dd; }
          }
          if (best) { aimX = best.X; aimY = best.h; aimZ = best.Z; }
          this.steer(m, aimX - m.X, aimY - m.h, aimZ - m.Z, ENEMY_MISSILE_SPEED, ENEMY_MISSILE_TURN, dt);
        }
        m.X += m.vX * dt;
        m.Z += m.vZ * dt;
        m.h += m.vY * dt;
        this.trail(m.X, m.h, m.Z);
        const dp = Math.hypot(m.X - p.X, m.h - p.h, m.Z - p.Z);
        // A decoy caught it: it bursts there.
        const hitDecoy = this.decoys.find(d => Math.hypot(m.X - d.X, m.h - d.h, m.Z - d.Z) < 8);
        if (hitDecoy) {
          this.explode(m.X, m.h, m.Z, 14);
          this.onSound('boom');
          continue;
        }
        if (!m.broken && dp < 5) {
          this.takeHit(MISSILE_DAMAGE);
          this.explode(m.X, m.h, m.Z, 14);
          this.onSound('boom');
          continue;
        }
        if (m.life <= 0 || m.h <= groundAt(m.X, m.Z)) {
          if (m.h <= groundAt(m.X, m.Z)) this.explode(m.X, m.h, m.Z, 8);
          continue;
        }
        keep.push(m);
      }
      this.missiles = keep;
    }

    private updateDecoys(dt: number): void {
      for (const d of this.decoys) {
        d.life -= dt;
        d.X += d.vX * dt;
        d.Z += d.vZ * dt;
        d.h += d.vY * dt;
        if (this.rand() < 0.3) this.puffs.push(sparkle(this.rand, d.X, d.h, d.Z));
      }
      this.decoys = this.decoys.filter(d => d.life > 0 && d.h > groundAt(d.X, d.Z));
    }

    // The tag: an enemy missile is after the plane. The beep speeds up as it closes; a hard turn breaks it.
    private updateTag(dt: number): void {
      const p = this.plane;
      let nearest = Infinity;
      let active = false;
      for (const m of this.missiles) {
        if (!m.enemy || m.broken) continue;
        active = true;
        nearest = Math.min(nearest, Math.hypot(m.X - p.X, m.h - p.h, m.Z - p.Z));
      }
      // A hard turn is the stick well over, or a real pull in a steep bank.
      const hard = Math.abs(this.axes.yaw) > BREAK_TURN || (p.load > BREAK_LOAD && Math.abs(Math.sin(p.bank)) > 0.6);
      if (active && hard) {
        this.breakTimer += dt;
        if (this.breakTimer > BREAK_TIME) {
          for (const m of this.missiles) if (m.enemy) m.broken = true;
          this.breakTimer = 0;
          this.onSound('chime');
        }
      } else {
        this.breakTimer = Math.max(0, this.breakTimer - dt);
      }
      this.tagged = active;
      this.tagDist = active ? nearest : 0;
      this.updateTagArrow();
      if (active) {
        this.beepTimer -= dt;
        if (this.beepTimer <= 0) {
          this.beepTimer = 0.12 + Math.min(0.6, nearest / 1200);
          this.onSound('beep');
        }
      } else {
        this.beepTimer = 0;
      }
    }

    // The red arrow points at the launcher of the nearest missile on the plane, half a second late:
    // the bearing is recorded each frame and the one from TAG_ARROW_DELAY ago is shown.
    private updateTagArrow(): void {
      const p = this.plane;
      let src: Target | null = null;
      let best = Infinity;
      for (const m of this.missiles) {
        if (!m.enemy || m.broken || !m.src) continue;
        const d = Math.hypot(m.X - p.X, m.h - p.h, m.Z - p.Z);
        if (d < best) { best = d; src = m.src; }
      }
      this.tagSource = src;
      if (!src) {
        this.tagHistory = [];
        this.tagArrow = null;
        return;
      }
      let b = Math.atan2(src.X - p.X, src.Z - p.Z) - p.yaw;
      while (b > Math.PI) b -= 2 * Math.PI;
      while (b < -Math.PI) b += 2 * Math.PI;
      this.tagHistory.push({ t: this.time, b, d: Math.hypot(src.X - p.X, src.Z - p.Z) });
      while (this.tagHistory.length > 1 && this.tagHistory[1].t <= this.time - TAG_ARROW_DELAY) this.tagHistory.shift();
      const old = this.tagHistory[0];
      this.tagArrow = old.b;
      this.tagSrcDist = old.d;
    }

    // Where a target is moving to, per second (vehicles on the road, fighters, allies on their orbit).
    private targetVelocity(t: Target): [number, number, number] {
      if (t.faction === 'enemy' && t.vH !== undefined) {
        // A fighter also climbs or sinks toward the plane's height (see flyFighter).
        const climb = (this.plane.h + 10 - (t.h ?? 0)) * 0.15;
        return [Math.sin(t.vH) * FIGHTER_SPEED, climb, Math.cos(t.vH) * FIGHTER_SPEED];
      }
      if (t.faction === 'ally' && t.orbit) {
        const o = t.orbit;
        return [-Math.sin(o.ang) * o.r * o.w, 0, Math.cos(o.ang) * o.r * o.w];
      }
      return [0, 0, t.vZ ?? 0];
    }

    // The direction to fire so the bullet reaches where the target WILL be. The bullet starts
    // with the plane's own speed, and it falls under gravity, so both are allowed for.
    private leadDir(t: Target): [number, number, number] {
      const p = this.plane;
      const sinY = Math.sin(p.yaw), cosY = Math.cos(p.yaw);
      const vp: [number, number, number] = [p.vx * sinY, p.vy, p.vx * cosY];
      const vt = this.targetVelocity(t);
      const aimH = altOf(t) + (t.h === undefined ? 1 : 0);
      let tt = Math.hypot(t.X - p.X, aimH - p.h, t.Z - p.Z) / SHOT_SPEED;
      let dir: [number, number, number] = [0, 0, 1];
      for (let it = 0; it < 5; it++) {
        // Where the target is at time tt, lifted by the drop the bullet will have fallen.
        const tx = t.X + vt[0] * tt;
        const ty = aimH + vt[1] * tt + 0.5 * GRAVITY * tt * tt;
        const tz = t.Z + vt[2] * tt;
        // The muzzle velocity is the plane's velocity plus SHOT_SPEED along the gun,
        // so the gun must point at (target − plane − plane velocity × tt).
        const rx = tx - p.X - vp[0] * tt;
        const ry = ty - p.h - vp[1] * tt;
        const rz = tz - p.Z - vp[2] * tt;
        const d = Math.hypot(rx, ry, rz) || 1;
        dir = [rx / d, ry / d, rz / d];
        tt = d / SHOT_SPEED;
      }
      return dir;
    }

    private computeAim(): Aim {
      const p = this.plane;
      const sinY = Math.sin(p.yaw), cosY = Math.cos(p.yaw);
      let airborne = false;
      let best: Target | null = null;
      let bestD = GROUND_RANGE;
      for (const t of this.mission.targets) {
        if (!t.alive || !isHostile(t)) continue;
        const dx = t.X - p.X, dz = t.Z - p.Z;
        const d = Math.hypot(dx, dz);
        if (d < 1 || (dx * sinY + dz * cosY) <= 0) continue;
        if (t.h !== undefined && d < AIR_RANGE) airborne = true;
        if (t.h === undefined && t.kind !== 'jet' && d < bestD) {
          best = t;
          bestD = d;
        }
      }
      if (airborne || !best) {
        // Planes nearby: the gun points straight ahead, the way the plane is going.
        return { yaw: p.yaw, pitch: 0, mode: airborne ? 'air' : 'straight', dir: [sinY, 0, cosY] };
      }
      const dir = this.leadDir(best);
      return {
        yaw: Math.atan2(dir[0], dir[2]),
        pitch: Math.asin(Math.max(-1, Math.min(1, dir[1]))),
        mode: 'ground',
        dir,
      };
    }

    private updateGuns(dt: number): void {
      this.fireCool -= dt;
      this.aim = this.computeAim();
      if (!this.held.fire || this.fireCool > 0 || this.ammo < 1) return;
      this.fireCool = 0.09;
      this.ammo -= 1;
      const p = this.plane;
      const [dx, dy, dz] = this.aim.dir;
      // The bullet keeps the plane's speed and adds the gun's speed along the aim.
      const sinY = Math.sin(p.yaw), cosY = Math.cos(p.yaw);
      this.shots.push({
        X: p.X + dx * 2,
        Z: p.Z + dz * 2,
        h: p.h + dy * 2,
        vX: p.vx * sinY + SHOT_SPEED * dx,
        vZ: p.vx * cosY + SHOT_SPEED * dz,
        vY: p.vy + SHOT_SPEED * dy,
        life: BULLET_LIFE,
      });
      this.onSound('gun');
    }

    private hitTarget(t: Target, damage: number, tg: number): void {
      if (t.faction === 'ally') {
        t.alive = false;
        this.score += t.points;
        this.explode(t.X, tg + 1, t.Z, 14);
        this.onSound('boom');
        return;
      }
      t.hp -= damage;
      if (t.hp > 0) {
        this.explode(t.X, tg + 1, t.Z, 4);
        this.onSound('thud');
        return;
      }
      t.alive = false;
      this.kills++;
      this.score += t.points;
      if (this.countsForObjective(t)) this.objectiveDone++;
      this.explode(t.X, tg + 1, t.Z, KINDS[t.kind].height > 5 ? 26 : 16);
      // Ground targets leave a wreck that burns and smokes for a while.
      if (t.h === undefined && KINDS[t.kind].group !== 'port') {
        this.wrecks.push({ X: t.X, Z: t.Z, size: KINDS[t.kind].height > 5 ? 1.6 : 1, age: 0 });
        if (this.wrecks.length > 14) this.wrecks.shift();
      }
      this.onSound('boom');
    }

    private updateShots(dt: number): void {
      const keep: Shot[] = [];
      for (const s of this.shots) {
        s.vY -= GRAVITY * dt;
        s.X += s.vX * dt;
        s.Z += s.vZ * dt;
        s.h += s.vY * dt;
        s.life -= dt;
        const ground = groundAt(s.X, s.Z);
        if (s.life <= 0 || s.h <= ground) {
          if (s.h <= ground) this.dust(s.X, ground, s.Z);
          continue;
        }
        let hit = false;
        for (const t of this.mission.targets) {
          if (!t.alive) continue;
          // An ally's bullet only hits enemies; the player's only hit what is hostile (never buildings or civilians).
          if (s.friendly ? t.faction !== 'enemy' : !isHostile(t)) continue;
          const info = KINDS[t.kind];
          const dx = s.X - t.X, dz = s.Z - t.Z;
          const tg = altOf(t);
          // Flying things get a few metres of vertical room: a dogfight is hard to aim exactly.
          const slack = t.h !== undefined ? 3 : 0;
          if (dx * dx + dz * dz < info.r * info.r && s.h >= tg - slack && s.h <= tg + info.height + slack) {
            if (s.friendly) {
              t.alive = false;
              this.explode(t.X, tg + 1, t.Z, 10);
              this.onSound('boom');
            } else {
              this.hitTarget(t, 1, tg);
            }
            hit = true;
            break;
          }
        }
        if (!hit) keep.push(s);
      }
      this.shots = keep;
    }

    private updateGunners(dt: number): void {
      // Calm missions have no guns on the ground or at sea: nothing fires at the plane.
      if (!this.missionSpec.guns) return;
      const p = this.plane;
      for (const t of this.mission.targets) {
        const gun = KINDS[t.kind].gun;
        if (!gun || !t.alive || t.faction || t.side) continue;   // battle units fight on their own (updateBattles)
        t.cool -= dt;
        const dist = Math.hypot(p.X - t.X, p.Z - t.Z);
        if (t.cool > 0 || Math.hypot(dist, p.h - altOf(t)) > gun.range) continue;
        // A gun can only aim so high: a tank cannot hit a plane right above it.
        if (Math.atan2(p.h - altOf(t), dist) > gun.elev) continue;
        t.cool = gun.cool * (0.7 + this.rand() * 0.6);
        if (gun.type === 'sam') {
          // One SAM missile in the air from a site at a time.
          if (this.missiles.some(m => m.src === t)) continue;
          this.launchEnemyMissile(t);
        } else {
          this.fireAt(t, gun, false);
        }
      }
    }

    private updateShells(dt: number): void {
      const keep: Shot[] = [];
      const p = this.plane;
      for (const s of this.shells) {
        s.vY -= GRAVITY * dt;
        s.X += s.vX * dt;
        s.Z += s.vZ * dt;
        s.h += s.vY * dt;
        s.life -= dt;
        if (s.life <= 0 || s.h <= groundAt(s.X, s.Z)) continue;
        const dx = s.X - p.X, dz = s.Z - p.Z, dh = s.h - p.h;
        const d = Math.hypot(dx, dz, dh);
        if (s.warn && d < SHELL_WARN_RANGE && !this.warned) {
          this.warned = true;
          this.onSound('warn');
        }
        const r = s.r ?? 3;
        if (d < r) {
          this.takeHit(s.dmg);
          if (s.flak) this.flakBurst(s, d);
          else this.explode(s.X, s.h, s.Z, 6);
          this.onSound('thud');
          continue;
        }
        keep.push(s);
      }
      this.shells = keep;
      if (!this.shells.some(s => s.warn)) this.warned = false;
    }

    // A flak round bursts by its fuse: a dark cloud where it goes off. The closer the burst,
    // the more the smoke hides the view, and the more the screen jolts.
    private flakBurst(s: Shot, d: number): void {
      const close = 1 - Math.min(1, d / FLAK_FUSE);
      this.dazzle = Math.min(0.9, Math.max(this.dazzle, 0.35 + 0.6 * close));
      this.shake = Math.min(1, this.shake + 0.2 * close);
      for (let i = 0; i < 8; i++) {
        const a = this.rand() * Math.PI * 2, sp = 2 + this.rand() * 5;
        this.puffs.push({
          X: s.X, h: s.h, Z: s.Z, vX: Math.cos(a) * sp, vY: 1 + this.rand() * 4, vZ: Math.sin(a) * sp,
          life: 0.9 + this.rand() * 0.6, max: 1.5, color: '#4a4252', size: 4 + this.rand() * 4, kind: 'smoke',
        });
      }
      this.flash(s.X, s.h, s.Z, '#ffe2a0');
    }

    private keepTargets(): void {
      const m = this.mission;
      m.targets = m.targets.filter(t => (t.alive || t.Z > this.plane.Z - 150) && !(t.faction === 'enemy' && !t.alive));
      for (const t of m.targets) {
        if (t.vZ !== undefined && t.alive) {
          t.Z += t.vZ * (1 / 30);
          t.X = roadX(t.Z) + (t.roadOff ?? 0);   // a vehicle follows the bends of the road
        }
      }
      const left = m.targets.filter(t => t.alive && t.faction === undefined).length;
      // The countryside comes up ahead of the plane; a city base or island battle is fixed, not spawned.
      const theatre = this.missionSpec.theatre ?? 'country';
      const ground = this.settings.mode !== 'jet' || theatre === 'country' || theatre === 'free';
      if (ground && left < KEEP_AHEAD) {
        m.targets.push(...spawnTargets(this.rand, this.plane.Z + 420, 6, this.missionSpec.guns));
      }
      // Bases come up ahead of the plane, one every BASE_SPACING metres of route.
      while (ground && this.missionSpec.guns && this.plane.Z + 900 > this.nextBaseZ) {
        this.spawnBase(this.nextBaseZ);
        this.nextBaseZ += BASE_SPACING;
      }
    }

    private checkRings(): void {
      for (const ring of this.mission.hoops) {
        if (ring.passed) continue;
        const dx = this.plane.X - ring.X, dz = this.plane.Z - ring.Z, dh = this.plane.h - ring.h;
        if (dx * dx + dz * dz + dh * dh < ring.r * ring.r) {
          ring.passed = true;
          this.hoopsPassed++;
          this.score += 100;
          this.onSound('chime');
        }
      }
    }

    // An explosion: a fireball that flares and fades, smoke that rolls up and spreads, and sparks.
    private explode(X: number, h: number, Z: number, n: number): void {
      // In wind or a dust storm the blast throws up dust, which the wind carries off.
      if (WEATHER[this.weather].dust || this.weather === 'windy') {
        for (let i = 0; i < 4; i++) {
          const a = this.rand() * Math.PI * 2, sp = 2 + this.rand() * 4;
          this.puffs.push({ X, h, Z, vX: Math.cos(a) * sp + this.wind[0], vY: 1 + this.rand() * 3, vZ: Math.sin(a) * sp + this.wind[1],
            life: 1.2 + this.rand() * 0.8, max: 2, color: '#d8c49a', size: 4 + this.rand() * 4, kind: 'dust' });
        }
      }
      const fire = Math.max(3, Math.round(n * 0.5)), smoke = Math.max(3, Math.round(n * 0.45)), sparks = Math.round(n * 0.4);
      for (let i = 0; i < fire; i++) {
        const a = this.rand() * Math.PI * 2, sp = 3 + this.rand() * 10;
        this.puffs.push({
          X, h, Z, vX: Math.cos(a) * sp, vY: 2 + this.rand() * 6, vZ: Math.sin(a) * sp,
          life: 0.35 + this.rand() * 0.35, max: 0.7, color: '#ffb02e', size: 2.5 + this.rand() * 3, kind: 'fire',
        });
      }
      for (let i = 0; i < smoke; i++) {
        const a = this.rand() * Math.PI * 2, sp = 1 + this.rand() * 4;
        this.puffs.push({
          X, h, Z, vX: Math.cos(a) * sp, vY: 2 + this.rand() * 3, vZ: Math.sin(a) * sp,
          life: 1.4 + this.rand() * 1.2, max: 2.6, color: '#777777', size: 2.5 + this.rand() * 2.5, kind: 'smoke',
        });
      }
      for (let i = 0; i < sparks; i++) {
        const a = this.rand() * Math.PI * 2, sp = 14 + this.rand() * 22;
        this.puffs.push({
          X, h, Z, vX: Math.cos(a) * sp, vY: 6 + this.rand() * 14, vZ: Math.sin(a) * sp,
          life: 0.4 + this.rand() * 0.4, max: 0.8, color: '#fff1b8', size: 0.6, kind: 'spark',
        });
      }
      if (this.puffs.length > 700) this.puffs.splice(0, this.puffs.length - 700);
    }

    // A thin smoke trail behind a missile.
    private trail(X: number, h: number, Z: number): void {
      this.puffs.push({
        X, h, Z, vX: 0, vY: 0.6, vZ: 0, life: 1.1, max: 1.1, color: '#cccccc', size: 0.9, kind: 'smoke',
      });
    }

    private dust(X: number, h: number, Z: number): void {
      for (let i = 0; i < 4; i++) {
        this.puffs.push({
          X, h, Z,
          vX: (this.rand() - 0.5) * 10, vY: 4 + this.rand() * 4, vZ: (this.rand() - 0.5) * 10,
          life: 0.4, max: 0.4, color: '#e6e0c8', size: 1.2, kind: 'dust',
        });
      }
    }

    // Smoke rises and slows; fire slows; sparks and dust fall.
    // A wreck burns for a while, then only smokes, then goes out. Its smoke drifts with the wind.
    private burnWrecks(dt: number): void {
      const p = this.plane;
      for (const w of this.wrecks) {
        w.age += dt;
        if (w.age > WRECK_LIFE || this.puffs.length > 640) continue;
        if (Math.hypot(w.X - p.X, w.Z - p.Z) > 1600) continue;
        const left = 1 - w.age / WRECK_LIFE;
        if (this.rand() < dt * 7 * left) {
          const g = 0.16 + this.rand() * 0.1;
          const shade = Math.round(g * 255).toString(16).padStart(2, '0');
          this.puffs.push({
            X: w.X + (this.rand() - 0.5) * 3, Z: w.Z + (this.rand() - 0.5) * 3, h: groundAt(w.X, w.Z) + 1.5,
            vX: this.wind[0] * 0.5, vY: 3 + this.rand() * 2, vZ: this.wind[1] * 0.5,
            life: 5, max: 5, color: '#' + shade + shade + shade, size: (2.2 + this.rand()) * w.size, kind: 'smoke',
          });
        }
        if (w.age < WRECK_LIFE * 0.45 && this.rand() < dt * 9) {
          this.puffs.push({
            X: w.X + (this.rand() - 0.5) * 3 * w.size, Z: w.Z + (this.rand() - 0.5) * 3 * w.size, h: groundAt(w.X, w.Z) + 0.8,
            vX: 0, vY: 2.5 + this.rand() * 2, vZ: 0,
            life: 0.6, max: 0.6, color: this.rand() < 0.5 ? '#ffb347' : '#ff7a3c', size: 1.2 * w.size, kind: 'fire',
          });
        }
      }
      this.wrecks = this.wrecks.filter(w => w.age < WRECK_LIFE + 20);
    }

    private updatePuffs(dt: number): void {
      for (const p of this.puffs) {
        if (p.kind === 'smoke') {
          p.vY += 1.5 * dt;
          const drag = Math.max(0, 1 - 1.5 * dt);
          p.vX = this.wind[0] + (p.vX - this.wind[0]) * drag; p.vZ = this.wind[1] + (p.vZ - this.wind[1]) * drag;
        } else if (p.kind === 'fire') {
          const drag = Math.max(0, 1 - 3 * dt);
          p.vX *= drag; p.vZ *= drag; p.vY *= drag;
        } else {
          p.vY -= GRAVITY * 0.5 * dt;
        }
        p.X += p.vX * dt;
        p.Z += p.vZ * dt;
        p.h += p.vY * dt;
        p.life -= dt;
      }
      this.puffs = this.puffs.filter(p => p.life > 0);
    }
  }

  function sparkle(rand: () => number, X: number, h: number, Z: number): Puff {
    return {
      X, h, Z,
      vX: (rand() - 0.5) * 14, vY: 2 + rand() * 6, vZ: (rand() - 0.5) * 14,
      life: 0.9, max: 0.9, color: '#fff1b8', size: 0.8, kind: 'spark',
    };
  }

  function clamp(v: number): number {
    return Math.max(-1, Math.min(1, v));
  }
}
