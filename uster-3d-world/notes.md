# Notes: walkable 3D Uster

## Which data can be used
- Google Street View: ruled out. Its terms do not allow downloading panoramas or deriving 3D models from them, and a panorama has no geometry to walk through. Google's Photorealistic 3D Tiles need a billed API key, may not be stored, and look melted at eye level.
- Overture Maps (contains OpenStreetMap) is readable anonymously from S3. Release 2026-12-16.0. Good for streets, shops, furniture. Building heights there are mostly machine-estimated and clearly too low (the reformed church is listed as 5,4 m high).
- `place` in Overture includes private people at home addresses. Only shop, food and public categories with confidence >= 0,77 are used.
- First version used Overture footprints with guessed roofs. Replaced once data.geo.admin.ch was allowed in the environment.
- Swisstopo open data for the 3 x 3 km: swissBUILDINGS3D 3.0 (2025), swissALTI3D (2026, 0,5 m), swissSURFACE3D raster (2024, 0,5 m), SWISSIMAGE (2025, 10 cm).

## Things learned
- swissBUILDINGS3D geodatabases store TINs. pyogrio cannot read them and GeoJSON export silently writes null geometry. `ogr2ogr -f CSV -lco GEOMETRY=AS_WKT` works; the geometry column is called SHAPE.
- Wall triangles are merged into flat panels, each with its own width and height, so one shader can lay out windows on every facade.
- Terrain data is interpolated under buildings, which made earth mounds in front of facades. Terrain under each building is now levelled to its lower edge.
- Track beds are levelled to a running median along the rail, which also bridges the dips at road underpasses.
- Trees: local maxima of (surface - terrain) away from buildings, 13 683 trees in the first version (13 704 was a counting error). The photo was taken in leafless March, so green crowns are treated as evergreens.
- Ground edges use signed distance fields (two WebP files, 0,5 m per pixel), giving sharp kerbs without a huge texture.
- Hashing interpolated vertex attributes in the shader gave streaks in the windows; rounding them first fixed it.
- OSM y axis vs. three.js z axis: my first jump targets were mirrored north-south.

## Checks (headless Chromium, software rendering)
- 2 400 frames of running from all 10 spots with changing direction: 0 wall crossings.
- Walking 2,6 m/s, running 6,8 m/s, entering, driving and leaving a car, both trains moving, map, touch layout.
- Not measured: frame rate on a real graphics card. The page lowers its resolution when frames take longer than 24 ms.

# Phase 1: larger, more precise map in pieces (27.12.2026)

## Data
- Hegetsbergstrasse lies 885 to 1 268 m east of the station, so the map grew 512 m to the east and to the north: x -1024 to 1536, z -1536 to 1024.
- The canton's cadastral survey is open as a WFS (`maps.zh.ch/wfs/OGDZHWFS`), the other two services need a login. Tiles of 460 m with retries, because connections drop. It covers 100 % of the map with surface types.
- The building register (`public.madd.bfs.admin.ch/zh.zip`) joins by federal building ID: 3 567 of 3 727 3D buildings have one. Storeys are used if they give 2,3 to 4,7 m per storey.
- 161 buildings and 228 shelters are only in the cadastral survey. They get flat roofs at the height of the laser surface. 55 more have an ID but no height. I first took them for new buildings; the register shows construction years from 1887 to 2020 and mostly class 1274, so they are underground structures.
- OpenStreetMap widths are rounded guesses (3, 4, 5, 6 m). The first version's own table was wrong as well. Widths are now measured across the surveyed street every 4 m.

## Things learned
- A 2 m terrain grid halves the error of the 4 m grid but also shows laser noise as dents in the street. Smoothing only where the change stays under 6 to 12 cm removes the dents and keeps steps.
- Distances to street edges stored in 12,5 cm steps make kerbs wobble. 3 cm steps near the edge fix it for 50 % more file size.
- KTX2 (ETC1S) works from Node with `ktx2-encoder`, but one picture may have at most about 12 million pixels, so the overview is 3 072 px.
- three.js uploads array texture layers only from a full copy in main memory. The layers are therefore written with WebGL directly, which saves about 80 MB.
- Import maps do not reach workers, so `chunk-worker.js` has no imports.
- Shader lookups that jump between pieces need explicit gradients, otherwise a thin line appears at every border.
- Building outlines in the data are roof outlines. "Inside the outline" includes the space under eaves; the wall test must use the walls. Outlines with courtyards need the even-odd rule.
- Parked cars were half of all triangles. Small objects are now only drawn up to 170 to 420 m.

## Checks (headless Chromium, software rendering)
- `tools/check.cjs`: all pieces load; ground meshes match the height grid; streaming after 7 jumps across the map; 33 600 running and jumping steps and 12 600 driving steps without crossing a wall; cars overlap in fewer than 0,1 % of samples; phone layout without compressed textures; one simulation step takes 0,14 ms.
- Start view: 427 draw calls and 2,1 million triangles, other places 1,3 to 1,8 million. The first version had 1,4 to 2,5 million on a smaller map.
- Not measured: frame rate on a real graphics card.
