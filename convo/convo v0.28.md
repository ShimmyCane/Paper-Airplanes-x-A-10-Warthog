# Convo v0.28: theatres as levels

Jimmy (2026-12-03):

> There should be a free-for-all mode where you get a big map of areas where these different theatres blend into each other depending on how far you fly. It's too complicated. I would like to introduce the different theatres we created as other levels, and maybe we can build up to it so it's not so overwhelming. Merge.

## Decision

- **Free-for-all, the blended map, is later.** It is parked until each theatre works on its own.
- **Theatres become levels, one at a time, in this order:**
  1. **Countryside** (what is in the game now: the farms, villages, rail and the ten fights).
  2. **City base** (urban air base with an entrenched position: convo v0.26).
  3. **Island battle** (carrier group against carrier group: convo v0.26).
- Each level is a separate mission in the list, chosen from the mission menu. A level is finished before the next one is started.
- Battle logic (convo v0.27) comes in with level 2, because its first use is the city base.

## Questions

1. Is this order right, or do you want the island battle before the city base?
2. Are the levels a separate menu (pick a level), or do they follow on from the countryside missions?

## Done this round

- PR #15 (rolling hills, mountains, ring settings, 0.31) merged to `main`.
