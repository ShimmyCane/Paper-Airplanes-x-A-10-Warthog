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
// The sticks set the rate of pitch and roll (not the angle), with a short lag so the moves
// are smooth. Yaw is not a control: the nose turns with the bank, as a real plane does.
// Past the stall angle, lift falls away, so the plane sinks.
namespace PA {
  export const GRAVITY_M = 9.8;

  export const AIR = {
    mass: 1,
    kq: 0.00087,      // lift and drag per unit of speed² (per (m/s)²): level flight at about 130 m/s
    cd0: 0.3,         // drag with no lift
    kInduced: 0.03,   // extra drag from lift
    clAlpha: 4.5,     // lift per radian of angle of attack
    camber: 0.22,     // lift with the nose exactly on the flight path (a curved wing)
    stall: 0.33,      // radians, about 19 degrees: a fighter wing holds more lift near its stall
    maxThrust: 12,    // m/s² at full boost: about 1.2 times the weight, so a vertical climb is possible
    pitchRate: 1.4,   // radians per second at full pitch stick (about 80 degrees a second)
    rollRate: 3.2,    // radians per second at full roll stick (about 180 degrees a second)
    maxPitch: 1.5,    // radians (about 86 degrees): the nose can go nearly straight up or down
    controlLag: 0.1,  // seconds for the sticks to reach their rate: the moves are smooth, not jerky
    bankMax: 2.6,     // radians of roll at full stick, used for the drawing's tilt
    turnGain: 1,      // the nose turns this many times the coordinated rate for the bank: 1 is the real rate (about 1 km circle at 250 knots); raise for a quicker turn
    fin: 2.0,         // per second: the tail's side force turns the flight path onto the nose (no sliding sideways)
    // The flight helper (a setting, on by default): what a modern jet's computer does.
    alphaGuard: 0.28, // radians (about 16 degrees): the nose stops short of the stall angle (0.33)
    cruiseSpeed: 130, // m/s, about 250 knots: the engine adds power below this
    autoGain: 0.02,   // extra throttle for each m/s short of the cruise speed
    slowSpeed: 80,    // m/s: slower than this in a climb, the nose eases down
    noseDrop: 0.5,    // radians per second of nose-down when slow (full at 10 m/s under slowSpeed)
  };

  // The paper glider (no engine): the old, slow numbers. It keeps its tail, which turns the
  // nose back to the flight path (stability), so a paper plane glides straight on its own.
  export const PAPER = {
    kq: 0.012, cd0: 0.06, kInduced: 0.03, clAlpha: 4.5, camber: 0.22, stall: 0.26,
    pitchRate: 1.1, rollRate: 2.0, maxPitch: 1.2, stability: 1.0, alphaGuard: 0.2, fin: 0, turnGain: 1,
    slowSpeed: 38, noseDrop: 0.5, bankMax: 0.6,
    mass: 1, maxThrust: 0, controlLag: 0.1, cruiseSpeed: 0, autoGain: 0,   // no engine
  };

  export interface Pilot {
    pitch: number;    // -1 nose down … +1 nose up (sets the rate of pitch)
    yaw: number;      // -1 roll left … +1 roll right (sets the rate of roll; the turn follows)
    throttle: number; // 0 … 1 (engine plane only)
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
    assist = false;   // the flight helper: stall guard and automatic speed
    private VX = 0;   // velocity, east, up and north (m/s)
    private VY = 0;
    private VZ = 0;
    private pCmd = 0; // the pitch and roll sticks after their lag
    private rCmd = 0;
    private holdH = NaN; // the height the helper holds, once the stick is let go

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
      this.pCmd = 0;
      this.rCmd = 0;
      this.holdH = NaN;
      const f = nose(pitch, yaw, 0);
      this.VX = speed * f[0];
      this.VY = speed * f[1];
      this.VZ = speed * f[2];
      this.throttle = throttle;
    }

    // Moves the plane by dt seconds. Returns true if it touched the ground.
    step(dtIn: number, pilot: Pilot, groundAt: (X: number, Z: number) => number): boolean {
      const dt = Math.min(dtIn, 1 / 30);
      const A: typeof AIR | typeof PAPER = this.engine ? AIR : PAPER;
      // The sticks reach their rate over controlLag seconds.
      const k = Math.min(1, dt / A.controlLag);
      this.pCmd += (clamp1(pilot.pitch) - this.pCmd) * k;
      this.rCmd += (clamp1(pilot.yaw) - this.rCmd) * k;
      this.pitch += this.pCmd * A.pitchRate * dt;
      this.pitch = Math.max(-A.maxPitch, Math.min(A.maxPitch, this.pitch));
      this.bank += this.rCmd * A.rollRate * dt;
      this.bank = Math.atan2(Math.sin(this.bank), Math.cos(this.bank));   // keep within a half turn either way

      const v = this.speed;
      if (this.engine) {
        let thr = clamp01(pilot.throttle);
        // Automatic speed: below cruise speed the engine adds power on its own.
        if (this.assist) thr = Math.max(thr, clamp01(thr + A.autoGain * (A.cruiseSpeed - v)));
        this.throttle = thr;
      }

      // The nose turns with the bank (a coordinated turn). Clamped so a bank near 90° stays finite.
      if (v > 1) {
        const t = Math.max(-5, Math.min(5, Math.tan(this.bank)));
        this.yaw += (A.turnGain * GRAVITY_M * t / Math.max(v, 40)) * dt;
      }

      const f = nose(this.pitch, this.yaw, this.bank);
      const u = upVector(this.pitch, this.yaw, this.bank);

      // The flight path, and the angle of attack: the nose above it, in the vertical plane.
      const vh = Math.hypot(this.VX, this.VZ);
      const gamma = v > 0.01 ? Math.atan2(this.VY, vh) : this.pitch;
      if (this.assist) {
        // Trim: with the pitch stick centred, the nose holds the angle that keeps the plane level.
        if (this.engine && Math.abs(this.pCmd) < 0.05 && v > 1) {
          // Altitude hold: the height at which the stick was let go is kept. The flight path
          // is steered back to it (a small slope per metre), and the nose sits at the trim angle above that path.
          if (Number.isNaN(this.holdH)) this.holdH = this.h;
          const cb = Math.max(0.2, Math.abs(Math.cos(this.bank)));
          const push = this.throttle * AIR.maxThrust * Math.sin(this.pitch);
          const need = ((GRAVITY_M - push) / (A.kq * v * v * cb) - A.camber) / A.clAlpha;
          const trim = Math.max(-0.1, Math.min(0.25, need));
          const wantPath = Math.max(-0.1, Math.min(0.1, 0.005 * (this.holdH - this.h)));
          this.pitch += (wantPath + trim - this.pitch) * Math.min(1, dt * 1.0);
        } else {
          this.holdH = NaN;
        }
        // Stall guard: the nose cannot be pulled (or pushed) past the guard angle. Full boost
        // lifts the guard, so a vertical climb is possible when asked for.
        const boost = clamp01((clamp01(pilot.throttle) - 0.7) / 0.3);   // the pilot's lever, not the automatic power
        // In a steep dive the helper lets the nose lead the path up to the stall angle, to pull out.
        const diving = this.engine && gamma < -0.35;
        const guard = diving ? AIR.stall - 0.02 : A.alphaGuard + (Math.PI / 2 - A.alphaGuard) * boost;
        const off = this.pitch - gamma;
        if (off > guard) this.pitch = gamma + guard;
        else if (off < -guard) this.pitch = gamma - guard;
        // Too slow in a climb: the nose eases down to win speed back.
        const slow = clamp01((A.slowSpeed - v) / 10);
        if (slow > 0 && this.pitch > 0) this.pitch -= A.noseDrop * slow * dt;
      }
      if (!this.engine && v > 0.01) this.pitch -= PAPER.stability * (this.pitch - gamma) * dt;   // the paper glider's tail
      const alpha = this.pitch - gamma;
      this.alpha = alpha;

      const a = Math.abs(alpha);
      this.stalled = a > A.stall;
      let cl = A.camber + A.clAlpha * alpha;
      if (this.stalled) {
        const sign = Math.sign(alpha);
        cl = sign * A.clAlpha * A.stall * Math.max(0.3, 1 - (a - A.stall) * 3);
      }

      const q = A.kq * v * v;
      const liftMag = v > 1 ? q * cl : 0;
      const dragMag = q * (A.cd0 + A.kInduced * cl * cl);

      // Unit vectors: along the velocity, and the lift direction (the top of the wings, across the velocity).
      const ux0 = v > 0.01 ? this.VX / v : f[0];
      const uy0 = v > 0.01 ? this.VY / v : f[1];
      const uz0 = v > 0.01 ? this.VZ / v : f[2];
      const along = u[0] * ux0 + u[1] * uy0 + u[2] * uz0;
      let lx = u[0] - along * ux0, ly = u[1] - along * uy0, lz = u[2] - along * uz0;
      const ll = Math.hypot(lx, ly, lz) || 1;
      lx /= ll; ly /= ll; lz /= ll;

      const thrustMag = this.engine ? this.throttle * A.maxThrust : 0;
      this.thrust = [f[0] * thrustMag, f[1] * thrustMag];
      this.lift = [lx * liftMag, ly * liftMag];
      this.drag = [-ux0 * dragMag, -uy0 * dragMag];
      this.weight = [0, -A.mass * GRAVITY_M];

      const ax = f[0] * thrustMag + lx * liftMag - ux0 * dragMag;
      const ay = f[1] * thrustMag + ly * liftMag - uy0 * dragMag - A.mass * GRAVITY_M;
      const az = f[2] * thrustMag + lz * liftMag - uz0 * dragMag;
      // The fin: the velocity's sideways part (across the nose, level) is pulled back, so the
      // plane goes where it points instead of sliding on.
      let sx = 0, sz = 0;
      if (this.engine && A.fin > 0) {
        const hn = Math.hypot(f[0], f[2]) || 1;
        const nx = f[0] / hn, nz = f[2] / hn;
        const side = this.VX * nz - this.VZ * nx;   // sideways speed, + to the nose's right-hand side
        sx = -A.fin * side * nz;
        sz = A.fin * side * nx;
      }
      this.VX += (ax + sx) * dt;
      this.VY += ay * dt;
      this.VZ += (az + sz) * dt;

      // Move along the velocity.
      this.X += this.VX * dt;
      this.Z += this.VZ * dt;
      this.h += this.VY * dt;

      const ground = groundAt(this.X, this.Z);
      if (this.h <= ground) {
        this.h = ground;
        return true;
      }
      return false;
    }
  }

  // The nose, as a unit vector (east, up, north), for a pitch, heading and bank.
  function nose(pitch: number, yaw: number, bank: number): [number, number, number] {
    return [Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), Math.cos(pitch) * Math.cos(yaw)];
  }

  // The top of the wings: the nose's up direction, turned by the bank.
  function upVector(pitch: number, yaw: number, bank: number): [number, number, number] {
    // Level, with the nose at the pitch: the up direction on the nose's side.
    const u0: [number, number, number] = [-Math.sin(pitch) * Math.sin(yaw), Math.cos(pitch), -Math.sin(pitch) * Math.cos(yaw)];
    const r0: [number, number, number] = [Math.cos(yaw), 0, -Math.sin(yaw)];   // right, level
    const cb = Math.cos(bank), sb = Math.sin(bank);
    return [u0[0] * cb + r0[0] * sb, u0[1] * cb + r0[1] * sb, u0[2] * cb + r0[2] * sb];
  }

  function clamp01(v: number): number {
    return Math.max(0, Math.min(1, v));
  }

  function clamp1(v: number): number {
    return Math.max(-1, Math.min(1, v));
  }
}
