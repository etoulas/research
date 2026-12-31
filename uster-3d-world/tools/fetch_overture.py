"""Download an Overture Maps extract (includes OpenStreetMap data) around Uster station.
usage: fetch_overture.py OUTDIR"""
import sys, os
from concurrent.futures import ThreadPoolExecutor
import pyarrow.parquet as pq, pyarrow.dataset as ds, pyarrow.compute as pc
from pyarrow import fs
REL = "2026-12-16.0"
BBOX = (8.6805, 47.3308, 8.7480, 47.3662)   # w,s,e,n: the whole map plus about 100 m (water: the whole lake, see below)
THEMES = [("buildings","building"),("buildings","building_part"),("transportation","segment"),
          ("base","land_use"),("base","water"),("base","land"),("base","infrastructure"),("base","land_cover"),("places","place"),("addresses","address")]
out = sys.argv[1]
s3 = fs.S3FileSystem(anonymous=True, region="us-west-2", proxy_options=os.environ.get("HTTPS_PROXY") or None)
w,s,e,n = BBOX
flt = (pc.field("bbox","xmin")<e)&(pc.field("bbox","xmax")>w)&(pc.field("bbox","ymin")<n)&(pc.field("bbox","ymax")>s)
def get(t):
    f=flt if t[1]!="water" else (pc.field("bbox","xmin")<8.77)&(pc.field("bbox","xmax")>8.65)&(pc.field("bbox","ymin")<47.39)&(pc.field("bbox","ymax")>47.31)
    p=f"overturemaps-us-west-2/release/{REL}/theme={t[0]}/type={t[1]}/"
    tb=ds.dataset(p,filesystem=s3,format="parquet").to_table(filter=f)
    pq.write_table(tb,f"{out}/{t[1]}.parquet"); return t[1],tb.num_rows
with ThreadPoolExecutor(5) as ex:
    for r in ex.map(get, THEMES): print(*r, flush=True)
