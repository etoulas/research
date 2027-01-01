"""Sources of the small things on roofs and streets, for tools/build_details.py.
usage: fetch_details.py OUTDIR DATA_DIR      writes laz/*.copc.laz (swissSURFACE3D, about 2,3 GB), plants.json (register of power plants), signs.json (what Mapillary detected in street images), solar/*.png (summer photo of every house with a registered solar plant)
Mapillary needs a token of your own: put it in MAPILLARY_TOKEN, or let a proxy add the header. It is not stored anywhere."""
import sys, os, io, csv, json, time, zipfile, urllib.request, urllib.parse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import frame as F
from concurrent.futures import ThreadPoolExecutor
from pyproj import Transformer
OUT = (sys.argv + [""])[1]; GEO = "https://data.geo.admin.ch"
def get(u, head={}, n=4):
    for k in range(n):
        try: return urllib.request.urlopen(urllib.request.Request(u, headers=head), timeout=120).read()
        except OSError:
            if k == n - 1: raise
            time.sleep(2 ** k)
def laser(q):
    f = f"swisssurface3d_2024_{q[0]}-{q[1]}"; p = f"{OUT}/laz/{f}_2056_5728.copc.laz"
    if os.path.exists(p): return 0
    for k in range(4):
        try: urllib.request.urlretrieve(f"{GEO}/ch.swisstopo.swisssurface3d/{f}/{os.path.basename(p)}", p + ".part"); break
        except OSError:
            if k == 3: raise
            time.sleep(2 ** k)
    os.replace(p + ".part", p); return 1
def plants():                                                 # solar plants: local x and z, kilowatts, year
    k = "ch.bfe.elektrizitaetsproduktionsanlagen"; z = zipfile.ZipFile(io.BytesIO(get(f"{GEO}/{k}/elektrizitaetsproduktionsanlagen/elektrizitaetsproduktionsanlagen_2056.csv.zip"))); L = []
    for q in csv.DictReader(io.TextIOWrapper(z.open("ElectricityProductionPlant.csv"), "utf-8-sig")):
        if q["SubCategory"] == "subcat_2" and q["_x"] and F.inside(x := float(q["_x"]) - F.E0, y := F.N0 - float(q["_y"])): L.append([round(x, 1), round(y, 1), float(q["TotalPower"] or 0), int(q["BeginningOfOperation"][:4])])
    json.dump(L, open(f"{OUT}/plants.json", "w")); return "solar plants", len(L)
def signs(S=512):                                             # [id, kind, x, z, direction it was seen from, last seen (ms)]
    T = Transformer.from_crs(2056, 4326, always_xy=True); I = Transformer.from_crs(4326, 2056, always_xy=True); head = {"Authorization": "OAuth " + os.environ["MAPILLARY_TOKEN"]} if os.environ.get("MAPILLARY_TOKEN") else {}
    def cell(a):
        p = [T.transform(F.E0 + a[0] + i * S, F.N0 - a[1] - j * S) for i in (0, 1) for j in (0, 1)]; box = [f(q[k] for q in p) for f in (min, max) for k in (0, 1)]
        r = json.loads(get("https://graph.mapillary.com/map_features?" + urllib.parse.urlencode(dict(fields="id,object_value,geometry,aligned_direction,last_seen_at", bbox=",".join("%.6f" % v for v in box), limit=2000)), head))["data"]
        assert len(r) < 2000, "too many in one request"; return r
    seen = {}
    with ThreadPoolExecutor(4) as ex:
        for r in ex.map(cell, [(x, z) for x in range(F.X0, F.X1, S) for z in range(F.Z0, F.Z1, S)]):
            for f in r:
                e, n = I.transform(*f["geometry"]["coordinates"]); x, z = e - F.E0, F.N0 - n
                if F.inside(x, z): seen[f["id"]] = [f["id"], f["object_value"], round(x, 2), round(z, 2), f.get("aligned_direction"), f.get("last_seen_at")]
    json.dump(sorted(seen.values()), open(f"{OUT}/signs.json", "w")); return "signs and objects from street images", len(seen)
def photos(m=3):                                              # canton of Zurich, summer 2026, 10 cm: panels are easier to see than in the photo of the game
    import roof_details
    def shot(o):
        (i, j, k), (_, P, _) = o; p = f"{OUT}/solar/{i}_{j}_{k}.png"
        if os.path.exists(p): return 0
        x0, z0, x1, z1 = P.bounds; x0 -= m; z0 -= m; x1 += m; z1 += m
        b = get("https://maps.zh.ch/wms/OrthoZHWMS?" + urllib.parse.urlencode(dict(SERVICE="WMS", VERSION="1.3.0", REQUEST="GetMap", LAYERS="ortho_s_2026", STYLES="", CRS="EPSG:2056", BBOX=f"{F.E0 + x0},{F.N0 - z1},{F.E0 + x1},{F.N0 - z0}", WIDTH=round((x1 - x0) * 10), HEIGHT=round((z1 - z0) * 10), FORMAT="image/png")))
        assert b[:4] == b"\x89PNG", b[:200]; open(p, "wb").write(b); return 1
    H = roof_details.solar_houses(OUT, sys.argv[2])
    with ThreadPoolExecutor(4) as ex: return "photos of solar houses", sum(ex.map(shot, H.items())), "new of", len(H)
if __name__ == "__main__":
    for d in ("laz", "solar"): os.makedirs(f"{OUT}/{d}", exist_ok=True)
    print(*plants(), flush=True); print(*signs(), flush=True); print(*photos(), flush=True)
    with ThreadPoolExecutor(3) as ex: print("laser tiles", sum(ex.map(laser, F.KM)), "new of", len(F.KM))
