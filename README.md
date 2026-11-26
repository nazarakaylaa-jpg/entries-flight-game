# Crestline Courier

[![make.fun](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/c/best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/nazarakaylaa-jpg/entries-flight-game/rank.svg)](https://make.fun/c/best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/nazarakaylaa-jpg/entries-flight-game/reward.svg)](https://make.fun/c/best-flight-game-20261126-0057)

Entry for the [Make the best flight game](https://make.fun/c/best-flight-game-20261126-0057) competition on make.fun.

## The game

A bush-pilot flight game over Crestline Valley. One orange prop plane, one valley,
three sorties — and fuel that is finite while the mountains are not.

- **Ring Run** — thread 8 glowing rings down the valley in order, against the clock.
- **Cargo Drop** — snatch the crate at the field pad, then put it on the mountain
  hut pad. The wind drifts the drop, so lead the target.
- **Runway Landing** — take off from runway 09, fly the circuit through two gates,
  then land back on 09: on the strip, on the centreline, gently.

Flying rewards throttle and turn discipline: lift quits below stall speed, a
banked wing turns the plane, and a hard touchdown bends the airframe. The HUD
carries airspeed, altitude, vertical speed and heading, a compass strip, a live
attitude indicator, and throttle / fuel / damage bars. The camera follows in
chase view or from the cockpit (V).

## Controls

| Input | Does |
| --- | --- |
| W/S or Up/Down | Pitch (climb / descend) |
| A/D or Left/Right | Roll (bank) |
| Q/E | Rudder |
| Shift / Ctrl | Throttle up / down |
| Mouse | Steer like a stick; wheel = throttle |
| G | Landing gear |
| C | Drop the cargo |
| V | Chase / cockpit camera |
| P | Pause, R restart, M mute |

## Run it

```
node serve.ts
```

Then open http://localhost:8080. The game is plain static files under `game/`
with no network requests; three.js r149 is vendored under `game/vendor/`.

## Hand in

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/` to
`/output` and writes `/output/dossier.json` with `buildDossier` from
`vendor/makefun-game.ts`:

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## License

MIT — see [LICENSE](LICENSE).
