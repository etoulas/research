# Uschter zu Fuss: a walkable 3D Uster

<!-- AI-GENERATED-NOTE -->
> [!NOTE]
> This is an AI-generated research report. All text and code in this report was created by an LLM (Large Language Model). For more information on how these reports are created, see the [main research repository](https://github.com/etoulas/research).
<!-- /AI-GENERATED-NOTE -->

A first-person open world of Uster (canton of Zurich) in the browser, about 2,4 x 2,4 km around the railway station, including Winikon in the north and Hegetsbergstrasse and Oberuster in the east. It is an original game built on open geodata.

**Play:** https://etoulas.github.io/research/uster-3d-world/index.html

![Uster from above](preview-air.jpg)
![Hegetsbergstrasse](preview-hegetsberg.jpg)
![Uster castle](preview-castle.jpg)

## Can it be made from Google Street View?

No. The terms do not allow downloading the panoramas or building 3D models from them, and panoramas contain no geometry to walk through. Swiss open data is a better base: surveyed, current, and free to use with attribution.

## What is real and what is invented

| Real | Invented |
|---|---|
| Shapes and roofs of 4 116 buildings and shelters (swissBUILDINGS3D 3.0, gaps filled from the cadastral survey) | Facade colours, windows, shutters, balconies, shop interiors |
| Storeys of 2 731 buildings and age group (federal building register) | What the doors and windows look like |
| Edges of streets, pavements, car parks and water; 2 185 garden and retaining walls; 2 418 entrances (cadastral survey) | Crossings are placed from the map, their bars are generic |
| Terrain (2 m grid from the 0,5 m laser survey) and hills with their aerial photo | Cars, pedestrians, trains and their timetable |
| 19 094 trees with measured position and height | Tree species (evergreen or not is estimated) |
| Names, benches, hydrants, tracks, 290 shop signs (OpenStreetMap, Overture) | Extra street lamps, sign designs |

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

W A S D walk, mouse look, Shift run, Space jump or handbrake, E get in or out of a parked car, C car camera, M map with 14 places (or click anywhere), T time of day, O settings. Touch controls appear on phones.

## Four device modes

| | High | Laptop | Phone Pro | Fallback |
|---|---|---|---|---|
| Meant for | Graphics card | Computers without one | Recent phones and tablets with plenty of memory | Everything else |
| Draw calls, at most | 211 | 201 | 189 | 111 |
| Triangles, at most | 1 267 000 | 854 000 | 681 000 | 392 000 |
| Textures and shapes in graphics memory | 254 MB | 141 MB | 113 MB | 59 MB |
| People / moving cars | 46 / 26 | 30 / 20 | 18 / 12 | 8 / 6 |

Highest values at the 14 places of the map, by day and night (calculated memory, without the screen buffers). Before, there was one desktop version with up to 531 draw calls and 2,1 million triangles.

- **Automatic choice:** Laptop on computers, Phone Pro on phones and tablets that are fast enough in a short test, otherwise Fallback. High is a manual choice in the settings, which are remembered.
- **While playing** the resolution drops when frames take too long, then grass, shadows and tree distance. It rises again when there is room.
- **After a crash** the game starts in Fallback, says so and offers the way back.
- `?q=high`, `laptop`, `phone` or `fallback` in the address forces a mode.

## Measure it on your device

Open https://etoulas.github.io/research/uster-3d-world/index.html?stats or use *Settings, Show performance*. The overlay shows frame rate, slowest 1 % of frames, load and memory. *30 s benchmark* always runs the same route. *Test all modes* runs all four in a row in about 3 minutes and ends with a text to copy.

## How it works

- The map is cut into 25 pieces of 512 m. A background thread unpacks the shapes of all of them; sharp photos are only kept for the 9 nearest pieces (4 on phones), ground surfaces for the 4 nearest (9 in High).
- About 7 MB are loaded before the start button appears, 10 MB for the whole neighbourhood, 32 MB if you visit everything.
- Cars, furniture, balconies, trees and people are drawn from shared buffers (`js/pool.js`) that are refilled with whatever is near and in view. All distant trees are one draw call.
- Two shadow maps: a sharp one around the player for every frame, and a wide one for everything that stands still, redrawn only after a few metres or when the sun moves.
- Lamp lights exist only at night. Their shaders are built in advance.
- `js/world.js` streams, `js/chunk-worker.js` unpacks, `js/town.js` draws terrain, buildings and railway, `js/materials.js` holds the shaders, `js/quality.js` the modes, `js/walk.js` and `js/car.js` what the player can do.

## Limits

- Road bridges and underpasses are flattened to terrain level; station underpasses are missing.
- Buildings cannot be entered. Pedestrians and traffic follow simple rules.
- 55 surveyed structures without visible height are left out (underground garages, shelters, tanks).
- Pedestrians walk through garden walls.
- Tested in headless Chromium with software rendering only. The frame rate on real hardware is not measured yet, and the speed limit for the automatic choice on phones is an estimate.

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

Checks, with a local copy of three.js in THREE_DIR:

```
node tools/check.cjs THREE_DIR                     # loading, walking, driving, traffic, load limits, modes, crash, benchmark; 3 minutes
python tools/check_precision.py OVERTURE_DIR SURVEY_DIR SWISSTOPO_DIR CACHE_DIR data
node tools/shots.cjs OUT_DIR THREE_DIR castle:7    # screenshots
```

Python packages: numpy, scipy, shapely, pyproj, pillow, pyarrow, rasterio, mapbox_earcut, opencv-python-headless. The page loads three.js 0.186.1 from jsDelivr.

## Next steps

1. Adjust the modes to benchmark results from real devices.
2. Real physics, then a helicopter.
3. The kiosk at the platforms as the first building you can enter.
4. Bridges, underpasses and closer facades.

## Sources

© swisstopo (swissBUILDINGS3D, swissALTI3D, swissSURFACE3D, SWISSIMAGE). Cadastral survey: © Canton of Zurich and municipalities, open data. Federal Register of Buildings and Dwellings: © Federal Statistical Office. © OpenStreetMap contributors (ODbL). Overture Maps Foundation, places CDLA-Permissive 2.0. Distant terrain: Mapzen terrain tiles on AWS.
