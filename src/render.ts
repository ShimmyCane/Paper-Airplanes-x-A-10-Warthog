// Drawing the world: a modern 2.5D look.
//
//  1. The sky and the ground are painted pixel by pixel. Each screen pixel casts a ray from
//     the camera; rays that go up colour the sky (a gradient, the sun, far mountains), rays
//     that go down hit the flat ground and take its colour there (fields, towns, roads,
//     rails, lakes, forest floor, the sea with surf), with drifting cloud shadows, and fade
//     into the haze with distance.
//  2. Clouds are soft billboards high in the air.
//  3. Every object is a voxel model drawn by sprite stacking (see voxel.ts), sorted far to
//     near, each with a shadow of its own shape cast away from the sun.
//  4. Effects on top: fire, smoke, sparks, tracers, engine glow, then the plane, a lens
//     flare when the sun is in view, and a soft vignette.
namespace PA {
  const FOCAL = 240;          // pixels: how big a metre looks at distance one
  const CAM_BACK = 26;        // metres behind the plane
  const CAM_UP = 8;           // metres above the plane
  const TILT = 0.2;           // radians the camera looks down
  const ROLL_FOLLOW = 0.4;    // the camera follows this share of the bank; the plane shows the rest
  const PLANE_SCREEN_Y = 0.72;
  const FOG = 1150;           // metres: how quickly distance fades into the haze
  const OBJECT_SCALE = 1.5;   // models are drawn half again larger than life, so they read well
  const FAR_LOD = 450;        // beyond this the ground is painted every other pixel
  const DETAIL_NEAR = 260;    // fine ground detail fades out by this distance
  const LANE_Z0 = 150, LANE_X0 = 60;   // where the country lanes cross the origin
  const TREE_RANGE = 11;      // forest squares drawn each way (40 m squares)

  // The light this frame, set by setLight(): the sun (its direction and colour), the sky palette,
  // and the object shadows' stretch: metres along the ground per metre of height, away from the sun.
  let L: Light = lightAt(START_HOUR);
  let SHADOW_X = 0, SHADOW_Z = 0;
  let shadowsOn = true;
  let tintTint: RGB = [1, 1, 1];
  let WX = WEATHER.clear;     // this flight's weather
  let WINDV: [number, number] = [WIND.X, WIND.Z];   // this map's wind
  let tintKey = '';
  let tintSet: { [name: string]: Model } = {};
  const tintSets = new Map<string, { [name: string]: Model }>();
  // The model as the light makes it: slices multiplied by the tint, cached per light key.
  function litModel(name: string): Model {
    const hit = tintSet[name];
    if (hit) return hit;
    const base = model(name);
    const full = tintTint.every(v => v >= 0.97);
    const m = full ? base : { ...base, slices: base.slices.map(cv => (cv ? tintCanvas(cv, tintTint) : null)) };
    tintSet[name] = m;
    return m;
  }

  function tintCanvas(src: HTMLCanvasElement, tint: RGB): HTMLCanvasElement {
    const cv = document.createElement('canvas');
    cv.width = src.width; cv.height = src.height;
    const x = cv.getContext('2d');
    if (!x) return src;
    x.drawImage(src, 0, 0);
    x.globalCompositeOperation = 'multiply';
    x.fillStyle = 'rgb(' + Math.round(tint[0] * 255) + ',' + Math.round(tint[1] * 255) + ',' + Math.round(tint[2] * 255) + ')';
    x.fillRect(0, 0, cv.width, cv.height);
    x.globalCompositeOperation = 'destination-in';   // keep the model's own outline and transparency
    x.drawImage(src, 0, 0);
    return cv;
  }

  function setLight(g: Game): void {
    const base = g.light;
    WX = WEATHER[g.weather];
    WINDV = g.wind;
    // Weather: a storm dims the sun and the sky light, and dust turns the haze brown.
    const storm = WX.storm, dust = WX.dust ? 0.75 : 0;
    const horizon = base.horizon.map((v, k) => v + ([205, 170, 120][k] - v) * dust) as RGB;
    L = { ...base, direct: base.direct * (1 - 0.4 * storm), horizon, ambient: base.ambient.map(v => v * (1 - 0.35 * storm)) as RGB };
    // Objects take the light's tint (quantised, so the cache is reused as the sun moves).
    const tint = lightTint(L);
    const key = tint.map(v => Math.round(v * 12)).join(',');
    if (key !== tintKey) {
      tintKey = key;
      tintSet = tintSets.get(key) ?? {};
      if (!tintSets.has(key)) {
        if (tintSets.size >= 6) tintSets.delete(tintSets.keys().next().value as string);
        tintSets.set(key, tintSet);
      }
      tintTint = tint;
    }
    const el = Math.max(3, L.el) * Math.PI / 180;
    const hz = Math.hypot(L.sun[0], L.sun[2]) || 1;
    const stretch = 1 / Math.tan(el);
    SHADOW_X = -(L.sun[0] / hz) * stretch;
    SHADOW_Z = -(L.sun[2] / hz) * stretch;
    shadowsOn = L.el > 2;
  }

  // Colours (red, green, blue).

  // Camera placement for each view: how far behind the plane, how high, how far it looks down.
  const VIEWS = {
    chase: { back: CAM_BACK, up: CAM_UP, tilt: TILT },
    top: { back: 4, up: 110, tilt: 1.35 },
    cockpit: { back: -1.5, up: 1.4, tilt: 0.02 },
  };

  // A drone is small, so its camera sits close: chase just behind and above, top-down lower,
  // and the cockpit view becomes the FPV camera on the frame, tilted up as racing cameras are.
  const DRONE_VIEWS = {
    chase: { back: 5.5, up: 1.8, tilt: 0.16 },
    top: { back: 1.5, up: 32, tilt: 1.35 },
    cockpit: { back: -0.15, up: 0.08, tilt: 0.1 },
  };

  interface Cam {
    px: number; py: number; pz: number;           // camera position
    rx: number; ry: number; rz: number;           // right
    ux: number; uy: number; uz: number;           // up
    fx: number; fy: number; fz: number;           // forward
    roll: number;                                 // screen rotation of "up" (canvas, clockwise)
    yaw: number;                                  // the camera's heading
  }

  // The chase camera lags the plane. Its heading, pitch and bank ease toward the plane's over a
  // fraction of a second, so a quick turn or a climb is seen a moment late. Its pitch follows only
  // part of the nose (PITCH_FOLLOW), so the camera stays biased toward the horizon: pointing straight
  // up, it turns up slowly and only part of the way; straight down, it sinks slowly.
  const CHASE_LAG = { yaw: 0.5, pitch: 0.9, bank: 0.35 };   // seconds to close most of the gap
  const PITCH_FOLLOW = 0.55;                                 // the share of the nose's pitch the camera takes
  // Past a quarter turn the camera eases back to level, so a plane that rolls right over does not
  // take the camera with it (and there is no jump where the bank goes from +180 to -180 degrees).
  const foldBank = (b: number) => (Math.abs(b) <= Math.PI / 2 ? b : Math.sign(b) * (Math.PI - Math.abs(b)));
  const TRICK_SHOW = 0.3;     // the share of a barrel roll's coil seen as the plane moving on the screen; the camera follows the rest
  const chase = { t: NaN, yaw: 0, pitch: 0, bank: 0 };
  function updateChase(g: Game): void {
    const p = g.plane;
    const dt = g.time - chase.t;
    chase.t = g.time;
    if (!(dt > 0 && dt < 0.5)) {                     // first frame, a new flight, or a jump: snap to the plane
      chase.yaw = p.yaw; chase.pitch = PITCH_FOLLOW * p.pitch; chase.bank = foldBank(p.bank);
      return;
    }
    const ease = (tau: number) => 1 - Math.exp(-dt / tau);
    const dyaw = Math.atan2(Math.sin(p.yaw - chase.yaw), Math.cos(p.yaw - chase.yaw));
    chase.yaw += dyaw * ease(CHASE_LAG.yaw);
    chase.pitch += (PITCH_FOLLOW * p.pitch - chase.pitch) * ease(CHASE_LAG.pitch);
    chase.bank += (foldBank(p.bank) - chase.bank) * ease(CHASE_LAG.bank);
  }

  function makeCam(g: Game): Cam {
    const p = g.plane;
    const drone = g.settings.mode === 'drone';
    const fpv = drone && g.settings.view === 'cockpit';
    // The jet and the paper plane's chase camera lag the plane; drones and the other views do not.
    const lagged = !drone && g.settings.view === 'chase';
    if (lagged) updateChase(g);
    const yawC = lagged ? chase.yaw : p.yaw;
    const bankC = lagged ? chase.bank : p.bank;
    const pitchC = lagged ? chase.pitch : 0;
    const v0 = (drone ? DRONE_VIEWS : VIEWS)[g.settings.view];
    // The FPV camera: camera and military drones hold it level on a gimbal; on the hobby and
    // racing quads it is bolted to the frame (the racer's tilted up), so it tips and rolls with it.
    const kind = drone ? (p as Drone).kind : 'camera';
    const gimbal = kind === 'camera' || kind === 'military';
    const v = fpv ? { back: v0.back, up: v0.up, tilt: gimbal ? 0.1 : (kind === 'racer' ? -0.35 : -0.08) - p.pitch } : { back: v0.back, up: v0.up, tilt: v0.tilt - pitchC };
    const sinY = Math.sin(yawC), cosY = Math.cos(yawC);
    const hx = sinY, hz = cosY;             // horizontal forward
    const rhx = cosY, rhz = -sinY;          // horizontal right
    const gapX = lagged ? p.swingX * TRICK_SHOW : 0, gapH = lagged ? p.swingH * TRICK_SHOW : 0;
    const px = p.X - hx * v.back - rhx * gapX;
    const py = p.h + v.up - gapH;
    const pz = p.Z - hz * v.back - rhz * gapX;
    // Look down by the view's tilt, then roll with part of the bank (a right bank rolls the
    // camera right, so the land tips the other way). The top view stays level.
    const roll = g.settings.view === 'top' ? 0 : fpv ? (gimbal ? 0 : -p.bank) : -(drone ? 0.3 : ROLL_FOLLOW) * (lagged ? bankC : foldBank(bankC)) - (lagged ? 0 : p.spin);
    const ct = Math.cos(v.tilt), st = Math.sin(v.tilt);
    const fx = hx * ct, fy = -st, fz = hz * ct;
    const u0x = hx * st, u0y = ct, u0z = hz * st;
    const cb = Math.cos(roll), sb = Math.sin(roll);
    const rx = rhx * cb + u0x * sb, ry = u0y * sb, rz = rhz * cb + u0z * sb;
    const ux = u0x * cb - rhx * sb, uy = u0y * cb, uz = u0z * cb - rhz * sb;
    return { px, py, pz, rx, ry, rz, ux, uy, uz, fx, fy, fz, roll, yaw: yawC };
  }

  // World point → screen point and depth, or null if it is behind the camera.
  function project(c: Cam, X: number, h: number, Z: number): [number, number, number] | null {
    const dx = X - c.px, dy = h - c.py, dz = Z - c.pz;
    const zc = dx * c.fx + dy * c.fy + dz * c.fz;
    if (zc < 1) return null;
    const xc = dx * c.rx + dy * c.ry + dz * c.rz;
    const yc = dx * c.ux + dy * c.uy + dz * c.uz;
    return [W / 2 + (FOCAL * xc) / zc, H / 2 - (FOCAL * yc) / zc, zc];
  }

  // ---- 1. Sky and ground, pixel by pixel ----------------------------------------------

  // The slow-changing fields (wild land, region, a little variation, the land's height and slope)
  // are kept on grids, so each pixel reads four stored corners instead of working them out.
  // The near grid (8 m cells, 4 km across) serves the ground close to the plane. The far grid
  // (32 m cells, 16 km across) serves the ground beyond FAR_FIELDS: the near grid cannot hold the
  // whole horizon, so far pixels evicted each other and regenerated their cells every frame.
  const FAR_FIELDS = 2000;     // metres
  let simpleLook = false;      // the Simple look (a setting): coarse ground, no cloud shadows
  const HAZE_END = 6000;       // metres: beyond this the haze (FOG) makes the ground the horizon colour
  // Each cell keeps its fields side by side in one array of 8 numbers: the wild land, the region,
  // a little variation, the height, the slope east and north, and the cell tags. Side by side,
  // four corners read four lines of memory instead of twenty-four.
  const CELL = 8, F_WILD = 0, F_REGION = 1, F_VAR = 2, F_HILL = 3, F_SX = 4, F_SZ = 5, F_TX = 6, F_TZ = 7;
  interface FieldGrid { cell: number; mask: number; shift: number; data: Float32Array; }
  function makeGrid(cell: number, n: number): FieldGrid {
    const data = new Float32Array(n * n * CELL);
    for (let k = 0; k < n * n; k++) { data[k * CELL + F_TX] = 2e9; }   // no cell stored yet
    return { cell, mask: n - 1, shift: Math.round(Math.log2(n)), data };
  }
  const NEAR = makeGrid(8, 512), FAR = makeGrid(32, 512);

  // The slot for cell (ix, iz), generated if it is not stored yet. Returns the offset of its fields.
  function gridCell(G: FieldGrid, ix: number, iz: number): number {
    const k = ((ix & G.mask) + ((iz & G.mask) << G.shift)) * CELL;
    const d = G.data;
    if (d[k + F_TX] !== ix || d[k + F_TZ] !== iz) {
      d[k + F_TX] = ix;
      d[k + F_TZ] = iz;
      const X = ix * G.cell, Z = iz * G.cell;
      d[k + F_WILD] = wildValue(X, Z);
      d[k + F_REGION] = regionValue(X, Z);
      d[k + F_VAR] = hash2(ix, iz);
      d[k + F_HILL] = groundAt(X, Z);
      d[k + F_SX] = (groundAt(X + 4, Z) - groundAt(X - 4, Z)) / 8;
      d[k + F_SZ] = (groundAt(X, Z + 4) - groundAt(X, Z - 4)) / 8;
    }
    return k;
  }

  // The coast, stored every 8 m of Z.
  const cTag = new Int32Array(4096).fill(0x7fffffff);
  const cVal = new Float32Array(4096);
  function coastAt(Z: number): number {
    const iz = Math.floor(Z / 8), f = Z / 8 - iz;
    const k0 = iz & 4095, k1 = (iz + 1) & 4095;
    if (cTag[k0] !== iz) { cTag[k0] = iz; cVal[k0] = coastX(iz * 8); }
    if (cTag[k1] !== iz + 1) { cTag[k1] = iz + 1; cVal[k1] = coastX((iz + 1) * 8); }
    return cVal[k0] + (cVal[k1] - cVal[k0]) * f;
  }

  // Haze by distance, worked out once (every 4 m up to 8 km).
  const FOG_LUT = (() => {
    const t = new Float32Array(2001);
    for (let i = 0; i <= 2000; i++) t[i] = 1 - Math.exp(-(i * 4) / FOG);
    return t;
  })();
  function fogAt(dist: number): number {
    const i = dist * 0.25;
    return i >= 2000 ? FOG_LUT[2000] : FOG_LUT[i | 0];
  }

  function pack(r: number, g: number, b: number): number {
    return (0xff000000 | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) | 0;
  }
  // The fields at one point, smoothly between the stored grid corners. far picks the coarse grid.
  // Kept in a typed array, so the numbers are not boxed on every pixel.
  // Order: wild, region, var, hill, slopeX, slopeZ.
  const FV = new Float64Array(6);
  function readFields(X: number, Z: number, far = false): void {
    const G = far ? FAR : NEAR;
    const d = G.data;
    const gx = X / G.cell, gz = Z / G.cell;
    const ix = Math.floor(gx), iz = Math.floor(gz);
    const tx = gx - ix, tz = gz - iz;
    const a = gridCell(G, ix, iz), b = gridCell(G, ix + 1, iz);
    const c = gridCell(G, ix, iz + 1), e = gridCell(G, ix + 1, iz + 1);
    const w00 = (1 - tx) * (1 - tz), w10 = tx * (1 - tz), w01 = (1 - tx) * tz, w11 = tx * tz;
    FV[0] = d[a + F_WILD] * w00 + d[b + F_WILD] * w10 + d[c + F_WILD] * w01 + d[e + F_WILD] * w11;
    FV[1] = d[a + F_REGION] * w00 + d[b + F_REGION] * w10 + d[c + F_REGION] * w01 + d[e + F_REGION] * w11;
    FV[2] = d[a + F_VAR] * w00 + d[b + F_VAR] * w10 + d[c + F_VAR] * w01 + d[e + F_VAR] * w11;
    FV[3] = d[a + F_HILL] * w00 + d[b + F_HILL] * w10 + d[c + F_HILL] * w01 + d[e + F_HILL] * w11;
    FV[4] = d[a + F_SX] * w00 + d[b + F_SX] * w10 + d[c + F_SX] * w01 + d[e + F_SX] * w11;
    FV[5] = d[a + F_SZ] * w00 + d[b + F_SZ] * w10 + d[c + F_SZ] * w01 + d[e + F_SZ] * w11;
  }

  function mod(a: number, n: number): number {
    return a - Math.floor(a / n) * n;
  }

  // The ground's colour at (X, Z), seen along the unit ray (dx, dy, dz) from distance dist.
  // The island and city theatres (and their zones in the free-for-all) paint their own ground.
  // Returns null in the countryside, where the country painter below does the work.
  function theatreGround(X: number, Z: number, t: number): [number, number, number, boolean] | null {
    const th = theatreAt(X, Z);
    if (isCountryTh(th)) return null;
    if (onRunway(X, Z)) {
      if (Math.abs(X) < 0.4 && mod(Z, 16) < 8) return [240, 236, 224, false];   // centre line
      return [96, 100, 108, false];
    }
    if (th === 'island') {
      const h = islandH(X, Z);
      if (h < 0.5) {
        // Sea: surf moving in the first 12 m off the shore only, then shallow to deep blue out to 60 m.
        const d = shoreDepth(X, Z);
        if (d < 12 && Math.sin(t * 2.2 + Z * 0.08 + X * 0.05) > 0) return [246, 248, 244, false];
        const deep = Math.min(1, d / 60);
        return [112 - 52 * deep, 200 - 60 * deep, 228 - 22 * deep, true];
      }
      if (h < 1.5) return [238, 222, 172, false];                             // beach
      const m = 0.9 + 0.2 * hash2(Math.floor(X / 24), Math.floor(Z / 24));
      return [120 * m, 178 * m, 90 * m, false];                              // grass
    }
    if (th === 'desert') {
      // Sand, with the dune crests a shade paler and a little mottling.
      const m = 0.92 + 0.14 * noise2(X / 40 + 3.1, Z / 40 - 2.2);
      const crest = Math.sin(X * 0.09 + Z * 0.035) > 0.7 ? 1.06 : 1;
      return [222 * m * crest, 186 * m * crest, 124 * m * crest, false];
    }
    if (th === 'mountain') {
      const o = originOf('mountain');
      if (Math.abs(X - o.x) < 7) return [62, 62, 66, false];                 // the valley road
      const h = groundAt(X, Z);
      if (h > 230) return [240, 244, 248, false];                             // snow on the peaks
      if (h > 140) return [128, 124, 120, false];                             // bare rock
      const m = 0.9 + 0.2 * hash2(Math.floor(X / 30), Math.floor(Z / 30));
      return [104 * m, 150 * m, 82 * m, false];                               // grass and scrub
    }
    if (th === 'river') {
      if (bridgeAt(X, Z)) return mod(Z, 3) < 0.5 ? [150, 120, 88, false] : [120, 96, 70, false];   // the planks
      const d = riverD(X, Z);
      if (d < RIVER_HALF) {
        return [60, 118, 158, true];
      }
      if (d < RIVER_HALF + 14) return [196, 176, 128, false];                 // the sand of the bank
      const m = 0.85 + 0.3 * hash2(Math.floor(X / 12), Math.floor(Z / 12));
      return [46 * m, 104 * m, 56 * m, false];                                // jungle
    }
    if (th === 'harbour') {
      const o = originOf('harbour');
      const u = X - o.x, v = Z - o.z, q = quayU(v);
      if (u > q) {
        // The harbour's sea, shallow by the quay and deep out.
        const deep = Math.min(1, (u - q) / 90);
        if (u - q < 6 && Math.sin(t * 2.2 + v * 0.08) > -0.2) return [246, 248, 246, false];
        return [112 - 40 * deep, 196 - 50 * deep, 226 - 20 * deep, true];
      }
      if (u > q - 40) return mod(v, 12) < 1 ? [120, 118, 114, false] : [176, 172, 164, false];   // the quay, with joints
      const m = 0.9 + 0.2 * hash2(Math.floor(X / 24), Math.floor(Z / 24));
      return [120 * m, 170 * m, 96 * m, false];
    }
    // City: streets every 120 m from its origin, the trench band, and blocks of parks and paving.
    const o = THEATRE.active === 'free' ? CITY_FREE : CITY_ORIGIN;
    const u = X - o.x, v = Z - o.z;
    if (Math.abs(v - TRENCH_DZ) < 6 && Math.abs(u) < TRENCH_HALF) {
      return mod(u, 8) < 4 ? [206, 186, 140, false] : [120, 104, 84, false];   // sandbags and the trench floor
    }
    if (mod(u, 120) < 9 || mod(v, 120) < 9) return [150, 150, 156, false];     // streets
    if (hash2(Math.floor(u / 120), Math.floor(v / 120)) < 0.22) return [120, 170, 96, false];   // a park
    return [196, 192, 184, false];                                              // paving
  }

  function groundColor(X: number, Z: number, dist: number, dx: number, dy: number, dz: number, t: number): number {
    const fog = fogAt(dist);
    if (fog > 0.985) return pack(L.horizon[0], L.horizon[1], L.horizon[2]);
    readFields(X, Z, dist > FAR_FIELDS || simpleLook);
    const fWild = FV[0], fRegion = FV[1], fVar = FV[2], fHill = FV[3], fSlopeX = FV[4], fSlopeZ = FV[5];
    const near = Math.max(0, 1 - dist / DETAIL_NEAR);
    let r = 0, g = 0, b = 0;
    let water = false;
    const coast = coastAt(Z);
    const seaD = X - coast;

    const tg = theatreGround(X, Z, t);
    if (tg) { r = tg[0]; g = tg[1]; b = tg[2]; water = tg[3]; }
    else if (seaD > -24) {
      // The coast: a sand beach, then surf, shallows and the deep sea.
      if (seaD < 0) { r = 238; g = 222; b = 172; }
      else {
        water = true;
        const deep = Math.min(1, seaD / 90);
        r = 112 - 62 * deep; g = 200 - 62 * deep; b = 228 - 22 * deep;
        if (seaD < 5 && Math.sin(t * 2.2 + Z * 0.08 + seaD * 0.9) > -0.2) { r = 248; g = 250; b = 246; water = false; }
      }
    } else {
      const halfW = roadHalf(Z);
      const lakeHere = fWild > LAKE_LEVEL && fHill < 0.05;   // lakes lie on the low ground only
      const roadD = Math.abs(X - roadX(Z)), railD = Math.abs(X - RAIL_X);
      // Country lanes: a loose grid, east-west every 430 m and north-south every 510 m, in farm and open land.
      const laneZ = Math.abs(mod(Z - LANE_Z0 + 215, 430) - 215), laneX = Math.abs(mod(X - LANE_X0 + 255, 510) - 255);
      const laneD = Math.min(laneZ, laneX);
      if (roadD < halfW + 1.6) {
        if (roadD > halfW) { r = 196; g = 184; b = 160; }
        else if (lakeHere) {
          // A bridge: a plank deck over the water, with a rail on each side.
          r = 170; g = 150; b = 122;
          if (roadD > halfW - 1.1) { r = 96; g = 90; b = 84; }
          if (mod(Z, 3) < 0.4) { r *= 0.92; g *= 0.92; b *= 0.92; }
        }
        else {
          r = 116; g = 121; b = 130;
          if (roadD > halfW - 1.2 && roadD < halfW - 0.6) { r = 236; g = 236; b = 230; }
          if (roadD < 0.35 && mod(Z, 16) < 8) { r = 244; g = 214; b = 112; }
        }
      } else if (railD < 2.4) {
        r = 172; g = 162; b = 146;
        if (laneZ < 2.8) {
          // A level crossing: the lane runs over the line on white and grey planks.
          r = 226; g = 224; b = 218;
          if (mod(X, 1.1) < 0.5) { r = 128; g = 124; b = 120; }
        } else {
          if (railD < 1.8 && mod(Z, 1.5) < 0.55) { r = 118; g = 90; b = 68; }
          if (railD > 0.62 && railD < 0.86) { r = 88; g = 94; b = 100; }
        }
      } else if (railD < 3.8) {
        // Ballast: the gravel either side of the track, speckled.
        const stone = hash2(Math.floor(X * 3), Math.floor(Z * 3));
        r = 188 - 14 * stone; g = 178 - 14 * stone; b = 162 - 12 * stone;
      } else if (laneD < 3.6 && fRegion < 0.66 && fWild < FOREST_LEVEL) {
        if (laneD < 2.8) {
          // The lane: warm grey tarmac, a pale edge line each side.
          r = 206; g = 196; b = 176;
          if (laneD > 1.9) { r = 238; g = 232; b = 216; }
        } else {
          r = 150; g = 196; b = 112;                                      // the verge
        }
      } else if (fRegion < 0.42 && fWild < FOREST_LEVEL && pondAt(X, Z) > 0) {
        // A pond in the fields: water with a sandy rim.
        if (pondAt(X, Z) === 2) { r = 236; g = 220; b = 168; }
        else { water = true; r = 116; g = 196; b = 220; }
      } else if (lakeHere && roadD > 30 && railD > 20) {
        water = true;
        const deep = Math.min(1, (fWild - LAKE_LEVEL) / 0.06);
        r = 104 - 40 * deep; g = 196 - 50 * deep; b = 222 - 10 * deep;
        if (fWild < LAKE_LEVEL + 0.006 && Math.sin(t * 2 + X * 0.21 + Z * 0.17) > 0) { r = 246; g = 249; b = 244; water = false; }
      } else if (fWild > LAKE_LEVEL - 0.018 && roadD > 30 && railD > 20) {
        r = 236; g = 220; b = 168;                                      // lake shore sand
      } else if (fWild > FOREST_LEVEL && roadD > 16 && railD > 10) {
        // Forest floor: deep green, mottled.
        const m = 0.88 + 0.24 * fVar;
        r = 112 * m; g = 170 * m; b = 92 * m;
      } else if (fRegion < 0.42) {
        // Farm fields: plots on a tilted grid, each its own crop and its own shade, sown in rows,
        // with hedges between them. The plots are smaller than a field, so the land reads as farmland.
        const pu = (X * 0.94 + Z * 0.34) / 36, pv = (Z * 0.94 - X * 0.34) / 26;
        const iu = Math.floor(pu), iv = Math.floor(pv);
        const fu = pu - iu, fv = pv - iv;
        const plot = hash2(iu + 977, iv - 311);
        const shade = 0.9 + 0.2 * hash2(iu - 53, iv + 211);            // each plot a little lighter or darker
        if (plot < 0.2) { r = 236; g = 208; b = 118; }                  // wheat
        else if (plot < 0.34) { r = 150; g = 206; b = 104; }            // green crop
        else if (plot < 0.44) { r = 182; g = 134; b = 92; }             // ploughed earth
        else if (plot < 0.54) { r = 206; g = 178; b = 120; }            // stubble
        else if (plot < 0.64) { r = 120; g = 158; b = 74; }             // maize
        else if (plot < 0.74) { r = 170; g = 216; b = 128; }            // meadow
        else if (plot < 0.82) { r = 246; g = 226; b = 80; }             // rapeseed
        else if (plot < 0.9) { r = 244; g = 214; b = 86; }              // sunflowers
        else { r = 186; g = 166; b = 222; }                             // lavender
        r *= shade; g *= shade; b *= shade;
        if (near > 0 && mod(fu * 22, 1) < 0.45) { r *= 0.9; g *= 0.9; b *= 0.9; }   // the rows
        if (fu < 0.03 || fv < 0.045) { r = 92; g = 150; b = 84; }        // hedges
        const far = Math.min(1, Math.max(0, (dist - 380) / 320));       // far away: an even field colour
        r += (186 - r) * far; g += (196 - g) * far; b += (120 - b) * far;
      } else if (fRegion > 0.66) {
        // Town: streets every 36 m, pavements, and lots of paving, gardens or car parks.
        const lx = mod(X, 36), lz = mod(Z, 36);
        if (lx < 5 || lz < 5) {
          r = 128; g = 132; b = 140;
          if ((lx < 5 && Math.abs(lx - 2.5) < 0.25 && mod(Z, 8) < 4) || (lz < 5 && Math.abs(lz - 2.5) < 0.25 && mod(X, 8) < 4)) { r = 236; g = 236; b = 228; }
        } else if (lx < 6.4 || lz < 6.4) { r = 210; g = 204; b = 194; }
        else {
          const lot = hash2(Math.floor(X / 36) + 401, Math.floor(Z / 36) - 77);
          if (lot < 0.45) { r = 214; g = 206; b = 192; }
          else if (lot < 0.8) { r = 150; g = 202; b = 118; }
          else { r = 172; g = 172; b = 178; }
        }
        const far = Math.min(1, Math.max(0, (dist - 380) / 320));
        r += (180 - r) * far; g += (180 - g) * far; b += (172 - b) * far;
      } else {
        // Open grass, gently varied.
        const m = 0.9 + 0.2 * fVar;
        r = 150 * m; g = 206 * m; b = 112 * m;
      }
      // High ground: rock on the upper slopes and on steep flanks, snow on the peaks.
      if (!water && fHill > 60) {
        const grad = Math.sqrt(fSlopeX * fSlopeX + fSlopeZ * fSlopeZ);
        const rockT = Math.min(1, Math.max(0, Math.max((fHill - 80) / 70, (grad - 0.3) / 0.25)));
        const snowT = Math.min(1, Math.max(0, (fHill - 190) / 40));
        const grit = 0.92 + 0.16 * hash2(Math.floor(X * 0.5), Math.floor(Z * 0.5));
        const rr = 124 * grit, rg = 116 * grit, rb = 108 * grit;
        r += (rr - r) * rockT; g += (rg - g) * rockT; b += (rb - b) * rockT;
        r += (244 - r) * snowT; g += (246 - g) * snowT; b += (250 - b) * snowT;
      }
      // Fine speckle near the camera (grass blades, gravel, crops).
      if (near > 0 && !water) {
        const s = (hash2(Math.floor(X * 0.8), Math.floor(Z * 0.8)) - 0.5) * 0.14 * near;
        r *= 1 + s; g *= 1 + s; b *= 1 + s;
      }
    }

    // Light: the sun's colour times how much of it reaches the ground (less under cloud), plus the
    // sky's own light. At night the ground goes dark; at dusk it takes the sky's warmth.
    const shade = L.direct > 0 && dist < 2600 && !simpleLook ? cloudShadowAt(X, Z) : 0;
    // Slopes catch more or less of the sun than flat ground does (the normal against the sun).
    const sy = L.sun[1] > 0.02 ? L.sun[1] : 0.02;
    const slopeLen = Math.sqrt(1 + fSlopeX * fSlopeX + fSlopeZ * fSlopeZ);
    const facing = (-fSlopeX * L.sun[0] + sy - fSlopeZ * L.sun[2]) / slopeLen / sy;
    const slopeK = Math.min(1.3, Math.max(0.35, 1 + (facing - 1) * 0.6));
    const lit = L.direct * (1 - shade) * slopeK;
    r *= (L.ambient[0] * 0.7 + (L.sunCol[0] / 255) * 0.5 * lit) * 1.1;
    g *= (L.ambient[1] * 0.7 + (L.sunCol[1] / 255) * 0.5 * lit) * 1.1;
    b *= (L.ambient[2] * 0.7 + (L.sunCol[2] / 255) * 0.5 * lit) * 1.1;

    if (water) {
      // Waves, the sky reflected at a low angle, and the sun glittering on the water.
      const wave = Math.sin(X * 0.11 + t * 1.3) * Math.sin(Z * 0.09 - t * 0.9) * 0.5 + Math.sin((X + Z) * 0.05 + t * 0.7) * 0.5;
      const k = 1 + wave * 0.06;
      r *= k; g *= k; b *= k;
      const q = 1 + dy, q2 = q * q, fres = q2 * q2 * q;
      // The sky the water mirrors: the horizon low down, blending to the zenith as the ray steepens.
      const up = Math.min(1, Math.max(0, -dy / 0.55)), upS = up * up * (3 - 2 * up), f = fres * 0.7;
      const sr = L.horizon[0] + (L.zenith[0] - L.horizon[0]) * upS, sg = L.horizon[1] + (L.zenith[1] - L.horizon[1]) * upS, sb = L.horizon[2] + (L.zenith[2] - L.horizon[2]) * upS;
      r += (sr - r) * f; g += (sg - g) * f; b += (sb - b) * f;
      const refl = dx * L.sun[0] + dy * L.sun[1] + dz * L.sun[2];
      if (refl > 0.94) {
        const u = (refl - 0.94) / 0.06, u2 = u * u;
        const glint = u2 * u2 * u2 * (0.5 + 0.5 * Math.sin(X * 1.7 + Z * 1.3 + t * 6));
        r += 255 * glint; g += 245 * glint; b += 220 * glint;
      }
    }

    // High ground stays clearer: the peaks do not fade into the haze as fast as the lowland does.
    const clear = 1 - 0.7 * Math.min(1, Math.max(0, (fHill - 90) / 120));
    const fogH = fog * clear;
    r += (L.horizon[0] - r) * fogH; g += (L.horizon[1] - g) * fogH; b += (L.horizon[2] - b) * fogH;
    return pack(Math.min(255, r), Math.min(255, g), Math.min(255, b));
  }

  // The sky along the unit ray: a gradient, a glow round the sun, the sun itself, far mountains.
  function skyColor(dx: number, dy: number, dz: number): number {
    const k = Math.min(1, Math.max(0, dy / 0.55));
    const s = k * k * (3 - 2 * k);
    let r = L.horizon[0] + (L.zenith[0] - L.horizon[0]) * s;
    let g = L.horizon[1] + (L.zenith[1] - L.horizon[1]) * s;
    let b = L.horizon[2] + (L.zenith[2] - L.horizon[2]) * s;
    const sun = dx * L.sun[0] + dy * L.sun[1] + dz * L.sun[2];
    if (sun > 0.3) {
      const s2 = sun * sun, s6 = s2 * s2 * s2, s12 = s6 * s6, s48 = s12 * s12 * s12 * s12;
      const wide = s6 * 0.22, glow = s48 * 0.55;
      r += (255 - r) * (wide + glow); g += (236 - g) * (wide + glow); b += (196 - b) * (wide + glow) * 0.7;
      if (sun > 0.9993) { r = 255; g = 252; b = 236; }
    }
    if (dy < 0.08) {
      // Mountain ridges far away on the horizon: a pale far ridge, a bluer near one.
      const az = Math.atan2(dx, dz);
      const far = 0.032 + 0.014 * Math.sin(3 * az + 1.3) + 0.01 * Math.sin(7 * az + 0.4) + 0.005 * Math.sin(17 * az + 2);
      const nearR = 0.016 + 0.01 * Math.sin(5 * az + 2.2) + 0.007 * Math.sin(11 * az + 1) + 0.003 * Math.sin(29 * az);
      if (dy < nearR) { r = 150; g = 172; b = 186; }
      else if (dy < far) {
        if (dy > far - 0.006) { r = 232; g = 238; b = 244; }        // snow on the peaks
        else { r = 182; g = 198; b = 214; }
      } else { return pack(r, g, b); }
      const hz = 0.45;
      r += (L.horizon[0] - r) * hz; g += (L.horizon[1] - g) * hz; b += (L.horizon[2] - b) * hz;
    }
    return pack(r, g, b);
  }

  let bg: ImageData | null = null;
  let bg32 = new Uint32Array(0);
  let bgCv: HTMLCanvasElement | null = null;          // the background at its paint scale
  let bgCtx: CanvasRenderingContext2D | null = null;
  let halfGround = false;     // set when a device is too slow: the ground is painted every other column

  // The horizon: for each bearing, the highest land (as an angle above the eye) and where it is.
  // Sky rays that pass under it are land, so a range beyond the ground rays still shows.
  const HB = 360;
  const horizAng = new Float32Array(HB), horizD = new Float32Array(HB);
  let horizX = NaN, horizZ = NaN, horizY = NaN, horizT = -1e9;
  function updateHorizon(c: Cam, t: number): void {
    if (Math.abs(c.px - horizX) < 40 && Math.abs(c.pz - horizZ) < 40 && Math.abs(c.py - horizY) < 20 && t - horizT < 0.8) return;
    horizX = c.px; horizZ = c.pz; horizY = c.py; horizT = t;
    for (let b = 0; b < HB; b++) {
      const az = (b + 0.5) / HB * Math.PI * 2;
      const sx = Math.sin(az), sz = Math.cos(az);
      let best = -10, bd = 0;
      for (let k = 0; k < 40; k++) {
        const d = 150 * Math.pow(90, k / 39);            // 150 m out to about 13 km, spaced by ratio
        const ang = Math.atan2(groundAt(c.px + sx * d, c.pz + sz * d) - c.py, d);
        if (ang > best) { best = ang; bd = d; }
      }
      horizAng[b] = best; horizD[b] = bd;
    }
  }

  function paintBackground(ctx: CanvasRenderingContext2D, g: Game, c: Cam): void {
    // The background is painted per device pixel: WD × HD of them, each a ray through the
    // camera. F is the focal length in device pixels.
    // Graphics level (1 bare minimum … 5 high-end) sets the paint scale PR: 0.5, 1 or RES (2), scaled up on the way out.
    // Level 1 is also flat: coarse ground and no cloud shadows.
    const level = Math.min(5, Math.max(1, Math.round(g.settings.graphics || 3)));
    simpleLook = level === 1;
    const PR = level <= 2 ? 0.5 : level === 3 ? 1 : RES;
    const hillPasses = level === 5 ? 2 : 1;   // the second hill check is the finest step; levels 1-4 skip it
    const WD = W * PR, HD = H * PR, F = FOCAL * PR;
    if (!bg || bg.width !== WD || bg.height !== HD) {
      bgCv = document.createElement('canvas');
      bgCv.width = WD; bgCv.height = HD;
      bgCtx = bgCv.getContext('2d')!;
      bg = bgCtx.createImageData(WD, HD);
      bg32 = new Uint32Array(bg.data.buffer);
    }
    const t = g.time;
    cloudLight();
    const camY = Math.max(1, c.py);
    const sunScreen = project(c, c.px + L.sun[0] * 8000, c.py + L.sun[1] * 8000, c.pz + L.sun[2] * 8000);
    const sunX = sunScreen ? sunScreen[0] * PR : 0, sunY = sunScreen ? sunScreen[1] * PR : 0;
    updateHorizon(c, t);
    for (let y = 0; y < HD; y++) {
      const by = (HD / 2 - (y + 0.5)) / F;
      const r0x = c.fx + by * c.ux, r0y = c.fy + by * c.uy, r0z = c.fz + by * c.uz;
      let prev = 0;
      const row = y * WD;
      for (let x = 0; x < WD; x++) {
        const ax = (x + 0.5 - WD / 2) / F;
        const dx = r0x + ax * c.rx, dy = r0y + ax * c.ry, dz = r0z + ax * c.rz;
        let col: number;
        if (dy < -0.0004) {
          const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
          // The ray meets the land where the land is, not at sea level: two steps onto the hill.
          let tt = -camY / dy;
          // Past the haze (HAZE_END) the ground is the horizon colour whatever the land is, so the land is not looked up.
          const passes = tt * len > HAZE_END ? 0 : hillPasses;
          for (let k = 0; k < passes; k++) {
            readFields(c.px + tt * dx, c.pz + tt * dz, tt * len > FAR_FIELDS || simpleLook);
            tt = Math.max(1, (FV[3] - camY) / dy);
          }
          const dist = tt * len;
          if ((x & 1) === 1 && (halfGround || dist > FAR_LOD)) { bg32[row + x] = prev; continue; }
          col = groundColor(c.px + tt * dx, c.pz + tt * dz, dist, dx / len, dy / len, dz / len, t);
          // From above a deck, the cloud lies between the camera and the ground: draw it over the land.
          if (c.py > CLOUD_LAYERS[0].base) col = skyClouds(c.px, c.py, c.pz, dx / len, dy / len, dz / len, col, dist);
        } else {
          // The open sky is smooth: work out one pixel in four, except near the horizon and the sun.
          const nearSun = sunScreen !== null && Math.abs(x - sunX) < 70 * PR && Math.abs(y - sunY) < 70 * PR;
          if (dy > 0.1 && !nearSun && ((x & 1) === 1 || (y & 1) === 1)) {
            bg32[row + x] = (x & 1) === 1 ? prev : bg32[row - WD + x];
            prev = bg32[row + x];
            continue;
          }
          const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
          const hd = Math.sqrt(dx * dx + dz * dz) || 1e-6;
          const hb = Math.floor((Math.atan2(dx, dz) + Math.PI) / (2 * Math.PI) * HB) % HB;
          if (dy / len < horizAng[hb] + 0.002 && horizAng[hb] > -0.5) {
            // Under the horizon's land: a range or hill beyond the ground rays, seen against the sky.
            const d = horizD[hb];
            const hx = c.px + (dx / hd) * d, hz = c.pz + (dz / hd) * d;
            col = groundColor(hx, hz, d * len / hd, dx / len, dy / len, dz / len, t);
          } else {
            col = skyColor(dx / len, dy / len, dz / len);
            col = skyClouds(c.px, c.py, c.pz, dx / len, dy / len, dz / len, col);
          }
        }
        bg32[row + x] = col;
        prev = col;
      }
    }
    if (PR === RES) {
      ctx.putImageData(bg, 0, 0);
    } else {
      // Fast: the small picture is stretched to the full canvas with no smoothing, like the pixel art.
      bgCtx!.putImageData(bg, 0, 0);
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(bgCv!, 0, 0, W * RES, H * RES);
      ctx.restore();
    }
  }

  // ---- Soft textures, made once -------------------------------------------------------

  function softDisc(size: number, stops: [number, string][]): HTMLCanvasElement {
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const x = cv.getContext('2d');
    if (!x) return cv;
    const grad = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    for (const [o, col] of stops) grad.addColorStop(o, col);
    x.fillStyle = grad;
    x.fillRect(0, 0, size, size);
    return cv;
  }

  let TEX: { mist: HTMLCanvasElement; glow: HTMLCanvasElement; fire: HTMLCanvasElement; smoke: HTMLCanvasElement; dust: HTMLCanvasElement; shadow: HTMLCanvasElement; vignette: HTMLCanvasElement } | null = null;

  function textures() {
    if (TEX) return TEX;
    const vig = document.createElement('canvas');
    vig.width = W * RES; vig.height = H * RES;
    const vx = vig.getContext('2d');
    if (vx) {
      const grad = vx.createRadialGradient(vig.width / 2, vig.height / 2, vig.height * 0.35, vig.width / 2, vig.height / 2, vig.width * 0.62);
      grad.addColorStop(0, 'rgba(20,24,40,0)');
      grad.addColorStop(1, 'rgba(20,24,40,0.32)');
      vx.fillStyle = grad;
      vx.fillRect(0, 0, vig.width, vig.height);
    }
    TEX = {
      mist: softDisc(64, [[0, 'rgba(255,255,255,0.85)'], [0.5, 'rgba(255,255,255,0.35)'], [1, 'rgba(255,255,255,0)']]),
      glow: softDisc(64, [[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,240,200,0.6)'], [1, 'rgba(255,200,120,0)']]),
      fire: softDisc(64, [[0, 'rgba(255,255,230,1)'], [0.3, 'rgba(255,200,90,0.9)'], [0.65, 'rgba(240,96,40,0.5)'], [1, 'rgba(200,40,20,0)']]),
      smoke: softDisc(64, [[0, 'rgba(120,118,124,0.75)'], [0.55, 'rgba(140,138,146,0.35)'], [1, 'rgba(150,150,156,0)']]),
      dust: softDisc(64, [[0, 'rgba(214,196,160,0.7)'], [1, 'rgba(214,196,160,0)']]),
      shadow: softDisc(64, [[0, 'rgba(24,30,46,0.45)'], [0.6, 'rgba(24,30,46,0.25)'], [1, 'rgba(24,30,46,0)']]),
      vignette: vig,
    };
    return TEX;
  }

  // A model's footprint as a soft dark shape (for its shadow on the ground).
  const silhouettes: { [name: string]: HTMLCanvasElement } = {};
  function silhouette(name: string): HTMLCanvasElement {
    if (silhouettes[name]) return silhouettes[name];
    const m = model(name);
    const cv = document.createElement('canvas');
    cv.width = m.w; cv.height = m.l;
    const x = cv.getContext('2d');
    if (x) {
      for (const s of m.slices) if (s) x.drawImage(s, 0, 0);
      x.globalCompositeOperation = 'source-in';
      x.fillStyle = 'rgb(24,30,46)';
      x.fillRect(0, 0, m.w, m.l);
    }
    silhouettes[name] = cv;
    return cv;
  }

  // ---- 2. Clouds: three layers over the land, lit by the sun, casting shadows on the ground ----
  //
  // Each layer's density (light.ts, from the Generate Clouds noise) is sampled on a grid of cells
  // round the camera, every few frames. A sky ray that meets a layer, and a ground point whose sun
  // ray does, read the grid: a few lookups per pixel. A layer seen from above shows its top (bright,
  // sun-lit); seen from below it shows its underside (greyer, in its own shade).

  const cloudGrids: Float32Array[] = CLOUD_LAYERS.map(l => new Float32Array(l.n * l.n));
  const cgX0: number[] = CLOUD_LAYERS.map(() => 0), cgZ0: number[] = CLOUD_LAYERS.map(() => 0);
  let cgT = -1e9, cgKey = '';

  function updateClouds(t: number, camX: number, camZ: number): void {
    const key = WX.cover + ',' + WX.wind + ',' + WINDV[0].toFixed(2) + ',' + WINDV[1].toFixed(2);
    let needs = t !== cgT && Math.abs(t - cgT) >= 0.4 || key !== cgKey;
    CLOUD_LAYERS.forEach((l, li) => {
      const half = (l.n * l.cell) / 2;
      if (Math.abs(camX - cgX0[li] - half) > 600 || Math.abs(camZ - cgZ0[li] - half) > 600) needs = true;
    });
    if (!needs) return;
    CLOUD_LAYERS.forEach((l, li) => {
      const half = (l.n * l.cell) / 2;
      cgX0[li] = Math.round((camX - half) / l.cell) * l.cell;
      cgZ0[li] = Math.round((camZ - half) / l.cell) * l.cell;
      const grid = cloudGrids[li];
      for (let j = 0; j < l.n; j++) {
        for (let i = 0; i < l.n; i++) {
          grid[j * l.n + i] = cloudDensityLayer(cgX0[li] + i * l.cell, cgZ0[li] + j * l.cell, t, WX.cover, WX.wind, l, WINDV);
        }
      }
    });
    cgT = t;
    cgKey = key;
  }

  // The density of layer li at (X, Z): bilinear in its grid, faded to nothing at the grid's edge.
  function cloudAt(li: number, X: number, Z: number): number {
    const l = CLOUD_LAYERS[li];
    const fx = (X - cgX0[li]) / l.cell, fz = (Z - cgZ0[li]) / l.cell;
    if (fx < 0 || fz < 0 || fx >= l.n - 1 || fz >= l.n - 1) return 0;
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const k = j * l.n + i, g = cloudGrids[li];
    const a = g[k], b = g[k + 1], c = g[k + l.n], d = g[k + l.n + 1];
    const edge = smooth01(Math.min(fx, l.n - 1 - fx, fz, l.n - 1 - fz) * l.cell / 900);
    return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * edge;
  }

  // The sun's ground direction and the shadow offsets of the low and middle layers. Both depend
  // only on the sun, so they are worked out once a frame (setCloudShadow), not per pixel.
  const SUNH = new Float64Array(2);
  const CS = new Float64Array(4);   // (X, Z) offset of layer 0, then of layer 1
  function setCloudShadow(): void {
    const el = Math.max(2, L.el) * Math.PI / 180;
    const hz = Math.hypot(L.sun[0], L.sun[2]) || 1;
    SUNH[0] = L.sun[0] / hz; SUNH[1] = L.sun[2] / hz;
    for (let li = 0; li < 2; li++) {
      const reach = CLOUD_LAYERS[li].base / Math.tan(el);
      CS[li * 2] = SUNH[0] * reach; CS[li * 2 + 1] = SUNH[1] * reach;
    }
  }

  // The share of the sun's light the low and middle layers take from ground point (X, Z).
  function cloudShadowAt(X: number, Z: number): number {
    const d0 = cloudAt(0, X + CS[0], Z + CS[1]), d1 = cloudAt(1, X + CS[2], Z + CS[3]);
    if (d0 === 0 && d1 === 0) return 0;
    let clear = 1;
    clear *= 1 - Math.min(0.7, d0 * 0.7) * CLOUD_LAYERS[0].alpha;
    clear *= 1 - Math.min(0.7, d1 * 0.7) * CLOUD_LAYERS[1].alpha;
    return 1 - clear;
  }

  // The cloud light for this frame, worked out once in paintBackground rather than at every pixel.
  // shade: the deck's own shade; lift: the sun's colour lifted toward white; under: the underside's
  // base colour; bright: how sun-lit the top is; sx, sz: the ground offset toward the sun.
  // Underside: by day, with no storm, the shade is pulled toward pale grey; at dusk and in a storm it stays dark.
  const CLOUD_GREY = [206, 212, 224];
  const cloudLit = { shade: [0, 0, 0], lift: [0, 0, 0], under: [0, 0, 0], bright: 1, sx: 0, sz: 0 };
  // The colour of the cloud being composited, written to CC (no allocation per pixel).
  const CC = new Float64Array(3);
  function cloudLight(): void {
    const hz = Math.hypot(L.sun[0], L.sun[2]) || 1;
    const storm = WX.storm;
    // Daylight for the greying: full once the sun is 20 degrees up, none at 4 degrees (dusk keeps its purple-grey).
    const day = smooth01((L.el - 4) / 16) * (1 - storm);
    cloudLit.sx = (L.sun[0] / hz) * 90;
    cloudLit.sz = (L.sun[2] / hz) * 90;
    cloudLit.bright = (0.72 + 0.28 * L.direct) * (1 - 0.25 * storm);
    for (let k = 0; k < 3; k++) {
      const shade = L.ambient[k] * 255 * 0.9 * (1 - 0.3 * storm);
      cloudLit.shade[k] = shade;
      cloudLit.lift[k] = (L.sunCol[k] + 255) / 2;
      cloudLit.under[k] = shade + (CLOUD_GREY[k] - shade) * 0.85 * day;
    }
  }

  // The colour of a layer's cloud at a point with density d, into CC: the top is bright and
  // sun-lit, the underside is its base colour (see cloudLight), with a little sun at its edges.
  function cloudColour(li: number, fromAbove: boolean, x: number, z: number, d: number): void {
    const { shade, lift, under, bright } = cloudLit;
    if (fromAbove) {
      // The top: the sun's colour, lifted toward white, and a little shade where the cloud thins.
      const edge = Math.min(1, d * 2);
      for (let k = 0; k < 3; k++) CC[k] = (lift[k] * bright) * edge + shade[k] * (1 - edge);
      return;
    }
    // The underside: the sun gets through only at the edges.
    const d2 = cloudAt(li, x + cloudLit.sx, z + cloudLit.sz);
    const through = Math.exp(-(d * 2.2 + d2 * 1.4)) * L.direct;
    for (let k = 0; k < 3; k++) CC[k] = under[k] + (lift[k] - under[k]) * through * 0.45;
  }

  // Every cloud layer a sky ray meets, composited from the farthest to the nearest over the sky colour.
  // The layers are stacked in height, so looking up the farthest is the highest and looking down
  // it is the lowest: no sort is needed.
  function skyClouds(px: number, py: number, pz: number, dx: number, dy: number, dz: number, col: number, maxT = Infinity): number {
    if (Math.abs(dy) < 0.02) return col;
    const n = CLOUD_LAYERS.length;
    for (let q = 0; q < n; q++) {
      const li = dy > 0 ? n - 1 - q : q;
      const l = CLOUD_LAYERS[li];
      if ((l.base - py) * dy <= 0) continue;   // this layer is not in this direction
      const t = (l.base - py) / dy;
      if (t >= maxT) continue;                 // behind the ground that is being drawn
      const d = cloudAt(li, px + dx * t, pz + dz * t);
      if (d <= 0.02) continue;
      const far = 1 - smooth01((t - l.fadeFrom) / (l.fadeFrom * 2.5));
      const a = Math.min(0.95, d * 2.2 * l.alpha) * far;
      if (a <= 0.01) continue;
      cloudColour(li, py > l.base, px + dx * t, pz + dz * t, d);
      const r0 = col & 255, g0 = (col >>> 8) & 255, b0 = (col >>> 16) & 255;
      col = pack(r0 + (CC[0] - r0) * a, g0 + (CC[1] - g0) * a, b0 + (CC[2] - b0) * a);
    }
    return col;
  }

  function smooth01(v: number): number {
    const x = Math.max(0, Math.min(1, v));
    return x * x * (3 - 2 * x);
  }

  // ---- 3. Objects ---------------------------------------------------------------------

  interface Thing {
    name: string;
    X: number;
    Z: number;
    base: number;          // height of the model's bottom
    yaw: number;           // world heading of the model's front
    zc: number;
    air: boolean;
    phase: number;         // a fixed random number, so each tree sways and each sail turns in its own time
    t?: Target;            // the target, when it is one
    age?: number;          // a wreck: seconds since it was destroyed
  }

  // Models that float: they bob on the sea.
  const SEA_MODELS = new Set(['ship', 'carrier', 'battleship', 'destroyer', 'sam_ship', 'fastboat', 'merchant']);

  // Which model a target uses, and which way it faces.
  function modelOf(t: Target): string {
    if (t.kind === 'city') return ['city', 'city1', 'city2'][Math.floor(hash2(Math.round(t.X), Math.round(t.Z)) * 3) % 3];
    return t.kind;
  }

  function yawOf(t: Target): number {
    if (t.side) return t.vH ?? 0;                              // battle units face where they are heading
    if (t.kind.startsWith('rival')) return t.vH ?? 0;
    if (t.faction === 'enemy' && t.vH !== undefined) return t.vH;
    if (t.faction === 'ally' && t.orbit) return Math.atan2(-Math.sin(t.orbit.ang), Math.cos(t.orbit.ang));
    if (t.vZ !== undefined && t.vZ !== 0) return t.vZ > 0 ? 0 : Math.PI;
    if (t.kind === 'rail') return 0;
    const h = hash2(Math.round(t.X * 3), Math.round(t.Z * 3));
    if (t.kind === 'ship') return h < 0.5 ? 0 : Math.PI;
    return Math.floor(h * 4) * (Math.PI / 2) + (h - 0.5) * 0.2;
  }

  // Everything to stack this frame: targets, trees in the forests, houses in the towns.
  function collect(g: Game, c: Cam): Thing[] {
    const out: Thing[] = [];
    const add = (name: string, X: number, base: number, Z: number, yaw: number, air: boolean, t?: Target, age?: number) => {
      const dx = X - c.px, dz = Z - c.pz;
      const zc = dx * c.fx + (base - c.py) * c.fy + dz * c.fz;
      if (zc < 2 || zc > FOG * 1.6) return;
      out.push({ name, X, Z, base, yaw, zc, air, phase: hash2(Math.round(X * 7), Math.round(Z * 7)) * 6.28, t, age });
    };
    const p = g.plane;
    for (const t of g.mission.targets) {
      if (!t.alive) continue;
      let yaw = yawOf(t);
      // Flak guns and SAM launchers swing round to face the plane when it is near.
      if ((t.kind === 'flak' || t.kind === 'sam') && Math.hypot(p.X - t.X, p.Z - t.Z) < 900) yaw = Math.atan2(p.X - t.X, p.Z - t.Z);
      add(modelOf(t), t.X, altOf(t), t.Z, yaw, t.h !== undefined, t);
    }
    for (const w of g.wrecks) add('wreck', w.X, groundAt(w.X, w.Z), w.Z, w.X * 0.37, false, undefined, w.age);
    for (const b of g.bases) add('flagpole', b.X, groundAt(b.X, b.Z), b.Z, 0, false);
    const CELL = 40;
    const ci = Math.floor(c.px / CELL), cj = Math.floor(c.pz / CELL);
    for (let i = ci - TREE_RANGE; i <= ci + TREE_RANGE; i++) {
      for (let j = cj - TREE_RANGE; j <= cj + TREE_RANGE; j++) {
        const cx = (i + 0.5) * CELL, cz = (j + 0.5) * CELL;
        if ((cx - c.px) * c.fx + (cz - c.pz) * c.fz < -CELL) continue;   // behind the camera
        const biome = biomeAt(cx, cz);
        if (biome === 'forest') {
          const close = Math.hypot(cx - c.px, cz - c.pz) < 220;
          for (let k = 0; k < (close ? 4 : 3); k++) {
            const X = i * CELL + cellNoise(i, j, 41 + k) * CELL, Z = j * CELL + cellNoise(i, j, 47 + k) * CELL;
            if (!isForest(X, Z)) continue;
            const v = cellNoise(i, j, 53 + k);
            const name = v < 0.5 ? 'tree0' : v < 0.75 ? 'tree1' : v < 0.85 ? 'tree2' : v < 0.93 ? 'tree3' : 'tree4';
            add(name, X, groundAt(X, Z), Z, v * 6.28, false);
          }
        } else if (biome === 'town' && cellNoise(i, j, 61) < 0.45) {
          const v = cellNoise(i, j, 67);
          const name = v < 0.4 ? 'house1' : v < 0.7 ? 'house2' : v < 0.85 ? 'city1' : 'city';
          add(name, cx + 4, groundAt(cx + 4, cz + 4), cz + 4, Math.floor(v * 4) * (Math.PI / 2), false);
        } else if (biome === 'farm' && cellNoise(i, j, 97) < 0.1) {
          // A village: three or four houses close together, each turned a little differently.
          for (let k = 0; k < 4; k++) {
            if (k === 3 && cellNoise(i, j, 127) < 0.5) break;
            const hx = cx + (cellNoise(i, j, 101 + k) - 0.5) * 26, hz = cz + (cellNoise(i, j, 117 + k) - 0.5) * 26;
            add(cellNoise(i, j, 131 + k) < 0.6 ? 'farm' : 'barn', hx, groundAt(hx, hz), hz, cellNoise(i, j, 137 + k) * 6.28, false);
          }
        } else if (biome === 'farm' && cellNoise(i, j, 89) < 0.035) {
          add('windmill', cx - 6, groundAt(cx - 6, cz + 3), cz + 3, cellNoise(i, j, 91) * 6.28, false);
        } else if (biome === 'farm' && cellNoise(i, j, 71) < 0.05) {
          add(cellNoise(i, j, 73) < 0.5 ? 'farm' : 'barn', cx, groundAt(cx, cz), cz, cellNoise(i, j, 79) * 6.28, false);
        } else if ((biome === 'army' || biome === 'farm') && cellNoise(i, j, 83) < 0.08) {
          add('tree4', cx + 7, groundAt(cx + 7, cz - 5), cz - 5, 0, false);
        }
      }
    }
    out.sort((a, b) => b.zc - a.zc);
    renderStats.things = out.length;
    return out;
  }

  function fogAlpha(zc: number): number {
    return Math.max(0, 1 - (1 - Math.exp(-zc / FOG)) * 0.9);
  }

  // The pose of a model standing at (X, base, Z), seen from the camera.
  function poseOf(c: Cam, m: Model, X: number, base: number, Z: number, yaw: number): Pose | null {
    const p = project(c, X, base, Z);
    if (!p) return null;
    const horiz = Math.hypot(X - c.px, Z - c.pz);
    const elev = Math.atan2(c.py - (base + m.h * m.size * 0.5), horiz);
    return { sx: p[0], sy: p[1], px: (FOCAL * m.size * OBJECT_SCALE) / p[2], yaw: yaw - c.yaw, elev, roll: c.roll };
  }

  // A shadow the shape of the model, laid on the ground away from the sun.
  function drawShadow(ctx: CanvasRenderingContext2D, c: Cam, name: string, X: number, base: number, Z: number, yaw: number): void {
    if (!shadowsOn) return;
    const m = model(name);
    // Height above the ground under the object, not above sea level: a hill lifts the object, not its shadow.
    const above = Math.max(0, base - groundAt(X, Z));
    const lift = above + m.h * m.size * OBJECT_SCALE * 0.35;
    const sx = X + SHADOW_X * lift, sz = Z + SHADOW_Z * lift;
    // The shadow lies on the ground where it falls, which may be higher or lower than the object's.
    const gs = groundAt(sx, sz);
    const pose = poseOf(c, m, sx, gs, sz, yaw);
    if (!pose) return;
    pose.elev = Math.atan2(c.py - gs, Math.hypot(sx - c.px, sz - c.pz));
    const flat: Model = { w: m.w, l: m.l, h: 1, size: m.size, slices: [silhouette(name)], top: 0, avg: 'rgba(24,30,46,0.3)' };
    const zc = (FOCAL * m.size * OBJECT_SCALE) / Math.max(0.001, pose.px);
    ctx.globalAlpha = (above > 2 ? 0.16 : 0.26) * fogAlpha(zc);
    drawModel(ctx, flat, pose);
    ctx.globalAlpha = 1;
  }

  function objects(ctx: CanvasRenderingContext2D, g: Game, c: Cam): void {
    const things = collect(g, c);
    for (const th of things) drawShadow(ctx, c, th.name, th.X, th.base, th.Z, th.yaw);
    const time = g.time;
    const p = g.plane;
    for (const th of things) {
      const m = litModel(th.name);
      const ship = SEA_MODELS.has(th.name);
      const base = ship ? th.base + Math.sin(time * 0.9 + th.phase) * 0.25 : th.base;
      const pose = poseOf(c, m, th.X, base, th.Z, th.yaw);
      if (!pose) continue;
      const alpha = fogAlpha(th.zc);
      ctx.globalAlpha = alpha;
      if (th.name.startsWith('tree')) pose.sway = Math.sin(time * 1.3 + th.phase) * pose.px * 0.8;
      if (ship) pose.roll += Math.sin(time * 0.7 + th.phase) * 0.04;
      if (th.air && th.t) pose.roll += bankOf(th.t, pose.yaw);
      if (th.name.startsWith('tree')) drawModelCached(ctx, m, th.name + tintKey, { ...pose, yaw: th.yaw });   // a tree looks the same from every side
      else drawModel(ctx, m, pose);

      if (pose.px < 0.5) continue;
      if (th.name === 'tank_mbt' || th.name === 'tank_light') {
        // The turret turns to track the plane when it is near.
        const mbt = th.name === 'tank_mbt';
        const tm = litModel(mbt ? 'turret_mbt' : 'turret_light');
        const [tx, ty] = modelToScreen(m, pose, mbt ? 7 : 6, mbt ? 14 : 11, mbt ? 4 : 3);
        const near = Math.hypot(p.X - th.X, p.Z - th.Z) < 900;
        const aim = near ? Math.atan2(p.X - th.X, p.Z - th.Z) : th.yaw;
        drawModel(ctx, tm, { ...pose, sx: tx, sy: ty, yaw: aim - c.yaw });
      } else if (th.name === 'sam') {
        // The radar dish spins on its mast.
        const [dx, dy] = modelToScreen(m, pose, 11.5, 4, 9);
        drawModel(ctx, litModel('samdish'), { ...pose, sx: dx, sy: dy, yaw: time * 2.2 + th.phase - c.yaw });
      } else if (th.name === 'farm' || th.name === 'house1' || th.name === 'house2') {
        const [hx, hy] = modelToScreen(m, pose, 12, 5, 13);
        chimneySmoke(ctx, hx, hy, pose.px, time + th.phase, alpha, (WINDV[0] * c.rx + WINDV[1] * c.rz) / Math.hypot(WINDV[0], WINDV[1]));
      } else if (th.name === 'windmill') {
        const [wx, wy] = modelToScreen(m, pose, 5, 2, 19);
        sails(ctx, wx, wy, pose.px, time * 1.4 + th.phase, pose.roll, alpha);
      } else if (th.name === 'wreck' && (th.age ?? 99) < 22) {
        // Embers flicker in the wreck while it burns.
        const [ex, ey] = modelToScreen(m, pose, 7, 7, 2);
        const f = 0.6 + 0.4 * Math.sin(time * 13 + th.phase) * Math.sin(time * 7.3 + th.phase * 2);
        ctx.globalAlpha = alpha * f * (1 - (th.age ?? 0) / 22);
        glow(ctx, ex, ey, pose.px * 9);
        ctx.globalAlpha = alpha;
      } else if (th.name === 'flagpole') {
        const [fx, fy] = modelToScreen(m, pose, 2, 2, 28.5);
        flag(ctx, c, fx, fy, pose.px, time + th.phase, pose.roll);
      } else if (th.air) {
        // Fighters and allies show their exhaust as a small glow.
        const [ex, ey] = modelToScreen(m, pose, m.w / 2, m.l - 1, 3);
        glow(ctx, ex, ey, 4 + pose.px * 3);
      }
    }
    ctx.globalAlpha = 1;
  }

  // A fighter banks into its turn: worked out from how fast its heading changes.
  const lastYaw = new WeakMap<Target, number>();
  const bankNow = new WeakMap<Target, number>();
  let bankClock = 0;
  function bankOf(t: Target, yawRel: number): number {
    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0.001, (now - bankClock) / 1000));
    bankClock = now;
    const yaw = t.faction === 'ally' && t.orbit ? Math.atan2(-Math.sin(t.orbit.ang), Math.cos(t.orbit.ang)) : (t.vH ?? 0);
    const prev = lastYaw.get(t) ?? yaw;
    lastYaw.set(t, yaw);
    let d = yaw - prev;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    const want = Math.max(-0.9, Math.min(0.9, (d / dt) * 0.9));
    const was = bankNow.get(t) ?? 0;
    const b = was + (want - was) * Math.min(1, dt * 4);
    bankNow.set(t, b);
    // Seen from the front, a right bank turns the other way on screen.
    return Math.cos(yawRel) >= 0 ? b : -b;
  }

  // Smoke curling up from a chimney: three puffs that rise, grow and fade, over and over.
  function chimneySmoke(ctx: CanvasRenderingContext2D, x: number, y: number, px: number, t: number, alpha: number, lean: number): void {
    const tex = textures();
    for (let k = 0; k < 3; k++) {
      const a = (t * 0.35 + k / 3) % 1;
      const r = px * (1.5 + a * 4);
      ctx.globalAlpha = alpha * (1 - a) * 0.55;
      ctx.drawImage(tex.mist, x - r + (Math.sin(t + k) * 1.5 + lean * 9) * px * a, y - r - a * px * 14, r * 2, r * 2);
    }
    ctx.globalAlpha = alpha;
  }

  // A flag streaming out with the wind: two bands that ripple in a travelling wave.
  function flag(ctx: CanvasRenderingContext2D, c: Cam, x: number, y: number, px: number, t: number, roll: number): void {
    const wind = Math.hypot(WINDV[0], WINDV[1]);
    const side = (WINDV[0] * c.rx + WINDV[1] * c.rz) / wind;      // how much the wind blows across the screen
    const dir = side >= 0 ? 1 : -1;
    const L = 13 * px * Math.max(0.3, Math.abs(side));
    const Hh = 8 * px;
    const N = 7;
    const top: [number, number][] = [], mid: [number, number][] = [], bot: [number, number][] = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const wave = Math.sin(t * 6 - u * 5) * px * 1.6 * u;
      const fx = dir * u * L, sag = u * px * 1.2;
      top.push([fx, wave + sag]);
      mid.push([fx, Hh / 2 + wave + sag * 1.4]);
      bot.push([fx, Hh + wave * 0.9 + sag * 1.8]);
    }
    const cr = Math.cos(roll), sr = Math.sin(roll);
    setLayout(ctx, cr, sr, -sr, cr, x, y);
    const band = (a: [number, number][], b: [number, number][], col: string) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(a[0][0], a[0][1]);
      for (const q of a) ctx.lineTo(q[0], q[1]);
      for (let i = b.length - 1; i >= 0; i--) ctx.lineTo(b[i][0], b[i][1]);
      ctx.closePath();
      ctx.fill();
    };
    band(top, mid, '#ef7f6a');
    band(mid, bot, '#fff4d6');
    resetLayout(ctx);
  }

  // A windmill's four sails, turning in the breeze.
  function sails(ctx: CanvasRenderingContext2D, x: number, y: number, px: number, angle: number, roll: number, alpha: number): void {
    const len = px * 9;
    ctx.globalAlpha = alpha;
    for (let k = 0; k < 4; k++) {
      const a = angle + roll + k * (Math.PI / 2);
      const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len;
      ctx.strokeStyle = '#6b4a32';
      ctx.lineWidth = Math.max(1, px * 0.5);
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.stroke();
      // The canvas on the outer part of each sail.
      const sx = x + Math.cos(a) * len * 0.3, sy = y + Math.sin(a) * len * 0.3;
      ctx.strokeStyle = '#f7f2e8';
      ctx.lineWidth = Math.max(1, px * 1.6);
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
    }
    ctx.fillStyle = '#6b4a32';
    ctx.fillRect(Math.round(x - px * 0.6), Math.round(y - px * 0.6), Math.max(1, px * 1.2), Math.max(1, px * 1.2));
  }

  // Flocks of birds flapping across the sky in a V.
  function birds(ctx: CanvasRenderingContext2D, g: Game, c: Cam): void {
    const cell = 700;
    const ci = Math.floor(c.px / cell), cj = Math.floor(c.pz / cell);
    ctx.strokeStyle = 'rgba(52,56,72,0.85)';
    for (let i = ci - 3; i <= ci + 3; i++) {
      for (let j = cj - 3; j <= cj + 3; j++) {
        if (cellNoise(i, j, 97) < 0.5) continue;
        const dir = cellNoise(i, j, 101) * 6.28, sp = 9;
        const travel = ((g.time * sp + cellNoise(i, j, 103) * 1400) % 1400) - 700;
        const bx = i * cell + cellNoise(i, j, 107) * cell + Math.sin(dir) * travel;
        const bz = j * cell + cellNoise(i, j, 109) * cell + Math.cos(dir) * travel;
        const bh = 55 + cellNoise(i, j, 113) * 55;
        const n = 5 + Math.floor(cellNoise(i, j, 127) * 5);
        for (let k = 0; k < n; k++) {
          const rank = Math.ceil(k / 2), side = k % 2 ? 1 : -1;
          const X = bx - Math.sin(dir) * rank * 3 + Math.cos(dir) * side * rank * 3;
          const Z = bz - Math.cos(dir) * rank * 3 - Math.sin(dir) * side * rank * 3;
          const q = project(c, X, bh, Z);
          if (!q) continue;
          const size = (0.9 * FOCAL) / q[2];
          if (size < 0.7) continue;
          const flap = Math.sin(g.time * 9 + k * 1.7 + i) * size * 0.7;
          ctx.globalAlpha = fogAlpha(q[2]);
          ctx.lineWidth = Math.max(1, size * 0.35);
          ctx.beginPath();
          ctx.moveTo(q[0] - size, q[1] - flap);
          ctx.lineTo(q[0], q[1]);
          ctx.lineTo(q[0] + size, q[1] - flap);
          ctx.stroke();
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  // ---- 4. Effects ---------------------------------------------------------------------

  // An additive glow centred at (x, y).
  function glow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
    const tex = textures();
    const prev = ctx.globalCompositeOperation;
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(tex.glow, x - r, y - r, r * 2, r * 2);
    ctx.globalCompositeOperation = prev;
  }

  function puffs(ctx: CanvasRenderingContext2D, g: Game, c: Cam): void {
    const tex = textures();
    // Smoke and dust first (normal blending), fire and sparks after (adding light).
    for (const pass of [0, 1]) {
      ctx.globalCompositeOperation = pass === 0 ? 'source-over' : 'lighter';
      for (const p of g.puffs) {
        const kind = p.kind || 'fire';
        const isLight = kind === 'fire' || kind === 'spark';
        if ((pass === 1) !== isLight) continue;
        const q = project(c, p.X, p.h, p.Z);
        if (!q) continue;
        const life = Math.max(0, p.life / p.max);
        const age = 1 - life;
        let size = (p.size * FOCAL) / q[2];
        let img = tex.fire;
        let alpha = life;
        if (kind === 'smoke') { img = tex.smoke; size *= 1 + age * 2.2; alpha = Math.min(1, life * 1.4) * 0.8; }
        else if (kind === 'dust') { img = tex.dust; size *= 1 + age * 1.5; alpha = life * 0.8; }
        else if (kind === 'spark') { img = tex.glow; size = Math.max(2, size * 0.6); }
        else { size *= 0.8 + age * 0.8; }
        if (size < 0.8) continue;
        ctx.globalAlpha = Math.min(1, alpha) * fogAlpha(q[2]);
        ctx.drawImage(img, q[0] - size, q[1] - size, size * 2, size * 2);
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  // Bullets are tracers: a bright streak along their path.
  function tracers(ctx: CanvasRenderingContext2D, c: Cam, list: Shot[], color: string, width: number): void {
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    for (const s of list) {
      const a = project(c, s.X, s.h, s.Z);
      const b = project(c, s.X - s.vX * 0.025, s.h - s.vY * 0.025, s.Z - s.vZ * 0.025);
      if (!a || !b) continue;
      ctx.lineWidth = Math.max(1, (width * FOCAL) / a[2]);
      ctx.beginPath(); ctx.moveTo(b[0], b[1]); ctx.lineTo(a[0], a[1]); ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function missiles(ctx: CanvasRenderingContext2D, g: Game, c: Cam): void {
    for (const m of g.missiles) {
      const p = project(c, m.X, m.h, m.Z);
      if (!p) continue;
      glow(ctx, p[0], p[1], Math.max(3, 900 / p[2]));
      ctx.fillStyle = m.enemy ? '#ff5a5a' : '#ffffff';
      ctx.fillRect(Math.round(p[0]) - 1, Math.round(p[1]) - 1, 3, 3);
    }
    for (const d of g.decoys) {
      const p = project(c, d.X, d.h, d.Z);
      if (p) glow(ctx, p[0], p[1], Math.max(3, 1200 / p[2]));
    }
  }

  // Glider rings: glowing hoops standing across the heading.
  // A training dot: a flat coloured disc on the ground with a beacon and its number, so you can
  // read the order at a glance. The next one is yellow, the one after it orange, flown ones green.
  function dotMarker(ctx: CanvasRenderingContext2D, c: Cam, dot: Hoop, idx: number, lit: boolean, after: boolean): void {
    const p = project(c, dot.X, groundAt(dot.X, dot.Z) + 0.5, dot.Z);
    if (!p) return;
    const depth = p[2];
    const radius = Math.max(3, Math.min(60, dot.r * FOCAL / depth));
    const beacon = Math.max(4, Math.min(80, 30 * FOCAL / depth));
    const colour = lit ? '#ffe94a' : after ? '#ffc58a' : dot.passed ? '#7fe0a0' : '#ffb08a';
    ctx.globalAlpha = fogAlpha(depth);
    ctx.fillStyle = dot.passed ? 'rgba(127,224,160,0.35)' : 'rgba(255,240,150,0.4)';
    ctx.beginPath();
    ctx.ellipse(p[0], p[1], radius, radius * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1, radius * 0.08);
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    ctx.lineTo(p[0], p[1] - beacon);
    ctx.stroke();
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(p[0], p[1] - beacon, Math.max(2, radius * 0.22), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.stroke();
    const size = Math.max(7, Math.min(22, 10 * FOCAL / depth * 0.6));
    ctx.font = 'bold ' + Math.round(size) + 'px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255,253,247,0.95)';
    ctx.strokeText(String(idx + 1), p[0], p[1] - beacon - size * 0.6);
    ctx.fillStyle = INK;
    ctx.fillText(String(idx + 1), p[0], p[1] - beacon - size * 0.6);
    ctx.textAlign = 'start';
    ctx.globalAlpha = 1;
  }

  function rings(ctx: CanvasRenderingContext2D, g: Game, c: Cam): void {
    const inOrder = g.race ? !g.race.finished : isOrderedGoal(g.missionSpec.goal);
    const next = g.race && !g.race.finished ? g.race.next : inOrder ? g.mission.hoops.findIndex(h => !h.passed) : -1;
    const hoops = g.mission.hoops;
    for (let idx = 0; idx < hoops.length; idx++) {
      const ring = hoops[idx];
      if (ring.dot) {
        dotMarker(ctx, c, ring, idx, idx === next, idx === next + 1);
        continue;
      }
      // Drone gates face along the course; glider rings always face the plane.
      const ry = ring.yaw ?? g.plane.yaw;
      const rhx = Math.cos(ry), rhz = -Math.sin(ry);
      const lit = idx === next, after = next >= 0 && idx === (next + 1) % hoops.length;
      const pts: [number, number][] = [];
      let depth = 0;
      for (let a = 0; a < 32; a++) {
        const t = (a / 32) * Math.PI * 2;
        const p = project(c, ring.X + rhx * Math.cos(t) * ring.r, ring.h + Math.sin(t) * ring.r, ring.Z + rhz * Math.cos(t) * ring.r);
        if (!p) break;
        pts.push([p[0], p[1]]);
        depth = p[2];
      }
      if (pts.length < 32) continue;
      // A glider ring is a thick tube seen from far; a drone gate is a thin frame seen close.
      const w = Math.min(10, Math.max(1.5, (ring.yaw !== undefined ? 0.28 : 2.2) * FOCAL / depth));
      const path = () => {
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
        ctx.closePath();
      };
      ctx.globalAlpha = fogAlpha(depth);
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineWidth = w * (lit ? 5 : 3);
      ctx.strokeStyle = lit ? 'rgba(255,240,90,0.55)' : ring.passed ? 'rgba(120,230,150,0.25)' : 'rgba(255,170,120,0.3)';
      path(); ctx.stroke();
      ctx.globalCompositeOperation = 'source-over';
      ctx.lineWidth = w * (lit ? 1.6 : 1);
      ctx.strokeStyle = lit ? '#ffe94a' : after ? '#ffc58a' : ring.passed ? '#7fe0a0' : next >= 0 ? 'rgba(255,176,138,0.55)' : '#ffb08a';
      path(); ctx.stroke();
      ctx.lineWidth = Math.max(1, w * 0.35);
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      path(); ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  // ---- The drone (drone flight) -------------------------------------------------------

  // The drone sits a little below the middle of the screen, tilted as it leans, with its shadow
  // on the ground and the rotors shimmering.
  function droneSelf(ctx: CanvasRenderingContext2D, g: Game, c: Cam): void {
    const d = g.drone;
    const name = 'drone_' + d.kind;
    const m = litModel(name);
    drawShadow(ctx, c, name, d.X, d.h, d.Z, d.yaw);
    const top = g.settings.view === 'top';
    const pose: Pose = {
      sx: W / 2,
      sy: H * (top ? 0.5 : 0.62),
      px: (W * 0.16) / m.w,
      yaw: 0,
      elev: top ? 1.5 : Math.max(0.2, Math.min(1.4, 0.55 - d.pitch * 0.9)),
      roll: top ? d.roll : d.roll * 0.7,
    };
    if (g.phase === 'crashed' && Math.floor(g.blink * 8) % 2 === 0) return;
    drawModel(ctx, m, pose);
  }

  // The FPV view: a thin frame of the camera's on-screen display, a centre mark and the horizon.
  function fpvOverlay(ctx: CanvasRenderingContext2D): void {
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(W / 2 - 8, H / 2); ctx.lineTo(W / 2 - 3, H / 2);
    ctx.moveTo(W / 2 + 3, H / 2); ctx.lineTo(W / 2 + 8, H / 2);
    ctx.moveTo(W / 2, H / 2 - 5); ctx.lineTo(W / 2, H / 2 - 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    for (const [x, y, sx, sy] of [[12, 12, 1, 1], [W - 12, 12, -1, 1], [12, H - 12, 1, -1], [W - 12, H - 12, -1, -1]]) {
      ctx.beginPath();
      ctx.moveTo(x, y + sy * 14); ctx.lineTo(x, y); ctx.lineTo(x + sx * 14, y);
      ctx.stroke();
    }
  }

  // ---- The plane --------------------------------------------------------------------

  // Vapour from the wing tips and heat from the engines. These come from the plane as it is
  // drawn on the screen (it is drawn larger than life, so world-space trails would miss it),
  // and stream back past it.
  interface Stream { x: number; y: number; vx: number; vy: number; life: number; max: number; r: number; grow: number; alpha: number; }
  const streams: Stream[] = [];
  let streamClock = 0;

  // A ribbon of vapour fixed to each wing tip: points that blow back and drift out of the turn,
  // so the trail bends the way the plane has come.
  interface RibbonPoint { x: number; y: number; vx: number; vy: number; life: number; a: number; }
  const ribbons: RibbonPoint[][] = [[], []];
  const RIBBON_LIFE = 0.5;
  const CURVE = 260;          // screen pixels the trail drifts per radian of turn (for a point a quarter second old)
  let lastPlaneYaw: number | null = null;
  // The older a point, the further behind the plane it is, so the more a turn swings it out:
  // the drift grows with age, and the trail bends into a curve.
  function driftTrails(dx: number, dy: number): void {
    for (const s of streams) { const k = (s.max - s.life) * 4; s.x += dx * k; s.y += dy * k; }
    for (const r of ribbons) for (const q of r) { const k = (RIBBON_LIFE - q.life) * 4; q.x += dx * k; q.y += dy * k; }
  }
  function updateRibbons(dt: number): void {
    for (const r of ribbons) {
      for (const q of r) { q.x += q.vx * dt; q.y += q.vy * dt; q.life -= dt; }
      while (r.length && r[0].life <= 0) r.shift();
    }
  }
  function drawRibbons(ctx: CanvasRenderingContext2D): void {
    ctx.lineWidth = 1.3;
    ctx.lineCap = 'round';
    for (const r of ribbons) {
      for (let i = 1; i < r.length; i++) {
        const q = r[i], o = r[i - 1];
        ctx.strokeStyle = `rgba(255,255,255,${(q.a * q.life / RIBBON_LIFE).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(o.x, o.y);
        ctx.lineTo(q.x, q.y);
        ctx.stroke();
      }
    }
  }
  function updateStreams(dt: number): void {
    for (const s of streams) {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.r += s.grow * dt;
      s.life -= dt;
    }
    for (let k = streams.length - 1; k >= 0; k--) if (streams[k].life <= 0) streams.splice(k, 1);
  }

  function drawStreams(ctx: CanvasRenderingContext2D): void {
    const tex = textures();
    for (const s of streams) {
      ctx.globalAlpha = Math.max(0, s.alpha * (s.life / s.max));
      ctx.drawImage(tex.mist, s.x - s.r, s.y - s.r, s.r * 2, s.r * 2);
    }
    ctx.globalAlpha = 1;
  }

  // Bakes the rolled planes one a frame while flying, so the first show roll does not stall the game.
  let rollsReady = 0;
  function readyRolls(): void {
    if (rollsReady < ROLL_STEPS) model('plane@' + rollsReady++);
  }

  // The plane sits in the same place on the screen; the world moves past it. It is a voxel
  // model too, a quarter to a third of the screen wide as the turn tightens, banked with the
  // part of the roll the camera does not take, with glowing engines, a muzzle flash when the
  // gun fires, smoke where it was hit, and a blink after a loss.
  function plane(ctx: CanvasRenderingContext2D, g: Game, c: Cam): void {
    const p = g.plane;
    const glider = g.settings.mode === 'glider';
    const name = glider ? 'glider' : 'plane';
    const top = g.settings.view === 'top';
    if (!glider) readyRolls();
    // In a show roll the model itself turns, so its belly comes round.
    const turn = Math.round((p.spin / (2 * Math.PI)) * ROLL_STEPS);
    const rolled = p.trick !== null;
    const flat = litModel(name);
    const m = rolled ? litModel('plane@' + (((turn % ROLL_STEPS) + ROLL_STEPS) % ROLL_STEPS)) : flat;
    const show = rolled ? Math.sin(Math.abs(p.spin) / 2) : 0;   // 0 at both ends of the roll, 1 in the middle

    // Its shadow, the shape of the plane, on the ground.
    drawShadow(ctx, c, name, p.X, p.h, p.Z, p.yaw);

    if (g.phase === 'crashed' && Math.floor(g.blink * 8) % 2 === 0) return;
    const tight = Math.min(1, Math.abs(p.bank) / AIR.bankMax);
    // Seen from a little higher than the camera really is, so the plane's shape reads.
    const viewElev = g.settings.view === 'top' ? 1.5 : 0.52;
    const pose: Pose = {
      sx: W / 2,
      sy: H * PLANE_SCREEN_Y,
      px: (W * (0.25 + 0.08 * tight + 0.06 * show)) / flat.w,
      yaw: p.swingYaw,
      // A nose-up plane shows more of its top, so the camera looks down on it more (plus, not minus).
      elev: Math.max(0.25, Math.min(1.5, viewElev + (p.pitch + p.swingPitch) * 0.4)),
      roll: top ? p.bank : p.bank - ROLL_FOLLOW * foldBank(p.bank),
    };
    if (rolled) {
      // Keep the fuselage where it was: the rolled grid is taller, with the axis in its middle.
      const [ax, ay] = modelToScreen(flat, pose, flat.w / 2, flat.l / 2, ROLL_AXIS);
      pose.roll += p.spin - (turn / ROLL_STEPS) * 2 * Math.PI;
      const [bx, by] = modelToScreen(m, pose, m.w / 2, m.l / 2, m.h / 2);
      pose.sx += ax - bx;
      pose.sy += ay - by;
      if (g.settings.view === 'chase') {
        const perMetre = (FOCAL / CAM_BACK) * TRICK_SHOW;
        pose.sx += p.swingX * perMetre;
        pose.sy -= p.swingH * perMetre;
      }
    }
    // Where a point of the plane (in the unrolled model's voxels) is on the screen now.
    const ta = (turn / ROLL_STEPS) * 2 * Math.PI, tc = Math.cos(ta), ts = Math.sin(ta);
    const spot = (x: number, y: number, z: number): [number, number] => {
      if (!rolled) return modelToScreen(m, pose, x, y, z);
      const dx = x - flat.w / 2, dz = z - ROLL_AXIS;
      return modelToScreen(m, pose, dx * tc + dz * ts + m.w / 2, y, dz * tc - dx * ts + m.h / 2);
    };
    drawModel(ctx, m, pose);

    // Streams: the air rushes back past the plane, from nose to tail on the screen.
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0, (now - streamClock) / 1000));
    streamClock = now;
    if (!g.paused) {
      updateStreams(dt);
      updateRibbons(dt);
      // As the plane turns, the air it left behind slides out of the turn on the screen.
      let dYaw = lastPlaneYaw === null ? 0 : p.yaw - lastPlaneYaw;
      while (dYaw > Math.PI) dYaw -= 2 * Math.PI;
      while (dYaw < -Math.PI) dYaw += 2 * Math.PI;
      lastPlaneYaw = p.yaw;
      {
        const [lx, ly] = spot(0, flat.l / 2, 3);
        const [rx, ry] = spot(flat.w, flat.l / 2, 3);
        const ll = Math.hypot(rx - lx, ry - ly) || 1;
        const k = -dYaw * CURVE / ll;
        if (Math.abs(dYaw) < 0.2) driftTrails((rx - lx) * k, (ry - ly) * k);
      }
      if (g.phase === 'flying') {
        const [nx, ny] = spot(flat.w / 2, 0, 3);
        const [bx2, by2] = spot(flat.w / 2, flat.l, 3);
        const bl = Math.hypot(bx2 - nx, by2 - ny) || 1;
        const backX = (bx2 - nx) / bl, backY = (by2 - ny) / bl;
        // Vapour from both wing tips in a tight turn or a show roll.
        const air = Math.max(tight, 0.75 * show);
        if (air > 0.4) {
          const tips: [number, number, number][] = glider ? [[0.5, 28, 4.5], [flat.w - 0.5, 28, 4.5]] : [[1.5, 14.5, 3.5], [34.5, 14.5, 3.5]];
          const n = air > 0.7 ? 3 : 2;
          tips.forEach(([tx, ty, tz], side) => {
            const [sx, sy] = spot(tx, ty, tz);
            for (let k = 0; k < n; k++) {
              const sp = 120 + Math.random() * 60;
              streams.push({ x: sx + (Math.random() - 0.5) * 2, y: sy + (Math.random() - 0.5) * 2, vx: backX * sp, vy: backY * sp, life: 0.6, max: 0.6, r: 1.2, grow: 9, alpha: 0.4 + 0.4 * air });
            }
            const r = ribbons[side];
            const fresh = { x: sx, y: sy, vx: backX * 150, vy: backY * 150, life: RIBBON_LIFE, a: 0.6 * air };
            // After a gap, start a new line instead of joining it to the old one.
            if (r.length && r[r.length - 1].life < RIBBON_LIFE - 0.1) r.push({ ...fresh, a: 0 });
            r.push(fresh);
          });
        }
        // Heat from the engines: a soft shimmer behind each, stronger with the boost.
        if (!glider) {
          const boost = g.held.boost;
          for (const ex of [13.5, 22.5]) {
            if (!boost && Math.random() > 0.35) continue;
            const [sx, sy] = spot(ex, 26.5, 6.8);
            const sp = 90 + Math.random() * 40;
            streams.push({ x: sx, y: sy, vx: backX * sp + (Math.random() - 0.5) * 10, vy: backY * sp, life: boost ? 0.6 : 0.35, max: boost ? 0.6 : 0.35, r: 2, grow: boost ? 16 : 9, alpha: boost ? 0.35 : 0.18 });
          }
        }
      }
    }
    drawStreams(ctx);
    drawRibbons(ctx);

    const tex = textures();
    if (!glider) {
      // Engine glow, bigger with the boost.
      const boost = g.held.boost && g.phase === 'flying';
      for (const ex of [13.5, 22.5]) {
        const [x, y] = spot(ex, 26, 6.8);
        const r = (boost ? 7 : 3.5) + Math.random() * 1.5;
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(tex.fire, x - r, y - r, r * 2, r * 2);
        if (boost) ctx.drawImage(tex.fire, x - r * 0.7, y + r * 0.4, r * 1.4, r * 2.4);
        ctx.globalCompositeOperation = 'source-over';
      }
      // Muzzle flash at the nose while the gun fires.
      if (g.held.fire && g.ammo >= 1 && g.fireCool > 0.03) {
        const [x, y] = spot(18, 0, 3);
        glow(ctx, x, y, 8 + Math.random() * 6);
      }
    }
    // Damage: smoke rising from the wing where each hit landed.
    for (const mk of g.marks) {
      const [x, y] = spot(flat.w / 2 + mk.x * 1.5, flat.l * 0.45, 4);
      for (let k = 0; k < 3; k++) {
        const a = (mk.age * 1.6 + k / 3) % 1;
        const r = 4 + a * 10;
        ctx.globalAlpha = (1 - a) * 0.7;
        ctx.drawImage(tex.smoke, x - r + a * 4, y - r + a * 10, r * 2, r * 2);
      }
    }
    ctx.globalAlpha = 1;
  }

  // ---- Screen overlays ----------------------------------------------------------------

  // A lens flare when the sun is in front of the camera.
  function lensFlare(ctx: CanvasRenderingContext2D, c: Cam): void {
    const s = project(c, c.px + L.sun[0] * 8000, c.py + L.sun[1] * 8000, c.pz + L.sun[2] * 8000);
    if (!s || s[0] < -40 || s[0] > W + 40 || s[1] < -40 || s[1] > H + 40) return;
    ctx.globalAlpha = 0.6;
    glow(ctx, s[0], s[1], 36);
    ctx.globalAlpha = 1;
    const cx = W / 2, cy = H / 2;
    const steps: [number, number, string][] = [[0.4, 8, 'rgba(255,220,160,0.12)'], [0.7, 5, 'rgba(180,220,255,0.12)'], [1.3, 13, 'rgba(255,190,220,0.09)']];
    ctx.globalCompositeOperation = 'lighter';
    for (const [k, r, col] of steps) {
      const x = s[0] + (cx - s[0]) * k, y = s[1] + (cy - s[1]) * k;
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function lockRing(ctx: CanvasRenderingContext2D, g: Game, c: Cam): void {
    const t = g.lock.target;
    if (!t || g.lock.progress <= 0) return;
    const q = project(c, t.X, altOf(t), t.Z);
    if (!q) return;
    const r = 30 - g.lock.progress * 16;
    ctx.strokeStyle = 'rgba(20,24,40,0.7)';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(q[0], q[1], r, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = g.lock.progress >= 1 ? '#ff6b6b' : '#ffe08a';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(q[0], q[1], r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * g.lock.progress); ctx.stroke();
  }

  // The tag: a ring round the plane that closes in as the enemy missile nears.
  function warnRing(ctx: CanvasRenderingContext2D, g: Game): void {
    if (!g.tagged) return;
    const flash = Math.floor(g.time * 8) % 2 === 0;
    const k = Math.max(0, Math.min(1, g.tagDist / 900));
    const r = 22 + k * 84;
    ctx.strokeStyle = flash ? '#ff3b3b' : 'rgba(20,24,40,0.8)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(W / 2, H * PLANE_SCREEN_Y, r, 0, Math.PI * 2);
    ctx.stroke();
    // The red arrow to the radar that locked on (0 = straight ahead, which is up on the screen).
    if (g.tagArrow !== null) {
      const cx = W / 2, cy = H * PLANE_SCREEN_Y;
      const ring = Math.max(r, 46) + 10;
      const a = g.tagArrow;
      const sx = Math.sin(a), sy = -Math.cos(a);
      const tipX = cx + sx * (ring + 18), tipY = cy + sy * (ring + 18);
      const baseX = cx + sx * ring, baseY = cy + sy * ring;
      const px = -sy, py = sx;
      ctx.fillStyle = '#ff2d2d';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(baseX + px * 9, baseY + py * 9);
      ctx.lineTo(baseX - px * 9, baseY - py * 9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.font = 'bold 9px system-ui, sans-serif';
      ctx.fillStyle = '#ff2d2d';
      ctx.textAlign = 'center';
      const kind = g.tagSource && g.tagSource.faction === 'enemy' ? 'FIGHTER' : 'SAM';
      ctx.fillText(kind + ' ' + Math.round(g.tagSrcDist) + 'm', tipX + sx * 16, tipY + sy * 12 + 3);
      ctx.textAlign = 'left';
    }
  }

  function arrow(ctx: CanvasRenderingContext2D, x: number, y: number, vx: number, vy: number, color: string, label: string): void {
    const len = Math.hypot(vx, vy);
    if (len < 2) return;
    const ex = x + vx, ey = y - vy;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.stroke();
    const a = Math.atan2(-(ey - y), ex - x);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(ex - 7 * Math.cos(a - 0.45), ey + 7 * Math.sin(a - 0.45));
    ctx.lineTo(ex - 7 * Math.cos(a + 0.45), ey + 7 * Math.sin(a + 0.45));
    ctx.closePath();
    ctx.fill();
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.fillStyle = INK;
    ctx.fillText(label, ex + 4, ey + 3);
  }

  function forces(ctx: CanvasRenderingContext2D, g: Game): void {
    const p = g.plane;
    const x = W / 2, y = H * PLANE_SCREEN_Y - 12;
    const k = 1.9;
    arrow(ctx, x, y, 0, p.lift[1] * k, COL.lift, 'lift');
    arrow(ctx, x, y, 0, p.weight[1] * k, COL.weight, 'weight');
    arrow(ctx, x, y, 0, p.thrust[1] * k, COL.thrust, 'thrust');
    arrow(ctx, x, y, p.drag[0] * k, 0, COL.drag, 'drag');
  }

  // The cockpit: canopy struts and an instrument panel along the bottom.
  function cockpit(ctx: CanvasRenderingContext2D, g: Game): void {
    const panelTop = H * 0.84;
    const grad = ctx.createLinearGradient(0, panelTop, 0, H);
    grad.addColorStop(0, '#45435a');
    grad.addColorStop(1, '#2a2938');
    ctx.fillStyle = grad;
    ctx.fillRect(0, panelTop, W, H - panelTop);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(0, panelTop, W, 2);
    const gx = W / 2, gy = panelTop + 16;
    ctx.strokeStyle = '#fffdfa';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(gx, gy, 10, 0, Math.PI * 2); ctx.stroke();
    ctx.save();
    ctx.translate(gx, gy);
    ctx.rotate(-g.plane.bank - g.plane.spin);
    ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(10, 0); ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = '#2a2938';
    ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(0, panelTop); ctx.lineTo(W * 0.22, 0); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(W, panelTop); ctx.lineTo(W * 0.78, 0); ctx.stroke();
  }

  // How long each stage took on the last frame, in milliseconds (for tuning).
  export const renderStats = { background: 0, objects: 0, total: 0, things: 0 };

  // Flak smoke in the pilot's view: a grey veil that fades as the smoke clears.
  function dazzleVeil(ctx: CanvasRenderingContext2D, g: Game): void {
    if (g.dazzle <= 0) return;
    ctx.setTransform(RES, 0, 0, RES, 0, 0);
    ctx.globalAlpha = Math.min(0.85, g.dazzle);
    ctx.fillStyle = '#d8d2c6';
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
  }

  // Weather over the picture: rain streaks and a grey veil, a tan veil for dust, a white flash.
  function weatherOverlay(ctx: CanvasRenderingContext2D, g: Game): void {
    ctx.setTransform(RES, 0, 0, RES, 0, 0);   // the veils cover the whole layout, whatever came before
    if (WX.rain) {
      ctx.fillStyle = 'rgba(60,72,96,' + (0.1 + 0.12 * WX.storm).toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(214,226,242,0.6)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let k = 0; k < 110; k++) {
        const x = Math.random() * W, y = Math.random() * H;
        ctx.moveTo(x, y); ctx.lineTo(x - 3, y + 9);
      }
      ctx.stroke();
    }
    if (WX.dust) {
      ctx.fillStyle = "rgba(214,180,128,0.32)";
      ctx.fillRect(0, 0, W, H);
    }
    if (g.flashT > 0) {
      ctx.fillStyle = 'rgba(255,255,250,' + Math.min(0.9, g.flashT * 1.5).toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
    }
  }

  export function render(ctx: CanvasRenderingContext2D, g: Game): void {
    const t0 = performance.now();
    cacheFrame();
    ctx.imageSmoothingEnabled = false;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const c = makeCam(g);
    setLight(g);
    updateClouds(g.time, c.px, c.pz);
    setCloudShadow();
    paintBackground(ctx, g, c);
    const t1 = performance.now();
    // Everything from here is drawn in layout units (480×270), scaled up to the canvas.
    ctx.setTransform(RES, 0, 0, RES, 0, 0);
    objects(ctx, g, c);
    birds(ctx, g, c);
    const t2 = performance.now();
    const droneMode = g.settings.mode === 'drone';
    if ((g.settings.view !== 'cockpit' || droneMode) && g.mission.hoops.length > 0) rings(ctx, g, c);
    tracers(ctx, c, g.shots, 'rgba(255,236,150,0.95)', 0.35);
    tracers(ctx, c, g.shells, 'rgba(255,150,90,0.9)', 0.5);
    missiles(ctx, g, c);
    puffs(ctx, g, c);
    lockRing(ctx, g, c);
    if (droneMode) {
      if (g.settings.view !== 'cockpit') droneSelf(ctx, g, c);
    } else if (g.settings.view !== 'cockpit') {
      plane(ctx, g, c);
    }
    lensFlare(ctx, c);
    warnRing(ctx, g);
    if (g.settings.view === 'cockpit') {
      if (droneMode) fpvOverlay(ctx);
      else cockpit(ctx, g);
    }
    if (g.settings.forces) forces(ctx, g);
    dazzleVeil(ctx, g);
    weatherOverlay(ctx, g);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(textures().vignette, 0, 0);
    const t3 = performance.now();
    renderStats.background = renderStats.background * 0.9 + (t1 - t0) * 0.1;
    // A slow device paints the ground every other column; a fast one goes back to every pixel.
    if (!halfGround && renderStats.background > 15) halfGround = true;
    else if (halfGround && renderStats.background < 6) halfGround = false;
    renderStats.objects = renderStats.objects * 0.9 + (t2 - t1) * 0.1;
    renderStats.total = renderStats.total * 0.9 + (t3 - t0) * 0.1;
  }
}
