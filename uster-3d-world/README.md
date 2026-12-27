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
| House walls against the cadastral outline | less than 0,01 m | 1,8 m (cause of the outliers not examined) | |

Street widths come from the survey. They are typically 1,2 m wider than the rounded widths tagged in OpenStreetMap.

## Controls

W A S D walk, mouse look, Shift run, Space jump or handbrake, E get in or out of a parked car, C car camera, M map with 14 places (or click anywhere), T time of day. Touch controls appear on phones. `?q=low` forces the light version.

## How it works

- The map is cut into 25 pieces of 512 m. A background thread unpacks the shapes of all of them; sharp photos and ground surfaces are only kept for the 9 nearest pieces (4 on phones).
- About 7 MB are loaded before the start button appears, 10 MB for the whole neighbourhood, 32 MB if you visit everything.
- Graphics memory is about 250 MB on a desktop (calculated). The first version needed about 540 MB for the ground alone.
- `js/world.js` streams, `js/chunk-worker.js` unpacks, `js/town.js` draws terrain, buildings and railway, `js/materials.js` holds the shaders.

## Limits

- Road bridges and underpasses are flattened to terrain level; station underpasses are missing.
- Buildings cannot be entered. Pedestrians and traffic follow simple rules.
- 55 surveyed structures without visible height are left out (underground garages, shelters, tanks).
- Tested in headless Chromium with software rendering only, so frame rate on real hardware is not measured.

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
node tools/check.cjs THREE_DIR                     # loading, streaming, walking, driving, traffic
python tools/check_precision.py OVERTURE_DIR SURVEY_DIR SWISSTOPO_DIR CACHE_DIR data
node tools/shots.cjs OUT_DIR THREE_DIR castle:7    # screenshots
```

Python packages: numpy, scipy, shapely, pyproj, pillow, pyarrow, rasterio, mapbox_earcut, opencv-python-headless. The page loads three.js 0.186.1 from jsDelivr.

## Next steps

1. Device modes (laptop, strong phones, fallback) and a benchmark.
2. Real physics, then a helicopter.
3. The kiosk at the platforms as the first building you can enter.
4. Bridges, underpasses and closer facades.

## Sources

© swisstopo (swissBUILDINGS3D, swissALTI3D, swissSURFACE3D, SWISSIMAGE). Cadastral survey: © Canton of Zurich and municipalities, open data. Federal Register of Buildings and Dwellings: © Federal Statistical Office. © OpenStreetMap contributors (ODbL). Overture Maps Foundation, places CDLA-Permissive 2.0. Distant terrain: Mapzen terrain tiles on AWS.
