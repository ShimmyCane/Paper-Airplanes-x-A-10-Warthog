// The forces on the plane, in real units: metres and seconds. No drawing here, so it can be
// tested in Node. The plane has a nose (pitch, roll and heading) and a velocity vector that
// the forces move. The velocity follows the lift, not the nose, so it lags behind a quick turn.
//
//   thrust  pushes along the nose (the engine)
//   lift    pushes across the velocity, toward the top of the wings; it grows with speed²
//           and the angle of attack, and it tilts with the bank (so a banked plane turns)
//   drag    pushes against the velocity; it grows with speed² and with lift
//   weight  pulls down: gravity
//
// The controls are a real plane's: a stick, a throttle and rudder pedals. The rule that makes it
// feel like flying: the stick asks the WING for lift, and the lift bends the flight path. The nose
// follows the path (as the tail of a real plane makes it do), so the plane goes where it points.
// Bank, and the lift leans over and pulls the plane round; pull back in the bank and it turns tighter.
//
// Two ways the stick is read (the flight helper setting):
//   helper on   sideways = how far to bank, back/forward = climb or dive. Let go: it levels itself.
//               It never stalls and never rolls over. (Fly-by-wire, as in a modern jet.)
//   helper off  sideways = how fast to roll, and the bank stays. The nose drops in a bank unless
//               the pilot pulls, and too hard a pull stalls. (A real stick.)
namespace PA {
  export const GRAVITY_M = 9.8;

  export const AIR = {
    mass: 1,
    kq: 0.00087,      // lift and drag per unit of speed² (per (m/s)²)
    cd0: 0.3,         // drag with no lift
    kInduced: 0.012,  // extra drag from lift: a hard turn costs speed
    clAlpha: 11.5,    // lift per radian of angle of attack: a big straight wing, about 5 g at 250 knots
    camber: 0.4,      // lift with the nose exactly on the flight path (a curved wing)
    stall: 0.33,      // radians, about 19 degrees: past this the lift falls away
    maxThrust: 12,    // m/s² at full boost: about 1.2 times the weight, so a vertical climb is possible
    alphaRate: 0.9,   // radians per second: how fast the stick can change the angle of attack
    alphaLag: 0.14,   // seconds for the angle of attack to settle: smooth, not jerky
    rollRate: 2.6,    // radians per second at full stick (about 150 degrees a second)
    rollLag: 0.12,    // seconds for the roll to build up
    bankHold: 1.31,   // radians (75 degrees): the bank at full sideways stick, helper on
    bankGain: 3.2,    // per second: how quickly the bank reaches what the stick asks for
    maxPath: 1.4,     // radians (80 degrees): the steepest climb or dive (the view cannot go over the top)
    maxPitch: 1.5,    // radians (86 degrees): the nose stops here
    bankMax: 2.6,     // radians of bank, used for the drawing's size only
    rudder: 0.12,     // radians (7 degrees): the nose swings this far sideways at full pedal
    fin: 2.0,         // per second: the tail's side force stops the plane sliding sideways
    alphaGuard: 0.28, // radians (16 degrees): the helper stops here, short of the stall
    alphaPush: -0.12, // radians: the lowest angle, at full push
    pathGain: 1.1,    // per second: how quickly the helper levels the path after a climb or dive
    glide: 0,         // radians: the path held hands-off (0 = level)
    cruiseSpeed: 130, // m/s, about 250 knots: the helper adds engine power below this
    autoGain: 0.02,   // extra throttle for each m/s short of the cruise speed
    slowSpeed: 75,    // m/s: slower than this the helper takes away the climb, bit by bit
  };

  // The paper glider (no engine): slow and light. Hands off, it holds a shallow glide.
  export const PAPER: typeof AIR = {
    ...AIR,
    kq: 0.012, cd0: 0.06, kInduced: 0.03, clAlpha: 4.5, camber: 0.22, stall: 0.26, alphaGuard: 0.2,
    alphaPush: -0.1, alphaRate: 0.7, rollRate: 1.8, bankHold: 0.8, bankGain: 2.6, bankMax: 0.6,
    maxPath: 0.8, maxPitch: 1.2, glide: -0.1, slowSpeed: 30,
    maxThrust: 0, cruiseSpeed: 0, autoGain: 0,   // no engine
  };

  // Show rolls, flown at the press of a button. The plane flies on as it was (the stick still works)
  // and the roll is added on top, so it always comes out the way it went in.
  //   barrel  a corkscrew: the plane rolls round while its path makes one turn of a coil
  //   side    a tumble: it spins once about its own nose, and the path stays straight
  export type TrickKind = 'barrel' | 'side';
  export const TRICKS: { [k in TrickKind]: { seconds: number; radius: number } } = {
    barrel: { seconds: 3.4, radius: 8 },   // metres: the coil is twice this high
    side: { seconds: 2.0, radius: 0 },
  };

  export interface Pilot {
    pitch: number;    // -1 push (dive) … +1 pull (climb, or a tighter turn in a bank)
    yaw: number;      // the stick sideways: -1 left … +1 right (it rolls the plane; the turn follows)
    throttle: number; // 0 … 1 (engine plane only)
    rudder?: number;  // the pedals: -1 nose left … +1 nose right
  }

  export type Vec = [number, number];

  export class Aircraft {
    X = 0;            // ground position, metres (east)
    Z = 0;            // ground position, metres (north, the start heading)
    h = 0;            // altitude, metres
    pitch = 0;        // nose angle above the horizon (radians, +up)
    yaw = 0;          // heading (radians, 0 = north, positive = turned right)
    bank = 0;         // roll (radians, positive = right wing down; a full roll is 2π)
    throttle = 0;
    alpha = 0;
    stalled = false;
    thrust: Vec = [0, 0];
    lift: Vec = [0, 0];
    drag: Vec = [0, 0];
    weight: Vec = [0, 0];
    load = 1;         // the load factor, in g: 1 = level flight, 4 = a hard turn
    assist = false;   // the flight helper (see the top of this file)
    trick: { kind: TrickKind; dir: number; t: number } | null = null;   // the show roll being flown
    spin = 0;         // its roll so far (radians, 0 to a full turn), on top of the bank
    swingX = 0;       // metres right of the middle of the coil (for the camera)
    swingH = 0;       // metres above the start of the coil
    swingYaw = 0;     // radians: how far the coil turns the nose aside, and up
    swingPitch = 0;
    private VX = 0;   // velocity, east, up and north (m/s)
    private VY = 0;
    private VZ = 0;
    private rollV = 0;   // the rate of roll now (radians per second)
    private holdH = NaN; // the height the helper holds, once the path is level

    constructor(public readonly engine: boolean) {}

    get speed(): number {
      return Math.hypot(this.VX, this.VY, this.VZ);
    }

    // The speed along the heading (the plane's forward speed on the ground).
    get vx(): number {
      return this.VX * Math.sin(this.yaw) + this.VZ * Math.cos(this.yaw);
    }
    set vx(v: number) {
      const sx = Math.sin(this.yaw), sz = Math.cos(this.yaw);
      const along = this.VX * sx + this.VZ * sz;
      this.VX += (v - along) * sx;
      this.VZ += (v - along) * sz;
    }

    // The climb speed (up is positive).
    get vy(): number {
      return this.VY;
    }
    set vy(v: number) {
      this.VY = v;
    }

    start(X: number, Z: number, h: number, speed: number, pitch: number, yaw: number, throttle: number): void {
      this.X = X;
      this.Z = Z;
      this.h = h;
      this.pitch = pitch;
      this.yaw = yaw;
      this.bank = 0;
      this.rollV = 0;
      this.endTrick();
      this.holdH = NaN;
      const f = nose(pitch, yaw);
      this.VX = speed * f[0];
      this.VY = speed * f[1];
      this.VZ = speed * f[2];
      this.throttle = throttle;
    }

    // Starts a show roll, to the right (1) or the left (-1). One at a time; only the jet.
    startTrick(kind: TrickKind, dir: number): boolean {
      if (this.trick || !this.engine) return false;
      this.trick = { kind, dir: dir < 0 ? -1 : 1, t: 0 };
      return true;
    }

    private endTrick(): void {
      this.trick = null;
      this.spin = this.swingX = this.swingH = this.swingYaw = this.swingPitch = 0;
    }

    // The coil is what steady lift does while the plane rolls: up first, over the top upside down,
    // and back to the starting height, a little to one side. It starts and ends at rest.
    private stepTrick(dt: number): void {
      const k = this.trick;
      if (!k) return;
      const { seconds, radius } = TRICKS[k.kind];
      const at = (t: number) => {
        const u = clamp01(t / seconds);
        return 2 * Math.PI * u * u * (3 - 2 * u);   // eases in and out
      };
      const s0 = at(k.t), s1 = at(k.t + dt);
      k.t += dt;
      const side = k.dir * radius * ((s1 - Math.sin(s1)) - (s0 - Math.sin(s0)));
      const up = radius * (Math.cos(s0) - Math.cos(s1));
      this.X += side * Math.cos(this.yaw);
      this.Z -= side * Math.sin(this.yaw);
      this.h += up;
      this.holdH += up;   // the height hold moves with the coil, so it does not fight it
      if (k.t >= seconds) { this.endTrick(); return; }
      this.spin = k.dir * s1;
      this.swingX = -k.dir * radius * Math.sin(s1);
      this.swingH = radius * (1 - Math.cos(s1));
      this.swingYaw = Math.atan2(side / dt, Math.max(40, this.speed));
      this.swingPitch = Math.atan2(up / dt, Math.max(40, this.speed));
    }

    // Moves the plane by dt seconds. Returns true if it touched the ground.
    step(dtIn: number, pilot: Pilot, groundAt: (X: number, Z: number) => number): boolean {
      const dt = Math.min(dtIn, 1 / 30);
      const A = this.engine ? AIR : PAPER;
      const help = this.assist || !this.engine;   // the paper glider always has the helper
      const pull = clamp1(pilot.pitch), side = clamp1(pilot.yaw);
      const v = Math.max(1, this.speed);

      if (this.engine) {
        let thr = clamp01(pilot.throttle);
        // Automatic speed: below cruise speed the engine adds power on its own.
        if (this.assist) thr = Math.max(thr, clamp01(thr + A.autoGain * (A.cruiseSpeed - v)));
        this.throttle = thr;
      }

      // The flight path: its angle above the horizon and its heading.
      const vh = Math.hypot(this.VX, this.VZ);
      const gamma = Math.atan2(this.VY, vh);
      const track = vh > 0.5 ? Math.atan2(this.VX, this.VZ) : this.yaw;
      const q = A.kq * v * v;                     // lift = q × cl
      const alphaFor = (lift: number) => (lift / q - A.camber) / A.clAlpha;
      const liftTop = q * (A.camber + A.clAlpha * A.alphaGuard);
      const hold = GRAVITY_M * Math.cos(gamma);   // the lift that keeps the path straight, wings level

      // ---- Roll ----
      let wantRoll = side * A.rollRate;
      if (help) {
        // The stick sets the bank. Never more than the wing can carry in a level turn at this speed.
        const most = Math.min(A.bankHold, Math.acos(clamp01(hold / Math.max(hold, 0.9 * liftTop))));
        wantRoll = Math.max(-A.rollRate, Math.min(A.rollRate, (easeBank(side) * most - this.bank) * A.bankGain));
      }
      this.rollV += (wantRoll - this.rollV) * Math.min(1, dt / A.rollLag);
      this.bank += this.rollV * dt;
      this.bank = Math.atan2(Math.sin(this.bank), Math.cos(this.bank));   // keep within a half turn either way
      const cb = Math.cos(this.bank);

      // ---- Pitch: the angle of attack the stick asks for ----
      let wantAlpha: number;
      if (help) {
        // The lift that keeps the path as it is, in this bank. Upside down: none, until it has rolled upright.
        let lift = cb > 0.05 ? hold / Math.max(cb, 0.2) : 0;
        const slow = clamp01((A.slowSpeed - v) / 20);
        if (Math.abs(pull) < 0.05) {
          // Hands off: ease the path level (or to the glide), then hold that height.
          let want = A.glide - 0.12 * slow;
          if (this.engine) {
            if (Number.isNaN(this.holdH)) { if (Math.abs(gamma) < 0.02) this.holdH = this.h; }
            else want += Math.max(-0.1, Math.min(0.1, 0.006 * (this.holdH - this.h)));
          }
          if (cb > 0.05) lift += (v * A.pathGain * (want - gamma)) / Math.max(cb, 0.2);
        } else {
          this.holdH = NaN;
          const low = q * (A.camber + A.clAlpha * A.alphaPush);
          // A pull goes from "hold" to all the lift there is; when slow, there is less to give.
          if (pull > 0) lift += pull * Math.max(0, liftTop - lift) * (1 - slow);
          else lift += pull * Math.max(0, lift - low);
          if (slow > 0 && gamma > 0) lift -= slow * v * A.pathGain * gamma;
        }
        wantAlpha = Math.max(A.alphaPush, Math.min(A.alphaGuard, alphaFor(lift)));
      } else {
        // A real stick: centred, the wing carries the plane's weight and no more, so in a bank the
        // nose drops unless the pilot pulls. Full back is past the stall.
        this.holdH = NaN;
        const trim = Math.max(A.alphaPush, Math.min(0.2, alphaFor(hold)));
        wantAlpha = trim + (pull > 0 ? pull * (A.stall + 0.09 - trim) : pull * (trim - A.alphaPush));
      }
      // The steepest path: the lift may not carry it over the top (or under the bottom).
      if (Math.abs(cb) > 0.05) {
        const over = alphaFor((hold + v * 1.5 * (A.maxPath - gamma)) / cb);
        const under = alphaFor((hold - v * 1.5 * (A.maxPath + gamma)) / cb);
        wantAlpha = Math.max(Math.min(over, under), Math.min(Math.max(over, under), wantAlpha));
      }
      wantAlpha = Math.max(-A.stall, wantAlpha);

      // ---- The nose, measured against the path, moves toward those angles ----
      const V0 = nose(gamma, track), U0 = upVector(gamma, track, this.bank), R0 = cross(U0, V0);
      const f0 = nose(this.pitch, this.yaw);
      let alpha = Math.atan2(dot(f0, U0), dot(f0, V0));
      let beta = Math.asin(clamp1(dot(f0, R0)));   // + = the nose points right of the path
      const da = (wantAlpha - alpha) / A.alphaLag;
      alpha += Math.max(-A.alphaRate, Math.min(A.alphaRate, da)) * dt;
      beta += (clamp1(pilot.rudder ?? 0) * A.rudder - beta) * Math.min(1, dt / 0.25);
      this.alpha = alpha;

      // ---- Forces ----
      const a = Math.abs(alpha);
      this.stalled = a > A.stall;
      let cl = A.camber + A.clAlpha * alpha;
      if (this.stalled) cl = Math.sign(alpha) * A.clAlpha * A.stall * Math.max(0.15, 1 - (a - A.stall) * 5);
      const liftMag = q * cl;
      // Drag grows with lift; a stalled wing and a sideways nose are like an open hand in the wind.
      const dragMag = q * (A.cd0 + A.kInduced * cl * cl + (this.stalled ? A.cd0 * 2 : 0) + 4 * A.cd0 * beta * beta);
      const slip = A.fin * v * Math.sin(beta) * 0.5;   // the tail's side force: the path follows the nose round
      const thrustMag = this.throttle * A.maxThrust;
      this.load = liftMag / GRAVITY_M;

      const f = noseFrom(V0, U0, R0, alpha, beta);
      this.thrust = [f[0] * thrustMag, f[1] * thrustMag];
      this.lift = [U0[0] * liftMag, U0[1] * liftMag];
      this.drag = [-V0[0] * dragMag, -V0[1] * dragMag];
      this.weight = [0, -A.mass * GRAVITY_M];

      this.VX += (f[0] * thrustMag + U0[0] * liftMag - V0[0] * dragMag + R0[0] * slip) * dt;
      this.VY += (f[1] * thrustMag + U0[1] * liftMag - V0[1] * dragMag + R0[1] * slip - A.mass * GRAVITY_M) * dt;
      this.VZ += (f[2] * thrustMag + U0[2] * liftMag - V0[2] * dragMag + R0[2] * slip) * dt;

      // The nose rides on the new path, at the same angles: this is what keeps the two together.
      const vh1 = Math.hypot(this.VX, this.VZ);
      const g1 = Math.atan2(this.VY, vh1), t1 = vh1 > 0.5 ? Math.atan2(this.VX, this.VZ) : track;
      const V1 = nose(g1, t1), U1 = upVector(g1, t1, this.bank);
      const n = noseFrom(V1, U1, cross(U1, V1), alpha, beta);
      this.pitch = Math.max(-A.maxPitch, Math.min(A.maxPitch, Math.asin(clamp1(n[1]))));
      const heading = Math.atan2(n[0], n[2]);
      this.yaw += Math.atan2(Math.sin(heading - this.yaw), Math.cos(heading - this.yaw));   // keeps counting past a full turn

      // Move along the velocity.
      this.X += this.VX * dt;
      this.Z += this.VZ * dt;
      this.h += this.VY * dt;
      if (dt > 0) this.stepTrick(dt);

      const ground = groundAt(this.X, this.Z);
      if (this.h <= ground) {
        this.h = ground;
        return true;
      }
      return false;
    }
  }

  type Vec3 = [number, number, number];

  // A direction as a unit vector (east, up, north), from its angle above the horizon and its heading.
  function nose(pitch: number, yaw: number): Vec3 {
    return [Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), Math.cos(pitch) * Math.cos(yaw)];
  }

  // The nose, from the path's own axes: alpha above it (toward the top of the wings), beta to its right.
  function noseFrom(V: Vec3, U: Vec3, R: Vec3, alpha: number, beta: number): Vec3 {
    const ca = Math.cos(alpha) * Math.cos(beta), sa = Math.sin(alpha) * Math.cos(beta), sb = Math.sin(beta);
    return [V[0] * ca + U[0] * sa + R[0] * sb, V[1] * ca + U[1] * sa + R[1] * sb, V[2] * ca + U[2] * sa + R[2] * sb];
  }

  function dot(a: Vec3, b: Vec3): number {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  }

  // Up × forward = right (east, up, north axes).
  function cross(a: Vec3, b: Vec3): Vec3 {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  }

  // The top of the wings: the nose's up direction, turned by the bank.
  function upVector(pitch: number, yaw: number, bank: number): Vec3 {
    // Level, with the nose at the pitch: the up direction on the nose's side.
    const u0: [number, number, number] = [-Math.sin(pitch) * Math.sin(yaw), Math.cos(pitch), -Math.sin(pitch) * Math.cos(yaw)];
    const r0: [number, number, number] = [Math.cos(yaw), 0, -Math.sin(yaw)];   // right, level
    const cb = Math.cos(bank), sb = Math.sin(bank);
    return [u0[0] * cb + r0[0] * sb, u0[1] * cb + r0[1] * sb, u0[2] * cb + r0[2] * sb];
  }

  // Half a push gives about two thirds of the bank: a shallow bank hardly turns, so the middle of
  // the stick has to reach the useful part (45 to 60 degrees) early.
  function easeBank(s: number): number {
    return 1.5 * s - 0.5 * s * s * s;
  }

  function clamp01(v: number): number {
    return Math.max(0, Math.min(1, v));
  }

  function clamp1(v: number): number {
    return Math.max(-1, Math.min(1, v));
  }
}
