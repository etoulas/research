"""Where cars are parked. build_world.py uses it while building; run by itself it puts the parked cars of a finished map in order again.
usage: parking.py DATA SURVEY OVERTURE      (data of the map, output of fetch_survey.py and of fetch_overture.py)"""
import sys, os, glob, gzip, json, math, random
import numpy as np, shapely
from shapely.geometry import Point, Polygon, LineString, MultiLineString
from shapely import STRtree
from frame import polys

# Seen in the aerial photos of 2019, 2022 and 2025, not in the data
MOTORBIKES = [shapely.box(84.2, 92, 108, 115)]            # the narrow bays on the station square
ALONG = [Point(-262, -258)]                               # cars stand along the wall there

def way(g, tags):
    """how cars stand in a parking area of OpenStreetMap: none, along or across the long side, or None if its shape decides"""
    k, o = tags.get("parking"), tags.get("orientation")
    if k in ("underground", "multi-storey"): return "none"                 # drawn as an area, but the cars are in a building or under the grass
    if any(g.distance(p) < 1 for p in ALONG): return "along"
    if k == "lane": return "along" if width(g) < 5 else "none"             # a wide one is the roadway itself
    return {"parallel": "along", "perpendicular": "across"}.get(o)
def frame_of(p):
    c = np.array(p.minimum_rotated_rectangle.exterior.coords)[:4]; c = np.roll(c, -1, axis=0) if np.linalg.norm(c[1] - c[0]) < np.linalg.norm(c[2] - c[1]) else c      # c0->c1 is the long side
    u, v = c[1] - c[0], c[2] - c[1]; L, W = np.linalg.norm(u), np.linalg.norm(v); return c[0], u / L, v / W, L, W
def width(g): return max(frame_of(p)[4] for p in polys(g))
def bays(p, how=None):
    """places in a parking area: x, z, direction in thousandths"""
    o, u, v, L, W = frame_of(p); along = how == "along" or (how is None and W < 3.8)
    rz = [W / 2] if W < 9 or along else [2.6, W - 2.6] if W < 21 else [a + e for a in np.arange(0, W - 13, 16) for e in (2.6, 13.4)]
    d = u if along else v; a = int(math.atan2(d[1], d[0]) * 1000)
    for r in rz:
        for t in np.arange(2.9 if along else 1.4, L - .9, 5.8 if along else 2.55): q = o + u * t + v * r; yield float(q[0]), float(q[1]), a
def body(x, z, a, l=4.4, w=1.84):
    c, s = math.cos(a / 1000), math.sin(a / 1000); return Polygon([(x + p * c - q * s, z + p * s + q * c) for p, q in ((l / 2, w / 2), (l / 2, -w / 2), (-l / 2, -w / 2), (-l / 2, w / 2))])

def fill(lots, clear, chance, inside, share=.55):
    """cars for [(area, tags or None)]; clear(x, z) says whether there is room to the next house, chance(x, z) gives 0 to 1"""
    out, taken = [], set()
    for g, tags in lots:
        how = way(g, tags) if tags else None
        if how == "none": continue
        most = int(tags["capacity"]) if tags and str(tags.get("capacity", "")).isdigit() else 1e9; n = 0
        for p in polys(g):
            if p.area < 11 or not inside(p.centroid.x, p.centroid.y, 20): continue
            for x, z, a in bays(p, how):
                key = (int(x // 2.2), int(z // 2.2))
                if chance(x, z) < share and n < most and p.contains(Point(x, z)) and clear(x, z) and key not in taken: taken.add(key); out.append((x, z, a)); n += 1
    return out

def lanes(edges):
    """what traffic drives over, see lane() in js/actors.js; edges as in world.json. Underpasses are left out, what stands above them is in nobody's way"""
    out = []
    for e in edges:
        if len(e) > 5 and e[5]: continue
        P = np.array(e[4]).reshape(-1, 2) / 10; l = LineString(P); o = min(max(e[2] / 4, 1.08), 1.9); D = np.diff(P, axis=0); n = np.hypot(*D.T); K = n > 0
        N = (D[K] / n[K, None])[:, ::-1] * [-o, o]; way = MultiLineString([(a + s * m, b + s * m) for a, b, m in zip(P[:-1][K], P[1:][K], N) for s in (1, -1)])      # the lines cars drive on, also at the very end of a street
        out.append((l, l.buffer(o + 1., cap_style="flat"), way))
    return out
def tidy(cars, roads, walls, never=()):
    """no car on motorbike bays, in another car or in the way of traffic; one that is only a little in the way moves over to the side"""
    T, R, out, B, seen = STRtree([shapely.union(r[1], r[2].buffer(.85)) for r in roads]), STRtree(walls) if len(walls) else None, [], [], dict(motorbikes=0, garage=0, moved=0, traffic=0, double=0)
    grid = {}
    def near(x, z): return [B[i] for a in (-1, 0, 1) for b in (-1, 0, 1) for i in grid.get((int(x // 6) + a, int(z // 6) + b), ())]
    def over(i, b): a = roads[i][1].intersection(b).area; return a if a > .12 else .01 if roads[i][2].distance(b) < .8 else 0
    for x, z, a in cars:
        q = Point(x, z)
        if any(m.contains(q) for m in MOTORBIKES): seen["motorbikes"] += 1; continue
        if any(m.contains(q) for m in never): seen["garage"] += 1; continue
        for k in range(8):                                                     # up to 1,05 m to the side
            b = body(x, z, a); hit = max((i for i in T.query(b) if over(i, b)), key=lambda i: over(i, b), default=None)
            if hit is None or k == 7: break
            l = roads[hit][0]; p = l.interpolate(l.project(Point(x, z))); d = math.hypot(x - p.x, z - p.y)
            if d < 1.6: break                                                  # in the middle of the street
            x += (x - p.x) / d * .15; z += (z - p.y) / d * .15
        if hit is not None or (k and R is not None and any(walls[i].distance(b) < .2 for i in R.query(b.buffer(.2)))): seen["traffic"] += 1; continue
        if any(b.intersection(o).area > .05 for o in near(x, z)): seen["double"] += 1; continue
        seen["moved"] += k > 0; grid.setdefault((int(x // 6), int(z // 6)), []).append(len(B)); B.append(b); out.append((x, z, a))
    print("parked cars", len(cars), "->", len(out), seen); return out

def main(data, surv, over):
    """keeps every car that stands right and sets new ones only where the way of parking has changed"""
    import pyarrow.parquet as pq; from pyproj import Transformer; from frame import E0, N0, X0, Z0, CHUNK, box, inside, survey
    T = Transformer.from_crs(4326, 2056, always_xy=True)
    def local(g): return shapely.transform(g, lambda a: np.column_stack([(q := T.transform(a[:, 0], a[:, 1]))[0] - E0, N0 - q[1]]))
    cover = survey(surv, "cover"); lots = [g for g, p in cover if p["artzh"] == "Parkplatz"]; H = [g for g, p in cover if "ebäude" in p["artzh"]]; HT = STRtree(H); LT = STRtree(lots)
    osm = [(local(shapely.from_wkb(r["geometry"])), dict(r["source_tags"] or [])) for r in pq.read_table(f"{over}/infrastructure.parquet", columns=["geometry", "class", "source_tags"]).to_pylist() if r["class"] == "parking"]
    osm = [(g, t) for g, t in osm if g.geom_type == "Polygon" and g.intersects(box(60))]; more = [(g, t) for g, t in osm if sum(lots[i].intersection(g).area for i in LT.query(g)) < .3 * g.area]
    clear = lambda x, z: not len(HT.query(Point(x, z), predicate="dwithin", distance=1.4)); files = sorted(glob.glob(f"{data}/c_*.bin")); heads, old = {}, []
    for p in files:
        b = gzip.decompress(open(p, "rb").read()); n = int.from_bytes(b[:4], "little"); heads[p] = [json.loads(b[4:4 + n]), b[4 + n:]]; old += [(x / 100, z / 100, a) for x, z, a in heads[p][0]["props"].get("car", [])]
    place = lambda x, z, a: (round(x * 20), round(z * 20)); have = {place(*c): c for c in old}; got = set(); rnd = random.Random(8610)
    def known(g, how):                                                         # cars of today on the places of this area
        for p in polys(g):
            for q in bays(p, how):
                i, k = place(*q)[:2]; c = next((have[j] for a in (0, -1, 1) for b in (0, -1, 1) if (j := (i + a, k + b)) in have and j not in got), None)
                if c and abs(math.sin((c[2] - q[2]) / 1000)) < .05: got.add(place(*c)); yield c
    cars = [c for g in lots for c in known(g, None)]; first = len(cars)
    for g, t in more:
        how = way(g, t); most = int(t["capacity"]) if t.get("capacity", "").isdigit() else 10**9
        if how is None or how == ("along" if width(g) < 3.8 else "across"): cars += list(known(g, how))[:most]
        elif how != "none": cars += fill([(g, t)], clear, lambda x, z: rnd.random(), inside)
    print("today", len(old), "kept on surveyed car parks", first, "others", len(cars) - first, "not found again", len(old) - len(got))
    graph = json.load(open(f"{data}/world.json"))["graph"]["e"]; cars = tidy(cars, lanes(graph), H, [g for g, t in osm if t.get("parking") == "multi-storey"])
    for h, _ in heads.values(): h["props"].pop("car", None)
    for x, z, a in cars: heads[f"{data}/c_{int((x - X0) // CHUNK)}_{int((z - Z0) // CHUNK)}.bin"][0]["props"].setdefault("car", []).append([int(round(x * 100)), int(round(z * 100)), a])
    for p, (h, blob) in heads.items():
        head = json.dumps(h, separators=(",", ":"), ensure_ascii=False).encode(); head += b" " * (-len(head) % 4)
        with open(p, "wb") as f: f.write(gzip.compress(len(head).to_bytes(4, "little") + head + blob, 9, mtime=0))
if __name__ == "__main__": main(*sys.argv[1:4])
