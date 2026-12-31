"""How close the published files are to the survey: measures data/ against the sources, prints numbers and pass/fail.
usage: check_precision.py OVERTURE_DIR SURVEY_DIR SWISSTOPO_DIR CACHE_DIR DATA_DIR"""
import sys, os, json, gzip, struct, math
import numpy as np, shapely, pyarrow.parquet as pq
from shapely.strtree import STRtree
from scipy import ndimage as ndi
from PIL import Image
from pyproj import Transformer
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import swiss, frame as F
from frame import X0, X1, Z0, Z1, CHUNK, NI, NJ, W2, H2
SRC, SURV, SWISS, CACHE, DATA = sys.argv[1:6]; bad = 0
def line(name, v, ok=None, unit="m"):
    global bad; bad += ok is False; print(f"{'    ' if ok is None else 'ok  ' if ok else 'FAIL'} {name}: {v} {unit}".rstrip())
def pct(a, q=(50, 95, 99)): return " / ".join(f"{v:.3f}" for v in np.percentile(a, q))
def unpack(f):
    b = gzip.decompress(open(f"{DATA}/{f}", "rb").read()); n = struct.unpack("<I", b[:4])[0]; h = json.loads(b[4:4 + n]); return h, {k: np.frombuffer(b, "<" + t, l, 4 + n + o) for k, (t, o, l) in h["sec"].items()}
cover = F.survey(SURV, "cover"); rng = np.random.default_rng(1); world = json.load(open(f"{DATA}/world.json"))

# heights: the triangles the browser draws against the 0,5 m laser terrain
H, h = F.heights(DATA)
def ground(x, z):
    fx, fz = (x - X0) / h["cell"], (z - Z0) / h["cell"]; i, j = np.minimum(fx.astype(int), h["nx"] - 2), np.minimum(fz.astype(int), h["nz"] - 2); u, v = fx - i, fz - j; p, q, r, s = H[j, i], H[j, i + 1], H[j + 1, i], H[j + 1, i + 1]
    return np.where(u + v <= 1, p + (q - p) * u + (r - p) * v, s + (r - s) * (1 - u) + (q - s) * (1 - v))
raw = F.cached(CACHE, "dtm", lambda: swiss.raster(SWISS, "dtm", .5)); raw = raw - world["origin"]["h"]
paint = lambda gs: F.paint(gs, X0, Z0, W2, H2, .5) > 0
road = paint([g for g, p in cover if p["artzh"] in F.ROAD]); house = ndi.binary_dilation(paint([g for g, p in cover if p["art"] == "Gebäude"]), iterations=4); rail = paint([g for g, p in cover if p["artzh"] == "Bahn"]); lake = ndi.binary_dilation(paint(F.polys(F.lake(SURV)[0].intersection(F.box(-20)))), iterations=6)      # the bed of the lake is invented
def err(m):
    j, i = np.nonzero(m); k = rng.choice(len(j), min(400000, len(j)), replace=False); x, z = i[k] / 2 + X0 + .25, j[k] / 2 + Z0 + .25; d = ground(x, z) - raw[j[k], i[k]]; return d - np.median(d)
e = np.abs(err(road & ~house)); line("terrain on roads, 50/95/99 %", pct(e), np.percentile(e, 95) < .10); e = np.abs(err(~house & ~rail & ~lake)); line("terrain everywhere outside buildings and the lake", pct(e))

# road edges: the masks must be zero on surveyed outlines
def mask(x, z):
    out = np.full(len(x), np.nan); ci, cj = ((x - X0) // CHUNK).astype(int), ((z - Z0) // CHUNK).astype(int)
    for i in range(NI):
        for j in range(NJ):
            m = (ci == i) & (cj == j)
            if m.any(): t = np.asarray(Image.open(f"{DATA}/c_{i}_{j}_a.webp").convert("RGB"))[..., 0].astype(float); out[m] = (ndi.map_coordinates(t, [(z[m] - Z0 - j * CHUNK) * 1016 / CHUNK + 3.5, (x[m] - X0 - i * CHUNK) * 1016 / CHUNK + 3.5], order=1) - 128) / 32
    return out
U = shapely.union_all([g.buffer(.02) for g, p in cover if p["artzh"] in F.ROAD]).boundary; t = rng.uniform(0, U.length, 60000); P = shapely.get_coordinates(shapely.line_interpolate_point(U, t)); k = (P[:, 0] > X0 + 1) & (P[:, 0] < X1 - 1) & (P[:, 1] > Z0 + 1) & (P[:, 1] < Z1 - 1); d = np.abs(mask(P[k, 0], P[k, 1])); line("road edges, 50/90/99 %", pct(d, (50, 90, 99)), np.percentile(d, 90) < .15)

# street widths used by traffic and pedestrians against widths tagged in OpenStreetMap
FWD = Transformer.from_crs(4326, 2056, always_xy=True)
def local(a): e, n = FWD.transform(a[:, 0], a[:, 1]); return np.column_stack([e - F.E0, F.N0 - n])
G = [(shapely.LineString(np.array(r[3]).reshape(-1, 2) / 10), r[2]) for r in world["roads"] if r[0] in ("secondary", "tertiary", "residential", "living_street", "unclassified")]; T = STRtree([g for g, _ in G]); D = []
for s in pq.read_table(f"{SRC}/segment.parquet").to_pylist():
    w = [r["value"] for r in (s.get("width_rules") or []) if r.get("value")]
    if not w or s["class"] not in ("secondary", "tertiary", "residential", "living_street", "unclassified"): continue
    g = shapely.transform(shapely.from_wkb(s["geometry"]), local); c = g.interpolate(.5, normalized=True); i = T.nearest(c)
    if G[i][0].distance(c) < .3: D.append(G[i][1] - w[0])
line(f"street width minus OpenStreetMap tag, median of {len(D)}", f"{np.median(D):+.2f}; middle half {np.percentile(D, 25):+.2f} to {np.percentile(D, 75):+.2f}")

# buildings: 3D walls that start at the ground and rise above it, against the cadastral outlines (the models also have walls that lie entirely below ground)
plan = [g for g, p in cover if p["art"] == "Gebäude"]; PT = STRtree([g.exterior if g.geom_type == "Polygon" else g.boundary for g in plan]); M = []; rows = same = n = 0; seen = []
for i in range(NI):
    for j in range(NJ):
        hc, a = unpack(f"c_{i}_{j}.bin"); w = a["walls"].reshape(-1, 8); L = np.hypot(w[:, 1] - w[:, 3], w[:, 2] - w[:, 4]) / 100; k = (L > 3) & (w[:, 6] < 60) & (w[:, 5] > 30) & np.isin(w[:, 0], [q for q, b in enumerate(hc["b"]) if b["s"] in (0, 1, 2)]); M.append(np.column_stack([(w[k, 1] + w[k, 3]) / 200, (w[k, 2] + w[k, 4]) / 200])); n += len(hc["b"]); seen += [shapely.Polygon(np.array(b["p"][0]).reshape(-1, 2) / 100) for b in hc["b"] if b["p"] and len(b["p"][0]) >= 6]
M = np.concatenate(M); q = shapely.points(M); d = shapely.distance(q, PT.geometries[PT.nearest(q)]); line(f"walls to surveyed outline, 50/90/95 % of {len(M)}", pct(d, (50, 90, 95)), np.percentile(d, 90) < .5)
S = STRtree([s.buffer(0) for s in seen]); inb = [g for g in plan if g.area > 15 and F.box(5).contains(g)]; miss = [g for g in inb if not any(S.geometries[i].intersection(g).area > .3 * g.area for i in S.query(g))]
dsm = F.cached(CACHE, "dsm", lambda: swiss.raster(SWISS, "dsm", .5)) - world["origin"]["h"]
def height(g): x0, z0, x1, z1 = g.bounds; i, j = int((x0 - X0) * 2), int((z0 - Z0) * 2); m = F.paint([g.buffer(-.4)], X0 + i / 2, Z0 + j / 2, int((x1 - x0) * 2) + 2, int((z1 - z0) * 2) + 2, .5) > 0; sl = (slice(j, j + m.shape[0]), slice(i, i + m.shape[1])); d = dsm[sl] - raw[sl]; m = m[:d.shape[0], :d.shape[1]]; return float(np.median(d[m])) if m.any() else 0.
up = [(round(height(g), 1), round(g.area), [round(v) for v in g.centroid.coords[0]]) for g in miss]; stand = [u for u in up if u[0] > 2]
line(f"surveyed buildings over 15 m2 that rise above ground but are missing in the world, of {len(inb)}", f"{len(stand)} {stand[:8]}", len(stand) < 6, ""); line("surveyed, but level with the ground (underground garages, shelters, tanks)", f"{len(up) - len(stand)}, together {sum(u[1] for u in up if u[0] <= 2)} m2; largest {sorted(u[1:] for u in up if u[0] <= 2)[-3:]}", None, "")
# bridges and underpasses: the triangles you stand on against the laser scan. Where the scan shows something else (trees, railings, lamps, cars, roofs above; ground through gaps) is counted, not compared
L, a = unpack("levels.bin"); j, i = np.nonzero(road & ~house); k = rng.choice(len(j), 200000, replace=False); j, i = j[k], i[k]; o = float(np.median(dsm[j, i] - ground(i / 2 + X0 + .25, j / 2 + Z0 + .25))); scan = lambda x, z: dsm[((z - Z0) * 2).astype(int), ((x - X0) * 2).astype(int)] - o
line("highest point the laser hit in every field of 0,5 m, above the terrain on roads (taken off below)", f"{o:.2f}")
def heights(T, x, z):                                         # highest of these triangles at each place
    out = np.full(len(x), -np.inf)
    for t in T:
        (ax, ay, az), (bx, by, bz), (cx, cy, cz) = t; D = (bx - ax) * (cz - az) - (bz - az) * (cx - ax)
        if abs(D) < 1e-6: continue
        u, v = ((x - ax) * (cz - az) - (z - az) * (cx - ax)) / D, ((bx - ax) * (z - az) - (bz - az) * (x - ax)) / D; k = (u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6); out[k] = np.maximum(out[k], ay + (by - ay) * u[k] + (cy - ay) * v[k])
    return out
gv, gi = a["gv"].reshape(-1, 3), a["gi"].astype(int); D = np.concatenate([gv[gi[b[8]:b[8] + b[9]] + b[6]] for b in L["blocks"] if b[9]]).reshape(-1, 3, 3)
grid = lambda g: (lambda X, Z: (X.ravel(), Z.ravel()))(*np.meshgrid(np.arange(math.floor(g.bounds[0] * 2) / 2 + .25, g.bounds[2], .5), np.arange(math.floor(g.bounds[1] * 2) / 2 + .25, g.bounds[3], .5)))
K_ = F.unpack(f"{DATA}/lake.bin"); LV = K_["v"].reshape(-1, 2) / 100; own = F.lake(SURV)[0]; near_ = paint(F.polys(own.buffer(20).intersection(F.box(4)))); j_, i_ = np.nonzero(near_); wet_ = np.zeros_like(near_); wet_[near_] = ground(i_ / 2 + X0 + .25, j_ / 2 + Z0 + .25) < world["lake"]["y"] / 100      # the surface is drawn 2,5 m larger than the lake and ends inside the shore: you see water where the ground is lower
wet_ &= paint(F.polys(shapely.union_all(shapely.polygons(LV[K_["i"].astype(int).reshape(-1, 3)]).tolist()).intersection(F.box(4)))); sv_ = paint(F.polys(own.intersection(F.box(4)))); line(f"visible water against the surveyed outline of the Greifensee ({sv_.sum() / 4e6:.2f} km2 on the map), area that differs", f"{100 * (wet_ ^ sv_).sum() / sv_.sum():.2f}", (wet_ ^ sv_).sum() < .005 * sv_.sum(), "%")
open_ = paint(F.polys(own.buffer(-3).intersection(F.box(4)))); j_, i_ = np.nonzero(open_); X_, Z_ = i_ / 2 + X0 + .25, j_ / 2 + Z0 + .25; low_ = ground(X_, Z_) < world["lake"]["y"] / 100; line("bed below the surface everywhere from 3 m off the shore, share", f"{100 * low_.mean():.2f}", low_.mean() > .999, "%")
e = world["lake"]["y"] / 100 - raw[open_]; e = e[np.isfinite(e)]; line(f"surface of the lake against the laser terrain at {len(e) / 4e6:.2f} km2, median and 95 %", f"{np.median(e):+.3f} / {np.percentile(np.abs(e), 95):.3f}", abs(np.median(e)) < .08)
LAKE = world["lake"]["y"] / 100; WET = float(np.median(scan(*(v.ravel() for v in np.meshgrid(np.arange(-2110, -2090, .5), np.arange(990, 1010, .5)))))) - LAKE; line("surface of the lake in the scan above the surveyed level (taken off for the jetties)", f"{WET:.2f}")
for d in L["decks"]:
    g = shapely.Polygon(np.array(d["p"]).reshape(-1, 2) / 100).buffer(0); x, z = grid(g); k = shapely.contains_xy(g.buffer(-.5), x, z); k = k if k.sum() > 12 else shapely.contains_xy(g, x, z); x, z = x[k], z[k]; y = heights(D[(D[:, :, 0].max(1) > g.bounds[0]) & (D[:, :, 0].min(1) < g.bounds[2]) & (D[:, :, 2].max(1) > g.bounds[1]) & (D[:, :, 2].min(1) < g.bounds[3])], x, z); s_ = scan(x, z); s_ = np.where(s_ > LAKE + .3, s_ - WET, np.nan) if d["n"] == "jetty" else s_; e = y - s_; e = e[np.isfinite(e)]; m = np.abs(e) < .5
    line(f"bridge {d['n']} at {g.centroid.x:.0f}, {g.centroid.y:.0f}: deck against laser scan, median and 95 % of {m.sum()} places ({100 * (1 - (m.mean() if len(m) else 0)):.0f} % covered)", f"{np.median(e[m]):+.2f} / {np.percentile(np.abs(e[m]), 95):.2f}" if m.sum() > 8 else ("nothing to compare, trees or a house above" if len(e) else "nothing to compare, the scan shows only water"), abs(np.median(e[m])) < .2 if m.sum() > 8 else None, "m" if m.sum() > 8 else "")
T = a["sfv"].reshape(-1, 3)[a["sfi"].astype(int)].reshape(-1, 3, 3)
for p in L["places"]:                                         # on stairs the laser's highest point in a field is compared with the highest point of the floor in the same field
    b = p["box"]; m = (T[:, :, 0].mean(1) > b[0] - 1) & (T[:, :, 0].mean(1) < b[3] + 1) & (T[:, :, 2].mean(1) > b[2] - 1) & (T[:, :, 2].mean(1) < b[5] + 1); O, C = T[m & (a["sfk"] == 0)], T[m & (a["sfk"] == 1)]; name = f"underpass {p['n']}"
    for g in F.polys(shapely.union_all([shapely.Polygon(t[:, [0, 2]]).buffer(.001) for t in O]).buffer(-.5)):
        x, z = grid(g); k = shapely.contains_xy(g, x, z); x, z = x[k], z[k]
        if len(x) < 8: continue
        y = np.max([heights(O, x + u, z + v) for u in (-.24, 0, .24) for v in (-.24, 0, .24)], 0); e = y - scan(x, z); q = np.abs(e) < .6; ok = q.sum() > 8 and q.mean() > .3
        line(f"{name}: stairs or ramp at {g.centroid.x:.0f}, {g.centroid.y:.0f} from {y.min():.1f} to {y.max():.1f} m against laser scan, median and 95 % of {q.sum()} places ({100 * (1 - q.mean()):.0f} % covered)", f"{np.median(e[q]):+.2f} / {np.percentile(np.abs(e[q]), 95):.2f}" if ok else "nothing to compare, roof or trees above", abs(np.median(e[q])) < .2 if ok else None, "m" if ok else "")
print("buildings", n, "|", "all targets met" if not bad else f"{bad} targets missed"); sys.exit(bad > 0)
