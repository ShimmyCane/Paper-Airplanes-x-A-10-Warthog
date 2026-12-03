# Convo v0.26: mountains, and new map contexts

Jimmy (2026-12-03):

> Q1 verified. Maybe exaggerate mountain ranges because as you said it is a fine game and it needs to be visible.
>
> I really like the rural countryside. Can you give me some other map context like a military base at least an era appropriate one, in urban city. An entrenched defensive position with enemies and active battlefield with allies and enemies on the ground, an island battle basically lots of water, some larger aircraft carrier assets, some battleships and defensive systems. This will be something like a midway game where you have your own aircraft carrier battle group, and you're taking on another one. In these cases some of the units take more than one missile hit to sink.

## What was done (0.31)

- Mountains: ranges up to about 300 m, with rock on the slopes and snow on the peaks. The horizon now shows peaks beyond the ground (see brief round 23).

## Map contexts: the plan

Each mission gets a **theatre** (`country`, `city`, `island`). The countryside stays the default. Each theatre is an increment:

1. **City base (urban, 1990s).** Dense streets and towers, an air base with runway, hangars, fuel and a control tower, anti-air emplacements. An entrenched position: trench lines, bunkers, sandbag walls, with enemy ground troops, and allied ground forces fighting alongside you.
2. **Island battle (carrier group).** Sea everywhere except a few islands (the sea mask becomes a per-theatre rule). Your carrier group (carrier, escort, a SAM ship) against theirs (carrier, battleships, shore batteries). Big units take several hits: a carrier takes about 6 missile or bomb hits, a battleship about 10, a destroyer 2. Each hit shows as a damage mark, and the hull count shows in the HUD.
3. **Shared pieces:** every new model is a voxel model (`src/assets/models.ts`), no images.

## Questions for Jimmy

1. **Era for the carriers.** My default is a 1990s battle group (jets, anti-ship missiles, SAM ships), to match the A-10 era. A Midway-style 1942 battle (dive bombers, flak, no missiles) is also possible. Which one?
2. **Where the new maps sit.** My default: new missions added to the list after the ten fights, so the countryside missions stay as they are. Or should a theatre replace some of the current fights?
3. **Mountains.** Are the ranges about right, or do you want more of them, closer to the start?
