# Uschter zu Fuss: a walkable 3D Uster

<!-- AI-GENERATED-NOTE -->
> [!NOTE]
> This is an AI-generated research report. All text and code in this report was created by an LLM (Large Language Model). For more information on how these reports are created, see the [main research repository](https://github.com/etoulas/research).
<!-- /AI-GENERATED-NOTE -->

A first-person open world of central Uster (canton of Zurich) in the browser, about 1,9 x 1,9 km around the railway station. It is an original game built on open geodata.

**Play:** https://etoulas.github.io/research/uster-3d-world/index.html (once this folder is on the main branch)

![Uster from above](preview-air.jpg)
![Uster castle](preview-castle.jpg)
![Driving](preview-drive.jpg)

## Can it be made from Google Street View?

No. The terms do not allow downloading the panoramas or building 3D models from them, and panoramas contain no geometry to walk through. Swiss open data is a better base: surveyed, current, and free to use with attribution.

## What is real and what is invented

| Real | Invented |
|---|---|
| Building shapes and roofs: 2 907 buildings, swissBUILDINGS3D 3.0 | Facade colours, windows, shutters, balconies, shop interiors |
| Terrain and hills, swissALTI3D | Cars, pedestrians, trains and their timetable |
| Roof and ground colours, SWISSIMAGE aerial photo | Tree species (evergreen or not is estimated) |
| 13 704 trees with measured position and height | Extra street lamps where the map has none |
| Streets, names, zebra crossings, benches, hydrants, tracks, 271 shop signs (OpenStreetMap, Overture) | Sign designs |

So roofs, volumes and streets match the real town, while **facades are plausible rather than photorealistic**. No open dataset has street-level facade photos that could be used here.

## Controls

W A S D walk, mouse look, Shift run, Space jump or handbrake, E get in or out of a parked car, C car camera, M map with 10 places (or click anywhere), T time of day. Touch controls appear on phones. `?q=low` forces the light version.

## Limits

- Road bridges and underpasses are flattened to terrain level; station underpasses are missing.
- Buildings cannot be entered. Pedestrians and traffic follow simple rules.
- The desktop version uses an 8192 px aerial texture, about 350 MB of graphics memory.
- Tested in headless Chromium with software rendering only, so frame rate on real hardware is not measured.

## Rebuild the data

```
python tools/fetch_overture.py OVERTURE_DIR
bash tools/fetch_swisstopo.sh SWISSTOPO_DIR        # about 900 MB
bash tools/export_buildings.sh SWISSTOPO_DIR       # needs gdal-bin
python tools/swiss.py SWISSTOPO_DIR data           # photo tiles
python tools/build_world.py OVERTURE_DIR CACHE_DIR data SWISSTOPO_DIR
node tools/shots.cjs OUT_DIR THREE_DIR castle:7    # screenshots
```

Python packages: numpy, scipy, shapely, pyproj, pillow, pyarrow, rasterio, mapbox_earcut. The page loads three.js 0.186.1 from jsDelivr.

## Next steps

1. Facades of landmarks from your own photos, projected onto the surveyed walls.
2. Underpasses and bridges at the station.
3. Missions, interiors, buses on their real routes.

## Sources

© swisstopo (swissBUILDINGS3D, swissALTI3D, swissSURFACE3D, SWISSIMAGE). © OpenStreetMap contributors (ODbL). Overture Maps Foundation, places CDLA-Permissive 2.0. Distant terrain: Mapzen terrain tiles on AWS.
