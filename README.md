# GLACIER WING RESCUE

![license: MIT](https://img.shields.io/badge/license-MIT-green)
![make.fun entry](https://img.shields.io/badge/make.fun-flight%20game-blue)
![javascript](https://img.shields.io/badge/javascript-ES%20modules-yellow)

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/mizuseii/best-flight-game-20261219-1200/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/mizuseii/best-flight-game-20261219-1200/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

Entered in the [make.fun best flight game bounty](https://make.fun/bounty/best-flight-game-20261219-1200).

**9 alpine strips · 18 beacon rings · 6 rescue contracts · 3 storm fronts**

Dusk rescue flying over a snowbound alpine valley. You are the pilot of the
R-9, a red rescue bush plane with ski-gear, working the last light of the day:
thread glowing beacon rings over glacial lakes, land on lit mountain strips
beside villages with their windows burning, pick up a stranded hiker at Wolf
Creek, feather medical supplies onto the high Summit Mercy strip, and thread
cyan survey rings inside three drifting storm fronts while the aurora switches
on overhead.

Every number in the title is true in the game: nine named landing strips,
eighteen beacon rings placed around the valley, six selectable rescue
contracts (plus a free-flight sandbox), and three storm fronts that drift,
shove the airframe with turbulence, and throw snow squalls and lightning at
anyone who flies through them.

![Cover: banking toward beacon ring 1 with the lit Aurora Base runway beyond](screenshots/1-cover.jpg)

## The valley

- **9 alpine strips** — Aurora Base, Tealwater Shore, Pinegate, Glacier
  Tongue, Ember Hollow, Sister Peaks Saddle, Lantern Field, Wolf Creek and
  Summit Mercy. Each has a flattened bench in the terrain, asphalt with
  threshold piano keys and centreline dashes, a double row of amber edge
  lights, a sequenced approach-light strobe line, and a village of lit
  houses huddled beside it.
- **18 beacon rings** — twelve amber training gates and six cyan storm-survey
  gates. Thread one dead centre for a bonus; the contract objective ring
  pulses, throws a light pillar to the ground, and is marked on the valley
  map and by the nav arrow.
- **6 rescue contracts** — Beacon Ring Run, Rescue Pickup (land, stop, take
  the hiker aboard, deliver them home), Feather Landing (touch down softer
  than 2.2 m/s on a 1,088 m strip), Storm Threading, Dusk Speed Trial, and
  Night Lights Run — each with a clock, a par score, a score breakdown and a
  grade from D to S. Free Flight opens the whole valley with no clock.
- **3 storm fronts** — Sister Squall, Lantern Whiteout and Mercy Blow drift
  across the valley with dark cloud walls, rain curtains, turbulence,
  snow-streak whiteouts, lightning and thunder.

Terrain is a baked heightmap of authored hero peaks, seeded fractal noise,
carved glacial lakes with sunset glitter, pine forests and snowfields,
rendered in a chase view (or cockpit view) with a fully lit glass-cockpit
panel: airspeed and altimeter dials with digital readouts, attitude
indicator, vertical-speed needle, compass tape with digital heading,
throttle/fuel/hull bars, gear/flap/stall lamps, AGL readout, objective
banner, timer, toasts, warnings, nav arrow and a valley minimap showing
strips, rings, lakes, storm fronts and your aircraft.

## How to play

Pick a contract on the board (arrow keys or click) and press **Enter**.
Airborne contracts start you in the air; strip contracts line you up on the
runway — throttle up, rotate at about 55 knots, and fly the objectives in
order. Land gently (sink rate and speed both matter), stop where the
contract asks, watch fuel and hull, and beat the clock for the time bonus.

| Control | Action |
| --- | --- |
| W / S or ↑ / ↓ | Pitch down / up (stick-style; mouse drag also flies) |
| A / D or ← / → | Bank left / right |
| Q / E | Rudder yaw |
| Shift / Ctrl | Throttle up / down (or mouse wheel) |
| 1–9, 0 | Set throttle directly |
| G | Landing gear up / down |
| F | Flaps cycle (up → takeoff → landing) |
| B or Space | Wheel brakes |
| C | Chase view / cockpit view |
| M | Mute / unmute |
| P or Esc | Pause |
| H | Help overlay |
| R | Restart contract |

The flight model is forgiving but honest: throttle against drag, pitch
trading speed for altitude, banked turns, a stall that drops the nose and
sounds the warning, gear and flap drag, ground effect on short final, fuel
that burns, and a hull that remembers every firm arrival. Ditch in a lake,
roll into a mountainside, run the clock out or bend the airframe and the
contract fails — with the reason on screen.

Sound is synthesised live with WebAudio — turboprop growl, slipstream wind
that howls in a dive, ring chimes, stall and terrain warnings, gear clunks,
touchdown thumps, thunder and the contract-complete fanfare. No audio files.

## Run it

Static files, no build step, no network. Either open `game/index.html` in a
desktop browser, or serve the folder:

```sh
node serve.ts            # http://localhost:8080
node serve.ts --port 8091
```

Screenshot staging (deterministic, seed 7):
`?shot=cover`, `?shot=menu`, `?shot=landing`, `?shot=storm` — see
`shots.json`.

Hand-in check (writes `game/`, `screenshots/` and `dossier.json`):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Source layout

One clear job per file under `game/src/`:

- `config.js` — the authored valley: 9 strips, 18 rings, 3 storm fronts,
  6 contracts, palette, scoring and help text.
- `random.js` — seeded PRNG, value-noise fbm, angle and format helpers.
- `world.js` — heightmap baking, lakes, strip flattening, forests,
  villages, clouds, stars, storm drift and queries.
- `flight.js` — aircraft state, physics, stall/gear/flaps/fuel/hull,
  contract objectives, scoring, grades, toasts and warnings.
- `render.js` — chase-camera projection, sky/aurora/stars/moon, terrain
  mesh, lakes, runways and edge lights, villages, pines, rings, storm
  fronts, clouds, particles, snow squalls and vignette.
- `plane.js` — the R-9 rescue plane artwork, cockpit frame, ground shadow.
- `hud.js` — compass tape, objective banner, minimap, nav arrow,
  instrument panel, toasts, warnings, title board, help, pause and
  end screens.
- `input.js` — keyboard axes, mouse-drag flying, wheel throttle, clicks.
- `audio.js` — WebAudio synthesis for engine, wind and every event sound.
- `shots.js` — deterministic screenshot staging for the four shots.
- `main.js` — boot, screen state machine, loop and wiring.

`main.ts` hands the entry in with the kit's vendored `buildDossier`
(`vendor/makefun-game.ts`, unchanged); `serve.ts` is a tiny static server
for local play.

## Screenshots

| | |
| --- | --- |
| ![Menu](screenshots/2-menu.jpg) | ![Landing](screenshots/3-landing.jpg) |
| ![Storm](screenshots/4-storm.jpg) | |

## License

MIT — see [LICENSE](LICENSE).
