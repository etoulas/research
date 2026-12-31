"""Terrain, buildings, trees, furniture and the street network, written as world.json, terrain_0.bin, terrain_1.bin, lake.bin and one c_I_J.bin per chunk.
usage: build_world.py OVERTURE_DIR SURVEY_DIR SWISSTOPO_DIR CACHE_DIR OUT_DIR"""
import sys, os, json, math, hashlib, urllib.request, collections
from concurrent.futures import ThreadPoolExecutor
import numpy as np, shapely
from shapely.geometry import Point, LineString, Polygon
from shapely.ops import substring
from shapely.strtree import STRtree
from scipy import ndimage as ndi
from PIL import Image
import mapbox_earcut as earcut
import pyarrow.parquet as pq
from pyproj import Transformer
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import swiss, parking, frame as F
from levels_plan import JETTIES
from frame import E0, N0, X0, X1, Z0, Z1, CHUNK, NI, NJ, W2, H2, EDGE, polys, inside, pack

SRC, SURV, SWISS, CACHE, OUT = sys.argv[1:6]
boards = shapely.MultiLineString([l for j in JETTIES for l in j["lines"]])      # no post of an open boathouse stands on a jetty
def chance(x, z, what):
    """a random number that belongs to a place, so that a larger map does not change what is already there"""
    return int.from_bytes(hashlib.blake2b(f"{x:.1f} {z:.1f} {what}".encode(), digest_size=6).digest(), "little") / 2 ** 48
FWD = Transformer.from_crs(4326, 2056, always_xy=True); INV = Transformer.from_crs(2056, 4326, always_xy=True)
cm = lambda v: int(round(v * 100))
dm = lambda c: [int(round(v * 10)) for p in c for v in p[:2]]
def local(wkb):
    def f(a):
        e, n = FWD.transform(a[:, 0], a[:, 1]); return np.column_stack([e - E0, N0 - n])
    return shapely.transform(shapely.from_wkb(wkb), f)
def rows(t):
    r = pq.read_table(f"{SRC}/{t}.parquet").to_pylist()
    for x in r: x["g"] = local(x["geometry"]); x["n"] = (x.get("names") or {}).get("primary")
    return r
cached = lambda name, fn: F.cached(CACHE, name, fn)
def pix(x, z): return (np.asarray(z) - Z0) * 2 - .5, (np.asarray(x) - X0) * 2 - .5     # row, column in the half-metre rasters
def sample(A, x, z): return ndi.map_coordinates(A, pix(x, z), order=1, mode="nearest")

# ------------------------------------------------------------------ sources
dtm_raw = cached("dtm", lambda: swiss.raster(SWISS, "dtm", .5)); dsm = cached("dsm", lambda: swiss.raster(SWISS, "dsm", .5))
base = float(ndi.gaussian_filter(dtm_raw[-Z0 * 2 - 200:-Z0 * 2 + 200, -X0 * 2 - 200:-X0 * 2 + 200], 1.6)[200, 200])        # height of the origin above sea level
dtm_raw = dtm_raw - base; dsm = dsm - base; LAKE = F.LAKE_H - base; lake, reeds = F.lake(SURV); dsm = np.where(np.isnan(dsm), dtm_raw, dsm)      # out on the lake there are kilometres without a surface model
units = cached("units", lambda: swiss.buildings(SWISS, base))
cover = F.survey(SURV, "cover"); objects = F.survey(SURV, "objects_f"); register = json.load(open(f"{SURV}/register.json"))
of = lambda kinds: [g for g, p in cover if p["artzh"] in kinds]

# ------------------------------------------------------------------ buildings the 3D survey does not have
def add_missing():
    fps = [u["fp"] for u in units]; T = STRtree(fps); out = []; chm = dsm - dtm_raw
    free = lambda g: sum(fps[i].intersection(g).area for i in T.query(g)) < .3 * g.area
    def stats(g):
        x0, z0, x1, z1 = g.bounds; i, j = int((x0 - X0) * 2), int((z0 - Z0) * 2); w, h = int((x1 - x0) * 2) + 2, int((z1 - z0) * 2) + 2
        m = F.paint([g.buffer(-.4)], X0 + i / 2, Z0 + j / 2, w, h, .5); d = chm[j:j + h, i:i + w][m[:H2 - j, :W2 - i]]; t = dtm_raw[j:j + h, i:i + w]
        return (float(np.median(d)) if len(d) else 0.), float(np.percentile(t, 15)), (float(np.median(dsm[j:j + h, i:i + w][m[:H2 - j, :W2 - i]])) if len(d) else 0.)
    def flat_roof(p, y):
        r = [np.array(q.coords)[:-1] for q in (p.exterior, *p.interiors)]; v = np.concatenate(r); ix = earcut.triangulate_float64(v, np.cumsum([len(q) for q in r]).astype(np.uint32))
        t = np.insert(v[ix], 1, y, axis=1).reshape(-1, 3, 3); up = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])[:, 1] < 0; t[up] = t[up][:, [0, 2, 1]]; return t
    for g, p in cover:
        if p["art"] != "Gebäude" or g.area < 5 or not F.box(4).contains(g) or not free(g): continue
        h, lo, y = stats(g)
        if not 2 < h < 40: continue
        for q in polys(g.simplify(.1)):
            q = shapely.geometry.polygon.orient(q, 1); c = np.array(q.exterior.coords)[:, :2]; W = []
            for a, b in zip(c, c[1:]):
                L = float(np.hypot(*(b - a)))
                if L < .2: continue
                W.append(dict(a=tuple(a), c=tuple(b), n=((b - a)[1] / L, -(b - a)[0] / L), W=L, bot=lo, top=y, peak=y, tri=np.array([[[0, lo], [L, lo], [L, y]], [[0, lo], [L, y], [0, y]]])))
            out.append(dict(roof=flat_roof(q, y), walls=W, fp=Polygon(q), flat=1., art="Gebaeude", name=None, egid=str(p.get("gwr_egid") or "") or None, top=y, eave=y, bottom=lo))
    n = len(out)
    for g, p in objects:
        if p["art"] != "Unterstand" or g.area < 4 or not F.box(4).contains(g) or not free(g): continue
        h, lo, y = stats(g)
        if 1.8 < h < 9:
            for q in polys(g.simplify(.1)): out.append(dict(roof=flat_roof(q, y), walls=[], fp=q, flat=1., art="Flugdach", name=None, egid=None, top=y, eave=y, bottom=None))
    print("added", n, "buildings and", len(out) - n, "shelters"); return out
units = units + add_missing()

# ------------------------------------------------------------------ terrain
def shape_ground(D):
    """level the terrain under buildings to their lower edge, and the track bed (with platforms) to rail height"""
    def patch(g, f):
        x0, z0, x1, z1 = g.bounds; i0, j0 = max(int((x0 - X0) * 2 - 8), 0), max(int((z0 - Z0) * 2 - 8), 0); i1, j1 = min(int((x1 - X0) * 2 + 9), W2), min(int((z1 - Z0) * 2 + 9), H2)
        if i1 <= i0 or j1 <= j0: return
        m = F.paint([g], X0 + i0 / 2, Z0 + j0 / 2, i1 - i0, j1 - j0, .5)
        if m.any(): f(D[j0:j1, i0:i1], m)
    def level(sub, m):
        ring = ndi.binary_dilation(m, iterations=5) & ~ndi.binary_dilation(m, iterations=1)
        if ring.any(): sub[m] = np.minimum(sub[m], np.percentile(sub[ring], 12))
    for u in units:
        if u["walls"]: patch(u["fp"].buffer(.5), level)
    beds = []
    for s in pq.read_table(f"{SRC}/segment.parquet").to_pylist():
        if s["subtype"] != "rail" or any("is_abandoned" in r["values"] for r in s["rail_flags"] or []): continue
        l = local(s["geometry"]).intersection(F.box(2))
        for q in ([l] if l.geom_type == "LineString" else getattr(l, "geoms", [])):
            if q.is_empty: continue
            t = np.linspace(0, q.length, max(2, int(q.length / 3))); P = np.array([q.interpolate(v).coords[0] for v in t])
            beds.append((P, ndi.gaussian_filter1d(ndi.median_filter(sample(D, P[:, 0], P[:, 1]), 31, mode="nearest"), 4, mode="nearest")))
    T = D.copy(); w = np.full(D.shape, 99., np.float32); R = 14
    for P, y in beds:
        for a, b, h in zip(P[:-1], P[1:], y):
            j, i = [int(v) for v in pix((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)]; ys, xs = np.mgrid[max(j - R, 0):min(j + R + 1, H2), max(i - R, 0):min(i + R + 1, W2)]
            d = np.hypot(xs - i, ys - j) / 2; sl = (slice(ys[0, 0], ys[-1, 0] + 1), slice(xs[0, 0], xs[0, -1] + 1)); k = (d < w[sl]) & (np.abs(D[sl] - h) < 1.5) & (d < 6.5)
            w[sl][k] = d[k]; T[sl][k] = h - .12
    return T
dtm = cached("ground", lambda: shape_ground(dtm_raw.copy()))
CELL = 2; NX, NZ = (X1 - X0) // CELL + 1, (Z1 - Z0) // CELL + 1
def denoise(D):
    """laser noise of a few centimetres makes streets look dented: smooth it, but keep every real step and bank"""
    fine, soft = ndi.gaussian_filter(D, .6), ndi.gaussian_filter(D, 4); w = np.clip((.12 - ndi.maximum_filter(np.abs(ndi.gaussian_filter(D, 1) - soft), 3)) / .06, 0, 1)
    w = ndi.gaussian_filter(w * w * (3 - 2 * w), 1); return fine * (1 - w) + soft * w
near = sample(denoise(dtm.astype(np.float32)), *np.meshgrid(np.arange(NX) * CELL + X0, np.arange(NZ) * CELL + Z0)).astype(float)
def ground(x, z):
    """same triangle interpolation as the browser"""
    fx = min(max((x - X0) / CELL, 0), NX - 1.001); fz = min(max((z - Z0) / CELL, 0), NZ - 1.001)
    i, j = int(fx), int(fz); u, v = fx - i, fz - j; a, b, c, d = near[j, i], near[j, i + 1], near[j + 1, i], near[j + 1, i + 1]
    return a + (b - a) * u + (c - a) * v if u + v <= 1 else d + (c - d) * (1 - u) + (b - d) * (1 - v)
def tile(z, x, y):
    p = f"{CACHE}/{z}_{x}_{y}.png"
    if not os.path.exists(p): open(p, "wb").write(urllib.request.urlopen(f"https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png", timeout=60).read())
    a = np.asarray(Image.open(p).convert("RGB")).astype(float); return a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
def hills(half, n, z=12):
    g = np.linspace(-half, half, n); X, Z = np.meshgrid(g, g); lon, lat = INV.transform(X + E0, N0 - Z); k = 256 * 2 ** z
    px = (lon + 180) / 360 * k; py = (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * k
    x0, x1, y0, y1 = [int(v // 256) for v in (px.min() - 40, px.max() + 40, py.min() - 40, py.max() + 40)]
    with ThreadPoolExecutor(16) as ex: ts = list(ex.map(lambda t: tile(z, *t), [(x, y) for y in range(y0, y1 + 1) for x in range(x0, x1 + 1)]))
    w = x1 - x0 + 1; m = ndi.gaussian_filter(np.block([[ts[r * w + c] for c in range(w)] for r in range(y1 - y0 + 1)]), 1.5)
    return ndi.map_coordinates(m, [py - y0 * 256 - .5, px - x0 * 256 - .5], order=1) - base
FAR = 161; far = hills(8000, FAR)
# the hills are drawn from a coarse grid: every field that touches the lake goes below its surface, and nothing else does
S_ = 16000 / (FAR - 1); g_ = np.arange(FAR) * S_ - 8000; wet = np.zeros((FAR, FAR), bool); shapely.prepare(lake)
for j in range(FAR - 1):
    for i in range(FAR - 1):
        if lake.intersects(shapely.box(g_[i], g_[j], g_[i + 1], g_[j + 1])): wet[j:j + 2, i:i + 2] = True
far = np.where(wet, LAKE - .6, np.where(ndi.binary_dilation(wet, iterations=2), np.maximum(far, LAKE + .5), far)); deep = shapely.contains_xy(lake.buffer(-150), *np.meshgrid(g_, g_)); far[deep] = LAKE - 12
print("terrain", near.shape, round(near.min(), 1), round(near.max(), 1), "station at", round(base, 1), "m")

# ------------------------------------------------------------------ surveyed ground: distance to road, building, rail ...
RES = .25; MW, MH = int((X1 - X0) / RES), int((Z1 - Z0) / RES)
road_m = F.paint(of(F.ROAD), X0, Z0, MW, MH, RES)
def dist(gs): return F.distance(F.paint(gs, X0, Z0, W2, H2, .5), .5)
footprints = [u["fp"] for u in units if u["walls"]]
D_ = dict(road=dist(of(F.ROAD)), hard=dist(of(F.ROAD | F.WALK | F.HARD)), water=dist(F.still(cover)), lake=dist([lake]), reed=dist(polys(reeds)), house=dist(footprints + [g for g, p in cover if p["art"] == "Gebäude"]))
def bed_of_lake():
    """nobody has published how deep the lake is: flat at the shore, then steeper, 30 m in the middle. Reeds stand in shallow water"""
    gx, gz = np.meshgrid(np.arange(NX) * CELL + X0, np.arange(NZ) * CELL + Z0); d = sample(D_["lake"], gx, gz); r = sample(D_["reed"], gx, gz); low = np.interp(d, [0, 3, 20, 60, 200, 600], [.15, .45, 1.4, 5, 16, 30]); low = np.where(r > -2, np.minimum(low, .45), low)
    return np.where(d > 0, LAKE - low, np.maximum(near, LAKE + .06))
near = bed_of_lake()
def at(k, x, z):
    i, j = int((x - X0) * 2), int((z - Z0) * 2); return float(D_[k][j, i]) if 0 <= i < W2 and 0 <= j < H2 else -99.
OFFS = np.arange(-14, 14.01, .125)
def road_width(l, t):
    """surveyed carriageway width across the line at distance t, and how far its middle is off the line"""
    a, b, q = l.interpolate(max(t - 1, 0)), l.interpolate(min(t + 1, l.length)), l.interpolate(t); L = math.hypot(b.x - a.x, b.y - a.y)
    if L < .1: return None
    nx, nz = -(b.y - a.y) / L, (b.x - a.x) / L; i = ((q.x + nx * OFFS - X0) / RES).astype(int); j = ((q.y + nz * OFFS - Z0) / RES).astype(int); ok = (i >= 0) & (i < MW) & (j >= 0) & (j < MH)
    m = np.zeros(len(OFFS), bool); m[ok] = road_m[j[ok], i[ok]]; c = len(OFFS) // 2
    if not m[c]:
        near_ = np.flatnonzero(m[c - 16:c + 17])
        if not len(near_): return None
        c = c - 16 + near_[np.argmin(abs(near_ - 16))]
    lo = hi = c
    while lo > 0 and m[lo - 1]: lo -= 1
    while hi < len(m) - 1 and m[hi + 1]: hi += 1
    w = (hi - lo + 1) * .125; return (w, (OFFS[lo] + OFFS[hi]) / 2) if w < 20 else None

# ------------------------------------------------------------------ streets
seg = rows("segment")
WIDTH = dict(motorway=10, secondary=7.4, tertiary=6.4, residential=5., unclassified=5, living_street=4.6, service=3.8, unknown=3.5, track=2.8, cycleway=2.6, footway=2.2, path=1.5, steps=2.2)
DRIVE = {"secondary", "tertiary", "residential", "unclassified", "living_street"}
names, name_i = [], {}
def nidx(n):
    if not n: return -1
    if n not in name_i: name_i[n] = len(names); names.append(n)
    return name_i[n]
def measured(l, c):
    if c not in DRIVE | {"service"}: return WIDTH.get(c, 3)
    r = [road_width(l, t) for t in np.arange(min(5, l.length / 2), max(l.length - 4, l.length / 2 + .1), 4)]; r = [q[0] for q in r if q]
    if len(r) and l.length > 12: stat[c].append(np.median(r) - WIDTH[c])
    return round(float(np.clip(np.median(r), 2.6, 13)), 1) if r else WIDTH[c]
stat = collections.defaultdict(list); roads, nodes, graph = [], {}, []
for s in seg:
    if s["subtype"] != "road" or not s["g"].intersects(F.box(-20)): continue
    g, c = s["g"], s["class"]; bad = []
    for r in s["road_flags"] or []:
        if set(r["values"]) & {"is_tunnel", "is_indoor"}: bad.append(r["between"] or [0, 1])
    for r in s["level_rules"] or []:
        if r["value"] < 0: bad.append(r["between"] or [0, 1])
    parts = [(0., 1.)]
    for a, b in bad: parts = [q for p in parts for q in ((p[0], min(p[1], a)), (max(p[0], b), p[1])) if q[1] - q[0] > 1e-4]
    for a, b in parts:
        l = substring(g, a, b, normalized=True)
        if l.geom_type == "LineString" and l.length > .3: roads.append([c, nidx(s["n"]), measured(l, c), dm(l.coords)])
    if c in DRIVE and not bad:
        cs = sorted(s["connectors"], key=lambda k: k["at"])
        for p, q in zip(cs, cs[1:]):
            l = substring(g, p["at"], q["at"], normalized=True)
            if l.geom_type != "LineString" or l.length < 1 or not F.box(EDGE - 10).contains(l): continue
            graph.append([*[nodes.setdefault(k["connector_id"], len(nodes)) for k in (p, q)], measured(l, c), nidx(s["n"]), dm(l.coords)])
print("measured minus assumed width", {k: (len(v), round(float(np.median(v)), 2)) for k, v in stat.items()})
rails = []
for s in seg:
    if s["subtype"] == "rail" and not any("is_abandoned" in r["values"] for r in s["rail_flags"] or []):
        l = s["g"].intersection(F.box(-476)); rails += [q for q in ([l] if l.geom_type == "LineString" else list(l.geoms)) if not q.is_empty]
def rail_profile(l):
    """points every 6 m; a running median bridges the dips where roads pass underneath"""
    d = np.linspace(0, l.length, max(2, int(l.length / 6) + 1)); P = [l.interpolate(t) for t in d]
    y = np.array([ground(p.x, p.y) for p in P]); y = np.maximum(ndi.gaussian_filter1d(ndi.median_filter(y, 17, mode="nearest"), 2, mode="nearest"), y - .15)
    return [int(round(v)) for p, h in zip(P, y) for v in (p.x * 100, p.y * 100, h * 100)]

# ------------------------------------------------------------------ chunks
CH = {(i, j): dict(b=[], walls=[], wt=[], rt=[], ri=[], posts=[], trees=[], reeds=[], doors=[], gw=[], steps=[], bridges=[], tunnels=[], props=collections.defaultdict(list)) for i in range(NI) for j in range(NJ)}
def chunk(x, z): return CH[min(max(int((x - X0) // CHUNK), 0), NI - 1), min(max(int((z - Z0) // CHUNK), 0), NJ - 1)]

# ------------------------------------------------------------------ buildings
B = rows("building"); places = rows("place"); infra = rows("infrastructure")
SHOP = {"restaurant","food_and_beverage_store","fashion_and_apparel_store","personal_or_beauty_service","hardware_home_and_garden_store","bar","specialty_store",
 "electronics_store","shopping","sporting_goods_store","pharmacy_and_drug_store","casual_eatery","bank_or_credit_union","flowers_and_gifts_store",
 "books_music_and_video_store","travel_service","arts_crafts_and_hobby_store","gas_station","cafe","second_hand_store","fast_food_restaurant",
 "convenience_store","coffee_shop","hotel","bakery","supermarket","grocery_store","department_store","movie_theater","post_office","library","museum","gym",
 "shopping_mall","discount_store","toy_store","jewelry_store","eyewear_store","ice_cream_shop","dessert_shop","cinema","entertainment_venue","arts_and_entertainment"}
shops = [p for p in places if p["confidence"] >= .77 and p["n"] != "Restaurant 8610" and p["basic_category"] in SHOP and p["operating_status"] in (None, "open") and p["n"] and len(p["n"]) <= 34 and inside(p["g"].x, p["g"].y, EDGE)]
seen = set(); shops = [p for p in sorted(shops, key=lambda p: -p["confidence"]) if not (p["n"].lower() in seen or seen.add(p["n"].lower()))]
road_tree_g = [LineString(np.array(r[3]).reshape(-1, 2) / 10) for r in roads if r[0] in DRIVE | {"service", "footway"}]; road_tree = STRtree(road_tree_g)
def lane_dist(p): return road_tree_g[road_tree.nearest(p)].distance(p)
def mbr(p):
    c = np.array(p.minimum_rotated_rectangle.exterior.coords)[:4]
    return np.roll(c, -1, axis=0) if np.linalg.norm(c[1] - c[0]) < np.linalg.norm(c[2] - c[1]) else c      # c0->c1 is the long side

STOREY = {0: 2.95, 1: 2.95, 2: 3.35, 3: 4., 4: 9., 5: 2.6, 6: 5., 7: 3.}            # used where the register has no storeys
def style_of(u, b, reg, h):
    """0 house, 1 modern block, 2 office/public, 3 industrial, 4 church, 5 shed, 6 castle, 7 open roof"""
    c, st = (b["class"], b["subtype"]) if b else (None, None); art, a, k = u["art"], u["fp"].area, reg["cls"] if reg else 0
    if not u["walls"] or art in ("Offenes Gebaeude", "Flugdach"): return 7
    if art.startswith("Sakral") or c in ("church", "chapel") or st == "religious" or k == 1272: return 4
    if "Schloss Uster" in (u["name"] or ""): return 6
    if art in ("Hochkamin", "Lagertank", "Treibhaus") or st == "industrial" or c in ("warehouse", "industrial") or k in (1251, 1252, 1271, 1276, 1277, 1278): return 3
    if c in ("garage", "garages", "shed", "greenhouse", "hut") or a < 42 or h < 2.3 or k == 1242: return 5
    if k in (1211, 1220, 1230, 1231, 1241, 1261, 1262, 1263, 1264, 1265) or c in ("office", "retail", "school", "train_station", "commercial", "government", "hospital", "kindergarten") or st in ("commercial", "education", "medical", "civic", "entertainment"): return 2 if u["flat"] > .5 or a > 700 else 0
    return 1 if u["flat"] > .5 or art == "Hochhaus" or h > 15 or (reg and reg["period"] >= 8019 and reg["floors"] >= 3) else 0
def storeys(reg, h, style):
    """rows of windows up to the eaves: the registered count, less the attic where the roof is pitched"""
    F_ = reg["floors"] if reg else 0
    if F_ and style in (0, 1, 2):
        n = min((n for n in (F_ - 1, F_, F_ + 1) if n > 0), key=lambda n: abs(h / n - STOREY[style]) + .15 * abs(n - F_), default=0)
        if n and 2.3 < h / n < 4.7: return h / n, True
    return STOREY[style], False

otree = STRtree([b["g"] for b in B]); allb, wall_lines, wall_ref, wall_all, wall_n, known = [], [], [], [], 0, 0
for u in units:
    fp = u["fp"]; hit = [(B[i]["g"].buffer(0).intersection(fp).area, B[i]) for i in otree.query(fp) if B[i]["class"] != "roof" or not u["walls"]]
    ov, b = max(hit, key=lambda t: t[0], default=(0, None)); b = b if ov > .25 * min(fp.area, b["g"].area if b else 1) else None
    reg = register.get(u["egid"] or ""); name = u["name"] or (b["n"] if b else None); ps = [ground(*q) for q in shapely.get_coordinates(fp)]
    gr = max(u["bottom"] if u["bottom"] is not None else min(ps), min(ps) - 1.); h = u["eave"] - gr; style = style_of(u, b, reg, h); fh, real = storeys(reg, h, style); known += real
    t = chance(fp.centroid.x, fp.centroid.y, "tone"); period = reg["period"] if reg else 0                                    # older houses lean to warm plaster, newer ones to white and grey
    tone = (t * .75 if period and period <= 8012 else t if period < 8019 else (.0 + t * .22 if t < .6 else .5 + (t - .6) * .25 if t < .8 else .85 + (t - .8) * .7))
    c = chunk(fp.centroid.x, fp.centroid.y); bi = len(c["b"])
    rec = dict(p=[[cm(v) for q in r.coords[:-1] for v in q] for p in polys(fp.simplify(.3))[:1] for r in [p.exterior, *p.interiors]], g=cm(gr), h=cm(h), s=style, c=int(min(tone, .999) * 255), k=cm(fh), **({"n": name} if name else {}))
    c["b"].append(rec); allb.append((u, rec, c, bi))
    ox, oz = X0 + (list(CH.values()).index(c) // NJ + .5) * CHUNK, Z0 + (list(CH.values()).index(c) % NJ + .5) * CHUNK
    for q in u["roof"]: c["ri"].append(bi); c["rt"].append([int(round(v * 80)) for p in q for v in (p[0] - ox, p[1], p[2] - oz)])
    for w in u["walls"]:
        wall_n += 1; c["walls"].append([bi, cm(w["a"][0]), cm(w["a"][1]), cm(w["c"][0]), cm(w["c"][1]), cm(w["top"] - gr), cm(w["bot"] - gr), len(w["tri"])]); wr = c["walls"][-1]; wall_all.append((c, len(c["walls"]) - 1, len(c["wt"]), w))
        for q in w["tri"]: c["wt"].append([v for p in q for v in (cm(p[0]), cm(p[1] - gr))])
        if wr[6] < 150: wall_lines.append(LineString([w["a"], w["c"]])); wall_ref.append((len(allb) - 1, wr, w["n"]))
    if style == 7:
        for p in polys(fp):
            q = p.buffer(-.35); q = polys(q)[0] if polys(q) else p
            for d in np.arange(0, q.exterior.length, 5.5):
                z = q.exterior.interpolate(d); y = [t for t in u["roof"] if Polygon(t[:, [0, 2]]).buffer(.05).contains(z)]
                if y and boards.distance(z) > 1.1: c["posts"].append([cm(z.x), cm(z.y), cm(ground(z.x, z.y)), cm(float(y[0][:, 1].min()))])
print("buildings", len(allb), "with registered storeys", known, "styles", sorted(collections.Counter(r["s"] for _, r, _, _ in allb).items()))

# shop signs: on the wall that faces the closest street
solid = [u["fp"] for u, r, _, _ in allb if r["s"] != 7]; ftree = STRtree(solid); wtree = STRtree(wall_lines)
def blocked(p): return any(solid[i].contains(p) for i in ftree.query(p))
signs = []; used = collections.defaultdict(list)
for p in shops:
    best = None
    for i in wtree.query(p["g"].buffer(16)):
        bi, w, n = wall_ref[i]; rec = allb[bi][1]; m = wall_lines[i]; L = m.length
        if rec["s"] == 7 or rec["h"] < 320 or L < 3.5 or w[5] < 320: continue
        t = min(max(m.project(p["g"]), 1.8), L - 1.8); q = m.interpolate(t); o = Point(q.x + n[0] * 1.6, q.y + n[1] * 1.6)
        if blocked(o): continue
        score = p["g"].distance(m) + allb[bi][0]["fp"].distance(p["g"]) + lane_dist(o) * .6
        if all(abs(t - v) > 4.2 for v in used[i]) and (best is None or score < best[0]): best = (score, q, n, L, i, t)
    if not best: continue
    _, q, n, L, i, t = best; used[i].append(t); rec = allb[wall_ref[i][0]][1]
    if p["n"] == "Seerestaurant im Schilf": rec["s"] = 8                                # a pavilion with glass all around, see facadeMaterial in js/materials.js
    else: rec["f"] = 1
    signs.append([cm(q.x), cm(q.y), int(n[0] * 1000), int(n[1] * 1000), min(cm(L * .8), 420), p["n"], p["basic_category"], rec["g"]])
for i, (bi, w, n) in enumerate(wall_ref):                                              # shop fronts: ground floor walls of those buildings along a street
    if allb[bi][1].get("f") and wall_lines[i].length > 2.2 and w[5] > 320 and lane_dist(wall_lines[i].interpolate(.5, normalized=True)) < 16: w[7] += 10000

# surveyed entrances, moved onto the nearest wall
nd = 0; dooruse = collections.defaultdict(list)
for g, p in F.survey(SURV, "doors"):
    if p["gueltigkeit"] != "real": continue
    best = None
    for i in wtree.query(g.buffer(3)):
        m = wall_lines[i]; bi, w, n = wall_ref[i]
        if m.length < 1.3 or w[5] < 220 or allb[bi][1]["s"] == 7: continue
        t = min(max(m.project(g), .7), m.length - .7); q = m.interpolate(t); d = q.distance(g)
        if (best is None or d < best[0]) and not blocked(Point(q.x + n[0] * .6, q.y + n[1] * .6)): best = (d, q, n, i, t)
    if not best or best[0] > 3 or any(abs(best[4] - v) < 1.6 for v in dooruse[best[3]]): continue
    d, q, n, i, t = best; dooruse[i].append(t); bi = wall_ref[i][0]; rec = allb[bi][1]; y = max(ground(q.x + n[0] * .5, q.y + n[1] * .5), rec["g"] / 100)
    allb[bi][2]["doors"].append([cm(q.x), cm(q.y), int(n[0] * 1000), int(n[1] * 1000), cm(y), allb[bi][3], p["hausnummer"] or ""]); nd += 1
print("signs", len(signs), "doors", nd, "roads", len(roads), "graph", len(graph))

# ------------------------------------------------------------------ garden walls, stairs, bridges from the survey
hi3 = ndi.maximum_filter(dtm_raw, 3); lo3 = ndi.minimum_filter(dtm_raw, 5); ds3 = ndi.median_filter(dsm, 3); ng = 0
for g, p in objects:
    k = p["artzh"]
    if not F.box(2).contains(g): continue
    for q in polys(g.simplify(.05)):
        c = np.array(q.exterior.coords)[:-1, :2]; ring = lambda y: [v for (a, b), h in zip(c, y) for v in (cm(a), cm(b), cm(h))]; ch = chunk(*q.representative_point().coords[0])
        if k in ("Mauer", "Lärmschutzwand"):
            n = max(int(q.length / 1.5), 2); s = np.array([q.exterior.interpolate(v, normalized=True).coords[0] for v in np.linspace(0, 1, n, endpoint=False)]); up = sample(ds3, *s.T) - sample(hi3, *s.T); up = up[up < 3.5]
            h = float(np.clip(np.median(up) if len(up) else .3, .15, 4 if k != "Mauer" else 2.4)); h = min(h, .3) if q.distance(lake) < 1.5 else h; ch["gw"].append([cm(float(sample(lo3, *s.T).min()) - .6), *ring(sample(hi3, *c.T) + h)]); ng += 1
        elif k == "Brücke, Passerelle": ch["bridges"].append(ring(sample(ds3, *c.T)))
        elif k == "Tunnel, Unterführung, Galerie": ch["tunnels"].append(ring(sample(dtm_raw, *c.T)))
for g, p in F.survey(SURV, "objects_l"):
    if p["art"] == "wichtige Treppe" and g.geom_type == "LineString" and F.box(2).contains(g):
        a, b = g.coords[0], g.coords[-1]
        if g.length > .4: chunk(*a[:2])["steps"].append([cm(v) for v in (*a[:2], *b[:2])])
print("garden walls", ng, "steps", sum(len(c["steps"]) for c in CH.values()), "bridges", sum(len(c["bridges"]) for c in CH.values()))

# ------------------------------------------------------------------ trees: peaks in (laser surface - terrain) away from buildings
plat = [(x["g"], .4) if x["g"].geom_type == "Polygon" else (x["g"].buffer(1.6, cap_style="flat"), .5) for x in infra if x["class"] == "platform" and x["g"].intersects(F.box()) and (x["g"].geom_type == "Polygon" or min([r.distance(x["g"]) for r in rails]) < 6)]
no_tree = shapely.union_all([p.buffer(1.5) for p, _ in plat]); shapely.prepare(no_tree)
chm = np.nan_to_num(dsm - dtm_raw); chm = np.where((D_["house"] < -.9) & (chm < 45) & (chm > 0), chm, 0)
sm = ndi.gaussian_filter(chm, 1.7); pk = np.argwhere((sm == ndi.maximum_filter(sm, 9)) & (sm > 1.9))
img = cached("img", lambda: swiss.raster(SWISS, "img", .25, 3)).reshape(H2, 2, W2, 2, 3).mean((1, 3), dtype=np.float32)            # photo from leafless March: green crowns are evergreens
green = ndi.gaussian_filter(img[..., 1] * 2 - img[..., 0] - img[..., 2], 1.5); lum = ndi.gaussian_filter(img.sum(2) / 3, 1.5); grid = collections.defaultdict(list); bed = dist([r.buffer(2.1) for r in rails]); kinds = collections.Counter()
for j, i in pk[np.argsort(-sm[pk[:, 0], pk[:, 1]])]:
    x, z, h = i / 2 + X0 + .25, j / 2 + Z0 + .25, float(chm[max(j - 2, 0):j + 3, max(i - 2, 0):i + 3].max())
    if bed[j, i] > -1.2 or at("road", x, z) > .6 or at("water", x, z) > .5 or at("lake", x, z) > -.5 or shapely.contains_xy(no_tree, x, z): continue             # catenary masts, lorries, boats
    if (chm[max(j - 4, 0):j + 5, max(i - 4, 0):i + 5] > h * .4).mean() < .33: continue                                                 # lamps, signs, wires
    gap = max(1.6, h * .17); k = (int(x // 6), int(z // 6))
    if any(math.hypot(x - a, z - b) < gap for dx in (-1, 0, 1) for dz in (-1, 0, 1) for a, b in grid[(k[0] + dx, k[1] + dz)]): continue
    grid[k].append((x, z)); t, s_ = (2, h / 4.7) if h < 5.2 else (1, h / 14) if green[j, i] > 9 and lum[j, i] < 105 and h > 5 else (0, h / 10.3); kinds[t] += 1; chunk(x, z)["trees"].append([cm(x), cm(z), int(s_ * 100), t])
print("trees", sum(kinds.values()), dict(kinds))
# reeds: tufts on a loose grid, in the lake and up to the shore
n = 0
for p in polys(reeds.intersection(F.box(4))):
    a, b, c, d = p.bounds
    for x in np.arange(math.floor(a), c, 1.05):
        for z in np.arange(math.floor(b), d, 1.05):
            q = (x + chance(x, z, "u") - .5, z + chance(x, z, "v") - .5)
            if p.contains(Point(q)): chunk(*q)["reeds"].append([cm(q[0]), cm(q[1]), int(75 + 50 * chance(x, z, "h"))]); n += 1
print("reeds", n)

# ------------------------------------------------------------------ street furniture
def near_dir(p):
    l = road_tree_g[road_tree.nearest(p)]; t = l.project(p); a, b = l.interpolate(max(t - 1, 0)), l.interpolate(min(t + 1, l.length)); return math.atan2(b.y - a.y, b.x - a.x), l.interpolate(t)
keep = dict(bench="bench", fire_hydrant="hydrant", waste_basket="bin", bus_stop="bus", post_box="post", street_lamp="lamp", bollard="bollard", drinking_water="fountain", fountain="fountain", bicycle_parking="bikes")
drive_lines = [(LineString(np.array(r[3]).reshape(-1, 2) / 10), r) for r in roads if r[0] in DRIVE]; dtree = STRtree([d[0] for d in drive_lines]); lampocc = []; count = collections.Counter()
def prop(k, x, z, *v): chunk(x, z)["props"][k].append([cm(x), cm(z), *v]); count[k] += 1
for x in infra:
    k, g = keep.get(x["class"]), x["g"]
    if k and g.geom_type == "Point" and inside(g.x, g.y, 20) and at("house", g.x, g.y) < 0:
        a, q = near_dir(g); prop(k, g.x, g.y, int(math.atan2(q.y - g.y, q.x - g.x) * 1000))
        if k == "lamp": lampocc.append((g.x, g.y))
    if x["class"] == "crossing" and g.geom_type == "Point" and inside(g.x, g.y, 5):
        l, r = drive_lines[dtree.nearest(g)]; t = l.project(g); w = road_width(l, t)
        if l.distance(g) < 1 and r[0] in ("secondary", "tertiary", "residential") and bed[int((g.y - Z0) * 2), int((g.x - X0) * 2)] < -1:
            a, b = l.interpolate(max(t - 1, 0)), l.interpolate(min(t + 1, l.length)); q = l.interpolate(t); A = math.atan2(b.y - a.y, b.x - a.x); o = w[1] if w else 0
            prop("zebra", q.x - math.sin(A) * o, q.y + math.cos(A) * o, int(A * 1000), cm(w[0] if w else r[2]))
    if x["class"] in ("hedge", "fence") and g.geom_type == "LineString" and F.box(5).contains(g): c = g.interpolate(.5, normalized=True); chunk(c.x, c.y)["props"][x["class"]].append(dm(g.simplify(.3).coords)); count[x["class"]] += 1
lots = [g for g, p in cover if p["artzh"] == "Parkplatz"]; ltree = STRtree(lots); osm = [(x["g"], dict(x["source_tags"] or [])) for x in infra if x["class"] == "parking" and x["g"].geom_type == "Polygon" and x["g"].intersects(F.box(60))]
more = [(g, t) for g, t in osm if sum(lots[i].intersection(g).area for i in ltree.query(g)) < .3 * g.area]; cars = parking.fill([(g, None) for g in lots] + more, lambda x, z: at("house", x, z) < -1.4, lambda x, z: chance(x, z, "car"), inside)
for c in parking.tidy(cars, parking.lanes(graph), [g for g, p in cover if "ebäude" in p["artzh"]], [g for g, t in osm if t.get("parking") == "multi-storey"]): prop("car", *c)
for l, r in drive_lines:
    side = 1
    for t in np.arange(8, l.length - 4, 32):
        a, b = l.interpolate(t - .5), l.interpolate(t + .5); dx, dz = b.x - a.x, b.y - a.y; side = -side; w = road_width(l, t); e = (w[1] * side + w[0] / 2 if w else r[2] / 2) + .7
        x, z = a.x - dz * side * e, a.y + dx * side * e
        if inside(x, z, 20) and at("house", x, z) < -.4 and at("road", x, z) < -.2 and all(abs(x - p) + abs(z - q) > 18 for p, q in lampocc): lampocc.append((x, z)); prop("lamp", x, z, int(math.atan2(-dx * side, dz * side) * 1000))
print(dict(count))

# ------------------------------------------------------------------ walls nobody can see
# Where houses touch, and where one part of a house is built against another, the survey has a wall on both sides. Such a wall goes if no ray from its outer side gets into the open: all of them, from level to straight up, end at a roof or at another wall.
def unseen():
    import trimesh
    T = [np.array([[(w["a"][0] + (w["c"][0] - w["a"][0]) * s / w["W"], y if y > w["bot"] + .03 else y - 3, w["a"][1] + (w["c"][1] - w["a"][1]) * s / w["W"]) for s, y in t] for t in w["tri"]]).reshape(-1, 3, 3) for _, _, _, w in wall_all]
    V = np.concatenate([*T, *[np.asarray(u["roof"]).reshape(-1, 3, 3) for u in units if len(u["roof"])]]); mesh = trimesh.Trimesh(V.reshape(-1, 3), np.arange(len(V) * 3).reshape(-1, 3), process=False); assert "Embree" in type(mesh.ray).__module__ + type(mesh.ray).__name__ or mesh.ray.__module__.endswith("pyembree")
    n = 40; k = np.arange(n) + .5; y = (k / n) ** 1.3 * .995 + .004; a = k * 2.39996; D0 = np.c_[np.cos(a) * np.sqrt(1 - y * y), y, np.sin(a) * np.sqrt(1 - y * y)]; left = np.ones(len(wall_all), bool)
    for f, g in ((.5, .5), (.5, .97), (.04, .9), (.96, .9), (.25, .75), (.75, .75), (.5, .15)):      # points on the wall, most of the visible ones are settled by the first
        w = np.flatnonzero(left); P, N = [], []
        for i in w:
            q = wall_all[i][3]; t = np.asarray(q["tri"], float).reshape(-1, 2); s = f * q["W"]; top = max((np.interp(s, *zip(*sorted((tuple(p), tuple(r))))) for tri in np.asarray(q["tri"], float).reshape(-1, 3, 2) for p, r in zip(tri, np.roll(tri, 1, 0)) if min(p[0], r[0]) <= s <= max(p[0], r[0])), default=q["top"]); u_ = (q["c"][0] - q["a"][0]) * f, (q["c"][1] - q["a"][1]) * f
            P.append((q["a"][0] + u_[0] + q["n"][0] * .04, q["bot"] + (top - q["bot"]) * g, q["a"][1] + u_[1] + q["n"][1] * .04)); N.append((q["n"][0], 0, q["n"][1]))
        P, N = np.array(P), np.array(N); D = np.repeat(D0[None], len(w), 0); d = (D * N[:, None]).sum(2, keepdims=True); D = np.where(d < 0, D - 2 * d * N[:, None], D)      # only directions away from the wall
        hit = mesh.ray.intersects_any(np.repeat(P, n, 0), D.reshape(-1, 3)).reshape(-1, n); left[w] = hit.all(1)
    return left
gone = unseen(); drop = collections.defaultdict(lambda: ([], []))
for (c, i, o, w), g in zip(wall_all, gone):
    if g and c["walls"][i][7] < 10000: drop[id(c)][0].append(i); drop[id(c)][1].extend(range(o, o + len(w["tri"])))
print("walls", len(wall_all), "unseen and left out", sum(len(a) for a, _ in drop.values()), "with", sum(len(b) for _, b in drop.values()), "of", sum(len(c["wt"]) for c in CH.values()), "triangles")
for c in CH.values():
    a, b = map(set, drop[id(c)]); c["walls"] = [w for k, w in enumerate(c["walls"]) if k not in a]; c["wt"] = [t for k, t in enumerate(c["wt"]) if k not in b]

# ------------------------------------------------------------------ write
h16 = np.round(near * 100).astype(np.int32); d2 = h16.copy(); d2[:, 1:] -= h16[:, :-1]; d2[1:] = d2[1:] - d2[:-1].copy(); assert abs(d2[1:, 1:]).max() < 32767 and abs(d2).max() < 32767
for k, rows_ in enumerate(np.array_split(d2.astype("<i2"), F.PARTS)): pack(f"{OUT}/terrain_{k}.bin", dict(nx=NX, nz=NZ, cell=CELL, far=dict(n=FAR, half=8000)), dict(h=rows_, **({} if k else dict(far=np.round(far * 10).astype("<i2")))))
def i2(a, what):
    q = np.array(a, dtype=np.int64).ravel(); assert np.abs(q).max(initial=0) < 32767, (what, np.abs(q).max()); return q.astype("<i2")
for (i, j), c in CH.items():
    pack(f"{OUT}/c_{i}_{j}.bin", dict(b=c["b"], doors=c["doors"], posts=c["posts"], gw=c["gw"], steps=c["steps"], bridges=c["bridges"], tunnels=c["tunnels"], props=c["props"]),
         dict(walls=np.array(c["walls"], dtype="<i4").ravel(), wt=i2(c["wt"], "wall"), rt=i2(c["rt"], "roof"), ri=np.array(c["ri"], dtype="<u2"), trees=np.array(c["trees"], dtype="<i4").ravel(), reeds=np.array(c["reeds"], dtype="<i4").ravel()))
# the surface of the lake as triangles, 2,5 m larger so that it always ends inside the ground, and how far it is to its shore in steps of 1 m for the shaders: 128 = shore, more is water
def surface(p):
    rings = [np.array(q.coords)[:-1, :2] for q in (p.exterior, *p.interiors)]; v = np.concatenate(rings); return v, earcut.triangulate_float64(v, np.cumsum([len(q) for q in rings]).astype(np.uint32))
lv, li = surface(max(polys(lake.buffer(2.5).simplify(.12)), key=lambda p: p.area)); assert len(lv) < 65536; bx = [math.floor(lake.bounds[0] / 8 - 8) * 8, math.floor(lake.bounds[1] / 8 - 8) * 8]; lw, lh = [math.ceil((lake.bounds[k + 2] - bx[k]) / 8 + 8) for k in (0, 1)]
sd = F.distance(F.paint([lake], bx[0], bx[1], lw, lh, 8.), 8.); fine = 4; big = F.distance(F.paint([lake], bx[0], bx[1], lw * fine, lh * fine, 2.), 2.).reshape(lh, fine, lw, fine).mean((1, 3)); sd = np.clip(np.round(128 + big), 0, 255).astype("u1")
pack(f"{OUT}/lake.bin", dict(y=cm(LAKE), x0=bx[0], z0=bx[1], w=lw, h=lh, res=8), dict(v=np.round(lv * 100).astype("<i4"), i=li.astype("<u2"), d=sd)); print("lake", round(lake.area / 1e6, 2), "km2, level", round(LAKE, 2), "corners", len(lv), "lake.bin", os.path.getsize(f"{OUT}/lake.bin") // 1000, "kB")
near_plat = lambda p: int(any(u["fp"].intersects(p) and u["fp"].intersection(p).area > .15 * p.area for u in units if not u["walls"]))
json.dump(dict(origin=dict(E=E0, N=N0, h=round(base, 1)), x0=X0, x1=X1, z0=Z0, z1=Z1, edge=EDGE, chunk=CHUNK, ni=NI, nj=NJ, terrain=F.PARTS, lake=dict(y=cm(LAKE), p=[dm(q.exterior.coords) for q in polys(lake.intersection(F.box(-200)).simplify(1.5))]), names=names, roads=roads, graph=dict(n=len(nodes), e=graph),
    rails=[rail_profile(r) for r in rails], platforms=[[dm(p.exterior.coords), cm(h), near_plat(p)] for p, h in plat], signs=signs, count=dict(buildings=len(allb), trees=sum(kinds.values()), walls=wall_n)), open(f"{OUT}/world.json", "w"), separators=(",", ":"), ensure_ascii=False)
s = [os.path.getsize(f"{OUT}/{f}") for f in os.listdir(OUT) if f.startswith("c_") and f.endswith(".bin")]; print("chunks", len(s), "total", sum(s) // 1000, "kB, largest", max(s) // 1000, "kB; terrain", [os.path.getsize(f"{OUT}/terrain_{k}.bin") // 1000 for k in range(F.PARTS)], "kB; world", os.path.getsize(f"{OUT}/world.json") // 1000, "kB")
