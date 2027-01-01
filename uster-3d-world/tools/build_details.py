"""Small things on roofs and streets, written as details.bin: chimneys, solar panels, gutters, traffic signs, lines, parking bays, islands with kerbs, cabinets, garden plants, direction signs and poster boards.
Runs after build_levels.py and leaves its other files alone. README.md says which of them are real and which are a guess.
usage: build_details.py DETAILS_DIR SURVEY_DIR OVERTURE_DIR SWISSTOPO_DIR DATA_DIR"""
import sys, os, json, math, random, collections
import numpy as np, shapely
from shapely.geometry import Point, LineString, Polygon
from shapely.ops import unary_union
from shapely import STRtree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import frame as F, parking, roof_details
from frame import X0, Z0, CHUNK, NI, NJ, inside

SRC, SURV, OVER, TOPO, OUT = sys.argv[1:6]
W = json.load(open(f"{OUT}/world.json")); rnd = random.Random(8610); note = collections.Counter()
C = {(i, j): F.unpack(f"{OUT}/c_{i}_{j}.bin") for i in range(NI) for j in range(NJ)}; LEV = F.unpack(f"{OUT}/levels.bin")
rows = {k: collections.defaultdict(list) for k in ("roof", "panel", "edge", "line", "tooth", "bush", "bed")}; props = collections.defaultdict(lambda: collections.defaultdict(list)); isles = collections.defaultdict(list)
piece = lambda x, z: (min(max(int((x - X0) // CHUNK), 0), NI - 1), min(max(int((z - Z0) // CHUNK), 0), NJ - 1))
cm = lambda v: int(round(float(v) * 100)); mrad = lambda a: int(round(math.atan2(math.sin(a), math.cos(a)) * 1000))
put80 = lambda v: int(round(float(v) * 80))
def put(k, x, z, *v, at=None):                                # places in 1/80 m around the middle of a piece, as for buildings; everything else in centimetres and thousandths
    i, j = at or piece(x, z); rows[k][i, j].append((put80(x - X0 - (i + .5) * CHUNK), put80(z - Z0 - (j + .5) * CHUNK), *v))
def prop(k, x, z, a, *v): props[piece(x, z)][k].append([cm(x), cm(z), mrad(a), *v]); note[k] += 1

# ---------------------------------------------------------------- what is there already
import pyarrow.parquet as pq; from pyproj import Transformer
TR = Transformer.from_crs(4326, 2056, always_xy=True)
def local(b): return shapely.transform(shapely.from_wkb(b), lambda a: np.column_stack([(q := TR.transform(a[:, 0], a[:, 1]))[0] - F.E0, F.N0 - q[1]]))
infra = [(r["class"], local(r["geometry"]), dict(r["source_tags"] or [])) for r in pq.read_table(f"{OVER}/infrastructure.parquet", columns=["geometry", "class", "source_tags"]).to_pylist()]
cover = F.survey(SURV, "cover"); kind = lambda *k: [q for g, p in cover if p["artzh"] in k for q in F.polys(g)]
roads = kind("Strasse, Weg"); road = unary_union([g.buffer(.02) for g in roads]); shapely.prepare(road); isle = kind("Verkehrsinsel befestigt", "Verkehrsinsel humusiert"); IT = STRtree(isle)
houses = [Polygon(np.array(b["p"][0]).reshape(-1, 2) / 100).buffer(0) for c in C.values() for b in c["b"] if b["p"]]; HT = STRtree(houses)
doors = [(x / 100, z / 100) for c in C.values() for x, z, *_ in c["doors"]]; trees = np.concatenate([c["trees"].reshape(-1, 4) for c in C.values()]) / 100.
G = W["graph"]; E = [(LineString(np.array(e[4]).reshape(-1, 2) / 10), e) for e in G["e"]]; ET = STRtree([l for l, _ in E]); deg = collections.Counter(n for _, e in E for n in e[:2]); lanes = parking.lanes(G["e"]); cars = [parking.body(x / 100, z / 100, a) for c in C.values() for x, z, a in c["props"].get("car", [])]
zebras = [(x / 100, z / 100, a / 1000, w / 100) for c in C.values() for x, z, a, w in c["props"].get("zebra", [])]
ROOM = dict(bench=1.2, bikes=1.7, bus=2.6, bollard=.4, lamp=.4, post=.6, hydrant=.45, bin=.5, fountain=1.2, plate=.4)      # radius that has to stay free around the furniture of today
block = [h.buffer(.3) for h in houses] + [l[2].buffer(1.3) for l in lanes] + [Point(d).buffer(1.4) for d in doors] + [Point(x, z).buffer(.5) for x, z, *_ in trees] + [b.buffer(.3) for b in cars] + [Point(o[0] / 100, o[1] / 100).buffer(r) for c in C.values() for k, r in ROOM.items() for o in c["props"].get(k, [])]
block += [Polygon(p).buffer(.15) for c in C.values() for q in c["gw"] if len(p := np.array(q[1:]).reshape(-1, 3)[:, :2] / 100) > 2] + [g for g in kind(*F.WATER)] + [LineString(np.array(r).reshape(-1, 3)[:, :2] / 10).buffer(2.3) for r in W["rails"]] + [shapely.box(X0 + b % (NI * 4) * 128 + h % 32 * 4, Z0 + b // (NI * 4) * 128 + h // 32 * 4, X0 + b % (NI * 4) * 128 + h % 32 * 4 + 4, Z0 + b // (NI * 4) * 128 + h // 32 * 4 + 4).buffer(.4) for b, holes, *_ in LEV["blocks"] for h in holes]
BT = STRtree(block); taken = []                               # taken: what this script has placed
def free(x, z, r=.12):
    p = Point(x, z); return inside(x, z, 8) and not len(BT.query(p, predicate="dwithin", distance=r)) and all((x - a) ** 2 + (z - b) ** 2 > (r + c) ** 2 for a, b, c in taken)
def take(x, z, r): taken.append((x, z, r))

GRID, _ = F.heights(OUT)
def steep(x, z, a=0, l=2., w=2., most=.12):                   # does the ground rise by more than this share across a field l x w?
    c, s = math.cos(a), math.sin(a); h = [GRID[min(max(int((z + s * u + c * v - Z0) / 2 + .5), 0), GRID.shape[0] - 1), min(max(int((x + c * u - s * v - X0) / 2 + .5), 0), GRID.shape[1] - 1)] for u in (-l / 2, 0, l / 2) for v in (-w / 2, 0, w / 2)]; return max(h) - min(h) > most * math.hypot(l, w) + .12

# ---------------------------------------------------------------- roofs
S, R, KW = roof_details.measure(SRC, OUT, TOPO)
for x, z, y, a, l, w, h, i, j, k, flat, light, n in S: put("roof", x, z, cm(y), mrad(a), max(cm(l), 20), max(cm(w), 20), cm(h), int(light), at=(i, j))      # a pipe or an aerial is drawn 20 cm wide
RT = np.concatenate([c["rt"].reshape(-1, 3, 3) / 80. + [X0 + (i + .5) * CHUNK, 0, Z0 + (j + .5) * CHUNK] for (i, j), c in C.items()]); RN = np.cross(RT[:, 1] - RT[:, 0], RT[:, 2] - RT[:, 0]); _k = np.abs(RN[:, 1]) > 1e-3; RT, RN = RT[_k], RN[_k] / RN[_k][:, 1:2]; RS = STRtree(shapely.polygons(RT[:, :, [0, 2]]))
def top(P):                                                   # the highest roof of the game at some places, -99 where there is none
    q, t = RS.query(shapely.points(P), predicate="intersects"); h = np.full(len(P), -99.); np.maximum.at(h, q, RT[t, 0, 1] - RN[t, 0] * (P[q, 0] - RT[t, 0, 0]) - RN[t, 2] * (P[q, 1] - RT[t, 0, 2])); return h
def seat(x, z, y, a, l, w, p, q):                             # puts a panel on that roof; a bit smaller if a corner hangs over the edge, None if a higher roof covers it
    c, s = math.cos(a), math.sin(a)
    for k in (1, .85, .7):
        o = np.array([(c * u * l * k - s * v * w * k, s * u * l * k + c * v * w * k) for u in (-.45, 0, .45) for v in (-.45, 0, .45)]); d = top(o + [x, z]) - (y + o @ [p, q])
        if d.max() > .6: return None
        if d.min() > -.9: return x, z, y + max(0, d.max()), a, l * k, w * k, p, q
seats = {k: [v for o in L if (v := seat(*o))] for k, L in R.items()}; note["panels left out"] = sum(map(len, R.values())) - sum(map(len, seats.values())); R = {k: L for k, L in seats.items() if L}
for (i, j, k), L in R.items():
    for x, z, y, a, l, w, p, q in L: put("panel", x, z, cm(y), mrad(a), cm(l), cm(w), int(p * 1000), int(q * 1000), at=(i, j))
def eaves(i, j):                                              # edges of the roofs that carry a gutter (they slope down to it) or a metal rim (flat roofs)
    c = C[i, j]; t = c["rt"].reshape(-1, 3, 3) / 80.; n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]); up = np.abs(n[:, 1]) > 1e-3; t, n = t[up], n[up]; n = n / n[:, 1:2]
    if not len(t): return
    T = shapely.polygons(t[:, :, [0, 2]]); tree = STRtree(T)
    for a, b in ((0, 1), (1, 2), (2, 0)):
        p, q, o = t[:, a], t[:, b], t[:, 3 - a - b]; d = q - p; L = np.hypot(d[:, 0], d[:, 2]); ok = (L > .7) & (np.abs(d[:, 1]) < .04 * L); e = np.c_[-d[:, 2], d[:, 0]] / np.maximum(L, 1e-6)[:, None]; m = (p + q) / 2; s = np.sign(((o - m)[:, [0, 2]] * e).sum(1)); e *= -s[:, None]      # e points away from the roof
        fall = -(-n[:, 0] * e[:, 0] - n[:, 2] * e[:, 1]); steep = fall > .08; ok &= steep | (np.abs(fall) < .03) & (np.hypot(n[:, 0], n[:, 2]) < .05); ix = np.nonzero(ok)[0]; bad = np.zeros(len(t), bool)
        for f in (.15, .5, .85):
            x = p[ix][:, [0, 2]] + d[ix][:, [0, 2]] * f + e[ix] * .06; h = tree.query(shapely.points(x), predicate="intersects"); y = t[h[1], 0, 1] - n[h[1], 0] * (x[h[0], 0] - t[h[1], 0, 0]) - n[h[1], 2] * (x[h[0], 1] - t[h[1], 0, 2]); hit = np.abs(y - m[ix][h[0], 1]) < 1.; bad[ix[h[0][hit]]] = True
        for k in ix[~bad[ix]]: rows["edge"][i, j].append((put80(m[k, 0]), put80(m[k, 2]), cm(m[k, 1]), mrad(math.atan2(e[k, 1], e[k, 0])), cm(L[k]), int(steep[k])))      # rt is already seen from the middle of the piece
for q in C: eaves(*q)

# ---------------------------------------------------------------- traffic signs
TILES = ["yield", "stop", "priority-road", "pedestrians-crossing", "no-parking", "roundabout", "keep-right", "shared-path-pedestrians-and-bicycles", "parking", "zone-30", "maximum-speed-limit-30", "maximum-speed-limit-50", "maximum-speed-limit-60", "maximum-speed-limit-80", "maximum-speed-limit-100", "no-entry", "no-left-turn", "no-overtaking", "dead-end", "other-danger", "road-closed-to-vehicles", "no-heavy-goods-vehicles", "railroad-crossing-with-barriers", "traffic-signals", "children"]      # pictures in js/signs.js, same order
signs = []                                                    # [x, z, direction it faces, tile, source]
def spot(l, s, way):                                          # a place on a street and the direction of travel there, way: 1 along the line, -1 against it
    s = min(max(s, 0), l.length); a, b = l.interpolate(max(s - 1, 0)), l.interpolate(min(s + 1, l.length)); d = np.array([b.x - a.x, b.y - a.y]) * way; p = l.interpolate(s); return np.array([p.x, p.y]), d / (np.hypot(*d) or 1)
def stand(l, s, way, tile, src, shifts=(0, 1, -1, 2, -2, 3, -3, 4.5, -4.5, 6, 8)):      # at the right edge of the road, looking at the drivers who come. shifts: metres back from the place, until there is room
    for m in shifts:
        p, d = spot(l, s - m * way, way); r = np.array([-d[1], d[0]]); out = next((t for t in np.arange(1.2, 13, .2) if not road.contains(Point(p + r * t))), None)
        if out is None: continue
        for more in (.5, .8, 1.2):
            q = p + r * (out + more); a = math.atan2(-d[1], -d[0]); old = next((o for o in signs if o[3] == tile and math.hypot(o[0] - q[0], o[1] - q[1]) < 16 and math.cos(o[2] - a) > .4), None)
            if old: old[4] |= src; note["sign known twice"] += 1; return old
            if free(*q): signs.append([*q, a, tile, src]); take(*q, .3); return signs[-1]
    note["sign without room"] += 1
OSM, MAP, RULE = 1, 2, 4                                      # sources: OpenStreetMap, Mapillary, rule
def ahead(l, e, s):                                           # which way is the next junction?
    a, b = (s if deg[e[0]] > 2 else 1e9), (l.length - s if deg[e[1]] > 2 else 1e9); return -1 if a < b else 1
yields = []
for c, g, t in infra:
    if c in ("give_way", "stop") and g.geom_type == "Point" and inside(g.x, g.y, 12):
        k = int(ET.nearest(g)); l, e = E[k]
        if l.distance(g) > 4: note["junction off the network"] += 1; continue
        s = l.project(g); w = ahead(l, e, s); yields.append((l, s, w, c == "stop")); stand(l, s, w, int(c == "stop"), OSM)
seen = json.load(open(f"{SRC}/signs.json"))
for _, k, x, z, a, _ in seen:                                 # seen in street images: the direction it is seen from only helps to find the street
    v = k.split("--"); name = v[1] if len(v) > 2 else ""; tile = TILES.index(name) if name in TILES and v[0] in ("regulatory", "information", "warning") else -1
    if tile < 0 or a is None or not inside(x, z, 12): continue
    p = Point(x, z); t = math.radians(a); f = np.array([math.sin(t), -math.cos(t)]); best = None
    for q in ET.query(p, predicate="dwithin", distance=16):
        l, e = E[q]; s = l.project(p)
        for w in (1, -1):
            m, d = spot(l, s, w); off = float(np.dot(np.array([x, z]) - m, [-d[1], d[0]])); score = -float(np.dot(f, d)) * 6 - abs(off) * .35 + (1.5 if (off > 0) != (tile == 6) else 0)
            if best is None or score > best[0]: best = (score, l, s, w)
    if best is None or best[0] < 0: note["sign without street"] += 1; continue
    if tile == 6:                                             # keep right: on the nose of an island
        q = min((isle[i] for i in IT.query(p, predicate="dwithin", distance=6)), key=lambda g: g.distance(p), default=None)
        if q is None: note["sign without island"] += 1; continue
        c = shapely.shortest_line(q.buffer(-.35) if not q.buffer(-.35).is_empty else q.representative_point(), p).coords[0]; _, d = spot(best[1], best[2], best[3])
        if free(*c) and not any(o[3] == 6 and math.hypot(o[0] - c[0], o[1] - c[1]) < 5 for o in signs): signs.append([*c, math.atan2(-d[1], -d[0]), 6, MAP]); take(*c, .3)
        continue
    stand(best[1], best[2], best[3], tile, MAP)
main = {i for i, (l, e) in enumerate(E) if l.length > 1}; cls = {}; seg = [(local(r["geometry"]), r["class"], max([s["max_speed"]["value"] for s in r["speed_limits"] or [] if s["max_speed"]] or [0])) for r in pq.read_table(f"{OVER}/segment.parquet", columns=["geometry", "subtype", "class", "speed_limits"]).to_pylist() if r["subtype"] == "road" and r["class"] in ("secondary", "tertiary", "residential", "living_street", "unclassified", "service", "trunk", "motorway")]; ST = STRtree([s[0] for s in seg])
for i, (l, e) in enumerate(E): m = l.interpolate(.5, normalized=True); near = [k for k in ST.query(m, predicate="dwithin", distance=3)]; k = min(near, key=lambda k: seg[k][0].distance(m), default=None); cls[i] = (seg[k][1], seg[k][2]) if k is not None else ("", 0)
for x, z, a, w in zebras:                                     # a rule: at crossings of the main streets, where no image shows one
    k = int(ET.nearest(Point(x, z)))
    if cls[k][0] in ("secondary", "tertiary"):
        for d in (1, -1): stand(E[k][0], E[k][0].project(Point(x, z)) - 2.6 * d, d, 3, RULE, (0, .6, 1.2, 2, 3))
at = collections.defaultdict(list)
for i, (l, e) in enumerate(E): at[e[0]].append((i, 1)); at[e[1]].append((i, -1))
for n, L in at.items():                                       # where the speed limit changes
    v = {cls[i][1] for i, _ in L}
    for i, w in L:
        me, l = cls[i][1], E[i][0]
        if l.length < 14 or not any(o > me > 0 for o in v) or me not in (30, 50) or cls[i][0] == "service": continue
        stand(l, 7 if w > 0 else l.length - 7, w, 9 if me == 30 else 11, OSM, (0, -1, -2, -3.5, -5, 2))
for x, z, a, t, src in signs: prop("sign", x, z, a, t); note["sign from " + "+".join(n for b, n in ((1, "OpenStreetMap"), (2, "images"), (4, "rule")) if src & b)] += 1

# ---------------------------------------------------------------- lines: give way, stop, parking bays
for l, s, w, halt in yields:
    p, d = spot(l, s, w); r = np.array([-d[1], d[0]]); out = next((t for t in np.arange(1.2, 7, .1) if not road.contains(Point(p + r * t))), 2.6) - .25; a = math.atan2(-d[1], -d[0])
    if halt: put("line", *(p + r * out / 2), mrad(a), 50, cm(out)); note["stop line"] += 1
    else:
        n = max(3, int(out / .75))
        for k in range(n): put("tooth", *(p + r * (k + .5) * out / n), mrad(a))
        note["give-way line"] += 1
lots = [g for g, p in cover if p["artzh"] == "Parkplatz"]; LT = STRtree(lots); osm = [(g, t) for c, g, t in infra if c == "parking" and g.geom_type == "Polygon" and g.intersects(F.box(60))]
way = unary_union([l[2].buffer(1.) for l in lanes]); shapely.prepare(way); had = set(); HP = shapely.prepared.prep(unary_union(houses)); nb = 0
for g, t in [(g, None) for g in lots] + [(g, t) for g, t in osm if sum(lots[i].intersection(g).area for i in LT.query(g)) < .3 * g.area]:
    how = parking.way(g, t) if t else None
    if how == "none": continue
    for p in F.polys(g):
        if p.area < 11 or not inside(p.centroid.x, p.centroid.y, 20): continue
        big = p.buffer(.3); along = how == "along" or how is None and parking.frame_of(p)[4] < 3.8
        for x, z, a in parking.bays(p, how):
            if not p.contains(Point(x, z)) or len(HT.query(Point(x, z), predicate="dwithin", distance=1.4)) or any(m.contains(Point(x, z)) for m in parking.MOTORBIKES) or steep(x, z, a / 1000, 5, 3): continue
            nb += 1; a /= 1000; u = np.array([math.cos(a), math.sin(a)]); v = np.array([-u[1], u[0]]); half, deep = (2.9, 2.) if along else (1.275, 4.8)      # the car points along u
            for s in (-1, 1):
                q = np.array([x, z]) + (u if along else v) * s * half; e = v if along else u; key = (round(q[0] / .7), round(q[1] / .7))
                if any((key[0] + i, key[1] + j) in had for i in (-1, 0, 1) for j in (-1, 0, 1)): continue
                L = LineString([q - e * deep / 2, q + e * deep / 2])
                if not big.contains(L) or way.intersects(L) or HP.intersects(L): continue
                had.add(key); put("line", *q, mrad(math.atan2(e[1], e[0])), cm(deep), 10)
note["bays"] = nb; note["bay lines"] = len(had)

# ---------------------------------------------------------------- islands with a kerb
ways = unary_union([l[2].buffer(.95) for l in lanes]); shapely.prepare(ways)
gap = unary_union([Polygon([(x + math.cos(a) * s * 2.1 - math.sin(a) * t * (w / 2 + 1), z + math.sin(a) * s * 2.1 + math.cos(a) * t * (w / 2 + 1)) for s, t in ((1, 1), (1, -1), (-1, -1), (-1, 1))]) for x, z, a, w in zebras])
for g in kind("Verkehrsinsel befestigt"):
    if not inside(*g.representative_point().coords[0], 10) or g.area > 500: continue
    rest = g.difference(ways)
    if rest.area < .55 * g.area: note["island flat, a lane crosses it"] += 1; continue
    if rest.area < g.area - .01: note["island partly flat"] += 1
    for q in F.polys(rest.difference(gap).buffer(-.12).buffer(.12).simplify(.03)):
        if q.area < .8 or q.buffer(-.22).is_empty or len(HT.query(q, predicate="intersects")): note["island too small"] += 1; continue
        isles[piece(*q.representative_point().coords[0])].append([[cm(v) for c in r.coords[:-1] for v in c[:2]] for r in (q.exterior, *q.interiors)]); note["island"] += 1

# ---------------------------------------------------------------- cabinets, containers, machines, poles
def face(x, z): p = Point(x, z); l = E[int(ET.nearest(p))][0]; q = l.interpolate(l.project(p)); return math.atan2(q.y - z, q.x - x)      # its front looks at the street
def settle(k, x, z, r, a=None):
    for d in (0, .4, .8, 1.3, 1.9, 2.6):
        for t in range(1 if d == 0 else 10):
            q = (x + d * math.cos(t * .628), z + d * math.sin(t * .628))
            if free(*q, r) and not road.contains(Point(q)): take(*q, r); prop(k, *q, face(*q) if a is None else a); return True
    note[k + " without room"] += 1
VEND = dict(excrement_bags="dogbag", parking_tickets="ticket", public_transport_tickets="ticket")
for c, g, t in infra:
    p = g.representative_point()
    if not inside(p.x, p.y, 12): continue
    k, r = dict(street_cabinet=("cabinet", .55), recycling=("glass", 1.9), charging_station=("charger", .35), power_pole=("pole", .2), vending_machine=(VEND.get(t.get("vending", ""), "vending"), .4)).get(c, (None, 0))
    if k: settle(k, p.x, p.y, r)
for _, k, x, z, *_ in seen:                                   # cabinets that only the images know
    if k == "object--junction-box" and inside(x, z, 12) and not any(math.hypot(x - o[0] / 100, z - o[1] / 100) < 6 for q in props.values() for o in q["cabinet"]): settle("cabinet", x, z, .55)

# ---------------------------------------------------------------- gardens: real places, invented plants
green = kind("Hausumschwung humusiert"); GT = STRtree(green); shrubs = []
for g in green:
    if g.area < 25: continue
    ring = g.buffer(-.9); room = min(9, int(g.area / 45) + 1); n = 0
    for p in F.polys(ring):
        for s in np.arange(rnd.uniform(1, 5), p.exterior.length, 4.2):
            if n >= room: break
            q = p.exterior.interpolate(s + rnd.uniform(-1.2, 1.2)); r = rnd.uniform(.38, .95)
            if rnd.random() < .5 and free(q.x, q.y, r + .1): put("bush", q.x, q.y, cm(r), cm(r * rnd.uniform(.8, 1.35)), 0 if r > .55 else rnd.randint(0, 5)); n += 1; note["shrubs"] += 1; shrubs.append(Point(q.x, q.y).buffer(r))
ST = STRtree(shrubs)
for h in houses:                                              # flower beds: two to five metres along a wall that faces a garden
    if h.area < 40 or rnd.random() < .6: continue
    p = np.array(h.exterior.coords); L = np.hypot(*np.diff(p, axis=0).T); W_ = [i for i in range(len(L)) if L[i] > 4]; rnd.shuffle(W_); side = 1 if h.exterior.is_ccw else -1; done = 0
    for i in W_:
        if done == 2: break
        d = (p[i + 1] - p[i]) / L[i]; o = np.array([d[1], -d[0]]) * side; n = rnd.randint(2, 5); s0 = rnd.uniform(.8, max(.8, L[i] - n - .8)); c = rnd.randint(0, 5); k = 0
        for m in range(n):
            q = p[i] + d * (s0 + m + .5) + o * .78; b = Polygon([q + d * u * .55 + o * v * .42 for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
            if s0 + m + 1 > L[i] - .4 or not any(green[t].contains(b) for t in GT.query(b, predicate="intersects")) or not free(q[0], q[1], .42) or len(ST.query(b, predicate="intersects")) or steep(q[0], q[1]): continue
            put("bed", q[0], q[1], mrad(math.atan2(d[1], d[0])), c if rnd.random() < .7 else rnd.randint(0, 5)); k += 1; note["metres of flower beds"] += 1
        done += k > 0

# ---------------------------------------------------------------- direction signs and poster boards, read by eye in street images: tools/street_signs.json
SEEN = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "street_signs.json"))); ways = []; boards = collections.defaultdict(list)
def near(x, z, az, half, r):                                  # the free place closest to (x, z) for something 2 x half wide, and where it looks. az: direction in which the image looks at it
    t = math.radians(az); a = math.atan2(math.cos(t), -math.sin(t))
    for d in np.arange(0, 7.1, .4):
        for n in range(max(1, int(d * 9))):
            w = 2 * math.pi * n / max(1, int(d * 9)); u, v = x + d * math.cos(w), z + d * math.sin(w); side = [(u - k * math.sin(a), v + k * math.cos(a)) for k in np.linspace(-half, half, max(1, int(half / .25) * 2 + 1))]
            if all(free(*q, r) and not road.contains(Point(q)) for q in side): return u, v, a, side
for x, z, az, img, by, plates in SEEN["signs"]:
    q = near(x, z, az, .0, .2)
    if q is None: note["direction sign without room"] += 1; continue
    ways.append([cm(q[0]), cm(q[1]), mrad(q[2]), plates]); take(q[0], q[1], .3); note["direction signs"] += 1
for x, z, az, k, img, by in SEEN["boards"]:
    half = 1.35 if k == "L" else .45; q = near(x, z, az, half, .15)
    if q is None: note["poster board without room"] += 1; continue
    i = len(boards[k]); boards[k].append(0); prop("board" if k == "P" else "wide", *q[:3], i * 7 % 10 if k == "P" else 10 + i * 3 % 5)      # numbers of the posters in tools/posters.py
    for o in q[3]: take(*o, .25)

# ---------------------------------------------------------------- write
arrays, first = {}, {}; keys = [(i, j) for j in range(NJ) for i in range(NI)]
for k, d in rows.items():
    n = len(next(iter(d.values()))[0]); first[k] = [n, 0]; L = []
    for q in keys: L += sorted(d.get(q, [])); first[k].append(len(L))
    a = np.array(L, np.int64); assert np.abs(a).max() < 32768, (k, np.abs(a).max(0)); arrays[k] = a.astype("<i2")
size = F.pack(f"{OUT}/details.bin", dict(first=first, tiles=len(TILES), ways=ways, solar=[[round(KW[k], 1), round(sum(p[4] * p[5] * math.sqrt(1 + p[6] ** 2 + p[7] ** 2) for p in L), 1)] for k, L in R.items()], props={f"{i}_{j}": {k: sorted(v) for k, v in q.items() if v} for (i, j), q in sorted(props.items())}, isles={f"{i}_{j}": v for (i, j), v in sorted(isles.items())}), {k: a.reshape(-1) for k, a in arrays.items()})
for k, v in sorted(note.items()): print(k, v)
print("tiles", collections.Counter(TILES[s[3]] for s in signs).most_common()); print({k: v[-1] for k, v in first.items()}, "details.bin", os.path.getsize(f"{OUT}/details.bin") // 1000, "kB of", size // 1000)
