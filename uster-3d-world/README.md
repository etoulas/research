# Uschter zu Fuss: a walkable 3D Uster

<!-- AI-GENERATED-NOTE -->
> [!NOTE]
> This is an AI-generated research report. All text and code in this report was created by an LLM (Large Language Model). For more information on how these reports are created, see the [main research repository](https://github.com/etoulas/research).
<!-- /AI-GENERATED-NOTE -->

A first-person open world of Uster (canton of Zurich) in the browser, about 2,4 x 2,4 km around the railway station, including Winikon in the north and Hegetsbergstrasse and Oberuster in the east. It is an original game built on open geodata.

**Play:** https://etoulas.github.io/research/uster-3d-world/index.html

![Buying a coffee in the kiosk](preview-kiosk.jpg)
![The kiosk at the station square in the evening](preview-kiosk-night.jpg)
![Flying over the town along the railway](preview-air.jpg)
![Under the parachute above the centre](preview-chute.jpg)
![Hegetsbergstrasse](preview-hegetsberg.jpg)
![Uster castle](preview-castle.jpg)
![A crash in Bankstrasse](preview-crash.jpg)

## Can it be made from Google Street View?

No. The terms do not allow downloading the panoramas or building 3D models from them, and panoramas contain no geometry to walk through. Swiss open data is a better base: surveyed, current, and free to use with attribution.

## What is real and what is invented

| Real | Invented |
|---|---|
| Shapes and roofs of 4 116 buildings and shelters (swissBUILDINGS3D 3.0, gaps filled from the cadastral survey) | Facade colours, windows, shutters, balconies |
| Storeys of 2 731 buildings and age group (federal building register) | What the doors and windows look like |
| Edges of streets, pavements, car parks and water; 2 185 garden and retaining walls; 2 418 entrances (cadastral survey) | Crossings are placed from the map, their bars are generic |
| Terrain (2 m grid from the 0,5 m laser survey) and hills with their aerial photo | Cars, pedestrians, trains and their timetable |
| 19 094 trees with measured position and height | Tree species (evergreen or not is estimated) |
| Names, benches, hydrants, tracks, 290 shop signs (OpenStreetMap, Overture) | Extra street lamps, sign designs |
| Walls, roof and place of the pavilion between station square and platforms | Everything in the kiosk: windows, door, furniture, products, prices, people. The map has its shop sign at the station building; I moved it to the pavilion |

So roofs, volumes, streets and walls match the real town, while **facades are plausible rather than photorealistic**. No open dataset has street-level facade photos that could be used here.

## How precise is it?

`tools/check_precision.py` compares the published files with the survey data:

| Measured | Half within | 90 % within | 95 % within |
|---|---|---|---|
| Terrain height on streets | 0,02 m | | 0,09 m |
| Terrain height everywhere outside buildings | 0,02 m | | 0,16 m |
| Street edges | 0,04 m | 0,07 m | |
| House walls above ground against the cadastral outline | less than 0,01 m | 0,35 m | 1,6 m |

An earlier version of this table said 1,8 m for 90 % of the walls. That number counted basement walls that lie entirely below ground. Of the 4,5 % of visible walls that still are more than 1,8 m from the outline, about two thirds stand inside it, half of all where the laser survey shows a real step in the building. A quarter belong to buildings that are missing in the cadastral survey.

Street widths come from the survey. They are typically 1,2 m wider than the rounded widths tagged in OpenStreetMap.

## Controls

| Key | On foot | In the car | In the helicopter | Falling, parachute |
|---|---|---|---|---|
| W A S D | walk | gas, brake and reverse, steer | fly forward, back, sideways | steer; W faster, S slower |
| Mouse | look around | look around | turn | look around |
| Space | jump; hold it at a wall to climb | handbrake | climb | open the parachute |
| Shift | run | | sink (or Q) | |
| E | get into a parked car or a helicopter; buy at the counter, 1 to 6 choose | get out | get out; in the air jump out | |
| C | | camera behind the car or at the wheel | camera outside or in the cockpit | camera outside or inside |

M map with 17 places (or click anywhere), T time of day, O settings. Touch controls appear on phones; the buttons change with what you are doing.

## What you can do

- **Climb** any wall by holding Space, sideways with A and D, let go to drop. At the top you pull yourself onto the roof, also around eaves. Of 200 random houses, 197 can be climbed, and so can the castle and the Reformed church.
- **Stand and walk** on roofs, garden walls, platforms, cars and trains. Moving vehicles carry you along.
- **Drive** cars with weight and suspension. Walls, trees and lamps stop them, parked cars are pushed away, bins fly off. A car on its roof is put back on its wheels after 3 seconds.
- **Crash** into traffic: the other car spins freely, stops, and drives on when its lane is clear. There is no damage and nobody gets hurt: pedestrians leap aside.
- **Fly** one of two helicopters: a red and white one on the roof of the hospital, a dark blue one on the lawn by the Stadthaus. Both are marked with an H on the maps. Up to 220 km/h and 600 m above the station. It turns to where you look, hovers by itself when you let go, and has a search light at night.
- **Land** on the ground or on flat roofs, get out and walk around up there. If you hit something, the helicopter is pushed away and rights itself.
- **Jump out** in the air with a parachute, and land on a street or a roof. If you forget to open it, it opens by itself about 40 m above whatever is below. It also works when you fall off a high-rise. The empty helicopter lands on its own; the map brings it back to its place.

- **Go into the kiosk** at the station square, the first building that is open. The door slides open by itself. You start every visit to the page with CHF 20.00. At the counter there are coffee, Gipfeli, sandwiches, mineral water, chocolate and magazines. What you buy is in your hand for a few seconds. A coffee makes you run at 34 instead of 24 km/h for 30 seconds.

## Four device modes

| | High | Laptop | Phone Pro | Fallback |
|---|---|---|---|---|
| Meant for | Graphics card | Computers without one | Recent phones and tablets with plenty of memory | Everything else |
| Draw calls, at most | 214 | 213 | 197 | 119 |
| Triangles, at most | 1 277 000 | 892 000 | 702 000 | 395 000 |
| Textures and shapes in graphics memory | 265 MB | 152 MB | 124 MB | 66 MB |
| People / moving cars | 46 / 26 | 30 / 20 | 18 / 12 | 8 / 6 |

Highest values at the 17 places of the map and at six points in front of and inside the kiosk, by day and night, and from 60, 150, 300 and 600 m above the ground (calculated memory, without the screen buffers).

- **Automatic choice:** Laptop on computers, Phone Pro on phones and tablets that are fast enough in a short test, otherwise Fallback. After *Test all modes* the best mode that held 57 fps is used. A choice in the settings is remembered and always wins.
- **While playing** the resolution drops when frames take too long, then grass, shadows and tree distance. It rises again when there is room.
- **After a crash** the game starts in Fallback, says so and offers the way back.
- `?q=high`, `laptop`, `phone` or `fallback` in the address forces a mode.

## Measure it on your device

Open https://etoulas.github.io/research/uster-3d-world/index.html?stats or use *Settings, Show performance*. The overlay shows frame rate, slowest 1 % of frames, load, physics time and memory. *35 s benchmark* always runs the same route, now with a flight over the town as the seventh place. *Test all modes* runs all four in a row in 3 to 4 minutes and ends with a text to copy.

## How it works

- The map is cut into 25 pieces of 512 m. A background thread unpacks the shapes of all of them; sharp photos are only kept for the 9 nearest pieces (4 on phones), ground surfaces for the 4 nearest (9 in High).
- About 7 MB of map are loaded before the start button appears, 10 MB for the whole neighbourhood, 32 MB if you visit everything. The physics engine adds 1,7 MB.
- Cars, furniture, balconies, trees and people are drawn from shared buffers (`js/pool.js`) that are refilled with whatever is near and in view. All distant trees are one draw call.
- Two shadow maps: a sharp one around the player for every frame, and a wide one for everything that stands still, redrawn only after a few metres or when the sun moves.
- Lamp lights exist only at night. Their shaders are built in advance, and each one is drawn once with a single triangle while loading or right after, so that a phone does not have to finish it in the middle of the game.
- Physics: [Rapier](https://rapier.rs) 0.21.0, 60 fixed steps per second whatever the frame rate, positions are smoothed in between. Terrain, houses and garden walls are always solid; 28 000 trees, hedges, lamps and benches only within about 50 m. A step takes 0,3 ms, the slowest 1 % 0,6 ms (Laptop and High modes, measured in the headless browser).
- What stands still is fixed until something is about to touch it. That keeps 3 555 parked cars in place at no cost.
- Traffic follows the streets but has bodies. If a car does not move as it was told, something has hit it, and the engine takes over.
- From the air: details are chosen by true distance, not by distance on the map. Trees below you are pictures taken from above, the wide shadow covers more ground, the haze gets thinner with height, and the map loads ahead in the direction of flight.
- Buildings you can enter are listed in `js/interiors.js`. Their walls are left out of the map pieces and built with windows, a sliding door and a room behind. What is inside comes from a plan like `js/interiors/kiosk.js`; another building needs little more than such a file. The light indoors is calculated once while loading and stored in the surfaces, so it costs nothing while playing. Goods and people are drawn within 60 m only.
- The helicopters are bodies in the same engine. Trains throw them off the track, and they push parked cars. If one is wedged between walls, only its cabin stays solid until it has slipped out to the open side.
- `js/world.js` streams, `js/chunk-worker.js` unpacks, `js/town.js` draws terrain, buildings and railway, `js/materials.js` holds the shaders, `js/quality.js` the modes, `js/physics.js` the solid world, `js/cars.js` everything that can be pushed, `js/actors.js` traffic, pedestrians and trains. What the player can do is in `js/walk.js`, `js/car.js`, `js/heli.js`, `js/chute.js` and `js/shop.js`; the values for how it feels are at the top of each.

## Limits

- Road bridges and underpasses are flattened to terrain level; station underpasses are missing.
- Only the kiosk can be entered. Money and coffee last until you close or reload the page, only changing the graphics mode keeps them.
- Traffic ignores one-way streets and traffic lights. In narrow junctions corners of two cars can overlap for a moment (0,02 to 0,15 % of the time). A car whose lane stays blocked after a crash is taken away after 40 seconds at most.
- About 1 % of the parked cars stand partly in a wall in the source data and hardly move when hit.
- 55 surveyed structures without visible height are left out (underground garages, shelters, tanks).
- After a hit the helicopter is upright again within 3 seconds in more than 99 % of the cases, otherwise a little later. Trees stop it like a pole does: their crowns are not solid.
- An empty helicopter needs up to about 90 seconds to land from high up.
- Needs WebAssembly. Where it is turned off, for example in the iPhone's Lockdown Mode, the start page says so.
- Tested in headless Chromium with software rendering. On real hardware, one laptop with an Apple chip was measured with physics but before the helicopter: all four modes ran at 60 fps, the limit of its screen, and physics took 0 to 1 ms per picture. An iPhone 18 Pro was measured with the helicopter but before the kiosk: it ran all four modes, Laptop at 60 fps nearly everywhere (54,6 from above), High at 45 to 60 fps. At the station at night it stuttered briefly (slowest 1 % of the pictures: 14 fps in Laptop). The shaders are drawn in advance since then; whether that is enough has not been measured on a phone yet.

## Rebuild the data

```
python tools/fetch_overture.py OVERTURE_DIR
python tools/fetch_survey.py SURVEY_DIR            # canton of Zurich and federal building register
bash tools/fetch_swisstopo.sh SWISSTOPO_DIR        # about 1,2 GB
bash tools/export_buildings.sh SWISSTOPO_DIR       # needs gdal-bin
python tools/fetch_horizon.py CACHE_DIR
npm install --prefix KTX_DIR ktx2-encoder@0.6.0
python tools/build_world.py OVERTURE_DIR SURVEY_DIR SWISSTOPO_DIR CACHE_DIR data
python tools/build_textures.py OVERTURE_DIR SURVEY_DIR SWISSTOPO_DIR CACHE_DIR data KTX_DIR
```

Checks, with local copies from npm: three.js in THREE_DIR and `@dimforge/rapier3d-compat` in the same `node_modules`:

```
node tools/check.cjs THREE_DIR                     # 28 groups: loading, walls, roofs, climbing, driving, crashes, flying, parachute, traffic, kiosk, load limits, modes ...; about 7 minutes
python tools/check_precision.py OVERTURE_DIR SURVEY_DIR SWISSTOPO_DIR CACHE_DIR data
node tools/shots.cjs OUT_DIR THREE_DIR castle:7    # screenshots
```

Python packages: numpy, scipy, shapely, pyproj, pillow, pyarrow, rasterio, mapbox_earcut, opencv-python-headless. The page loads three.js 0.186.1 and Rapier 0.21.0 from jsDelivr.

## Next steps

1. Adjust flying, driving, climbing and the modes to feedback from real devices.
2. Bridges and underpasses.
3. Closer facades, better trees and cars, streets, light, landmarks.

## Sources

© swisstopo (swissBUILDINGS3D, swissALTI3D, swissSURFACE3D, SWISSIMAGE). Cadastral survey: © Canton of Zurich and municipalities, open data. Federal Register of Buildings and Dwellings: © Federal Statistical Office. © OpenStreetMap contributors (ODbL). Overture Maps Foundation, places CDLA-Permissive 2.0. Distant terrain: Mapzen terrain tiles on AWS.
