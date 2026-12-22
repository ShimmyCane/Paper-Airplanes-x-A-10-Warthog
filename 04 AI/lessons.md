# Paper Airplanes × A-10 Warthog — Lessons

## 2026-11-18

- **A fetch can fail as a DNS error or a proxy 403.** The subagent saw ENOTFOUND; a direct curl got a CONNECT 403. Check the proxy status (`$HTTPS_PROXY/__agentproxy/status`) before writing a reference off, and say in the convo which source was not read.
- **Global `tsc` may be a newer major.** Pin the TypeScript version in the project and use `npx tsc`; v6 deprecated `module: none` and `outFile`.
- **A physics model with no lift at zero angle sinks with no input.** A stability term that pulls the nose to the flight path needs a camber (base) lift, or the plane never climbs.
- **Test a stall with the nose set after `start()`.** `start()` aims velocity along the nose, so the angle of attack starts at zero.
- **The drawer's button margins double** inside a group with side margins. Use a calc width, not 100% plus margin.
- **Node tests can load the compiled script in `vm`** if the page boot is guarded by `typeof document`.

## 2026-11-18 (round 2)

- **A class name on `<body>` can hide the whole page.** `body.stick` picked up the base `.stick { display:none }` rule meant for the joystick pad. Use names that no component uses (`joy`).
- **Ground squares under the camera vanish if they are dropped when a corner is behind the near plane.** Clamp the depth for ground corners instead.
- **Synthetic pointer events from a test can have no active pointer.** Guard `setPointerCapture` in a try/catch.
- **Drive drawer buttons with direct clicks in tests** when a gear is mid-fade; a real tap is needed only for the wake.

## 2026-11-18 (round 8, convo v0.13)

- **A stack must show.** A one-unit step with a light shade reads as a dark edge. Use a visible step (two design units) and a strong shade for the lower slices, then look at it zoomed in.
- **Enemies that chase at a fixed turn rate orbit.** Give them a phase: approach, attack run, break away, return.
- **Lead every moving shot, including allies'.** A shot aimed at where a target was misses it. Include the target's motion, and its climb or descent.
- **Test for the mechanic, not the random outcome.** The ally test failed twice for reasons in the fighter's altitude, not the gun. Trace the frames before changing the code.
- **Felix mode is for seeing things.** Radar markers should be bigger and clearer there.
- **A tap command in a shell can hide a failure.** Read the exit code of the test run itself, not of the pipe after it.

## 2026-11-21 (round 9, graphics)

- **True sprite stacking needs voxel models,** not 2-D sprites with a darker copy underneath. Bake each layer once; draw each layer with one setTransform (yaw, squash by the viewing angle, roll) and drawImage.
- **Clearing voxels needs its own call.** Writing colour 0 left black voxels (black wing tips, a black tank front). Use `cut()`.
- **A per-pixel ground is affordable at 480×270** with a field cache, a haze lookup table, no `pow` in the loop, a 2×2 sky away from the horizon, and every other column far away.
- **Size the cache to the view.** A 2 km cache under a 3 km view made near and far cells evict each other every frame.
- **Check the camera roll's sign.** A right bank must tip the land to the left.
- **Put the sun behind the player** when shadows should be seen: they then fall ahead and objects are lit from the front.

## 2026-11-21 (round 10, vapour and animations)

- **Attach effects to the drawn model, not the world.** Vapour placed in world space drifted off the wing tips because the plane is drawn with an extra bank and size. Use `modelToScreen` on the model's tip and spawn on the screen.
- **A single frame's timing lies.** The canvas defers its drawing, so the cost lands wherever it flushes. Time many frames and force a flush (`getImageData` of one pixel) at the end.
- **Profile both the stress case and normal play.** A stack cache halved a dense forest but slowed normal flight, because it kept creating canvases. Reuse fixed-size canvases from a pool, cap new entries per frame, and only cache what is expensive to draw.
- **Things that look the same from every side can be cached by size and viewing angle only.** Roll and sway then become a turn and a shear of one image.
- **Check where a test click lands.** A drag started at the right edge hit the CHAFF button, so the "turn" screenshot showed level flight.

## 2026-11-21 (round 11, curved trail, mood)

- **A constant sideways drift makes a straight trail, not a curve.** Make the drift grow with each point's age, as a point further behind a turning plane swings further.
- **Mood comes from consequence and one shared wind.** Burning wrecks show what the player did; one wind for smoke and flags ties the scene together.
- **Bridge gaps in ribbons.** When a ribbon trail restarts, insert an invisible point so it does not join the old end with a straight line.

- **Bump the version every release.** VERSION sat at 0.1.0 for eleven rounds, so Jimmy could not tell whether he had the update. Bump `VERSION` and the `?v=` cache-buster on the script and CSS links together.

## 2026-11-21 (round 13)

- **Check a registry's constraints before writing a script for it.** `app_table_registry.access` only allows `owner` or `reads`; read `pg_constraint` first.
- **A test that checks "every missile" fails when the world spawns new ones.** Keep a reference to the thing under test.
- **Ring and gate sizes carry the jet's scale.** A line width set for 6 m rings seen from 100 m fills the screen at 10 m; scale by what is being drawn.
- **A drone with GPS holds a speed: do not add drag on top of its speed controller,** or it never reaches its top speed.
- **Pursuit AI that aims past a gate can orbit it.** Count a gate when the racer crosses its plane near the middle.

## 2026-11-22 (round 14, convo v0.21)

- **A camera angle that moves with the nose must add, not subtract.** A nose-up plane shows more of its top, so the view goes up with the pitch.
- **A default that hides a control is a bug, not a setting.** The throttle only showed with the helper off, and the helper ignored it. Make the control always show and let the helper add to it.
- **A test that counts live objects can see zero by chance.** A fighter spawned and shot down by an ally before the check ran. Watch over the whole window instead.
- **Keep the mission data in one table.** Goal, start, guns and waves in `MISSIONS` let the HUD, radar and spawner read the same rules.

## 2026-11-22 (round 15, convo v0.22)

- **A limit that is only on the angle of attack lets the nose go over the top.** Clamp the attitude itself. Past vertical, thrust points backward.
- **Check which mode runs before blaming the physics.** The 100-knot "wall" was the default lever (36%), not the drag model.
- **A rule set on one list must reach every spawner.** Route bases and tank guns ignored the mission's guns setting. Gate the firing, not just the spawn.
- **Tests that set up the thing under test must use the mode it needs.** After calm missions became the default, gun tests needed a gun mission.

## 2026-11-25 (round 16, convo v0.23)

- **A rule that says "targetable" must be checked in every path.** The lock was fixed first, but the gun aim and the bullets still reached neutral buildings. Make one `isHostile` helper and call it from the lock, the aim and the hit loop.
- **Order matters inside one frame.** The mission-complete check ran before the dot check, so the mission advanced one frame late and a test that checked straight after the last dot failed. Run the thing that changes the count before the thing that reads it.
- **Tests that name missions by position break when the list grows.** Thirteen missions shifted every index. Refer to a mission by its number in one place, or look it up by name.
- **Resolution changes need a transform, not new constants.** Keeping the layout in 480×270 units and drawing through `setTransform(RES)` raised the detail four times without touching every size in `render.ts`. The per-pixel background is the one place that must use device pixels.
- **Check the default mode before a browser test.** The page opens in paper-glider mode, so a test that expected missions saw none. Switch the mode in the test first.
- **Shake belongs on the element, not the canvas drawing.** A CSS transform on the view canvas shakes the picture without repainting it, and the scale hides the edges.
- **A village is a cluster, not a scatter.** Five percent of farm cells with one house each read as isolated; a 10% chance of three or four houses together reads as a place.

## 2026-11-25 (round 17, the landscape)

- **Keep the sun in one vector and derive everything from it.** Sky, sun disc, flare, water glint, ground light and object shadows all read the same sun vector from the frame's light. The first version had the sun fixed in the code, and moving it meant editing five places.
- **Shadow length is 1/tan(elevation), so clamp the elevation.** Near the horizon a tower's shadow runs off to kilometres, and at sunset it is negative. Clamp the angle to a few degrees for the stretch, and switch shadows off below 2°.
- **Night needs an ambient floor, or the ground is black.** At 19:30 the ground was almost black; a floor of 0.16 on the sky's colour keeps it dim and readable. Check a dusk screenshot, not only a noon one.
- **Do not evaluate a noise field per pixel for clouds.** A density grid of 30 m cells round the camera, refreshed every 0.4 s (the wind moves the deck about a metre in that time), makes each sky and ground lookup four reads instead of three noise octaves.
- **A test for drift must pick a point on a cloud edge.** At a fully covered or fully clear point the density is 0 or 1 at every time, so the check failed for no real reason; search for a point where it changes.
- **Game time tied to flight time runs slower when frames are slow.** The step is capped at 1/30 s, so a headless browser at 15 fps moves the clock at half speed. Test the clock with explicit update counts, not with wall-clock waits.
- **Check the astronomy against known values before trusting it.** Noon at 51° N in early October must be about 36° high and due south, and the sun must set in the late afternoon. The first sunset note said 18:10; the formula gave 17:33. Fix the note to the number the code gives.
- **A corner readout collides with the HUD.** The time line sat over the ammo and missile pills at the top. Put a new readout in a free corner (top right) and check it at 390 px.
- **Borrow from a sister project's history, not from another repo.** The Generate Clouds code was read from the Index repo's history, which the nursery keeps. Say where a borrowed idea came from in the research README, and cut it back to the page's resolution (the full volumetric march is not kept).

## 2026-11-25 (round 18, real-time sun, weather, object light)

- **A stretched fill covers only what the transform says.** The rain veil covered only the top-left quarter: an earlier step had left the drawing transform at 1×, so `fillRect(0,0,W,H)` filled 480×270 device pixels. The seam sat at the screen centre. Set the transform inside each overlay function, do not inherit it.
- **Find the cause by removing one thing at a time.** Clear weather had no seam; rain did. Switching off the ground shadow did not help; switching off the overlay did. Three one-shot renders found it in a few minutes.
- **A coarse cloud grid shows its own cell edges and window edges.** The window edge is faded over the last 900 m, so no line shows at its border.
- **Tint by caching a copy, not by painting over the picture.** Each model's slices are multiplied by the light's tint and kept per light level (quantised to a twelfth, up to six sets). Painting a veil over objects would also tint the sky behind them.
- **Keep the transparent outline when tinting.** Multiply fills the whole canvas and makes the transparent pixels opaque; a `destination-in` pass with the original brings the outline back.
- **Real time means a mission starts at its own hour.** A 1-minute-per-minute clock with per-mission start times gives dawn, afternoon and dusk missions without any setting. The first version had a sun-speed setting; Jimmy's answer ("nothing static") removed it.
- **Weather is per flight, from the seed.** The cover threshold is the one knob that gives clear, scattered, overcast and rain from the same noise; calibrate the threshold against the cover share with a sweep, not by eye.
- **Put the open questions beside the feedback box.** A "Questions" group in ⚙️ keeps the answers tied to the screen they are about.

## 2026-11-25 (fix: sprites off-centre and half size since the 960×540 change)

- **A helper that resets the transform to 1× breaks every later draw.** The sprite code set an absolute matrix in layout units and then reset to identity. After the first sprite, the plane and everything drawn after it used device pixels, so the plane sat a quarter of the way across and objects were half size. The check that caught it was a screenshot against an old one, not the tests. Every reset goes back to the layout scale (`resetLayout` in `voxel.ts`), and every absolute matrix multiplies by RES (`setLayout`).
- **Compare a new screenshot with an old one of the same view.** The plane was centred in the 480×270 frames and not in the 960×540 frames; a side-by-side made the change obvious.

## 2026-11-26 (round 19, rings, course, road, speed)

- **"It doesn't go fast" was a number, not a bug.** The boost was real but the engine's thrust (6) could not beat the drag above about 125 knots. Measure the top speed with the throttle held, at two settings, before changing anything; then tune the one number in `AIR`.
- **A test about trim breaks when the engine changes.** The level-flight check expected 60 m/s at lever 0.4; with the stronger engine the same lever settles near 94 m/s. Update the expected value with a note on why, not the tolerance.
- **Replace a constant with a function of position before moving the thing.** The road became `roadX(Z)` and `roadHalf(Z)`. Every caller had a Z, so the change was mechanical, and vehicles on the road follow it through a stored offset.
- **A road drawn before the lake reads as a bridge once it has a deck and rails.** The road branch already came first in the ground painting, so a bridge needed only a different colour and edge rails over water.
- **Hills are a different kind of change.** A flat ground is assumed by the plane's floor, the painting and object placement. Do not fake hills in one of those places; add a height field used by all three in one increment.

## 2026-11-26 (round 20, rings higher, three cloud layers)

- **A layer drawn only on sky pixels is invisible from above.** The cloud was blended into sky rays only, so looking down from above the deck the land showed no cloud at all, only a haze. Anything that sits between the camera and the ground must be blended into the ground pixels as well, limited to the distance to the ground.
- **The same deck looks wrong from both sides.** Seen from above, the top is bright and sun-lit; seen from below, the underside is in its own shade. Give each side its own colour rule, and pick the side from the camera's height relative to the layer.
- **Three layers need three grids, with the cost kept in check.** The low deck keeps 30 m cells; the middle and high layers use coarser cells (60 m, 120 m) and fewer of them. Recomputing all three together every 0.4 s stays within a frame budget.
- **Check the sky from a tilted camera.** The default views (horizon, straight down) hide the underside. A nose-up shot showed the underside; a shot from above showed the top.

## 2026-11-26 (round 21, climates and wind per map)

- **Random per map, not one fixed setting.** Climate, weather mix and wind come from the map's seed, so two maps differ, and the same map repeats. Pick a climate first, then draw the weather from that climate's table; a fixed global table hid the difference between maps.
- **Wind is state, not a constant.** A fixed wind vector was read in five places (clouds, smoke, dust, flags, puffs). Store it on the flight and pass it down; a test checks the flight carries its own.
- **Check that the random outcomes really differ.** The climate tests compare shares over thousands of seeds (stormy has more thunder than dry), not a single map.

## 2026-12-03 (round 22, hills and ring settings)

- **A fade on a noisy field makes cliffs.** Flattening the hills near lakes by the wild-noise value gave an 8 m step in 4 m: that field changes too fast over metres. Make the rule use the same smooth field as the hills, so the edge is a slope, not a step. Measure the steepest step with a sweep before trusting a terrain.
- **Let the water follow the land, not the reverse.** Lakes now exist only where the ground is level, instead of flattening the ground under every lake.
- **Put one height in one function.** `groundAt` feeds the plane, the objects and the painted ground. The painted ground reads it through a grid of height and slope, the same way the field cache works, so the costs stay close to flat ground.
- **A ray over relief must step onto the ground.** The flat plane intersection is wrong on hills. Two steps (take the height at the hit, re-solve) are enough at these slopes.
- **Check that a version number moved.** `VERSION` had not changed since 0.25 while the page links went on to 0.28. Bump both in the same commit and compare them when a release is made.
- **A setting that changes the world rebuilds the same flight.** The ring settings call `newFlight` with the same seed and keep the score, so the change shows at once without a new map.
## 2026-11-26 (round 22, 15 % pitch and tight turns)

- **A held stick gives a steady angle of attack: pitch rate × stick ÷ stability.** With the stick at 15 %, the nose sits about 19° above the flight path at the old tuning, past the 15° stall. Raising stability (the tail's pull back to the path) from 0.5 to 1.0 brings that under the stall with the pull test still stalling.
- **Turn radius is speed ÷ yaw rate.** At boost (about 128 m/s) a 1.0 rad/s turn circles 130 m; 1.6 rad/s gives about 80 m. Check it with a chord over 90°, not the yaw rate alone.
- **Idle thrust still runs out of speed in a long climb.** Holding the nose up at idle with the helper off still stalls after several seconds. That is energy, not a gain setting, so the test covers cruise and boost only.

## 2026-12-03 (round 23, mountains and the horizon)

- **A tall feature behind the ground's own rays is invisible.** The ground was painted only where a ray dips below the eye. A peak above the eye line was drawn as sky. Keep the highest land per bearing and paint the sky rays that pass under it.
- **Check the camera height before blaming the terrain.** A plane at 250 m over a 300 m plateau is above the mountain: the grey plain in the screenshot was the summit. Sample the heights along the line of sight first.
- **Clamp the fades you multiply the terrain by.** A 200 m runway fade times a 230 m peak gives a 60° cliff. Make the mask's ramp longer than the feature it masks.
- **Haze hides ranges.** Fade high ground more slowly, or the peaks disappear into the sky colour at 1 km.

## 2026-12-04 (round 24, three theatres and battles)

- **A capture ring must reach where the capturers stop.** The flag ring was 14 m and our units stopped 20 m short, so nobody counted and the flag never moved. The test caught it: a unit that is never in the ring is a layout bug, not a timing one. Check the stop point against the radius when laying out.
- **A gate set in one place can drop the other.** Checking that the level's theatre switches back to the countryside needed `setTheatre` in `newFlight` and the countryside spawns gated off in `keepTargets`, both reading the same mission spec.
- **Use one shape for the same field on different units.** `stateT` was declared twice (fighters and battle units); one declaration with a comment covers both, and the compiler flags the second.
- **Give a screenshot the level's own number.** `missionFor` maps 17 back to the first level, so the new levels are 14, 15 and 16. Check the name in the shot before judging it.

## 2026-12-04 (round 25, five more theatres and the eight-zone free-for-all)

- **Put one origin per theatre and write its ground in local metres.** The same layout then works as a level and as a zone of the big map, with no second set of numbers to keep in step.
- **Fade a zone into its neighbour with a weight, not a cut.** Blending the zone's height with the countryside by a weight that reaches 0 at the edge kept the ground continuous, and the cut-off test stays simple.
- **An unarmed unit needs its own movement path.** The battle loop skipped anything with no gun, so the trucks never drove. The convoy test caught it.
- **Soak-test every level headless, not only the tests.** A long run of each level found no exceptions, and showed that one fight (the night raid) stalls without the player's help. That is a balance question for a play-test, not a bug.


## 2026-12-04 (round 26, battle balance for a passive pilot)

- **Measure the balance with a stand-in player before tuning by feel.** `tools/battle_balance.js` flies a passive pilot in a loop, draws fire and never shoots, over several seeds per level. It gives won/lost counts, time, hits and surviving units, so each change has a number behind it.
- **Trace one fight before changing numbers.** Most of the losses came from the layout, not the stats: the flak and SAM guns fired at tanks 650 to 1100 m away, so our units died before they could fire back. Sampling unit positions and hit points over time showed that; changing a stat alone would not have.
- **Anti-aircraft guns shoot only at aircraft.** Flak and SAMs now fire only at the plane, which also fits how the guns work. The ground fight then depends on the tanks, bunkers and boats.
- **A stale build hides a fix.** A test that failed after a change was running the old compiled script. Rebuild and compare the build time with the source time before debugging the logic.
- **Dead units leave the list.** The game removes destroyed targets from the array, so a trace that looks for "dead" entries never sees them. Count the living units per side instead.
- **A stall at the time limit is a finding.** Fights that time out at 30 minutes show no winner on either side. Count surviving units, not just the flag, to see whether the attack is stuck or being beaten.
- **Thin the defence before buffing the attack.** Bunkers at 2 hit points, one trench tank, one searchlight: each removal flipped a level from no wins to most wins, while adding units to our side did less.
- **Keep the test in step with the layout.** Two checks asserted the old counts (two riverboats, two searchlights) and failed after the change. Update the assertions with the layout, and say so in the commit.
- **Unsolved: a stalemate at the trench and the river.** The City base and the river crossing still lose for a passive pilot: our units arrive one at a time and die at the bunkers and the bridges. The next lever is the shared wave timing, which affects every flag fight, so it needs a decision first.
- **Free-for-All counts a win only when all seven fights are won.** That rule makes the eight-zone map far harder than any one level. Decide whether the rule should change before tuning the zones further.

## 2026-12-04 (round 27, what each unit may shoot at)

- **Give every unit a target list, not just a gun.** `canHit(attacker, target)` decides what each kind may shoot: flak, SAM and searchlights only the plane; tanks the ground and boats but never ships; bunkers the ground and boats; ships ships, boats and shore positions but not tanks inland; river boats the bank too. Strengths and weaknesses then come from the layout, and a test pins each row.
- **One rule in one place.** The reach check that picks a target and the support check both read `canHit`, so no unit can lock on to something it should not fire at.
- **Balance numbers move with the rule.** Plane-only searchlights made Night Raid quicker (6 of 6, about 67 s instead of 370 s); the other levels did not move, so the harness shows which change did what.

## 2026-12-22 (round 28, flight controls)

- **When controls feel wrong, fly a script first.** Printing bank, path and height for "hold right 3 s, let go" showed the plane rolling over and diving in. Three rounds of stick curves had tuned the input while the fault was in the model.
- **Keep the nose tied to the path.** A nose that turns on its own, with the path catching up, parts by up to 80°. Set the angle of attack against the path instead, and the two cannot come apart.
- **A touch stick has no spring to feel.** Rate control (hold = keep rolling) needs a hand that knows where centre is. On glass, let the position set the bank, and let go to level.
- **Test the feel as numbers:** never past the bank limit, level soon after letting go, a pull tightens the turn, left mirrors right.
