"""Download an Overture Maps extract (includes OpenStreetMap data) around Uster station.
usage: fetch_overture.py OUTDIR"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from frame import E0, N0, X0, X1, Z0, Z1
from pyproj import Transformer
from concurrent.futures import ThreadPoolExecutor
import pyarrow.parquet as pq, pyarrow.dataset as ds, pyarrow.compute as pc
from pyarrow import fs
REL = "2026-12-16.0"
T = Transformer.from_crs(2056, 4326, always_xy=True); c = [T.transform(E0 + x, N0 - z) for x in (X0 - 100, X1 + 100) for z in (Z0 - 100, Z1 + 100)]
BBOX = (min(p[0] for p in c), min(p[1] for p in c), max(p[0] for p in c), max(p[1] for p in c))   # w,s,e,n: the whole map plus about 100 m
THEMES = [("buildings","building"),("buildings","building_part"),("transportation","segment"),
          ("base","land_use"),("base","water"),("base","land"),("base","infrastructure"),("base","land_cover"),("places","place"),("addresses","address")]
out = sys.argv[1]
s3 = fs.S3FileSystem(anonymous=True, region="us-west-2", proxy_options=os.environ.get("HTTPS_PROXY") or None)
w,s,e,n = BBOX
flt = (pc.field("bbox","xmin")<e)&(pc.field("bbox","xmax")>w)&(pc.field("bbox","ymin")<n)&(pc.field("bbox","ymax")>s)
def get(t):
    p=f"overturemaps-us-west-2/release/{REL}/theme={t[0]}/type={t[1]}/"
    tb=ds.dataset(p,filesystem=s3,format="parquet").to_table(filter=flt)
    pq.write_table(tb,f"{out}/{t[1]}.parquet"); return t[1],tb.num_rows
with ThreadPoolExecutor(5) as ex:
    for r in ex.map(get, THEMES): print(*r, flush=True)
