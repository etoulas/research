#!/usr/bin/env bash
# Swisstopo open data for the 5 x 4 km around Uster station. usage: fetch_swisstopo.sh OUTDIR
set -eu; cd "$1"; B=https://data.geo.admin.ch
{ for e in 2694 2695 2696 2697 2698; do for n in 1243 1244 1245 1246; do
  echo ch.swisstopo.swissimage-dop10/swissimage-dop10_2025_$e-$n/swissimage-dop10_2025_$e-${n}_0.1_2056.tif
  echo ch.swisstopo.swissalti3d/swissalti3d_2026_$e-$n/swissalti3d_2026_$e-${n}_0.5_2056_5728.tif
  echo ch.swisstopo.swisssurface3d-raster/swisssurface3d-raster_2024_$e-$n/swisssurface3d-raster_2024_$e-${n}_0.5_2056_5728.tif
done; done
for s in 31 32 33 34; do echo ch.swisstopo.swissbuildings3d_3_0/swissbuildings3d_3_0_2025_1092-$s/swissbuildings3d_3_0_2025_1092-${s}_2056_5728.gdb.zip; done; } |
xargs -P 8 -I{} sh -c 'f=$(basename {}); [ -s "$f" ] || { curl -sf --retry 3 -o "$f.part" '$B'/{} && mv "$f.part" "$f" || echo "failed {}"; }'
