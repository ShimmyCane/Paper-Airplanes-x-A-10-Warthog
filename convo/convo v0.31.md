# Convo v0.31: flight controls rebuilt

Jimmy (2026-12-22):

> The flight controls are still awkward. Perhaps it's because I'm trying to make it into a joystick. Maybe we need more like actual flight controls. Can you rebuild the flight simulator controls so that it feels right?
> I also want to improve the graphics without sacrificing the frame rate. Use agents to id improvement areas and then create tickets. I'll chase those down later.

## What was wrong (measured in 0.37, headless)

The joystick was not the cause. The model behind it was:

| Try this | 0.37 | 0.38 |
|---|---|---|
| Hold the stick right for 3 s, let go (helper on) | rolls right over, ends upside down, hits the ground 5 s later from 600 m | banks to 75°, holds its height, levels when let go |
| Pull back in a bank | the turn is no tighter | the turn tightens (helper off: 4 to 18° a second) |
| Climb 2 s, let go | rises and sinks for over 20 s | level about 6 s later, and stays |
| Full pull at BOOST | the nose stands up while the path stays nearly level (80° apart) | the path follows the nose (16° apart at most) |

## Built (0.38)

- **Flight model:** the stick asks the wing for lift, the lift bends the path, and the nose follows the path. The wing is stronger (about 5 g at 250 knots), and a hard turn costs speed.
- **Flight helper on:** sideways sets the bank, up and down climbs and dives, and letting go levels the plane.
- **Flight helper off:** a real stick. The roll stays, the nose drops in a turn unless you pull, too much pull stalls. There is a rudder.
- **Touch:** the stick appears under the finger, and that spot is its centre. Fixed stick is still a setting.
- **Keys:** a tap is a nudge. Q and E are the rudder. Typing a note no longer flies the plane (W, A, S, D and others could not be typed before).
- **To climb:** Pull back, as in a real plane (the default), or Push up, in ⚙️ Controls.
- **Show rolls (jet):** BARREL ROLL (B) flies a coil 16 m high; TUMBLE (T) spins once about the nose with the path straight. They go the way the stick leans, or right. The camera stays steady and the model itself turns, so the belly shows.
- **Safe flight** looks along the path, so it pulls out of a dive in time and climbs over hills.

Not built: loops. The camera cannot go over the top, so the climb stops at 80°.

## Answers

> Yes model after real plane. But I do want a new button on the lower right for barrel roll and another for a tumble (side roll). That will let me admire it. Then merge

Read as: pull back to climb is the default. Both buttons are built.

## Questions

1. Is the turn quick enough on the iPad, or too quick? The numbers to change are `bankHold` and `clAlpha` in `AIR`.
