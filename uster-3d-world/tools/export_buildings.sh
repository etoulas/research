#!/usr/bin/env bash
# Convert the swissBUILDINGS3D 3.0 geodatabases to WKT tables (needs gdal-bin). usage: export_buildings.sh SWISSTOPO_DIR
set -eu; T=$(cd "$(dirname "$0")" && pwd); cd "$1"; mkdir -p csv
read -r SHEETS BOX <<< "$(python3 -c "import sys; sys.path.insert(0, '$T'); from frame import *; print(','.join(SHEETS), int(E0 + X0), int(N0 - Z1), int(E0 + X1) + 1, int(N0 - Z0) + 1)")"
for s in ${SHEETS//,/ }; do mkdir -p b$s; unzip -qo swissbuildings3d_3_0_2025_1092-${s}_2056_5728.gdb.zip -d b$s
  for l in Roof Wall; do F=UUID,OBJEKTART,NAME_KOMPLETT,EGID,GEBAEUDEEINHEIT; [ $l = Wall ] && F=$F,GELAENDEPUNKT || F=$F,DACH_MAX,DACH_MIN
    ogr2ogr -f CSV csv/$l$s.csv b$s/*.gdb $l -spat $BOX -spat_srs EPSG:2056 -select $F -lco GEOMETRY=AS_WKT 2>/dev/null & done; done; wait
