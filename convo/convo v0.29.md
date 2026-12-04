# Convo v0.29: the free-for-all, and five more theatres

Jimmy (2026-12-04):

> Yeah, so it could be three theaters in the free for all. Build them. Plan another five theaters. Merge.

## Done this round (0.32)

- **Three theatres as levels** (missions 14, 15 and 16, after the ten):
  - **14 City Base:** an airbase in a city. A trench 1.9 km north with four bunkers, three tanks, a flak and a SAM gun, and a flag in its middle. Our tanks, an APC and a flak gun drive up from the airbase.
  - **15 Island Battle:** a carrier battle at sea. Our carrier, a battleship and two destroyers against their carrier, two battleships, two destroyers, a SAM ship and shore guns. Sink their carrier before they sink ours.
  - **16 Free-for-All:** the city base, the countryside and the island sea in one flight. Both battles run at once: win both.
- **Battle rules (battle.ts):** a fight is laid out once from its seed. Units start in their zones, drive or steer on their routes, support each other within 600 m, fire at the nearest target in reach, and rest after a retreat. A fight still on after 15 minutes brings a fresh wave on each side. A flag is taken by holding its ring (36 m) for 45 s with no enemy in it. A carrier takes six hits to sink.
- **Ground and sea:** the city has streets every 120 m, parks and paving, and a sandbag trench. The island has sea, surf, beach and grass, with the runway on the home island.
- **Results:** a win gives 1000 points per battle and moves on after a short banner. A loss flies the same level again.
- **Tests:** 16 missions, and new checks for the city layout, the island, waves at 15 minutes, taking the flag, and sinking or losing a carrier.

Known gaps, for the next round:
- The island sea is pale at range (fog), so it reads like a haze. Check it on the iPad before changing the fog.
- In the free-for-all, the countryside bases still come up along the route, not only in the countryside zone.
- The battle levels run in jet mode only. Gliders and drones fly the countryside.

## Five more theatres (planned, not built)

Each one is a level after the three above, with the same battle rules. Each is a different kind of fight, so the set covers different ways to play.

1. **Desert convoy.** A road across dunes, with a convoy of trucks and tanks to stop before it reaches a town. Their SAM sites on the ridges, our fighters clear them. Sun high all day, long dust trails. Battle goal: destroy the convoy before it arrives (a race against the clock, not a flag).
2. **Mountain pass.** A valley road between snowy ridges (uses the mountain height from 0.31). Their guns on the high ground and a bridge to hold. Battle goal: hold the bridge for 10 minutes, or destroy the guns on both sides of it.
3. **River crossing in the jungle.** A wide river with two bridges, boats on the water and a dense canopy of trees. Their boats patrol the river, ours try to cross. Battle goal: take the far bank by flag.
4. **Night raid on a power station.** Night, with searchlights that follow the plane and flak towers. Our goal is to hit the transformer yards (an objective with three hits each) and get out before the waves arrive. Battle goal: destroy the three targets before the reinforcements, then fly home.
5. **Harbour and convoy escort.** A harbour with docks, cranes and a merchant convoy leaving it. Our escort ships defend it while we shoot their fast boats. Battle goal: keep the convoy alive until it clears the harbour.

Each of these needs: a terrain (flat, desert, hills, river or town), a model set (most already exist: tanks, SAMs, flak, ships), and a battle layout in battle.ts.

## Questions

1. Which five do you want first? My default order is the desert convoy, the mountain pass, the river crossing, the night raid and the harbour.
2. Is the 1990s era right for the new ones (no stealth, no drones), or should the night raid go newer?
3. Should a free-for-all include all eight theatres, or stay at the three it has now?
