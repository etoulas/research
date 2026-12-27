"""Turn the Overture/OSM extract + elevation tiles into the compact files the browser loads.
usage: build_world.py OVERTURE_DIR CACHE_DIR OUT_DIR SWISSTOPO_DIR
Local frame: origin = Uster station, x = east, z = south (metres), y = up (metres above station).
Horizontal coordinates come from Swiss LV95 (EPSG:2056)."""
import sys, os, json, math, random, pickle, urllib.request, collections, hashlib
from concurrent.futures import ThreadPoolExecutor, ProcessPoolExecutor
import numpy as np, shapely
from shapely.geometry import Point, LineString, Polygon, box
from shapely.ops import unary_union, substring
from shapely.strtree import STRtree
from shapely import affinity
from scipy import ndimage as ndi
from PIL import Image, ImageDraw
import pyarrow.parquet as pq
from pyproj import Transformer

SRC, DEM, OUT, SWISS = sys.argv[1:5]
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import swiss
E0, N0 = 2696659.18, 1245227.60
HALF = 1024                       # splat map and near terrain cover +-HALF metres
rnd = random.Random(8610); np.random.seed(8610)
FWD = Transformer.from_crs(4326, 2056, always_xy=True); INV = Transformer.from_crs(2056, 4326, always_xy=True)

def local(wkb):
    def f(a):
        e, n = FWD.transform(a[:, 0], a[:, 1]); return np.column_stack([e - E0, N0 - n])
    return shapely.transform(shapely.from_wkb(wkb), f)
def rows(t):
    r = pq.read_table(f"{SRC}/{t}.parquet").to_pylist()
    for x in r: x["g"] = local(x["geometry"]); x["n"] = (x.get("names") or {}).get("primary")
    return r
def polys(g):
    if g.is_empty: return []
    if g.geom_type == "Polygon": return [g]
    return [p for q in getattr(g, "geoms", []) for p in polys(q)]
cm = lambda v: int(round(v * 100))
dm = lambda c: [int(round(v * 10)) for p in c for v in p[:2]]

# ------------------------------------------------------------------ terrain
def tile(z, x, y):
    p = f"{DEM}/{z}_{x}_{y}.png"
    if not os.path.exists(p):
        open(p, "wb").write(urllib.request.urlopen(f"https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png", timeout=60).read())
    a = np.asarray(Image.open(p).convert("RGB")).astype(float)
    return a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
def dem(z, half, n, sigma_px):
    g = np.linspace(-half, half, n); X, Z = np.meshgrid(g, g)
    lon, lat = INV.transform(X + E0, N0 - Z)
    k = 256 * 2 ** z
    px = (lon + 180) / 360 * k; py = (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * k
    x0, x1, y0, y1 = [int(v // 256) for v in (px.min() - 40, px.max() + 40, py.min() - 40, py.max() + 40)]
    with ThreadPoolExecutor(16) as ex:
        ts = list(ex.map(lambda t: tile(z, *t), [(x, y) for y in range(y0, y1 + 1) for x in range(x0, x1 + 1)]))
    w = x1 - x0 + 1
    m = np.block([[ts[r * w + c] for c in range(w)] for r in range(y1 - y0 + 1)])
    m = ndi.gaussian_filter(m, sigma_px)
    return ndi.map_coordinates(m, [py - y0 * 256 - .5, px - x0 * 256 - .5], order=1)
def cached(name, fn):
    p = f"{DEM}/{name}.pkl"
    if os.path.exists(p): return pickle.load(open(p, "rb"))
    r = fn(); pickle.dump(r, open(p, "wb")); return r
dtm = cached("dtm", lambda: swiss.raster(SWISS, "dtm", .5)); dsm = cached("dsm", lambda: swiss.raster(SWISS, "dsm", .5))
NEAR = 513; CELL = 2 * HALF / (NEAR - 1)
g_ = np.linspace(0, 4096, NEAR) - .5
z0 = float(ndi.gaussian_filter(dtm, 1.6)[2048, 2048]); units = cached("units5", lambda: swiss.buildings(SWISS, z0))
def shape_ground(D):
    """level the terrain under buildings to their lower edge, and the track bed (with platforms) to rail height"""
    px = lambda g: [((x + HALF) * 2, (z + HALF) * 2) for x, z in g.exterior.coords]
    def patch(g, f):
        x0, z0_, x1, z1 = [int(v) for v in ((g.bounds[0] + HALF) * 2 - 8, (g.bounds[1] + HALF) * 2 - 8, (g.bounds[2] + HALF) * 2 + 9, (g.bounds[3] + HALF) * 2 + 9)]
        x0, z0_ = max(x0, 0), max(z0_, 0); sub = D[z0_:z1, x0:x1]
        if sub.size == 0: return
        im = Image.new("1", sub.shape[::-1]); d = ImageDraw.Draw(im)
        for p in polys(g): d.polygon([(a - x0, b - z0_) for a, b in px(p)], fill=1)
        m = np.array(im)
        if m.any(): f(sub, m)
    def level(sub, m):
        ring = ndi.binary_dilation(m, iterations=5) & ~ndi.binary_dilation(m, iterations=1)
        if ring.any(): sub[m] = np.minimum(sub[m], np.percentile(sub[ring], 12))
    for u in units:
        if u["walls"]: patch(u["fp"].buffer(.5), level)
    out = []
    for s in pq.read_table(f"{SRC}/segment.parquet").to_pylist():
        if s["subtype"] != "rail" or any("is_abandoned" in r["values"] for r in s["rail_flags"] or []): continue
        l = local(s["geometry"]).intersection(box(-1022, -1022, 1022, 1022))
        for q in ([l] if l.geom_type == "LineString" else getattr(l, "geoms", [])):
            if q.is_empty: continue
            t = np.linspace(0, q.length, max(2, int(q.length / 3))); P = np.array([q.interpolate(v).coords[0] for v in t])
            y = ndi.gaussian_filter1d(ndi.median_filter(ndi.map_coordinates(D, [(P[:, 1] + HALF) * 2 - .5, (P[:, 0] + HALF) * 2 - .5], order=1, mode="nearest"), 31, mode="nearest"), 4, mode="nearest"); out.append((P, y))
    T = D.copy(); w = np.full(D.shape, 99., np.float32)
    for P, y in out:
        for a, b, h in zip(P[:-1], P[1:], y):
            i, j = int((a[0] + b[0] + 2 * HALF)), int((a[1] + b[1] + 2 * HALF)); R = 14; ys, xs = np.mgrid[max(j - R, 0):min(j + R + 1, 4096), max(i - R, 0):min(i + R + 1, 4096)]
            d = np.hypot(xs - i, ys - j) / 2; sl = (slice(ys[0, 0], ys[-1, 0] + 1), slice(xs[0, 0], xs[0, -1] + 1)); k = (d < w[sl]) & (np.abs(D[sl] - h) < 1.5) & (d < 6.5)
            w[sl][k] = d[k]; T[sl][k] = h - .12
    return T
dtm_raw = dtm; dtm = cached("ground5", lambda: shape_ground(dtm.copy()))
near = ndi.map_coordinates(ndi.gaussian_filter(dtm, 1.6), np.meshgrid(g_, g_, indexing="ij"), order=1, mode="nearest").astype(float)
FAR = 161; far = dem(12, 8000, FAR, 1.5)
base = z0; near -= base; far -= base
def ground(x, z):
    """same triangle interpolation as the browser"""
    fx = min(max((x + HALF) / CELL, 0), NEAR - 1.001); fz = min(max((z + HALF) / CELL, 0), NEAR - 1.001)
    i, j = int(fx), int(fz); u, v = fx - i, fz - j
    a, b, c, d = near[j, i], near[j, i + 1], near[j + 1, i], near[j + 1, i + 1]
    return a + (b - a) * u + (c - a) * v if u + v <= 1 else d + (c - d) * (1 - u) + (b - d) * (1 - v)
print("terrain", near.min(), near.max(), "station at", base, "m")

# ------------------------------------------------------------------ roads
seg = rows("segment")
WIDTH = dict(motorway=10, secondary=8.4, tertiary=7.2, residential=5.6, unclassified=5, living_street=5, service=3.8, unknown=3.5,
             track=2.8, cycleway=2.6, footway=2.2, path=1.5, steps=2.2)
DRIVE = {"secondary", "tertiary", "residential", "unclassified", "living_street"}
names, name_i = [], {}
def nidx(n):
    if not n: return -1
    if n not in name_i: name_i[n] = len(names); names.append(n)
    return name_i[n]
roads, asphalt, walk, sidewalk, nodes, graph = [], [], [], [], {}, []
bounds = box(-HALF - 20, -HALF - 20, HALF + 20, HALF + 20)
for s in seg:
    if s["subtype"] != "road" or not s["g"].intersects(bounds): continue
    g, c = s["g"], s["class"]; w = WIDTH.get(c, 3)
    bad = []
    for r in s["road_flags"] or []:
        if set(r["values"]) & {"is_tunnel", "is_indoor"}: bad.append(r["between"] or [0, 1])
    for r in s["level_rules"] or []:
        if r["value"] < 0: bad.append(r["between"] or [0, 1])
    parts = [(0., 1.)]
    for a, b in bad:
        parts = [q for p in parts for q in ((p[0], min(p[1], a)), (max(p[0], b), p[1])) if q[1] - q[0] > 1e-4]
    for a, b in parts:
        l = substring(g, a, b, normalized=True)
        if l.geom_type != "LineString" or l.length < .3: continue
        if c in ("footway", "path", "cycleway", "steps"):
            (walk).append(l.buffer(w / 2, cap_style="flat"))
        else:
            asphalt.append(l.buffer(w / 2))
            if c in ("secondary", "tertiary", "residential", "unclassified"): sidewalk.append(l.buffer(w / 2 + 1.9))
        roads.append([c, nidx(s["n"]), w, dm(l.coords)])
    if c in DRIVE and not bad:
        cs = sorted(s["connectors"], key=lambda k: k["at"])
        for p, q in zip(cs, cs[1:]):
            l = substring(g, p["at"], q["at"], normalized=True)
            if l.geom_type != "LineString" or l.length < 1: continue
            if max(map(abs, l.bounds)) > 940: continue
            ids = [nodes.setdefault(k["connector_id"], len(nodes)) for k in (p, q)]
            graph.append([*ids, w, nidx(s["n"]), dm(l.coords)])

rails = []
for s in seg:
    if s["subtype"] == "rail" and not any("is_abandoned" in r["values"] for r in s["rail_flags"] or []):
        l = s["g"].intersection(box(-1500, -1500, 1500, 1500))
        for q in ([l] if l.geom_type == "LineString" else list(l.geoms)): rails.append(q)

def rail_profile(l):
    """points every 6 m; a running median bridges the dips where roads pass underneath"""
    d = np.linspace(0, l.length, max(2, int(l.length / 6) + 1)); P = [l.interpolate(t) for t in d]
    y = np.array([ground(p.x, p.y) for p in P]); y = np.maximum(ndi.gaussian_filter1d(ndi.median_filter(y, 17, mode="nearest"), 2, mode="nearest"), y - .15)
    return [int(round(v)) for p, h in zip(P, y) for v in (p.x * 100, p.y * 100, h * 100)]

# ------------------------------------------------------------------ buildings
B = rows("building"); parts = rows("building_part"); places = rows("place")
lu = rows("land_use"); land = rows("land"); cover = rows("land_cover"); water = rows("water"); infra = rows("infrastructure")
SHOP = {"restaurant","food_and_beverage_store","fashion_and_apparel_store","personal_or_beauty_service","hardware_home_and_garden_store","bar","specialty_store",
 "electronics_store","shopping","sporting_goods_store","pharmacy_and_drug_store","casual_eatery","bank_or_credit_union","flowers_and_gifts_store",
 "books_music_and_video_store","travel_service","arts_crafts_and_hobby_store","gas_station","cafe","second_hand_store","fast_food_restaurant",
 "convenience_store","coffee_shop","hotel","bakery","supermarket","grocery_store","department_store","movie_theater","post_office","library","museum","gym",
 "shopping_mall","discount_store","toy_store","jewelry_store","eyewear_store","ice_cream_shop","dessert_shop","cinema","entertainment_venue","arts_and_entertainment"}
shops = [p for p in places if p["confidence"] >= .77 and p["basic_category"] in SHOP and p["operating_status"] in (None, "open") and p["n"] and len(p["n"]) <= 34]
seen = set(); shops = [p for p in sorted(shops, key=lambda p: -p["confidence"]) if not (p["n"].lower() in seen or seen.add(p["n"].lower()))]
road_tree_g = [LineString(np.array(r[3]).reshape(-1, 2) / 10) for r in roads if r[0] in DRIVE | {"service", "footway"}]
road_tree = STRtree(road_tree_g)
def lane_dist(p): return road_tree_g[road_tree.nearest(p)].distance(p)

def mbr(p):
    c = np.array(p.minimum_rotated_rectangle.exterior.coords)[:4]
    return np.roll(c, -1, axis=0) if np.linalg.norm(c[1] - c[0]) < np.linalg.norm(c[2] - c[1]) else c      # c0->c1 is the long side
STY = dict(house=0, modern=1, office=2, industrial=3, church=4, shed=5, castle=6, canopy=7)
otree = STRtree([b["g"] for b in B]); ptree = STRtree([p["g"] for p in parts])
out_b, wall_rec, wall_tri, roof_tri, foot, foot_solid, posts = [], [], [], [], [], [], []
for u in units:
    fp, art = u["fp"], u["art"]; hit = [(B[i]["g"].buffer(0).intersection(fp).area, B[i]) for i in otree.query(fp) if B[i]["class"] != "roof" or not u["walls"]]
    ov, b = max(hit, key=lambda t: t[0], default=(0, None)); b = b if ov > .25 * min(fp.area, b["g"].area if b else 1) else None
    c, st, name = (b["class"], b["subtype"], b["n"]) if b else (None, None, None); name = u["name"] or name; low = name or ""; a = fp.area
    gr = u["bottom"] if u["bottom"] is not None else min(ground(*q) for q in shapely.get_coordinates(fp))
    pts = [ground(*q) for q in shapely.get_coordinates(fp)]; gr = max(gr, min(pts) - 1.); h = u["eave"] - gr
    church = art.startswith("Sakral") or c in ("church", "chapel") or st == "religious"
    if not u["walls"] or art in ("Offenes Gebaeude", "Flugdach"): style = 7
    elif church: style = 4
    elif "Schloss Uster" in low: style = 6
    elif art in ("Hochkamin", "Lagertank", "Treibhaus") or st == "industrial" or c in ("warehouse", "industrial"): style = 3
    elif c in ("garage", "garages", "shed", "greenhouse", "hut") or a < 42 or h < 2.3: style = 5
    elif c in ("office", "retail", "school", "train_station", "commercial", "government", "hospital", "kindergarten") or st in ("commercial", "education", "medical", "civic", "entertainment"): style = 2 if u["flat"] > .5 or a > 700 else 0
    else: style = 1 if u["flat"] > .5 or art == "Hochhaus" or h > 15 else 0
    bi = len(out_b)
    out_b.append(dict(p=[[cm(v) for q in r.coords[:-1] for v in q] for p in polys(fp.simplify(.3))[:1] for r in [p.exterior, *p.interiors]], g=cm(gr), h=cm(h), s=style, c=rnd.randrange(256), **({"n": name} if name else {})))
    for t in u["roof"]: roof_tri.append([bi, *(int(round(v * 31)) for v in t.ravel())])
    for w in u["walls"]:
        wall_rec.append([bi, cm(w["a"][0]), cm(w["a"][1]), cm(w["c"][0]), cm(w["c"][1]), cm(w["top"] - gr), cm(w["bot"] - gr), len(w["tri"])])
        for t in w["tri"]: wall_tri.append([v for q in t for v in (cm(q[0]), cm(q[1] - gr))])
    if style == 7:
        roof_y = u["top"]
        for p in polys(fp):
            q = p.buffer(-.35); q = polys(q)[0] if polys(q) else p; last = None
            for d in np.arange(0, q.exterior.length, 5.5):
                z = q.exterior.interpolate(d); y = [t for t in u["roof"] if Polygon(t[:, [0, 2]]).buffer(.05).contains(z)]
                if y: posts.append([cm(z.x), cm(z.y), cm(ground(z.x, z.y)), cm(float(y[0][:, 1].min()))])
    foot.append(fp)
    if style != 7: foot_solid.append(fp)
ftree = STRtree(foot_solid)
solid_i = [i for i, b in enumerate(out_b) if b["s"] != 7]; walls_of = collections.defaultdict(list)
for w in wall_rec:
    if w[6] < 150: walls_of[w[0]].append(w)

# shop signs: put each on the building edge that faces the closest street
signs = []; used = collections.defaultdict(list)
for p in shops:
    if not p["g"].within(box(-930, -930, 930, 930)): continue
    best = None
    for i in ftree.query(p["g"].buffer(16)):
        g = foot_solid[i]; bi = solid_i[i]
        if g.distance(p["g"]) > 14 or out_b[bi]["h"] < 320: continue
        for w in walls_of[bi]:
            a, b = np.array(w[1:3]) / 100, np.array(w[3:5]) / 100; L = np.hypot(*(b - a))
            if L < 3.5 or w[5] < 320: continue
            n = np.array([(b - a)[1], -(b - a)[0]]) / L; m = LineString([a, b]); t = min(max(m.project(p["g"]), 1.8), L - 1.8); q = a + (b - a) * t / L; o = Point(q + n * 1.6)
            if foot_solid[ftree.nearest(o)].contains(o): continue
            score = p["g"].distance(m) + g.distance(p["g"]) + lane_dist(o) * .6; key = (bi, *w[1:5])
            if all(abs(t - v) > 4.2 for v in used[key]) and (best is None or score < best[0]): best = (score, q, n, L, key, t)
    if not best: continue
    _, q, n, L, key, t = best; used[key].append(t); out_b[key[0]]["f"] = 1
    signs.append([cm(q[0]), cm(q[1]), int(n[0] * 1000), int(n[1] * 1000), min(cm(L * .8), 420), p["n"], p["basic_category"], out_b[key[0]]["g"]])
print("buildings", len(out_b), "signs", len(signs), "roads", len(roads), "graph", len(graph))

# ------------------------------------------------------------------ ground masks
def cl(rs, *k): return [r["g"] for r in rs if r["class"] in k and "Polygon" in r["g"].geom_type]
hard = cl(infra, "parking", "bus_station") + cl(lu, "pedestrian", "plaza")
for b in B:
    if b["subtype"] in ("commercial", "industrial", "civic", "education") or b["class"] in ("retail", "office", "train_station", "garage"): hard.append(b["g"].buffer(3.5))
hard += [Point(s[0] / 100, s[1] / 100).buffer(9) for s in signs]
hard += cl(lu, "industrial", "commercial")
bedA = [r.buffer(2.1) for r in rails]
plat = []
for x in infra:
    if x["class"] == "platform":
        if x["g"].geom_type == "Polygon": plat.append((x["g"], .4))
        elif min([r.distance(x["g"]) for r in rails] or [99]) < 6: plat.append((x["g"].buffer(1.6, cap_style="flat"), .5))
hard += [p.buffer(2) for p, _ in plat]
riv = [w["g"] for w in water if "Polygon" in w["g"].geom_type and w["class"] not in ("swimming_pool",)]
riv += [w["g"].buffer(2.6 if w["class"] == "river" else .9) for w in water if w["g"].geom_type == "LineString" and w["class"] in ("river", "stream")]
pools = [w["g"] for w in water if w["class"] == "swimming_pool"]
forest = cl(land, "forest", "wood") + [c["g"] for c in cover if c["subtype"] == "forest"]
field = cl(lu, "farmland", "meadow") + [c["g"] for c in cover if c["subtype"] == "crop"]
pitch = cl(lu, "pitch", "playground"); track = cl(lu, "track")

N = 8192; K = N / (2 * HALF)
def mask(gs):
    im = Image.new("1", (N, N)); d = ImageDraw.Draw(im)
    f = lambda r: [((x + HALF) * K, (z + HALF) * K) for x, z in r.coords]
    ps = sorted((p for g in gs for p in polys(g)), key=lambda p: -p.area)      # large first, so islands inside holes survive
    for p in ps:
        d.polygon(f(p.exterior), fill=1)
        for r in p.interiors: d.polygon(f(r), fill=0)
    return np.array(im)
def sdf(job):
    gs, scale = job
    import hashlib; key = f"{DEM}/sdf_" + hashlib.sha1(b"".join(g.wkb for g in gs) + str((N, HALF, scale, "smooth2.6")).encode()).hexdigest() + ".npy"
    if os.path.exists(key): return np.load(key)
    r = sdf_raw(gs, scale); np.save(key, r); return r
def sdf_raw(gs, scale):
    m = mask(gs)
    d = np.where(m, ndi.distance_transform_edt(m) - .5, -ndi.distance_transform_edt(~m) + .5) / K if m.any() else np.full((N, N), -99.)
    d = d.reshape(N // 2, 2, N // 2, 2).mean((1, 3))
    d = ndi.gaussian_filter(np.clip(d, -6, 6), 2.6)
    return np.clip(np.round(128 + d * scale), 0, 255).astype(np.uint8)

if __name__ == "__main__":
    drive_u = unary_union(asphalt); walk_u = unary_union(walk + sidewalk)
    jobs = [([drive_u], 32), ([walk_u], 32), (riv, 32), (bedA, 32), (foot_solid, 32), (hard, 32)]
    with ProcessPoolExecutor(4) as ex: ch = list(ex.map(sdf, jobs))
    Image.fromarray(np.dstack(ch[:3]) // 4 * 4).save(f"{OUT}/ground1.webp", lossless=True, quality=60, method=4)
    # yards and forecourts OSM does not know: ground that is not green in the photo, outside fields and woods
    I5 = cached("img05", lambda: swiss.raster(SWISS, "img", .5, 3)).astype(np.float32); f = lambda a: ndi.gaussian_filter(a, 4)
    exg = f(I5[..., 1] * 2 - I5[..., 0] - I5[..., 2]) / np.maximum(f(I5.sum(2)), 30); soft = np.asarray(Image.fromarray(mask([g.buffer(4) for g in forest + field + pitch + cl(lu, "grass", "park", "garden", "cemetery", "allotments")])).resize((4096, 4096)))
    m = (exg < .022) & ~soft; m = ndi.binary_opening(ndi.binary_closing(m, iterations=3), iterations=4)
    d = np.where(m, ndi.distance_transform_edt(m) - .5, .5 - ndi.distance_transform_edt(~m)) * .5
    ch[5] = np.maximum(ch[5], np.clip(np.round(128 + ndi.gaussian_filter(np.clip(d, -4, 4), 2) * 32), 0, 255).astype(np.uint8))
    Image.fromarray(np.dstack(ch[3:]) // 4 * 4).save(f"{OUT}/ground2.webp", lossless=True, quality=60, method=4)

    # ------------------------------------------------------------- trees and street furniture
    H2 = N // 2
    def at(c, x, z):
        i, j = int((x + HALF) * 2), int((z + HALF) * 2)
        return (int(ch[c][j, i]) - 128) / 32 if 0 <= i < H2 and 0 <= j < H2 else -9
    trees = []
    platU = unary_union([p.buffer(1.5) for p, _ in plat]); shapely.prepare(platU)
    # real trees: peaks in (laser surface - terrain) away from buildings; green in the leafless March photo = evergreen
    from PIL import Image as I_
    chm = np.nan_to_num(dsm - dtm_raw); far_b = np.where(np.asarray(I_.fromarray(ch[4])) < 128 - 28, 1, 0); chm = np.where(far_b & (chm < 45) & (chm > 0), chm, 0)
    sm = ndi.gaussian_filter(chm, 1.7); win = ndi.maximum_filter(sm, 9); pk = np.argwhere((sm == win) & (sm > 1.9))
    img = cached("img05", lambda: swiss.raster(SWISS, "img", .5, 3)).astype(float); green = ndi.gaussian_filter(img[..., 1] * 2 - img[..., 0] - img[..., 2], 1.5); lum = ndi.gaussian_filter(img.sum(2) / 3, 1.5)
    rough = ndi.gaussian_filter((chm - sm) ** 2, 2); order = np.argsort(-sm[pk[:, 0], pk[:, 1]]); grid = collections.defaultdict(list)
    for j, i in pk[order]:
        x, z, h = i / 2 - HALF + .25, j / 2 - HALF + .25, float(chm[max(j - 2, 0):j + 3, max(i - 2, 0):i + 3].max())
        if at(3, x, z) > -1.2 or at(0, x, z) > .6 or at(2, x, z) > .5: continue           # catenary masts, lorries, boats
        if shapely.contains_xy(platU, x, z): continue
        area = (chm[max(j - 4, 0):j + 5, max(i - 4, 0):i + 5] > h * .4).mean()
        if area < .33: continue                                                             # lamps, signs, wires
        gap = max(1.6, h * .17); k = (int(x // 6), int(z // 6))
        if any(math.hypot(x - a, z - b) < gap for dx in (-1, 0, 1) for dz in (-1, 0, 1) for a, b in grid[(k[0] + dx, k[1] + dz)]): continue
        grid[k].append((x, z)); conif = green[j, i] > 9 and lum[j, i] < 105 and h > 5
        t, s_ = (2, h / 4.7) if h < 5.2 else (1, h / 14) if conif else (0, h / 10.3); trees.append([cm(x), cm(z), int(s_ * 100), t])
    print("trees by kind", collections.Counter(t[3] for t in trees), "tallest", max(t[2] for t in trees))
    props = collections.defaultdict(list)
    def near_dir(p):
        l = road_tree_g[road_tree.nearest(p)]; t = l.project(p); a, b = l.interpolate(max(t - 1, 0)), l.interpolate(min(t + 1, l.length))
        q = l.interpolate(t); return math.atan2(b.y - a.y, b.x - a.x), q
    keep = dict(bench="bench", fire_hydrant="hydrant", waste_basket="bin", bus_stop="bus", post_box="post", street_lamp="lamp", bollard="bollard", drinking_water="fountain", fountain="fountain", bicycle_parking="bikes")
    drive_lines = [(LineString(np.array(r[3]).reshape(-1, 2) / 10), r) for r in roads if r[0] in DRIVE]; dtree = STRtree([d[0] for d in drive_lines])
    for x in infra:
        k = keep.get(x["class"])
        if k and x["g"].geom_type == "Point" and max(abs(x["g"].x), abs(x["g"].y)) < 960:
            p = x["g"]; a, q = near_dir(p)
            if at(4, p.x, p.y) > 0: continue
            face = math.atan2(q.y - p.y, q.x - p.x)
            props[k].append([cm(p.x), cm(p.y), int(face * 1000)] + ([x["n"]] if k == "bus" and x["n"] else []))
        if x["class"] == "crossing" and x["g"].geom_type == "Point":
            i = dtree.nearest(x["g"]); l, r = drive_lines[i]
            if l.distance(x["g"]) < 1 and r[0] in ("secondary", "tertiary", "residential"):
                t = l.project(x["g"]); a, b = l.interpolate(max(t - 1, 0)), l.interpolate(min(t + 1, l.length))
                if at(3, x["g"].x, x["g"].y) < -1: props["zebra"].append([cm(x["g"].x), cm(x["g"].y), int(math.atan2(b.y - a.y, b.x - a.x) * 1000), cm(r[2])])
        if x["class"] in ("hedge", "fence", "wall") and x["g"].geom_type == "LineString": props[x["class"]].append(dm(x["g"].simplify(.3).coords))
        if x["class"] == "parking" and x["g"].geom_type == "Polygon" and abs(x["g"].centroid.x) < 950 and abs(x["g"].centroid.y) < 950:
            m = mbr(x["g"])
            if m is None: continue
            u = m[1] - m[0]; L = np.linalg.norm(u); u /= L; v = m[2] - m[1]; W = np.linalg.norm(v); v /= W
            rowsz = [min(W / 2, 2.6)] if W < 9 else [2.6, W - 2.6]
            along = W < 3.6
            for rz in rowsz:
                for t in np.arange(1.6 if not along else 3, L - 1, 2.6 if not along else 5.8):
                    q = m[0] + u * t + v * rz
                    if rnd.random() < .55 and x["g"].contains(Point(q)) and at(4, *q) < -1.4 and at(0, *q) < 1.2:
                        d = u if along else v; props["car"].append([cm(q[0]), cm(q[1]), int(math.atan2(d[1], d[0]) * 1000)])
    lampocc = [Point(l[0] / 100, l[1] / 100) for l in props["lamp"]]
    for l, r in drive_lines:
        side = 1
        for t in np.arange(8, l.length - 4, 32):
            a, b = l.interpolate(t - .5), l.interpolate(t + .5); dx, dz = b.x - a.x, b.y - a.y; side = -side
            x, z = a.x - dz * side * (r[2] / 2 + .7), a.y + dx * side * (r[2] / 2 + .7)
            if max(abs(x), abs(z)) < 960 and at(4, x, z) < -.4 and at(0, x, z) < -.2 and all(abs(x - o.x) + abs(z - o.y) > 18 for o in lampocc):
                lampocc.append(Point(x, z)); props["lamp"].append([cm(x), cm(z), int(math.atan2(-dx * side, dz * side) * 1000)])
    world = dict(origin=dict(E=E0, N=N0, h=round(base, 1)), half=HALF, near=dict(n=NEAR), far=dict(n=FAR, half=8000, d=np.round(far * 10).astype(int).ravel().tolist()),
        names=names, roads=roads, graph=dict(n=len(nodes), e=graph), rails=[rail_profile(r) for r in rails], platforms=[[dm(p.exterior.coords), cm(h), int(unary_union([f for f in foot]).intersection(p).area > .15 * p.area)] for p, h in plat],
        signs=signs, trees=trees, props=props, posts=posts, n=dict(walls=len(wall_rec), wallTris=len(wall_tri), roofTris=len(roof_tri)))
    json.dump(world, open(f"{OUT}/world.json", "w"), separators=(",", ":"), ensure_ascii=False)
    json.dump(out_b, open(f"{OUT}/buildings.json", "w"), separators=(",", ":"), ensure_ascii=False)
    np.round(near * 100).astype("<i2").tofile(f"{OUT}/terrain.bin")
    R = np.array(roof_tri); np.concatenate([np.array(wall_rec, dtype="<i4").ravel(), R[:, 0].astype("<i4")]).astype("<i4").tofile(f"{OUT}/index.bin")
    np.array(wall_tri).astype("<i2").tofile(f"{OUT}/walls.bin"); R[:, 1:].astype("<i2").tofile(f"{OUT}/roofs.bin"); print("styles", collections.Counter(b["s"] for b in out_b), "posts", len(posts))
    print({k: len(v) for k, v in props.items()}, "trees", len(trees)); os.system(f"ls -la {OUT}")
