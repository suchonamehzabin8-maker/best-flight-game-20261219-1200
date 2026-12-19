# Dawn Courier ✉

[![make.fun competition](https://make.fun/badge/best-flight-game-20261219-1200.svg?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)](https://make.fun/c/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/suchonamehzabin8-maker/best-flight-game-20261219-1200/rank.svg?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)](https://make.fun/c/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/suchonamehzabin8-maker/best-flight-game-20261219-1200/reward.svg?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)](https://make.fun/c/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

![Dawn Courier — banked toward a golden ring over the dawn sea](screenshots/1-cover.jpg)

One little mail plane. Three sorties before breakfast. **Dawn Courier** is a
chase-view flight game over a dawn archipelago: thread golden rings, parachute
parcels onto island villages, then bring her home through a storm onto one lit
strip. Everything — terrain, weather, instruments, engine note — is drawn and
synthesised in code. No libraries, no assets, no network.

## The sorties

| # | Sortie | The job |
|---|--------|---------|
| 1 | **Ring Run** ◎ | Thread 8 golden rings over the dawn sea, in order. Centre hits pay double; clipping a ring costs hull. |
| 2 | **Cargo Drop** ✉ | Drop parcels (SPACE) onto 5 island targets. Parcels drift with the wind — lead the target, drop low. 8 parcels, 5 targets. |
| 3 | **Storm Landing** ⛈ | Gusts, rain, lightning, 34% fuel. Find the lit strip and put her down slow and level — under 95 kt, gentle sink. SPACE flares. |

Fly them as a campaign (ENTER on the title screen) or pick a single sortie
with 1 / 2 / 3. Every sortie ends with a debrief ledger — objectives, time,
fuel and hull bonuses — and a grade from S to D.

## Flying her

Fuel burns with throttle, the wing stalls below 55 kt, wind pushes the
airframe (watch the wind readout and the windsock), and hard arrivals bend
the hull. Land gently on the home strip at any time to refuel and patch up —
then throttle up and depart again.

| Key | Action |
|-----|--------|
| ↑ / ↓ (W / S) | pitch — climb / descend |
| ← / → (A / D) | bank & turn |
| SHIFT / CTRL (+ / −) | throttle up / down |
| SPACE | drop parcel · flare on landing |
| Mouse | click the sky to steer with the pointer |
| P · M · H · R · ESC | pause · mute · handbook · restart · title |

The cockpit is fully lit: airspeed, attitude, altimeter and vertical-speed
gauges with needles, a compass tape, throttle quadrant, fuel and hull bars,
a chart minimap with your objective dashed in, and an edge arrow that points
at the next goal with range and height difference.

## Design notes

- **Pseudo-3D canvas renderer** (`game/src/render.js`): a chase camera projects
  every island, ring, cloud, lighthouse beam and runway light from world
  metres, painted far-to-near. Banking rolls the horizon; the sun sits at a
  fixed azimuth so turning east floods the frame with glitter on the water.
- **Flight model** (`game/src/main.js`): throttle sets an energy target, pitch
  trades speed for height, bank turns the nose, gusts are layered sines, and
  the stall drops the nose with a shake and a horn. Parcels inherit your
  velocity, open a chute, and drift with the wind before being judged.
- **Synthesised sound** (`game/src/audio.js`): a puttering radial engine that
  follows throttle, wind rush with airspeed, rain hiss and thunder in the
  storm, ring chimes that climb a scale, and a little fanfare at the debrief.
- **Deterministic screenshots**: `?shot=cover|title|storm|debrief&seed=7`
  stages frozen scenes for the dossier (see `shots.json`).

## Run it

```sh
node serve.ts        # then open http://localhost:8080
```

Or open `game/index.html` through any static file server. To hand the entry
in: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`.
