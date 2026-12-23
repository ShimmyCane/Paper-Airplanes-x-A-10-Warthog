"use strict";
// Shared numbers for the whole game. Change a number here, rebuild, reload.
var PA;
(function (PA) {
    PA.VERSION = '0.38 (2026-12-22: flight controls rebuilt: the stick sets the bank and the lift, letting go levels the plane, a pull tightens a turn, a touch stick under the finger, pull back to climb (or push up, a setting), rudder, BARREL ROLL and TUMBLE buttons; 2026-12-06: a 3D flight model with fluid pitch and roll, a vertical climb at boost, a realistic cruise (130 m/s at 300 m), a chase camera that lags the nose, ships and the hangar drawn larger; 2026-12-06: a Fast ground and sky detail setting; 2026-12-04: each kind of unit shoots only at what suits it; flak, SAM and searchlights only at the plane; tanks not ships; ships not tanks inland; 2026-12-04: battle balance for a passive pilot: anti-aircraft guns fire only at the plane, a downed plane flies back into the same fight, and the trench, bridge and night defences are thinned)';
    // Internal resolution. The canvas is small on purpose: every pixel is a
    // "pixel-art pixel", and the page scales it up with no smoothing.
    // Layout and drawing use these 480×270 units. The canvas is RES times as many pixels on each
    // side (960×540 at RES 2, four times the pixels), so the ground and sky are painted finer and
    // the sprites keep their shapes.
    PA.W = 480;
    PA.H = 270;
    PA.RES = 2;
    // Side view, 2.5D: screen pixels per metre, across and up.
    PA.PPM_X = 2;
    PA.PPM_Y = 1.5;
    PA.GROUND_Y = 172; // screen row of altitude 0
    PA.PLANE_X = 0.3; // the plane sits at 30% of the width
    PA.GRAVITY = 9.8;
    PA.INK = '#2f2d3d';
    // Pastel palette (family look: soft, with dark outlines).
    PA.COL = {
        skyTop: '#ffd9c7',
        skyBottom: '#bfe6f2',
        sun: '#fff1b8',
        cloud: '#fffdfa',
        hillFar: '#d6d0f0',
        hillMid: '#bfe3c4',
        ground: '#b9dea6',
        groundDark: '#a3cd93',
        thrust: '#ffb02e',
        lift: '#2ec4a0',
        drag: '#ff6b6b',
        weight: '#3d8bff',
        hoop: '#ff9e8a',
        hoopDone: '#7bd389',
        bullet: '#fff17a',
        shell: '#ff9e4a',
    };
})(PA || (PA = {}));
// The land and the sea, and what is on them. Same seed, same start.
var PA;
(function (PA) {
    // A seeded random number generator (mulberry32). Returns 0 up to 1.
    function random(seed) {
        let s = seed >>> 0;
        return () => {
            s = (s + 0x6d2b79f5) >>> 0;
            let t = s;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }
    PA.random = random;
    PA.SEA_X = 1300; // the coast runs north near here; east of it is the sea
    PA.ROAD_X = -120; // the main road runs north, meandering about this line
    PA.ROAD_W = 7; // half its width, metres, on average
    // The road is not straight: its centre swings east and west, and it widens and narrows.
    function roadX(Z) {
        return PA.ROAD_X + 70 * Math.sin(Z / 700);
    }
    PA.roadX = roadX;
    function roadHalf(Z) {
        return PA.ROAD_W + 2.5 * Math.sin(Z / 380 + 1.3); // about 4.5 to 9.5 m either side
    }
    PA.roadHalf = roadHalf;
    // One gentle wind for the whole world (metres a second): smoke and flags lean with it.
    PA.WIND = { X: 2.2, Z: -1.2 };
    PA.RAIL_X = -320; // the railway runs north along this line
    // The land rolls: hills up to about 75 m, from two octaves of value noise. It is flat at the
    // runway and at the coast, so the start and the sea stay level. Lakes only lie on the low
    // ground (see isLake), so the water is level and its shore is a gentle slope.
    // Objects, the plane and the painted ground all read this one height.
    function hillRise(X, Z) {
        const t = Math.min(1, Math.max(0, (noise2(X / 640 + 7.1, Z / 640 - 3.3) - 0.46) / 0.4));
        return t * t * (3 - 2 * t); // 0 on the low ground, 1 on the hilltops
    }
    PA.hillRise = hillRise;
    // Mountain ranges: broad, high ridges well apart (0 in the lowland, 1 on the peaks). Their
    // flanks are gentle (a wide ramp over a long wavelength), so the slope stays walkable by eye.
    function mountainRise(X, Z) {
        const t = Math.min(1, Math.max(0, (noise2(X / 2200 - 41.3, Z / 2200 + 17.9) - 0.62) / 0.3));
        return t * t * (3 - 2 * t);
    }
    PA.mountainRise = mountainRise;
    PA.THEATRE = { active: 'country' };
    function setTheatre(t) { PA.THEATRE.active = t; }
    PA.setTheatre = setTheatre;
    PA.CITY_ZONE = { x0: -2400, x1: -800, z0: 2500, z1: 6000 }; // free-for-all: the city block
    PA.ISLAND_ZONE_X = 1500; // free-for-all: the sea east of here
    // The city base: a flat grid of streets every 120 m (so the streets line up on the origin).
    // The island home: a disc of land round the origin, where the plane starts.
    PA.HOME_ISLAND_R = 700;
    function theatreAt(X, Z) {
        const a = PA.THEATRE.active;
        if (a !== 'free')
            return a;
        const w = noise2(Z / 300 + 3.3, X / 300 - 1.1) * 240 - 120; // the zone edges wander by up to 120 m
        if (X > PA.ISLAND_ZONE_X + w)
            return 'island';
        for (const th of PA.ZONE_ORDER) {
            const r = PA.ZONE_RECT[th];
            if (X > r.x0 - w && X < r.x1 + w && Z > r.z0 - w && Z < r.z1 + w)
                return th;
        }
        return 'country';
    }
    PA.theatreAt = theatreAt;
    // Islands in the sea: a noise field high enough makes land (up to about 15 m), with a beach at the edge.
    function islandH(X, Z) {
        if (PA.THEATRE.active === 'island' && Math.hypot(X, Z) < PA.HOME_ISLAND_R)
            return 3;
        const n = noise2(X / 420 + 13.3, Z / 420 - 5.9);
        const t = Math.min(1, Math.max(0, (n - 0.57) / 0.1));
        return 15 * t * t * (3 - 2 * t);
    }
    PA.islandH = islandH;
    // The island noise where islandH reaches 0.5 (the sea line, see isSea): smoothstep t = 0.1095 there.
    const ISLAND_SHORE_N = 0.5809;
    // Metres to the nearest shore, estimated from the island noise (about 800 m per unit of noise near
    // the sea line). In the island battle the home island's disc is land too, so its edge counts as a shore.
    function shoreDepth(X, Z) {
        const n = (x, z) => noise2(x / 420 + 13.3, z / 420 - 5.9);
        const v = n(X, Z);
        const gx = (n(X + 10, Z) - n(X - 10, Z)) / 20, gz = (n(X, Z + 10) - n(X, Z - 10)) / 20;
        const slope = Math.max(Math.hypot(gx, gz), 2e-4);
        let d = Math.max(0, ISLAND_SHORE_N - v) / slope;
        if (PA.THEATRE.active === 'island')
            d = Math.min(d, Math.max(0, Math.hypot(X, Z) - PA.HOME_ISLAND_R));
        return Math.min(d, 1000);
    }
    PA.shoreDepth = shoreDepth;
    // The runway of a city base or the island home: a strip along Z through the origin.
    function onRunway(X, Z) {
        return PA.THEATRE.active !== 'country' && Math.abs(X) < 14 && Math.abs(Z) < 260;
    }
    PA.onRunway = onRunway;
    // The countryside's own height: hills, mountains, the sea fade and the runway flatten.
    function countryBase(X, Z) {
        const c01 = (v) => Math.min(1, Math.max(0, v));
        const small = noise2(X / 170 + 1.9, Z / 170 + 5.2);
        const rise = hillRise(X, Z);
        const h = 72 * rise + 12 * (small - 0.5) * rise + 230 * mountainRise(X, Z) + 70 * mountainRise(X, Z) * (noise2(X / 420 + 5.5, Z / 420 - 9.1) - 0.5) * 2;
        const seaFade = c01((coastX(Z) - 120 - X) / 520); // 0 at the coast, 1 inland (a long ramp, so the mountains do not cliff)
        const runwayD = Math.max(Math.max(0, Math.abs(X) - 220) / 500, Math.max(0, -150 - Z) / 500, Math.max(0, Z - 1400) / 500);
        return h * seaFade * c01(runwayD);
    }
    function groundAt(X, Z) {
        const th = theatreAt(X, Z);
        if (th === 'island')
            return islandH(X, Z);
        const base = countryBase(X, Z);
        if (PA.isCountryTh(th))
            return base;
        // A zone's own ground fades into the countryside over its edge.
        const w = PA.zoneWeight(th, X, Z);
        const z = PA.zoneGround(th, X, Z);
        return w >= 1 ? z : w * z + (1 - w) * base;
    }
    PA.groundAt = groundAt;
    // A repeatable pseudo-random number from a cell (so the same place always looks the same).
    function cellNoise(i, j, salt) {
        let h = (i * 374761393 + j * 668265263 + salt * 2246822519) | 0;
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    }
    PA.cellNoise = cellNoise;
    // Integer hash of a grid point, 0 up to 1.
    function hash2(ix, iz) {
        let h = (ix * 374761393 + iz * 668265263) | 0;
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    }
    PA.hash2 = hash2;
    // Smooth value noise, 0 up to 1: the same place always gives the same value.
    function noise2(x, z) {
        const ix = Math.floor(x), iz = Math.floor(z);
        const fx = x - ix, fz = z - iz;
        const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
        const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
        return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
    }
    PA.noise2 = noise2;
    // The coastline wanders a little east and west as it runs north.
    function coastX(Z) {
        return PA.SEA_X - 45 + 90 * noise2(Z / 380, 13.7);
    }
    PA.coastX = coastX;
    function isSea(X, Z = 0) {
        const th = theatreAt(X, Z);
        if (th === 'island')
            return islandH(X, Z) < 0.5;
        if (th === 'city' || th === 'desert' || th === 'mountain' || th === 'river')
            return false;
        if (th === 'harbour') {
            const o = PA.originOf('harbour');
            return X - o.x > PA.quayU(Z - o.z);
        }
        return X > coastX(Z);
    }
    PA.isSea = isSea;
    // One field shapes both lakes and forests: lakes at its peaks, forests on the slopes round them.
    function wildValue(X, Z) {
        return noise2(X / 300 + 31.1, Z / 300 - 7.3) * 0.72 + noise2(X / 90 + 3.7, Z / 90 + 1.9) * 0.28;
    }
    PA.wildValue = wildValue;
    // The kind of country: farms where it is low, towns where it is high, open grass between.
    function regionValue(X, Z) {
        return noise2(X / 900 + 50.5, Z / 900 - 20.25);
    }
    PA.regionValue = regionValue;
    PA.LAKE_LEVEL = 0.74; // wildValue above this is a lake
    PA.FOREST_LEVEL = 0.6; // between this and the lake level is forest
    // A small pond in the farmland: 0 none, 1 water, 2 the sandy rim. Ponds sit on a 60 m grid,
    // each one at a random spot in its cell, so they are placed the same way every flight.
    // Each cell's pond is worked out once and kept in a small table (a cell's slot is reused by
    // another cell only when that cell is asked for: the entry is tagged with its cell).
    // Per entry: centre X, centre Z, radius (0 for no pond), cell i, cell j.
    const PN = 256;
    const pondTab = new Float64Array(PN * PN * 5).fill(NaN);
    function pondSlot(i, j) {
        const k = ((i & (PN - 1)) + (j & (PN - 1)) * PN) * 5;
        if (pondTab[k + 3] !== i || pondTab[k + 4] !== j) {
            pondTab[k + 3] = i;
            pondTab[k + 4] = j;
            pondTab[k + 2] = cellNoise(i, j, 103) > 0.12 ? 0 : 6 + 6 * cellNoise(i, j, 113);
            pondTab[k] = (i + 0.2 + 0.6 * cellNoise(i, j, 107)) * 60;
            pondTab[k + 1] = (j + 0.2 + 0.6 * cellNoise(i, j, 109)) * 60;
        }
        return k;
    }
    function pondAt(X, Z) {
        const ci = Math.floor(X / 60), cj = Math.floor(Z / 60);
        let rim = 0;
        for (let i = ci - 1; i <= ci + 1; i++) {
            for (let j = cj - 1; j <= cj + 1; j++) {
                const k = pondSlot(i, j), r = pondTab[k + 2];
                if (r === 0)
                    continue;
                const d = Math.hypot(X - pondTab[k], Z - pondTab[k + 1]) / r;
                if (d < 1)
                    return 1;
                if (d < 1.25)
                    rim = 2;
            }
        }
        return rim;
    }
    PA.pondAt = pondAt;
    function isLake(X, Z) {
        if (!PA.isCountryTh(theatreAt(X, Z)))
            return false;
        if (isSea(X, Z) || Math.abs(X - roadX(Z)) < 30 || Math.abs(X - PA.RAIL_X) < 20)
            return false;
        return wildValue(X, Z) > PA.LAKE_LEVEL && hillRise(X, Z) === 0 && mountainRise(X, Z) === 0;
    }
    PA.isLake = isLake;
    function isForest(X, Z) {
        if (!PA.isCountryTh(theatreAt(X, Z)))
            return false;
        if (isSea(X, Z) || Math.abs(X - roadX(Z)) < 16 || Math.abs(X - PA.RAIL_X) < 10)
            return false;
        const w = wildValue(X, Z);
        return w > PA.FOREST_LEVEL && w < PA.LAKE_LEVEL - 0.02;
    }
    PA.isForest = isForest;
    function biomeAt(X, Z) {
        if (isSea(X, Z))
            return 'sea';
        const th = theatreAt(X, Z);
        if (th === 'city')
            return 'town';
        if (th === 'island' || (th !== 'country' && th !== 'night'))
            return 'army';
        if (isLake(X, Z))
            return 'lake';
        if (isForest(X, Z))
            return 'forest';
        const r = regionValue(X, Z);
        if (r < 0.42)
            return 'farm';
        if (r > 0.66)
            return 'town';
        return 'army';
    }
    PA.biomeAt = biomeAt;
    // Where a thing is in the air, or its ground height when it is on the ground.
    function altOf(t) {
        return t.h !== undefined ? t.h : groundAt(t.X, t.Z);
    }
    PA.altOf = altOf;
    PA.KINDS = {
        tank_mbt: { r: 3.2, height: 2.6, hp: 2, points: 100, hostile: true, group: 'army', gun: { range: 350, cool: 1.4, speed: 320, type: 'mg', dmg: 4, elev: 0.3, spread: 0.05 } },
        tank_light: { r: 2.6, height: 2.0, hp: 1, points: 60, hostile: true, group: 'army', gun: { range: 320, cool: 1.6, speed: 320, type: 'mg', dmg: 4, elev: 0.3, spread: 0.05 } },
        apc: { r: 2.8, height: 2.2, hp: 1, points: 50, hostile: true, group: 'army', gun: { range: 320, cool: 1.2, speed: 320, type: 'mg', dmg: 4, elev: 0.6, spread: 0.06 } },
        truck: { r: 2.4, height: 2.6, hp: 1, points: 40, group: 'farm' },
        fuel: { r: 2.6, height: 2.6, hp: 1, points: 60, group: 'airfield' },
        sam: { r: 3.5, height: 3.5, hp: 2, points: 150, hostile: true, group: 'army', gun: { range: 1100, cool: 10, speed: 170, type: 'sam', dmg: 45, elev: 1.5, spread: 0 } },
        flak: { r: 2.6, height: 3.0, hp: 1, points: 80, hostile: true, group: 'army', gun: { range: 650, cool: 1.8, speed: 240, type: 'flak', dmg: 12, elev: 1.5, spread: 0.025 } },
        farm: { r: 4.0, height: 4.0, hp: 1, points: 30, group: 'farm' },
        barn: { r: 6, height: 3.5, hp: 1, points: 40, group: 'farm' },
        city: { r: 5.4, height: 12, hp: 3, points: 120, group: 'town' },
        barracks: { r: 8, height: 3.0, hp: 2, points: 120, group: 'army' },
        hangar: { r: 18, height: 5.0, hp: 3, points: 200, group: 'airfield' },
        jet: { r: 5, height: 2.5, hp: 1, points: 150, hostile: true, group: 'airfield' },
        ship: { r: 33, height: 3.0, hp: 4, points: 250, hostile: true, group: 'port', gun: { range: 800, cool: 2.6, speed: 280, type: 'cannon', dmg: 20, elev: 1.2, spread: 0.015 } },
        rail: { r: 2.5, height: 2.5, hp: 1, points: 40, group: 'rail' },
        fighter: { r: 6.5, height: 3.0, hp: 1, points: 200, hostile: true, group: 'air', gun: { range: 380, cool: 2.6, speed: 330, type: 'mg', dmg: 6, elev: 1.6, spread: 0.03 } },
        ally: { r: 5, height: 2.5, hp: 1, points: -300, group: 'air' },
        // The battle units (level and free-for-all fights). Several hits to sink the big ones.
        flag: { r: 6, height: 7, hp: 1, points: 0, group: 'army' }, // a marker: nothing fires at it
        bunker: { r: 4, height: 2.8, hp: 2, points: 150, hostile: true, group: 'army', gun: { range: 400, cool: 1.3, speed: 300, type: 'mg', dmg: 5, elev: 0.5, spread: 0.04 } },
        transformer: { r: 5, height: 5, hp: 3, points: 300, hostile: true, group: 'army' },
        searchlight: { r: 2.5, height: 7, hp: 2, points: 120, hostile: true, group: 'army', gun: { range: 650, cool: 2.2, speed: 300, type: 'mg', dmg: 4, elev: 1.4, spread: 0.04 } },
        riverboat: { r: 6, height: 2, hp: 2, points: 150, hostile: true, group: 'port', gun: { range: 520, cool: 2.4, speed: 280, type: 'cannon', dmg: 10, elev: 1.2, spread: 0.02 } },
        fastboat: { r: 7.5, height: 2, hp: 2, points: 150, hostile: true, group: 'port', gun: { range: 560, cool: 2.0, speed: 280, type: 'cannon', dmg: 10, elev: 1.2, spread: 0.02 } },
        merchant: { r: 39, height: 5, hp: 4, points: 0, group: 'port' },
        carrier: { r: 99, height: 6, hp: 6, points: 800, hostile: true, group: 'port', gun: { range: 900, cool: 4, speed: 280, type: 'cannon', dmg: 12, elev: 1.0, spread: 0.02 } },
        battleship: { r: 78, height: 6, hp: 10, points: 900, hostile: true, group: 'port', gun: { range: 1400, cool: 3, speed: 300, type: 'cannon', dmg: 25, elev: 1.2, spread: 0.02 } },
        destroyer: { r: 45, height: 4, hp: 2, points: 300, hostile: true, group: 'port', gun: { range: 900, cool: 2, speed: 280, type: 'cannon', dmg: 12, elev: 1.2, spread: 0.02 } },
        sam_ship: { r: 45, height: 5, hp: 2, points: 320, hostile: true, group: 'port', gun: { range: 1100, cool: 3, speed: 260, type: 'flak', dmg: 14, elev: 1.5, spread: 0.03 } },
        rival1: { r: 0.5, height: 0.3, hp: 1, points: 0, group: 'air' },
        rival2: { r: 0.5, height: 0.3, hp: 1, points: 0, group: 'air' },
        rival3: { r: 0.5, height: 0.3, hp: 1, points: 0, group: 'air' },
    };
    // Which kinds drive along the road (and how fast, metres per second).
    PA.DRIVES = { tank_mbt: 3, tank_light: 6, apc: 6, truck: 9, fuel: 7 };
    // Is this a mission target? Ground places and vehicles count; ships, rail and the air do not.
    // Is this a mission target? Enemy vehicles, guns and jets on the ground count; buildings,
    // civilians, ships and the air do not (ships have their own mission).
    function isObjective(t) {
        if (t.faction || !PA.KINDS[t.kind].hostile)
            return false;
        const group = PA.KINDS[t.kind].group;
        return group === 'army' || group === 'airfield';
    }
    PA.isObjective = isObjective;
    // Can the plane lock a missile on it? Only enemies: fighters, and hostile ground and sea units.
    // Buildings, farms, towns, trucks, rail, fuel, allies and rivals are neutral.
    function isHostile(t) {
        var _a;
        if (t.side)
            return t.side === 'theirs';
        if (t.faction)
            return t.faction === 'enemy';
        return !!((_a = PA.KINDS[t.kind]) === null || _a === void 0 ? void 0 : _a.hostile);
    }
    PA.isHostile = isHostile;
    function target(kind, X, Z, rand) {
        const info = PA.KINDS[kind];
        return {
            kind, X, Z, alive: true, points: info.points, hp: info.hp,
            cool: info.gun ? 1 + rand() * info.gun.cool : 0,
        };
    }
    PA.target = target;
    // A place on land for a cluster. It keeps off the road and the railway, so no house or
    // barn ends up sitting on a line.
    function landSite(rand, Z = 0) {
        let X = 0;
        for (let tries = 0; tries < 8; tries++) {
            X = (rand() - 0.5) * 900;
            if (Math.abs(X - roadX(Z)) > 40 && Math.abs(X - PA.RAIL_X) > 40)
                break;
        }
        return X;
    }
    PA.landSite = landSite;
    // Clusters of things in front of baseZ. Each cluster is one kind of place.
    // guns: whether the army, town and coast have anti-aircraft guns (missions decide this).
    // Clusters are spread this far apart along the route, so a flight has room between them.
    PA.SPACING = 220;
    function spawnTargets(rand, baseZ, count, guns = true) {
        const out = [];
        for (let i = 0; i < count; i++) {
            const Z = baseZ + i * PA.SPACING + rand() * 80;
            const roll = rand();
            const landX = landSite(rand, Z);
            // Some vehicles drive along the road, north or south.
            const driver = (kind, X, Z) => {
                const t = target(kind, X, Z, rand);
                if (PA.DRIVES[kind] !== undefined && rand() < 0.5) {
                    t.vZ = (rand() < 0.5 ? -1 : 1) * PA.DRIVES[kind];
                    t.roadOff = X - roadX(Z);
                }
                return t;
            };
            if (roll < 0.32) {
                // Army: tanks, carriers, a SAM site or a flak gun.
                const X = landX;
                out.push(driver('tank_mbt', roadX(Z) + 4, Z));
                out.push(driver(rand() < 0.5 ? 'tank_light' : 'apc', roadX(Z) - 6, Z + 4));
                if (!guns)
                    continue;
                if (rand() < 0.5)
                    out.push(target('sam', X - 10, Z + 10, rand));
                else
                    out.push(target('flak', X + 14, Z - 6, rand));
            }
            else if (roll < 0.5) {
                // Farm: houses, barns and a lorry.
                const X = landX;
                out.push(target('farm', X, Z, rand));
                out.push(target('barn', X + 12, Z + 9, rand));
                out.push(driver('truck', roadX(Z + 6) + 3, Z + 6));
            }
            else if (roll < 0.66) {
                // Town: towers, barracks and a SAM site.
                const X = landX;
                out.push(target('city', X, Z, rand));
                out.push(target('city', X + 8, Z + 6, rand));
                out.push(target('city', X - 7, Z + 9, rand));
                if (guns)
                    out.push(target('sam', X + 14, Z - 4, rand));
            }
            else if (roll < 0.78) {
                // Airfield: a hangar, parked jets and a fuel tanker.
                const X = Math.min(PA.SEA_X - 120, landX);
                out.push(target('hangar', X, Z, rand));
                out.push(target('jet', X + 12, Z + 8, rand));
                out.push(target('jet', X + 18, Z + 8, rand));
                out.push(target('fuel', X - 10, Z + 10, rand));
            }
            else if (roll < 0.9) {
                // Port: a ship on the sea, with a flak gun on the coast.
                const X = PA.SEA_X + 80 + rand() * 300;
                out.push(target('ship', X, Z, rand));
                if (guns)
                    out.push(target('flak', PA.SEA_X - 30, Z, rand));
            }
            else {
                // Railway: wagons on the line.
                const X = PA.RAIL_X;
                out.push(target('rail', X, Z, rand));
                out.push(target('rail', X, Z + 6, rand));
                out.push(target('barracks', X + 40, Z + 12, rand));
            }
        }
        return out;
    }
    PA.spawnTargets = spawnTargets;
    // An enemy fighter or an ally, flying in from far off.
    function spawnAir(rand, px, pz, enemy) {
        const bearing = (rand() - 0.5) * 1.2; // radians either side of the nose
        const dist = 1500 + rand() * 300;
        const X = px + Math.sin(bearing) * dist;
        const Z = pz + Math.cos(bearing) * dist;
        const h = 80 + rand() * 40;
        if (enemy) {
            return { kind: 'fighter', X, Z, h, alive: true, points: PA.KINDS.fighter.points, hp: 1,
                cool: 1 + rand() * 2, faction: 'enemy', age: 0 };
        }
        // Allies orbit a point near the front, at a steady height.
        const cx = px + (rand() - 0.5) * 600, cz = pz + 500 + rand() * 500;
        return { kind: 'ally', X: cx + 900, Z: cz, h: 90, alive: true, points: PA.KINDS.ally.points, hp: 1, cool: 0,
            faction: 'ally', orbit: { cx, cz, r: 900, ang: rand() * Math.PI * 2, w: 0.09 }, age: 0 };
    }
    PA.spawnAir = spawnAir;
    // The missions, in order. Mission 1 is a calm range day: no fighters and no guns, so the
    // first flight is about learning the controls. Later ones add fighters, guns and ships.
    // start: 'takeoff' from the runway, or 'return': already flying home, hull down, with
    // fighters on the tail (the first wave of them is there from the start).
    // wave: fighters per wave at the normal setting (2); the setting scales it.
    // The training goals: fly the dots or rings one after another. (The race has its own order.)
    function isOrderedGoal(goal) {
        return goal === 'dots' || goal === 'rings';
    }
    PA.isOrderedGoal = isOrderedGoal;
    PA.MISSIONS = [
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
    function missionFor(n) {
        const base = PA.MISSIONS[(n - 1) % PA.MISSIONS.length];
        const loop = Math.floor((n - 1) / PA.MISSIONS.length);
        return { ...base, count: base.count + loop, wave: base.wave > 0 ? base.wave + loop : 0 };
    }
    PA.missionFor = missionFor;
    // Training courses (jet). Dots are flown roughly over, in order; rings are flown through, in order.
    // They run north from the runway. Dots get further apart and smaller as you go (up to 50 of
    // them), so the first few are easy and the later ones ask for more distance and precision.
    PA.DOT_MAX = 50;
    // The course is not a straight line: it wanders left and right, and the rings are higher and
    // bigger at the start. A ring's size shrinks as you go on (70 m at first, 12 m at the end).
    // The ring settings (⚙️): the size scale for small, normal and big, and whether they fly high.
    PA.RING_SIZES = [0.6, 1, 1.45];
    function trainingCourse(rand, count, dot, rings = { size: 1, high: true }) {
        const out = [];
        let Z = dot ? 380 : 520;
        for (let i = 0; i < count; i++) {
            const X = Math.sin(i * 0.9) * (dot ? 120 : 220) + (rand() - 0.5) * 60;
            const last = dot && i === count - 1;
            if (dot && !last) {
                out.push({ X, Z: Z + rand() * 60, h: groundAt(X, Z), r: Math.max(24, 40 - i * 0.3), passed: false, dot: true });
                Z += 420 + Math.min(i, 25) * 18; // further apart, up to about 870 m
            }
            else if (last) {
                // The end of the dots is a big ring to fly through, not a dot.
                out.push({ X, Z, h: groundAt(X, Z) + 50, r: 60, passed: false });
            }
            else {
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
            if (!a.dot)
                a.yaw = Math.atan2(dx, dz || 1);
        }
        return out;
    }
    PA.trainingCourse = trainingCourse;
    // The race circuit: a loop about 3.8 km round, to the west of the runway. The plane starts
    // heading north on it, and the last gate sits on the start line, so one lap ends where it began.
    PA.RACE_GATES = 8;
    PA.RACE_OPTIMUM = 60; // m/s, about 115 knots: the speed the racers' pace is set against
    function raceCircuit() {
        const R = 600, cx = -600, cz = 0;
        const out = [];
        for (let i = 0; i < PA.RACE_GATES; i++) {
            const a = ((i + 1) / PA.RACE_GATES) * Math.PI * 2;
            const X = cx + R * Math.cos(a), Z = cz + R * Math.sin(a);
            // The gate faces along the course: the tangent of the circle at this point.
            const yaw = Math.atan2(-Math.sin(a), Math.cos(a));
            out.push({ X, Z, h: groundAt(X, Z) + 60 + 15 * Math.sin(a * 2), r: 45, passed: false, yaw });
        }
        return out;
    }
    PA.raceCircuit = raceCircuit;
    function makeMission(mode, seed, spec = PA.MISSIONS[0], rings) {
        var _a;
        const rand = random(seed);
        if (mode === 'glider') {
            const hoops = [];
            for (let i = 0; i < 24; i++) {
                const X = (rand() - 0.5) * 60;
                const Z = 220 + i * 110 + rand() * 30;
                hoops.push({ X, Z, h: groundAt(X, Z) + 12 + rand() * 40, r: 6, passed: false });
            }
            return { mode, targets: [], hoops };
        }
        if (mode === 'drone')
            return { mode, targets: [], hoops: droneCourse() };
        if (spec.goal === 'battle' && mode === 'jet') {
            // A theatre's fights, and in the free-for-all also the countryside clusters.
            const b = PA.makeBattles((_a = spec.theatre) !== null && _a !== void 0 ? _a : 'city', rand);
            const targets = spec.theatre === 'free' ? spawnTargets(rand, 520, 12, spec.guns) : [];
            return { mode, targets: targets.concat(b.targets), hoops: [], battles: b.battles };
        }
        // The first clusters start well out, so there is room to fly before anything is in reach.
        const targets = spawnTargets(rand, 520, 12, spec.guns);
        for (let i = 0; i < spec.ships; i++) {
            targets.push(target('ship', PA.SEA_X + 140 + rand() * 160, 620 + i * 220 + rand() * 60, rand));
        }
        const hoops = spec.goal === 'race' ? raceCircuit()
            : isOrderedGoal(spec.goal) ? trainingCourse(rand, spec.count, spec.goal === 'dots', rings)
                : [];
        return { mode, targets, hoops };
    }
    PA.makeMission = makeMission;
    // The drone race: a closed loop of gates over open fields, about 700 m round, low and high.
    // Gate 0 is just ahead of the start pad, which is at (0, 0) facing north.
    PA.DRONE_GATES = 14;
    function droneCourse() {
        const pts = [];
        for (let i = 0; i < PA.DRONE_GATES; i++) {
            const a = (i / PA.DRONE_GATES) * Math.PI * 2;
            const R = 100 + 28 * Math.sin(a * 3 + 0.6);
            // A loop that starts heading north from the pad and comes back round to it.
            const X = -Math.cos(a) * R * 1.25 + 125;
            const Z = Math.sin(a) * R + 40;
            const h = 3 + 4 * (1 + Math.sin(a * 2)) + (i % 4 === 2 ? 4 : 0);
            pts.push([X, Z, h]);
        }
        return pts.map((p, i) => {
            const prev = pts[(i + PA.DRONE_GATES - 1) % PA.DRONE_GATES], next = pts[(i + 1) % PA.DRONE_GATES];
            return { X: p[0], Z: p[1], h: groundAt(p[0], p[1]) + p[2], r: 3.2, passed: false, yaw: Math.atan2(next[0] - prev[0], next[1] - prev[1]) };
        });
    }
    PA.droneCourse = droneCourse;
})(PA || (PA = {}));
var PA;
(function (PA) {
    // ---- The theatres on the map ------------------------------------------------------------
    // Each theatre's own ground is written in local metres from its origin: the airstrip, the valley
    // road, the river, the quay. A level plays on that ground from its origin; in the free-for-all the
    // same ground sits in a zone of the big map, and it fades into the countryside at the zone's edge.
    PA.ZONE_ORDER = ['city', 'desert', 'mountain', 'night', 'river', 'harbour'];
    PA.ZONE_RECT = {
        city: { x0: -2400, x1: -800, z0: 2500, z1: 6000 },
        desert: { x0: -3600, x1: -2000, z0: -3600, z1: -1150 },
        mountain: { x0: -1600, x1: -200, z0: -4200, z1: -2600 },
        night: { x0: -2200, x1: -1000, z0: -1100, z1: 200 },
        river: { x0: -400, x1: 400, z0: 3800, z1: 6400 },
        harbour: { x0: 600, x1: 1400, z0: -3400, z1: -1200 },
    };
    PA.ZONE_ORIGIN = {
        city: { x: -1560, z: 2640 },
        desert: { x: -2800, z: -2250 },
        mountain: { x: -900, z: -3400 },
        night: { x: -1600, z: -600 },
        river: { x: 0, z: 5100 },
        harbour: { x: 600, z: -2300 },
        island: { x: 2200, z: 0 },
    };
    PA.RIVER_V = 700; // the river's centre line, metres north of the origin, at the origin's east-west line
    PA.RIVER_HALF = 45; // half its width
    PA.HARBOUR_QUAY = 180; // the quay wall, metres east of the origin
    // A theatre's origin: the origin of the map on its own, or its zone's origin in the free-for-all.
    function originOf(th) {
        var _a;
        if (PA.THEATRE.active !== 'free')
            return { x: 0, z: 0 };
        return (_a = PA.ZONE_ORIGIN[th]) !== null && _a !== void 0 ? _a : { x: 0, z: 0 };
    }
    PA.originOf = originOf;
    // The countryside (and the night, which is countryside in the dark): farms, forests, lakes, roads.
    function isCountryTh(th) {
        return th === 'country' || th === 'night';
    }
    PA.isCountryTh = isCountryTh;
    // How much a point belongs to its zone: 1 on a standalone map, and inside the zone; it ramps to 0
    // over 400 m at the zone's edge, where the countryside takes over.
    function zoneWeight(th, X, Z) {
        if (PA.THEATRE.active !== 'free')
            return 1;
        const r = PA.ZONE_RECT[th];
        if (!r)
            return 1;
        const d = Math.min(X - r.x0, r.x1 - X, Z - r.z0, r.z1 - Z);
        const t = Math.min(1, Math.max(0, d / 400));
        return t * t * (3 - 2 * t);
    }
    PA.zoneWeight = zoneWeight;
    function smooth(t) {
        const c = Math.min(1, Math.max(0, t));
        return c * c * (3 - 2 * c);
    }
    // The river: a meander across the zone, with two bridges either side of the origin.
    function riverV(u) {
        return PA.RIVER_V + 220 * Math.sin(u / 700);
    }
    PA.riverV = riverV;
    function riverD(X, Z) {
        const o = originOf('river');
        return Math.abs(Z - o.z - riverV(X - o.x));
    }
    PA.riverD = riverD;
    function bridgeAt(X, Z) {
        const o = originOf('river');
        return Math.abs(Math.abs(X - o.x) - 150) < 12 && riverD(X, Z) < 80;
    }
    PA.bridgeAt = bridgeAt;
    // The harbour: a quay wall that wanders a little, with the sea to the east of it.
    function quayU(v) {
        return PA.HARBOUR_QUAY + 60 * (PA.noise2(v / 380 + 1.3, 2.7) - 0.5);
    }
    PA.quayU = quayU;
    // The ground of a theatre (its own terrain, not the countryside's), from its origin.
    function zoneGround(th, X, Z) {
        const o = originOf(th);
        const u = X - o.x, v = Z - o.z;
        switch (th) {
            case 'city':
                return 0;
            case 'island':
                return PA.islandH(X, Z);
            case 'desert': {
                // Dunes, 4 m to 20 m, flat at the airstrip and near the origin.
                const fade = smooth((Math.max(0, Math.abs(u) - 200) / 300) + (Math.max(0, Math.abs(v) - 500) / 400));
                return 4 + fade * (14 * PA.noise2(u / 300 + 2.2, v / 300 - 3.1) + 3 * PA.noise2(u / 90 + 7.7, v / 90 + 1.4));
            }
            case 'mountain': {
                // A valley road along the origin's north line, with ridges up to about 340 m either side.
                const ridge = smooth((PA.noise2(u / 800 + 4.4, v / 800 - 2.1) - 0.35) / 0.4);
                const valley = smooth(Math.abs(u) / 340);
                return 40 + valley * (300 * ridge + 30 * (PA.noise2(u / 150, v / 150) - 0.5));
            }
            case 'river': {
                if (bridgeAt(X, Z))
                    return 1.2;
                if (riverD(X, Z) < PA.RIVER_HALF)
                    return -1.5; // the water
                return 2 + 2 * PA.noise2(u / 260 + 4.4, v / 260 - 1.2); // the banks, jungle
            }
            case 'harbour': {
                const q = quayU(v);
                if (u > q)
                    return 0; // the sea
                return u > q - 40 ? 2 : 2.5 + 2 * PA.noise2(u / 300, v / 300); // the quay, then the land
            }
            default:
                return 0;
        }
    }
    PA.zoneGround = zoneGround;
})(PA || (PA = {}));
var PA;
(function (PA) {
    // ---- Battles: two forces with an objective, support, retreat and waves ------------------
    // A theatre's fights are laid out once, from their seeds (makeBattles). While one is undecided,
    // stepBattle moves the units along their routes or at sea, lets each armed unit fire at the nearest
    // enemy in reach, has nearby allies draw on the same target, pulls a badly hit unit back to rest,
    // and launches a fresh wave on each side every WAVE_EVERY seconds.
    // Four kinds of fight: a flag (hold a ring), a sink (their carrier), a convoy (stop it, or get one
    // through to its destination) and a raid (destroy the targets).
    PA.BATTLE_EXPECT = 600; // seconds: a battle is expected to be over in ten minutes
    PA.WAVE_EVERY = 900; // seconds: a fresh wave every fifteen minutes while it is undecided
    PA.BATTLE_RESULT_TIME = 6; // seconds the result banner shows before the level ends
    PA.BATTLE_LIMIT = 1800; // seconds: after this the fight is decided by what is held
    const SUPPORT_RANGE = 600; // metres: an ally this close, under fire, is helped
    const HIT_CHANCE = 0.35; // the share of shots that land on a unit (the rest fall short)
    const RETREAT_AT = 1 / 3; // a unit below this share of its hits falls back
    const REST_TIME = 90; // seconds a retreated unit rests before it rejoins
    const FLAG_TAKE = 45; // seconds of uncontested control to take the flag
    const ROAD_SPEED = 4; // battle vehicles drive this many times faster than traffic
    // Speeds on a route, metres a second, where a unit is not a battle vehicle (convoys, boats).
    const ROUTE_SPEED = { truck: 9, riverboat: 10, fastboat: 9, merchant: 6, destroyer: 6 };
    PA.CONVOY_KINDS = ['truck', 'merchant'];
    PA.CITY_ORIGIN = { x: 0, z: 0 };
    PA.CITY_FREE = { x: -1560, z: 2640 }; // multiples of 120, so the streets line up on the origin
    const SEA_FREE = { x: 2200, z: 0 };
    PA.TRENCH_DZ = 1900; // the city trench lies this far north of its origin
    PA.TRENCH_HALF = 360; // and is this long either side
    const MOVERS = {
        tank_mbt: 'road', tank_light: 'road', apc: 'road', truck: 'road',
        destroyer: 'sea', sam_ship: 'sea', battleship: 'sea', carrier: 'sea', fastboat: 'sea', merchant: 'sea',
        riverboat: 'boat',
        bunker: 'static', flak: 'static', sam: 'static', searchlight: 'static', transformer: 'static',
    };
    const SEA_SPEED = { destroyer: 11, sam_ship: 9, battleship: 7, carrier: 0, fastboat: 9 };
    const RETREATS = (k) => k === 'tank_mbt' || k === 'tank_light' || k === 'apc' || k === 'destroyer' || k === 'sam_ship';
    // What a unit may shoot at, by its strengths and weaknesses. Anti-aircraft guns (flak, SAM) and
    // searchlights shoot only at the plane. Tanks and armoured cars hit the ground and river boats, never
    // ships at sea. Bunkers and other static guns hit the ground and boats, never ships. Ships hit ships,
    // boats and shore positions, never tanks inland. River boats hit the bank as well.
    function canHit(u, e, gun) {
        if (gun.type === 'flak' || gun.type === 'sam' || u.kind === 'searchlight')
            return false;
        const m = MOVERS[e.kind];
        if (!m)
            return false;
        const mover = MOVERS[u.kind];
        if (mover === 'sea')
            return m !== 'road';
        if (mover === 'boat')
            return true;
        return m !== 'sea';
    }
    PA.canHit = canHit;
    // The nearest water (or land) to a point, found by a ring search: a planned position that falls on the
    // wrong surface is moved to the closest right one.
    function nearSea(X, Z) {
        return nearWhere(X, Z, true);
    }
    PA.nearSea = nearSea;
    function nearLand(X, Z) {
        return nearWhere(X, Z, false);
    }
    PA.nearLand = nearLand;
    function nearWhere(X, Z, sea) {
        for (let r = 0; r <= 900; r += 25) {
            const n = r === 0 ? 1 : Math.round(2 * Math.PI * r / 25);
            for (let k = 0; k < n; k++) {
                const a = (k / n) * Math.PI * 2;
                const x = X + Math.sin(a) * r, z = Z + Math.cos(a) * r;
                if (PA.isSea(x, z) === sea)
                    return [x, z];
            }
        }
        return [X, Z];
    }
    function unit(kind, side, pos, bid, rand, route) {
        const [X, Z] = pos;
        const t = PA.target(kind, X, Z, rand);
        t.side = side;
        t.start = [X, Z];
        t.maxHp = t.hp;
        t.bstate = 'advance';
        t.stateT = 0;
        t.bid = bid;
        t.vH = side === 'ours' ? 0 : Math.PI;
        if (route) {
            t.route = route;
            t.ri = 0;
        }
        return t;
    }
    // The city base: a flat city of towers on a grid of blocks, our airbase in the south, and a trench
    // to the north with bunkers, guns and three tanks, its flag in the middle. Each side drives down the boulevard.
    function cityBattle(o, id, rand, out) {
        const ox = o.x, oz = o.z, tz = oz + PA.TRENCH_DZ;
        for (let kx = -5; kx <= 5; kx++) {
            for (let kz = 0; kz <= 12; kz++) {
                const X = ox + kx * 120 + 60, Z = oz + 240 + kz * 120;
                if (Math.abs(X - ox) < 40 || rand() < 0.35)
                    continue; // the boulevard stays clear
                out.push(PA.target('city', X, Z, rand));
            }
        }
        // Our airbase, south of the runway: neutral buildings.
        out.push(PA.target('hangar', ox - 200, oz - 60, rand));
        out.push(PA.target('fuel', ox - 120, oz - 100, rand));
        // The trench: bunkers, two guns and three tanks holding the line, and the flag.
        for (const dx of [-100, 100])
            out.push(unit('bunker', 'theirs', [ox + dx, tz + 5], id, rand));
        for (const dx of [0])
            out.push(unit('tank_mbt', 'theirs', [ox + dx, tz + 40], id, rand));
        out.push(unit('flak', 'theirs', [ox - 140, tz + 60], id, rand));
        out.push(unit('flak', 'theirs', [ox + 140, tz + 60], id, rand));
        const flag = { kind: 'flag', X: ox, Z: tz - 20, alive: true, points: 0, hp: 1, cool: 0 };
        out.push(flag);
        // Our start: out of the airbase, onto the boulevard. Ours drive up to the trench.
        const sx = ox - 60, sz = oz + 180;
        out.push(unit('tank_mbt', 'ours', [sx, sz], id, rand, [[ox - 14, tz - 40]]));
        out.push(unit('tank_mbt', 'ours', [sx - 14, sz - 20], id, rand, [[ox, tz - 40]]));
        out.push(unit('tank_light', 'ours', [sx + 14, sz - 20], id, rand, [[ox + 14, tz - 40]]));
        out.push(unit('apc', 'ours', [ox + 80, oz + 200], id, rand, [[ox + 28, tz - 40]]));
        out.push(unit('tank_light', 'ours', [ox + 80, oz + 230], id, rand, [[ox + 42, tz - 40]]));
        return {
            id, name: 'City base', kind: 'flag', t: 0, nextWave: PA.WAVE_EVERY, waves: 1, result: 'ongoing',
            wave: 'tanks', goal: [ox, tz - 20],
            flag: { X: ox, Z: tz - 20, r: 36, control: -FLAG_TAKE, holder: 'theirs' },
            spawns: { ours: [sx, sz], theirs: [ox, oz + 3000] },
        };
    }
    // The island sea: our carrier group in the west against theirs in the east, with shore batteries
    // on an island between. Sink their carrier before they sink ours.
    function islandBattle(o, id, rand, out) {
        const ox = o.x, oz = o.z;
        const sea = (dx, dz) => nearSea(ox + dx, oz + dz);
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
            id, name: 'Island battle', kind: 'sink', t: 0, nextWave: PA.WAVE_EVERY, waves: 1, result: 'ongoing',
            wave: 'boats', goal: sea(0, 2600),
            target: theirCarrier, guard: ourCarrier,
            spawns: { ours: sea(-250, 1600), theirs: sea(1100, 3900) },
        };
    }
    // The desert convoy: six trucks, two armoured cars and two light tanks drive north to the town across
    // the dunes. SAM sites on the dunes cover the road; our tanks, an APC and flak come from the south to stop it.
    function desertBattle(o, id, rand, out) {
        const ox = o.x, oz = o.z;
        const dest = [ox - 150, oz + 1000];
        const route = [dest];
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
            id, name: 'Desert convoy', kind: 'convoy', t: 0, nextWave: PA.WAVE_EVERY, waves: 1, result: 'ongoing',
            convoySide: 'theirs', dest, wave: 'tanks', goal: [ox - 150, oz + 300],
            spawns: { ours: [sx, sz], theirs: [cx, cz] },
        };
    }
    // The mountain pass: a valley road between ridges. Their guns are on the slopes, and their tanks hold
    // the flag at the pass. Our tanks come up the valley from the south.
    function mountainBattle(o, id, rand, out) {
        const ox = o.x, oz = o.z;
        const fx = ox, fz = oz + 60;
        out.push(unit('tank_mbt', 'theirs', [ox - 60, oz + 260], id, rand));
        out.push(unit('tank_light', 'theirs', [ox - 16, oz + 92], id, rand));
        out.push(unit('bunker', 'theirs', [ox - 120, oz + 120], id, rand));
        out.push(unit('bunker', 'theirs', [ox + 120, oz + 120], id, rand));
        out.push(unit('flak', 'theirs', [ox - 300, oz + 200], id, rand));
        out.push(unit('sam', 'theirs', [ox + 300, oz + 200], id, rand));
        const flag = { kind: 'flag', X: fx, Z: fz, alive: true, points: 0, hp: 1, cool: 0 };
        out.push(flag);
        const sx = ox, sz = oz - 700;
        out.push(unit('tank_mbt', 'ours', [sx - 40, sz], id, rand, [[fx - 30, fz - 20]]));
        out.push(unit('tank_mbt', 'ours', [sx + 40, sz], id, rand, [[fx + 30, fz - 20]]));
        out.push(unit('tank_light', 'ours', [sx, sz - 30], id, rand, [[fx, fz - 30]]));
        out.push(unit('tank_light', 'ours', [sx - 80, sz - 30], id, rand, [[fx - 40, fz - 30]]));
        out.push(unit('tank_light', 'ours', [sx + 80, sz - 30], id, rand, [[fx + 40, fz - 30]]));
        out.push(unit('apc', 'ours', [sx, sz - 60], id, rand, [[fx, fz - 40]]));
        return {
            id, name: 'Mountain pass', kind: 'flag', t: 0, nextWave: PA.WAVE_EVERY, waves: 1, result: 'ongoing',
            wave: 'tanks', goal: [fx, fz],
            flag: { X: fx, Z: fz, r: 36, control: -FLAG_TAKE, holder: 'theirs' },
            spawns: { ours: [sx, sz], theirs: [ox, oz + 700] },
        };
    }
    // The river crossing: our force on the south bank drives over the two bridges to take the flag on the
    // north bank. Their bunkers, tanks and flak hold the far bank, and two riverboats patrol the water.
    function riverBattle(o, id, rand, out) {
        const ox = o.x, oz = o.z;
        const fx = ox, fz = oz + 960;
        out.push(unit('bunker', 'theirs', [ox - 120, oz + 1040], id, rand));
        out.push(unit('tank_mbt', 'theirs', [ox - 40, oz + 1000], id, rand));
        out.push(unit('tank_light', 'theirs', [ox + 15, oz + 975], id, rand));
        out.push(unit('flak', 'theirs', [ox + 200, oz + 1000], id, rand));
        out.push(unit('sam', 'theirs', [ox - 200, oz + 1080], id, rand));
        const patrol = (u) => [ox + u, oz + PA.riverV(u)];
        out.push(unit('riverboat', 'theirs', patrol(-200), id, rand, [patrol(-300), patrol(300)]));
        const flag = { kind: 'flag', X: fx, Z: fz, alive: true, points: 0, hp: 1, cool: 0 };
        out.push(flag);
        const sz = oz - 300;
        out.push(unit('tank_mbt', 'ours', [ox + 150, sz], id, rand, [[ox + 150, oz + 400], [ox + 150, oz + 900], [fx, fz - 30]]));
        out.push(unit('tank_mbt', 'ours', [ox - 150, sz], id, rand, [[ox - 150, oz + 400], [ox - 150, oz + 900], [fx, fz - 30]]));
        out.push(unit('tank_light', 'ours', [ox, sz - 40], id, rand, [[ox + 150, oz + 400], [ox + 150, oz + 900], [fx, fz - 30]]));
        out.push(unit('apc', 'ours', [ox, sz - 80], id, rand, [[ox - 150, oz + 400], [ox - 150, oz + 900], [fx, fz - 30]]));
        return {
            id, name: 'River crossing', kind: 'flag', t: 0, nextWave: PA.WAVE_EVERY, waves: 1, result: 'ongoing',
            wave: 'tanks', goal: [fx, fz],
            flag: { X: fx, Z: fz, r: 36, control: -FLAG_TAKE, holder: 'theirs' },
            spawns: { ours: [ox, sz], theirs: [ox, oz + 1500] },
        };
    }
    // The night raid: three transformers at the power station, with searchlights and flak round them and
    // two tanks on guard. Our tanks come up from the south. Destroy the three before the time runs out.
    function nightBattle(o, id, rand, out) {
        const ox = o.x, oz = o.z;
        const raid = [];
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
            id, name: 'Night raid', kind: 'raid', t: 0, nextWave: PA.WAVE_EVERY, waves: 1, result: 'ongoing',
            wave: 'tanks', goal: [ox, oz + 700], raid,
            spawns: { ours: [ox, sz], theirs: [ox, oz + 1500] },
        };
    }
    // The harbour escort: three merchant ships leave the quay for the open sea to the north, with two
    // destroyers. Their fast boats come out of the east to stop them. Keep one merchant through to the exit.
    function harbourBattle(o, id, rand, out) {
        const ox = o.x, oz = o.z;
        const exit = [ox + 260, oz + 1400];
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
            id, name: 'Harbour escort', kind: 'convoy', t: 0, nextWave: PA.WAVE_EVERY, waves: 1, result: 'ongoing',
            convoySide: 'ours', dest: exit, wave: 'boats', goal: [ox + 300, oz + 400],
            spawns: { ours: [ox + 300, oz - 700], theirs: [ox + 900, oz + 200] },
        };
    }
    // The fights of a theatre: one level's fight, or in the free-for-all, all of them on the map.
    const LAYOUTS = [
        ['city', cityBattle], ['island', islandBattle], ['desert', desertBattle], ['mountain', mountainBattle],
        ['river', riverBattle], ['night', nightBattle], ['harbour', harbourBattle],
    ];
    function makeBattles(theatre, rand) {
        const targets = [], battles = [];
        if (theatre === 'free') {
            LAYOUTS.forEach(([th, make], i) => battles.push(make(PA.ZONE_ORIGIN[th], i + 1, rand, targets)));
        }
        else {
            const found = LAYOUTS.find(([th]) => th === theatre);
            if (found)
                battles.push(found[1]({ x: 0, z: 0 }, 1, rand, targets));
        }
        return { targets, battles };
    }
    PA.makeBattles = makeBattles;
    // A fresh wave for each side: tanks on the road, or boats at sea (a sink fight sends destroyers).
    function launchWave(b, targets, rand) {
        const [gx, gz] = b.goal;
        if (b.wave === 'tanks') {
            const kinds = [['tank_mbt', -14], ['tank_light', 14], ['apc', 0]];
            for (const [kind, lane] of kinds) {
                targets.push(unit(kind, 'ours', [b.spawns.ours[0] + lane, b.spawns.ours[1]], b.id, rand, [[gx + lane / 2, gz - 30]]));
                targets.push(unit(kind, 'theirs', [b.spawns.theirs[0] + lane, b.spawns.theirs[1]], b.id, rand, [[gx + lane / 2, gz + 70]]));
            }
        }
        else if (b.kind === 'sink') {
            targets.push(unit('destroyer', 'ours', [b.spawns.ours[0], b.spawns.ours[1] + 30], b.id, rand));
            targets.push(unit('destroyer', 'ours', [b.spawns.ours[0] + 40, b.spawns.ours[1]], b.id, rand));
            targets.push(unit('destroyer', 'theirs', [b.spawns.theirs[0], b.spawns.theirs[1] - 30], b.id, rand));
            targets.push(unit('destroyer', 'theirs', [b.spawns.theirs[0] + 40, b.spawns.theirs[1]], b.id, rand));
        }
        else {
            targets.push(unit('fastboat', 'ours', [b.spawns.ours[0], b.spawns.ours[1]], b.id, rand, [[gx, gz]]));
            targets.push(unit('fastboat', 'theirs', [b.spawns.theirs[0], b.spawns.theirs[1]], b.id, rand, [[gx, gz]]));
        }
    }
    // Move a unit toward a point at a speed (metres a second); returns the distance still to go.
    function moveTo(u, X, Z, speed, dt) {
        const dx = X - u.X, dz = Z - u.Z, d = Math.hypot(dx, dz);
        if (d < 1e-6)
            return 0;
        u.vH = Math.atan2(dx, dz);
        const step = speed * dt;
        if (d <= step) {
            u.X = X;
            u.Z = Z;
            return 0;
        }
        u.X += (dx / d) * step;
        u.Z += (dz / d) * step;
        return d - step;
    }
    // At sea a unit steers round land: it turns off its course by the least it needs to stay on the water.
    function seaStep(u, X, Z, speed, dt) {
        const base = Math.atan2(X - u.X, Z - u.Z);
        const step = speed * dt;
        for (const off of [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4, 1.9, -1.9, 2.5, -2.5]) {
            const h = base + off;
            if (PA.isSea(u.X + Math.sin(h) * (step + 30), u.Z + Math.cos(h) * (step + 30))) {
                u.X += Math.sin(h) * step;
                u.Z += Math.cos(h) * step;
                u.vH = h;
                return;
            }
        }
    }
    // Advance a road or river unit along its route. A riverboat patrols: back to the first waypoint at the end.
    function advanceRoute(u, dt) {
        var _a;
        if (!u.route || u.ri === undefined)
            return;
        if (u.ri >= u.route.length && u.kind === 'riverboat')
            u.ri = 0;
        if (u.ri >= u.route.length)
            return;
        const [wx, wz] = u.route[u.ri];
        const speed = (_a = ROUTE_SPEED[u.kind]) !== null && _a !== void 0 ? _a : PA.DRIVES[u.kind] * ROAD_SPEED;
        if (moveTo(u, wx, wz, speed, dt) === 0)
            u.ri++;
    }
    // At sea along a route: steer round the land toward the next waypoint.
    function seaRoute(u, dt) {
        var _a, _b;
        if (!u.route || u.ri === undefined || u.ri >= u.route.length)
            return;
        const [wx, wz] = u.route[u.ri];
        if (Math.hypot(wx - u.X, wz - u.Z) < 30) {
            u.ri++;
            return;
        }
        seaStep(u, wx, wz, (_b = (_a = ROUTE_SPEED[u.kind]) !== null && _a !== void 0 ? _a : SEA_SPEED[u.kind]) !== null && _b !== void 0 ? _b : 8, dt);
    }
    // Each side's goal at sea: their carrier (for ours) or our carrier (for theirs), while it lives.
    function seaGoal(b, u) {
        if (b.kind !== 'sink')
            return undefined;
        const g = u.side === 'ours' ? b.target : b.guard;
        return g && g.alive ? g : undefined;
    }
    // An unarmed unit (a truck, a merchant ship) still drives or sails its route.
    function moveUnarmed(u, dt) {
        const mover = MOVERS[u.kind];
        if (mover === 'road' || mover === 'boat')
            advanceRoute(u, dt);
        else if (mover === 'sea')
            seaRoute(u, dt);
    }
    // Step one battle: flag control, each unit's firing, movement and state, the waves, and the result.
    function stepBattle(b, targets, dt, host) {
        var _a, _b, _c, _d, _e, _f;
        if (b.result !== 'ongoing')
            return;
        b.t += dt;
        if (b.t >= b.nextWave) {
            b.nextWave += PA.WAVE_EVERY;
            b.waves++;
            launchWave(b, targets, host.rand);
        }
        const mine = targets.filter(t => t.alive && t.side && t.bid === b.id);
        if (b.flag) {
            const f = b.flag;
            let ours = 0, theirs = 0;
            for (const u of mine) {
                if (u.bstate === 'rest' || Math.hypot(u.X - f.X, u.Z - f.Z) > f.r)
                    continue;
                if (u.side === 'ours')
                    ours++;
                else
                    theirs++;
            }
            if (ours > 0 && theirs === 0)
                f.control = Math.min(FLAG_TAKE, f.control + dt);
            else if (theirs > 0 && ours === 0)
                f.control = Math.max(-FLAG_TAKE, f.control - dt);
            if (f.control >= FLAG_TAKE)
                f.holder = 'ours';
            else if (f.control <= -FLAG_TAKE)
                f.holder = 'theirs';
        }
        for (const u of mine) {
            if (!u.alive)
                continue;
            const gun = PA.KINDS[u.kind].gun;
            if (!gun) {
                moveUnarmed(u, dt);
                continue;
            }
            u.cool = ((_a = u.cool) !== null && _a !== void 0 ? _a : 0) - dt;
            if (u.bstate === 'rest') {
                u.stateT = ((_b = u.stateT) !== null && _b !== void 0 ? _b : 0) - dt;
                if (u.stateT <= 0) {
                    u.bstate = 'advance';
                    u.hp = Math.max(1, Math.ceil(((_c = u.maxHp) !== null && _c !== void 0 ? _c : 1) / 2));
                }
                continue;
            }
            if (u.bstate !== 'retreat' && RETREATS(u.kind) && u.hp <= ((_d = u.maxHp) !== null && _d !== void 0 ? _d : 1) * RETREAT_AT)
                u.bstate = 'retreat';
            // The target: the one it is already on, or the nearest enemy in reach, or one a friend close by is on.
            const inReach = (e) => e.alive && e.side !== u.side && e.bstate !== 'rest' && canHit(u, e, gun) && Math.hypot(e.X - u.X, e.Z - u.Z) <= gun.range;
            let tgt = u.engage && inReach(u.engage) ? u.engage : undefined;
            if (!tgt) {
                let best = Infinity;
                for (const e of mine)
                    if (inReach(e)) {
                        const d = Math.hypot(e.X - u.X, e.Z - u.Z);
                        if (d < best) {
                            best = d;
                            tgt = e;
                        }
                    }
            }
            if (!tgt) {
                for (const f of mine) {
                    if (f === u || f.side !== u.side || !f.alive || !f.engage || !inReach(f.engage))
                        continue;
                    if (Math.hypot(f.X - u.X, f.Z - u.Z) <= SUPPORT_RANGE) {
                        tgt = f.engage;
                        break;
                    }
                }
            }
            u.engage = tgt;
            const mover = (_e = MOVERS[u.kind]) !== null && _e !== void 0 ? _e : 'static';
            // Movement: back to the start when retreating; otherwise along the route, or toward the goal at sea.
            if (u.bstate === 'retreat') {
                const left = mover === 'sea' ? moveTo(u, u.start[0], u.start[1], SEA_SPEED[u.kind] || 8, dt)
                    : moveTo(u, u.start[0], u.start[1], PA.DRIVES[u.kind] * ROAD_SPEED, dt);
                if (left < 30) {
                    u.bstate = 'rest';
                    u.stateT = REST_TIME;
                }
            }
            else if (mover === 'road' || mover === 'boat') {
                if (!tgt || Math.hypot(tgt.X - u.X, tgt.Z - u.Z) > gun.range * 0.8)
                    advanceRoute(u, dt);
            }
            else if (mover === 'sea') {
                // Along its route first; once it has finished, it steers for its goal (the enemy carrier, in a sink).
                const onRoute = !!u.route && u.ri !== undefined && u.ri < u.route.length;
                if (!tgt || Math.hypot(tgt.X - u.X, tgt.Z - u.Z) > gun.range * 0.7) {
                    if (onRoute)
                        seaRoute(u, dt);
                    else {
                        const goal = seaGoal(b, u);
                        const speed = (_f = SEA_SPEED[u.kind]) !== null && _f !== void 0 ? _f : 0;
                        if (goal && speed > 0)
                            seaStep(u, goal.X, goal.Z, speed, dt);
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
                if (u.side === 'theirs' && planeD <= gun.range && u.cool <= 0 && host.fire(u, gun))
                    u.cool = gun.cool * (0.7 + host.rand() * 0.6);
            }
            else if (u.side === 'theirs' && planeD <= gun.range && planeD < tgtD) {
                if (u.cool <= 0 && host.fire(u, gun))
                    u.cool = gun.cool * (0.7 + host.rand() * 0.6);
            }
            else if (tgt) {
                if (mover !== 'road' || !u.route)
                    u.vH = Math.atan2(tgt.X - u.X, tgt.Z - u.Z);
                if (u.cool <= 0 && tgtD <= gun.range) {
                    u.cool = gun.cool * (0.7 + host.rand() * 0.6);
                    if (host.rand() < HIT_CHANCE)
                        host.hit(tgt, 1);
                    else
                        host.puff(tgt.X, tgt.Z);
                }
            }
            else if (u.side === 'theirs' && u.cool <= 0 && host.fire(u, gun)) {
                u.cool = gun.cool * (0.7 + host.rand() * 0.6);
            }
        }
        // The result: a flag held, a carrier sunk, a convoy stopped or through, the raid done, or the time run out.
        if (b.kind === 'convoy' && b.dest && b.convoySide) {
            const cv = targets.filter(t => t.bid === b.id && t.side === b.convoySide && PA.CONVOY_KINDS.includes(t.kind));
            const [dx, dz] = b.dest;
            const theirs = b.convoySide === 'theirs';
            if (cv.some(t => t.alive && Math.hypot(t.X - dx, t.Z - dz) < 60))
                decide(b, theirs ? 'lost' : 'won', host);
            else if (!cv.some(t => t.alive))
                decide(b, theirs ? 'won' : 'lost', host);
            else if (b.t >= PA.BATTLE_LIMIT)
                decide(b, 'lost', host);
        }
        else if (b.kind === 'raid') {
            if (b.raid && b.raid.every(t => !t.alive))
                decide(b, 'won', host);
            else if (b.t >= PA.BATTLE_LIMIT)
                decide(b, 'lost', host);
        }
        else if (b.flag) {
            if (b.flag.holder === 'ours')
                decide(b, 'won', host);
            else if (b.t >= PA.BATTLE_LIMIT)
                decide(b, 'lost', host);
        }
        else if (b.target && !b.target.alive)
            decide(b, 'won', host);
        else if (b.guard && !b.guard.alive)
            decide(b, 'lost', host);
        else if (b.t >= PA.BATTLE_LIMIT)
            decide(b, 'lost', host);
    }
    PA.stepBattle = stepBattle;
    function decide(b, result, host) {
        b.result = result;
        host.decided(b);
    }
})(PA || (PA = {}));
// Light: where the sun is, what colour the sun and the sky are, and where the cloud deck is.
// Research in research/landscape/. The solar position is the Meeus / NOAA method, ported from
// the Generate Clouds project (js/sun.js). The game's axes: X east, Y up, Z north (the start heading).
var PA;
(function (PA) {
    PA.PLACE = { lat: 51, lon: 0 }; // a mid-latitude place, in solar time
    PA.DAY_MS = Date.UTC(2026, 9, 1); // the day: 1 October, midnight UT
    PA.START_HOUR = 14.5; // the clock starts mid-afternoon: the sun is low
    // Where the sun is at a moment (ms since 1970, UT) for a place. Elevation above the horizon, and
    // the compass bearing (0 north, 90 east).
    function solarPos(ms, lat, lon) {
        const rad = Math.PI / 180;
        const d = ms / 86400000 + 2440587.5 - 2451545.0;
        const g = rad * (357.529 + 0.98560028 * d);
        const q = 280.459 + 0.98564736 * d;
        const L = rad * (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g));
        const e = rad * (23.439 - 0.00000036 * d);
        const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
        const dec = Math.asin(Math.sin(e) * Math.sin(L));
        const gmst = (18.697374558 + 24.06570982441908 * d) % 24;
        const ha = rad * (gmst * 15 + lon) - ra;
        const la = rad * lat;
        const el = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha));
        const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(la) - Math.sin(la) * Math.cos(ha));
        return { el: el / rad, az: ((az / rad) % 360 + 360) % 360 };
    }
    PA.solarPos = solarPos;
    // The unit vector toward the sun, in the game's axes: east is +X, north is +Z, up is +Y.
    function sunVector(el, az) {
        const rad = Math.PI / 180;
        const e = el * rad, a = az * rad;
        return [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
    }
    PA.sunVector = sunVector;
    // The sky palette, by sun elevation: [elevation, zenith, horizon]. Blended between the keys.
    const SKY_KEYS = [
        [10, [78, 152, 222], [246, 226, 206]], // day
        [0, [92, 140, 206], [252, 190, 128]], // golden hour, the sun on the horizon
        [-6, [62, 88, 150], [236, 122, 104]], // civil twilight: the orange band
        [-12, [34, 46, 92], [92, 80, 120]], // nautical twilight
        [-18, [14, 20, 42], [30, 34, 58]], // astronomical twilight: almost night
    ];
    function mix(a, b, t) {
        return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    }
    function palette(el) {
        if (el >= SKY_KEYS[0][0])
            return { zenith: SKY_KEYS[0][1], horizon: SKY_KEYS[0][2] };
        for (let i = 0; i < SKY_KEYS.length - 1; i++) {
            const hi = SKY_KEYS[i], lo = SKY_KEYS[i + 1];
            if (el >= lo[0]) {
                const t = (hi[0] - el) / (hi[0] - lo[0]);
                const s = t * t * (3 - 2 * t); // a smooth step between the keys
                return { zenith: mix(hi[1], lo[1], s), horizon: mix(hi[2], lo[2], s) };
            }
        }
        const last = SKY_KEYS[SKY_KEYS.length - 1];
        return { zenith: last[1], horizon: last[2] };
    }
    // The light at a moment on the solar clock.
    function lightAt(hours) {
        const ms = PA.DAY_MS + hours * 3600000;
        const p = solarPos(ms, PA.PLACE.lat, PA.PLACE.lon);
        const sun = sunVector(p.el, p.az);
        const pal = palette(p.el);
        // Direct sun: full above 6 degrees, fading to nothing at the horizon.
        const direct = Math.max(0, Math.min(1, p.el / 6));
        // The colour of the sun: white-gold high up, warm and deeper orange as it sinks.
        const warm = Math.max(0, Math.min(1, p.el / 10));
        const sunCol = [255, 168 + 78 * warm, 92 + 128 * warm];
        // Ambient sky light: the sky's colour (mostly overhead), with a floor so night is dim, not black.
        const sky = (k) => (0.6 * pal.zenith[k] + 0.4 * pal.horizon[k]) / 255;
        const ambient = [0, 1, 2].map(k => 0.16 + 0.9 * sky(k));
        return { hours, el: p.el, az: p.az, sun, sunCol, direct, zenith: pal.zenith, horizon: pal.horizon, ambient };
    }
    PA.lightAt = lightAt;
    // The solar clock: hours from midnight, wrapped to 0-24.
    function wrapHours(h) {
        return ((h % 24) + 24) % 24;
    }
    PA.wrapHours = wrapHours;
    // ---- Clouds: one deck of cumulus at a height ------------------------------------------
    PA.CLOUD_BASE = 520; // metres: the flat base of the deck
    PA.CLOUD_SCALE = 300; // metres: the size of one cloud cell in the noise
    PA.CLOUD_COVER = 0.42; // the default: about 40% of the sky is cloud
    PA.WEATHER = {
        clear: { name: 'Clear', cover: 0.12, wind: 1, storm: 0, rain: false, thunder: false, dust: false, weight: 3 },
        scattered: { name: 'Scattered cloud', cover: 0.42, wind: 1, storm: 0, rain: false, thunder: false, dust: false, weight: 3 },
        overcast: { name: 'Overcast', cover: 0.85, wind: 1, storm: 0.25, rain: false, thunder: false, dust: false, weight: 1 },
        rain: { name: 'Rain', cover: 0.9, wind: 1.5, storm: 0.6, rain: true, thunder: false, dust: false, weight: 1 },
        thunder: { name: 'Thunderstorm', cover: 0.97, wind: 2.5, storm: 0.9, rain: true, thunder: true, dust: false, weight: 0.5 },
        windy: { name: 'Windy', cover: 0.5, wind: 3, storm: 0, rain: false, thunder: false, dust: false, weight: 1 },
        dust: { name: 'Dust storm', cover: 0.2, wind: 2, storm: 0.4, rain: false, thunder: false, dust: true, weight: 0.5 },
    };
    PA.CLIMATES = {
        temperate: { name: 'Temperate', weights: { clear: 3, scattered: 3, overcast: 1, rain: 1, thunder: 0.4, windy: 1, dust: 0.1 } },
        dry: { name: 'Dry', weights: { clear: 5, scattered: 1.5, overcast: 0.2, rain: 0.05, thunder: 0.2, windy: 1, dust: 1.5 } },
        wet: { name: 'Wet', weights: { clear: 0.8, scattered: 2, overcast: 2.5, rain: 2.2, thunder: 1.2, windy: 0.8, dust: 0 } },
        stormy: { name: 'Stormy', weights: { clear: 0.8, scattered: 1.5, overcast: 1.5, rain: 1.5, thunder: 2.5, windy: 2, dust: 0.3 } },
    };
    // A number from 0 up to 1 that is the same for the same seed and different for each k.
    function fracOf(seed, k) {
        const x = Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453;
        return x - Math.floor(x);
    }
    PA.fracOf = fracOf;
    function climateFor(seed) {
        const keys = Object.keys(PA.CLIMATES);
        return keys[Math.floor(fracOf(seed, 1) * keys.length)];
    }
    PA.climateFor = climateFor;
    // The weather for a flight, from its map's climate: different from one flight to the next.
    function weatherFor(seed) {
        const w = PA.CLIMATES[climateFor(seed)].weights;
        const keys = Object.keys(w);
        const total = keys.reduce((s, k) => s + w[k], 0);
        let r = fracOf(seed, 2) * total;
        for (const k of keys) {
            r -= w[k];
            if (r < 0)
                return k;
        }
        return 'clear';
    }
    PA.weatherFor = weatherFor;
    // The wind on a map: a random direction, and a speed of 1.5 to 4 m/s. The clouds drift with it,
    // and so do the smoke, the dust and the flags. A storm's wind is already multiplied by its weather.
    function windFor(seed) {
        const a = fracOf(seed, 3) * Math.PI * 2;
        const speed = 1.5 + fracOf(seed, 4) * 2.5;
        return [Math.sin(a) * speed, Math.cos(a) * speed];
    }
    PA.windFor = windFor;
    PA.CLOUD_LAYERS = [
        { base: 520, cell: 30, n: 200, scale: PA.CLOUD_SCALE, seed: 0, coverBase: PA.CLOUD_COVER, coverMul: 1, alpha: 1, fadeFrom: 1200 }, // low: cumulus
        { base: 1700, cell: 60, n: 100, scale: 520, seed: 37, coverBase: 0.3, coverMul: 0.8, alpha: 0.7, fadeFrom: 3000 }, // middle: altocumulus
        { base: 4300, cell: 120, n: 100, scale: 700, seed: 71, coverBase: 0.3, coverMul: 0.3, alpha: 0.45, fadeFrom: 6000 }, // high: thin cirrus
    ];
    // The cloud density of one layer at ground position (X, Z) at time t (seconds): 0 is clear, 1 is
    // cloud. Three octaves of value noise, drifting with the wind. The threshold moves with the cover,
    // so more cover means more of the noise is cloud. The ramp is soft, so the edges are soft.
    function cloudDensityLayer(X, Z, t, weatherCover, windScale, layer, wind = [PA.WIND.X, PA.WIND.Z]) {
        const u = (X - wind[0] * windScale * t) / layer.scale + layer.seed, v = (Z - wind[1] * windScale * t) / layer.scale + layer.seed * 0.7;
        const f = PA.noise2(u, v) * 0.55 + PA.noise2(u * 2.1 + 5.2, v * 2.1 + 1.3) * 0.3 + PA.noise2(u * 4.3 + 9.1, v * 4.3 + 7.7) * 0.15;
        const cover = layer.coverBase + (weatherCover - PA.CLOUD_COVER) * layer.coverMul;
        const th = 0.52 - (cover - PA.CLOUD_COVER) * 0.45;
        const x = (f - th) * 6;
        return x <= 0 ? 0 : x >= 1 ? 1 : x;
    }
    PA.cloudDensityLayer = cloudDensityLayer;
    // The low deck's density (the first layer), as before.
    function cloudDensity(X, Z, t, cover = PA.CLOUD_COVER, windScale = 1) {
        return cloudDensityLayer(X, Z, t, cover, windScale, PA.CLOUD_LAYERS[0]);
    }
    PA.cloudDensity = cloudDensity;
    // The object tint: how much of the sun's colour and the sky's light reaches things on the ground,
    // per channel (0 to 1). Full day is 1 everywhere, dusk takes on the sun's warmth, night is dim.
    function lightTint(L) {
        return [0, 1, 2].map(k => Math.max(0, Math.min(1, L.ambient[k] * 0.8 + (L.sunCol[k] / 255) * 0.5 * L.direct)));
    }
    PA.lightTint = lightTint;
    // Where the sun's ray from ground point (X, Z) meets the deck, and how much cloud is on it.
    // Returns the cloud density at that point: the shadow on the ground is 1 minus this, times a share.
    function cloudShadow(X, Z, t, sun, el) {
        if (el <= 2)
            return 0;
        const reach = PA.CLOUD_BASE / Math.tan(el * Math.PI / 180);
        const hz = Math.hypot(sun[0], sun[2]) || 1;
        const px = X + (sun[0] / hz) * reach, pz = Z + (sun[2] / hz) * reach;
        return cloudDensity(px, pz, t);
    }
    PA.cloudShadow = cloudShadow;
})(PA || (PA = {}));
// Voxel models and sprite stacking.
//
// Each object is a small 3-D grid of coloured cubes (voxels): x across (left to right),
// y along (the nose or front at y = 0, the back at the far end), z up from the ground.
// The model is baked once into horizontal slices, one image per layer of voxels. To draw
// it, the slices are stacked from the bottom up, each turned to the camera and squashed
// by the viewing angle. The stack reads as a solid 3-D object from any direction, and it
// changes as you fly round it. This is "sprite stacking".
var PA;
(function (PA) {
    // A model on a different voxel grid, fitted to real metres (a narrower tank, a shorter truck).
    // Each new voxel takes the first painted voxel of the old ones it covers, so thin parts survive a
    // smaller grid; where the new grid is finer, it takes the old voxel it falls in.
    function resampleVoxels(src, w, l, h, size) {
        const out = new Voxels(w, l, h, size);
        for (let z = 0; z < h; z++) {
            const z0 = Math.floor(z * src.h / h), z1 = Math.max(z0 + 1, Math.floor((z + 1) * src.h / h));
            for (let y = 0; y < l; y++) {
                const y0 = Math.floor(y * src.l / l), y1 = Math.max(y0 + 1, Math.floor((y + 1) * src.l / l));
                for (let x = 0; x < w; x++) {
                    const x0 = Math.floor(x * src.w / w), x1 = Math.max(x0 + 1, Math.floor((x + 1) * src.w / w));
                    let c = 0;
                    for (let sz = z0; sz < Math.min(z1, src.h) && !c; sz++)
                        for (let sy = y0; sy < Math.min(y1, src.l) && !c; sy++)
                            for (let sx = x0; sx < Math.min(x1, src.w) && !c; sx++)
                                c = src.data[(sz * src.l + sy) * src.w + sx];
                    out.data[(z * l + y) * w + x] = c;
                }
            }
        }
        return out;
    }
    PA.resampleVoxels = resampleVoxels;
    class Voxels {
        // w, l, h: size in voxels. size: metres per voxel.
        constructor(w, l, h, size) {
            this.w = w;
            this.l = l;
            this.h = h;
            this.size = size;
            this.data = new Uint32Array(w * l * h);
        }
        at(x, y, z) {
            return (z * this.l + y) * this.w + x;
        }
        inside(x, y, z) {
            return x >= 0 && y >= 0 && z >= 0 && x < this.w && y < this.l && z < this.h;
        }
        set(x, y, z, rgb) {
            x = Math.floor(x);
            y = Math.floor(y);
            z = Math.floor(z);
            if (this.inside(x, y, z))
                this.data[this.at(x, y, z)] = (rgb & 0xffffff) | 0x1000000;
        }
        clear(x, y, z) {
            x = Math.floor(x);
            y = Math.floor(y);
            z = Math.floor(z);
            if (this.inside(x, y, z))
                this.data[this.at(x, y, z)] = 0;
        }
        get(x, y, z) {
            if (!this.inside(x, y, z))
                return 0;
            return this.data[this.at(x, y, z)];
        }
        // A solid box, from (x0, y0, z0) up to but not including (x1, y1, z1).
        box(x0, y0, z0, x1, y1, z1, rgb) {
            for (let z = Math.floor(z0); z < z1; z++)
                for (let y = Math.floor(y0); y < y1; y++)
                    for (let x = Math.floor(x0); x < x1; x++)
                        this.set(x, y, z, rgb);
            return this;
        }
        // Remove a box of voxels (to shape a slope, a notch or a gap).
        cut(x0, y0, z0, x1, y1, z1) {
            for (let z = Math.floor(z0); z < z1; z++)
                for (let y = Math.floor(y0); y < y1; y++)
                    for (let x = Math.floor(x0); x < x1; x++)
                        this.clear(x, y, z);
            return this;
        }
        // An ellipsoid centred at (cx, cy, cz) with radii rx, ry, rz (in voxels).
        ellipsoid(cx, cy, cz, rx, ry, rz, rgb) {
            for (let z = Math.floor(cz - rz); z <= cz + rz; z++)
                for (let y = Math.floor(cy - ry); y <= cy + ry; y++)
                    for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
                        const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry, dz = (z + 0.5 - cz) / rz;
                        if (dx * dx + dy * dy + dz * dz <= 1)
                            this.set(x, y, z, rgb);
                    }
            return this;
        }
        // A tube running along y (front to back), with an elliptical cross-section.
        tubeY(cx, cz, y0, y1, rx, rz, rgb) {
            for (let y = Math.floor(y0); y < y1; y++)
                for (let z = Math.floor(cz - rz); z <= cz + rz; z++)
                    for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
                        const dx = (x + 0.5 - cx) / rx, dz = (z + 0.5 - cz) / rz;
                        if (dx * dx + dz * dz <= 1)
                            this.set(x, y, z, rgb);
                    }
            return this;
        }
        // A tube running along x (side to side).
        tubeX(cy, cz, x0, x1, ry, rz, rgb) {
            for (let x = Math.floor(x0); x < x1; x++)
                for (let z = Math.floor(cz - rz); z <= cz + rz; z++)
                    for (let y = Math.floor(cy - ry); y <= cy + ry; y++) {
                        const dy = (y + 0.5 - cy) / ry, dz = (z + 0.5 - cz) / rz;
                        if (dy * dy + dz * dz <= 1)
                            this.set(x, y, z, rgb);
                    }
            return this;
        }
        // A round column or cone standing on the ground, radius r0 at the bottom and r1 at the top.
        cone(cx, cy, z0, z1, r0, r1, rgb) {
            for (let z = Math.floor(z0); z < z1; z++) {
                const t = (z - z0) / Math.max(1, z1 - z0 - 1);
                const r = r0 + (r1 - r0) * t;
                for (let y = Math.floor(cy - r); y <= cy + r; y++)
                    for (let x = Math.floor(cx - r); x <= cx + r; x++) {
                        const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
                        if (dx * dx + dy * dy <= r * r)
                            this.set(x, y, z, rgb);
                    }
            }
            return this;
        }
        // A pitched roof over the rectangle x0..x1, y0..y1, starting at height z0.
        // The ridge runs along x when alongX, otherwise along y.
        roof(x0, y0, x1, y1, z0, alongX, rgb, ridge) {
            const span = alongX ? y1 - y0 : x1 - x0;
            const layers = Math.ceil(span / 2);
            for (let k = 0; k < layers; k++) {
                const z = z0 + k;
                const col = k === layers - 1 && ridge !== undefined ? ridge : rgb;
                if (alongX)
                    this.box(x0, y0 + k, z, x1, y1 - k, z + 1, col);
                else
                    this.box(x0 + k, y0, z, x1 - k, y1, z + 1, col);
            }
            return this;
        }
        // Change the colour of every voxel by a rule (for patterns: windows, camouflage, stripes).
        paint(rule) {
            for (let z = 0; z < this.h; z++)
                for (let y = 0; y < this.l; y++)
                    for (let x = 0; x < this.w; x++) {
                        const v = this.data[this.at(x, y, z)];
                        if (!v)
                            continue;
                        const next = rule(x, y, z, v & 0xffffff);
                        if (next === null)
                            this.data[this.at(x, y, z)] = 0;
                        else
                            this.data[this.at(x, y, z)] = (next & 0xffffff) | 0x1000000;
                    }
            return this;
        }
    }
    PA.Voxels = Voxels;
    // The model rolled about its own length (radians, + = right side down), as a new grid. Stacked from
    // the bottom up like any other, it shows its real side and belly, which turning the picture cannot.
    // The axis is at height axisZ in the old grid, and in the middle of the new one.
    function rollVoxels(src, angle, axisZ) {
        const r = Math.ceil(Math.hypot(src.w / 2, Math.max(axisZ, src.h - axisZ)));
        const out = new Voxels(2 * r, src.l, 2 * r, src.size);
        const c = Math.cos(angle), s = Math.sin(angle);
        for (let z = 0; z < out.h; z++) {
            for (let x = 0; x < out.w; x++) {
                const dx = x + 0.5 - r, dz = z + 0.5 - r;
                const sx = Math.floor(dx * c - dz * s + src.w / 2), sz = Math.floor(dx * s + dz * c + axisZ);
                if (sx < 0 || sz < 0 || sx >= src.w || sz >= src.h)
                    continue;
                for (let y = 0; y < src.l; y++) {
                    const v = src.get(sx, y, sz);
                    if (v)
                        out.set(x, y, z, v & 0xffffff);
                }
            }
        }
        return out;
    }
    PA.rollVoxels = rollVoxels;
    function shadeRGB(rgb, f) {
        const r = Math.min(255, ((rgb >> 16) & 255) * f);
        const g = Math.min(255, ((rgb >> 8) & 255) * f);
        const b = Math.min(255, (rgb & 255) * f);
        return [r, g, b];
    }
    // Bake the voxels into slices. Light is baked in: top faces bright, sides darker, the
    // lower layers a little darker again (shade under the body), a soft lit side on the left,
    // and a tiny variation per voxel so surfaces are not flat.
    function bake(v) {
        const slices = [];
        let top = 0, sr = 0, sg = 0, sb = 0, n = 0;
        for (let z = 0; z < v.h; z++) {
            let any = false;
            const img = new ImageData(v.w, v.l);
            for (let y = 0; y < v.l; y++) {
                for (let x = 0; x < v.w; x++) {
                    const c = v.get(x, y, z);
                    if (!c)
                        continue;
                    any = true;
                    const rgb = c & 0xffffff;
                    const exposedTop = !v.get(x, y, z + 1);
                    let f = exposedTop ? 1.1 : 0.8;
                    f *= 0.82 + 0.18 * (z / Math.max(1, v.h - 1));
                    if (!v.get(x - 1, y, z))
                        f *= 1.05;
                    if (!v.get(x + 1, y, z))
                        f *= 0.93;
                    if (!v.get(x, y - 1, z))
                        f *= 1.02;
                    if (!v.get(x, y + 1, z))
                        f *= 0.95;
                    f *= 0.97 + 0.06 * PA.hash2(x * 7 + z * 131, y * 13 + z * 17);
                    const [r, g, b] = shadeRGB(rgb, f);
                    const o = (y * v.w + x) * 4;
                    img.data[o] = r;
                    img.data[o + 1] = g;
                    img.data[o + 2] = b;
                    img.data[o + 3] = 255;
                    if (exposedTop) {
                        sr += r;
                        sg += g;
                        sb += b;
                        n++;
                    }
                }
            }
            if (!any) {
                slices.push(null);
                continue;
            }
            top = z;
            const cv = document.createElement('canvas');
            cv.width = v.w;
            cv.height = v.l;
            const cx = cv.getContext('2d');
            if (cx)
                cx.putImageData(img, 0, 0);
            slices.push(cv);
        }
        const avg = n ? 'rgb(' + Math.round(sr / n) + ',' + Math.round(sg / n) + ',' + Math.round(sb / n) + ')' : '#888';
        return { w: v.w, l: v.l, h: v.h, size: v.size, slices, top, avg };
    }
    PA.bake = bake;
    // The 2-D part of the placement, shared by the drawing and by modelToScreen.
    function frame(m, p) {
        const sinE = Math.max(0.14, Math.sin(p.elev));
        const cosE = Math.cos(Math.min(Math.PI / 2, Math.max(0, p.elev)));
        const cr = Math.cos(p.roll), sr = Math.sin(p.roll);
        const cy = Math.cos(p.yaw), sy = Math.sin(p.yaw);
        // Linear map: rotate by yaw, squash by the viewing angle, roll, scale.
        const a = (cr * cy - sr * sinE * sy) * p.px;
        const b = (sr * cy + cr * sinE * sy) * p.px;
        const c = (-cr * sy - sr * sinE * cy) * p.px;
        const d = (-sr * sy + cr * sinE * cy) * p.px;
        const step = p.px * cosE; // screen pixels from one layer to the next
        return { a, b, c, d, cr, sr, step };
    }
    // Where a point of the model (in voxels) lands on the screen.
    function modelToScreen(m, p, mx, my, mz) {
        const f = frame(m, p);
        const lx = mx - m.w / 2, ly = my - m.l / 2;
        const off = mz * f.step;
        return [p.sx + f.a * lx + f.c * ly + f.sr * off, p.sy + f.b * lx + f.d * ly - f.cr * off];
    }
    PA.modelToScreen = modelToScreen;
    // Draw the stack. Far away it becomes a few layers, then a single dot.
    // Layout transforms: positions and sizes are in layout units (480×270); the canvas is RES times
    // that. A sprite sets its own matrix in layout units, and puts the layout scale back after itself.
    // While a cached stack is being built, the layout scale is 1 (the stack is drawn at device size).
    let layoutScale = PA.RES;
    function setLayout(ctx, a, b, c, d, e, f) {
        const k = layoutScale;
        ctx.setTransform(a * k, b * k, c * k, d * k, e * k, f * k);
    }
    PA.setLayout = setLayout;
    function resetLayout(ctx) {
        ctx.setTransform(layoutScale, 0, 0, layoutScale, 0, 0);
    }
    PA.resetLayout = resetLayout;
    function drawModel(ctx, m, p) {
        const wide = Math.max(m.w, m.l) * p.px;
        if (wide < 2.5) {
            ctx.fillStyle = m.avg;
            ctx.fillRect(Math.round(p.sx - 1), Math.round(p.sy - 2), 2, 2);
            return;
        }
        const f = frame(m, p);
        const ex = -(f.a * (m.w / 2) + f.c * (m.l / 2));
        const ey = -(f.b * (m.w / 2) + f.d * (m.l / 2));
        const sub = Math.min(5, Math.max(1, Math.ceil(f.step)));
        const skip = wide < 9 ? 2 : 1;
        const sway = p.sway || 0;
        for (let z = 0; z <= m.top; z += skip) {
            const slice = m.slices[z];
            if (!slice)
                continue;
            // The higher the layer, the further it leans (the sway grows with the square of the height).
            const k = m.top > 0 ? (z / m.top) * (z / m.top) * sway : 0;
            for (let s = 0; s < sub; s++) {
                const off = (z + s / sub) * f.step;
                setLayout(ctx, f.a, f.b, f.c, f.d, p.sx + ex + f.sr * off + f.cr * k, p.sy + ey - f.cr * off + f.sr * k);
                ctx.drawImage(slice, 0, 0);
            }
        }
        resetLayout(ctx);
    }
    PA.drawModel = drawModel;
    const stackCache = new Map();
    const CACHE_MAX = 320;
    const SIZES = [32, 64, 128, 256]; // square canvases, reused, never resized
    const spare = SIZES.map(() => []);
    PA.cacheStats = { hits: 0, misses: 0 };
    const NEW_PER_FRAME = 8; // at most this many new stacks a frame; the rest draw layer by layer
    let madeThisFrame = 0;
    function cacheFrame() { madeThisFrame = 0; }
    PA.cacheFrame = cacheFrame;
    function drawModelCached(ctx, m, id, p) {
        const wide = Math.max(m.w, m.l) * p.px;
        if (wide < 9) {
            drawModel(ctx, m, p);
            return;
        } // small ones are cheap already
        const eb = Math.round(Math.max(0, Math.min(Math.PI / 2, p.elev)) / 0.05);
        const pb = Math.round(Math.log(p.px) / Math.log(1.1));
        const yb = Math.round((((p.yaw % 6.2832) + 6.2832) % 6.2832) / (Math.PI / 2)) % 4;
        const key = id + '|' + yb + '|' + eb + '|' + pb;
        let e = stackCache.get(key);
        if (e) {
            stackCache.delete(key);
            stackCache.set(key, e); // keep the most used at the end
            PA.cacheStats.hits++;
        }
        else {
            if (madeThisFrame >= NEW_PER_FRAME) {
                drawModel(ctx, m, p);
                return;
            }
            const px = Math.pow(1.1, pb) * PA.RES; // device pixels per voxel
            const q = { sx: 0, sy: 0, px, yaw: yb * (Math.PI / 2), elev: eb * 0.05, roll: 0 };
            const f = frame(m, q);
            let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
            for (const [lx, ly] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
                const x = f.a * lx * m.w / 2 + f.c * ly * m.l / 2, y = f.b * lx * m.w / 2 + f.d * ly * m.l / 2;
                x0 = Math.min(x0, x);
                x1 = Math.max(x1, x);
                y0 = Math.min(y0, y);
                y1 = Math.max(y1, y);
            }
            const lift = (m.top + 1) * f.step;
            const need = Math.max(x1 - x0, y1 - y0 + lift) + 4;
            const cls = SIZES.findIndex(n => n >= need);
            if (cls < 0) {
                drawModel(ctx, m, p);
                return;
            } // too big to keep: draw it directly
            madeThisFrame++;
            PA.cacheStats.misses++;
            if (stackCache.size >= CACHE_MAX) {
                const old = stackCache.keys().next().value;
                const o = stackCache.get(old);
                stackCache.delete(old);
                spare[o.cls].push(o.img);
            }
            let img = spare[cls].pop();
            if (!img) {
                img = document.createElement('canvas');
                img.width = img.height = SIZES[cls];
            }
            const g = img.getContext('2d');
            g.setTransform(1, 0, 0, 1, 0, 0);
            g.clearRect(0, 0, img.width, img.height);
            g.imageSmoothingEnabled = false;
            const ox = Math.ceil(-x0) + 2, oy = Math.ceil(-y0 + lift) + 2;
            q.sx = ox;
            q.sy = oy;
            layoutScale = 1; // the image is already in device pixels
            drawModel(g, m, q);
            layoutScale = PA.RES;
            e = { img, cls, ox, oy, px, lift };
            stackCache.set(key, e);
        }
        // Place it: scale to the exact size (the image is in device pixels, one layout unit is RES of them),
        // turn by the roll, and lean the top by the sway.
        const s = p.px / e.px;
        const cr = Math.cos(p.roll), sr = Math.sin(p.roll);
        const lean = e.lift > 1 ? -(p.sway || 0) / (e.lift * s) : 0; // sideways per pixel of height
        // Matrix = translate(sx,sy) * rotate(roll) * scale(s) * shear(lean)
        setLayout(ctx, cr * s, sr * s, (cr * lean - sr) * s, (sr * lean + cr) * s, p.sx, p.sy);
        ctx.drawImage(e.img, -e.ox, -e.oy);
        resetLayout(ctx);
    }
    PA.drawModelCached = drawModelCached;
})(PA || (PA = {}));
// The 3-D models, each built from voxels in code (no image files). Every model faces its
// front toward y = 0. Colours are a warm, modern palette; light is baked in by bake().
var PA;
(function (PA) {
    // Pick one of a few colours by a repeatable hash, for natural variation.
    function pick(list, x, y, z) {
        return list[Math.floor(PA.hash2(x * 31 + z * 7, y * 17 + z * 3) * list.length) % list.length];
    }
    const A10_GREY = 0xa6b0b8, A10_DARK = 0x7d878f, A10_CAMO = 0x8e9a8c, GLASS = 0x7fd0f5, EXHAUST = 0xffb347;
    // The A-10 Warthog: a straight high wing, twin tails, two engines high on the back, and
    // the long nose with its gun. 18 m across.
    function a10() {
        const v = new PA.Voxels(36, 34, 12, 0.5);
        // Fuselage: thick in the middle, tapering to the nose and the tail.
        for (let y = 1; y < 32; y++) {
            let r = 2.4;
            if (y < 6)
                r = 1.1 + (y - 1) * 0.28;
            if (y > 25)
                r = 2.4 - (y - 25) * 0.24;
            v.tubeY(18, 3.6, y, y + 1, r, r * 0.9, A10_GREY);
        }
        v.box(17, 0, 3, 19, 1, 4, 0x3a3f44); // the gun at the nose
        v.ellipsoid(18, 8.5, 5.6, 1.6, 2.8, 1.4, GLASS); // canopy
        v.set(18, 7, 6, 0xd4f3ff); // a glint on the glass
        // Wing, with darker tips and stores hanging under it.
        v.box(1, 12, 3, 35, 17, 4, A10_GREY);
        for (const x of [1, 2, 33, 34])
            v.cut(x, 16, 3, x + 1, 17, 4);
        v.box(1, 12, 3, 2, 16, 4, 0x929ca4).box(34, 12, 3, 35, 16, 4, 0x929ca4);
        for (const x of [9, 27])
            v.box(x, 13, 2, x + 1, 16, 3, 0x7b848b);
        // Engines high on the back, each with a dark intake and a hot exhaust.
        for (const cx of [13.5, 22.5]) {
            v.tubeY(cx, 6.8, 18, 26, 1.8, 1.7, 0x8d969e);
            v.tubeY(cx, 6.8, 18, 19, 1.2, 1.1, 0x40464c);
            v.tubeY(cx, 6.8, 25, 26, 1.2, 1.1, EXHAUST);
        }
        v.box(14, 20, 4, 23, 24, 6, 0x8d969e); // engine pylons
        // Tailplane and the two fins.
        v.box(8, 27, 4, 28, 30, 5, A10_GREY);
        for (const x0 of [8, 26]) {
            v.box(x0, 25, 4, x0 + 2, 31, 11, A10_GREY);
            v.box(x0, 25, 10, x0 + 2, 31, 11, A10_DARK);
        }
        // Two-tone camouflage on the top surfaces, and a roundel on each wing.
        v.paint((x, y, z, c) => (c === A10_GREY && PA.noise2(x / 4, y / 4 + z) > 0.62) ? A10_CAMO : c);
        for (const cx of [7, 29]) {
            v.ellipsoid(cx, 14.5, 3.5, 1.6, 1.6, 0.6, 0x3d6db5);
            v.set(cx, 14, 3, 0xf4f4f4);
        }
        return v;
    }
    // The classic paper dart: a pointed sheet folded down the middle, the wings tilted up a little.
    function glider() {
        const v = new PA.Voxels(27, 30, 6, 0.45);
        for (let y = 0; y < 30; y++) {
            const half = Math.min(12.5, (y / 29) * 13);
            for (let d = 0; d <= half; d++) {
                const z = 2 + Math.floor(d * 0.2);
                const edge = d > half - 1.2;
                const fold = Math.abs(d - half * 0.5) < 0.6;
                const col = edge && y > 20 ? 0xf07c6a : fold ? 0xe6e0d2 : 0xfbf8f0;
                v.set(13 + d, y, z, col);
                v.set(13 - d, y, z, col);
            }
            if (y > 5)
                v.box(13, y, 0, 14, y + 1, 2, 0xefe9dc); // the folded keel underneath
        }
        return v;
    }
    // A fighter jet: delta wings, two canted fins, and a glowing exhaust.
    function fighter(body, dark, glass) {
        const v = new PA.Voxels(22, 26, 8, 0.5);
        for (let y = 1; y < 25; y++) {
            const r = y < 6 ? 0.6 + (y - 1) * 0.22 : 1.7;
            v.tubeY(11, 3, y, y + 1, r, r, body);
        }
        for (let y = 10; y < 23; y++) {
            const half = (y - 10) * 0.75;
            v.box(11 - half, y, 3, 11 + half + 1, y + 1, 4, body);
        }
        for (const x of [8, 13])
            v.box(x, 19, 4, x + 1, 25, 8, dark);
        v.ellipsoid(11, 7, 4.4, 1.1, 2.2, 1, glass);
        v.tubeY(11, 3, 24, 25, 1, 1, EXHAUST);
        return v;
    }
    // Main battle tank: tracks, a sloped hull, a round turret and a long gun.
    function tankMbt() {
        const v = new PA.Voxels(14, 24, 8, 0.42);
        v.box(0, 5, 0, 3, 23, 2, 0x4c5157).box(11, 5, 0, 14, 23, 2, 0x4c5157);
        v.paint((x, y, z, c) => (c === 0x4c5157 && y % 2 === 0 && z === 1) ? 0x5e646b : c);
        v.box(2, 6, 1, 12, 22, 4, 0x7d8a55);
        v.cut(2, 6, 3, 12, 7, 4); // the sloped front
        v.paint((x, y, z, c) => c === 0x7d8a55 && PA.noise2(x / 3 + 5, y / 3) > 0.66 ? 0x66733f : c);
        return v;
    }
    // The main tank's turret and gun, drawn on its own so it can turn toward the plane.
    // The turret ring sits at the middle of the model; the gun points to the front (y = 0).
    function turretMbt() {
        const v = new PA.Voxels(10, 20, 4, 0.42);
        v.ellipsoid(5, 10, 0.8, 3.6, 4.4, 1.7, 0x8a9862);
        v.box(4, 11, 2, 6, 13, 3, 0x5f6b40); // hatch
        v.tubeY(5, 1, 0, 8, 0.6, 0.6, 0x4f5a36);
        v.box(4, 0, 0, 6, 1, 2, 0x3a4228); // muzzle
        v.paint((x, y, z, c) => c === 0x8a9862 && PA.noise2(x / 3 + 9, y / 3) > 0.66 ? 0x66733f : c);
        return v;
    }
    function tankLight() {
        const v = new PA.Voxels(12, 20, 7, 0.4);
        v.box(0, 4, 0, 2, 19, 2, 0x4c5157).box(10, 4, 0, 12, 19, 2, 0x4c5157);
        v.box(1, 5, 1, 11, 18, 3, 0xc9b27a);
        return v;
    }
    function turretLight() {
        const v = new PA.Voxels(8, 16, 3, 0.4);
        v.ellipsoid(4, 8, 0.8, 2.8, 3.2, 1.3, 0xd6c08a);
        v.tubeY(4, 1, 0, 7, 0.5, 0.5, 0x6b5f3e);
        return v;
    }
    // Armoured carrier: a boxy hull on eight wheels, a hatch and an aerial.
    function apc() {
        const v = new PA.Voxels(12, 20, 9, 0.42);
        for (const y of [4, 8, 12, 16]) {
            v.tubeX(y, 1.4, 0, 1.6, 1.4, 1.4, 0x33383d);
            v.tubeX(y, 1.4, 10.4, 12, 1.4, 1.4, 0x33383d);
        }
        v.box(1, 2, 1, 11, 19, 5, 0x6f8f5a);
        v.cut(1, 2, 4, 11, 4, 5);
        v.box(4, 10, 5, 8, 13, 6, 0x5d7a4a);
        v.box(9, 15, 5, 10, 16, 9, 0x2f3438);
        return v;
    }
    // Cargo truck: an orange cab and a covered load.
    function truck(cab, load) {
        const v = new PA.Voxels(10, 21, 9, 0.4);
        for (const y of [3, 13, 17]) {
            v.tubeX(y, 1.2, 0, 1.2, 1.2, 1.2, 0x2f3438);
            v.tubeX(y, 1.2, 8.8, 10, 1.2, 1.2, 0x2f3438);
        }
        v.box(1, 0, 1, 9, 5, 6, cab);
        v.box(2, 0, 4, 8, 1, 5, 0x9fd8f0); // windscreen
        v.box(1, 6, 1, 9, 20, 2, 0x6b5440);
        v.tubeY(5, 4.2, 6, 20, 4, 3, load);
        v.paint((x, y, z, c) => (z < 2 ? (c === load ? null : c) : c));
        return v;
    }
    function fuelTruck() {
        const v = new PA.Voxels(10, 21, 9, 0.4);
        for (const y of [3, 13, 17]) {
            v.tubeX(y, 1.2, 0, 1.2, 1.2, 1.2, 0x2f3438);
            v.tubeX(y, 1.2, 8.8, 10, 1.2, 1.2, 0x2f3438);
        }
        v.box(1, 0, 1, 9, 5, 6, 0xe07b53);
        v.box(2, 0, 4, 8, 1, 5, 0x9fd8f0);
        v.tubeY(5, 4.6, 6, 20, 3.8, 3.4, 0xe9edf0);
        v.paint((x, y, z, c) => (c === 0xe9edf0 && z === 4 ? 0xe05a4a : c));
        return v;
    }
    // SAM launcher: a carrier with four white missiles tilted up, and a radar dish on a mast.
    function sam() {
        const v = new PA.Voxels(14, 20, 13, 0.45);
        for (const y of [4, 10, 16]) {
            v.tubeX(y, 1.3, 0, 1.4, 1.3, 1.3, 0x2f3438);
            v.tubeX(y, 1.3, 12.6, 14, 1.3, 1.3, 0x2f3438);
        }
        v.box(1, 2, 1, 13, 19, 4, 0x7d8a55);
        v.box(3, 9, 4, 11, 16, 5, 0x66733f);
        for (const x of [3, 5, 8, 10]) {
            for (let k = 0; k < 9; k++)
                v.set(x, 15 - k, 5 + k * 0.75, k > 6 ? 0xe05555 : 0xf2f2f2);
        }
        v.cone(11.5, 4, 4, 9, 0.6, 0.5, 0x5f676d);
        return v;
    }
    // The SAM's radar dish: a thin upright disc that spins on its mast.
    function samDish() {
        const v = new PA.Voxels(6, 4, 5, 0.45);
        v.ellipsoid(3, 2, 2.5, 2.8, 0.8, 2.4, 0xdde1e4);
        v.set(3, 1, 2, 0x8e979d);
        return v;
    }
    // What is left of something destroyed: charred, broken blocks with a few glowing embers.
    function wreck() {
        const v = new PA.Voxels(14, 14, 5, 0.5);
        v.ellipsoid(7, 7, 0, 6.5, 6, 1.2, 0x2f2a28); // scorched patch
        v.box(3, 4, 1, 9, 9, 3, 0x3b3735); // the hull, burnt out
        v.box(6, 2, 1, 11, 6, 2, 0x4a4542);
        v.box(4, 9, 1, 7, 12, 4, 0x332f2d); // a broken piece standing up
        v.box(9, 8, 1, 12, 10, 2, 0x55504c);
        v.paint((x, y, z, c) => ((x * 7 + y * 13 + z * 5) % 11 === 0 ? 0xe8742c : (x + y) % 3 === 0 ? c - 0x080808 : c));
        return v;
    }
    // A flag pole at each base. The flag itself is drawn waving in the wind.
    function flagpole() {
        const v = new PA.Voxels(4, 4, 30, 0.5);
        v.box(0, 0, 0, 4, 4, 1, 0x9aa0a6); // base
        v.box(1, 1, 1, 3, 3, 29, 0xd8dde2); // pole
        v.box(1, 1, 29, 3, 3, 30, 0xf2c94c); // gold top
        return v;
    }
    // A windmill on the farms: a white tower with a red cap. Its sails are drawn turning.
    function windmill() {
        const v = new PA.Voxels(10, 10, 22, 0.7);
        v.cone(5, 5, 0, 18, 3.8, 2.2, 0xf2ede3);
        v.paint((x, y, z, c) => (z % 5 === 0 ? 0xe2dccf : c));
        v.box(4, 2, 5, 6, 3, 9, 0x8a5a3c); // door
        v.cone(5, 5, 18, 22, 2.8, 0.5, 0xc4473d); // cap
        return v;
    }
    // Flak gun in a ring of sandbags, two barrels raised.
    function flak() {
        const v = new PA.Voxels(13, 13, 8, 0.45);
        for (let y = 0; y < 13; y++)
            for (let x = 0; x < 13; x++) {
                const d = Math.hypot(x + 0.5 - 6.5, y + 0.5 - 6.5);
                if (d > 4.6 && d < 6.4)
                    v.box(x, y, 0, x + 1, y + 1, 2, pick([0xcbb37b, 0xbfa66d, 0xd6bf88], x, y, 0));
            }
        v.box(5, 5, 0, 8, 8, 3, 0x6b7378);
        for (const x of [5, 7])
            for (let k = 0; k < 7; k++)
                v.set(x, 6 - k * 0.8, 3 + k * 0.65, 0x3f454b);
        return v;
    }
    // A farm house: cream walls, windows, a door, a red pitched roof and a chimney.
    function house(wall, roof) {
        const v = new PA.Voxels(16, 14, 14, 0.6);
        v.box(1, 1, 0, 15, 13, 7, wall);
        v.paint((x, y, z, c) => {
            const face = x === 1 || x === 14 || y === 1 || y === 12;
            if (face && z >= 3 && z <= 4 && ((x + y) % 4 === 1))
                return 0x8ccfe8;
            return c;
        });
        v.box(7, 1, 0, 9, 2, 4, 0x8a5a3c); // door
        v.roof(0, 0, 16, 14, 7, true, roof, shade(roof, 0.8));
        v.box(11, 4, 8, 13, 6, 13, 0xb85c45); // chimney
        return v;
    }
    function shade(rgb, f) {
        const r = Math.min(255, Math.round(((rgb >> 16) & 255) * f));
        const g = Math.min(255, Math.round(((rgb >> 8) & 255) * f));
        const b = Math.min(255, Math.round((rgb & 255) * f));
        return (r << 16) | (g << 8) | b;
    }
    // A red barn with white trim, big doors and a grey roof.
    function barn() {
        const v = new PA.Voxels(16, 20, 15, 0.6);
        v.box(1, 1, 0, 15, 19, 8, 0xc4473d);
        v.paint((x, y, z, c) => ((x === 1 || x === 14) && (y === 1 || y === 18)) ? 0xf5f0e6 : c);
        v.box(5, 1, 0, 11, 2, 6, 0xa53a32);
        v.paint((x, y, z, c) => (y === 1 && x >= 5 && x < 11 && z < 6 && (x - 5 === z || 10 - x === z)) ? 0xf5f0e6 : c);
        v.roof(0, 0, 16, 20, 8, false, 0x6f7d7a, 0x5c6866);
        return v;
    }
    // A city tower block: a pale body, rows of windows (some lit), and a roof with machinery.
    function tower(storeys, body) {
        const h = storeys * 3 + 3;
        const v = new PA.Voxels(12, 12, h, 0.9);
        v.box(1, 1, 0, 11, 11, h - 2, body);
        v.box(1, 1, 0, 11, 11, 2, 0xc96f5a); // shop fronts at street level
        v.paint((x, y, z, c) => {
            const face = x === 1 || x === 10 || y === 1 || y === 10;
            if (!face || z < 3 || z >= h - 2 || z % 3 !== 1)
                return c;
            if ((x + y) % 2 !== 0)
                return c;
            return PA.hash2(x * 11 + z, y * 5 + z * 3) > 0.8 ? 0xffe39a : 0x8fc6e8;
        });
        v.box(1, 1, h - 2, 11, 11, h - 1, shade(body, 0.75));
        v.box(3, 3, h - 1, 6, 6, h, 0x9aa3ab);
        v.box(7, 6, h - 1, 9, 8, h, 0x9aa3ab);
        return v;
    }
    function barracks() {
        const v = new PA.Voxels(24, 12, 9, 0.6);
        v.box(1, 1, 0, 23, 11, 5, 0x8a9a6a);
        v.paint((x, y, z, c) => ((y === 1 || y === 10) && z === 3 && x % 3 === 1) ? 0x8ccfe8 : c);
        v.box(11, 1, 0, 13, 2, 3, 0x5a4632);
        v.roof(0, 0, 24, 12, 5, true, 0x6e7a72, 0x5d6862);
        return v;
    }
    // An aircraft hangar: an arched roof with ribs, and a wide dark door.
    function hangar() {
        const v = new PA.Voxels(22, 26, 12, 0.8);
        for (let y = 1; y < 25; y++)
            for (let z = 0; z < 12; z++)
                for (let x = 0; x < 22; x++) {
                    const dx = (x + 0.5 - 11) / 11, dz = (z + 0.5) / 11.5;
                    if (dx * dx + dz * dz <= 1)
                        v.set(x, y, z, y % 4 === 0 ? 0x9aa4ad : 0xb7c0c8);
                }
        v.paint((x, y, z, c) => (y === 1 && Math.abs(x + 0.5 - 11) < 7 && z < 8) ? 0x545b62 : c);
        return v;
    }
    // A warship: a pointed grey hull with a red waterline, a bridge, a funnel, a mast and a gun.
    function ship() {
        const v = new PA.Voxels(12, 42, 12, 0.7);
        for (let y = 0; y < 42; y++) {
            let hw = 5.5;
            if (y < 11)
                hw = 0.8 + y * 0.45;
            if (y > 36)
                hw = 5.5 - (y - 36) * 0.4;
            v.box(6 - hw, y, 0, 6 + hw, y + 1, 3, 0x6f7a84);
            v.box(6 - hw, y, 0, 6 + hw, y + 1, 1, 0xb64a42);
            v.box(6 - hw, y, 3, 6 + hw, y + 1, 4, 0x9aa5ad);
        }
        v.box(3, 18, 4, 9, 28, 7, 0xc8cfd5);
        v.paint((x, y, z, c) => (c === 0xc8cfd5 && z === 6 && (x === 3 || x === 8) && y % 2 === 0) ? 0x3e4a55 : c);
        v.box(4, 16, 7, 8, 21, 9, 0xd6dce1);
        v.cone(6, 20, 9, 12, 0.5, 0.4, 0x5f676d);
        v.box(5, 28, 4, 7, 32, 9, 0x3e4a55);
        v.ellipsoid(6, 9, 4.3, 1.7, 1.7, 0.9, 0xb0b9c0);
        v.tubeY(6, 4.6, 4, 9, 0.4, 0.4, 0x4f5860);
        return v;
    }
    // A warship: a long hull (y is the length, with a red waterline and a tapered bow and stern), then what sits on it.
    function warship(w, len, hullH, hull, top) {
        const v = new PA.Voxels(w, len, hullH + 9, 0.7);
        const cx = Math.floor(w / 2), half = Math.floor((w - 2) / 2);
        for (let y = 0; y < len; y++) {
            const k = Math.min(y, len - 1 - y);
            const hw = Math.max(1, Math.round(half * Math.min(1, 0.4 + k / 5)));
            v.box(cx - hw, y, 0, cx + hw, y + 1, 1, 0xb64a42);
            v.box(cx - hw, y, 1, cx + hw, y + 1, hullH, hull);
        }
        top(v, cx);
        return v;
    }
    function carrier() {
        return warship(26, 64, 4, 0x5f6b76, (v, cx) => {
            v.box(1, 0, 4, 25, 64, 5, 0x8a9199); // flight deck
            v.box(cx + 4, 20, 5, cx + 8, 30, 13, 0xd6dce1); // island
            v.box(cx + 5, 28, 13, cx + 7, 29, 15, 0x9aa5ad); // mast
            v.box(4, 8, 5, 9, 16, 6, 0x5b6370); // parked aircraft
            v.box(14, 40, 5, 19, 48, 6, 0x5b6370);
        });
    }
    function battleship() {
        return warship(14, 52, 4, 0x6f7a84, (v, cx) => {
            for (const y of [10, 40]) {
                v.box(cx - 3, y, 4, cx + 3, y + 6, 6, 0x4a525a); // turret
                v.box(cx - 1, y + 6, 5, cx + 1, y + 11, 6, 0x2f3a42); // barrels
            }
            v.box(cx - 3, 22, 4, cx + 3, 30, 11, 0xc8cfd5); // superstructure
            v.box(cx, 25, 11, cx + 1, 26, 19, 0x9aa5ad); // mast
        });
    }
    function destroyer() {
        return warship(10, 30, 3, 0x6f7a84, (v, cx) => {
            v.box(cx - 2, 12, 3, cx + 2, 18, 7, 0xc8cfd5); // bridge
            v.box(cx - 1, 9, 3, cx + 1, 10, 4, 0x4a525a); // gun
            v.box(cx, 16, 7, cx + 1, 17, 12, 0x9aa5ad); // mast
        });
    }
    function samShip() {
        return warship(10, 30, 3, 0x6f7a84, (v, cx) => {
            v.box(cx - 2, 12, 3, cx + 2, 18, 7, 0xc8cfd5); // bridge
            v.box(2, 4, 3, 8, 10, 5, 0x6b7f5e); // missile launchers
            v.ellipsoid(cx, 15, 11, 2.4, 1.4, 1.6, 0xdde1e4); // radar dish
        });
    }
    function bunker() {
        const v = new PA.Voxels(10, 8, 5, 0.6);
        v.box(0, 0, 0, 10, 8, 4, 0x8a9a6a); // concrete and sandbags
        v.box(0, 0, 4, 10, 8, 5, 0x7d8a5e); // roof
        v.box(2, 0, 2, 8, 1, 3, 0x2e2a24); // firing slit
        return v;
    }
    function transformer() {
        const v = new PA.Voxels(10, 10, 12, 0.6);
        v.box(0, 0, 0, 10, 10, 2, 0x8d9096); // concrete pad
        v.box(1, 1, 2, 9, 9, 9, 0x5d646b); // the transformer tank
        v.box(2, 2, 9, 8, 8, 10, 0xc9a24a); // the oil cooler
        v.box(4, 4, 10, 6, 6, 12, 0x9aa3ab); // the bushing
        v.paint((x, y, z, c) => (c === 0x5d646b && z === 2 && x % 2 === 0) ? 0x4a5057 : c);
        return v;
    }
    function searchlight() {
        const v = new PA.Voxels(4, 4, 14, 0.5);
        v.box(0, 0, 0, 4, 4, 2, 0x6a7178); // the base
        v.box(1, 1, 2, 3, 3, 12, 0x8a9096); // the mast
        v.box(0, 0, 12, 4, 4, 14, 0xf6f2c8); // the lamp
        return v;
    }
    function fastBoat() {
        return warship(6, 14, 2, 0x5a6470, (v, cx) => {
            v.box(cx - 1, 5, 2, cx + 2, 9, 5, 0xe6ecef); // the cabin
        });
    }
    function merchant() {
        return warship(12, 40, 3, 0x7a4a3a, (v, cx) => {
            v.box(1, 6, 3, 11, 30, 6, 0xd9a441); // containers
            v.box(1, 6, 6, 11, 30, 8, 0x3f7fb0);
            v.box(cx - 2, 34, 3, cx + 2, 39, 8, 0xdde3e8); // the bridge
        });
    }
    function wagon() {
        const v = new PA.Voxels(8, 20, 8, 0.45);
        for (const y of [3, 16])
            v.box(1, y - 2, 0, 7, y + 2, 2, 0x33383d);
        v.box(0, 1, 2, 8, 19, 7, 0x8a5a3c);
        v.paint((x, y, z, c) => (c === 0x8a5a3c && y % 3 === 0) ? 0x744a30 : c);
        v.box(0, 1, 7, 8, 19, 8, 0x6f4a32);
        return v;
    }
    // Trees: a round one, a pine, an autumn one, a blossom tree and a bush.
    function roundTree(colors) {
        const v = new PA.Voxels(10, 10, 12, 0.8);
        v.cone(5, 5, 0, 5, 0.8, 0.7, 0x7a5236);
        v.ellipsoid(5, 5, 7.5, 4.2, 4.2, 3.8, colors[0]);
        v.paint((x, y, z, c) => (c === colors[0] ? pick(colors, x, y, z) : c));
        return v;
    }
    function pine() {
        const v = new PA.Voxels(10, 10, 14, 0.8);
        v.cone(5, 5, 0, 3, 0.7, 0.7, 0x6e4a30);
        v.cone(5, 5, 2, 14, 4.4, 0.4, 0x3f8f58);
        v.paint((x, y, z, c) => (c === 0x3f8f58 ? pick([0x3f8f58, 0x357d4d, 0x4ea066], x, y, z) : c));
        return v;
    }
    function bush() {
        const v = new PA.Voxels(8, 8, 6, 0.7);
        v.ellipsoid(4, 4, 2.5, 3.6, 3.6, 2.6, 0x6cbf5c);
        v.paint((x, y, z, c) => pick([0x6cbf5c, 0x5aae52, 0x86cf6c], x, y, z));
        return v;
    }
    // A quadcopter seen from above: a body in the middle, four arms in an X, a motor and a
    // spinning-blur rotor disc at each tip, and a camera or light at the front (y = 0 side).
    //   n: grid size; size: metres per voxel; long: arms longer front to back (a camera drone's)
    function quad(n, size, body, arm, prop, accent, long = 1, gimbal = false, lights = true) {
        const v = new PA.Voxels(n, n, 6, size);
        const c = (n - 1) / 2;
        const reach = c - 2.2;
        // Arms in an X.
        for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
            for (let t = 0; t <= 1; t += 0.04) {
                const x = Math.round(c + sx * reach * t), y = Math.round(c + sy * reach * long * t);
                v.set(x, y, 2, arm);
                v.set(x + (sx > 0 ? -1 : 1), y, 2, arm);
            }
            // Motor and rotor disc.
            const mx = c + sx * reach, my = c + sy * reach * long;
            v.ellipsoid(mx, my, 2.5, 0.9, 0.9, 1.2, 0x2b2f36);
            const rr = Math.max(2, n * 0.17);
            for (let dx = -rr; dx <= rr; dx++) {
                for (let dy = -rr; dy <= rr; dy++) {
                    const d = Math.hypot(dx, dy);
                    if (d <= rr && d > 0.8)
                        v.set(Math.round(mx + dx), Math.round(my + dy), 4, d > rr - 1 ? accent : prop);
                }
            }
        }
        // Body, with a camera or light at the front.
        v.ellipsoid(c, c, 2.5, n * 0.14, n * 0.2 * long, 1.6, body);
        v.box(Math.round(c - 1), Math.round(c - n * 0.2 * long) - 1, 1, Math.round(c + 1), Math.round(c - n * 0.2 * long) + 1, 3, gimbal ? 0x1b1e24 : accent);
        if (gimbal)
            v.ellipsoid(c, c - n * 0.2 * long - 1, 1, 1.2, 1.2, 1.2, 0x3a3f48);
        if (lights) {
            v.set(Math.round(c - reach), Math.round(c - reach * long), 1, 0x55e07a);
            v.set(Math.round(c + reach), Math.round(c - reach * long), 1, 0xff5a5a);
        }
        return v;
    }
    // A military quad: bigger and darker, with a sensor ball under the nose and a long body.
    function militaryDrone() {
        const v = quad(26, 0.05, 0x5b6450, 0x474e3f, 0x3a3f36, 0x6d775f, 1.1, true, false);
        v.box(11, 9, 3, 15, 17, 4, 0x6a735d); // a payload box on the back
        return v;
    }
    // Real-world scale. The plane (18 m) and a tank (10 m) are true to size, and so are the houses.
    // The big things are drawn larger: each voxel of a ship is bigger, so it keeps its voxel count.
    // The game's hit radii (world.ts) grow by the same factors. A true 150 m destroyer would need
    // a much finer model; for now it is 2.5 times the old size.
    const SCALE_HANGAR = 2.2; // a large aircraft hangar, about 45 m across
    function enlarged(build, k) {
        return () => { const v = build(); v.size *= k; return v; };
    }
    // A model fitted to real metres: its voxels resampled to the width, length and height asked for.
    function fitM(build, widthM, lengthM, heightM, sizeM) {
        return () => PA.resampleVoxels(build(), Math.round(widthM / sizeM), Math.round(lengthM / sizeM), Math.round(heightM / sizeM), sizeM);
    }
    // Every model by name. City towers and trees have several versions.
    PA.MODEL_BUILDERS = {
        plane: a10,
        glider,
        drone_hobby: () => quad(18, 0.012, 0xffffff, 0xd9dde3, 0xbfe3ff, 0x6cc4ff),
        drone_camera: () => quad(22, 0.018, 0x9aa1a8, 0x7d848c, 0xd8dde2, 0x5c6168, 1.15, true),
        drone_racer: () => quad(20, 0.012, 0x22262e, 0x2f343c, 0xffd36b, 0xff6b4a),
        drone_military: militaryDrone,
        rival1: () => quad(20, 0.05, 0xf26b5b, 0x2f343c, 0xffd7cf, 0xc04434),
        rival2: () => quad(20, 0.05, 0x4f8fe0, 0x2f343c, 0xd3e5ff, 0x2e5d9e),
        rival3: () => quad(20, 0.05, 0xf4c84a, 0x2f343c, 0xfff1c2, 0xc9971f),
        fighter: enlarged(() => fighter(0xc4515a, 0x8e3640, 0x2f3b4a), 1.15), // about 15 m long, like a jet fighter
        ally: enlarged(() => fighter(0x4f8fe0, 0x2e5d9e, 0xffd77a), 1.15),
        jet: enlarged(() => fighter(0xc9ced3, 0x9aa1a8, 0x3a4652), 1.15),
        tank_mbt: fitM(tankMbt, 3.7, 9.8, 2.4, 0.41), // a main battle tank: 9.8 m long, 3.7 m wide
        turret_mbt: fitM(turretMbt, 3.4, 7.2, 1.2, 0.41),
        tank_light: fitM(tankLight, 3.2, 6.8, 2.0, 0.4),
        turret_light: turretLight,
        samdish: samDish,
        windmill,
        wreck,
        flagpole,
        apc: fitM(apc, 2.9, 7.6, 2.3, 0.42),
        truck: fitM(() => truck(0xe07b53, 0xc9b07e), 2.4, 8.0, 2.8, 0.4),
        fuel: fitM(fuelTruck, 2.5, 9.0, 3.2, 0.4),
        sam: fitM(sam, 3.2, 9.0, 3.5, 0.45),
        flak: fitM(flak, 3.2, 6.8, 2.6, 0.45),
        farm: () => house(0xf4e7cc, 0xd65a4a),
        house1: () => house(0xe8eef2, 0x5b8fbf),
        house2: () => house(0xf6dcc4, 0x7aa86a),
        barn,
        city: () => tower(6, 0xe9e4da),
        city1: () => tower(8, 0xd6e1ea),
        city2: () => tower(10, 0xf0d6c6),
        barracks: fitM(barracks, 12, 30, 6, 0.6),
        hangar: enlarged(hangar, SCALE_HANGAR),
        // The ships are fitted to real metres on a 2.5 m grid (finer than the enlarged voxels they grew from).
        ship: fitM(ship, 17, 110, 20, 2.5), // a coastal cargo ship
        carrier: fitM(carrier, 76, 330, 60, 2.5), // an aircraft carrier
        battleship: fitM(battleship, 33, 260, 40, 2.5), // a battleship
        destroyer: fitM(destroyer, 20, 150, 22, 2.5), // a destroyer
        sam_ship: fitM(samShip, 20, 150, 22, 2.5),
        bunker,
        transformer,
        searchlight,
        riverboat: fitM(fastBoat, 5, 20, 6, 0.5), // a river patrol boat
        fastboat: fitM(fastBoat, 5, 25, 6, 0.5), // a fast boat
        merchant: fitM(merchant, 22, 130, 25, 2.5),
        flag: flagpole,
        rail: wagon,
        tree0: () => roundTree([0x6cbf5c, 0x5aae52, 0x7fcd6a]),
        tree1: pine,
        tree2: () => roundTree([0xe9a043, 0xd9822f, 0xf2b85a]),
        tree3: () => roundTree([0xf3a7c4, 0xf7c6d8, 0xe98fb3]),
        tree4: bush,
    };
    // A show roll is baked in this many steps round the circle; the drawing turns the small rest.
    PA.ROLL_STEPS = 24;
    PA.ROLL_AXIS = 4.2; // the roll axis: voxels above the plane's lowest layer, through the fuselage
    const baked = {};
    // The baked model by name (built and baked the first time it is asked for).
    function model(name) {
        if (!baked[name]) {
            // "plane@7": the plane rolled 7 steps round its own nose (for the show rolls).
            const [base, step] = name.split('@');
            const v = PA.MODEL_BUILDERS[base]();
            baked[name] = PA.bake(step ? PA.rollVoxels(v, (Number(step) / PA.ROLL_STEPS) * 2 * Math.PI, PA.ROLL_AXIS) : v);
        }
        return baked[name];
    }
    PA.model = model;
})(PA || (PA = {}));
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
var PA;
(function (PA) {
    PA.GRAVITY_M = 9.8;
    PA.AIR = {
        mass: 1,
        kq: 0.00087, // lift and drag per unit of speed² (per (m/s)²)
        cd0: 0.3, // drag with no lift
        kInduced: 0.012, // extra drag from lift: a hard turn costs speed
        clAlpha: 11.5, // lift per radian of angle of attack: a big straight wing, about 5 g at 250 knots
        camber: 0.4, // lift with the nose exactly on the flight path (a curved wing)
        stall: 0.33, // radians, about 19 degrees: past this the lift falls away
        maxThrust: 12, // m/s² at full boost: about 1.2 times the weight, so a vertical climb is possible
        alphaRate: 0.9, // radians per second: how fast the stick can change the angle of attack
        alphaLag: 0.14, // seconds for the angle of attack to settle: smooth, not jerky
        rollRate: 2.6, // radians per second at full stick (about 150 degrees a second)
        rollLag: 0.12, // seconds for the roll to build up
        bankHold: 1.31, // radians (75 degrees): the bank at full sideways stick, helper on
        bankGain: 3.2, // per second: how quickly the bank reaches what the stick asks for
        maxPath: 1.4, // radians (80 degrees): the steepest climb or dive (the view cannot go over the top)
        maxPitch: 1.5, // radians (86 degrees): the nose stops here
        bankMax: 2.6, // radians of bank, used for the drawing's size only
        rudder: 0.12, // radians (7 degrees): the nose swings this far sideways at full pedal
        fin: 2.0, // per second: the tail's side force stops the plane sliding sideways
        alphaGuard: 0.28, // radians (16 degrees): the helper stops here, short of the stall
        alphaPush: -0.12, // radians: the lowest angle, at full push
        pathGain: 1.1, // per second: how quickly the helper levels the path after a climb or dive
        glide: 0, // radians: the path held hands-off (0 = level)
        cruiseSpeed: 130, // m/s, about 250 knots: the helper adds engine power below this
        autoGain: 0.02, // extra throttle for each m/s short of the cruise speed
        slowSpeed: 75, // m/s: slower than this the helper takes away the climb, bit by bit
    };
    // The paper glider (no engine): slow and light. Hands off, it holds a shallow glide.
    PA.PAPER = {
        ...PA.AIR,
        kq: 0.012, cd0: 0.06, kInduced: 0.03, clAlpha: 4.5, camber: 0.22, stall: 0.26, alphaGuard: 0.2,
        alphaPush: -0.1, alphaRate: 0.7, rollRate: 1.8, bankHold: 0.8, bankGain: 2.6, bankMax: 0.6,
        maxPath: 0.8, maxPitch: 1.2, glide: -0.1, slowSpeed: 30,
        maxThrust: 0, cruiseSpeed: 0, autoGain: 0, // no engine
    };
    PA.TRICKS = {
        barrel: { seconds: 3.4, radius: 8 }, // metres: the coil is twice this high
        side: { seconds: 2.0, radius: 0 },
    };
    class Aircraft {
        constructor(engine) {
            this.engine = engine;
            this.X = 0; // ground position, metres (east)
            this.Z = 0; // ground position, metres (north, the start heading)
            this.h = 0; // altitude, metres
            this.pitch = 0; // nose angle above the horizon (radians, +up)
            this.yaw = 0; // heading (radians, 0 = north, positive = turned right)
            this.bank = 0; // roll (radians, positive = right wing down; a full roll is 2π)
            this.throttle = 0;
            this.alpha = 0;
            this.stalled = false;
            this.thrust = [0, 0];
            this.lift = [0, 0];
            this.drag = [0, 0];
            this.weight = [0, 0];
            this.load = 1; // the load factor, in g: 1 = level flight, 4 = a hard turn
            this.assist = false; // the flight helper (see the top of this file)
            this.trick = null; // the show roll being flown
            this.spin = 0; // its roll so far (radians, 0 to a full turn), on top of the bank
            this.swingX = 0; // metres right of the middle of the coil (for the camera)
            this.swingH = 0; // metres above the start of the coil
            this.swingYaw = 0; // radians: how far the coil turns the nose aside, and up
            this.swingPitch = 0;
            this.VX = 0; // velocity, east, up and north (m/s)
            this.VY = 0;
            this.VZ = 0;
            this.rollV = 0; // the rate of roll now (radians per second)
            this.holdH = NaN; // the height the helper holds, once the path is level
        }
        get speed() {
            return Math.hypot(this.VX, this.VY, this.VZ);
        }
        // The speed along the heading (the plane's forward speed on the ground).
        get vx() {
            return this.VX * Math.sin(this.yaw) + this.VZ * Math.cos(this.yaw);
        }
        set vx(v) {
            const sx = Math.sin(this.yaw), sz = Math.cos(this.yaw);
            const along = this.VX * sx + this.VZ * sz;
            this.VX += (v - along) * sx;
            this.VZ += (v - along) * sz;
        }
        // The climb speed (up is positive).
        get vy() {
            return this.VY;
        }
        set vy(v) {
            this.VY = v;
        }
        start(X, Z, h, speed, pitch, yaw, throttle) {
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
        startTrick(kind, dir) {
            if (this.trick || !this.engine)
                return false;
            this.trick = { kind, dir: dir < 0 ? -1 : 1, t: 0 };
            return true;
        }
        endTrick() {
            this.trick = null;
            this.spin = this.swingX = this.swingH = this.swingYaw = this.swingPitch = 0;
        }
        // The coil is what steady lift does while the plane rolls: up first, over the top upside down,
        // and back to the starting height, a little to one side. It starts and ends at rest.
        stepTrick(dt) {
            const k = this.trick;
            if (!k)
                return;
            const { seconds, radius } = PA.TRICKS[k.kind];
            const at = (t) => {
                const u = clamp01(t / seconds);
                return 2 * Math.PI * u * u * (3 - 2 * u); // eases in and out
            };
            const s0 = at(k.t), s1 = at(k.t + dt);
            k.t += dt;
            const side = k.dir * radius * ((s1 - Math.sin(s1)) - (s0 - Math.sin(s0)));
            const up = radius * (Math.cos(s0) - Math.cos(s1));
            this.X += side * Math.cos(this.yaw);
            this.Z -= side * Math.sin(this.yaw);
            this.h += up;
            this.holdH += up; // the height hold moves with the coil, so it does not fight it
            if (k.t >= seconds) {
                this.endTrick();
                return;
            }
            this.spin = k.dir * s1;
            this.swingX = -k.dir * radius * Math.sin(s1);
            this.swingH = radius * (1 - Math.cos(s1));
            this.swingYaw = Math.atan2(side / dt, Math.max(40, this.speed));
            this.swingPitch = Math.atan2(up / dt, Math.max(40, this.speed));
        }
        // Moves the plane by dt seconds. Returns true if it touched the ground.
        step(dtIn, pilot, groundAt) {
            var _a;
            const dt = Math.min(dtIn, 1 / 30);
            const A = this.engine ? PA.AIR : PA.PAPER;
            const help = this.assist || !this.engine; // the paper glider always has the helper
            const pull = clamp1(pilot.pitch), side = clamp1(pilot.yaw);
            const v = Math.max(1, this.speed);
            if (this.engine) {
                let thr = clamp01(pilot.throttle);
                // Automatic speed: below cruise speed the engine adds power on its own.
                if (this.assist)
                    thr = Math.max(thr, clamp01(thr + A.autoGain * (A.cruiseSpeed - v)));
                this.throttle = thr;
            }
            // The flight path: its angle above the horizon and its heading.
            const vh = Math.hypot(this.VX, this.VZ);
            const gamma = Math.atan2(this.VY, vh);
            const track = vh > 0.5 ? Math.atan2(this.VX, this.VZ) : this.yaw;
            const q = A.kq * v * v; // lift = q × cl
            const alphaFor = (lift) => (lift / q - A.camber) / A.clAlpha;
            const liftTop = q * (A.camber + A.clAlpha * A.alphaGuard);
            const hold = PA.GRAVITY_M * Math.cos(gamma); // the lift that keeps the path straight, wings level
            // ---- Roll ----
            let wantRoll = side * A.rollRate;
            if (help) {
                // The stick sets the bank. Never more than the wing can carry in a level turn at this speed.
                const most = Math.min(A.bankHold, Math.acos(clamp01(hold / Math.max(hold, 0.9 * liftTop))));
                wantRoll = Math.max(-A.rollRate, Math.min(A.rollRate, (easeBank(side) * most - this.bank) * A.bankGain));
            }
            this.rollV += (wantRoll - this.rollV) * Math.min(1, dt / A.rollLag);
            this.bank += this.rollV * dt;
            this.bank = Math.atan2(Math.sin(this.bank), Math.cos(this.bank)); // keep within a half turn either way
            const cb = Math.cos(this.bank);
            // ---- Pitch: the angle of attack the stick asks for ----
            let wantAlpha;
            if (help) {
                // The lift that keeps the path as it is, in this bank. Upside down: none, until it has rolled upright.
                let lift = cb > 0.05 ? hold / Math.max(cb, 0.2) : 0;
                const slow = clamp01((A.slowSpeed - v) / 20);
                if (Math.abs(pull) < 0.05) {
                    // Hands off: ease the path level (or to the glide), then hold that height.
                    let want = A.glide - 0.12 * slow;
                    if (this.engine) {
                        if (Number.isNaN(this.holdH)) {
                            if (Math.abs(gamma) < 0.02)
                                this.holdH = this.h;
                        }
                        else
                            want += Math.max(-0.1, Math.min(0.1, 0.006 * (this.holdH - this.h)));
                    }
                    if (cb > 0.05)
                        lift += (v * A.pathGain * (want - gamma)) / Math.max(cb, 0.2);
                }
                else {
                    this.holdH = NaN;
                    const low = q * (A.camber + A.clAlpha * A.alphaPush);
                    // A pull goes from "hold" to all the lift there is; when slow, there is less to give.
                    if (pull > 0)
                        lift += pull * Math.max(0, liftTop - lift) * (1 - slow);
                    else
                        lift += pull * Math.max(0, lift - low);
                    if (slow > 0 && gamma > 0)
                        lift -= slow * v * A.pathGain * gamma;
                }
                wantAlpha = Math.max(A.alphaPush, Math.min(A.alphaGuard, alphaFor(lift)));
            }
            else {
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
            let beta = Math.asin(clamp1(dot(f0, R0))); // + = the nose points right of the path
            const da = (wantAlpha - alpha) / A.alphaLag;
            alpha += Math.max(-A.alphaRate, Math.min(A.alphaRate, da)) * dt;
            beta += (clamp1((_a = pilot.rudder) !== null && _a !== void 0 ? _a : 0) * A.rudder - beta) * Math.min(1, dt / 0.25);
            this.alpha = alpha;
            // ---- Forces ----
            const a = Math.abs(alpha);
            this.stalled = a > A.stall;
            let cl = A.camber + A.clAlpha * alpha;
            if (this.stalled)
                cl = Math.sign(alpha) * A.clAlpha * A.stall * Math.max(0.15, 1 - (a - A.stall) * 5);
            const liftMag = q * cl;
            // Drag grows with lift; a stalled wing and a sideways nose are like an open hand in the wind.
            const dragMag = q * (A.cd0 + A.kInduced * cl * cl + (this.stalled ? A.cd0 * 2 : 0) + 4 * A.cd0 * beta * beta);
            const slip = A.fin * v * Math.sin(beta) * 0.5; // the tail's side force: the path follows the nose round
            const thrustMag = this.throttle * A.maxThrust;
            this.load = liftMag / PA.GRAVITY_M;
            const f = noseFrom(V0, U0, R0, alpha, beta);
            this.thrust = [f[0] * thrustMag, f[1] * thrustMag];
            this.lift = [U0[0] * liftMag, U0[1] * liftMag];
            this.drag = [-V0[0] * dragMag, -V0[1] * dragMag];
            this.weight = [0, -A.mass * PA.GRAVITY_M];
            this.VX += (f[0] * thrustMag + U0[0] * liftMag - V0[0] * dragMag + R0[0] * slip) * dt;
            this.VY += (f[1] * thrustMag + U0[1] * liftMag - V0[1] * dragMag + R0[1] * slip - A.mass * PA.GRAVITY_M) * dt;
            this.VZ += (f[2] * thrustMag + U0[2] * liftMag - V0[2] * dragMag + R0[2] * slip) * dt;
            // The nose rides on the new path, at the same angles: this is what keeps the two together.
            const vh1 = Math.hypot(this.VX, this.VZ);
            const g1 = Math.atan2(this.VY, vh1), t1 = vh1 > 0.5 ? Math.atan2(this.VX, this.VZ) : track;
            const V1 = nose(g1, t1), U1 = upVector(g1, t1, this.bank);
            const n = noseFrom(V1, U1, cross(U1, V1), alpha, beta);
            this.pitch = Math.max(-A.maxPitch, Math.min(A.maxPitch, Math.asin(clamp1(n[1]))));
            const heading = Math.atan2(n[0], n[2]);
            this.yaw += Math.atan2(Math.sin(heading - this.yaw), Math.cos(heading - this.yaw)); // keeps counting past a full turn
            // Move along the velocity.
            this.X += this.VX * dt;
            this.Z += this.VZ * dt;
            this.h += this.VY * dt;
            if (dt > 0)
                this.stepTrick(dt);
            const ground = groundAt(this.X, this.Z);
            if (this.h <= ground) {
                this.h = ground;
                return true;
            }
            return false;
        }
    }
    PA.Aircraft = Aircraft;
    // A direction as a unit vector (east, up, north), from its angle above the horizon and its heading.
    function nose(pitch, yaw) {
        return [Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), Math.cos(pitch) * Math.cos(yaw)];
    }
    // The nose, from the path's own axes: alpha above it (toward the top of the wings), beta to its right.
    function noseFrom(V, U, R, alpha, beta) {
        const ca = Math.cos(alpha) * Math.cos(beta), sa = Math.sin(alpha) * Math.cos(beta), sb = Math.sin(beta);
        return [V[0] * ca + U[0] * sa + R[0] * sb, V[1] * ca + U[1] * sa + R[1] * sb, V[2] * ca + U[2] * sa + R[2] * sb];
    }
    function dot(a, b) {
        return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    }
    // Up × forward = right (east, up, north axes).
    function cross(a, b) {
        return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    }
    // The top of the wings: the nose's up direction, turned by the bank.
    function upVector(pitch, yaw, bank) {
        // Level, with the nose at the pitch: the up direction on the nose's side.
        const u0 = [-Math.sin(pitch) * Math.sin(yaw), Math.cos(pitch), -Math.sin(pitch) * Math.cos(yaw)];
        const r0 = [Math.cos(yaw), 0, -Math.sin(yaw)]; // right, level
        const cb = Math.cos(bank), sb = Math.sin(bank);
        return [u0[0] * cb + r0[0] * sb, u0[1] * cb + r0[1] * sb, u0[2] * cb + r0[2] * sb];
    }
    // Half a push gives about two thirds of the bank: a shallow bank hardly turns, so the middle of
    // the stick has to reach the useful part (45 to 60 degrees) early.
    function easeBank(s) {
        return 1.5 * s - 0.5 * s * s * s;
    }
    function clamp01(v) {
        return Math.max(0, Math.min(1, v));
    }
    function clamp1(v) {
        return Math.max(-1, Math.min(1, v));
    }
})(PA || (PA = {}));
// Drone flight: a multirotor, not a wing. The rotors push straight up out of the frame; tilting
// the frame turns part of that push sideways, which is how a drone moves. No lift from speed,
// no stall. Four kinds, from a toy to a military drone, each with the kind of help it really has:
//
//   gps      the drone holds its place: the right stick asks for a speed, and letting go brakes
//            to a hover (camera drones, military drones)
//   althold  the drone holds its height: the left stick up and down asks to climb or sink, and
//            the right stick tilts the frame (hobby drones with a barometer)
//   none     nothing is held: the left stick is the throttle and stays where it is left, and the
//            right stick tilts the frame (a racing drone in angle mode)
//
// Sizes and speeds are close to real ones (metres, seconds). Numbers live in DRONES.
var PA;
(function (PA) {
    PA.DRONES = {
        // A small toy quad: slow, tilts gently, holds its height.
        hobby: { label: 'Hobby quad', assist: 'althold', maxTilt: 0.42, tiltRate: 6, twr: 2.2, maxSpeed: 8, accel: 4,
            climb: 2.5, sink: 2, yawRate: 2.4, dragLin: 0.4, dragQuad: 0.02, raceSpeed: 6, size: '15 cm, about 8 m/s' },
        // A folding camera drone (DJI-style): GPS holds it still; let go and it stops.
        camera: { label: 'Camera drone (DJI-style)', assist: 'gps', maxTilt: 0.5, tiltRate: 5, twr: 2, maxSpeed: 15, accel: 6,
            climb: 5, sink: 3, yawRate: 1.75, dragLin: 0.2, dragQuad: 0.01, raceSpeed: 11, size: '35 cm, about 15 m/s' },
        // A 5-inch racing quad in angle mode: the throttle is yours, it is fast and twitchy.
        racer: { label: 'Racing quad (FPV)', assist: 'none', maxTilt: 1.2, tiltRate: 12, twr: 4, maxSpeed: 38, accel: 30,
            climb: 0, sink: 0, yawRate: 4, dragLin: 0.05, dragQuad: 0.016, raceSpeed: 20, size: '22 cm, about 38 m/s' },
        // A military quadcopter drone: heavy, steady, GPS-held, slow to speed up and to turn.
        military: { label: 'Military drone', assist: 'gps', maxTilt: 0.4, tiltRate: 2.5, twr: 1.8, maxSpeed: 26, accel: 3.5,
            climb: 6, sink: 4, yawRate: 0.9, dragLin: 0.15, dragQuad: 0.008, raceSpeed: 16, size: '1.2 m, about 26 m/s' },
    };
    // Which pad axis does what, in each of the three common transmitter layouts.
    //   Mode 2 (the most common): left = throttle and yaw, right = pitch and roll
    //   Mode 1: left = pitch and yaw, right = throttle and roll
    //   Mode 3: left = pitch and roll, right = throttle and yaw (Mode 2 the other way round)
    function sticksFrom(p, mode) {
        if (mode === 'mode1')
            return { thr: p.ry, yaw: p.lx, pitch: p.ly, roll: p.rx };
        if (mode === 'mode3')
            return { thr: p.ry, yaw: p.rx, pitch: p.ly, roll: p.lx };
        return { thr: p.ly, yaw: p.lx, pitch: p.ry, roll: p.rx };
    }
    PA.sticksFrom = sticksFrom;
    // Which side the throttle is on (that pad's up and down does not spring back on the racer).
    function throttleSide(mode) {
        return mode === 'mode2' ? 'left' : 'right';
    }
    PA.throttleSide = throttleSide;
    class Drone extends PA.Aircraft {
        constructor(kind) {
            super(true);
            this.kind = kind;
            this.vX = 0; // world velocity east
            this.vZ = 0; // world velocity north
            this.roll = 0; // frame tilt right (radians); drawn as the bank
            this.crashed = false;
            this.sticks = { throttle: 0, yaw: 0, pitch: 0, roll: 0 };
        }
        get spec() {
            return PA.DRONES[this.kind];
        }
        get speed() {
            return Math.hypot(this.vX, this.vZ, this.vy);
        }
        // On the ground, at rest, facing yaw.
        place(X, Z, h, yaw) {
            this.X = X;
            this.Z = Z;
            this.h = h;
            this.yaw = yaw;
            this.vX = this.vZ = this.vy = this.vx = 0;
            this.pitch = this.roll = this.bank = 0;
            this.crashed = false;
            this.throttle = 0;
        }
        // Moves the drone by dt seconds. Returns true only for a crash (a hard hit on the ground).
        step(dtIn, _pilot, groundAt) {
            const dt = Math.min(dtIn, 1 / 30);
            const s = this.spec;
            const st = this.sticks;
            const g = PA.GRAVITY;
            this.yaw += st.yaw * s.yawRate * dt;
            const sinY = Math.sin(this.yaw), cosY = Math.cos(this.yaw);
            const ground = groundAt(this.X, this.Z);
            const onGround = this.h <= ground + 0.01;
            // Velocity in the drone's own frame: forward and right.
            let fwd = this.vX * sinY + this.vZ * cosY;
            let right = this.vX * cosY - this.vZ * sinY;
            if (s.assist === 'gps') {
                // The sticks ask for a speed; the drone tilts as much as it needs to get there.
                const wantF = st.pitch * s.maxSpeed, wantR = st.roll * s.maxSpeed;
                const aF = clampAbs((wantF - fwd) * 2, s.accel), aR = clampAbs((wantR - right) * 2, s.accel);
                if (!onGround || st.throttle > 0) {
                    fwd += aF * dt;
                    right += aR * dt;
                }
                this.pitch += (-Math.atan2(aF, g) - this.pitch) * Math.min(1, s.tiltRate * dt);
                this.roll += (Math.atan2(aR, g) - this.roll) * Math.min(1, s.tiltRate * dt);
                const wantV = st.throttle >= 0 ? st.throttle * s.climb : st.throttle * s.sink;
                this.vy += clampAbs((wantV - this.vy) * 3, 8) * dt;
                this.throttle = Math.max(0, Math.min(1, (1 + this.vy / Math.max(1, s.climb) * 0.3) / s.twr));
            }
            else {
                // The right stick tilts the frame; the tilt turns the push sideways.
                this.pitch += (-st.pitch * s.maxTilt - this.pitch) * Math.min(1, s.tiltRate * dt);
                this.roll += (st.roll * s.maxTilt - this.roll) * Math.min(1, s.tiltRate * dt);
                let thrust; // per unit mass, along the frame's up
                if (s.assist === 'althold') {
                    // Push just enough to hold the height (or climb or sink as asked), tilted or not.
                    const wantV = st.throttle >= 0 ? st.throttle * s.climb : st.throttle * s.sink;
                    const needUp = g + clampAbs((wantV - this.vy) * 3, 6);
                    thrust = Math.min(s.twr * g, needUp / Math.max(0.3, Math.cos(this.pitch) * Math.cos(this.roll)));
                    this.throttle = thrust / (s.twr * g);
                }
                else {
                    this.throttle = Math.max(0, Math.min(1, st.throttle));
                    thrust = this.throttle * s.twr * g;
                }
                const aF = thrust * Math.sin(-this.pitch) * Math.cos(this.roll);
                const aR = thrust * Math.sin(this.roll);
                const aUp = thrust * Math.cos(this.pitch) * Math.cos(this.roll) - g;
                fwd += aF * dt;
                right += aR * dt;
                this.vy += aUp * dt;
            }
            // Air drag on every direction of motion.
            const v = Math.hypot(fwd, right, this.vy);
            const drag = s.dragLin + s.dragQuad * v;
            // (A GPS drone's controller already allows for the drag when it holds a speed.)
            if (s.assist !== 'gps') {
                fwd -= fwd * drag * dt;
                right -= right * drag * dt;
            }
            if (s.assist === 'none')
                this.vy -= this.vy * drag * dt;
            this.vX = fwd * sinY + right * cosY;
            this.vZ = fwd * cosY - right * sinY;
            this.X += this.vX * dt;
            this.Z += this.vZ * dt;
            this.h += this.vy * dt;
            this.vx = fwd; // forward speed, for the parts of the game that read it
            this.bank = this.roll;
            this.alpha = 0;
            this.stalled = false;
            const gnd = groundAt(this.X, this.Z);
            if (this.h <= gnd) {
                const hard = this.vy < -6 || Math.hypot(this.vX, this.vZ) > 12;
                this.h = gnd;
                if (hard) {
                    this.crashed = true;
                    return true;
                }
                // A soft landing: it sits on its feet and slides to a stop.
                this.vy = Math.max(0, this.vy);
                this.vX *= Math.max(0, 1 - 6 * dt);
                this.vZ *= Math.max(0, 1 - 6 * dt);
            }
            return false;
        }
    }
    PA.Drone = Drone;
    function clampAbs(v, m) {
        return Math.max(-m, Math.min(m, v));
    }
})(PA || (PA = {}));
// Sound made in the page with the Web Audio API. No sound files.
// Four channels, each with its own slider: music (with the engine hum), guns,
// turns (the rush of a hard bank) and the incoming warning.
var PA;
(function (PA) {
    // A soft pentatonic melody, one note every half second, looping. Gentle on purpose.
    const MELODY = [392, 440, 523, 587, 523, 440, 392, 330, 392, 523, 659, 523, 440, 392, 330, 294];
    const BOOST_HUM = 0.025; // the engine is only heard, faintly, while boosting
    class Sound {
        constructor() {
            this.ctx = null;
            this.noise = null;
            this.engine = null;
            this.busMusic = null;
            this.busGun = null;
            this.busWarn = null;
            this.busTurn = null;
            this.turnGain = null;
            this.engineGain = null;
            this.musicTimer = 0;
            this.noteAt = 0;
            this.step = 0;
            this.enabled = true;
            this.volumes = { music: 0.3, gun: 0.35, turn: 0.3, warn: 0.7 };
            this.paused = false;
        }
        // Browsers need a tap before sound may start, so this runs on the first press.
        unlock() {
            if (this.ctx) {
                if (this.ctx.state === 'suspended')
                    void this.ctx.resume();
                return;
            }
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC)
                return;
            const ctx = new AC();
            this.ctx = ctx;
            const len = Math.floor(ctx.sampleRate * 0.6);
            const buf = ctx.createBuffer(1, len, ctx.sampleRate);
            const data = buf.getChannelData(0);
            for (let i = 0; i < len; i++)
                data[i] = Math.random() * 2 - 1;
            this.noise = buf;
            const out = ctx.destination;
            this.busMusic = ctx.createGain();
            this.busGun = ctx.createGain();
            this.busWarn = ctx.createGain();
            this.busTurn = ctx.createGain();
            this.busMusic.connect(out);
            this.busGun.connect(out);
            this.busWarn.connect(out);
            this.busTurn.connect(out);
            // The engine hum is part of the music channel: one low, soft sawtooth.
            const osc = ctx.createOscillator();
            osc.type = 'sawtooth';
            osc.frequency.value = 55;
            this.engineGain = ctx.createGain();
            this.engineGain.gain.value = 0;
            osc.connect(this.engineGain).connect(this.busMusic);
            osc.start();
            this.engine = osc;
            // The turn channel: a noise rush through a band-pass filter, opened by the turn.
            const src = ctx.createBufferSource();
            src.buffer = buf;
            src.loop = true;
            const band = ctx.createBiquadFilter();
            band.type = 'bandpass';
            band.frequency.value = 600;
            this.turnGain = ctx.createGain();
            this.turnGain.gain.value = 0;
            src.connect(band).connect(this.turnGain).connect(this.busTurn);
            src.start();
            this.applyVolumes();
            this.startMusic();
        }
        // Set each channel. 0-1 values; a channel at zero is silent.
        setVolumes(v) {
            this.volumes = v;
            this.applyVolumes();
        }
        // Pause the music and the engine while the settings are open.
        setPaused(paused) {
            this.paused = paused;
            this.applyVolumes();
        }
        applyVolumes() {
            if (!this.ctx)
                return;
            const on = this.enabled && !this.paused ? 1 : 0;
            const t = this.ctx.currentTime;
            const set = (node, value) => {
                if (node)
                    node.gain.setTargetAtTime(value, t, 0.05);
            };
            set(this.busMusic, on * this.volumes.music);
            set(this.busGun, this.enabled ? this.volumes.gun : 0);
            set(this.busWarn, this.enabled ? this.volumes.warn : 0);
            set(this.busTurn, this.enabled ? this.volumes.turn : 0);
        }
        // The engine and the turn rush follow the flight.
        setFlight(boost, flying, turnAmount) {
            if (!this.ctx || !this.engine || !this.engineGain || !this.turnGain)
                return;
            const now = this.ctx.currentTime;
            this.engine.frequency.setTargetAtTime(60, now, 0.1);
            // No hum at all unless the boost is held: then a faint one.
            this.engineGain.gain.setTargetAtTime(flying && boost ? BOOST_HUM : 0, now, 0.15);
            // A hard turn is a soft rush of air: quiet until the stick is pushed well over.
            const rush = flying ? Math.max(0, Math.min(1, (turnAmount - 0.35) / 0.65)) * 0.07 : 0;
            this.turnGain.gain.setTargetAtTime(rush, now, 0.15);
        }
        // The background tune: a few soft notes, scheduled ahead, repeating.
        startMusic() {
            if (this.musicTimer)
                return;
            this.noteAt = this.ctx ? this.ctx.currentTime + 0.1 : 0;
            this.musicTimer = window.setInterval(() => this.scheduleMusic(), 200);
        }
        scheduleMusic() {
            const ctx = this.ctx;
            if (!ctx || !this.busMusic)
                return;
            while (this.noteAt < ctx.currentTime + 0.6) {
                const f = MELODY[this.step % MELODY.length];
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.value = f;
                gain.gain.setValueAtTime(0, this.noteAt);
                gain.gain.linearRampToValueAtTime(0.03, this.noteAt + 0.05);
                gain.gain.exponentialRampToValueAtTime(0.0005, this.noteAt + 0.45);
                osc.connect(gain).connect(this.busMusic);
                osc.start(this.noteAt);
                osc.stop(this.noteAt + 0.5);
                this.noteAt += 0.5;
                this.step++;
            }
        }
        play(name) {
            if (!this.ctx || !this.enabled)
                return;
            const t = this.ctx.currentTime;
            switch (name) {
                case 'gun':
                    this.burst(0.04, 0.2, 1400, t, this.busGun);
                    break;
                case 'boom':
                    this.burst(0.6, 0.25, 400, t, this.busGun);
                    this.tone(90, 0.4, 0.12, t, 'sine', 40, this.busGun);
                    break;
                case 'thud':
                    this.tone(140, 0.1, 0.04, t, 'sine', 90, this.busGun);
                    break;
                case 'warn':
                    // Two soft beeps: an incoming shell.
                    this.tone(880, 0.12, 0.25, t, 'sine', undefined, this.busWarn);
                    this.tone(880, 0.12, 0.25, t + 0.2, 'sine', undefined, this.busWarn);
                    break;
                case 'beep':
                    // Beep, beep: the tag. Speed comes from the game, pitch rises a little.
                    this.tone(1000, 0.09, 0.14, t, 'sine', undefined, this.busWarn);
                    break;
                case 'lock':
                    this.tone(1300, 0.04, 0.06, t, 'sine', undefined, this.busWarn);
                    break;
                case 'chaff':
                    this.burst(0.35, 0.15, 2500, t, this.busGun);
                    break;
                case 'chime':
                    this.tone(660, 0.25, 0.1, t, 'sine', undefined, this.busMusic);
                    this.tone(990, 0.35, 0.1, t + 0.12, 'sine', undefined, this.busMusic);
                    break;
                case 'land':
                    this.tone(392, 0.2, 0.1, t, 'triangle', undefined, this.busMusic);
                    this.tone(523, 0.3, 0.1, t + 0.15, 'triangle', undefined, this.busMusic);
                    break;
                case 'crash':
                    this.burst(0.9, 0.3, 300, t, this.busGun);
                    this.tone(70, 0.6, 0.1, t, 'sine', 30, this.busGun);
                    break;
            }
        }
        tone(freq, dur, vol, at, type, slideTo, bus) {
            if (!this.ctx)
                return;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = type;
            osc.frequency.setValueAtTime(freq, at);
            if (slideTo !== undefined)
                osc.frequency.exponentialRampToValueAtTime(slideTo, at + dur);
            gain.gain.setValueAtTime(vol, at);
            gain.gain.exponentialRampToValueAtTime(0.001, at + dur);
            osc.connect(gain).connect(bus);
            osc.start(at);
            osc.stop(at + dur + 0.02);
        }
        burst(dur, vol, cutoff, at, bus) {
            if (!this.ctx || !this.noise)
                return;
            const src = this.ctx.createBufferSource();
            src.buffer = this.noise;
            const filter = this.ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.value = cutoff;
            const gain = this.ctx.createGain();
            gain.gain.setValueAtTime(vol, at);
            gain.gain.exponentialRampToValueAtTime(0.001, at + dur);
            src.connect(filter).connect(gain).connect(bus);
            src.start(at, Math.random() * 0.3, dur);
        }
    }
    PA.Sound = Sound;
})(PA || (PA = {}));
// The family database sign-in (Supabase Auth). Browser code uses only the
// publishable key. Email and password are sent to the sign-in endpoint and never kept.
var PA;
(function (PA) {
    PA.FAMILY_URL = 'https://twvqvutrcobedvuhnzxq.supabase.co';
    PA.FAMILY_KEY = 'sb_publishable_eqUo8HEdEB1hMQM4CpSVqA_9i6b0qCo';
    const SESSION_KEY = 'pa_warthog.family';
    function loadSession() {
        try {
            const raw = localStorage.getItem(SESSION_KEY);
            return raw ? JSON.parse(raw) : null;
        }
        catch (e) {
            return null;
        }
    }
    PA.loadSession = loadSession;
    function saveSession(s) {
        try {
            if (s)
                localStorage.setItem(SESSION_KEY, JSON.stringify(s));
            else
                localStorage.removeItem(SESSION_KEY);
        }
        catch (e) {
            // Not kept on this device: the user just signs in again next time.
        }
    }
    // Sign in with the family email and password. Throws with a plain message on failure.
    async function signIn(email, password) {
        const res = await fetch(PA.FAMILY_URL + '/auth/v1/token?grant_type=password', {
            method: 'POST',
            headers: { apikey: PA.FAMILY_KEY, 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok || !body.access_token) {
            throw new Error(body.error_description || body.msg || 'Sign-in failed (' + res.status + ')');
        }
        const session = {
            access: body.access_token,
            refresh: body.refresh_token,
            email,
            expires: Math.floor(Date.now() / 1000) + (body.expires_in || 3600),
        };
        saveSession(session);
        return session;
    }
    PA.signIn = signIn;
    async function signOut() {
        const s = loadSession();
        saveSession(null);
        if (!s)
            return;
        try {
            await fetch(PA.FAMILY_URL + '/auth/v1/logout', {
                method: 'POST',
                headers: { apikey: PA.FAMILY_KEY, Authorization: 'Bearer ' + s.access },
            });
        }
        catch (e) {
            // Offline is fine: this device has already signed out.
        }
    }
    PA.signOut = signOut;
    // Asks the database whether the saved sign-in still works.
    async function checkSession() {
        const s = loadSession();
        if (!s)
            return { ok: false, message: 'Not signed in: this device only.' };
        try {
            const res = await fetch(PA.FAMILY_URL + '/auth/v1/user', {
                headers: { apikey: PA.FAMILY_KEY, Authorization: 'Bearer ' + s.access },
            });
            if (res.ok)
                return { ok: true, message: 'Signed in and the database answers.' };
            return { ok: false, message: 'The database refused the sign-in (' + res.status + '). Sign in again.' };
        }
        catch (e) {
            return { ok: false, message: 'The database could not be reached: ' + String(e) };
        }
    }
    PA.checkSession = checkSession;
})(PA || (PA = {}));
// Notes for improvement. Saved on this device first (never sent anywhere by itself).
// Each note has a project and sub-project, a status (open, done or closed), a
// description, an identifier (N-0001 …), and a snapshot of identifiers taken when
// it was written. The identifier index says what each code means.
var PA;
(function (PA) {
    PA.NOTES_PROJECT = 'Paper Airplanes x A-10 Warthog';
    const NOTES_KEY = 'pa_warthog.notes';
    // The identifier index: what each code in a note means. Values are stored with each note,
    // so this list can grow without changing old notes.
    PA.INDEX = [
        { code: 'HP', name: 'Health', meaning: 'Hull left, as a share of full', unit: '%' },
        { code: 'TIME', name: 'Time played', meaning: 'How long this flight has been going', unit: 'm:ss' },
        { code: 'ALT', name: 'Height', meaning: 'Height above the ground under the plane', unit: 'm' },
        { code: 'SPD', name: 'Speed', meaning: 'Airspeed in knots', unit: 'kt' },
        { code: 'AOA', name: 'Angle of attack', meaning: 'Nose angle against the flight path (over 15° stalls)', unit: '°' },
        { code: 'VIEW', name: 'Camera view', meaning: 'Chase, top-down or cockpit', unit: '' },
        { code: 'PLANE', name: 'Plane', meaning: 'A-10 jet or paper glider', unit: '' },
        { code: 'MISS', name: 'Missiles', meaning: 'Missiles in stock (of six)', unit: 'count' },
        { code: 'GUN', name: 'Gun aim', meaning: 'Straight, or how far down it points at a ground target', unit: '°' },
        { code: 'LEFT', name: 'Targets left', meaning: 'Ground targets still standing', unit: 'count' },
        { code: 'SCORE', name: 'Score', meaning: 'Points this flight', unit: 'pts' },
        { code: 'SAFE', name: 'Safe flight', meaning: 'Floor above the ground is on (1) or off (0)', unit: '' },
        { code: 'INV', name: 'Invincible', meaning: 'Hits do no harm (1) or they do (0)', unit: '' },
    ];
    // Memory copy, used when the device will not keep notes (and in the tests).
    let memory = null;
    function loadNotes() {
        if (memory)
            return memoryCopy();
        try {
            const raw = localStorage.getItem(NOTES_KEY);
            return raw ? JSON.parse(raw) : [];
        }
        catch (e) {
            return memoryCopy();
        }
    }
    PA.loadNotes = loadNotes;
    function memoryCopy() {
        return memory ? memory.slice() : [];
    }
    function saveNotes(list) {
        memory = list.slice();
        try {
            localStorage.setItem(NOTES_KEY, JSON.stringify(list));
        }
        catch (e) {
            // Kept in memory for this visit only.
        }
    }
    function nextIdentifier(list) {
        let top = 0;
        for (const n of list) {
            const m = /^N-(\d+)$/.exec(n.identifier);
            if (m)
                top = Math.max(top, +m[1]);
        }
        return 'N-' + String(top + 1).padStart(4, '0');
    }
    PA.nextIdentifier = nextIdentifier;
    function addNote(description, item, sub, ids, when = new Date()) {
        const list = loadNotes();
        const note = {
            identifier: nextIdentifier(list),
            time: when.toISOString(),
            project: PA.NOTES_PROJECT,
            sub,
            item,
            status: 'open',
            description: description.trim(),
            ids,
        };
        list.push(note);
        saveNotes(list);
        return note;
    }
    PA.addNote = addNote;
    function setStatus(identifier, status) {
        const list = loadNotes();
        for (const n of list)
            if (n.identifier === identifier)
                n.status = status;
        saveNotes(list);
    }
    PA.setStatus = setStatus;
    function sortNotes(list, by) {
        const order = { open: 0, done: 1, closed: 2 };
        return list.slice().sort((a, b) => {
            if (by === 'status')
                return order[a.status] - order[b.status] || a.identifier.localeCompare(b.identifier);
            if (by === 'sub')
                return a.sub.localeCompare(b.sub) || a.identifier.localeCompare(b.identifier);
            return a.identifier.localeCompare(b.identifier);
        });
    }
    PA.sortNotes = sortNotes;
    // The identifiers at this moment in the game. Each code is written with its value.
    function snapshot(g, settings) {
        const p = g.plane;
        const secs = Math.floor(g.time);
        return {
            HP: Math.round(Math.max(0, g.hull)),
            TIME: Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0'),
            ALT: Math.round(p.h - PA.groundAt(p.X, p.Z)),
            SPD: Math.round(p.speed * 1.94),
            AOA: Math.round((p.alpha * 180) / Math.PI),
            VIEW: settings.view,
            PLANE: settings.mode === 'drone' ? (settings.droneKind || 'camera') + ' drone' : settings.mode === 'glider' ? 'paper glider' : 'A-10 jet',
            MISS: g.missileStock,
            GUN: g.aim.mode === 'ground' ? Number(((Math.abs(g.aim.pitch) * 180) / Math.PI).toFixed(1)) : 0,
            LEFT: g.mission.targets.filter(t => t.alive).length,
            SCORE: g.score,
            SAFE: settings.safeFlight,
            INV: settings.invincible,
        };
    }
    PA.snapshot = snapshot;
    function subProject(settings) {
        return (settings.mode === 'drone' ? (settings.droneKind || 'camera') + ' drone' : settings.mode === 'glider' ? 'paper glider' : 'A-10 jet') + ' / ' + settings.view;
    }
    PA.subProject = subProject;
    function statusCount(list) {
        const c = { open: 0, done: 0, closed: 0 };
        for (const n of list)
            c[n.status]++;
        return c;
    }
    PA.statusCount = statusCount;
})(PA || (PA = {}));
// Game state and rules. Two modes: "normal" (limited ammo and missiles, three hits and the
// plane is down, mission objectives restock it) and "felix" (easy: never goes down, unlimited
// supplies). Targeting takes a moment to lock. Enemy fighters fire homing missiles; a tag
// warns of them, and a tight turn or chaff can break them off.
var PA;
(function (PA) {
    const RACE_VARY = 0.15; // a jet racer's pace drops by up to this share, now and then
    const RACE_SKILL = [0.5, 0.9]; // a jet racer's pace: this range of the optimum speed
    const RACE_NAMES = ['Swift', 'Comet', 'Ace', 'Bolt']; // two friends, then two allied planes
    const DRONE_LAPS = 2;
    const DRONE_CRASH_PENALTY = 3;
    const RIVALS = [
        { name: 'Swift', kind: 'rival1', pace: 0.88 },
        { name: 'Comet', kind: 'rival2', pace: 0.97 },
        { name: 'Pixel', kind: 'rival3', pace: 1.06 },
    ];
    const WRECK_LIFE = 50; // seconds a wreck burns and smokes
    PA.MISSILE_MAX = 6;
    PA.AMMO_MAX = 240;
    PA.CHAFF_MAX = 4;
    PA.HITS_TO_DOWN = 3; // normal mode: three hits and the plane is down
    const HIT_DAMAGE = 100 / PA.HITS_TO_DOWN; // a heavy hit takes a third of the hull
    const MISSILE_DAMAGE = 45; // a SAM or a fighter's missile: the most dangerous
    const AMMO_RECHARGE = 4; // rounds per second, always coming back
    const RESUPPLY_COOL = 45; // seconds between reloads from ⚙️
    const SHOT_SPEED = 260;
    const CRUISE_THROTTLE = 0.4; // the default lever: about 250 knots level, at the cruise altitude below
    const CRUISE_ALT = 300; // metres above the ground (about 1000 feet), the jet starts and resumes here
    const BULLET_LIFE = 1.6;
    const SHELL_LIFE = 4;
    const BLINK_SECONDS = 1.2;
    const MISSILE_COOL = 1;
    const MISSILE_RELOAD = 3;
    const MISSILE_SPEED = 180;
    const MISSILE_TURN = 2.2;
    const MISSILE_RANGE = 900;
    const MISSILE_CONE = 0.45;
    const LOCK_TIME = 1.2; // seconds of steady aim before a missile locks
    const ENEMY_MISSILE_SPEED = 170;
    const ENEMY_MISSILE_TURN = 2.5;
    const ENEMY_MISSILE_RANGE = 1000;
    const ENEMY_MISSILE_COOL = 7;
    const BREAK_TURN = 0.6; // a yaw this hard, held this long, breaks the enemy's lock
    const BREAK_LOAD = 2.5; // or this many g, in a bank
    const BREAK_TIME = 0.6;
    const TAG_ARROW_DELAY = 0.5; // seconds the red arrow to the launcher lags behind
    const CHAFF_LIFE = 4;
    const CHAFF_DECOY_RANGE = 320;
    const FLOOR = 30;
    const FLOOR_MIN = 8;
    const PATH_CLEAR = 18; // metres the path ahead must stay above the ground
    const LOOK_AHEAD = 3; // seconds of path checked in level flight (hills)
    const PULL_OUT = 34; // m/s²: the pull the floor counts on (about 3.5 g)
    const AIR_RANGE = 900;
    const GROUND_RANGE = 700;
    const FIGHTER_SPEED = 120;
    const FIGHTER_TURN = 0.7;
    const FIGHTER_FIRE_RANGE = 380;
    const SHELL_WARN_RANGE = 300;
    const FRIEND_RESPAWN = 40;
    const ATTACK_RANGE = 700; // a fighter starts its attack run inside this distance
    const BREAK_RANGE = 180; // and breaks off this close, or after BREAK_AFTER seconds
    const BREAK_AFTER = 3;
    const BREAK_FOR = 3.5; // it flies straight away this long, then comes back
    const ALLY_GUN_RANGE = 700; // allies shoot at enemy fighters inside this range
    const ALLY_COOL = 0.35;
    const FLAK_FUSE = 18; // metres: a flak round bursts this close to the plane
    const SHAKE_PER_DAMAGE = 1 / 40; // screen shake per point of hull damage (a missile shakes hard)
    const SHAKE_DECAY = 1.5; // shake lost per second
    const DAZZLE_DECAY = 0.25; // share of the pilot's vision lost to smoke that clears per second
    const BASE_SPACING = 2000; // a defended base every this many metres along the route
    const KEEP_AHEAD = 6;
    class Game {
        constructor(settings) {
            this.settings = settings;
            this.phase = 'flying';
            this.paused = false;
            this.seed = 1;
            this.score = 0;
            this.kills = 0;
            this.hull = 100;
            this.hits = 0;
            this.hoopsPassed = 0;
            this.time = 0;
            this.fireCool = 0;
            this.blink = 0;
            this.ammo = PA.AMMO_MAX;
            this.missileStock = PA.MISSILE_MAX;
            this.missileCool = 0;
            this.reloadTimer = 0;
            this.chaff = PA.CHAFF_MAX;
            this.resupplyCool = 0;
            this.waveTimer = 0;
            this.nextBaseZ = BASE_SPACING;
            this.enemyMissileCool = 0;
            this.allyTimers = [];
            this.aim = { yaw: 0, pitch: 0, mode: 'straight', dir: [0, 0, 1] };
            this.lock = { target: null, progress: 0 };
            this.tagged = false; // an enemy missile is after the plane
            this.tagDist = 0; // its distance, metres
            this.tagSource = null; // who launched it: a SAM site or a fighter
            this.tagArrow = null; // bearing to the launcher (0 ahead, + right), shown half a second late
            this.tagSrcDist = 0;
            this.tagHistory = [];
            this.breakTimer = 0;
            this.beepTimer = 0;
            this.objectiveGoal = 0;
            this.objectiveDone = 0;
            this.objectiveKind = 'ground';
            this.missionSpec = PA.MISSIONS[0]; // the mission in progress
            this.missionNumber = 1;
            this.resupplied = 0; // seconds left of the "resupplied" banner
            this.missionCard = 0; // seconds left of the mission pop-up card
            this.floorActive = false;
            this.shots = [];
            this.shells = [];
            this.missiles = [];
            this.decoys = [];
            this.puffs = [];
            this.wrecks = []; // burning remains
            this.bases = []; // where each base's flag stands
            this.marks = [];
            this.shake = 0; // 0-1: how hard the screen is shaking (damage)
            this.dazzle = 0; // 0-1: how much the flak smoke hides the view
            this.warned = false;
            this.held = { fire: false, boost: false, missile: false };
            this.axes = { yaw: 0, pitch: 0 };
            this.throttleSet = CRUISE_THROTTLE; // the throttle lever, used when the flight helper is off
            this.clock = PA.START_HOUR; // the solar clock, hours from midnight: each mission starts at its own time
            this.weather = 'clear'; // this flight's weather (light.ts WEATHER)
            this.climate = 'temperate'; // this map's climate (light.ts CLIMATES)
            this.wind = [PA.WIND.X, PA.WIND.Z]; // this map's wind, metres per second
            this.flashT = 0; // seconds of lightning flash left
            this.thunderIn = 8; // seconds until the next strike
            this.boomIn = 0; // seconds until its thunder is heard
            this.pads = { lx: 0, ly: 0, rx: 0, ry: 0 }; // drone flight: the two sticks
            this.race = null;
            this.rivals = [];
            this.onSound = () => { };
            this.rand = PA.random(1);
            this.battleEnd = null; // counts down after a battle result, then the level ends
            this.newFlight(Math.floor(Math.random() * 100000));
        }
        get felix() {
            return this.settings.difficulty === 'felix';
        }
        // A new flight or mission: new targets, full health; supplies are kept (or refilled).
        newFlight(seed, keepScore = false, refill = true) {
            var _a, _b;
            const score = this.score, kills = this.kills;
            const ammo = this.ammo, missiles = this.missileStock, chaff = this.chaff;
            this.seed = seed;
            this.missionSpec = PA.missionFor(this.missionNumber);
            this.clock = this.missionSpec.sunStart;
            this.weather = PA.weatherFor(seed);
            this.climate = PA.climateFor(seed);
            this.wind = PA.windFor(seed);
            const rings = { size: (_a = PA.RING_SIZES[this.settings.ringSize]) !== null && _a !== void 0 ? _a : 1, high: this.settings.ringHeight !== 0 };
            // The map: the level's theatre (jet only; gliders and drones fly the countryside).
            PA.setTheatre(this.settings.mode === 'jet' ? ((_b = this.missionSpec.theatre) !== null && _b !== void 0 ? _b : 'country') : 'country');
            this.battleEnd = null;
            this.mission = PA.makeMission(this.settings.mode, seed, this.missionSpec, rings);
            this.rand = PA.random(seed + 7);
            this.plane = this.settings.mode === 'drone' ? new PA.Drone(this.settings.droneKind || 'camera') : new PA.Aircraft(this.settings.mode === 'jet');
            this.race = null;
            this.rivals = [];
            if (this.settings.mode === 'drone') {
                this.startRace();
            }
            else if (this.settings.mode === 'glider') {
                this.plane.start(0, 0, 90, 40, 0.08, 0, 0);
            }
            else if (this.missionSpec.start === 'return') {
                // Already flying home, a little way north of the field.
                this.plane.start(0, 900, PA.groundAt(0, 900) + CRUISE_ALT, 130, 0, 0, CRUISE_THROTTLE);
            }
            else {
                this.plane.start(0, 0, PA.groundAt(0, 0) + CRUISE_ALT, 130, 0, 0, CRUISE_THROTTLE);
            }
            this.phase = 'flying';
            if (this.missionSpec.goal === 'race')
                this.startJetRace();
            this.score = keepScore ? score : 0;
            this.kills = keepScore ? kills : 0;
            this.hull = this.missionSpec.start === 'return' && this.settings.mode === 'jet' ? 60 : 100;
            this.hits = 0;
            this.hoopsPassed = 0;
            this.time = 0;
            this.fireCool = 0;
            this.blink = 0;
            this.ammo = refill || this.felix ? PA.AMMO_MAX : ammo;
            this.missileStock = refill || this.felix ? PA.MISSILE_MAX : missiles;
            this.chaff = refill || this.felix ? PA.CHAFF_MAX : chaff;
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
                this.mission.targets.push(PA.spawnAir(this.rand, 0, 0, false));
            }
            if (this.missionSpec.start === 'return' && this.settings.mode === 'jet') {
                // The fighters that catch the plane on its way home come in from behind.
                for (let i = 0; i < this.missionSpec.wave; i++) {
                    const t = PA.spawnAir(this.rand, this.plane.X, this.plane.Z, true);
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
        reloadFromSettings() {
            if (this.felix || this.resupplyCool > 0)
                return false;
            this.ammo = PA.AMMO_MAX;
            this.missileStock = Math.min(PA.MISSILE_MAX, this.missileStock + 2);
            this.resupplyCool = RESUPPLY_COOL;
            this.onSound('chime');
            return true;
        }
        fireChaff() {
            if (this.phase !== 'flying' || this.settings.mode !== 'jet')
                return;
            if (!this.felix && this.chaff < 1)
                return;
            if (!this.felix)
                this.chaff--;
            const p = this.plane;
            for (let i = 0; i < 2; i++) {
                this.decoys.push({
                    X: p.X - Math.sin(p.yaw) * 6 + (i ? 3 : -3), Z: p.Z - Math.cos(p.yaw) * 6, h: p.h,
                    vX: p.vx * Math.sin(p.yaw) * 0.5, vY: -3, vZ: p.vx * Math.cos(p.yaw) * 0.5, life: CHAFF_LIFE,
                });
            }
            for (let i = 0; i < 12; i++)
                this.puffs.push(sparkle(this.rand, p.X, p.h, p.Z));
            this.onSound('chaff');
        }
        get light() {
            return PA.lightAt(this.clock);
        }
        update(dtIn) {
            var _a;
            if (this.paused)
                return;
            const dt = Math.min(dtIn, 1 / 30);
            this.clock = PA.wrapHours(this.clock + dt / 3600); // real time: an hour is an hour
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
                if (this.blink > 0)
                    return;
                if (this.missionSpec.goal === 'battle')
                    this.backIntoBattle();
                else
                    this.newFlight(this.seed + 1, true, true);
                return;
            }
            if (this.phase !== 'flying')
                return;
            if (this.settings.mode === 'drone') {
                this.updateDrone(dt);
                return;
            }
            this.time += dt;
            const jet = this.settings.mode === 'jet';
            const pilot = {
                pitch: clamp(this.axes.pitch),
                yaw: clamp(this.axes.yaw),
                throttle: jet ? (this.held.boost ? 1 : this.throttleSet) : 0,
                rudder: jet ? clamp((_a = this.axes.rudder) !== null && _a !== void 0 ? _a : 0) : 0,
            };
            this.plane.assist = this.settings.flightHelp === 1;
            this.floorActive = false;
            if (jet && this.settings.safeFlight === 1)
                this.applyFloor(pilot);
            const touched = this.plane.step(dt, pilot, PA.groundAt);
            if (touched) {
                if (!jet) {
                    this.phase = 'landed';
                    this.onSound('land');
                    return;
                }
                if (this.settings.invincible === 1 || this.felix) {
                    this.plane.h = PA.groundAt(this.plane.X, this.plane.Z) + 4;
                    this.plane.vy = Math.max(this.plane.vy, 6);
                }
                else {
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
                }
                else {
                    this.checkTraining();
                }
                this.updateObjective();
                this.updateBattleEnd(dt);
                this.keepTargets();
                this.emitDust();
                if (this.hull <= 0 && !this.felix && this.settings.invincible !== 1)
                    this.crash();
            }
            else {
                this.checkRings();
            }
        }
        // ---- Drone race ------------------------------------------------------------
        get drone() {
            return this.plane;
        }
        // Where a racer starts: on the ground behind gate 0, facing it. Rivals line up beside.
        startPad(i) {
            var _a;
            const g0 = this.mission.hoops[0];
            const yaw = (_a = g0.yaw) !== null && _a !== void 0 ? _a : 0;
            const back = 30, side = (i - 1.5) * 3;
            const X = g0.X - Math.sin(yaw) * back + Math.cos(yaw) * side;
            const Z = g0.Z - Math.cos(yaw) * back - Math.sin(yaw) * side;
            return [X, Z, yaw];
        }
        startRace() {
            const [X, Z, yaw] = this.startPad(0);
            this.drone.place(X, Z, PA.groundAt(X, Z), yaw);
            this.race = { laps: DRONE_LAPS, lap: 1, next: 0, time: 0, countdown: 3, crashes: 0, place: RIVALS.length + 1, finished: false, results: [] };
            const pace = this.drone.spec.raceSpeed;
            RIVALS.forEach((r, i) => {
                const [rx, rz, ry] = this.startPad(i + 1);
                const t = { kind: r.kind, X: rx, Z: rz, h: PA.groundAt(rx, rz) + 0.15, alive: true, points: 0, hp: 1, cool: 0, vH: ry };
                this.mission.targets.push(t);
                this.rivals.push({ t, name: r.name, vmax: pace * r.pace, v: 0, dir: [Math.sin(ry), 0, Math.cos(ry)], lap: 1, next: 0, done: false, vary: 0, varyT: Infinity });
            });
        }
        updateDrone(dt) {
            var _a;
            const race = this.race;
            const d = this.drone;
            const sp = d.spec;
            const raw = PA.sticksFrom(this.pads, this.settings.stickMode || 'mode2');
            if (race.countdown > 0) {
                race.countdown -= dt;
                if (race.countdown <= 0)
                    this.onSound('chime');
                return;
            }
            this.time += dt;
            race.time += dt;
            d.sticks = {
                // The racer's throttle is a position (bottom = off); the others spring to the middle.
                throttle: sp.assist === 'none' ? (raw.thr + 1) / 2 : raw.thr,
                yaw: raw.yaw, pitch: raw.pitch, roll: raw.roll,
            };
            if (d.step(dt, { pitch: 0, yaw: 0, throttle: 0 }, PA.groundAt)) {
                // A crash: back over the last gate passed, with a time penalty.
                race.crashes++;
                race.time += DRONE_CRASH_PENALTY;
                this.explode(d.X, d.h, d.Z, 6);
                this.onSound('thud');
                const hs = this.mission.hoops;
                const last = hs[(race.next + hs.length - 1) % hs.length];
                if (race.next === 0 && race.lap === 1) {
                    const [X, Z, yaw] = this.startPad(0);
                    d.place(X, Z, PA.groundAt(X, Z), yaw);
                }
                else {
                    d.place(last.X, last.Z, last.h, (_a = last.yaw) !== null && _a !== void 0 ? _a : d.yaw);
                }
            }
            this.checkGate();
            this.updateRivals(dt);
            this.updatePlace();
        }
        // Gates count only in order. The next one is lit; a lap is all of them.
        checkGate() {
            const race = this.race;
            if (race.finished)
                return;
            const hs = this.mission.hoops;
            const gate = hs[race.next];
            const p = this.plane;
            if (Math.hypot(p.X - gate.X, p.h - gate.h, p.Z - gate.Z) > gate.r)
                return;
            gate.passed = true;
            this.hoopsPassed++;
            this.onSound('chime');
            race.next++;
            if (race.next >= hs.length) {
                race.next = 0;
                race.lap++;
                for (const h of hs)
                    h.passed = false;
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
        updateRivals(dt) {
            var _a, _b, _c, _d;
            const hs = this.mission.hoops;
            const race = this.race;
            for (const r of this.rivals) {
                if (r.done) {
                    r.v = Math.max(0, r.v - 6 * dt);
                }
                const a = hs[r.next], b = hs[(r.next + 1) % hs.length];
                const t = r.t;
                const da = Math.hypot(a.X - t.X, a.h - ((_a = t.h) !== null && _a !== void 0 ? _a : 0), a.Z - t.Z);
                const k = Math.max(0, Math.min(1, 1 - da / 12)) * 0.25;
                const ax = a.X + (b.X - a.X) * k, ah = a.h + (b.h - a.h) * k, az = a.Z + (b.Z - a.Z) * k;
                let dx = ax - t.X, dy = ah - ((_b = t.h) !== null && _b !== void 0 ? _b : 0), dz = az - t.Z;
                const dl = Math.hypot(dx, dy, dz) || 1;
                dx /= dl;
                dy /= dl;
                dz /= dl;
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
                t.h = Math.max(PA.groundAt(t.X, t.Z) + 0.15, ((_c = t.h) !== null && _c !== void 0 ? _c : 0) + r.dir[1] * r.v * dt);
                t.vH = Math.atan2(r.dir[0], r.dir[2]);
                // Through the gate: across its plane, near the middle.
                const gy = (_d = a.yaw) !== null && _d !== void 0 ? _d : 0;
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
        updatePlace() {
            var _a;
            const race = this.race;
            if (race.finished)
                return;
            const hs = this.mission.hoops;
            const progress = (lap, next, X, h, Z) => {
                const g = hs[next];
                return (lap - 1) * hs.length + next - Math.min(0.99, Math.hypot(g.X - X, g.h - h, g.Z - Z) / 200);
            };
            const me = progress(race.lap, race.next, this.plane.X, this.plane.h, this.plane.Z);
            let ahead = 0;
            for (const r of this.rivals) {
                if (r.done || progress(r.lap, r.next, r.t.X, (_a = r.t.h) !== null && _a !== void 0 ? _a : 0, r.t.Z) > me)
                    ahead++;
            }
            race.place = ahead + 1;
        }
        // A show roll (the BARREL ROLL and TUMBLE buttons): it goes the way the stick leans, or right.
        trick(kind) {
            if (this.phase === 'flying' && !this.paused && this.settings.mode === 'jet')
                this.plane.startTrick(kind, this.axes.yaw);
        }
        applyFloor(pilot) {
            const p = this.plane;
            const agl = p.h - PA.groundAt(p.X, p.Z);
            let strength = agl < FLOOR && p.vy < 0 ? 0.35 + 0.65 * Math.min(1, (FLOOR - agl) / (FLOOR - FLOOR_MIN)) : 0;
            // Look along the flight path, as far ahead as the pull-out takes: a dive needs an early start,
            // and so does a hill in the way.
            const steep = Math.max(0, -Math.atan2(p.vy, Math.max(1, p.vx)));
            const look = Math.max(LOOK_AHEAD, 1 + steep * p.speed / PULL_OUT);
            const sinY = Math.sin(p.yaw), cosY = Math.cos(p.yaw);
            for (let i = 1; i <= 5; i++) {
                const t = (look * i) / 5;
                const clear = p.h + p.vy * t - PA.groundAt(p.X + p.vx * sinY * t, p.Z + p.vx * cosY * t);
                if (clear < PATH_CLEAR)
                    strength = Math.max(strength, Math.min(1, 0.4 + (PATH_CLEAR - clear) / 40));
            }
            if (strength <= 0)
                return;
            this.floorActive = true;
            // Wings level first, then up: a pull in a steep bank only turns.
            p.assist = true;
            pilot.yaw *= 1 - strength;
            pilot.rudder = 0;
            pilot.pitch = Math.max(pilot.pitch, strength);
            if (agl < FLOOR_MIN)
                p.vy = Math.max(p.vy, 0);
        }
        // Downed (normal mode): the plane blinks once, then carries on with full health.
        crash() {
            this.phase = 'crashed';
            this.hull = 0;
            this.blink = BLINK_SECONDS;
            this.shake = 1;
            this.explode(this.plane.X, this.plane.h, this.plane.Z, 26);
            this.onSound('crash');
        }
        // A hit: the damage shows as a mark on the wing; in normal mode it takes a third of the hull.
        takeHit(dmg = HIT_DAMAGE) {
            this.marks.push({ x: (this.rand() < 0.5 ? -1 : 1) * (5 + this.rand() * 6), y: -1 + this.rand() * 2, age: 0 });
            if (this.marks.length > 12)
                this.marks.shift();
            this.hits++;
            this.shake = Math.min(1, this.shake + dmg * SHAKE_PER_DAMAGE); // the harder the hit, the harder the screen shakes
            if (this.settings.invincible !== 1 && !this.felix) {
                this.hull = Math.max(0, this.hull - dmg);
            }
        }
        updateMarks(dt) {
            for (const m of this.marks)
                m.age += dt;
        }
        // Dust is kicked up when the plane is low and moving fast.
        emitDust() {
            const p = this.plane;
            const agl = p.h - PA.groundAt(p.X, p.Z);
            if (agl > 6 || p.speed < 40 || this.rand() > 0.35)
                return;
            this.puffs.push({
                X: p.X + (this.rand() - 0.5) * 10, Z: p.Z + (this.rand() - 0.5) * 10, h: PA.groundAt(p.X, p.Z) + 0.5,
                vX: (this.rand() - 0.5) * 6, vY: 2 + this.rand() * 3, vZ: (this.rand() - 0.5) * 6,
                life: 0.6, max: 0.6, color: '#e6dcc0', size: 2 + this.rand() * 2, kind: 'dust',
            });
        }
        updateReload(dt) {
            if (this.felix) {
                this.ammo = PA.AMMO_MAX;
                this.missileStock = PA.MISSILE_MAX;
                this.chaff = PA.CHAFF_MAX;
                return;
            }
            this.ammo = Math.min(PA.AMMO_MAX, this.ammo + AMMO_RECHARGE * dt);
            if (this.settings.autoReload !== 1 || this.missileStock >= PA.MISSILE_MAX) {
                this.reloadTimer = 0;
                return;
            }
            this.reloadTimer += dt;
            if (this.reloadTimer >= MISSILE_RELOAD) {
                this.reloadTimer = 0;
                this.missileStock++;
            }
        }
        isTraining() {
            const goal = this.missionSpec.goal;
            return PA.isOrderedGoal(goal) || goal === 'race';
        }
        // Lightning now and then in a thunderstorm: a flash at once, the thunder a second or two later.
        updateWeather(dt) {
            this.flashT = Math.max(0, this.flashT - dt);
            if (this.boomIn > 0) {
                this.boomIn -= dt;
                if (this.boomIn <= 0)
                    this.onSound('boom');
            }
            if (!PA.WEATHER[this.weather].thunder)
                return;
            this.thunderIn -= dt;
            if (this.thunderIn <= 0) {
                this.flashT = 0.6;
                this.boomIn = 1 + this.rand() * 1.5;
                this.thunderIn = 6 + this.rand() * 10;
            }
        }
        // A downed plane in a battle: repaired, back up from the airbase, and the fight carries on.
        backIntoBattle() {
            this.phase = 'flying';
            this.hull = 100;
            this.blink = 0;
            this.plane.start(0, 0, PA.groundAt(0, 0) + CRUISE_ALT, 130, 0, 0, CRUISE_THROTTLE);
        }
        // Finishing a mission (or the End mission button): the next one starts, fully restocked.
        endMission() {
            this.missionNumber++;
            this.newFlight(this.seed + 1, true, true);
        }
        // Mission objective: destroy a number of ground targets. Finishing restocks everything.
        updateObjective() {
            if (this.missionSpec.goal === 'battle')
                return; // a battle is decided by its own rule
            if (this.objectiveDone < this.objectiveGoal)
                return;
            this.score += 500;
            this.resupplied = 4;
            this.onSound('chime');
            this.endMission();
        }
        // ---- Battles -------------------------------------------------------------------------
        // The fights of a level: each battle's units move, fire, support, retreat and wave (battle.ts).
        updateBattles(dt) {
            const bs = this.mission.battles;
            if (!bs || bs.length === 0)
                return;
            for (const b of bs)
                PA.stepBattle(b, this.mission.targets, dt, this.battleHost());
            if (this.battleEnd === null && bs.every(b => b.result !== 'ongoing')) {
                this.battleEnd = PA.BATTLE_RESULT_TIME;
                this.score += bs.filter(b => b.result === 'won').length * 1000;
            }
        }
        // After the result the banner shows for a while: a win moves on, a loss flies the same level again.
        updateBattleEnd(dt) {
            var _a;
            if (this.battleEnd === null)
                return;
            this.battleEnd -= dt;
            if (this.battleEnd > 0)
                return;
            this.battleEnd = null;
            const bs = (_a = this.mission.battles) !== null && _a !== void 0 ? _a : [];
            if (bs.some(b => b.result === 'lost'))
                this.newFlight(this.seed + 1, true, true);
            else
                this.endMission();
        }
        battleHost() {
            return {
                rand: this.rand,
                plane: this.plane,
                hit: (t, dmg) => this.battleHit(t, dmg),
                fire: (t, gun) => {
                    const p = this.plane;
                    const dist = Math.hypot(p.X - t.X, p.Z - t.Z);
                    if (dist > gun.range || Math.atan2(p.h - PA.altOf(t), dist) > gun.elev)
                        return false;
                    this.fireAt(t, gun, false);
                    return true;
                },
                puff: (X, Z) => this.dust(X, PA.groundAt(X, Z), Z),
                decided: (b) => this.onSound(b.result === 'won' ? 'chime' : 'boom'),
            };
        }
        // A battle unit takes a hit. Theirs score as kills; ours lose hits silently (no score).
        battleHit(t, dmg) {
            if (!t.alive)
                return;
            if (t.side === 'theirs') {
                this.hitTarget(t, dmg, PA.altOf(t));
                return;
            }
            t.hp -= dmg;
            if (t.hp > 0) {
                this.explode(t.X, PA.altOf(t) + 1, t.Z, 5);
                this.onSound('thud');
                return;
            }
            t.alive = false;
            this.explode(t.X, PA.altOf(t) + 1, t.Z, PA.KINDS[t.kind].height > 5 ? 26 : 16);
            this.onSound('boom');
        }
        // Training in order: the next dot or ring counts once the plane is close enough to it.
        checkTraining() {
            const next = this.mission.hoops.find(h => !h.passed);
            if (!next)
                return;
            const p = this.plane;
            const dx = p.X - next.X, dz = p.Z - next.Z, dh = next.dot ? 0 : p.h - next.h;
            if (dx * dx + dz * dz + dh * dh > next.r * next.r)
                return;
            next.passed = true;
            this.hoopsPassed++;
            this.objectiveDone++;
            this.score += 100;
            this.onSound('chime');
        }
        // The jet race: two friends and two allied planes, each at its own share of the optimum speed.
        startJetRace() {
            this.race = { laps: 2, lap: 1, next: 0, time: 0, countdown: 0, crashes: 0, place: RACE_NAMES.length + 1, finished: false, results: [] };
            RACE_NAMES.forEach((name, i) => {
                const X = (i % 2 ? 8 : -8), Z = -16 - i * 14;
                const h = PA.groundAt(X, Z) + 60;
                const vmax = PA.RACE_OPTIMUM * (RACE_SKILL[0] + (RACE_SKILL[1] - RACE_SKILL[0]) * this.rand());
                const t = { kind: 'ally', X, Z, h, alive: true, points: 0, hp: 1, cool: 0, faction: 'ally', vH: 0 };
                this.mission.targets.push(t);
                this.rivals.push({ t, name, vmax, v: vmax * 0.8, dir: [0, 0, 1], lap: 1, next: 0, done: false, vary: 0, varyT: 0 });
            });
        }
        // Fighters in one wave: the mission's number, scaled by the setting (2 is full, 1 is half).
        // Felix (easy) has half of that again, but never fewer than one.
        waveSize() {
            const base = this.missionSpec.wave;
            if (this.settings.enemyWave === 0 || base === 0)
                return 0;
            const n = Math.max(1, Math.round(base * this.settings.enemyWave / 2));
            return this.felix ? Math.max(1, Math.floor(n / 2)) : n;
        }
        // Does this target count toward the mission? Ground: the places and vehicles. Air: an
        // enemy fighter. Ship: a ship at sea.
        countsForObjective(t) {
            if (this.objectiveKind === 'air')
                return t.faction === 'enemy';
            if (this.objectiveKind === 'ship')
                return t.kind === 'ship';
            return PA.isObjective(t);
        }
        updateWaves(dt) {
            this.waveTimer -= dt;
            if (this.waveTimer <= 0) {
                this.waveTimer = this.missionSpec.waveEvery;
                const wave = this.waveSize();
                for (let i = 0; i < wave; i++) {
                    this.mission.targets.push(PA.spawnAir(this.rand, this.plane.X, this.plane.Z, true));
                }
            }
            if (this.isTraining())
                return;
            const allies = this.mission.targets.filter(t => t.faction === 'ally' && t.alive).length;
            if (allies + this.allyTimers.length < this.settings.allies) {
                this.allyTimers.push(FRIEND_RESPAWN);
            }
            this.allyTimers = this.allyTimers.map(t => t - dt).filter(t => {
                if (t > 0)
                    return true;
                this.mission.targets.push(PA.spawnAir(this.rand, this.plane.X, this.plane.Z, false));
                return false;
            });
        }
        updateAir(dt) {
            const p = this.plane;
            for (const t of this.mission.targets) {
                if (!t.alive)
                    continue;
                t.age = (t.age || 0) + dt;
                if (t.faction === 'enemy') {
                    this.flyFighter(t, dt);
                    if (t.age > 150 || Math.hypot(t.X - p.X, t.Z - p.Z) > 3000)
                        t.alive = false;
                }
                else if (t.faction === 'ally' && t.orbit) {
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
                    if (t.faction !== 'enemy' || !t.alive || t.h === undefined)
                        continue;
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
        flyFighter(t, dt) {
            var _a, _b, _c, _d;
            const p = this.plane;
            const dx = p.X - t.X, dz = p.Z - t.Z;
            const dist = Math.hypot(dx, dz);
            t.stateT = ((_a = t.stateT) !== null && _a !== void 0 ? _a : 0) + dt;
            if (!t.state)
                t.state = 'approach';
            if (t.state === 'approach' && dist < ATTACK_RANGE) {
                t.state = 'attack';
                t.stateT = 0;
            }
            if (t.state === 'attack' && (dist < BREAK_RANGE || t.stateT > BREAK_AFTER)) {
                // Break away: the nose goes the way it came, and the fighter keeps going for a while.
                t.state = 'break';
                t.stateT = 0;
                t.vH = Math.atan2(-dx, -dz);
            }
            if (t.state === 'break' && t.stateT > BREAK_FOR) {
                t.state = 'approach';
                t.stateT = 0;
            }
            const cur = (_b = t.vH) !== null && _b !== void 0 ? _b : Math.atan2(dx, dz);
            let want = Math.atan2(dx, dz);
            let rate = FIGHTER_TURN;
            let speed = FIGHTER_SPEED * 0.85;
            if (t.state === 'attack') {
                rate = 1.6;
                speed = FIGHTER_SPEED;
            }
            if (t.state === 'break') {
                want = cur;
                rate = 0.4;
                speed = FIGHTER_SPEED;
            }
            let diff = want - cur;
            while (diff > Math.PI)
                diff -= 2 * Math.PI;
            while (diff < -Math.PI)
                diff += 2 * Math.PI;
            const turn = Math.max(-rate * dt, Math.min(rate * dt, diff));
            t.vH = cur + turn;
            t.X += Math.sin(t.vH) * speed * dt;
            t.Z += Math.cos(t.vH) * speed * dt;
            // Fighters settle toward the plane's height slowly, so a shot can be led.
            t.h = ((_c = t.h) !== null && _c !== void 0 ? _c : p.h) + (p.h + 10 - ((_d = t.h) !== null && _d !== void 0 ? _d : p.h)) * Math.min(1, dt * 0.15);
            const gun = PA.KINDS.fighter.gun;
            t.cool -= dt;
            if (t.state === 'attack' && t.cool <= 0 && dist < FIGHTER_FIRE_RANGE) {
                t.cool = gun.cool * (0.8 + this.rand() * 0.4);
                this.fireAt(t, gun, true);
            }
        }
        nearestEnemy(from, range) {
            var _a, _b;
            let best = null;
            let bestD = range;
            for (const t of this.mission.targets) {
                if (!t.alive || t.faction !== 'enemy')
                    continue;
                const d = Math.hypot(t.X - from.X, t.Z - from.Z, ((_a = t.h) !== null && _a !== void 0 ? _a : 0) - ((_b = from.h) !== null && _b !== void 0 ? _b : 0));
                if (d < bestD) {
                    best = t;
                    bestD = d;
                }
            }
            return best;
        }
        // An ally's bullet toward an enemy fighter, led to where the fighter will be.
        friendlyShot(from, foe) {
            var _a, _b, _c;
            const sp = 260;
            const vf = this.targetVelocity(foe);
            const fromH = (_a = from.h) !== null && _a !== void 0 ? _a : 90;
            let tt = Math.hypot(foe.X - from.X, ((_b = foe.h) !== null && _b !== void 0 ? _b : 0) - fromH, foe.Z - from.Z) / sp;
            let dir = [0, 0, 1];
            for (let it = 0; it < 4; it++) {
                const rx = foe.X + vf[0] * tt - from.X;
                const ry = ((_c = foe.h) !== null && _c !== void 0 ? _c : 0) + vf[1] * tt - fromH + 0.5 * PA.GRAVITY * tt * tt;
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
        spawnBase(z) {
            const X = (this.rand() - 0.5) * 600;
            const m = this.mission.targets;
            this.bases.push({ X: X + 22, Z: z - 2 });
            if (this.bases.length > 8)
                this.bases.shift();
            m.push(PA.target('city', X, z, this.rand), PA.target('city', X + 10, z + 7, this.rand), PA.target('city', X - 9, z + 10, this.rand));
            m.push(PA.target('sam', X + 14, z - 6, this.rand), PA.target('flak', X - 14, z - 8, this.rand), PA.target('flak', X + 6, z + 16, this.rand));
            for (let i = 0; i < 2; i++) {
                m.push({
                    kind: 'ally', X: X + 450, Z: z, h: 90, alive: true, points: PA.KINDS.ally.points, hp: 1, cool: 0,
                    faction: 'ally', orbit: { cx: X, cz: z, r: 450, ang: i * Math.PI, w: 0.12 }, age: 0,
                });
            }
        }
        // A homing missile from a fighter, or from a SAM site on the ground (it climbs out of the launcher).
        launchEnemyMissile(t) {
            var _a;
            const p = this.plane;
            const fromH = (_a = t.h) !== null && _a !== void 0 ? _a : PA.altOf(t) + 4;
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
        flash(X, h, Z, color) {
            this.puffs.push({ X, Z, h, vX: 0, vY: 1, vZ: 0, life: 0.18, max: 0.18, color, size: 3, kind: 'spark' });
            this.puffs.push({ X, Z, h: h + 0.5, vX: 0, vY: 2, vZ: 0, life: 0.9, max: 0.9, color: '#cfcac0', size: 2.5, kind: 'smoke' });
        }
        // A shot at the plane from a gun on the ground, a ship or a fighter, led to where the plane is going.
        // A machine gun scatters (spread), so most of its rounds miss.
        fireAt(t, gun, warn) {
            var _a;
            const p = this.plane;
            const gy = (_a = t.h) !== null && _a !== void 0 ? _a : PA.altOf(t) + 2;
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
                vY: (aimY - gy) / T + 0.5 * PA.GRAVITY * T,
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
        candidate() {
            const p = this.plane;
            const sinY = Math.sin(p.yaw), cosY = Math.cos(p.yaw);
            let best = null;
            let bestD = MISSILE_RANGE;
            for (const t of this.mission.targets) {
                if (!t.alive || !PA.isHostile(t))
                    continue;
                const dx = t.X - p.X, dz = t.Z - p.Z;
                const d = Math.hypot(dx, dz);
                if (d > bestD || d < 1)
                    continue;
                const ahead = (dx * sinY + dz * cosY) / d;
                const side = Math.acos(Math.max(-1, Math.min(1, ahead)));
                if (ahead > 0 && side < MISSILE_CONE) {
                    best = t;
                    bestD = d;
                }
            }
            return best;
        }
        updateLock(dt) {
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
        fireMissile(target) {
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
        updateMissiles(dt) {
            const keep = [];
            for (const m of this.missiles) {
                if (m.enemy) {
                    keep.push(m);
                    continue;
                }
                m.life -= dt;
                const target = m.target;
                if (target && target.alive) {
                    const tg = PA.altOf(target) + 1;
                    const dx = target.X - m.X, dy = tg - m.h, dz = target.Z - m.Z;
                    this.steer(m, dx, dy, dz, MISSILE_SPEED, MISSILE_TURN, dt);
                }
                m.X += m.vX * dt;
                m.Z += m.vZ * dt;
                m.h += m.vY * dt;
                this.trail(m.X, m.h, m.Z);
                if (target && target.alive) {
                    const info = PA.KINDS[target.kind];
                    const tg = PA.altOf(target);
                    const dx = m.X - target.X, dz = m.Z - target.Z;
                    if (dx * dx + dz * dz < info.r * info.r * 2.2 && m.h <= tg + info.height + 2 && m.h >= tg - 1) {
                        this.hitTarget(target, 2, tg);
                        continue;
                    }
                }
                if (m.life <= 0 || m.h <= PA.groundAt(m.X, m.Z)) {
                    if (m.h <= PA.groundAt(m.X, m.Z))
                        this.explode(m.X, m.h, m.Z, 8);
                    continue;
                }
                keep.push(m);
            }
            this.missiles = keep;
        }
        // Turns a missile's velocity toward (dx, dy, dz) at most at the turn rate.
        steer(m, dx, dy, dz, speed, turn, dt) {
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
        updateEnemyMissiles(dt) {
            const p = this.plane;
            const keep = [];
            for (const m of this.missiles) {
                if (!m.enemy) {
                    keep.push(m);
                    continue;
                }
                m.life -= dt;
                let aimX = p.X, aimY = p.h, aimZ = p.Z;
                if (!m.broken) {
                    let best = null;
                    let bestD = Math.hypot(m.X - p.X, m.h - p.h, m.Z - p.Z);
                    for (const d of this.decoys) {
                        const dd = Math.hypot(m.X - d.X, m.h - d.h, m.Z - d.Z);
                        if (dd < bestD && dd < CHAFF_DECOY_RANGE * 2) {
                            best = d;
                            bestD = dd;
                        }
                    }
                    if (best) {
                        aimX = best.X;
                        aimY = best.h;
                        aimZ = best.Z;
                    }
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
                if (m.life <= 0 || m.h <= PA.groundAt(m.X, m.Z)) {
                    if (m.h <= PA.groundAt(m.X, m.Z))
                        this.explode(m.X, m.h, m.Z, 8);
                    continue;
                }
                keep.push(m);
            }
            this.missiles = keep;
        }
        updateDecoys(dt) {
            for (const d of this.decoys) {
                d.life -= dt;
                d.X += d.vX * dt;
                d.Z += d.vZ * dt;
                d.h += d.vY * dt;
                if (this.rand() < 0.3)
                    this.puffs.push(sparkle(this.rand, d.X, d.h, d.Z));
            }
            this.decoys = this.decoys.filter(d => d.life > 0 && d.h > PA.groundAt(d.X, d.Z));
        }
        // The tag: an enemy missile is after the plane. The beep speeds up as it closes; a hard turn breaks it.
        updateTag(dt) {
            const p = this.plane;
            let nearest = Infinity;
            let active = false;
            for (const m of this.missiles) {
                if (!m.enemy || m.broken)
                    continue;
                active = true;
                nearest = Math.min(nearest, Math.hypot(m.X - p.X, m.h - p.h, m.Z - p.Z));
            }
            // A hard turn is the stick well over, or a real pull in a steep bank.
            const hard = Math.abs(this.axes.yaw) > BREAK_TURN || (p.load > BREAK_LOAD && Math.abs(Math.sin(p.bank)) > 0.6);
            if (active && hard) {
                this.breakTimer += dt;
                if (this.breakTimer > BREAK_TIME) {
                    for (const m of this.missiles)
                        if (m.enemy)
                            m.broken = true;
                    this.breakTimer = 0;
                    this.onSound('chime');
                }
            }
            else {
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
            }
            else {
                this.beepTimer = 0;
            }
        }
        // The red arrow points at the launcher of the nearest missile on the plane, half a second late:
        // the bearing is recorded each frame and the one from TAG_ARROW_DELAY ago is shown.
        updateTagArrow() {
            const p = this.plane;
            let src = null;
            let best = Infinity;
            for (const m of this.missiles) {
                if (!m.enemy || m.broken || !m.src)
                    continue;
                const d = Math.hypot(m.X - p.X, m.h - p.h, m.Z - p.Z);
                if (d < best) {
                    best = d;
                    src = m.src;
                }
            }
            this.tagSource = src;
            if (!src) {
                this.tagHistory = [];
                this.tagArrow = null;
                return;
            }
            let b = Math.atan2(src.X - p.X, src.Z - p.Z) - p.yaw;
            while (b > Math.PI)
                b -= 2 * Math.PI;
            while (b < -Math.PI)
                b += 2 * Math.PI;
            this.tagHistory.push({ t: this.time, b, d: Math.hypot(src.X - p.X, src.Z - p.Z) });
            while (this.tagHistory.length > 1 && this.tagHistory[1].t <= this.time - TAG_ARROW_DELAY)
                this.tagHistory.shift();
            const old = this.tagHistory[0];
            this.tagArrow = old.b;
            this.tagSrcDist = old.d;
        }
        // Where a target is moving to, per second (vehicles on the road, fighters, allies on their orbit).
        targetVelocity(t) {
            var _a, _b;
            if (t.faction === 'enemy' && t.vH !== undefined) {
                // A fighter also climbs or sinks toward the plane's height (see flyFighter).
                const climb = (this.plane.h + 10 - ((_a = t.h) !== null && _a !== void 0 ? _a : 0)) * 0.15;
                return [Math.sin(t.vH) * FIGHTER_SPEED, climb, Math.cos(t.vH) * FIGHTER_SPEED];
            }
            if (t.faction === 'ally' && t.orbit) {
                const o = t.orbit;
                return [-Math.sin(o.ang) * o.r * o.w, 0, Math.cos(o.ang) * o.r * o.w];
            }
            return [0, 0, (_b = t.vZ) !== null && _b !== void 0 ? _b : 0];
        }
        // The direction to fire so the bullet reaches where the target WILL be. The bullet starts
        // with the plane's own speed, and it falls under gravity, so both are allowed for.
        leadDir(t) {
            const p = this.plane;
            const sinY = Math.sin(p.yaw), cosY = Math.cos(p.yaw);
            const vp = [p.vx * sinY, p.vy, p.vx * cosY];
            const vt = this.targetVelocity(t);
            const aimH = PA.altOf(t) + (t.h === undefined ? 1 : 0);
            let tt = Math.hypot(t.X - p.X, aimH - p.h, t.Z - p.Z) / SHOT_SPEED;
            let dir = [0, 0, 1];
            for (let it = 0; it < 5; it++) {
                // Where the target is at time tt, lifted by the drop the bullet will have fallen.
                const tx = t.X + vt[0] * tt;
                const ty = aimH + vt[1] * tt + 0.5 * PA.GRAVITY * tt * tt;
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
        computeAim() {
            const p = this.plane;
            const sinY = Math.sin(p.yaw), cosY = Math.cos(p.yaw);
            let airborne = false;
            let best = null;
            let bestD = GROUND_RANGE;
            for (const t of this.mission.targets) {
                if (!t.alive || !PA.isHostile(t))
                    continue;
                const dx = t.X - p.X, dz = t.Z - p.Z;
                const d = Math.hypot(dx, dz);
                if (d < 1 || (dx * sinY + dz * cosY) <= 0)
                    continue;
                if (t.h !== undefined && d < AIR_RANGE)
                    airborne = true;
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
        updateGuns(dt) {
            this.fireCool -= dt;
            this.aim = this.computeAim();
            if (!this.held.fire || this.fireCool > 0 || this.ammo < 1)
                return;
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
        hitTarget(t, damage, tg) {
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
            if (this.countsForObjective(t))
                this.objectiveDone++;
            this.explode(t.X, tg + 1, t.Z, PA.KINDS[t.kind].height > 5 ? 26 : 16);
            // Ground targets leave a wreck that burns and smokes for a while.
            if (t.h === undefined && PA.KINDS[t.kind].group !== 'port') {
                this.wrecks.push({ X: t.X, Z: t.Z, size: PA.KINDS[t.kind].height > 5 ? 1.6 : 1, age: 0 });
                if (this.wrecks.length > 14)
                    this.wrecks.shift();
            }
            this.onSound('boom');
        }
        updateShots(dt) {
            const keep = [];
            for (const s of this.shots) {
                s.vY -= PA.GRAVITY * dt;
                s.X += s.vX * dt;
                s.Z += s.vZ * dt;
                s.h += s.vY * dt;
                s.life -= dt;
                const ground = PA.groundAt(s.X, s.Z);
                if (s.life <= 0 || s.h <= ground) {
                    if (s.h <= ground)
                        this.dust(s.X, ground, s.Z);
                    continue;
                }
                let hit = false;
                for (const t of this.mission.targets) {
                    if (!t.alive)
                        continue;
                    // An ally's bullet only hits enemies; the player's only hit what is hostile (never buildings or civilians).
                    if (s.friendly ? t.faction !== 'enemy' : !PA.isHostile(t))
                        continue;
                    const info = PA.KINDS[t.kind];
                    const dx = s.X - t.X, dz = s.Z - t.Z;
                    const tg = PA.altOf(t);
                    // Flying things get a few metres of vertical room: a dogfight is hard to aim exactly.
                    const slack = t.h !== undefined ? 3 : 0;
                    if (dx * dx + dz * dz < info.r * info.r && s.h >= tg - slack && s.h <= tg + info.height + slack) {
                        if (s.friendly) {
                            t.alive = false;
                            this.explode(t.X, tg + 1, t.Z, 10);
                            this.onSound('boom');
                        }
                        else {
                            this.hitTarget(t, 1, tg);
                        }
                        hit = true;
                        break;
                    }
                }
                if (!hit)
                    keep.push(s);
            }
            this.shots = keep;
        }
        updateGunners(dt) {
            // Calm missions have no guns on the ground or at sea: nothing fires at the plane.
            if (!this.missionSpec.guns)
                return;
            const p = this.plane;
            for (const t of this.mission.targets) {
                const gun = PA.KINDS[t.kind].gun;
                if (!gun || !t.alive || t.faction || t.side)
                    continue; // battle units fight on their own (updateBattles)
                t.cool -= dt;
                const dist = Math.hypot(p.X - t.X, p.Z - t.Z);
                if (t.cool > 0 || Math.hypot(dist, p.h - PA.altOf(t)) > gun.range)
                    continue;
                // A gun can only aim so high: a tank cannot hit a plane right above it.
                if (Math.atan2(p.h - PA.altOf(t), dist) > gun.elev)
                    continue;
                t.cool = gun.cool * (0.7 + this.rand() * 0.6);
                if (gun.type === 'sam') {
                    // One SAM missile in the air from a site at a time.
                    if (this.missiles.some(m => m.src === t))
                        continue;
                    this.launchEnemyMissile(t);
                }
                else {
                    this.fireAt(t, gun, false);
                }
            }
        }
        updateShells(dt) {
            var _a;
            const keep = [];
            const p = this.plane;
            for (const s of this.shells) {
                s.vY -= PA.GRAVITY * dt;
                s.X += s.vX * dt;
                s.Z += s.vZ * dt;
                s.h += s.vY * dt;
                s.life -= dt;
                if (s.life <= 0 || s.h <= PA.groundAt(s.X, s.Z))
                    continue;
                const dx = s.X - p.X, dz = s.Z - p.Z, dh = s.h - p.h;
                const d = Math.hypot(dx, dz, dh);
                if (s.warn && d < SHELL_WARN_RANGE && !this.warned) {
                    this.warned = true;
                    this.onSound('warn');
                }
                const r = (_a = s.r) !== null && _a !== void 0 ? _a : 3;
                if (d < r) {
                    this.takeHit(s.dmg);
                    if (s.flak)
                        this.flakBurst(s, d);
                    else
                        this.explode(s.X, s.h, s.Z, 6);
                    this.onSound('thud');
                    continue;
                }
                keep.push(s);
            }
            this.shells = keep;
            if (!this.shells.some(s => s.warn))
                this.warned = false;
        }
        // A flak round bursts by its fuse: a dark cloud where it goes off. The closer the burst,
        // the more the smoke hides the view, and the more the screen jolts.
        flakBurst(s, d) {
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
        keepTargets() {
            var _a, _b;
            const m = this.mission;
            m.targets = m.targets.filter(t => (t.alive || t.Z > this.plane.Z - 150) && !(t.faction === 'enemy' && !t.alive));
            for (const t of m.targets) {
                if (t.vZ !== undefined && t.alive) {
                    t.Z += t.vZ * (1 / 30);
                    t.X = PA.roadX(t.Z) + ((_a = t.roadOff) !== null && _a !== void 0 ? _a : 0); // a vehicle follows the bends of the road
                }
            }
            const left = m.targets.filter(t => t.alive && t.faction === undefined).length;
            // The countryside comes up ahead of the plane; a city base or island battle is fixed, not spawned.
            const theatre = (_b = this.missionSpec.theatre) !== null && _b !== void 0 ? _b : 'country';
            const ground = this.settings.mode !== 'jet' || theatre === 'country' || theatre === 'free';
            if (ground && left < KEEP_AHEAD) {
                m.targets.push(...PA.spawnTargets(this.rand, this.plane.Z + 420, 6, this.missionSpec.guns));
            }
            // Bases come up ahead of the plane, one every BASE_SPACING metres of route.
            while (ground && this.missionSpec.guns && this.plane.Z + 900 > this.nextBaseZ) {
                this.spawnBase(this.nextBaseZ);
                this.nextBaseZ += BASE_SPACING;
            }
        }
        checkRings() {
            for (const ring of this.mission.hoops) {
                if (ring.passed)
                    continue;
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
        explode(X, h, Z, n) {
            // In wind or a dust storm the blast throws up dust, which the wind carries off.
            if (PA.WEATHER[this.weather].dust || this.weather === 'windy') {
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
            if (this.puffs.length > 700)
                this.puffs.splice(0, this.puffs.length - 700);
        }
        // A thin smoke trail behind a missile.
        trail(X, h, Z) {
            this.puffs.push({
                X, h, Z, vX: 0, vY: 0.6, vZ: 0, life: 1.1, max: 1.1, color: '#cccccc', size: 0.9, kind: 'smoke',
            });
        }
        dust(X, h, Z) {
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
        burnWrecks(dt) {
            const p = this.plane;
            for (const w of this.wrecks) {
                w.age += dt;
                if (w.age > WRECK_LIFE || this.puffs.length > 640)
                    continue;
                if (Math.hypot(w.X - p.X, w.Z - p.Z) > 1600)
                    continue;
                const left = 1 - w.age / WRECK_LIFE;
                if (this.rand() < dt * 7 * left) {
                    const g = 0.16 + this.rand() * 0.1;
                    const shade = Math.round(g * 255).toString(16).padStart(2, '0');
                    this.puffs.push({
                        X: w.X + (this.rand() - 0.5) * 3, Z: w.Z + (this.rand() - 0.5) * 3, h: PA.groundAt(w.X, w.Z) + 1.5,
                        vX: this.wind[0] * 0.5, vY: 3 + this.rand() * 2, vZ: this.wind[1] * 0.5,
                        life: 5, max: 5, color: '#' + shade + shade + shade, size: (2.2 + this.rand()) * w.size, kind: 'smoke',
                    });
                }
                if (w.age < WRECK_LIFE * 0.45 && this.rand() < dt * 9) {
                    this.puffs.push({
                        X: w.X + (this.rand() - 0.5) * 3 * w.size, Z: w.Z + (this.rand() - 0.5) * 3 * w.size, h: PA.groundAt(w.X, w.Z) + 0.8,
                        vX: 0, vY: 2.5 + this.rand() * 2, vZ: 0,
                        life: 0.6, max: 0.6, color: this.rand() < 0.5 ? '#ffb347' : '#ff7a3c', size: 1.2 * w.size, kind: 'fire',
                    });
                }
            }
            this.wrecks = this.wrecks.filter(w => w.age < WRECK_LIFE + 20);
        }
        updatePuffs(dt) {
            for (const p of this.puffs) {
                if (p.kind === 'smoke') {
                    p.vY += 1.5 * dt;
                    const drag = Math.max(0, 1 - 1.5 * dt);
                    p.vX = this.wind[0] + (p.vX - this.wind[0]) * drag;
                    p.vZ = this.wind[1] + (p.vZ - this.wind[1]) * drag;
                }
                else if (p.kind === 'fire') {
                    const drag = Math.max(0, 1 - 3 * dt);
                    p.vX *= drag;
                    p.vZ *= drag;
                    p.vY *= drag;
                }
                else {
                    p.vY -= PA.GRAVITY * 0.5 * dt;
                }
                p.X += p.vX * dt;
                p.Z += p.vZ * dt;
                p.h += p.vY * dt;
                p.life -= dt;
            }
            this.puffs = this.puffs.filter(p => p.life > 0);
        }
    }
    PA.Game = Game;
    function sparkle(rand, X, h, Z) {
        return {
            X, h, Z,
            vX: (rand() - 0.5) * 14, vY: 2 + rand() * 6, vZ: (rand() - 0.5) * 14,
            life: 0.9, max: 0.9, color: '#fff1b8', size: 0.8, kind: 'spark',
        };
    }
    function clamp(v) {
        return Math.max(-1, Math.min(1, v));
    }
})(PA || (PA = {}));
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
var PA;
(function (PA) {
    const FOCAL = 240; // pixels: how big a metre looks at distance one
    const CAM_BACK = 26; // metres behind the plane
    const CAM_UP = 8; // metres above the plane
    const TILT = 0.2; // radians the camera looks down
    const ROLL_FOLLOW = 0.4; // the camera follows this share of the bank; the plane shows the rest
    const PLANE_SCREEN_Y = 0.72;
    const FOG = 1150; // metres: how quickly distance fades into the haze
    const OBJECT_SCALE = 1.5; // models are drawn half again larger than life, so they read well
    const FAR_LOD = 450; // beyond this the ground is painted every other pixel
    const DETAIL_NEAR = 260; // fine ground detail fades out by this distance
    const LANE_Z0 = 150, LANE_X0 = 60; // where the country lanes cross the origin
    const TREE_RANGE = 11; // forest squares drawn each way (40 m squares)
    // The light this frame, set by setLight(): the sun (its direction and colour), the sky palette,
    // and the object shadows' stretch: metres along the ground per metre of height, away from the sun.
    let L = PA.lightAt(PA.START_HOUR);
    let SHADOW_X = 0, SHADOW_Z = 0;
    let shadowsOn = true;
    let tintTint = [1, 1, 1];
    let WX = PA.WEATHER.clear; // this flight's weather
    let WINDV = [PA.WIND.X, PA.WIND.Z]; // this map's wind
    let tintKey = '';
    let tintSet = {};
    const tintSets = new Map();
    // The model as the light makes it: slices multiplied by the tint, cached per light key.
    function litModel(name) {
        const hit = tintSet[name];
        if (hit)
            return hit;
        const base = PA.model(name);
        const full = tintTint.every(v => v >= 0.97);
        const m = full ? base : { ...base, slices: base.slices.map(cv => (cv ? tintCanvas(cv, tintTint) : null)) };
        tintSet[name] = m;
        return m;
    }
    function tintCanvas(src, tint) {
        const cv = document.createElement('canvas');
        cv.width = src.width;
        cv.height = src.height;
        const x = cv.getContext('2d');
        if (!x)
            return src;
        x.drawImage(src, 0, 0);
        x.globalCompositeOperation = 'multiply';
        x.fillStyle = 'rgb(' + Math.round(tint[0] * 255) + ',' + Math.round(tint[1] * 255) + ',' + Math.round(tint[2] * 255) + ')';
        x.fillRect(0, 0, cv.width, cv.height);
        x.globalCompositeOperation = 'destination-in'; // keep the model's own outline and transparency
        x.drawImage(src, 0, 0);
        return cv;
    }
    function setLight(g) {
        var _a;
        const base = g.light;
        WX = PA.WEATHER[g.weather];
        WINDV = g.wind;
        // Weather: a storm dims the sun and the sky light, and dust turns the haze brown.
        const storm = WX.storm, dust = WX.dust ? 0.75 : 0;
        const horizon = base.horizon.map((v, k) => v + ([205, 170, 120][k] - v) * dust);
        L = { ...base, direct: base.direct * (1 - 0.4 * storm), horizon, ambient: base.ambient.map(v => v * (1 - 0.35 * storm)) };
        // Objects take the light's tint (quantised, so the cache is reused as the sun moves).
        const tint = PA.lightTint(L);
        const key = tint.map(v => Math.round(v * 12)).join(',');
        if (key !== tintKey) {
            tintKey = key;
            tintSet = (_a = tintSets.get(key)) !== null && _a !== void 0 ? _a : {};
            if (!tintSets.has(key)) {
                if (tintSets.size >= 6)
                    tintSets.delete(tintSets.keys().next().value);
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
    // The chase camera lags the plane. Its heading, pitch and bank ease toward the plane's over a
    // fraction of a second, so a quick turn or a climb is seen a moment late. Its pitch follows only
    // part of the nose (PITCH_FOLLOW), so the camera stays biased toward the horizon: pointing straight
    // up, it turns up slowly and only part of the way; straight down, it sinks slowly.
    const CHASE_LAG = { yaw: 0.5, pitch: 0.9, bank: 0.35 }; // seconds to close most of the gap
    const PITCH_FOLLOW = 0.55; // the share of the nose's pitch the camera takes
    // Past a quarter turn the camera eases back to level, so a plane that rolls right over does not
    // take the camera with it (and there is no jump where the bank goes from +180 to -180 degrees).
    const foldBank = (b) => (Math.abs(b) <= Math.PI / 2 ? b : Math.sign(b) * (Math.PI - Math.abs(b)));
    const TRICK_SHOW = 0.3; // the share of a barrel roll's coil seen as the plane moving on the screen; the camera follows the rest
    const chase = { t: NaN, yaw: 0, pitch: 0, bank: 0 };
    function updateChase(g) {
        const p = g.plane;
        const dt = g.time - chase.t;
        chase.t = g.time;
        if (!(dt > 0 && dt < 0.5)) { // first frame, a new flight, or a jump: snap to the plane
            chase.yaw = p.yaw;
            chase.pitch = PITCH_FOLLOW * p.pitch;
            chase.bank = foldBank(p.bank);
            return;
        }
        const ease = (tau) => 1 - Math.exp(-dt / tau);
        const dyaw = Math.atan2(Math.sin(p.yaw - chase.yaw), Math.cos(p.yaw - chase.yaw));
        chase.yaw += dyaw * ease(CHASE_LAG.yaw);
        chase.pitch += (PITCH_FOLLOW * p.pitch - chase.pitch) * ease(CHASE_LAG.pitch);
        chase.bank += (foldBank(p.bank) - chase.bank) * ease(CHASE_LAG.bank);
    }
    function makeCam(g) {
        const p = g.plane;
        const drone = g.settings.mode === 'drone';
        const fpv = drone && g.settings.view === 'cockpit';
        // The jet and the paper plane's chase camera lag the plane; drones and the other views do not.
        const lagged = !drone && g.settings.view === 'chase';
        if (lagged)
            updateChase(g);
        const yawC = lagged ? chase.yaw : p.yaw;
        const bankC = lagged ? chase.bank : p.bank;
        const pitchC = lagged ? chase.pitch : 0;
        const v0 = (drone ? DRONE_VIEWS : VIEWS)[g.settings.view];
        // The FPV camera: camera and military drones hold it level on a gimbal; on the hobby and
        // racing quads it is bolted to the frame (the racer's tilted up), so it tips and rolls with it.
        const kind = drone ? p.kind : 'camera';
        const gimbal = kind === 'camera' || kind === 'military';
        const v = fpv ? { back: v0.back, up: v0.up, tilt: gimbal ? 0.1 : (kind === 'racer' ? -0.35 : -0.08) - p.pitch } : { back: v0.back, up: v0.up, tilt: v0.tilt - pitchC };
        const sinY = Math.sin(yawC), cosY = Math.cos(yawC);
        const hx = sinY, hz = cosY; // horizontal forward
        const rhx = cosY, rhz = -sinY; // horizontal right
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
    function project(c, X, h, Z) {
        const dx = X - c.px, dy = h - c.py, dz = Z - c.pz;
        const zc = dx * c.fx + dy * c.fy + dz * c.fz;
        if (zc < 1)
            return null;
        const xc = dx * c.rx + dy * c.ry + dz * c.rz;
        const yc = dx * c.ux + dy * c.uy + dz * c.uz;
        return [PA.W / 2 + (FOCAL * xc) / zc, PA.H / 2 - (FOCAL * yc) / zc, zc];
    }
    // ---- 1. Sky and ground, pixel by pixel ----------------------------------------------
    // The slow-changing fields (wild land, region, a little variation, the land's height and slope)
    // are kept on grids, so each pixel reads four stored corners instead of working them out.
    // The near grid (8 m cells, 4 km across) serves the ground close to the plane. The far grid
    // (32 m cells, 16 km across) serves the ground beyond FAR_FIELDS: the near grid cannot hold the
    // whole horizon, so far pixels evicted each other and regenerated their cells every frame.
    const FAR_FIELDS = 2000; // metres
    let simpleLook = false; // the Simple look (a setting): coarse ground, no cloud shadows
    const HAZE_END = 6000; // metres: beyond this the haze (FOG) makes the ground the horizon colour
    // Each cell keeps its fields side by side in one array of 8 numbers: the wild land, the region,
    // a little variation, the height, the slope east and north, and the cell tags. Side by side,
    // four corners read four lines of memory instead of twenty-four.
    const CELL = 8, F_WILD = 0, F_REGION = 1, F_VAR = 2, F_HILL = 3, F_SX = 4, F_SZ = 5, F_TX = 6, F_TZ = 7;
    function makeGrid(cell, n) {
        const data = new Float32Array(n * n * CELL);
        for (let k = 0; k < n * n; k++) {
            data[k * CELL + F_TX] = 2e9;
        } // no cell stored yet
        return { cell, mask: n - 1, shift: Math.round(Math.log2(n)), data };
    }
    const NEAR = makeGrid(8, 512), FAR = makeGrid(32, 512);
    // The slot for cell (ix, iz), generated if it is not stored yet. Returns the offset of its fields.
    function gridCell(G, ix, iz) {
        const k = ((ix & G.mask) + ((iz & G.mask) << G.shift)) * CELL;
        const d = G.data;
        if (d[k + F_TX] !== ix || d[k + F_TZ] !== iz) {
            d[k + F_TX] = ix;
            d[k + F_TZ] = iz;
            const X = ix * G.cell, Z = iz * G.cell;
            d[k + F_WILD] = PA.wildValue(X, Z);
            d[k + F_REGION] = PA.regionValue(X, Z);
            d[k + F_VAR] = PA.hash2(ix, iz);
            d[k + F_HILL] = PA.groundAt(X, Z);
            d[k + F_SX] = (PA.groundAt(X + 4, Z) - PA.groundAt(X - 4, Z)) / 8;
            d[k + F_SZ] = (PA.groundAt(X, Z + 4) - PA.groundAt(X, Z - 4)) / 8;
        }
        return k;
    }
    // The coast, stored every 8 m of Z.
    const cTag = new Int32Array(4096).fill(0x7fffffff);
    const cVal = new Float32Array(4096);
    function coastAt(Z) {
        const iz = Math.floor(Z / 8), f = Z / 8 - iz;
        const k0 = iz & 4095, k1 = (iz + 1) & 4095;
        if (cTag[k0] !== iz) {
            cTag[k0] = iz;
            cVal[k0] = PA.coastX(iz * 8);
        }
        if (cTag[k1] !== iz + 1) {
            cTag[k1] = iz + 1;
            cVal[k1] = PA.coastX((iz + 1) * 8);
        }
        return cVal[k0] + (cVal[k1] - cVal[k0]) * f;
    }
    // Haze by distance, worked out once (every 4 m up to 8 km).
    const FOG_LUT = (() => {
        const t = new Float32Array(2001);
        for (let i = 0; i <= 2000; i++)
            t[i] = 1 - Math.exp(-(i * 4) / FOG);
        return t;
    })();
    function fogAt(dist) {
        const i = dist * 0.25;
        return i >= 2000 ? FOG_LUT[2000] : FOG_LUT[i | 0];
    }
    function pack(r, g, b) {
        return (0xff000000 | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) | 0;
    }
    // The fields at one point, smoothly between the stored grid corners. far picks the coarse grid.
    // Kept in a typed array, so the numbers are not boxed on every pixel.
    // Order: wild, region, var, hill, slopeX, slopeZ.
    const FV = new Float64Array(6);
    function readFields(X, Z, far = false) {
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
    function mod(a, n) {
        return a - Math.floor(a / n) * n;
    }
    // The ground's colour at (X, Z), seen along the unit ray (dx, dy, dz) from distance dist.
    // The island and city theatres (and their zones in the free-for-all) paint their own ground.
    // Returns null in the countryside, where the country painter below does the work.
    function theatreGround(X, Z, t) {
        const th = PA.theatreAt(X, Z);
        if (PA.isCountryTh(th))
            return null;
        if (PA.onRunway(X, Z)) {
            if (Math.abs(X) < 0.4 && mod(Z, 16) < 8)
                return [240, 236, 224, false]; // centre line
            return [96, 100, 108, false];
        }
        if (th === 'island') {
            const h = PA.islandH(X, Z);
            if (h < 0.5) {
                // Sea: surf moving in the first 12 m off the shore only, then shallow to deep blue out to 60 m.
                const d = PA.shoreDepth(X, Z);
                if (d < 12 && Math.sin(t * 2.2 + Z * 0.08 + X * 0.05) > 0)
                    return [246, 248, 244, false];
                const deep = Math.min(1, d / 60);
                return [112 - 52 * deep, 200 - 60 * deep, 228 - 22 * deep, true];
            }
            if (h < 1.5)
                return [238, 222, 172, false]; // beach
            const m = 0.9 + 0.2 * PA.hash2(Math.floor(X / 24), Math.floor(Z / 24));
            return [120 * m, 178 * m, 90 * m, false]; // grass
        }
        if (th === 'desert') {
            // Sand, with the dune crests a shade paler and a little mottling.
            const m = 0.92 + 0.14 * PA.noise2(X / 40 + 3.1, Z / 40 - 2.2);
            const crest = Math.sin(X * 0.09 + Z * 0.035) > 0.7 ? 1.06 : 1;
            return [222 * m * crest, 186 * m * crest, 124 * m * crest, false];
        }
        if (th === 'mountain') {
            const o = PA.originOf('mountain');
            if (Math.abs(X - o.x) < 7)
                return [62, 62, 66, false]; // the valley road
            const h = PA.groundAt(X, Z);
            if (h > 230)
                return [240, 244, 248, false]; // snow on the peaks
            if (h > 140)
                return [128, 124, 120, false]; // bare rock
            const m = 0.9 + 0.2 * PA.hash2(Math.floor(X / 30), Math.floor(Z / 30));
            return [104 * m, 150 * m, 82 * m, false]; // grass and scrub
        }
        if (th === 'river') {
            if (PA.bridgeAt(X, Z))
                return mod(Z, 3) < 0.5 ? [150, 120, 88, false] : [120, 96, 70, false]; // the planks
            const d = PA.riverD(X, Z);
            if (d < PA.RIVER_HALF) {
                return [60, 118, 158, true];
            }
            if (d < PA.RIVER_HALF + 14)
                return [196, 176, 128, false]; // the sand of the bank
            const m = 0.85 + 0.3 * PA.hash2(Math.floor(X / 12), Math.floor(Z / 12));
            return [46 * m, 104 * m, 56 * m, false]; // jungle
        }
        if (th === 'harbour') {
            const o = PA.originOf('harbour');
            const u = X - o.x, v = Z - o.z, q = PA.quayU(v);
            if (u > q) {
                // The harbour's sea, shallow by the quay and deep out.
                const deep = Math.min(1, (u - q) / 90);
                if (u - q < 6 && Math.sin(t * 2.2 + v * 0.08) > -0.2)
                    return [246, 248, 246, false];
                return [112 - 40 * deep, 196 - 50 * deep, 226 - 20 * deep, true];
            }
            if (u > q - 40)
                return mod(v, 12) < 1 ? [120, 118, 114, false] : [176, 172, 164, false]; // the quay, with joints
            const m = 0.9 + 0.2 * PA.hash2(Math.floor(X / 24), Math.floor(Z / 24));
            return [120 * m, 170 * m, 96 * m, false];
        }
        // City: streets every 120 m from its origin, the trench band, and blocks of parks and paving.
        const o = PA.THEATRE.active === 'free' ? PA.CITY_FREE : PA.CITY_ORIGIN;
        const u = X - o.x, v = Z - o.z;
        if (Math.abs(v - PA.TRENCH_DZ) < 6 && Math.abs(u) < PA.TRENCH_HALF) {
            return mod(u, 8) < 4 ? [206, 186, 140, false] : [120, 104, 84, false]; // sandbags and the trench floor
        }
        if (mod(u, 120) < 9 || mod(v, 120) < 9)
            return [150, 150, 156, false]; // streets
        if (PA.hash2(Math.floor(u / 120), Math.floor(v / 120)) < 0.22)
            return [120, 170, 96, false]; // a park
        return [196, 192, 184, false]; // paving
    }
    function groundColor(X, Z, dist, dx, dy, dz, t) {
        const fog = fogAt(dist);
        if (fog > 0.985)
            return pack(L.horizon[0], L.horizon[1], L.horizon[2]);
        readFields(X, Z, dist > FAR_FIELDS || simpleLook);
        const fWild = FV[0], fRegion = FV[1], fVar = FV[2], fHill = FV[3], fSlopeX = FV[4], fSlopeZ = FV[5];
        const near = Math.max(0, 1 - dist / DETAIL_NEAR);
        let r = 0, g = 0, b = 0;
        let water = false;
        const coast = coastAt(Z);
        const seaD = X - coast;
        const tg = theatreGround(X, Z, t);
        if (tg) {
            r = tg[0];
            g = tg[1];
            b = tg[2];
            water = tg[3];
        }
        else if (seaD > -24) {
            // The coast: a sand beach, then surf, shallows and the deep sea.
            if (seaD < 0) {
                r = 238;
                g = 222;
                b = 172;
            }
            else {
                water = true;
                const deep = Math.min(1, seaD / 90);
                r = 112 - 62 * deep;
                g = 200 - 62 * deep;
                b = 228 - 22 * deep;
                if (seaD < 5 && Math.sin(t * 2.2 + Z * 0.08 + seaD * 0.9) > -0.2) {
                    r = 248;
                    g = 250;
                    b = 246;
                    water = false;
                }
            }
        }
        else {
            const halfW = PA.roadHalf(Z);
            const lakeHere = fWild > PA.LAKE_LEVEL && fHill < 0.05; // lakes lie on the low ground only
            const roadD = Math.abs(X - PA.roadX(Z)), railD = Math.abs(X - PA.RAIL_X);
            // Country lanes: a loose grid, east-west every 430 m and north-south every 510 m, in farm and open land.
            const laneZ = Math.abs(mod(Z - LANE_Z0 + 215, 430) - 215), laneX = Math.abs(mod(X - LANE_X0 + 255, 510) - 255);
            const laneD = Math.min(laneZ, laneX);
            if (roadD < halfW + 1.6) {
                if (roadD > halfW) {
                    r = 196;
                    g = 184;
                    b = 160;
                }
                else if (lakeHere) {
                    // A bridge: a plank deck over the water, with a rail on each side.
                    r = 170;
                    g = 150;
                    b = 122;
                    if (roadD > halfW - 1.1) {
                        r = 96;
                        g = 90;
                        b = 84;
                    }
                    if (mod(Z, 3) < 0.4) {
                        r *= 0.92;
                        g *= 0.92;
                        b *= 0.92;
                    }
                }
                else {
                    r = 116;
                    g = 121;
                    b = 130;
                    if (roadD > halfW - 1.2 && roadD < halfW - 0.6) {
                        r = 236;
                        g = 236;
                        b = 230;
                    }
                    if (roadD < 0.35 && mod(Z, 16) < 8) {
                        r = 244;
                        g = 214;
                        b = 112;
                    }
                }
            }
            else if (railD < 2.4) {
                r = 172;
                g = 162;
                b = 146;
                if (laneZ < 2.8) {
                    // A level crossing: the lane runs over the line on white and grey planks.
                    r = 226;
                    g = 224;
                    b = 218;
                    if (mod(X, 1.1) < 0.5) {
                        r = 128;
                        g = 124;
                        b = 120;
                    }
                }
                else {
                    if (railD < 1.8 && mod(Z, 1.5) < 0.55) {
                        r = 118;
                        g = 90;
                        b = 68;
                    }
                    if (railD > 0.62 && railD < 0.86) {
                        r = 88;
                        g = 94;
                        b = 100;
                    }
                }
            }
            else if (railD < 3.8) {
                // Ballast: the gravel either side of the track, speckled.
                const stone = PA.hash2(Math.floor(X * 3), Math.floor(Z * 3));
                r = 188 - 14 * stone;
                g = 178 - 14 * stone;
                b = 162 - 12 * stone;
            }
            else if (laneD < 3.6 && fRegion < 0.66 && fWild < PA.FOREST_LEVEL) {
                if (laneD < 2.8) {
                    // The lane: warm grey tarmac, a pale edge line each side.
                    r = 206;
                    g = 196;
                    b = 176;
                    if (laneD > 1.9) {
                        r = 238;
                        g = 232;
                        b = 216;
                    }
                }
                else {
                    r = 150;
                    g = 196;
                    b = 112; // the verge
                }
            }
            else if (fRegion < 0.42 && fWild < PA.FOREST_LEVEL && PA.pondAt(X, Z) > 0) {
                // A pond in the fields: water with a sandy rim.
                if (PA.pondAt(X, Z) === 2) {
                    r = 236;
                    g = 220;
                    b = 168;
                }
                else {
                    water = true;
                    r = 116;
                    g = 196;
                    b = 220;
                }
            }
            else if (lakeHere && roadD > 30 && railD > 20) {
                water = true;
                const deep = Math.min(1, (fWild - PA.LAKE_LEVEL) / 0.06);
                r = 104 - 40 * deep;
                g = 196 - 50 * deep;
                b = 222 - 10 * deep;
                if (fWild < PA.LAKE_LEVEL + 0.006 && Math.sin(t * 2 + X * 0.21 + Z * 0.17) > 0) {
                    r = 246;
                    g = 249;
                    b = 244;
                    water = false;
                }
            }
            else if (fWild > PA.LAKE_LEVEL - 0.018 && roadD > 30 && railD > 20) {
                r = 236;
                g = 220;
                b = 168; // lake shore sand
            }
            else if (fWild > PA.FOREST_LEVEL && roadD > 16 && railD > 10) {
                // Forest floor: deep green, mottled.
                const m = 0.88 + 0.24 * fVar;
                r = 112 * m;
                g = 170 * m;
                b = 92 * m;
            }
            else if (fRegion < 0.42) {
                // Farm fields: plots on a tilted grid, each its own crop and its own shade, sown in rows,
                // with hedges between them. The plots are smaller than a field, so the land reads as farmland.
                const pu = (X * 0.94 + Z * 0.34) / 36, pv = (Z * 0.94 - X * 0.34) / 26;
                const iu = Math.floor(pu), iv = Math.floor(pv);
                const fu = pu - iu, fv = pv - iv;
                const plot = PA.hash2(iu + 977, iv - 311);
                const shade = 0.9 + 0.2 * PA.hash2(iu - 53, iv + 211); // each plot a little lighter or darker
                if (plot < 0.2) {
                    r = 236;
                    g = 208;
                    b = 118;
                } // wheat
                else if (plot < 0.34) {
                    r = 150;
                    g = 206;
                    b = 104;
                } // green crop
                else if (plot < 0.44) {
                    r = 182;
                    g = 134;
                    b = 92;
                } // ploughed earth
                else if (plot < 0.54) {
                    r = 206;
                    g = 178;
                    b = 120;
                } // stubble
                else if (plot < 0.64) {
                    r = 120;
                    g = 158;
                    b = 74;
                } // maize
                else if (plot < 0.74) {
                    r = 170;
                    g = 216;
                    b = 128;
                } // meadow
                else if (plot < 0.82) {
                    r = 246;
                    g = 226;
                    b = 80;
                } // rapeseed
                else if (plot < 0.9) {
                    r = 244;
                    g = 214;
                    b = 86;
                } // sunflowers
                else {
                    r = 186;
                    g = 166;
                    b = 222;
                } // lavender
                r *= shade;
                g *= shade;
                b *= shade;
                if (near > 0 && mod(fu * 22, 1) < 0.45) {
                    r *= 0.9;
                    g *= 0.9;
                    b *= 0.9;
                } // the rows
                if (fu < 0.03 || fv < 0.045) {
                    r = 92;
                    g = 150;
                    b = 84;
                } // hedges
                const far = Math.min(1, Math.max(0, (dist - 380) / 320)); // far away: an even field colour
                r += (186 - r) * far;
                g += (196 - g) * far;
                b += (120 - b) * far;
            }
            else if (fRegion > 0.66) {
                // Town: streets every 36 m, pavements, and lots of paving, gardens or car parks.
                const lx = mod(X, 36), lz = mod(Z, 36);
                if (lx < 5 || lz < 5) {
                    r = 128;
                    g = 132;
                    b = 140;
                    if ((lx < 5 && Math.abs(lx - 2.5) < 0.25 && mod(Z, 8) < 4) || (lz < 5 && Math.abs(lz - 2.5) < 0.25 && mod(X, 8) < 4)) {
                        r = 236;
                        g = 236;
                        b = 228;
                    }
                }
                else if (lx < 6.4 || lz < 6.4) {
                    r = 210;
                    g = 204;
                    b = 194;
                }
                else {
                    const lot = PA.hash2(Math.floor(X / 36) + 401, Math.floor(Z / 36) - 77);
                    if (lot < 0.45) {
                        r = 214;
                        g = 206;
                        b = 192;
                    }
                    else if (lot < 0.8) {
                        r = 150;
                        g = 202;
                        b = 118;
                    }
                    else {
                        r = 172;
                        g = 172;
                        b = 178;
                    }
                }
                const far = Math.min(1, Math.max(0, (dist - 380) / 320));
                r += (180 - r) * far;
                g += (180 - g) * far;
                b += (172 - b) * far;
            }
            else {
                // Open grass, gently varied.
                const m = 0.9 + 0.2 * fVar;
                r = 150 * m;
                g = 206 * m;
                b = 112 * m;
            }
            // High ground: rock on the upper slopes and on steep flanks, snow on the peaks.
            if (!water && fHill > 60) {
                const grad = Math.sqrt(fSlopeX * fSlopeX + fSlopeZ * fSlopeZ);
                const rockT = Math.min(1, Math.max(0, Math.max((fHill - 80) / 70, (grad - 0.3) / 0.25)));
                const snowT = Math.min(1, Math.max(0, (fHill - 190) / 40));
                const grit = 0.92 + 0.16 * PA.hash2(Math.floor(X * 0.5), Math.floor(Z * 0.5));
                const rr = 124 * grit, rg = 116 * grit, rb = 108 * grit;
                r += (rr - r) * rockT;
                g += (rg - g) * rockT;
                b += (rb - b) * rockT;
                r += (244 - r) * snowT;
                g += (246 - g) * snowT;
                b += (250 - b) * snowT;
            }
            // Fine speckle near the camera (grass blades, gravel, crops).
            if (near > 0 && !water) {
                const s = (PA.hash2(Math.floor(X * 0.8), Math.floor(Z * 0.8)) - 0.5) * 0.14 * near;
                r *= 1 + s;
                g *= 1 + s;
                b *= 1 + s;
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
            r *= k;
            g *= k;
            b *= k;
            const q = 1 + dy, q2 = q * q, fres = q2 * q2 * q;
            // The sky the water mirrors: the horizon low down, blending to the zenith as the ray steepens.
            const up = Math.min(1, Math.max(0, -dy / 0.55)), upS = up * up * (3 - 2 * up), f = fres * 0.7;
            const sr = L.horizon[0] + (L.zenith[0] - L.horizon[0]) * upS, sg = L.horizon[1] + (L.zenith[1] - L.horizon[1]) * upS, sb = L.horizon[2] + (L.zenith[2] - L.horizon[2]) * upS;
            r += (sr - r) * f;
            g += (sg - g) * f;
            b += (sb - b) * f;
            const refl = dx * L.sun[0] + dy * L.sun[1] + dz * L.sun[2];
            if (refl > 0.94) {
                const u = (refl - 0.94) / 0.06, u2 = u * u;
                const glint = u2 * u2 * u2 * (0.5 + 0.5 * Math.sin(X * 1.7 + Z * 1.3 + t * 6));
                r += 255 * glint;
                g += 245 * glint;
                b += 220 * glint;
            }
        }
        // High ground stays clearer: the peaks do not fade into the haze as fast as the lowland does.
        const clear = 1 - 0.7 * Math.min(1, Math.max(0, (fHill - 90) / 120));
        const fogH = fog * clear;
        r += (L.horizon[0] - r) * fogH;
        g += (L.horizon[1] - g) * fogH;
        b += (L.horizon[2] - b) * fogH;
        return pack(Math.min(255, r), Math.min(255, g), Math.min(255, b));
    }
    // The sky along the unit ray: a gradient, a glow round the sun, the sun itself, far mountains.
    function skyColor(dx, dy, dz) {
        const k = Math.min(1, Math.max(0, dy / 0.55));
        const s = k * k * (3 - 2 * k);
        let r = L.horizon[0] + (L.zenith[0] - L.horizon[0]) * s;
        let g = L.horizon[1] + (L.zenith[1] - L.horizon[1]) * s;
        let b = L.horizon[2] + (L.zenith[2] - L.horizon[2]) * s;
        const sun = dx * L.sun[0] + dy * L.sun[1] + dz * L.sun[2];
        if (sun > 0.3) {
            const s2 = sun * sun, s6 = s2 * s2 * s2, s12 = s6 * s6, s48 = s12 * s12 * s12 * s12;
            const wide = s6 * 0.22, glow = s48 * 0.55;
            r += (255 - r) * (wide + glow);
            g += (236 - g) * (wide + glow);
            b += (196 - b) * (wide + glow) * 0.7;
            if (sun > 0.9993) {
                r = 255;
                g = 252;
                b = 236;
            }
        }
        if (dy < 0.08) {
            // Mountain ridges far away on the horizon: a pale far ridge, a bluer near one.
            const az = Math.atan2(dx, dz);
            const far = 0.032 + 0.014 * Math.sin(3 * az + 1.3) + 0.01 * Math.sin(7 * az + 0.4) + 0.005 * Math.sin(17 * az + 2);
            const nearR = 0.016 + 0.01 * Math.sin(5 * az + 2.2) + 0.007 * Math.sin(11 * az + 1) + 0.003 * Math.sin(29 * az);
            if (dy < nearR) {
                r = 150;
                g = 172;
                b = 186;
            }
            else if (dy < far) {
                if (dy > far - 0.006) {
                    r = 232;
                    g = 238;
                    b = 244;
                } // snow on the peaks
                else {
                    r = 182;
                    g = 198;
                    b = 214;
                }
            }
            else {
                return pack(r, g, b);
            }
            const hz = 0.45;
            r += (L.horizon[0] - r) * hz;
            g += (L.horizon[1] - g) * hz;
            b += (L.horizon[2] - b) * hz;
        }
        return pack(r, g, b);
    }
    let bg = null;
    let bg32 = new Uint32Array(0);
    let bgCv = null; // the background at its paint scale
    let bgCtx = null;
    let halfGround = false; // set when a device is too slow: the ground is painted every other column
    // The horizon: for each bearing, the highest land (as an angle above the eye) and where it is.
    // Sky rays that pass under it are land, so a range beyond the ground rays still shows.
    const HB = 360;
    const horizAng = new Float32Array(HB), horizD = new Float32Array(HB);
    let horizX = NaN, horizZ = NaN, horizY = NaN, horizT = -1e9;
    function updateHorizon(c, t) {
        if (Math.abs(c.px - horizX) < 40 && Math.abs(c.pz - horizZ) < 40 && Math.abs(c.py - horizY) < 20 && t - horizT < 0.8)
            return;
        horizX = c.px;
        horizZ = c.pz;
        horizY = c.py;
        horizT = t;
        for (let b = 0; b < HB; b++) {
            const az = (b + 0.5) / HB * Math.PI * 2;
            const sx = Math.sin(az), sz = Math.cos(az);
            let best = -10, bd = 0;
            for (let k = 0; k < 40; k++) {
                const d = 150 * Math.pow(90, k / 39); // 150 m out to about 13 km, spaced by ratio
                const ang = Math.atan2(PA.groundAt(c.px + sx * d, c.pz + sz * d) - c.py, d);
                if (ang > best) {
                    best = ang;
                    bd = d;
                }
            }
            horizAng[b] = best;
            horizD[b] = bd;
        }
    }
    function paintBackground(ctx, g, c) {
        // The background is painted per device pixel: WD × HD of them, each a ray through the
        // camera. F is the focal length in device pixels.
        // Graphics level (1 bare minimum … 5 high-end) sets the paint scale PR: 0.5, 1 or RES (2), scaled up on the way out.
        // Level 1 is also flat: coarse ground and no cloud shadows.
        const level = Math.min(5, Math.max(1, Math.round(g.settings.graphics || 3)));
        simpleLook = level === 1;
        const PR = level <= 2 ? 0.5 : level === 3 ? 1 : PA.RES;
        const hillPasses = level === 5 ? 2 : 1; // the second hill check is the finest step; levels 1-4 skip it
        const WD = PA.W * PR, HD = PA.H * PR, F = FOCAL * PR;
        if (!bg || bg.width !== WD || bg.height !== HD) {
            bgCv = document.createElement('canvas');
            bgCv.width = WD;
            bgCv.height = HD;
            bgCtx = bgCv.getContext('2d');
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
                let col;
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
                    if ((x & 1) === 1 && (halfGround || dist > FAR_LOD)) {
                        bg32[row + x] = prev;
                        continue;
                    }
                    col = groundColor(c.px + tt * dx, c.pz + tt * dz, dist, dx / len, dy / len, dz / len, t);
                    // From above a deck, the cloud lies between the camera and the ground: draw it over the land.
                    if (c.py > PA.CLOUD_LAYERS[0].base)
                        col = skyClouds(c.px, c.py, c.pz, dx / len, dy / len, dz / len, col, dist);
                }
                else {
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
                    }
                    else {
                        col = skyColor(dx / len, dy / len, dz / len);
                        col = skyClouds(c.px, c.py, c.pz, dx / len, dy / len, dz / len, col);
                    }
                }
                bg32[row + x] = col;
                prev = col;
            }
        }
        if (PR === PA.RES) {
            ctx.putImageData(bg, 0, 0);
        }
        else {
            // Fast: the small picture is stretched to the full canvas with no smoothing, like the pixel art.
            bgCtx.putImageData(bg, 0, 0);
            ctx.save();
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(bgCv, 0, 0, PA.W * PA.RES, PA.H * PA.RES);
            ctx.restore();
        }
    }
    // ---- Soft textures, made once -------------------------------------------------------
    function softDisc(size, stops) {
        const cv = document.createElement('canvas');
        cv.width = cv.height = size;
        const x = cv.getContext('2d');
        if (!x)
            return cv;
        const grad = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
        for (const [o, col] of stops)
            grad.addColorStop(o, col);
        x.fillStyle = grad;
        x.fillRect(0, 0, size, size);
        return cv;
    }
    let TEX = null;
    function textures() {
        if (TEX)
            return TEX;
        const vig = document.createElement('canvas');
        vig.width = PA.W * PA.RES;
        vig.height = PA.H * PA.RES;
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
    const silhouettes = {};
    function silhouette(name) {
        if (silhouettes[name])
            return silhouettes[name];
        const m = PA.model(name);
        const cv = document.createElement('canvas');
        cv.width = m.w;
        cv.height = m.l;
        const x = cv.getContext('2d');
        if (x) {
            for (const s of m.slices)
                if (s)
                    x.drawImage(s, 0, 0);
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
    const cloudGrids = PA.CLOUD_LAYERS.map(l => new Float32Array(l.n * l.n));
    const cgX0 = PA.CLOUD_LAYERS.map(() => 0), cgZ0 = PA.CLOUD_LAYERS.map(() => 0);
    let cgT = -1e9, cgKey = '';
    function updateClouds(t, camX, camZ) {
        const key = WX.cover + ',' + WX.wind + ',' + WINDV[0].toFixed(2) + ',' + WINDV[1].toFixed(2);
        let needs = t !== cgT && Math.abs(t - cgT) >= 0.4 || key !== cgKey;
        PA.CLOUD_LAYERS.forEach((l, li) => {
            const half = (l.n * l.cell) / 2;
            if (Math.abs(camX - cgX0[li] - half) > 600 || Math.abs(camZ - cgZ0[li] - half) > 600)
                needs = true;
        });
        if (!needs)
            return;
        PA.CLOUD_LAYERS.forEach((l, li) => {
            const half = (l.n * l.cell) / 2;
            cgX0[li] = Math.round((camX - half) / l.cell) * l.cell;
            cgZ0[li] = Math.round((camZ - half) / l.cell) * l.cell;
            const grid = cloudGrids[li];
            for (let j = 0; j < l.n; j++) {
                for (let i = 0; i < l.n; i++) {
                    grid[j * l.n + i] = PA.cloudDensityLayer(cgX0[li] + i * l.cell, cgZ0[li] + j * l.cell, t, WX.cover, WX.wind, l, WINDV);
                }
            }
        });
        cgT = t;
        cgKey = key;
    }
    // The density of layer li at (X, Z): bilinear in its grid, faded to nothing at the grid's edge.
    function cloudAt(li, X, Z) {
        const l = PA.CLOUD_LAYERS[li];
        const fx = (X - cgX0[li]) / l.cell, fz = (Z - cgZ0[li]) / l.cell;
        if (fx < 0 || fz < 0 || fx >= l.n - 1 || fz >= l.n - 1)
            return 0;
        const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
        const k = j * l.n + i, g = cloudGrids[li];
        const a = g[k], b = g[k + 1], c = g[k + l.n], d = g[k + l.n + 1];
        const edge = smooth01(Math.min(fx, l.n - 1 - fx, fz, l.n - 1 - fz) * l.cell / 900);
        return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * edge;
    }
    // The sun's ground direction and the shadow offsets of the low and middle layers. Both depend
    // only on the sun, so they are worked out once a frame (setCloudShadow), not per pixel.
    const SUNH = new Float64Array(2);
    const CS = new Float64Array(4); // (X, Z) offset of layer 0, then of layer 1
    function setCloudShadow() {
        const el = Math.max(2, L.el) * Math.PI / 180;
        const hz = Math.hypot(L.sun[0], L.sun[2]) || 1;
        SUNH[0] = L.sun[0] / hz;
        SUNH[1] = L.sun[2] / hz;
        for (let li = 0; li < 2; li++) {
            const reach = PA.CLOUD_LAYERS[li].base / Math.tan(el);
            CS[li * 2] = SUNH[0] * reach;
            CS[li * 2 + 1] = SUNH[1] * reach;
        }
    }
    // The share of the sun's light the low and middle layers take from ground point (X, Z).
    function cloudShadowAt(X, Z) {
        const d0 = cloudAt(0, X + CS[0], Z + CS[1]), d1 = cloudAt(1, X + CS[2], Z + CS[3]);
        if (d0 === 0 && d1 === 0)
            return 0;
        let clear = 1;
        clear *= 1 - Math.min(0.7, d0 * 0.7) * PA.CLOUD_LAYERS[0].alpha;
        clear *= 1 - Math.min(0.7, d1 * 0.7) * PA.CLOUD_LAYERS[1].alpha;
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
    function cloudLight() {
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
    function cloudColour(li, fromAbove, x, z, d) {
        const { shade, lift, under, bright } = cloudLit;
        if (fromAbove) {
            // The top: the sun's colour, lifted toward white, and a little shade where the cloud thins.
            const edge = Math.min(1, d * 2);
            for (let k = 0; k < 3; k++)
                CC[k] = (lift[k] * bright) * edge + shade[k] * (1 - edge);
            return;
        }
        // The underside: the sun gets through only at the edges.
        const d2 = cloudAt(li, x + cloudLit.sx, z + cloudLit.sz);
        const through = Math.exp(-(d * 2.2 + d2 * 1.4)) * L.direct;
        for (let k = 0; k < 3; k++)
            CC[k] = under[k] + (lift[k] - under[k]) * through * 0.45;
    }
    // Every cloud layer a sky ray meets, composited from the farthest to the nearest over the sky colour.
    // The layers are stacked in height, so looking up the farthest is the highest and looking down
    // it is the lowest: no sort is needed.
    function skyClouds(px, py, pz, dx, dy, dz, col, maxT = Infinity) {
        if (Math.abs(dy) < 0.02)
            return col;
        const n = PA.CLOUD_LAYERS.length;
        for (let q = 0; q < n; q++) {
            const li = dy > 0 ? n - 1 - q : q;
            const l = PA.CLOUD_LAYERS[li];
            if ((l.base - py) * dy <= 0)
                continue; // this layer is not in this direction
            const t = (l.base - py) / dy;
            if (t >= maxT)
                continue; // behind the ground that is being drawn
            const d = cloudAt(li, px + dx * t, pz + dz * t);
            if (d <= 0.02)
                continue;
            const far = 1 - smooth01((t - l.fadeFrom) / (l.fadeFrom * 2.5));
            const a = Math.min(0.95, d * 2.2 * l.alpha) * far;
            if (a <= 0.01)
                continue;
            cloudColour(li, py > l.base, px + dx * t, pz + dz * t, d);
            const r0 = col & 255, g0 = (col >>> 8) & 255, b0 = (col >>> 16) & 255;
            col = pack(r0 + (CC[0] - r0) * a, g0 + (CC[1] - g0) * a, b0 + (CC[2] - b0) * a);
        }
        return col;
    }
    function smooth01(v) {
        const x = Math.max(0, Math.min(1, v));
        return x * x * (3 - 2 * x);
    }
    // Models that float: they bob on the sea.
    const SEA_MODELS = new Set(['ship', 'carrier', 'battleship', 'destroyer', 'sam_ship', 'fastboat', 'merchant']);
    // Which model a target uses, and which way it faces.
    function modelOf(t) {
        if (t.kind === 'city')
            return ['city', 'city1', 'city2'][Math.floor(PA.hash2(Math.round(t.X), Math.round(t.Z)) * 3) % 3];
        return t.kind;
    }
    function yawOf(t) {
        var _a, _b;
        if (t.side)
            return (_a = t.vH) !== null && _a !== void 0 ? _a : 0; // battle units face where they are heading
        if (t.kind.startsWith('rival'))
            return (_b = t.vH) !== null && _b !== void 0 ? _b : 0;
        if (t.faction === 'enemy' && t.vH !== undefined)
            return t.vH;
        if (t.faction === 'ally' && t.orbit)
            return Math.atan2(-Math.sin(t.orbit.ang), Math.cos(t.orbit.ang));
        if (t.vZ !== undefined && t.vZ !== 0)
            return t.vZ > 0 ? 0 : Math.PI;
        if (t.kind === 'rail')
            return 0;
        const h = PA.hash2(Math.round(t.X * 3), Math.round(t.Z * 3));
        if (t.kind === 'ship')
            return h < 0.5 ? 0 : Math.PI;
        return Math.floor(h * 4) * (Math.PI / 2) + (h - 0.5) * 0.2;
    }
    // Everything to stack this frame: targets, trees in the forests, houses in the towns.
    function collect(g, c) {
        const out = [];
        const add = (name, X, base, Z, yaw, air, t, age) => {
            const dx = X - c.px, dz = Z - c.pz;
            const zc = dx * c.fx + (base - c.py) * c.fy + dz * c.fz;
            if (zc < 2 || zc > FOG * 1.6)
                return;
            out.push({ name, X, Z, base, yaw, zc, air, phase: PA.hash2(Math.round(X * 7), Math.round(Z * 7)) * 6.28, t, age });
        };
        const p = g.plane;
        for (const t of g.mission.targets) {
            if (!t.alive)
                continue;
            let yaw = yawOf(t);
            // Flak guns and SAM launchers swing round to face the plane when it is near.
            if ((t.kind === 'flak' || t.kind === 'sam') && Math.hypot(p.X - t.X, p.Z - t.Z) < 900)
                yaw = Math.atan2(p.X - t.X, p.Z - t.Z);
            add(modelOf(t), t.X, PA.altOf(t), t.Z, yaw, t.h !== undefined, t);
        }
        for (const w of g.wrecks)
            add('wreck', w.X, PA.groundAt(w.X, w.Z), w.Z, w.X * 0.37, false, undefined, w.age);
        for (const b of g.bases)
            add('flagpole', b.X, PA.groundAt(b.X, b.Z), b.Z, 0, false);
        const CELL = 40;
        const ci = Math.floor(c.px / CELL), cj = Math.floor(c.pz / CELL);
        for (let i = ci - TREE_RANGE; i <= ci + TREE_RANGE; i++) {
            for (let j = cj - TREE_RANGE; j <= cj + TREE_RANGE; j++) {
                const cx = (i + 0.5) * CELL, cz = (j + 0.5) * CELL;
                if ((cx - c.px) * c.fx + (cz - c.pz) * c.fz < -CELL)
                    continue; // behind the camera
                const biome = PA.biomeAt(cx, cz);
                if (biome === 'forest') {
                    const close = Math.hypot(cx - c.px, cz - c.pz) < 220;
                    for (let k = 0; k < (close ? 4 : 3); k++) {
                        const X = i * CELL + PA.cellNoise(i, j, 41 + k) * CELL, Z = j * CELL + PA.cellNoise(i, j, 47 + k) * CELL;
                        if (!PA.isForest(X, Z))
                            continue;
                        const v = PA.cellNoise(i, j, 53 + k);
                        const name = v < 0.5 ? 'tree0' : v < 0.75 ? 'tree1' : v < 0.85 ? 'tree2' : v < 0.93 ? 'tree3' : 'tree4';
                        add(name, X, PA.groundAt(X, Z), Z, v * 6.28, false);
                    }
                }
                else if (biome === 'town' && PA.cellNoise(i, j, 61) < 0.45) {
                    const v = PA.cellNoise(i, j, 67);
                    const name = v < 0.4 ? 'house1' : v < 0.7 ? 'house2' : v < 0.85 ? 'city1' : 'city';
                    add(name, cx + 4, PA.groundAt(cx + 4, cz + 4), cz + 4, Math.floor(v * 4) * (Math.PI / 2), false);
                }
                else if (biome === 'farm' && PA.cellNoise(i, j, 97) < 0.1) {
                    // A village: three or four houses close together, each turned a little differently.
                    for (let k = 0; k < 4; k++) {
                        if (k === 3 && PA.cellNoise(i, j, 127) < 0.5)
                            break;
                        const hx = cx + (PA.cellNoise(i, j, 101 + k) - 0.5) * 26, hz = cz + (PA.cellNoise(i, j, 117 + k) - 0.5) * 26;
                        add(PA.cellNoise(i, j, 131 + k) < 0.6 ? 'farm' : 'barn', hx, PA.groundAt(hx, hz), hz, PA.cellNoise(i, j, 137 + k) * 6.28, false);
                    }
                }
                else if (biome === 'farm' && PA.cellNoise(i, j, 89) < 0.035) {
                    add('windmill', cx - 6, PA.groundAt(cx - 6, cz + 3), cz + 3, PA.cellNoise(i, j, 91) * 6.28, false);
                }
                else if (biome === 'farm' && PA.cellNoise(i, j, 71) < 0.05) {
                    add(PA.cellNoise(i, j, 73) < 0.5 ? 'farm' : 'barn', cx, PA.groundAt(cx, cz), cz, PA.cellNoise(i, j, 79) * 6.28, false);
                }
                else if ((biome === 'army' || biome === 'farm') && PA.cellNoise(i, j, 83) < 0.08) {
                    add('tree4', cx + 7, PA.groundAt(cx + 7, cz - 5), cz - 5, 0, false);
                }
            }
        }
        out.sort((a, b) => b.zc - a.zc);
        PA.renderStats.things = out.length;
        return out;
    }
    function fogAlpha(zc) {
        return Math.max(0, 1 - (1 - Math.exp(-zc / FOG)) * 0.9);
    }
    // The pose of a model standing at (X, base, Z), seen from the camera.
    function poseOf(c, m, X, base, Z, yaw) {
        const p = project(c, X, base, Z);
        if (!p)
            return null;
        const horiz = Math.hypot(X - c.px, Z - c.pz);
        const elev = Math.atan2(c.py - (base + m.h * m.size * 0.5), horiz);
        return { sx: p[0], sy: p[1], px: (FOCAL * m.size * OBJECT_SCALE) / p[2], yaw: yaw - c.yaw, elev, roll: c.roll };
    }
    // A shadow the shape of the model, laid on the ground away from the sun.
    function drawShadow(ctx, c, name, X, base, Z, yaw) {
        if (!shadowsOn)
            return;
        const m = PA.model(name);
        // Height above the ground under the object, not above sea level: a hill lifts the object, not its shadow.
        const above = Math.max(0, base - PA.groundAt(X, Z));
        const lift = above + m.h * m.size * OBJECT_SCALE * 0.35;
        const sx = X + SHADOW_X * lift, sz = Z + SHADOW_Z * lift;
        // The shadow lies on the ground where it falls, which may be higher or lower than the object's.
        const gs = PA.groundAt(sx, sz);
        const pose = poseOf(c, m, sx, gs, sz, yaw);
        if (!pose)
            return;
        pose.elev = Math.atan2(c.py - gs, Math.hypot(sx - c.px, sz - c.pz));
        const flat = { w: m.w, l: m.l, h: 1, size: m.size, slices: [silhouette(name)], top: 0, avg: 'rgba(24,30,46,0.3)' };
        const zc = (FOCAL * m.size * OBJECT_SCALE) / Math.max(0.001, pose.px);
        ctx.globalAlpha = (above > 2 ? 0.16 : 0.26) * fogAlpha(zc);
        PA.drawModel(ctx, flat, pose);
        ctx.globalAlpha = 1;
    }
    function objects(ctx, g, c) {
        var _a, _b;
        const things = collect(g, c);
        for (const th of things)
            drawShadow(ctx, c, th.name, th.X, th.base, th.Z, th.yaw);
        const time = g.time;
        const p = g.plane;
        for (const th of things) {
            const m = litModel(th.name);
            const ship = SEA_MODELS.has(th.name);
            const base = ship ? th.base + Math.sin(time * 0.9 + th.phase) * 0.25 : th.base;
            const pose = poseOf(c, m, th.X, base, th.Z, th.yaw);
            if (!pose)
                continue;
            const alpha = fogAlpha(th.zc);
            ctx.globalAlpha = alpha;
            if (th.name.startsWith('tree'))
                pose.sway = Math.sin(time * 1.3 + th.phase) * pose.px * 0.8;
            if (ship)
                pose.roll += Math.sin(time * 0.7 + th.phase) * 0.04;
            if (th.air && th.t)
                pose.roll += bankOf(th.t, pose.yaw);
            if (th.name.startsWith('tree'))
                PA.drawModelCached(ctx, m, th.name + tintKey, { ...pose, yaw: th.yaw }); // a tree looks the same from every side
            else
                PA.drawModel(ctx, m, pose);
            if (pose.px < 0.5)
                continue;
            if (th.name === 'tank_mbt' || th.name === 'tank_light') {
                // The turret turns to track the plane when it is near.
                const mbt = th.name === 'tank_mbt';
                const tm = litModel(mbt ? 'turret_mbt' : 'turret_light');
                const [tx, ty] = PA.modelToScreen(m, pose, mbt ? 7 : 6, mbt ? 14 : 11, mbt ? 4 : 3);
                const near = Math.hypot(p.X - th.X, p.Z - th.Z) < 900;
                const aim = near ? Math.atan2(p.X - th.X, p.Z - th.Z) : th.yaw;
                PA.drawModel(ctx, tm, { ...pose, sx: tx, sy: ty, yaw: aim - c.yaw });
            }
            else if (th.name === 'sam') {
                // The radar dish spins on its mast.
                const [dx, dy] = PA.modelToScreen(m, pose, 11.5, 4, 9);
                PA.drawModel(ctx, litModel('samdish'), { ...pose, sx: dx, sy: dy, yaw: time * 2.2 + th.phase - c.yaw });
            }
            else if (th.name === 'farm' || th.name === 'house1' || th.name === 'house2') {
                const [hx, hy] = PA.modelToScreen(m, pose, 12, 5, 13);
                chimneySmoke(ctx, hx, hy, pose.px, time + th.phase, alpha, (WINDV[0] * c.rx + WINDV[1] * c.rz) / Math.hypot(WINDV[0], WINDV[1]));
            }
            else if (th.name === 'windmill') {
                const [wx, wy] = PA.modelToScreen(m, pose, 5, 2, 19);
                sails(ctx, wx, wy, pose.px, time * 1.4 + th.phase, pose.roll, alpha);
            }
            else if (th.name === 'wreck' && ((_a = th.age) !== null && _a !== void 0 ? _a : 99) < 22) {
                // Embers flicker in the wreck while it burns.
                const [ex, ey] = PA.modelToScreen(m, pose, 7, 7, 2);
                const f = 0.6 + 0.4 * Math.sin(time * 13 + th.phase) * Math.sin(time * 7.3 + th.phase * 2);
                ctx.globalAlpha = alpha * f * (1 - ((_b = th.age) !== null && _b !== void 0 ? _b : 0) / 22);
                glow(ctx, ex, ey, pose.px * 9);
                ctx.globalAlpha = alpha;
            }
            else if (th.name === 'flagpole') {
                const [fx, fy] = PA.modelToScreen(m, pose, 2, 2, 28.5);
                flag(ctx, c, fx, fy, pose.px, time + th.phase, pose.roll);
            }
            else if (th.air) {
                // Fighters and allies show their exhaust as a small glow.
                const [ex, ey] = PA.modelToScreen(m, pose, m.w / 2, m.l - 1, 3);
                glow(ctx, ex, ey, 4 + pose.px * 3);
            }
        }
        ctx.globalAlpha = 1;
    }
    // A fighter banks into its turn: worked out from how fast its heading changes.
    const lastYaw = new WeakMap();
    const bankNow = new WeakMap();
    let bankClock = 0;
    function bankOf(t, yawRel) {
        var _a, _b, _c;
        const now = performance.now();
        const dt = Math.min(0.1, Math.max(0.001, (now - bankClock) / 1000));
        bankClock = now;
        const yaw = t.faction === 'ally' && t.orbit ? Math.atan2(-Math.sin(t.orbit.ang), Math.cos(t.orbit.ang)) : ((_a = t.vH) !== null && _a !== void 0 ? _a : 0);
        const prev = (_b = lastYaw.get(t)) !== null && _b !== void 0 ? _b : yaw;
        lastYaw.set(t, yaw);
        let d = yaw - prev;
        while (d > Math.PI)
            d -= 2 * Math.PI;
        while (d < -Math.PI)
            d += 2 * Math.PI;
        const want = Math.max(-0.9, Math.min(0.9, (d / dt) * 0.9));
        const was = (_c = bankNow.get(t)) !== null && _c !== void 0 ? _c : 0;
        const b = was + (want - was) * Math.min(1, dt * 4);
        bankNow.set(t, b);
        // Seen from the front, a right bank turns the other way on screen.
        return Math.cos(yawRel) >= 0 ? b : -b;
    }
    // Smoke curling up from a chimney: three puffs that rise, grow and fade, over and over.
    function chimneySmoke(ctx, x, y, px, t, alpha, lean) {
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
    function flag(ctx, c, x, y, px, t, roll) {
        const wind = Math.hypot(WINDV[0], WINDV[1]);
        const side = (WINDV[0] * c.rx + WINDV[1] * c.rz) / wind; // how much the wind blows across the screen
        const dir = side >= 0 ? 1 : -1;
        const L = 13 * px * Math.max(0.3, Math.abs(side));
        const Hh = 8 * px;
        const N = 7;
        const top = [], mid = [], bot = [];
        for (let i = 0; i <= N; i++) {
            const u = i / N;
            const wave = Math.sin(t * 6 - u * 5) * px * 1.6 * u;
            const fx = dir * u * L, sag = u * px * 1.2;
            top.push([fx, wave + sag]);
            mid.push([fx, Hh / 2 + wave + sag * 1.4]);
            bot.push([fx, Hh + wave * 0.9 + sag * 1.8]);
        }
        const cr = Math.cos(roll), sr = Math.sin(roll);
        PA.setLayout(ctx, cr, sr, -sr, cr, x, y);
        const band = (a, b, col) => {
            ctx.fillStyle = col;
            ctx.beginPath();
            ctx.moveTo(a[0][0], a[0][1]);
            for (const q of a)
                ctx.lineTo(q[0], q[1]);
            for (let i = b.length - 1; i >= 0; i--)
                ctx.lineTo(b[i][0], b[i][1]);
            ctx.closePath();
            ctx.fill();
        };
        band(top, mid, '#ef7f6a');
        band(mid, bot, '#fff4d6');
        PA.resetLayout(ctx);
    }
    // A windmill's four sails, turning in the breeze.
    function sails(ctx, x, y, px, angle, roll, alpha) {
        const len = px * 9;
        ctx.globalAlpha = alpha;
        for (let k = 0; k < 4; k++) {
            const a = angle + roll + k * (Math.PI / 2);
            const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len;
            ctx.strokeStyle = '#6b4a32';
            ctx.lineWidth = Math.max(1, px * 0.5);
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(ex, ey);
            ctx.stroke();
            // The canvas on the outer part of each sail.
            const sx = x + Math.cos(a) * len * 0.3, sy = y + Math.sin(a) * len * 0.3;
            ctx.strokeStyle = '#f7f2e8';
            ctx.lineWidth = Math.max(1, px * 1.6);
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(ex, ey);
            ctx.stroke();
        }
        ctx.fillStyle = '#6b4a32';
        ctx.fillRect(Math.round(x - px * 0.6), Math.round(y - px * 0.6), Math.max(1, px * 1.2), Math.max(1, px * 1.2));
    }
    // Flocks of birds flapping across the sky in a V.
    function birds(ctx, g, c) {
        const cell = 700;
        const ci = Math.floor(c.px / cell), cj = Math.floor(c.pz / cell);
        ctx.strokeStyle = 'rgba(52,56,72,0.85)';
        for (let i = ci - 3; i <= ci + 3; i++) {
            for (let j = cj - 3; j <= cj + 3; j++) {
                if (PA.cellNoise(i, j, 97) < 0.5)
                    continue;
                const dir = PA.cellNoise(i, j, 101) * 6.28, sp = 9;
                const travel = ((g.time * sp + PA.cellNoise(i, j, 103) * 1400) % 1400) - 700;
                const bx = i * cell + PA.cellNoise(i, j, 107) * cell + Math.sin(dir) * travel;
                const bz = j * cell + PA.cellNoise(i, j, 109) * cell + Math.cos(dir) * travel;
                const bh = 55 + PA.cellNoise(i, j, 113) * 55;
                const n = 5 + Math.floor(PA.cellNoise(i, j, 127) * 5);
                for (let k = 0; k < n; k++) {
                    const rank = Math.ceil(k / 2), side = k % 2 ? 1 : -1;
                    const X = bx - Math.sin(dir) * rank * 3 + Math.cos(dir) * side * rank * 3;
                    const Z = bz - Math.cos(dir) * rank * 3 - Math.sin(dir) * side * rank * 3;
                    const q = project(c, X, bh, Z);
                    if (!q)
                        continue;
                    const size = (0.9 * FOCAL) / q[2];
                    if (size < 0.7)
                        continue;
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
    function glow(ctx, x, y, r) {
        const tex = textures();
        const prev = ctx.globalCompositeOperation;
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(tex.glow, x - r, y - r, r * 2, r * 2);
        ctx.globalCompositeOperation = prev;
    }
    function puffs(ctx, g, c) {
        const tex = textures();
        // Smoke and dust first (normal blending), fire and sparks after (adding light).
        for (const pass of [0, 1]) {
            ctx.globalCompositeOperation = pass === 0 ? 'source-over' : 'lighter';
            for (const p of g.puffs) {
                const kind = p.kind || 'fire';
                const isLight = kind === 'fire' || kind === 'spark';
                if ((pass === 1) !== isLight)
                    continue;
                const q = project(c, p.X, p.h, p.Z);
                if (!q)
                    continue;
                const life = Math.max(0, p.life / p.max);
                const age = 1 - life;
                let size = (p.size * FOCAL) / q[2];
                let img = tex.fire;
                let alpha = life;
                if (kind === 'smoke') {
                    img = tex.smoke;
                    size *= 1 + age * 2.2;
                    alpha = Math.min(1, life * 1.4) * 0.8;
                }
                else if (kind === 'dust') {
                    img = tex.dust;
                    size *= 1 + age * 1.5;
                    alpha = life * 0.8;
                }
                else if (kind === 'spark') {
                    img = tex.glow;
                    size = Math.max(2, size * 0.6);
                }
                else {
                    size *= 0.8 + age * 0.8;
                }
                if (size < 0.8)
                    continue;
                ctx.globalAlpha = Math.min(1, alpha) * fogAlpha(q[2]);
                ctx.drawImage(img, q[0] - size, q[1] - size, size * 2, size * 2);
            }
        }
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
    }
    // Bullets are tracers: a bright streak along their path.
    function tracers(ctx, c, list, color, width) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = color;
        ctx.lineCap = 'round';
        for (const s of list) {
            const a = project(c, s.X, s.h, s.Z);
            const b = project(c, s.X - s.vX * 0.025, s.h - s.vY * 0.025, s.Z - s.vZ * 0.025);
            if (!a || !b)
                continue;
            ctx.lineWidth = Math.max(1, (width * FOCAL) / a[2]);
            ctx.beginPath();
            ctx.moveTo(b[0], b[1]);
            ctx.lineTo(a[0], a[1]);
            ctx.stroke();
        }
        ctx.globalCompositeOperation = 'source-over';
    }
    function missiles(ctx, g, c) {
        for (const m of g.missiles) {
            const p = project(c, m.X, m.h, m.Z);
            if (!p)
                continue;
            glow(ctx, p[0], p[1], Math.max(3, 900 / p[2]));
            ctx.fillStyle = m.enemy ? '#ff5a5a' : '#ffffff';
            ctx.fillRect(Math.round(p[0]) - 1, Math.round(p[1]) - 1, 3, 3);
        }
        for (const d of g.decoys) {
            const p = project(c, d.X, d.h, d.Z);
            if (p)
                glow(ctx, p[0], p[1], Math.max(3, 1200 / p[2]));
        }
    }
    // Glider rings: glowing hoops standing across the heading.
    // A training dot: a flat coloured disc on the ground with a beacon and its number, so you can
    // read the order at a glance. The next one is yellow, the one after it orange, flown ones green.
    function dotMarker(ctx, c, dot, idx, lit, after) {
        const p = project(c, dot.X, PA.groundAt(dot.X, dot.Z) + 0.5, dot.Z);
        if (!p)
            return;
        const depth = p[2];
        const radius = Math.max(3, Math.min(60, dot.r * FOCAL / depth));
        const beacon = Math.max(4, Math.min(80, 30 * FOCAL / depth));
        const colour = lit ? '#ffe94a' : after ? '#ffc58a' : dot.passed ? '#7fe0a0' : '#ffb08a';
        ctx.globalAlpha = fogAlpha(depth);
        ctx.fillStyle = dot.passed ? 'rgba(127,224,160,0.35)' : 'rgba(255,240,150,0.4)';
        ctx.beginPath();
        ctx.ellipse(p[0], p[1], radius, radius * 0.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = PA.INK;
        ctx.lineWidth = Math.max(1, radius * 0.08);
        ctx.beginPath();
        ctx.moveTo(p[0], p[1]);
        ctx.lineTo(p[0], p[1] - beacon);
        ctx.stroke();
        ctx.fillStyle = colour;
        ctx.beginPath();
        ctx.arc(p[0], p[1] - beacon, Math.max(2, radius * 0.22), 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = PA.INK;
        ctx.stroke();
        const size = Math.max(7, Math.min(22, 10 * FOCAL / depth * 0.6));
        ctx.font = 'bold ' + Math.round(size) + 'px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(255,253,247,0.95)';
        ctx.strokeText(String(idx + 1), p[0], p[1] - beacon - size * 0.6);
        ctx.fillStyle = PA.INK;
        ctx.fillText(String(idx + 1), p[0], p[1] - beacon - size * 0.6);
        ctx.textAlign = 'start';
        ctx.globalAlpha = 1;
    }
    function rings(ctx, g, c) {
        var _a;
        const inOrder = g.race ? !g.race.finished : PA.isOrderedGoal(g.missionSpec.goal);
        const next = g.race && !g.race.finished ? g.race.next : inOrder ? g.mission.hoops.findIndex(h => !h.passed) : -1;
        const hoops = g.mission.hoops;
        for (let idx = 0; idx < hoops.length; idx++) {
            const ring = hoops[idx];
            if (ring.dot) {
                dotMarker(ctx, c, ring, idx, idx === next, idx === next + 1);
                continue;
            }
            // Drone gates face along the course; glider rings always face the plane.
            const ry = (_a = ring.yaw) !== null && _a !== void 0 ? _a : g.plane.yaw;
            const rhx = Math.cos(ry), rhz = -Math.sin(ry);
            const lit = idx === next, after = next >= 0 && idx === (next + 1) % hoops.length;
            const pts = [];
            let depth = 0;
            for (let a = 0; a < 32; a++) {
                const t = (a / 32) * Math.PI * 2;
                const p = project(c, ring.X + rhx * Math.cos(t) * ring.r, ring.h + Math.sin(t) * ring.r, ring.Z + rhz * Math.cos(t) * ring.r);
                if (!p)
                    break;
                pts.push([p[0], p[1]]);
                depth = p[2];
            }
            if (pts.length < 32)
                continue;
            // A glider ring is a thick tube seen from far; a drone gate is a thin frame seen close.
            const w = Math.min(10, Math.max(1.5, (ring.yaw !== undefined ? 0.28 : 2.2) * FOCAL / depth));
            const path = () => {
                ctx.beginPath();
                ctx.moveTo(pts[0][0], pts[0][1]);
                for (let k = 1; k < pts.length; k++)
                    ctx.lineTo(pts[k][0], pts[k][1]);
                ctx.closePath();
            };
            ctx.globalAlpha = fogAlpha(depth);
            ctx.globalCompositeOperation = 'lighter';
            ctx.lineWidth = w * (lit ? 5 : 3);
            ctx.strokeStyle = lit ? 'rgba(255,240,90,0.55)' : ring.passed ? 'rgba(120,230,150,0.25)' : 'rgba(255,170,120,0.3)';
            path();
            ctx.stroke();
            ctx.globalCompositeOperation = 'source-over';
            ctx.lineWidth = w * (lit ? 1.6 : 1);
            ctx.strokeStyle = lit ? '#ffe94a' : after ? '#ffc58a' : ring.passed ? '#7fe0a0' : next >= 0 ? 'rgba(255,176,138,0.55)' : '#ffb08a';
            path();
            ctx.stroke();
            ctx.lineWidth = Math.max(1, w * 0.35);
            ctx.strokeStyle = 'rgba(255,255,255,0.8)';
            path();
            ctx.stroke();
            ctx.globalAlpha = 1;
        }
    }
    // ---- The drone (drone flight) -------------------------------------------------------
    // The drone sits a little below the middle of the screen, tilted as it leans, with its shadow
    // on the ground and the rotors shimmering.
    function droneSelf(ctx, g, c) {
        const d = g.drone;
        const name = 'drone_' + d.kind;
        const m = litModel(name);
        drawShadow(ctx, c, name, d.X, d.h, d.Z, d.yaw);
        const top = g.settings.view === 'top';
        const pose = {
            sx: PA.W / 2,
            sy: PA.H * (top ? 0.5 : 0.62),
            px: (PA.W * 0.16) / m.w,
            yaw: 0,
            elev: top ? 1.5 : Math.max(0.2, Math.min(1.4, 0.55 - d.pitch * 0.9)),
            roll: top ? d.roll : d.roll * 0.7,
        };
        if (g.phase === 'crashed' && Math.floor(g.blink * 8) % 2 === 0)
            return;
        PA.drawModel(ctx, m, pose);
    }
    // The FPV view: a thin frame of the camera's on-screen display, a centre mark and the horizon.
    function fpvOverlay(ctx) {
        ctx.strokeStyle = 'rgba(255,255,255,0.75)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(PA.W / 2 - 8, PA.H / 2);
        ctx.lineTo(PA.W / 2 - 3, PA.H / 2);
        ctx.moveTo(PA.W / 2 + 3, PA.H / 2);
        ctx.lineTo(PA.W / 2 + 8, PA.H / 2);
        ctx.moveTo(PA.W / 2, PA.H / 2 - 5);
        ctx.lineTo(PA.W / 2, PA.H / 2 - 2);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        for (const [x, y, sx, sy] of [[12, 12, 1, 1], [PA.W - 12, 12, -1, 1], [12, PA.H - 12, 1, -1], [PA.W - 12, PA.H - 12, -1, -1]]) {
            ctx.beginPath();
            ctx.moveTo(x, y + sy * 14);
            ctx.lineTo(x, y);
            ctx.lineTo(x + sx * 14, y);
            ctx.stroke();
        }
    }
    const streams = [];
    let streamClock = 0;
    const ribbons = [[], []];
    const RIBBON_LIFE = 0.5;
    const CURVE = 260; // screen pixels the trail drifts per radian of turn (for a point a quarter second old)
    let lastPlaneYaw = null;
    // The older a point, the further behind the plane it is, so the more a turn swings it out:
    // the drift grows with age, and the trail bends into a curve.
    function driftTrails(dx, dy) {
        for (const s of streams) {
            const k = (s.max - s.life) * 4;
            s.x += dx * k;
            s.y += dy * k;
        }
        for (const r of ribbons)
            for (const q of r) {
                const k = (RIBBON_LIFE - q.life) * 4;
                q.x += dx * k;
                q.y += dy * k;
            }
    }
    function updateRibbons(dt) {
        for (const r of ribbons) {
            for (const q of r) {
                q.x += q.vx * dt;
                q.y += q.vy * dt;
                q.life -= dt;
            }
            while (r.length && r[0].life <= 0)
                r.shift();
        }
    }
    function drawRibbons(ctx) {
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
    function updateStreams(dt) {
        for (const s of streams) {
            s.x += s.vx * dt;
            s.y += s.vy * dt;
            s.r += s.grow * dt;
            s.life -= dt;
        }
        for (let k = streams.length - 1; k >= 0; k--)
            if (streams[k].life <= 0)
                streams.splice(k, 1);
    }
    function drawStreams(ctx) {
        const tex = textures();
        for (const s of streams) {
            ctx.globalAlpha = Math.max(0, s.alpha * (s.life / s.max));
            ctx.drawImage(tex.mist, s.x - s.r, s.y - s.r, s.r * 2, s.r * 2);
        }
        ctx.globalAlpha = 1;
    }
    // Bakes the rolled planes one a frame while flying, so the first show roll does not stall the game.
    let rollsReady = 0;
    function readyRolls() {
        if (rollsReady < PA.ROLL_STEPS)
            PA.model('plane@' + rollsReady++);
    }
    // The plane sits in the same place on the screen; the world moves past it. It is a voxel
    // model too, a quarter to a third of the screen wide as the turn tightens, banked with the
    // part of the roll the camera does not take, with glowing engines, a muzzle flash when the
    // gun fires, smoke where it was hit, and a blink after a loss.
    function plane(ctx, g, c) {
        const p = g.plane;
        const glider = g.settings.mode === 'glider';
        const name = glider ? 'glider' : 'plane';
        const top = g.settings.view === 'top';
        if (!glider)
            readyRolls();
        // In a show roll the model itself turns, so its belly comes round.
        const turn = Math.round((p.spin / (2 * Math.PI)) * PA.ROLL_STEPS);
        const rolled = p.trick !== null;
        const flat = litModel(name);
        const m = rolled ? litModel('plane@' + (((turn % PA.ROLL_STEPS) + PA.ROLL_STEPS) % PA.ROLL_STEPS)) : flat;
        const show = rolled ? Math.sin(Math.abs(p.spin) / 2) : 0; // 0 at both ends of the roll, 1 in the middle
        // Its shadow, the shape of the plane, on the ground.
        drawShadow(ctx, c, name, p.X, p.h, p.Z, p.yaw);
        if (g.phase === 'crashed' && Math.floor(g.blink * 8) % 2 === 0)
            return;
        const tight = Math.min(1, Math.abs(p.bank) / PA.AIR.bankMax);
        // Seen from a little higher than the camera really is, so the plane's shape reads.
        const viewElev = g.settings.view === 'top' ? 1.5 : 0.52;
        const pose = {
            sx: PA.W / 2,
            sy: PA.H * PLANE_SCREEN_Y,
            px: (PA.W * (0.25 + 0.08 * tight + 0.06 * show)) / flat.w,
            yaw: p.swingYaw,
            // A nose-up plane shows more of its top, so the camera looks down on it more (plus, not minus).
            elev: Math.max(0.25, Math.min(1.5, viewElev + (p.pitch + p.swingPitch) * 0.4)),
            roll: top ? p.bank : p.bank - ROLL_FOLLOW * foldBank(p.bank),
        };
        if (rolled) {
            // Keep the fuselage where it was: the rolled grid is taller, with the axis in its middle.
            const [ax, ay] = PA.modelToScreen(flat, pose, flat.w / 2, flat.l / 2, PA.ROLL_AXIS);
            pose.roll += p.spin - (turn / PA.ROLL_STEPS) * 2 * Math.PI;
            const [bx, by] = PA.modelToScreen(m, pose, m.w / 2, m.l / 2, m.h / 2);
            pose.sx += ax - bx;
            pose.sy += ay - by;
            if (g.settings.view === 'chase') {
                const perMetre = (FOCAL / CAM_BACK) * TRICK_SHOW;
                pose.sx += p.swingX * perMetre;
                pose.sy -= p.swingH * perMetre;
            }
        }
        // Where a point of the plane (in the unrolled model's voxels) is on the screen now.
        const ta = (turn / PA.ROLL_STEPS) * 2 * Math.PI, tc = Math.cos(ta), ts = Math.sin(ta);
        const spot = (x, y, z) => {
            if (!rolled)
                return PA.modelToScreen(m, pose, x, y, z);
            const dx = x - flat.w / 2, dz = z - PA.ROLL_AXIS;
            return PA.modelToScreen(m, pose, dx * tc + dz * ts + m.w / 2, y, dz * tc - dx * ts + m.h / 2);
        };
        PA.drawModel(ctx, m, pose);
        // Streams: the air rushes back past the plane, from nose to tail on the screen.
        const now = performance.now();
        const dt = Math.min(0.05, Math.max(0, (now - streamClock) / 1000));
        streamClock = now;
        if (!g.paused) {
            updateStreams(dt);
            updateRibbons(dt);
            // As the plane turns, the air it left behind slides out of the turn on the screen.
            let dYaw = lastPlaneYaw === null ? 0 : p.yaw - lastPlaneYaw;
            while (dYaw > Math.PI)
                dYaw -= 2 * Math.PI;
            while (dYaw < -Math.PI)
                dYaw += 2 * Math.PI;
            lastPlaneYaw = p.yaw;
            {
                const [lx, ly] = spot(0, flat.l / 2, 3);
                const [rx, ry] = spot(flat.w, flat.l / 2, 3);
                const ll = Math.hypot(rx - lx, ry - ly) || 1;
                const k = -dYaw * CURVE / ll;
                if (Math.abs(dYaw) < 0.2)
                    driftTrails((rx - lx) * k, (ry - ly) * k);
            }
            if (g.phase === 'flying') {
                const [nx, ny] = spot(flat.w / 2, 0, 3);
                const [bx2, by2] = spot(flat.w / 2, flat.l, 3);
                const bl = Math.hypot(bx2 - nx, by2 - ny) || 1;
                const backX = (bx2 - nx) / bl, backY = (by2 - ny) / bl;
                // Vapour from both wing tips in a tight turn or a show roll.
                const air = Math.max(tight, 0.75 * show);
                if (air > 0.4) {
                    const tips = glider ? [[0.5, 28, 4.5], [flat.w - 0.5, 28, 4.5]] : [[1.5, 14.5, 3.5], [34.5, 14.5, 3.5]];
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
                        if (r.length && r[r.length - 1].life < RIBBON_LIFE - 0.1)
                            r.push({ ...fresh, a: 0 });
                        r.push(fresh);
                    });
                }
                // Heat from the engines: a soft shimmer behind each, stronger with the boost.
                if (!glider) {
                    const boost = g.held.boost;
                    for (const ex of [13.5, 22.5]) {
                        if (!boost && Math.random() > 0.35)
                            continue;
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
                if (boost)
                    ctx.drawImage(tex.fire, x - r * 0.7, y + r * 0.4, r * 1.4, r * 2.4);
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
    function lensFlare(ctx, c) {
        const s = project(c, c.px + L.sun[0] * 8000, c.py + L.sun[1] * 8000, c.pz + L.sun[2] * 8000);
        if (!s || s[0] < -40 || s[0] > PA.W + 40 || s[1] < -40 || s[1] > PA.H + 40)
            return;
        ctx.globalAlpha = 0.6;
        glow(ctx, s[0], s[1], 36);
        ctx.globalAlpha = 1;
        const cx = PA.W / 2, cy = PA.H / 2;
        const steps = [[0.4, 8, 'rgba(255,220,160,0.12)'], [0.7, 5, 'rgba(180,220,255,0.12)'], [1.3, 13, 'rgba(255,190,220,0.09)']];
        ctx.globalCompositeOperation = 'lighter';
        for (const [k, r, col] of steps) {
            const x = s[0] + (cx - s[0]) * k, y = s[1] + (cy - s[1]) * k;
            ctx.fillStyle = col;
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalCompositeOperation = 'source-over';
    }
    function lockRing(ctx, g, c) {
        const t = g.lock.target;
        if (!t || g.lock.progress <= 0)
            return;
        const q = project(c, t.X, PA.altOf(t), t.Z);
        if (!q)
            return;
        const r = 30 - g.lock.progress * 16;
        ctx.strokeStyle = 'rgba(20,24,40,0.7)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(q[0], q[1], r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = g.lock.progress >= 1 ? '#ff6b6b' : '#ffe08a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(q[0], q[1], r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * g.lock.progress);
        ctx.stroke();
    }
    // The tag: a ring round the plane that closes in as the enemy missile nears.
    function warnRing(ctx, g) {
        if (!g.tagged)
            return;
        const flash = Math.floor(g.time * 8) % 2 === 0;
        const k = Math.max(0, Math.min(1, g.tagDist / 900));
        const r = 22 + k * 84;
        ctx.strokeStyle = flash ? '#ff3b3b' : 'rgba(20,24,40,0.8)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(PA.W / 2, PA.H * PLANE_SCREEN_Y, r, 0, Math.PI * 2);
        ctx.stroke();
        // The red arrow to the radar that locked on (0 = straight ahead, which is up on the screen).
        if (g.tagArrow !== null) {
            const cx = PA.W / 2, cy = PA.H * PLANE_SCREEN_Y;
            const ring = Math.max(r, 46) + 10;
            const a = g.tagArrow;
            const sx = Math.sin(a), sy = -Math.cos(a);
            const tipX = cx + sx * (ring + 18), tipY = cy + sy * (ring + 18);
            const baseX = cx + sx * ring, baseY = cy + sy * ring;
            const px = -sy, py = sx;
            ctx.fillStyle = '#ff2d2d';
            ctx.strokeStyle = PA.INK;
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
    function arrow(ctx, x, y, vx, vy, color, label) {
        const len = Math.hypot(vx, vy);
        if (len < 2)
            return;
        const ex = x + vx, ey = y - vy;
        ctx.strokeStyle = PA.INK;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        ctx.strokeStyle = color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        const a = Math.atan2(-(ey - y), ex - x);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(ex, ey);
        ctx.lineTo(ex - 7 * Math.cos(a - 0.45), ey + 7 * Math.sin(a - 0.45));
        ctx.lineTo(ex - 7 * Math.cos(a + 0.45), ey + 7 * Math.sin(a + 0.45));
        ctx.closePath();
        ctx.fill();
        ctx.font = 'bold 10px system-ui, sans-serif';
        ctx.fillStyle = PA.INK;
        ctx.fillText(label, ex + 4, ey + 3);
    }
    function forces(ctx, g) {
        const p = g.plane;
        const x = PA.W / 2, y = PA.H * PLANE_SCREEN_Y - 12;
        const k = 1.9;
        arrow(ctx, x, y, 0, p.lift[1] * k, PA.COL.lift, 'lift');
        arrow(ctx, x, y, 0, p.weight[1] * k, PA.COL.weight, 'weight');
        arrow(ctx, x, y, 0, p.thrust[1] * k, PA.COL.thrust, 'thrust');
        arrow(ctx, x, y, p.drag[0] * k, 0, PA.COL.drag, 'drag');
    }
    // The cockpit: canopy struts and an instrument panel along the bottom.
    function cockpit(ctx, g) {
        const panelTop = PA.H * 0.84;
        const grad = ctx.createLinearGradient(0, panelTop, 0, PA.H);
        grad.addColorStop(0, '#45435a');
        grad.addColorStop(1, '#2a2938');
        ctx.fillStyle = grad;
        ctx.fillRect(0, panelTop, PA.W, PA.H - panelTop);
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillRect(0, panelTop, PA.W, 2);
        const gx = PA.W / 2, gy = panelTop + 16;
        ctx.strokeStyle = '#fffdfa';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(gx, gy, 10, 0, Math.PI * 2);
        ctx.stroke();
        ctx.save();
        ctx.translate(gx, gy);
        ctx.rotate(-g.plane.bank - g.plane.spin);
        ctx.beginPath();
        ctx.moveTo(-10, 0);
        ctx.lineTo(10, 0);
        ctx.stroke();
        ctx.restore();
        ctx.strokeStyle = '#2a2938';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(0, panelTop);
        ctx.lineTo(PA.W * 0.22, 0);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(PA.W, panelTop);
        ctx.lineTo(PA.W * 0.78, 0);
        ctx.stroke();
    }
    // How long each stage took on the last frame, in milliseconds (for tuning).
    PA.renderStats = { background: 0, objects: 0, total: 0, things: 0 };
    // Flak smoke in the pilot's view: a grey veil that fades as the smoke clears.
    function dazzleVeil(ctx, g) {
        if (g.dazzle <= 0)
            return;
        ctx.setTransform(PA.RES, 0, 0, PA.RES, 0, 0);
        ctx.globalAlpha = Math.min(0.85, g.dazzle);
        ctx.fillStyle = '#d8d2c6';
        ctx.fillRect(0, 0, PA.W, PA.H);
        ctx.globalAlpha = 1;
    }
    // Weather over the picture: rain streaks and a grey veil, a tan veil for dust, a white flash.
    function weatherOverlay(ctx, g) {
        ctx.setTransform(PA.RES, 0, 0, PA.RES, 0, 0); // the veils cover the whole layout, whatever came before
        if (WX.rain) {
            ctx.fillStyle = 'rgba(60,72,96,' + (0.1 + 0.12 * WX.storm).toFixed(3) + ')';
            ctx.fillRect(0, 0, PA.W, PA.H);
            ctx.strokeStyle = 'rgba(214,226,242,0.6)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            for (let k = 0; k < 110; k++) {
                const x = Math.random() * PA.W, y = Math.random() * PA.H;
                ctx.moveTo(x, y);
                ctx.lineTo(x - 3, y + 9);
            }
            ctx.stroke();
        }
        if (WX.dust) {
            ctx.fillStyle = "rgba(214,180,128,0.32)";
            ctx.fillRect(0, 0, PA.W, PA.H);
        }
        if (g.flashT > 0) {
            ctx.fillStyle = 'rgba(255,255,250,' + Math.min(0.9, g.flashT * 1.5).toFixed(3) + ')';
            ctx.fillRect(0, 0, PA.W, PA.H);
        }
    }
    function render(ctx, g) {
        const t0 = performance.now();
        PA.cacheFrame();
        ctx.imageSmoothingEnabled = false;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        const c = makeCam(g);
        setLight(g);
        updateClouds(g.time, c.px, c.pz);
        setCloudShadow();
        paintBackground(ctx, g, c);
        const t1 = performance.now();
        // Everything from here is drawn in layout units (480×270), scaled up to the canvas.
        ctx.setTransform(PA.RES, 0, 0, PA.RES, 0, 0);
        objects(ctx, g, c);
        birds(ctx, g, c);
        const t2 = performance.now();
        const droneMode = g.settings.mode === 'drone';
        if ((g.settings.view !== 'cockpit' || droneMode) && g.mission.hoops.length > 0)
            rings(ctx, g, c);
        tracers(ctx, c, g.shots, 'rgba(255,236,150,0.95)', 0.35);
        tracers(ctx, c, g.shells, 'rgba(255,150,90,0.9)', 0.5);
        missiles(ctx, g, c);
        puffs(ctx, g, c);
        lockRing(ctx, g, c);
        if (droneMode) {
            if (g.settings.view !== 'cockpit')
                droneSelf(ctx, g, c);
        }
        else if (g.settings.view !== 'cockpit') {
            plane(ctx, g, c);
        }
        lensFlare(ctx, c);
        warnRing(ctx, g);
        if (g.settings.view === 'cockpit') {
            if (droneMode)
                fpvOverlay(ctx);
            else
                cockpit(ctx, g);
        }
        if (g.settings.forces)
            forces(ctx, g);
        dazzleVeil(ctx, g);
        weatherOverlay(ctx, g);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(textures().vignette, 0, 0);
        const t3 = performance.now();
        PA.renderStats.background = PA.renderStats.background * 0.9 + (t1 - t0) * 0.1;
        // A slow device paints the ground every other column; a fast one goes back to every pixel.
        if (!halfGround && PA.renderStats.background > 15)
            halfGround = true;
        else if (halfGround && PA.renderStats.background < 6)
            halfGround = false;
        PA.renderStats.objects = PA.renderStats.objects * 0.9 + (t2 - t1) * 0.1;
        PA.renderStats.total = PA.renderStats.total * 0.9 + (t3 - t0) * 0.1;
    }
    PA.render = render;
})(PA || (PA = {}));
// The radar: a circle centred on the plane, turned to the heading. Each dot is a
// thing in the world, coloured by what it is. Range rings at 400, 800 and 1200 m.
var PA;
(function (PA) {
    const RANGE = 1200;
    const DOT = {
        army: '#ff6b6b',
        farm: '#b9dea6',
        town: '#8fd3f0',
        airfield: '#b48cf0',
        port: '#3d8bff',
        rail: '#8a6a4a',
        air: '#8fe0bd',
    };
    function radar(ctx, g, size) {
        var _a, _b;
        const c = size / 2, R = size / 2 - 3;
        ctx.clearRect(0, 0, size, size);
        ctx.save();
        ctx.beginPath();
        ctx.arc(c, c, R, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,253,247,0.92)';
        ctx.fill();
        ctx.clip();
        ctx.strokeStyle = 'rgba(47,45,61,0.25)';
        ctx.lineWidth = 1;
        for (const r of [400, 800, 1200]) {
            ctx.beginPath();
            ctx.arc(c, c, (r / RANGE) * R, 0, Math.PI * 2);
            ctx.stroke();
        }
        const p = g.plane;
        const sinY = Math.sin(p.yaw), cosY = Math.cos(p.yaw);
        const place = (X, Z) => {
            const dx = X - p.X, dz = Z - p.Z;
            const f = dx * sinY + dz * cosY; // ahead
            const r = dx * cosY - dz * sinY; // to the right
            if (Math.hypot(f, r) > RANGE)
                return null;
            return [c + (r / RANGE) * R, c - (f / RANGE) * R];
        };
        // Mission targets beyond the rim, and the next training dot or ring: an arrow on the rim toward each.
        const rim = g.mission.targets.filter(t => t.alive && g.countsForObjective(t));
        const nextHoop = g.mission.hoops.find(h => !h.passed);
        if (nextHoop && !g.race)
            rim.push(nextHoop);
        for (const t of rim) {
            if (place(t.X, t.Z))
                continue;
            const dx = t.X - p.X, dz = t.Z - p.Z;
            const f = dx * sinY + dz * cosY;
            const r = dx * cosY - dz * sinY;
            const ang = Math.atan2(r, f); // from straight ahead, clockwise
            const ex = c + Math.sin(ang) * (R - 8), ey = c - Math.cos(ang) * (R - 8);
            ctx.save();
            ctx.translate(ex, ey);
            ctx.rotate(ang);
            ctx.fillStyle = '#ffe08a';
            ctx.strokeStyle = PA.INK;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(7, 0);
            ctx.lineTo(-5, -5);
            ctx.lineTo(-5, 5);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.restore();
        }
        // A flying thing is a triangle with its sharp point on its heading, so you can read where it is going.
        const tri = g.felix ? 9 : 6;
        for (const t of g.mission.targets) {
            if (!t.alive || t.h === undefined)
                continue;
            const q = place(t.X, t.Z);
            if (!q)
                continue;
            let heading;
            if (t.faction === 'enemy')
                heading = (_a = t.vH) !== null && _a !== void 0 ? _a : 0;
            else if (t.orbit)
                heading = Math.atan2(-Math.sin(t.orbit.ang), Math.cos(t.orbit.ang));
            else
                heading = (_b = t.vH) !== null && _b !== void 0 ? _b : 0;
            // Turn the heading into a direction on the radar (up is the plane's nose).
            const rel = heading - p.yaw;
            const dx2 = Math.sin(rel), dy2 = -Math.cos(rel);
            const px = q[0], py = q[1];
            const tipX = px + dx2 * tri, tipY = py + dy2 * tri;
            const bx = px - dx2 * tri * 0.6, by = py - dy2 * tri * 0.6;
            const perpX = -dy2 * tri * 0.55, perpY = dx2 * tri * 0.55;
            ctx.fillStyle = t.faction === 'enemy' ? '#ff3b3b' : '#3d8bff';
            ctx.strokeStyle = PA.INK;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(tipX, tipY);
            ctx.lineTo(bx + perpX, by + perpY);
            ctx.lineTo(bx - perpX, by - perpY);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
        }
        for (const t of g.mission.targets) {
            if (!t.alive || t.h !== undefined)
                continue;
            const q = place(t.X, t.Z);
            if (!q)
                continue;
            const info = PA.KINDS[t.kind];
            const gunner = info && info.gun;
            ctx.fillStyle = t.faction === 'enemy' ? '#ff6b6b' : gunner ? '#ffb02e' : DOT[info ? info.group : 'army'];
            ctx.fillRect(Math.round(q[0]) - 2, Math.round(q[1]) - 2, 4, 4);
        }
        const inOrder = !g.race && PA.isOrderedGoal(g.missionSpec.goal);
        g.mission.hoops.forEach((h, idx) => {
            if (h.passed)
                return;
            const q = place(h.X, h.Z);
            if (!q)
                return;
            if (!inOrder) {
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(Math.round(q[0]) - 1, Math.round(q[1]) - 1, 3, 3);
                return;
            }
            // Training in order: each one is numbered; the next one is lit.
            const next = idx === g.mission.hoops.findIndex(x => !x.passed);
            ctx.fillStyle = next ? '#ffe94a' : '#ffffff';
            ctx.strokeStyle = PA.INK;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(q[0], q[1], next ? 5 : 3.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            if (next || idx < 9) {
                ctx.font = 'bold 9px system-ui, sans-serif';
                ctx.fillStyle = PA.INK;
                ctx.fillText(String(idx + 1), q[0] + 6, q[1] + 3);
            }
        });
        // The plane: a point at the centre, pointing up (the heading).
        ctx.fillStyle = PA.INK;
        ctx.beginPath();
        ctx.moveTo(c, c - 7);
        ctx.lineTo(c - 5, c + 5);
        ctx.lineTo(c + 5, c + 5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        ctx.strokeStyle = PA.INK;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(c, c, R, 0, Math.PI * 2);
        ctx.stroke();
    }
    PA.radar = radar;
})(PA || (PA = {}));
// Boot: the page, the controls (touch stick, fixed stick, rudder, throttle, keys, action buttons), the fading
// settings gear, the HUD, the settings drawer, opt-in errors, and the frame loop.
var PA;
(function (PA) {
    const SETTINGS_KEY = 'pa_warthog.settings';
    const DEFAULTS = {
        mode: 'glider', control: 'drag', pullBack: 1, view: 'chase', difficulty: 'felix', sound: 1,
        volMusic: 20, volGun: 25, volTurn: 25, volWarn: 60,
        forces: 0, flightHelp: 1, safeFlight: 1, invincible: 0, graphics: 3, autoReload: 1,
        enemyWave: 1, allies: 1, showErrors: 0, droneKind: 'camera', stickMode: 'mode2',
        ringSize: 1, ringHeight: 1,
    };
    const VIEW_ORDER = ['chase', 'top', 'cockpit'];
    const TUTORIAL_KEY = 'pa_warthog.tutorialSeen';
    const DEAD = 0.06; // a small dead zone around the centre
    const STICK_REACH = 1.25; // the fixed stick is at full travel at 80% of its radius
    const KEY_PRESS = 3.5; // how fast a held key moves the stick, in full travels per second
    const KEY_RELEASE = 7;
    const GEAR_SECONDS = 2000; // the settings gear fades after this long untouched
    const $ = (id) => {
        const el = document.getElementById(id);
        if (!el)
            throw new Error('missing #' + id);
        return el;
    };
    const errors = [];
    function logError(message) {
        errors.push(new Date().toLocaleTimeString() + '  ' + message);
        renderErrors();
    }
    function renderErrors() {
        const box = $('errorsPanel');
        box.hidden = !settings.showErrors;
        box.textContent = errors.length ? errors.join('\n') : 'No problems so far.';
    }
    function loadSettings() {
        try {
            return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') };
        }
        catch (e) {
            return { ...DEFAULTS };
        }
    }
    function saveSettings() {
        try {
            localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
        }
        catch (e) {
            logError('Could not save settings on this device: ' + String(e));
        }
    }
    const settings = loadSettings();
    const sound = new PA.Sound();
    sound.enabled = settings.sound === 1;
    let game;
    // Input sources. The one in use wins: the touch stick, then the fixed stick, then the keys.
    const keys = { up: false, down: false, left: false, right: false, rudderL: false, rudderR: false };
    let pedal = 0; // the on-screen rudder, -1 … 1
    let dragAxes = null;
    let stickAxes = null;
    let dragId = -1;
    let stickId = -1;
    function applyBodyClasses() {
        document.body.classList.toggle('glider', settings.mode === 'glider');
        document.body.classList.toggle('jet', settings.mode === 'jet');
        document.body.classList.toggle('drone', settings.mode === 'drone');
        document.body.classList.toggle('joy', settings.control === 'stick');
        document.body.classList.toggle('manual', settings.flightHelp !== 1);
    }
    // The sound sliders, as 0-1 values for the audio channels.
    function applySound() {
        sound.enabled = settings.sound === 1;
        sound.setVolumes({
            music: settings.volMusic / 100,
            gun: settings.volGun / 100,
            turn: settings.volTurn / 100,
            warn: settings.volWarn / 100,
        });
    }
    function renderSettings() {
        document.querySelectorAll('.seg').forEach(seg => {
            const key = seg.dataset.key;
            const v = String(settings[key]);
            seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
        });
        $('showErrors').checked = settings.showErrors === 1;
        applyBodyClasses();
        renderErrors();
        renderDroneHints();
    }
    // ---- Drone flight: settings text, two sticks, keys, best times ----------------
    const STICK_TEXT = {
        mode2: 'Mode 2 (most common): left stick = throttle (up/down) and yaw (turn); right stick = pitch (forward/back) and roll (sideways).',
        mode1: 'Mode 1 (older, common in the UK and Japan): left stick = pitch and yaw; right stick = throttle and roll.',
        mode3: 'Mode 3 (Mode 2 the other way round, for left hands): left stick = pitch and roll; right stick = throttle and yaw.',
    };
    const ASSIST_TEXT = {
        gps: 'GPS holds it still: push to fly, let go and it brakes to a hover. Throttle stick up climbs, down sinks.',
        althold: 'It holds its height; the stick tilts it. Let go and it levels out but drifts on.',
        none: 'Angle mode, no help: the throttle stays where you leave it (about a quarter holds a hover) and you fly the height yourself.',
    };
    function renderDroneHints() {
        const kind = settings.droneKind || 'camera';
        const spec = PA.DRONES[kind];
        $('droneHint').textContent = spec.label + ', ' + spec.size + '. ' + ASSIST_TEXT[spec.assist] + bestText(kind);
        $('stickHint').textContent = STICK_TEXT[settings.stickMode || 'mode2'] + ' Keys: W A S D = left stick, arrows = right stick.';
        const map = sticksLabels(settings.stickMode || 'mode2');
        $('padLabelL').textContent = map[0];
        $('padLabelR').textContent = map[1];
    }
    function sticksLabels(mode) {
        if (mode === 'mode1')
            return ['pitch · yaw', 'throttle · roll'];
        if (mode === 'mode3')
            return ['pitch · roll', 'throttle · yaw'];
        return ['throttle · yaw', 'pitch · roll'];
    }
    function bestKey(kind) {
        return 'pa_warthog.best.' + kind;
    }
    function loadBest(kind) {
        try {
            return Number(localStorage.getItem(bestKey(kind))) || 0;
        }
        catch (e) {
            return 0;
        }
    }
    function saveBest(kind, t) {
        try {
            localStorage.setItem(bestKey(kind), String(t));
        }
        catch (e) { /* this visit only */ }
    }
    function bestText(kind) {
        const b = loadBest(kind);
        return b ? ' Best race: ' + clock(b) + '.' : '';
    }
    function clock(t) {
        const m = Math.floor(t / 60), s = t - m * 60;
        return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
    }
    function ordinal(n) {
        return n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th');
    }
    // The pads: x and y from -1 to 1. Letting go springs back to the middle, except the
    // racer's throttle, which stays where it was left (as a real throttle stick does).
    const pads = { lx: 0, ly: 0, rx: 0, ry: 0 };
    let racerThrottle = -1; // -1 bottom … +1 top, on the throttle side
    const downKeys = new Set();
    function racerMode() {
        return settings.mode === 'drone' && PA.DRONES[settings.droneKind || 'camera'].assist === 'none';
    }
    function bindPads() {
        for (const side of ['L', 'R']) {
            const pad = $('pad' + side);
            const knob = $('knob' + side);
            let id = -1;
            const isThrottle = () => racerMode() && PA.throttleSide(settings.stickMode || 'mode2') === (side === 'L' ? 'left' : 'right');
            const show = () => {
                const x = side === 'L' ? pads.lx : pads.rx, y = side === 'L' ? pads.ly : pads.ry;
                const r = pad.getBoundingClientRect().width / 2;
                knob.style.transform = `translate(${x * r * 0.62}px, ${-y * r * 0.62}px)`;
            };
            const move = (e) => {
                const r = pad.getBoundingClientRect();
                const x = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (r.width / 2)));
                const y = Math.max(-1, Math.min(1, -(e.clientY - (r.top + r.height / 2)) / (r.height / 2)));
                if (side === 'L') {
                    pads.lx = dz(x);
                    pads.ly = isThrottle() ? y : dz(y);
                }
                else {
                    pads.rx = dz(x);
                    pads.ry = isThrottle() ? y : dz(y);
                }
                if (isThrottle())
                    racerThrottle = y;
                show();
            };
            pad.addEventListener('pointerdown', e => { e.preventDefault(); sound.unlock(); id = e.pointerId; capture(pad, e.pointerId); move(e); });
            pad.addEventListener('pointermove', e => { if (e.pointerId === id)
                move(e); });
            const end = (e) => {
                if (e.pointerId !== id)
                    return;
                id = -1;
                if (side === 'L') {
                    pads.lx = 0;
                    pads.ly = isThrottle() ? racerThrottle : 0;
                }
                else {
                    pads.rx = 0;
                    pads.ry = isThrottle() ? racerThrottle : 0;
                }
                show();
            };
            pad.addEventListener('pointerup', end);
            pad.addEventListener('pointercancel', end);
        }
        window.addEventListener('keydown', e => downKeys.add(e.code));
        window.addEventListener('keyup', e => downKeys.delete(e.code));
        window.addEventListener('blur', () => downKeys.clear());
    }
    // The sticks this frame: the pads, with the keyboard added on top.
    function resolvePads(dt) {
        const k = (c) => (downKeys.has(c) ? 1 : 0);
        const kl = { x: k('KeyD') - k('KeyA'), y: k('KeyW') - k('KeyS') };
        const kr = { x: k('ArrowRight') - k('ArrowLeft'), y: k('ArrowUp') - k('ArrowDown') };
        const out = { lx: pads.lx || kl.x, ly: pads.ly || kl.y, rx: pads.rx || kr.x, ry: pads.ry || kr.y };
        if (racerMode()) {
            // The racer's throttle keys move the throttle and leave it there.
            const left = PA.throttleSide(settings.stickMode || 'mode2') === 'left';
            const ky = left ? kl.y : kr.y;
            if (ky) {
                racerThrottle = Math.max(-1, Math.min(1, racerThrottle + ky * dt * 1.2));
                if (left)
                    pads.ly = racerThrottle;
                else
                    pads.ry = racerThrottle;
            }
            if (left)
                out.ly = pads.ly = racerThrottle;
            else
                out.ry = pads.ry = racerThrottle;
        }
        return out;
    }
    let bestSaved = false;
    function raceHud() {
        const g = game;
        const r = g.race;
        const bar = $('raceBar'), cd = $('countdown');
        if (!r) {
            bar.hidden = true;
            cd.hidden = true;
            return;
        }
        bar.hidden = false;
        const gates = g.mission.hoops.length;
        bar.textContent = r.finished ? 'Finished ' + ordinal(r.place) + ' · ' + clock(r.time)
            : 'Lap ' + Math.min(r.lap, r.laps) + '/' + r.laps + ' · gate ' + (r.next + 1) + '/' + gates + ' · ' + clock(r.time) + ' · ' + ordinal(r.place) + ' of ' + (g.rivals.length + 1);
        cd.hidden = !(r.countdown > 0 || r.time < 0.8);
        cd.textContent = r.countdown > 0 ? String(Math.ceil(r.countdown)) : 'GO!';
        if (r.finished && !bestSaved && g.settings.mode === 'drone') {
            bestSaved = true;
            const kind = g.drone.kind;
            const best = loadBest(kind);
            if (!best || r.time < best)
                saveBest(kind, r.time);
            renderDroneHints();
        }
        if (!r.finished)
            bestSaved = false;
    }
    function onSeg(key, value) {
        if (key === 'mode' || key === 'control' || key === 'view' || key === 'difficulty' || key === 'droneKind' || key === 'stickMode') {
            settings[key] = value;
        }
        else {
            settings[key] = +value;
        }
        if (key === 'sound')
            applySound();
        saveSettings();
        renderSettings();
        if (key === 'mode' || key === 'droneKind')
            restart();
        // The ring settings rebuild the same flight (same seed, score and supplies kept), so they show at once.
        if ((key === 'ringSize' || key === 'ringHeight') && game.settings.mode === 'jet')
            game.newFlight(game.seed, true, false);
        if (key === 'control' || key === 'pullBack' || key === 'flightHelp')
            releaseSticks();
    }
    function restart() {
        game.settings = settings;
        racerThrottle = -1;
        pads.lx = pads.ly = pads.rx = pads.ry = 0;
        game.newFlight(Math.floor(Math.random() * 100000));
        $('overlay').hidden = true;
    }
    // Capture can fail for a pointer the browser no longer tracks; that is not a reason to stop.
    function capture(el, id) {
        try {
            el.setPointerCapture(id);
        }
        catch (e) {
            // Ignored: the pointer still reaches the element through its events.
        }
    }
    // ---- Keys -------------------------------------------------------------
    const keyMap = {
        ArrowUp: 'up', KeyW: 'up',
        ArrowDown: 'down', KeyS: 'down',
        ArrowLeft: 'left', KeyA: 'left',
        ArrowRight: 'right', KeyD: 'right',
        Space: 'fire',
        ShiftLeft: 'boost', ShiftRight: 'boost',
        KeyM: 'missile',
        KeyC: 'chaff',
        KeyV: 'view',
        KeyB: 'barrel', KeyT: 'side',
        KeyQ: 'rudderL', KeyE: 'rudderR',
        KeyR: 'thrUp', KeyF: 'thrDown',
    };
    // Typing in a box (a note, the sign-in) is not flying.
    function typing(e) {
        return e.target instanceof Element && !!e.target.closest('textarea, input:not([type="range"]):not([type="checkbox"])');
    }
    function bindKeys() {
        window.addEventListener('keydown', e => {
            const k = keyMap[e.code];
            if (!k || typing(e))
                return;
            e.preventDefault();
            if (k === 'view') {
                cycleView();
            }
            else if (k === 'thrUp' || k === 'thrDown') {
                setThrottle(game.throttleSet + (k === 'thrUp' ? 0.1 : -0.1));
            }
            else if (k === 'barrel' || k === 'side') {
                if (!e.repeat)
                    game.trick(k);
            }
            else if (k === 'chaff') {
                if (!e.repeat)
                    game.fireChaff();
            }
            else if (k === 'fire' || k === 'boost' || k === 'missile') {
                sound.unlock();
                game.held[k] = true;
            }
            else {
                keys[k] = true;
            }
        });
        window.addEventListener('keyup', e => {
            const k = keyMap[e.code];
            if (!k)
                return;
            if (k === 'fire' || k === 'boost' || k === 'missile')
                game.held[k] = false;
            else if (k === 'thrUp' || k === 'thrDown' || k === 'view' || k === 'chaff' || k === 'barrel' || k === 'side')
                return;
            else
                keys[k] = false;
        });
        window.addEventListener('blur', () => {
            keys.up = keys.down = keys.left = keys.right = keys.rudderL = keys.rudderR = false;
            game.held.fire = game.held.boost = game.held.missile = false;
            releaseSticks();
        });
    }
    // The camera views in turn: chase, top-down, cockpit (also the V key).
    function cycleView() {
        const next = VIEW_ORDER[(VIEW_ORDER.indexOf(settings.view) + 1) % VIEW_ORDER.length];
        settings.view = next;
        saveSettings();
        renderSettings();
    }
    const IGNORE = '.actions, .tricks, .stick, .throttle, .rudder, .pad, #gear, .gearHot, .drawer, .errorsPanel, .tutorial, button, input, label';
    // The dead zone around the centre, for the drone's pads.
    function dz(v) {
        if (Math.abs(v) < DEAD)
            return 0;
        return Math.sign(v) * (Math.abs(v) - DEAD) / (1 - DEAD);
    }
    // The stick's lean (-1 … 1 each way, + right and + down the screen) as what the plane is asked to do.
    // How the bank answers the stick is shaped in one place, flight.ts, not here.
    function axesFromLean(dx, dy) {
        const reach = (v) => dz(Math.max(-1, Math.min(1, v)));
        return { yaw: reach(dx), pitch: reach(settings.pullBack === 1 ? dy : -dy) };
    }
    // ---- Touch stick: it appears under the finger, anywhere on the view -----
    // Where the finger lands is the centre, so a touch never jerks the plane. Past the edge the
    // centre trails along behind the finger, so turning back answers at once.
    function bindDrag() {
        const play = $('play');
        const ring = $('float');
        const knob = $('floatKnob');
        let ox = 0, oy = 0;
        const radius = () => Math.max(56, Math.min(120, Math.min(window.innerWidth, window.innerHeight) * 0.16));
        const move = (e) => {
            const r = radius();
            ox = Math.max(e.clientX - r, Math.min(e.clientX + r, ox));
            oy = Math.max(e.clientY - r, Math.min(e.clientY + r, oy));
            const dx = e.clientX - ox, dy = e.clientY - oy;
            dragAxes = axesFromLean(dx / r, dy / r);
            ring.style.width = ring.style.height = 2 * r + 'px';
            ring.style.transform = `translate(${ox - r}px, ${oy - r}px)`;
            knob.style.transform = `translate(${dx}px, ${dy}px)`;
        };
        play.addEventListener('pointerdown', e => {
            if (settings.control !== 'drag' || settings.mode === 'drone' || dragId !== -1)
                return;
            if (e.target.closest(IGNORE))
                return;
            sound.unlock();
            dragId = e.pointerId;
            capture(play, e.pointerId);
            ox = e.clientX;
            oy = e.clientY;
            move(e);
            ring.hidden = false;
        });
        play.addEventListener('pointermove', e => {
            if (e.pointerId === dragId)
                move(e);
        });
        const end = (e) => {
            if (e.pointerId !== dragId)
                return;
            dragId = -1;
            dragAxes = null;
            ring.hidden = true;
        };
        play.addEventListener('pointerup', end);
        play.addEventListener('pointercancel', end);
    }
    // Lets go of every stick and pedal (finger up, a new steering setting, or the window losing focus).
    function releaseSticks() {
        dragAxes = null;
        stickAxes = null;
        dragId = -1;
        stickId = -1;
        pedal = 0;
        $('float').hidden = true;
        $('knob').style.transform = '';
        $('rudderKnob').style.transform = '';
    }
    // ---- Fixed stick (lower left) -----------------------------------------
    function bindStick() {
        const stick = $('stick');
        const knob = $('knob');
        const move = (e) => {
            const r = stick.getBoundingClientRect();
            const radius = r.width / 2;
            let dx = (e.clientX - r.left - radius) / radius, dy = (e.clientY - r.top - radius) / radius;
            const len = Math.hypot(dx, dy);
            if (len > 1) {
                dx /= len;
                dy /= len;
            }
            knob.style.transform = `translate(${dx * radius * 0.6}px, ${dy * radius * 0.6}px)`;
            // Full travel a little inside the rim, so a corner gives nearly full bank and full pull together.
            stickAxes = axesFromLean(dx * STICK_REACH, dy * STICK_REACH);
        };
        stick.addEventListener('pointerdown', e => {
            if (stickId !== -1)
                return;
            sound.unlock();
            stickId = e.pointerId;
            capture(stick, e.pointerId);
            move(e);
        });
        stick.addEventListener('pointermove', e => {
            if (e.pointerId === stickId)
                move(e);
        });
        const end = (e) => {
            if (e.pointerId !== stickId)
                return;
            stickId = -1;
            stickAxes = null;
            knob.style.transform = '';
        };
        stick.addEventListener('pointerup', end);
        stick.addEventListener('pointercancel', end);
    }
    // ---- Rudder pedals (jet with the flight helper off; Q and E on a keyboard) ---
    function bindRudder() {
        const bar = $('rudder');
        const knob = $('rudderKnob');
        let id = -1;
        const move = (e) => {
            const r = bar.getBoundingClientRect();
            const x = Math.max(-1, Math.min(1, (e.clientX - r.left - r.width / 2) / (r.width / 2)));
            pedal = dz(x);
            knob.style.transform = `translateX(${x * r.width * 0.36}px)`;
        };
        bar.addEventListener('pointerdown', e => {
            e.preventDefault();
            sound.unlock();
            id = e.pointerId;
            capture(bar, e.pointerId);
            move(e);
        });
        bar.addEventListener('pointermove', e => { if (e.pointerId === id)
            move(e); });
        const end = (e) => {
            if (e.pointerId !== id)
                return;
            id = -1;
            pedal = 0;
            knob.style.transform = '';
        };
        bar.addEventListener('pointerup', end);
        bar.addEventListener('pointercancel', end);
    }
    // ---- Throttle lever (jet with the flight helper off) -------------------
    function setThrottle(v) {
        game.throttleSet = Math.max(0, Math.min(1, v));
        showThrottle();
    }
    function showThrottle() {
        const pct = Math.round(game.throttleSet * 100);
        $('throttleFill').style.height = pct + '%';
        $('throttleGrip').style.bottom = pct + '%';
        $('throttleLabel').textContent = pct + '%';
    }
    function bindThrottle() {
        const lever = $('throttle');
        let id = -1;
        const move = (e) => {
            const r = lever.getBoundingClientRect();
            setThrottle(1 - (e.clientY - r.top) / r.height);
        };
        lever.addEventListener('pointerdown', e => {
            e.preventDefault();
            sound.unlock();
            id = e.pointerId;
            capture(lever, e.pointerId);
            move(e);
        });
        lever.addEventListener('pointermove', e => { if (e.pointerId === id)
            move(e); });
        const end = (e) => { if (e.pointerId === id)
            id = -1; };
        lever.addEventListener('pointerup', end);
        lever.addEventListener('pointercancel', end);
        showThrottle();
    }
    // ---- Action buttons (lower right) -------------------------------------
    function bindActions() {
        document.querySelectorAll('.actions button').forEach(b => {
            const k = b.dataset.k;
            b.addEventListener('pointerdown', e => {
                e.preventDefault();
                sound.unlock();
                capture(b, e.pointerId);
                wakeGear();
                if (k === 'chaff') {
                    game.fireChaff(); // one press, one burst of chaff
                    return;
                }
                game.held[k] = true;
            });
            const release = () => { if (k !== 'chaff')
                game.held[k] = false; };
            b.addEventListener('pointerup', release);
            b.addEventListener('pointercancel', release);
            b.addEventListener('lostpointercapture', release);
        });
    }
    // The show rolls (lower right, above the throttle): one press, one roll.
    function bindTricks() {
        document.querySelectorAll('.tricks button').forEach(b => {
            b.addEventListener('pointerdown', e => {
                e.preventDefault();
                sound.unlock();
                game.trick(b.dataset.trick);
            });
        });
    }
    // ---- Settings gear: fades in the jet view, after two seconds untouched ---
    let gearTimer = 0;
    function drawerOpen() {
        return !$('drawer').hidden;
    }
    function wakeGear() {
        const gear = $('gear');
        gear.classList.add('awake');
        window.clearTimeout(gearTimer);
        if (!drawerOpen()) {
            gearTimer = window.setTimeout(() => gear.classList.remove('awake'), GEAR_SECONDS);
        }
    }
    function bindGear() {
        const gear = $('gear');
        const drawer = $('drawer');
        const setOpen = (open) => {
            drawer.hidden = !open;
            game.paused = open;
            sound.setPaused(open);
            gear.setAttribute('aria-expanded', String(open));
            if (open) {
                window.clearTimeout(gearTimer);
                gear.classList.add('awake');
            }
            else {
                wakeGear();
            }
        };
        gear.addEventListener('click', () => setOpen(drawer.hidden));
        $('closeDrawer').addEventListener('click', () => setOpen(false));
        // A tap in the upper-right corner brings the gear back and opens the settings in one go.
        $('gearHot').addEventListener('pointerdown', e => {
            e.preventDefault();
            wakeGear();
            if (drawer.hidden)
                setOpen(true);
        });
        wakeGear();
    }
    // ---- HUD and messages -------------------------------------------------
    function hud() {
        const g = game;
        const p = g.plane;
        $('score').textContent = String(g.score);
        $('kills').textContent = String(g.kills);
        $('hoops').textContent = g.mission.hoops.length ? g.hoopsPassed + ' / ' + g.mission.hoops.length : '—';
        const hullLeft = Math.max(0, g.hull);
        $('hull').style.width = hullLeft + '%';
        // The colour follows how much is left (green, then amber, then red), so a full hull is green.
        $('hull').className = hullLeft > 60 ? 'ok' : hullLeft > 30 ? 'mid' : 'low';
        const stock = g.missileStock;
        $('ammo').textContent = g.felix ? '∞' : String(Math.floor(g.ammo));
        $('chaff').textContent = g.felix ? '∞' : String(g.chaff);
        $('tag').hidden = !g.tagged;
        $('tag').textContent = 'TAGGED ' + Math.round(g.tagDist) + ' m';
        const left = Math.max(0, g.objectiveGoal - g.objectiveDone);
        const card = $('missionCard');
        card.hidden = g.missionCard <= 0;
        const spec = g.missionSpec;
        $('missionTitle').textContent = 'Mission ' + g.missionNumber + ': ' + spec.name;
        $('missionBody').textContent = spec.brief + ' Arrows on the radar point to the targets.';
        $('objective').textContent = g.resupplied > 0 ? 'Mission complete! Everything restocked.' : objectiveText(g, left);
        $('endMission').hidden = g.settings.mode !== 'jet' || g.phase !== 'flying';
        const cool = Math.ceil(g.resupplyCool);
        $('reloadBtn').toggleAttribute('disabled', g.felix || cool > 0);
        $('reloadHint').textContent = g.felix ? 'Felix mode never runs out, so no reload is needed.'
            : cool > 0 ? 'The reload is ready again in ' + cool + ' s.'
                : 'Gun back to full, and two missiles back.';
        $('missile').textContent = stock + '/' + PA.MISSILE_MAX + (stock === 0 ? (settings.autoReload === 1 ? ' reloading' : ' empty') : '');
        const a = g.aim;
        $('gun').textContent = a.mode === 'air' ? 'air: straight'
            : a.mode === 'ground' ? (Math.abs(a.pitch) * 180 / Math.PI).toFixed(1) + '° down'
                : 'straight';
        $('sunTime').textContent = clockText(g.clock, g.light.el);
        $('speed').textContent = g.settings.mode === 'drone' ? Math.round(p.speed * 3.6) + ' km/h' : Math.round(p.speed * 1.94) + ' kt';
        $('alt').textContent = Math.round(p.h - PA.groundAt(p.X, p.Z)) + ' m';
        $('aoa').textContent = (p.alpha * 180 / Math.PI).toFixed(0) + '°';
        $('stall').hidden = !p.stalled || g.phase !== 'flying';
    }
    // What the objective line says for each kind of mission.
    function objectiveText(g, left) {
        const goal = g.missionSpec.goal;
        if (g.settings.mode === 'glider')
            return '';
        if (g.race) {
            const r = g.race;
            return 'Lap ' + Math.min(r.lap, r.laps) + ' of ' + r.laps + ' · gate ' + (r.next + 1) + ' of ' + g.mission.hoops.length + ' · ' + ordinal(r.place);
        }
        if (goal === 'battle')
            return battleText(g);
        if (PA.isOrderedGoal(goal)) {
            const n = g.mission.hoops.length;
            return (goal === 'dots' ? 'Dot ' : 'Ring ') + Math.min(n, g.hoopsPassed + 1) + ' of ' + n;
        }
        return 'Mission ' + g.missionNumber + ': ' + (goal === 'air' ? 'shoot down ' : 'destroy ') + left + ' more '
            + (goal === 'air' ? 'fighter' : goal === 'ship' ? 'ship' : 'ground target') + (left === 1 ? '' : 's');
    }
    // A battle level: the flag held, or the carrier's hits left to sink, the waves so far, and the clock.
    function battleText(g) {
        var _a;
        const bs = (_a = g.mission.battles) !== null && _a !== void 0 ? _a : [];
        if (bs.length === 0)
            return 'Mission ' + g.missionNumber;
        if (bs.every(b => b.result === 'won'))
            return 'Victory! The fight is ours.';
        if (bs.some(b => b.result === 'lost'))
            return 'Defeat. Flying the fight again.';
        // Many fights on one map (the free-for-all): a count, not a line for each.
        if (bs.length > 2) {
            const won = bs.filter(b => b.result === 'won').length;
            return won + ' of ' + bs.length + ' fights won · ' + Math.floor(bs[0].t / 60) + ' min · wave ' + Math.max(...bs.map(b => b.waves));
        }
        const parts = bs.map(b => {
            var _a;
            if (b.result === 'won')
                return 'won';
            if (b.kind === 'flag' && b.flag)
                return 'flag ' + Math.round(((b.flag.control + 45) / 90) * 100) + '% ours';
            if (b.target)
                return 'their carrier ' + Math.max(0, b.target.hp) + ' of ' + ((_a = b.target.maxHp) !== null && _a !== void 0 ? _a : b.target.hp) + ' hits';
            if (b.kind === 'raid' && b.raid)
                return b.raid.filter(t => t.alive).length + ' of ' + b.raid.length + ' transformers left';
            if (b.kind === 'convoy' && b.convoySide) {
                const left = g.mission.targets.filter(t => t.bid === b.id && t.side === b.convoySide && t.alive && PA.CONVOY_KINDS.includes(t.kind)).length;
                return b.convoySide === 'theirs' ? 'convoy ' + left + ' to stop' : 'merchants ' + left + ' to get through';
            }
            return 'battle';
        });
        return parts.join(' · ') + ' · ' + Math.floor(bs[0].t / 60) + ' min · wave ' + bs[0].waves;
    }
    // The solar clock in the readout: the time, and what the sun is doing.
    function clockText(hours, el) {
        const h = Math.floor(hours), m = Math.floor((hours - h) * 60);
        const word = el > 10 ? 'high sun' : el > 0 ? 'low sun, long shadows' : el > -12 ? 'dusk' : 'night';
        return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ' · ' + word;
    }
    function message() {
        const g = game;
        const p = g.plane;
        if (g.phase === 'crashed')
            return 'Hit! The plane blinks and carries on with a full repair.';
        if (g.phase !== 'flying')
            return '';
        if (g.settings.mode === 'drone') {
            const r = g.race;
            if (r && r.countdown > 0)
                return 'Get ready: ' + sticksLabels(settings.stickMode || 'mode2').join(' | ') + '.';
            if (r && r.crashes && r.time < 2)
                return 'Crashed! Back at the last gate, 3 seconds added.';
            const sp = g.drone.spec;
            if (sp.assist === 'none' && g.drone.h - PA.groundAt(g.drone.X, g.drone.Z) < 0.3)
                return 'Throttle up (about a quarter holds a hover), then tilt to fly.';
            return 'Fly the lit gate. ' + (sp.assist === 'gps' ? 'Let go and the drone stops.' : sp.assist === 'althold' ? 'It holds its height.' : 'The throttle is yours.');
        }
        if (g.tagged)
            return 'Missile on you! Hard turn to break it, or drop CHAFF.';
        if (g.dazzle > 0.3)
            return 'Flak! The smoke hides the view. Keep flying straight.';
        if (g.floorActive)
            return 'Safe flight: pulling up off the ground.';
        if (settings.invincible === 1)
            return 'Invincible: nothing can hurt you.';
        if (p.stalled)
            return 'Too steep! Ease the nose down to get the air flowing.';
        if (g.settings.mode === 'glider')
            return 'Fly through the rings.';
        if (g.missionSpec.goal === 'dots')
            return 'Fly roughly over the lit dot. No shooting, no hurry.';
        if (g.missionSpec.goal === 'rings')
            return 'Fly through the lit ring. Hold height and line up.';
        if (g.race && !g.race.finished)
            return 'Race: keep the lit gate in the middle of the screen.';
        if (p.vy < -2 && p.h - PA.groundAt(p.X, p.Z) < 25)
            return 'Losing height: nose up or hold BOOST.';
        return settings.flightHelp === 1 ? 'Lean left or right to turn. Let go and the plane levels itself.' : 'Roll, then pull to turn. Roll back to straighten up.';
    }
    function overlay() {
        const g = game;
        const box = $('overlay');
        if (g.phase !== 'landed') {
            box.hidden = true;
            return;
        }
        box.hidden = false;
        if (g.race) {
            const r = g.race;
            const best = g.settings.mode === 'drone' ? loadBest(g.drone.kind) : 0;
            $('ovTitle').textContent = 'Race finished: ' + ordinal(r.place) + '!';
            $('ovText').textContent = 'Time ' + clock(r.time) + (r.crashes ? ' (with ' + r.crashes + ' crash' + (r.crashes > 1 ? 'es' : '') + ')' : '') + (best ? '. Best ' + clock(best) : '') + '. ' + r.results.map((x, i) => (i + 1) + '. ' + x.name + ' ' + clock(x.time)).join('  ');
            $('again').textContent = g.settings.mode === 'jet' ? 'Next mission ▸' : 'Fly again';
            return;
        }
        $('again').textContent = 'Fly again';
        $('ovTitle').textContent = 'Landed!';
        $('ovText').textContent = 'Rings flown: ' + g.hoopsPassed + ' of ' + g.mission.hoops.length + '.';
    }
    // ---- Notes for improvement (drawer) -----------------------------------
    let noteSort = 'time';
    function noteItem() {
        if (game.phase === 'crashed')
            return 'Hit and carried on';
        if (game.phase === 'landed')
            return 'Glider landed';
        if (game.plane.stalled)
            return 'Stalled';
        return game.settings.mode === 'glider' ? 'Gliding' : 'Flying';
    }
    function renderNotes() {
        const all = PA.loadNotes();
        const list = PA.sortNotes(all, noteSort);
        const c = PA.statusCount(all);
        $('noteCounts').textContent = 'Open ' + c.open + ' · done ' + c.done + ' · closed ' + c.closed + ' (' + all.length + ' in all)';
        document.querySelectorAll('#noteSort button').forEach(b => b.classList.toggle('on', b.dataset.sort === noteSort));
        const box = $('noteList');
        box.textContent = '';
        if (!list.length) {
            const empty = document.createElement('p');
            empty.className = 'hint';
            empty.textContent = 'No notes yet. Write one above while you play.';
            box.appendChild(empty);
            return;
        }
        for (const n of list) {
            const row = document.createElement('div');
            row.className = 'noteRow ' + n.status;
            const head = document.createElement('div');
            head.className = 'noteHead';
            head.textContent = n.identifier + ' · ' + n.sub + ' · ' + n.item;
            const body = document.createElement('p');
            body.className = 'noteBody';
            body.textContent = n.description;
            const ids = document.createElement('p');
            ids.className = 'noteIds';
            ids.textContent = Object.keys(n.ids).map(k => k + ' ' + n.ids[k]).join(' · ');
            const seg = document.createElement('div');
            seg.className = 'seg noteStatus';
            for (const st of ['open', 'done', 'closed']) {
                const b = document.createElement('button');
                b.type = 'button';
                b.textContent = st;
                b.dataset.id = n.identifier;
                b.dataset.status = st;
                b.classList.toggle('on', n.status === st);
                seg.appendChild(b);
            }
            row.append(head, body, ids, seg);
            box.appendChild(row);
        }
    }
    function renderNoteIndex() {
        const box = $('noteIndex');
        box.textContent = '';
        for (const e of PA.INDEX) {
            const p = document.createElement('p');
            p.textContent = e.code + ' · ' + e.name + ': ' + e.meaning + (e.unit ? ' (' + e.unit + ')' : '');
            box.appendChild(p);
        }
    }
    function saveNoteFromScreen() {
        const text = $('noteText');
        if (!text.value.trim()) {
            $('noteHint').textContent = 'Type what should change first.';
            return;
        }
        const note = PA.addNote(text.value, noteItem(), PA.subProject(settings), PA.snapshot(game, settings));
        text.value = '';
        $('noteHint').textContent = 'Saved as ' + note.identifier + ' on this device.';
        renderNotes();
    }
    async function copyNotes() {
        const lines = PA.loadNotes().map(n => [n.identifier, n.status, n.project, n.sub, n.item, n.time, n.description,
            Object.keys(n.ids).map(k => k + '=' + n.ids[k]).join(' ')].join(' | '));
        const text = lines.join('\n') || 'No notes yet.';
        try {
            await navigator.clipboard.writeText(text);
            $('noteHint').textContent = 'Copied ' + lines.length + ' note(s).';
        }
        catch (e) {
            $('noteHint').textContent = 'Could not copy here. Select the list and copy it by hand.';
        }
    }
    // Sliders: each one sets its setting at once and shows its value.
    function bindSliders() {
        document.querySelectorAll('input[type="range"][data-key]').forEach(input => {
            const key = input.dataset.key;
            const label = document.getElementById(input.id + 'Value');
            input.value = String(settings[key]);
            const names = input.dataset.labels ? input.dataset.labels.split('|') : null;
            const show = () => {
                if (!label)
                    return;
                label.textContent = names ? names[+input.value - 1] + ' (' + input.value + ')' : input.value + (input.dataset.unit || '');
            };
            show();
            input.addEventListener('input', () => {
                settings[key] = +input.value;
                saveSettings();
                applySound();
                show();
            });
        });
    }
    function bindNotes() {
        $('noteSave').addEventListener('click', saveNoteFromScreen);
        $('noteCopy').addEventListener('click', () => void copyNotes());
        document.querySelectorAll('#noteSort button').forEach(b => {
            b.addEventListener('click', () => {
                noteSort = b.dataset.sort;
                renderNotes();
            });
        });
        $('noteList').addEventListener('click', e => {
            const t = e.target;
            if (t.tagName !== 'BUTTON' || !t.dataset.id)
                return;
            PA.setStatus(t.dataset.id, t.dataset.status);
            renderNotes();
        });
        renderNoteIndex();
        renderNotes();
        bindSliders();
    }
    // ---- Family database sign-in (drawer) ---------------------------------
    function setFamilyStatus(text, ok) {
        const el = $('familyStatus');
        el.textContent = text;
        el.classList.toggle('bad', !ok);
    }
    function renderFamily() {
        const s = PA.loadSession();
        $('familyIn').hidden = !!s;
        $('familyOut').hidden = !s;
        if (s)
            setFamilyStatus('Signed in as ' + s.email + '. Scores can be saved to the family database.', true);
        else
            setFamilyStatus('Not signed in: this device only.', true);
    }
    async function familySignIn() {
        const email = $('familyEmail').value.trim();
        const password = $('familyPassword').value;
        $('familyPassword').value = '';
        if (!email || !password) {
            setFamilyStatus('Type the family email and password first.', false);
            return;
        }
        setFamilyStatus('Signing in…', true);
        try {
            await PA.signIn(email, password);
            renderFamily();
        }
        catch (e) {
            setFamilyStatus(String(e.message || e), false);
        }
    }
    async function familyCheck() {
        setFamilyStatus('Checking…', true);
        const r = await PA.checkSession();
        setFamilyStatus(r.message, r.ok);
    }
    // ---- First-run tutorial (shown once per device) -----------------------
    function tutorialSeen() {
        try {
            return localStorage.getItem(TUTORIAL_KEY) === '1';
        }
        catch (e) {
            return true;
        }
    }
    function showTutorial() {
        if (tutorialSeen())
            return;
        const card = $('tutorial');
        card.hidden = false;
        card.addEventListener('pointerdown', () => {
            card.hidden = true;
            try {
                localStorage.setItem(TUTORIAL_KEY, '1');
            }
            catch (e) {
                // Not saved on this device: it may show again next time, which is fine.
            }
        }, { once: true });
    }
    // ---- Frame loop -------------------------------------------------------
    // A key is all or nothing, so the keyboard's stick moves over a short time instead of jumping:
    // a tap is a nudge, a hold is full travel. Letting go is quicker.
    const keyStick = { x: 0, y: 0, r: 0 };
    function easeKey(now, want, dt) {
        const step = (want === 0 || want * now < 0 ? KEY_RELEASE : KEY_PRESS) * dt;
        return now + Math.max(-step, Math.min(step, want - now));
    }
    function resolveAxes(dt) {
        keyStick.x = easeKey(keyStick.x, (keys.right ? 1 : 0) - (keys.left ? 1 : 0), dt);
        keyStick.y = easeKey(keyStick.y, (keys.down ? 1 : 0) - (keys.up ? 1 : 0), dt);
        keyStick.r = easeKey(keyStick.r, (keys.rudderR ? 1 : 0) - (keys.rudderL ? 1 : 0), dt);
        const stick = dragAxes || stickAxes || { yaw: keyStick.x, pitch: settings.pullBack === 1 ? keyStick.y : -keyStick.y };
        return { ...stick, rudder: pedal || keyStick.r };
    }
    let last = 0;
    let hudTimer = 0;
    // The view wobbles when the plane is hit: the harder the hit, the harder the shake.
    let shaking = false;
    function shakeView(g) {
        const view = $('view');
        const s = g.shake;
        if (s <= 0.01) {
            if (shaking) {
                view.style.transform = '';
                shaking = false;
            }
            return;
        }
        shaking = true;
        const amp = s * s * 12; // screen pixels: a small hit wobbles, a missile shakes hard
        const dx = (Math.random() - 0.5) * 2 * amp, dy = (Math.random() - 0.5) * 2 * amp;
        view.style.transform = 'translate(' + dx.toFixed(1) + 'px, ' + dy.toFixed(1) + 'px) scale(1.03)';
    }
    function frame(now) {
        const dt = last ? (now - last) / 1000 : 0;
        last = now;
        try {
            game.axes = resolveAxes(dt);
            if (settings.mode === 'drone')
                game.pads = resolvePads(dt);
            game.update(dt);
            const ctx = $('view').getContext('2d');
            if (ctx)
                PA.render(ctx, game);
            shakeView(game);
            const rc = $('radar').getContext('2d');
            if (rc)
                PA.radar(rc, game, 150);
            sound.setFlight(game.held.boost, game.phase === 'flying' && game.settings.mode === 'jet', (game.plane.load - 1) / 4);
            hudTimer += dt;
            if (hudTimer > 0.1) {
                hudTimer = 0;
                hud();
                raceHud();
                overlay();
                $('msg').textContent = message();
            }
        }
        catch (e) {
            logError('Frame: ' + String(e));
        }
        requestAnimationFrame(frame);
    }
    function boot() {
        game = new PA.Game(settings);
        game.settings = settings;
        game.onSound = name => sound.play(name);
        window.paGame = game; // for the browser checks
        renderSettings();
        window.addEventListener('error', e => logError(e.message));
        window.addEventListener('unhandledrejection', e => logError('Promise: ' + String(e.reason)));
        document.querySelectorAll('.seg button').forEach(b => {
            b.addEventListener('click', () => onSeg(b.parentElement.dataset.key, b.dataset.v || '0'));
        });
        $('showErrors').addEventListener('change', e => {
            settings.showErrors = e.target.checked ? 1 : 0;
            saveSettings();
            renderErrors();
        });
        $('restart').addEventListener('click', () => { restart(); $('drawer').hidden = true; });
        $('reloadBtn').addEventListener('click', () => {
            game.reloadFromSettings();
            hud();
        });
        $('familySignIn').addEventListener('click', () => void familySignIn());
        $('familyCheck').addEventListener('click', () => void familyCheck());
        $('familySignOut').addEventListener('click', () => void PA.signOut().then(renderFamily));
        $('familyPassword').addEventListener('keydown', e => { if (e.key === 'Enter')
            void familySignIn(); });
        renderFamily();
        $('again').addEventListener('click', () => {
            // After a jet race the button goes on to the next mission; otherwise it flies again.
            if (game.race && game.settings.mode === 'jet')
                game.endMission();
            else
                restart();
        });
        $('endMission').addEventListener('click', () => game.endMission());
        $('version').textContent = 'Version ' + PA.VERSION;
        applySound();
        bindKeys();
        showTutorial();
        bindDrag();
        bindStick();
        bindRudder();
        bindThrottle();
        bindPads();
        bindActions();
        bindTricks();
        bindGear();
        bindNotes();
        renderErrors();
        requestAnimationFrame(frame);
    }
    // Only start the page in a browser (the flight test loads this file in Node).
    if (typeof document !== 'undefined')
        boot();
})(PA || (PA = {}));
