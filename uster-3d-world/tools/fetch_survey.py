"""Official survey (canton of Zurich, open data) and federal building register for the whole map.
usage: fetch_survey.py OUTDIR      writes cover.json, objects_f.json, objects_l.json, doors.json, lake.json, register.json"""
import sys, os, io, csv, json, time, zipfile, urllib.request, urllib.parse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import frame as F
from concurrent.futures import ThreadPoolExecutor
OUT = sys.argv[1]; E0, N0 = F.E0, F.N0; X0, X1, Z0, Z1 = F.X0 - 100, F.X1 + 100, F.Z0 - 100, F.Z1 + 100; STEP = 460
WFS = "https://maps.zh.ch/wfs/OGDZHWFS?"
LAYERS = dict(cover="ogd-0401_arv_basis_avzh_bodenbedeckung_f", objects_f="ogd-0402_arv_basis_avzh_einzelobjekte_f", objects_l="ogd-0402_arv_basis_avzh_einzelobjekte_l", doors="ogd-0406_arv_basis_avzh_gebaeudeeingang_p")
def page(t, box, start):
    q = dict(SERVICE="WFS", VERSION="2.0.0", REQUEST="GetFeature", SRSNAME="EPSG:2056", TYPENAMES="ms:" + t, COUNT=2000, STARTINDEX=start, OUTPUTFORMAT="application/json; subtype=geojson", BBOX="%d,%d,%d,%d,urn:ogc:def:crs:EPSG::2056" % box)
    for k in range(4):
        try: return json.load(urllib.request.urlopen(WFS + urllib.parse.urlencode(q), timeout=60))["features"]
        except (OSError, ValueError):                             # dropped connection or cut-off answer
            if k == 3: raise
            time.sleep(2 ** k)
def cell(job):
    t, box = job; out = []; p = f"{OUT}/tiles/{t}_{box[0]}_{box[1]}.json"
    if os.path.exists(p): return json.load(open(p))
    while True:
        f = page(t, box, len(out)); out += f
        if len(f) < 2000: break
    json.dump(out, open(p + ".part", "w")); os.replace(p + ".part", p); return out
def layer(name):
    t = LAYERS[name]; jobs = [(t, (int(E0 + x), int(N0 - z - STEP), int(E0 + x + STEP), int(N0 - z))) for x in range(X0, X1, STEP) for z in range(Z0, Z1, STEP)]
    seen = {}
    with ThreadPoolExecutor(4) as ex:                             # four at a time, to be polite to the server
        for fs in ex.map(cell, jobs):
            for f in fs: seen[f["properties"]["geodb_oid"]] = f
    json.dump(list(seen.values()), open(f"{OUT}/{name}.json", "w")); return name, len(seen)
def lake():                                                   # the whole Greifensee with its reeds, also beyond the edge of the map
    f = page("ogd-0536_arv_basis_avzh_gewaesser_f", (int(E0 - 5000), int(N0 - 3600), int(E0 - 500), int(N0 + 1500)), 0); f = [q for q in f if q["properties"]["artzh"] in ("See, Weiher", "Schilfgürtel")]
    json.dump(f, open(f"{OUT}/lake.json", "w")); return "lake", len(f)
def register():
    p = f"{OUT}/zh.zip"
    if not os.path.exists(p): urllib.request.urlretrieve("https://public.madd.bfs.admin.ch/zh.zip", p)
    r = {}
    with zipfile.ZipFile(p).open("gebaeude_batiment_edificio.csv") as f:
        for q in csv.DictReader(io.TextIOWrapper(f, "utf-8"), delimiter="\t"):
            if q["GKODE"] and X0 < float(q["GKODE"]) - E0 < X1 and Z0 < N0 - float(q["GKODN"]) < Z1 and q["GSTAT"] == "1004":
                r[q["EGID"]] = dict(e=float(q["GKODE"]), n=float(q["GKODN"]), cls=int(q["GKLAS"] or 0), floors=int(q["GASTW"] or 0), year=int(q["GBAUJ"] or 0), period=int(q["GBAUP"] or 0), area=int(q["GAREA"] or 0))
    json.dump(r, open(f"{OUT}/register.json", "w")); return "register", len(r)
if __name__ == "__main__":
    os.makedirs(f"{OUT}/tiles", exist_ok=True)
    with ThreadPoolExecutor(2) as ex:
        a = ex.submit(register)
        for n in LAYERS: print(*layer(n), flush=True)
        print(*lake())
        print(*a.result())
