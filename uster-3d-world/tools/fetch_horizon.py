"""Aerial photo of the 16 x 16 km around the map in 2 m resolution, reduced to one 2048 px picture for the horizon.
usage: fetch_horizon.py CACHE_DIR      writes horizon.npy (row 0 = north)"""
import sys, os, json, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np, cv2, rasterio
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from frame import E0, N0
from pyproj import Transformer
OUT, HALF, N = sys.argv[1], 8000, 2048; I = Transformer.from_crs(2056, 4326, always_xy=True); os.makedirs(f"{OUT}/hz", exist_ok=True)
c = [I.transform(E0 + a * HALF, N0 + b * HALF) for a in (-1, 1) for b in (-1, 1)]
url = "https://data.geo.admin.ch/api/stac/v1/collections/ch.swisstopo.swissimage-dop10/items?limit=100&bbox=" + ",".join(str(f([p[k] for p in c])) for f, k in ((min, 0), (min, 1), (max, 0), (max, 1)))
best = {}
while url:
    d = json.load(urllib.request.urlopen(url, timeout=60))
    for f in d["features"]:
        _, year, km = f["id"].rsplit("_", 2); a = [v["href"] for v in f["assets"].values() if "_2_2056" in v["href"]]
        if a and year > best.get(km, ("",))[0]: best[km] = (year, a[0])
    url = next((l["href"] for l in d["links"] if l["rel"] == "next"), None)
def get(t):
    p = f"{OUT}/hz/{t[0]}_{t[1][0]}.tif"
    if not os.path.exists(p): urllib.request.urlretrieve(t[1][1], p + ".part"); os.replace(p + ".part", p)
    return t[0], p
with ThreadPoolExecutor(8) as ex: files = list(ex.map(get, best.items()))
R = 4; M = 2 * HALF // R; big = np.zeros((M, M, 3), np.uint8)                       # 4 m mosaic first
for km, p in files:
    e, n = [int(v) * 1000 for v in km.split("-")]
    with rasterio.open(p) as s: a = np.moveaxis(s.read([1, 2, 3], out_shape=(3, 1000 // R, 1000 // R), resampling=rasterio.enums.Resampling.average), 0, -1)
    i, j = round((e - E0 + HALF) / R), round((N0 + HALF - n - 1000) / R); i0, j0 = max(i, 0), max(j, 0); i1, j1 = min(i + a.shape[1], M), min(j + a.shape[0], M)
    if i1 > i0 and j1 > j0: big[j0:j1, i0:i1] = a[j0 - j:j1 - j, i0 - i:i1 - i]
h = cv2.resize(big, (N, N), interpolation=cv2.INTER_AREA); np.save(f"{OUT}/horizon.npy", h); print(len(files), "tiles, empty share", round(float((h.sum(2) == 0).mean()), 4))
