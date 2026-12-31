#!/usr/bin/env bash
# Swisstopo open data for the whole map (tiles from frame.py). usage: fetch_swisstopo.sh OUTDIR
set -eu; T=$(cd "$(dirname "$0")" && pwd); cd "$1"; B=https://data.geo.admin.ch
python3 -c "
import sys; sys.path.insert(0, '$T')
from frame import KM, SHEETS
for e, n in KM:
    print(f'ch.swisstopo.swissimage-dop10/swissimage-dop10_2025_{e}-{n}/swissimage-dop10_2025_{e}-{n}_0.1_2056.tif')
    print(f'ch.swisstopo.swissalti3d/swissalti3d_2026_{e}-{n}/swissalti3d_2026_{e}-{n}_0.5_2056_5728.tif')
    print(f'ch.swisstopo.swisssurface3d-raster/swisssurface3d-raster_2024_{e}-{n}/swisssurface3d-raster_2024_{e}-{n}_0.5_2056_5728.tif')
for s in SHEETS: print(f'ch.swisstopo.swissbuildings3d_3_0/swissbuildings3d_3_0_2025_1092-{s}/swissbuildings3d_3_0_2025_1092-{s}_2056_5728.gdb.zip')" |
xargs -P 8 -I{} sh -c 'f=$(basename {}); [ -s "$f" ] || { curl -sf --retry 3 -o "$f.part" '$B'/{} && mv "$f.part" "$f" || echo "failed {}"; }'
