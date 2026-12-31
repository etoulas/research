#!/usr/bin/env bash
# Convert the four swissBUILDINGS3D 3.0 geodatabases to WKT tables (needs gdal-bin). usage: export_buildings.sh SWISSTOPO_DIR
set -eu; cd "$1"; mkdir -p csv
for s in 31 32 33 34; do mkdir -p b$s; unzip -qo swissbuildings3d_3_0_2025_1092-${s}_2056_5728.gdb.zip -d b$s
  for l in Roof Wall; do F=UUID,OBJEKTART,NAME_KOMPLETT,EGID,GEBAEUDEEINHEIT; [ $l = Wall ] && F=$F,GELAENDEPUNKT || F=$F,DACH_MAX,DACH_MIN
    ogr2ogr -f CSV csv/$l$s.csv b$s/*.gdb $l -spat 2694099 1243179 2698708 1246764 -spat_srs EPSG:2056 -select $F -lco GEOMETRY=AS_WKT 2>/dev/null & done; done; wait
