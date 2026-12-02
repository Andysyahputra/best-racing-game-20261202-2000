# Switchyard Sprint

[![make.fun](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/Andysyahputra/best-racing-game-20261202-2000/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/Andysyahputra/best-racing-game-20261202-2000/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

An original top-down arcade racer built for the [make.fun "Make the best racing game" bounty](https://make.fun/bounty/best-racing-game-20261202-2000).

Thread a hand-built electric racer through a tight coastal rail yard at dusk. The Lantern Loop — a keyhole wrapped around a lightning bolt — runs a broad sweeper, a tight left-right chicane, a short straight, a heavy 180° hairpin and a fast kink back to the checkered finish line. Brake before the numbered boards, drift the hairpin, and hold the pack off for 3 laps.

- **3 cars, 3 ways to drive:** Needle (nimble wedge), Hauler (stable cab, strongest in a bump), Comet (fastest on the straight, easiest to spin).
- **6-car field:** 5 AI rivals on the racing line with gentle position-based pace adjustment, so the field stays close for the whole race.
- **Real racing feel:** countdown lights, drift + handbrake, off-road grip loss, collisions, dust and tire-scrape particles, speed streaks, impact shake, and fully synthesised WebAudio motor, squeal and chimes — no audio files.
- **HUD that stays off the road:** position, lap, lap time, best lap and a large speed readout in a band above the track, plus a standings strip at the side.

## Play

Open `game/index.html` in desktop Chrome, or serve the `game/` folder with any static server. Arrow keys or WASD to drive, Space for the handbrake, mouse to pick a car and start.

## Layout

- `game/index.html` — document shell
- `game/style.css` — layout, HUD panels, menus
- `game/track.js` — track spline, markings, scenery, checkpoints
- `game/cars.js` — car definitions, physics, collisions, AI driving
- `game/render.js` — Canvas drawing, particles, camera effects, HUD
- `game/audio.js` — synthesised sound
- `game/game.js` — input, menus, countdown, race state, laps, results
- `main.ts` — hands the game in: copies `game/` + `screenshots/` to `/output` and writes `/output/dossier.json`
- `screenshots/` — 4 real renders of the game

License: MIT.
