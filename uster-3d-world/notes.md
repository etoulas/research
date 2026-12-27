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
- Trees: local maxima of (surface - terrain) away from buildings, 13 704 trees. The photo was taken in leafless March, so green crowns are treated as evergreens.
- Ground edges use signed distance fields (two WebP files, 0,5 m per pixel), giving sharp kerbs without a huge texture.
- Hashing interpolated vertex attributes in the shader gave streaks in the windows; rounding them first fixed it.
- OSM y axis vs. three.js z axis: my first jump targets were mirrored north-south.

## Checks (headless Chromium, software rendering)
- 2 400 frames of running from all 10 spots with changing direction: 0 wall crossings.
- Walking 2,6 m/s, running 6,8 m/s, entering, driving and leaving a car, both trains moving, map, touch layout.
- Not measured: frame rate on a real graphics card. The page lowers its resolution when frames take longer than 24 ms.
