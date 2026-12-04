namespace PA {
  // ---- The theatres on the map ------------------------------------------------------------
  // Each theatre's own ground is written in local metres from its origin: the airstrip, the valley
  // road, the river, the quay. A level plays on that ground from its origin; in the free-for-all the
  // same ground sits in a zone of the big map, and it fades into the countryside at the zone's edge.
  export const ZONE_ORDER: Theatre[] = ['city', 'desert', 'mountain', 'night', 'river', 'harbour'];
  export const ZONE_RECT: { [k: string]: { x0: number; x1: number; z0: number; z1: number } } = {
    city: { x0: -2400, x1: -800, z0: 2500, z1: 6000 },
    desert: { x0: -3600, x1: -2000, z0: -3600, z1: -1150 },
    mountain: { x0: -1600, x1: -200, z0: -4200, z1: -2600 },
    night: { x0: -2200, x1: -1000, z0: -1100, z1: 200 },
    river: { x0: -400, x1: 400, z0: 3800, z1: 6400 },
    harbour: { x0: 600, x1: 1400, z0: -3400, z1: -1200 },
  };
  export const ZONE_ORIGIN: { [k: string]: { x: number; z: number } } = {
    city: { x: -1560, z: 2640 },
    desert: { x: -2800, z: -2250 },
    mountain: { x: -900, z: -3400 },
    night: { x: -1600, z: -600 },
    river: { x: 0, z: 5100 },
    harbour: { x: 600, z: -2300 },
    island: { x: 2200, z: 0 },
  };
  export const RIVER_V = 700;        // the river's centre line, metres north of the origin, at the origin's east-west line
  export const RIVER_HALF = 45;      // half its width
  export const HARBOUR_QUAY = 180;   // the quay wall, metres east of the origin

  // A theatre's origin: the origin of the map on its own, or its zone's origin in the free-for-all.
  export function originOf(th: Theatre): { x: number; z: number } {
    if (THEATRE.active !== 'free') return { x: 0, z: 0 };
    return ZONE_ORIGIN[th] ?? { x: 0, z: 0 };
  }

  // The countryside (and the night, which is countryside in the dark): farms, forests, lakes, roads.
  export function isCountryTh(th: Theatre): boolean {
    return th === 'country' || th === 'night';
  }

  // How much a point belongs to its zone: 1 on a standalone map, and inside the zone; it ramps to 0
  // over 400 m at the zone's edge, where the countryside takes over.
  export function zoneWeight(th: Theatre, X: number, Z: number): number {
    if (THEATRE.active !== 'free') return 1;
    const r = ZONE_RECT[th];
    if (!r) return 1;
    const d = Math.min(X - r.x0, r.x1 - X, Z - r.z0, r.z1 - Z);
    const t = Math.min(1, Math.max(0, d / 400));
    return t * t * (3 - 2 * t);
  }

  function smooth(t: number): number {
    const c = Math.min(1, Math.max(0, t));
    return c * c * (3 - 2 * c);
  }

  // The river: a meander across the zone, with two bridges either side of the origin.
  export function riverV(u: number): number {
    return RIVER_V + 220 * Math.sin(u / 700);
  }
  export function riverD(X: number, Z: number): number {
    const o = originOf('river');
    return Math.abs(Z - o.z - riverV(X - o.x));
  }
  export function bridgeAt(X: number, Z: number): boolean {
    const o = originOf('river');
    return Math.abs(Math.abs(X - o.x) - 150) < 12 && riverD(X, Z) < 80;
  }

  // The harbour: a quay wall that wanders a little, with the sea to the east of it.
  export function quayU(v: number): number {
    return HARBOUR_QUAY + 60 * (noise2(v / 380 + 1.3, 2.7) - 0.5);
  }

  // The ground of a theatre (its own terrain, not the countryside's), from its origin.
  export function zoneGround(th: Theatre, X: number, Z: number): number {
    const o = originOf(th);
    const u = X - o.x, v = Z - o.z;
    switch (th) {
      case 'city':
        return 0;
      case 'island':
        return islandH(X, Z);
      case 'desert': {
        // Dunes, 4 m to 20 m, flat at the airstrip and near the origin.
        const fade = smooth((Math.max(0, Math.abs(u) - 200) / 300) + (Math.max(0, Math.abs(v) - 500) / 400));
        return 4 + fade * (14 * noise2(u / 300 + 2.2, v / 300 - 3.1) + 3 * noise2(u / 90 + 7.7, v / 90 + 1.4));
      }
      case 'mountain': {
        // A valley road along the origin's north line, with ridges up to about 340 m either side.
        const ridge = smooth((noise2(u / 800 + 4.4, v / 800 - 2.1) - 0.35) / 0.4);
        const valley = smooth(Math.abs(u) / 340);
        return 40 + valley * (300 * ridge + 30 * (noise2(u / 150, v / 150) - 0.5));
      }
      case 'river': {
        if (bridgeAt(X, Z)) return 1.2;
        if (riverD(X, Z) < RIVER_HALF) return -1.5;                   // the water
        return 2 + 2 * noise2(u / 260 + 4.4, v / 260 - 1.2);           // the banks, jungle
      }
      case 'harbour': {
        const q = quayU(v);
        if (u > q) return 0;                                           // the sea
        return u > q - 40 ? 2 : 2.5 + 2 * noise2(u / 300, v / 300);   // the quay, then the land
      }
      default:
        return 0;
    }
  }
}
