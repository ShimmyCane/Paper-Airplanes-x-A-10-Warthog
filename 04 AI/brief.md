# Paper Airplanes × A-10 Warthog — Brief

**Status (2026-11-18):** MVP 0.2.0 (chase view, free play, drag or joystick steering, FIRE/BOOST, gear fade) built after convo v0.3. Earlier: MVP 0.1.0 built and checked headless (no console errors, no horizontal scroll at 1180×820, 768×1024, 390×844; flight model tests pass). Not device-tested. Round 1 questions in `convo/convo v0.1.md`.

## Goal

A browser 2.5D pixel-art flight game, built small enough to read, so Jimmy can see how sprite games and a flight model work. Remix of the no-asset game at remix.ui8.ai/fly, a 1990s floppy A-10 flight game, and the Paper Airplanes project.

## What was read (verified and not)

- **Not read:** `remix.ui8.ai/fly`. The fetch subagent got a DNS error; a direct proxy request returned 403 (CONNECT tunnel refused). Only social-post claims are known ("No 3D engine, no polygons, 32 KB of code"). Need the host allowed or its source pasted (convo Q1).
- **A-10 game:** search did not confirm a single title. Working reading: *A-10 Tank Killer* (Dynamix, 1990). Confirm (Q2).
- **Paper Airplanes** `research/topics.md`: the four forces, lift from angle of attack, balance, trim. Used for the flight model and glider mode.

## Reference found (2026-11-18, convo v0.2)

- Repo: https://github.com/LeePillWoo/sprite-stack-fighter. A sprite-stacked jet dogfight, one HTML file, Canvas 2D, views top-down / chase / cockpit. README credits UI8 Forge (https://remix.ui8.ai/fly) as the reference for a new implementation. No licence found, so no code or art is copied. Not confirmed: the 32 KB figure, the 2.1 M views, the roguelite and flight-sim remixes (no sources found).

## Decisions (see schematic)

- TypeScript source compiled to a committed `js/game.js`; the page needs no build. TypeScript pinned at 5.6.3 (`package.json`, dev only). Global `tsc` v6 rejects `outFile`, so use `npx tsc`.
- Sprites are painted rectangles with an auto outline; no images.
- Lift has a camber term (0.22). Without it, a plane with no input sank: the stability term pulled the nose onto the path and lift was zero.
- Flight tests use a trim controller, not a player: they check the model, not the feel. The feel is for Jimmy on a device.
- Hits are side-on; "far" targets are half-size and higher, which is depth by shading, not a real depth axis.

## Checks run

- `node tools/flight_test.js` (via `npm test`): 11 checks pass.
- Playwright (Chromium, file://): firing, flying, ⚙️ drawer, switch to paper glider; zero console or page errors at three sizes; no horizontal scroll. Screenshots reviewed: sprites, HUD, force-free view, drawer. Fixed: "New mission" button overflowed the drawer.

## Not verified

- A real iPad (touch on the five buttons, pinch, the bottom errors panel).
- Balance of difficulty by a real player (targets, shells, ammo).
- The drawer's force arrows (rendered only in a screenshot with the setting off).

## Round 2 (convo v0.3)

- Rebuilt for chase view: 3-D position (X, Z, h) with heading; perspective checkerboard ground; rear-view A-10 and paper glider sprites; free-play targets that keep coming; glider rings across the heading.
- Controls per `game-controls`: drag from the centre (default), joystick lower left (setting), FIRE and BOOST lower right, ⚙️ upper right and faded (jet view).
- Checks: `npm test` (7 groups, incl. turning); Playwright at 1180×820 and 390×844: drag climbs (12 → 43 m), joystick shows, gear fades after 2 s and returns on an upper-right tap, glider view renders, no console errors, no horizontal scroll.
- Not verified: a real iPad touch; difficulty; the flat plane sprite (stacking not built yet).

## Round 3 (convo v0.4)

- Added the phases shown by the reference as new code: camera views (chase, top-down, cockpit), a homing missile, ejection with a parachute, a first-run tutorial.
- Declined: copying fighter-jet-eject's code or sounds, and broadening its licence. That repo is UI8's work with no licence; nothing from it is in the repo.
- Checks: `npm test` (19 checks, incl. missile lock and eject); Playwright views, tutorial, missile label, no console errors.

## Round 4 (convo v0.5)

- Added: family sign-in (publishable key; flights not saved yet), radar, missile stock with auto reload, gun modes (straight vs depressed), safe flight floor, invincibility, first world iteration (15 kinds, sea, biomes, `src/assets/`).
- Checks: 26 flight and rule checks (`npm test`); browser: no page errors; sign-in with a wrong password gives a plain 401 message.
- Known: the HUD is limited to half the screen width so it wraps before the speed readout.
- Next: art iterations 2–3, moving aircraft and ships, railway and roads, saving flights (needs a table SQL and Jimmy's paste).

## Round 5 (convo v0.6)

- Added: notes for improvement (numbered, status, sort, identifier index, copy); closer and larger ground things; general notes SQL (not applied); feedback_notes and settings_gear skills updated.
- Checks: 31 checks (`npm test`); browser: notes save, status change, sort; no page errors.
- Next: sending notes to the general table when signed in (after the SQL is applied); close-up sprite drawings.

## Round 5 (convo v0.7)

- Added: moving vehicles on the road, enemy fighters in waves (about every minute), allied orbiting fighters, lakes, forests, a striped road, clouds, pause while settings are open, four sound sliders with a soft melody, limited and recharging gun ammo, damage marks, and a blink-and-carry-on after a loss (score kept).
- Checks: `npm test` (all pass, incl. pause, ammo, waves, allies, damage marks, blink); browser: pause holds the clock, sliders update, no page errors.
- Open: Q10–Q15 and Q18–Q19 in `convo/convo v0.7.md`.

## Round 6 (convo v0.8)

- Added: normal and Felix modes; a lock that takes ~1.2 s; enemy missiles with a tag, a collapsing ring and a break by hard turn; chaff (button and C); mission objectives with a full resupply; ⚙️ reload (45 s cooldown); the plane at 25–33% of the screen by turn; stacked-slice plane; wisps, dust, boost flame, cloud trail.
- Checks: 49 in `tools/flight_test.js` (all pass); browser: a hard turn with boost, the Felix switch, the reload hint; no page errors.
- Open: Q20–Q22 in `convo/convo v0.8.md`. Ships still static; sprites are first drafts.

## Round 7 (convo v0.10)

- Fixed: the settings open with one tap in the upper-right corner. The gun leads moving targets and allows for the plane's speed and the bullet's drop. "Planes nearby" counts flying aircraft only.
- Checks: 52 (exit 0, five runs); browser taps at two sizes.

## Round 9 (convo v0.16): graphics

- Rebuilt the look: voxel models with true sprite stacking for every object; the land and sky painted per pixel; shadows of each object's shape; richer effects; the camera roll fixed (it rolled the wrong way); 480×270.
- Checks: 58 (`npm test`); browser: no page errors; about 11–13 ms a frame headless.
- Not verified on an iPad (speed and look).

## Round 10 (convo v0.17): vapour from the wing tips, animations

- Wing tip vapour and engine heat are screen-space streams from the drawn model's tips (`render.ts` `plane()`), plus a thin line fixed to each tip.
- Animations: turrets track the plane (`turret_mbt`, `turret_light`), flak and SAM face it, spinning `samdish`, chimney smoke, windmills with sails, bird flocks, fighters bank, trees sway (`Pose.sway`), ships bob.
- Speed: big trees use `drawModelCached` (`voxel.ts`): a pooled cache of whole stacks by tree, heading quarter, viewing angle and size. Forest about twice as fast; normal flight unchanged.
- Checks: 58 (`npm test`); browser screenshots of a hard turn and a banked forest.
- Not verified on an iPad.

## Round 11 (convo v0.18): curved trail, mood

- Vapour is a ribbon per tip (`ribbons` in `render.ts`) plus puffs; both drift out of the turn by `CURVE`, growing with age, so the trail curves.
- Mood: burning wrecks (`Game.wrecks`, `burnWrecks`, model `wreck`, ember glow), one `WIND` in `world.ts` (smoke and flags), flags at bases (`Game.bases`, model `flagpole`, `flag()` in `render.ts`).
- Merged at Jimmy's request.


## Moved to its own repo (2026-11-21)

- This repo held the round-8 copy from 2026-11-19. Synced to the nursery's version 0.18 (voxel graphics, animations, curved vapour, wrecks, wind, flags, cache-busting links). Work continues here.

## Round 13 (convo v0.19–v0.20)

- Flight helper (stall guard, automatic speed, nose drop when slow); throttle lever when it is off.
- Archived the jet game as `v2/`.
- Enemy fire typed by weapon, every shot from a visible gun; SAMs launch missiles; red arrow to the launcher, half a second late.
- Drone flight: four drones, Mode 2/1/3 sticks, a two-lap gate race with three rivals, best time on the device.
- Notes SQL rewritten (reset, `owner` access); not applied.
- Checks: `npm test` all pass; browser screenshots, no errors. Not tested on an iPad.

## Round 16 (convo v0.23): training, race, flak, shake, lock, graphics

- Missions: three training and race missions first (Dots, Rings, Circuit), then the ten fights. End mission button; a finished race offers Next mission.
- Race: two friends and two allied planes at 50–90% of the optimum speed, with up to a 15% drop now and then.
- Lock and bullets: hostile units only (`isHostile`). Buildings, towns, farms, trucks, rail, fuel and allies are neutral.
- Flak: a fuse burst, airframe damage, smoke over the view that fades, and a screen jolt. Screen shake scales with damage and dies away (CSS on the view canvas).
- Spread: clusters 220 m apart, fighters 1.5–1.8 km out, bases every 2 km.
- Graphics (`research/graphics_todo.md`): five increments: canvas 960×540 (four times the pixels; layout still 480×270 units), farmland plots with more crops, country lanes, village houses and farm ponds, railway ballast with level crossings.
- Checks: `npm test` (flight, mission, race, flak and shake checks); browser at three sizes, no console errors, no horizontal scroll.
- Not verified on an iPad: the frame rate at 960×540 (headless: about half as fast; `halfGround` helps on slow devices).
- Open: the sprites still use the old voxel size, so models are not finer yet.

## Round 17 (convo v0.24): the landscape — sun, shadows, sky, clouds (0.24)

- Research in `research/landscape/` (sun and shadows, sky light by sun height, clouds). Borrowed from the Generate Clouds project: the solar position (Meeus / NOAA), the air and twilight palette, the cloud density noise and the idea of a sun-ray shadow. Read from the Index repo's history (the project graduated 2026-11-24); no other repo was read.
- `src/light.ts`: the sun for a day (1 October) and place (51° N, longitude 0, solar time), the sun vector, the sun's colour, the sky palette by sun height, the cloud density and the cloud shadow.
- The solar clock starts at 14:30 and moves with flight time. ⚙️ "Sun still / slow / fast". The readout shows the time and what the sun is doing.
- Render: the sky palette, the sun disc and flare, the water glint and the ground's light all come from the sun each frame. Object shadows point away from the sun and go when it is below 2°.
- Clouds: one deck at 520 m, sampled on a 30 m grid round the camera every 0.4 s (not per pixel). Sky rays that meet the deck are blended in; the ground takes the cloud's shadow along the sun ray. The old billboard clouds were removed.
- Checks: 148 flight and rule checks pass (`npm test`), including the sun at noon and at 14:30, sunset between 17 and 18 UT, the sky and ground by night, cloud cover near 40%, the drift, and the clock speeds. Browser: no errors at three sizes; golden hour, afternoon, civil twilight and night screenshots reviewed.
- Not verified: frame rate on an iPad (headless: about 15–23 fps with the new cloud pass); the objects are still lit the same at every hour (they do not take the sun's colour); no stars or moon.

## Round 18 (convo v0.24 answers, 0.25): real-time sun, weather, object light

- Each mission starts at its own time of day (`sunStart` in `MISSIONS`) and the sun moves on in real time. The sun setting is gone.
- Weather is imagined per flight from its seed: clear, scattered, overcast, rain, thunderstorm, windy, dust storm (`WEATHER` in `src/light.ts`). It sets the cloud cover (the noise threshold), the wind (cloud speed), a storm dimming, rain streaks, lightning flashes with delayed thunder, brown haze and a tan veil for dust, and extra dust from explosions in dust or wind.
- Objects take the sun's colour: each model's slices are multiplied by the light tint and cached per light level (`litModel` in `render.ts`).
- ⚙️ has a "Questions for Jimmy" group, answered in the notes box.
- Checks: 152 flight and rule checks pass (`npm test`); browser at three sizes, no errors, no scroll.
- Not verified: frame rate on an iPad with the weather pass; thunder and rain on an iPad; the tint at dawn; the cloud feel in each weather.

## Round 19 (convo v0.25, 0.26): rings, the course, the road, speed

- Mission 2 (Rings): twenty rings, high (60–110 m), the first 70 m across, shrinking to 12 m; the course wanders and each ring faces the next. The fiftieth dot of mission 1 is a big ring (60 m).
- Engine: `maxThrust` 6 → 16. Boost about 250 knots level, the default lever about 190. Deliberately faster than the real A-10 to feel fast.
- Roads: `roadX(Z)` and `roadHalf(Z)` make the main road meander and vary in width. Vehicles follow the bends. A road over a lake is a bridge deck with rails.
- Hills: done in 0.29 (see round 22).
- Checks: all flight and rule checks pass (`npm test`); browser: the rings and the meandering road were checked.

## Round 20 (convo v0.26, 0.27): rings higher, three cloud layers

- Rings are 200 m higher (260–310 m above the ground) and 420 m apart; dots are 420 m apart and stay on the ground.
- Clouds: three layers (`CLOUD_LAYERS` in `light.ts`): low cumulus at 520 m, middle altocumulus at 1700 m, thin high cirrus at 4300 m. Each has its own noise seed, cover (moved by the weather) and fade distance. Each layer is seen from above (bright top) and below (grey underside), and the ground under a deck is covered from above.
- Checks: all flight and rule checks pass; browser: clouds seen from the ground, from above, and from below.
- Not verified: the middle and high layers are faint; the low deck is soft rather than cumulus-shaped. Likely next: stronger shapes, and the iPad frame rate with three grids.

## Round 21 (0.28): climates and wind per map

- Each map has a climate (`CLIMATES` in `light.ts`: temperate, dry, wet, stormy), picked from its seed. The weather of each flight is drawn from that climate's table, so storms, dust and rain differ from map to map.
- Each map has its own wind (`windFor`): a random direction and 1.5–4 m/s. It drives the cloud drift, the smoke, the dust and the flags.
- Checks: all flight and rule checks pass, including the climate shares over 3000 maps and the per-flight wind.
- Not verified: how the climates feel to play; the iPad frame rate.

## Round 22 (convo v0.25 answers, 0.29): hills, ring settings

- Jimmy: hills next, and the ring size and height as a setting in ⚙️.
- Hills: `groundAt` in `src/world.ts` is one height from a 640 m value noise (up to about 75 m), level at the runway, the coast and the lakes. Lakes now lie only on the low ground (`isLake` checks `hillRise`), so no lake has a cliff at its edge. The plane's floor, the objects and the painted ground (`gridCell` in `render.ts`, an 8 m grid with the height and slope) all read it. The ground ray steps onto the hill (two steps), and the slope changes the direct sun on the ground.
- Ring settings in ⚙️ (Other toggles, Training rings): size Small / Normal / Big (0.6, 1, 1.45) and height Low (70–110 m) / High (260–310 m). A change rebuilds the same flight (same seed, score kept) so it shows at once.
- Version: `VERSION` in `config.ts` had stayed at 0.25 since round 19 while the links said 0.28. Main took 0.29 for the stall fix (#14), so this release is 0.30.
- Checks: 170 flight and rule checks pass (166 before main's 0.29 stall fix) (`npm test`), including the slope limit (steepest about 28°), the level runway, sea and lakes, the ring sizes and heights, and the settings reaching the game.
- Not verified: hills read best close up and in the chase view. Distant crests fade into the haze, and hills do not block the sky when the camera is low in a valley. Shadows of hills on the ground are not drawn. Check on an iPad.

## Round 23 (convo v0.25 Q1 answered, 0.31): mountains

- Q1 (boost speed): verified by Jimmy, so the 250-knot boost stays.
- Mountains: `mountainRise` in `world.ts` (a 2200 m value noise, peaks about 300 m, ridge detail at 420 m). About 13% of the map is above 100 m. The steepest flank is about 40°; the sea and runway fades were widened so they do not cliff the peaks.
- Rock on the upper slopes and steep flanks, snow above about 190 m (`render.ts`, ground painting). Haze fades slower on high ground.
- The horizon: `updateHorizon` in `render.ts` keeps the highest land on each of 360 bearings, refreshed as the camera moves. Sky rays under it are painted as land, so a range beyond the ground rays shows against the sky. Before this, a peak above the eye line was drawn as sky.
- Not verified: the look on an iPad; the sky's painted far ridges (`skyColor`) may not match the real ranges.
- Map contexts (a city base, an island carrier battle) are planned in convo v0.26. Not built yet.

## Battle logic (convo v0.27, built in 0.32)

- Battles are theatres: two forces with start zones, baked objectives (capture the flag or protect a unit), and waves (first at the start, then every 15 min of battle time while undecided; a battle is expected to last 10 min).
- Units: Advance, Engage (leading shots), Support (aid an ally under fire within 600 m), fighting retreat below a third of hits, Hold at an objective.
- Build order and tests are in convo v0.27. The map contexts come first, since the AI needs them.

## Round 24 (convo v0.28–v0.29, 0.32): three theatres, battles, free-for-all

- Levels 14 City Base, 15 Island Battle and 16 Free-for-All (jet mode). `src/battle.ts` lays out each fight from its seed; `stepBattle` runs units, flag control, waves and the result. The game's `battleHit`, `battleHost` and `updateBattles` wire it in.
- Ground: `theatreGround` in `render.ts` paints island and city ground per pixel; `theatreAt` picks the zone, so the free-for-all blends them.
- 0.33 (convo v0.29–v0.30): five more theatres as levels 16–20 (desert convoy, mountain pass, river crossing, night raid, harbour escort), and the free-for-all (21) holds all eight. `src/theatres.ts` holds each theatre's ground in local metres from its origin, and zones fade into the countryside over 400 m. `battle.ts` has the convoy and raid kinds and unarmed movement along routes.
- Open: night raid is lost to the waves without the plane's help (balance after a play-test); island sea reads pale at range (fog); free-for-all spawns countryside bases along the route; battle levels are jet only.

## Round 28 (convo v0.31, 0.38): flight controls rebuilt

- New control law in `src/flight.ts`, touch stick under the finger, pull-back setting, rudder, safe flight that looks ahead. See `schematic.md`, "Flight controls (0.38)".
- Checks: `npm test` (sections 51 and 52 are new); browser with touch and keys at iPad and phone sizes, no errors.
- Not verified: the feel on a real iPad; difficulty of the fights with the tighter turn.
- Graphics audit: filed as GitHub issues, not built.
