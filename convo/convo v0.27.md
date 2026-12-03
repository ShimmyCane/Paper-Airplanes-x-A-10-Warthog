# Convo v0.27: battle logic for the map contexts

Jimmy (2026-12-03):

> Part of the ally-with-enemy battlefields is teaching the AI logic, so these maps really work and the battles do not collapse. Clear starting points for the allies and the enemies, and clear objectives planned and baked into the battlefield, like capture the flag or protect a unit type. All the ground traffic and all the boats would be able to move. When conflict is expected they need to know how to shoot each other, support each other, bring overpowering fire power to each other, and maybe even make a fighting retreat. They launch in waves, so if things do not die down after five minutes, the battle is expected to be over in 10 minutes and waves launch every 15 minutes.

## What I take this to mean

Each battle is a **theatre** with two forces (ours and theirs, with allies on each side). Each force has:

- **Start zones:** fixed points where its units spawn and rally. Ground units, boats and aircraft all start from them.
- **Objectives:** named things placed in the map and baked in the same way every flight (same seed). Two kinds, both in the first version:
  - **Capture the flag:** a flag or a depot. A side holds it by keeping its units within a radius and the other side's out for a set time.
  - **Protect a unit:** a convoy, a carrier or a fuel depot that must survive. Losing it is a defeat for that side.
- **Waves:** the expected length of a battle is 10 minutes. The first wave is at the start. Reinforcement waves launch every 15 minutes while the objective is undecided, so a stalled fight gets fresh units rather than dying out. Wave size grows with each one.

Units move on fixed routes: ground units along roads and the trench lines, boats across the water to the objective. Nothing waits at spawn.

## Unit behaviour (one small state machine per unit)

1. **Advance:** move along the route to the objective; engage whatever is in range on the way.
2. **Engage:** fire at the nearest hostile in range, leading the shot (the same lead code the player's gun uses).
3. **Support:** when an ally within about 600 m is under fire, move toward it and fire at the attacker. If a unit is taking fire it cannot answer, a nearby ally with the most firepower is pulled to it.
4. **Fighting retreat:** below about a third of its hits left, a unit falls back toward its start zone, still firing if something is in range. It rejoins after a rally time. Carriers and battleships are not sent to rally in the open; they stay in the group.
5. **Hold:** at an objective, a unit stays and defends it until the objective is decided.

Multi-hit units: each hit reduces `hp`. Hits per unit (first pass): destroyer 2, cruiser 4, carrier 6, battleship 10. A hit shows as a damage mark, and the HUD shows hull counts for the carriers and battleships.

## What I will build, in order

1. **Theatre definition:** a table with the two forces, their start zones, the objectives, and the wave timer (`theatre.ts`, one entry per map). Test: the same seed gives the same start points and objectives.
2. **The ground and sea units move** along their routes (roads, trench lines, water routes). Test: each unit reaches its objective or stops with a reason.
3. **Engage, Support and Retreat** with the states above. Tests: an ally under fire draws a support unit within the radius; a unit below a third retreats; waves launch at 0, 15, 30 min of battle time.
4. **Objective scoring:** capture or protect; the battle ends when one side has no objective left or the time is up with a result.
5. The map contexts themselves (city base and island battle), which need the voxel models first.

## Answers I need (carried over from v0.26, still open)

1. Era for the carriers: 1990s (my default) or Midway-style 1942?
2. New missions after the ten fights (my default), or replacing some of them?
3. Mountains: right amount, or more ranges closer to the start?

## Choices I made (say if you want them changed)

- The 10 minutes and 15-minute waves are counted in battle time (the flight clock during the battle), not wall-clock.
- Support radius 600 m; retreat at one third of hits; carriers and battleships do not retreat into the open.
- Waves are added while the objective is undecided; the first battle expectation (10 min) only sizes the first wave.
