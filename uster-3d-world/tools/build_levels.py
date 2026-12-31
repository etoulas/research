"""Bridges and underpasses, written as levels.bin: decks, floors, walls and light of the passages, the openings in the ground with matching pieces around them. Adds Dammstrasse to the traffic network in world.json.
Runs after build_world.py and leaves its other files alone. usage: build_levels.py SURVEY_DIR CACHE_DIR DATA_DIR"""
import sys, os, json, gzip, pickle, math, collections
import numpy as np, shapely
from shapely.geometry import Point, LineString, Polygon, MultiPoint
from shapely.ops import unary_union, polygonize
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import frame as F
from frame import X0, X1, Z0, Z1, CHUNK, NI, NJ, pack, unpack
import levels_plan as PLAN
from levels_light import bake

SURV, CACHE, OUT = sys.argv[1:4]
BLOCK, CELL, HOLE = 128, 2, 4                                 # metres: drawn ground blocks, terrain grid, smallest piece of ground that is taken out
cm = lambda v: int(round(float(v) * 100)); JOIN = .17         # up to this much two surfaces count as one
E = 1e-3; snap = lambda x, z: (round(float(x), 3), round(float(z), 3))

# ---------------------------------------------------------------- what is there already
W = json.load(open(f"{OUT}/world.json"))
GRID, T = F.heights(OUT); NX, NZ = T["nx"], T["nz"]; OLD = GRID.copy()
raw = pickle.load(open(f"{CACHE}/dtm.pkl", "rb")); base = float(ndi.gaussian_filter(raw[-Z0 * 2 - 200:-Z0 * 2 + 200, -X0 * 2 - 200:-X0 * 2 + 200], 1.6)[200, 200]); raw = raw - base; top = pickle.load(open(f"{CACHE}/dsm.pkl", "rb")) - base
laser = lambda A, x, z: ndi.map_coordinates(A, [np.atleast_1d(z - Z0) * 2. - .5, np.atleast_1d(x - X0) * 2. - .5], order=1, mode="nearest")
def ground(x, z, A=None):                                     # the same triangles as in the browser
    A = GRID if A is None else A; fx, fz = min(max((x - X0) / CELL, 0), NX - 1.001), min(max((z - Z0) / CELL, 0), NZ - 1.001); i, j = int(fx), int(fz); u, v = fx - i, fz - j; a, b, e, f = A[j, i], A[j, i + 1], A[j + 1, i], A[j + 1, i + 1]
    return a + (b - a) * u + (e - a) * v if u + v <= 1 else f + (e - f) * (1 - u) + (b - f) * (1 - v)
objects = F.survey(SURV, "objects_f"); lines = [g for g, p in F.survey(SURV, "objects_l") if p["art"] == "wichtige Treppe"]; tunnels = [q for g, p in objects if p["artzh"].startswith("Tunnel") for q in F.polys(g)]
steps = [LineString([c[i][:2], c[i + 1][:2]]) for g in lines for l in getattr(g, "geoms", [g]) for c in [l.coords] for i in range(len(c) - 1)]
plats = [(Polygon(np.array(p).reshape(-1, 2) / 10).buffer(0), h / 100) for p, h, r in W["platforms"]]
def plat_y(k):                                                # as railway() in js/town.js
    q = sorted(ground(a / 10, b / 10) for a, b in np.array(W["platforms"][k][0]).reshape(-1, 2)[:-1]); return q[len(q) >> 1]
chunks = {}
def chunk(i, j):
    if (i, j) not in chunks: chunks[i, j] = unpack(f"{OUT}/c_{i}_{j}.bin")
    return chunks[i, j]
key = lambda x, z: (int((x - X0) // CHUNK), int((z - Z0) // CHUNK))
extra = collections.defaultdict(lambda: dict(quads=[], rails=[], gw={}, cut={}))      # what the map pieces draw with their garden walls

class Mesh:                                                   # triangles with everything the browser needs; corners that are the same in all of it are shared
    def __init__(s): s.v = {}; s.p = []; s.n = []; s.c = []; s.uv = []; s.mid = []; s.i = []; s.small = []; s.fine = False; s.move = {}      # small: numbers of the triangles that Fallback leaves out; move: metres by which corners go up after the light is calculated
    def tri(s, P, n, col, pat=0, uv=None):
        a, b, c = [np.array(q, float) for q in P]; m = np.cross(b - a, c - a); l = np.linalg.norm(m)
        if l < 1e-7: return
        if m @ np.array(n) < 0: P = [P[0], P[2], P[1]]; uv = uv and [uv[0], uv[2], uv[1]]; m = -m
        m = m / l; mid = (a + b + c) / 3
        for k, q in enumerate(P):
            t = uv[k] if uv else (0, 0); id_ = (*[round(float(v), 3) for v in q], *[round(float(v), 1) for v in m], *col, pat, round(float(t[0]), 2), round(float(t[1]), 2)); i = s.v.get(id_)
            if i is None: i = s.v[id_] = len(s.p); s.p.append((id_[0], float(q[1]), id_[2])); s.n.append(m); s.c.append((*col, pat)); s.uv.append(t); s.mid.append(mid)
            s.i.append(i)
        if s.fine: s.small.append(len(s.i) // 3 - 1)
    def quad(s, a, b, c, d, n, col, pat=0, uv=None): s.tri([a, b, c], n, col, pat, uv and [uv[0], uv[1], uv[2]]); s.tri([a, c, d], n, col, pat, uv and [uv[0], uv[2], uv[3]])
class Solid:                                                  # triangles for the physics; n: where their front looks
    def __init__(s): s.v = {}; s.i = []; s.k = []
    def tri(s, a, b, c, n, kind=0):
        m = np.cross(np.subtract(b, a), np.subtract(c, a))
        if np.linalg.norm(m) < 1e-6: return
        for q in (a, b, c) if m @ np.array(n) > 0 else (a, c, b): s.i.append(s.v.setdefault(tuple(round(float(v), 3) for v in q), len(s.v)))
        s.k.append(kind)
    def quad(s, a, b, c, d, n): s.tri(a, b, c, n); s.tri(a, c, d, n)

def along(L, x, z):                                           # nearest place on lines with heights: (distance, height)
    best = (1e9, 0)
    for P in L:
        for a, b in zip(P, P[1:]):
            dx, dz = b[0] - a[0], b[1] - a[1]; t = min(1, max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz or 1))); d = math.hypot(a[0] + dx * t - x, a[1] + dz * t - z)
            if d < best[0] - 1e-9: best = (d, a[2] + (b[2] - a[2]) * t)
    return best
def web(area, step, ang):                                     # lines of a square grid, turned by ang, over an area
    c = area.centroid; C, S = math.cos(ang), math.sin(ang); R = math.hypot(area.bounds[2] - area.bounds[0], area.bounds[3] - area.bounds[1]) / 2 + step; n = int(R / step) + 1; out = []
    for k in range(-n, n + 1):
        o = k * step; out += [LineString([(c.x + C * o - S * -R, c.y + S * o + C * -R), (c.x + C * o - S * R, c.y + S * o + C * R)]), LineString([(c.x + C * -R - S * o, c.y + S * -R + C * o), (c.x + C * R - S * o, c.y + S * R + C * o)])]
    return out
def faces(net): return list(polygonize(unary_union([shapely.set_precision(l, E) for l in net if not l.is_empty])))
def pieces(face): return [list(t.exterior.coords)[:3] for t in shapely.constrained_delaunay_triangles(face).geoms if t.area > 1e-6]
def edges(fs):                                                # every edge with the faces on its two sides
    M = collections.defaultdict(list)
    for k, f in enumerate(fs):
        for r in (f.exterior, *f.interiors):
            c = [snap(*q[:2]) for q in r.coords]
            for a, b in zip(c, c[1:]):
                if a != b: M[min(a, b), max(a, b)].append(k)
    return M
def wall_dir(a, b, inside):                                   # unit normal of an edge that points to this place, or into this face
    n = np.array([-(b[1] - a[1]), b[0] - a[0]]); n = n / np.linalg.norm(n)
    if hasattr(inside, "geom_type"): m = np.add(a, b) / 2; return n if inside.distance(Point(m + n * .002)) < inside.distance(Point(m - n * .002)) else -n
    return n if n @ (np.array(inside) - np.array(a)) > 0 else -n

# ---------------------------------------------------------------- 1. plan of each underpass
class Part:
    def __init__(s, place, d):
        s.place = place; s.d = d; s.kind = d["kind"]; s.open = s.kind in ("ramp", "stairs") and "closed" not in d; s.under = d.get("under", False); s.lift = d.get("raise_", 0)
        s.poly = max((t for t in tunnels if t.distance(Point(d["survey"])) < 1), key=lambda t: t.area).simplify(.04) if "survey" in d else Polygon(d["shape"])
        if "hole" in d: s.poly = s.poly.difference(Polygon(d["hole"]))
        assert s.poly.is_valid and s.poly.geom_type == "Polygon", (place["name"], d)
        s.path = None
    def roof(s, x, z): return min(s.d["ceil"], s.y(x, z) + s.d["head"]) if s.kind == "hall" and s.under else s.d["ceil"] if s.kind == "hall" else s.y(x, z) + s.d["closed"]
    def y(s, x, z): return along(s.path, x, z)[1] + s.lift
def surface(x, z, H):                                         # what someone stands on up there: platform or ground
    for k, (p, h) in enumerate(plats):
        if p.contains(Point(x, z)): return plat_y(k) + h
    return H(x, z)

class Place:
    def __init__(s, d):
        s.d = d; s.name = d["name"]; s.parts = [Part(s, q) for q in d["parts"]]; done = None
        for p in s.parts:                                     # no part covers another one
            if done is not None: p.poly = max(F.polys(p.poly.difference(done)), key=lambda q: q.area)
            done = p.poly if done is None else unary_union([done, p.poly])
        s.low = []
        for q in d.get("low", []):
            g = (Polygon(q["shape"]) if "shape" in q else s.between(q)).buffer(.08, join_style="mitre")      # the edge of the ground is hidden inside the walls
            if "path" in q:                                   # no strip of the upper ground stays between a path and the stairs or the mouth it leads to
                both = unary_union([done, g]); gap = both.buffer(.4, join_style="mitre").buffer(-.4, join_style="mitre").difference(both.buffer(.001)).difference(unary_union([w for w, p in objects if p["artzh"] == "Mauer" and w.distance(g) < 3]))
                for t in F.polys(gap):
                    if t.area > .01 and t.distance(done) < .02 and t.distance(g) < .02: g = max(F.polys(unary_union([g, t.buffer(.02, join_style="mitre")]).buffer(0)), key=lambda q: q.area); print(s.name, "gap closed", [round(v, 1) for v in t.centroid.coords[0]], round(t.area, 2))
            s.low.append(dict(poly=max(F.polys(g.difference(done.buffer(1e-4))), key=lambda t: t.area), path=[q["path"]] if "path" in q else q.get("floor")))
        s.all = unary_union([p.poly for p in s.parts]); s.halls = unary_union([p.poly for p in s.parts if not p.open]); s.pits = unary_union([p.poly for p in s.parts if p.open])
        s.lows = unary_union([q["poly"] for q in s.low]) if s.low else Polygon()
        s.under = unary_union([p.poly for p in s.parts if p.under]).intersection(unary_union([p.buffer(-.02) for p, h in plats])) if any(p.under for p in s.parts) else Polygon()      # only the platform covers these
    def between(s, q):                                        # the space between two surveyed walls
        line = LineString([p[:2] for p in q["path"]]); near = [g for g, p in objects if p["artzh"] == "Mauer" and g.distance(line) < 3]; free = PLAN.strip([p[:2] for p in q["path"]], q["wide"]).difference(unary_union(near).buffer(.01))
        return max(F.polys(free), key=lambda g: g.intersection(line).length).simplify(.03)
places = [Place(d) for d in PLAN.PLACES]

# ---------------------------------------------------------------- 2. the ground around the openings
gx, gz = np.meshgrid(np.arange(NX) * CELL + X0, np.arange(NZ) * CELL + Z0)
for P in places:
    dug = unary_union([P.pits, P.lows]); area = dug.buffer(26); x0, z0, x1, z1 = area.bounds; I = slice(int((x0 - X0) // 2), int((x1 - X0) // 2) + 2), slice(int((z0 - Z0) // 2), int((z1 - Z0) // 2) + 2)
    gX, gZ = gx[I[1], I[0]], gz[I[1], I[0]]; pts = shapely.points(gX, gZ)
    # heights of the ground in front of the mouths
    for q in P.low:
        ring = q["poly"].exterior; cliff = []
        for a, b in zip(ring.coords, ring.coords[1:]):
            m = np.add(a, b) / 2; n = -wall_dir(a, b, q["poly"]); out_ = m + n * 2.6
            inside = q["path"] and along(q["path"], *m)[1] or float(laser(raw, *(m - n * 1.6))[0])
            if q["path"] or P.all.distance(Point(m)) < .3 or abs(float(laser(raw, *out_)[0]) - inside) > .6: cliff.append(LineString([a, b]))
        q["cliff"] = unary_union(cliff) if cliff else LineString()
        if q["path"]: q["y"] = lambda x, z, L=q["path"]: along(L, x, z)[1]
        else:
            core = next(c for r in (1.7, 1.4, 1, .6) for c in [q["poly"].difference(q["cliff"].buffer(r))] if c.area > q["poly"].area * .15)
            def y(x, z, core=core): p = shapely.ops.nearest_points(core, Point(x, z))[0]; return float(laser(raw, p.x, p.y)[0])
            q["y"] = y
    # the ground above: taken from the terrain grid a little further away, because the grid shows walls as slopes
    steep = unary_union([P.pits.boundary, *[q["cliff"] for q in P.low]]); bad = shapely.distance(steep, pts) < 2.3; bad |= shapely.contains(dug.buffer(.01), pts)
    if "rough" in P.d: rough = shapely.contains(Polygon(P.d["rough"]), pts); GRID[I[1], I[0]][rough] = np.maximum(GRID[I[1], I[0]][rough], np.minimum(laser(raw, gX[rough], gZ[rough]), .02)); bad &= ~rough
    deep = shapely.contains(P.halls.difference(P.under), pts)      # the laser's ground slopes down towards the mouths, but over a passage it can't be lower than the ceiling
    for j, i in np.argwhere(deep & ~bad): bad[j, i] = GRID[I[1], I[0]][j, i] < min((p for p in P.parts if p.kind == "hall"), key=lambda p: p.poly.distance(Point(gX[j, i], gZ[j, i]))).d["ceil"] + .35
    for q in P.low:                                           # the same beside a mouth, on the side of the passage
        m = q["poly"].exterior.intersection(P.halls.buffer(.01))
        if m.is_empty: continue
        c = m.centroid; o = np.array(q["poly"].intersection(Point(c.x, c.y).buffer(3)).centroid.coords[0]) - (c.x, c.y); behind = (gX - c.x) * o[0] + (gZ - c.y) * o[1] < 0
        bad |= (shapely.distance(m, pts) < 7) & behind & (GRID[I[1], I[0]] < min((p for p in P.parts if p.kind == "hall"), key=lambda p: p.poly.distance(c)).d["ceil"] + .35)
    good = ~bad; tree = cKDTree(np.c_[gX[good], gZ[good]]); vals = GRID[I[1], I[0]][good].copy()
    def H(x, z, tree=tree, vals=vals, P=P):
        d, i = tree.query((x, z), k=6); y = float(vals[i[0]]) if d[0] < .01 else float((vals[i] / d ** 4).sum() / (1 / d ** 4).sum())
        p = next((p for p in P.parts if p.kind == "hall" and not p.d.get("under") and p.poly.distance(Point(x, z)) < .01), None); return max(y, p.d["ceil"] + .15) if p else y
    P.H = H
    for j, i in np.argwhere(bad): x, z = gX[j, i], gZ[j, i]; l = next((q for q in P.low if q["poly"].contains(Point(x, z))), None); GRID[I[1], I[0]][j, i] = l["y"](x, z) if l else H(x, z)
GRID = np.round(GRID, 2)

# ---------------------------------------------------------------- 3. floors, stairs, walls, ceilings
for P in places:
    for p in P.parts:
        d = p.d
        if p.kind == "stairs":
            foot = np.array(d["foot"]); c = p.poly.centroid; far = max(p.poly.exterior.coords, key=lambda q: np.hypot(*(np.array(q[:2]) - foot))); dist = lambda l: math.hypot(l.centroid.x - foot[0], l.centroid.y - foot[1])
            own = []
            for l in steps:
                v = np.subtract(l.coords[1], l.coords[0]); m = np.array(l.centroid.coords[0])
                if l.length < 1.2 or not p.poly.buffer(.35).contains(Point(m)): continue
                w = np.array([c.x, c.y]) - foot if np.hypot(*(m - foot)) < 1 else m - foot; w = w / np.hypot(*w)
                if abs(v @ w) / l.length < .62: own.append((dist(l), l))
            own.sort(key=lambda t: t[0]); es = []
            for t, l in own:
                if not es or t - es[-1][0] > .12: es.append((t, l))
            up = np.array(es[-1][1].centroid.coords[0]); w = up - np.array(es[-4][1].centroid.coords[0]); w /= np.hypot(*w); out_ = up + w * 1.1
            p.top = d["top"] if d.get("top") is not None else surface(*out_, P.H); p.floor = d["floor"]; n = len(es); p.rise = (p.top - p.floor) / n; p.steps = es; k0, y0 = d.get("rest", (0, p.floor)); p.up = lambda k, p=p, n=n, k0=k0, y0=y0: p.floor + k * (y0 - p.floor) / k0 if k < k0 else y0 + (k - k0) * (p.top - y0) / (n - k0)      # height after k steps; rest: measured height of the landing after so many steps
            mids = [np.array(l.centroid.coords[0]) for _, l in es]; first = mids[0] - (mids[1] - mids[0]) / 2; last = mids[-1] + (mids[-1] - mids[-2]) / 2
            p.path = [[(*first, p.floor), *[(*m, p.up(k + .5)) for k, m in enumerate(mids)], (*last, p.top)]]
            p.net = []
            for t, l in es:                                    # each edge a little longer, so that it surely cuts the outline
                a, b = np.array(l.coords[0]), np.array(l.coords[1]); u = (b - a) / l.length * .5; p.net.append(LineString([a - u, b + u]).intersection(p.poly.buffer(.002)))
            p.level = lambda x, z, p=p, foot=foot: p.up(sum(1 for t, _ in p.steps if t < math.hypot(x - foot[0], z - foot[1])))
        else:
            p.path = [[(x, z, surface(x, z, P.H) if y is None else y) for x, z, y in L] for L in d["floor"]]; p.net = [l.intersection(p.poly.buffer(.01)) for l in web(P.all, P.d["step"], P.d["angle"])]
    P.faces = [(f, p) for f in faces([p.poly.boundary for p in P.parts] + [l for p in P.parts for l in p.net]) for p in [next((p for p in P.parts if p.poly.buffer(1e-3).contains(f.representative_point())), None)] if p and f.area > 2e-4]

TILE = dict(blue=(118, 158, 186), green=(126, 168, 138), yellow=(206, 182, 112), red=(176, 104, 88), none=(150, 147, 140)); STONE = (146, 143, 136); STEP = (158, 155, 148); SLAB = (124, 121, 115); ROAD = (72, 73, 76); CEIL = (170, 168, 162)      # pat: 0 plain, 1 concrete, 2 tiles, 3 floor slabs, 4 asphalt, 5 picture, 6 lamp, 7 lamp that flickers
grey = lambda c, k: tuple(int(max(0, min(255, v * k))) for v in c)
def fill(P, a, b, lo, hi, n):                                 # closes a gap between two heights at an edge, only to look at; without this the sky shines through
    if max(hi[0] - lo[0], hi[1] - lo[1]) < .004: return 0
    M = P.mesh; hi = [max(v, w) for v, w in zip(hi, lo)]; L = math.dist(a, b); first = len(M.i); M.quad((a[0], lo[0], a[1]), (b[0], lo[1], b[1]), (b[0], hi[1], b[1]), (a[0], hi[0], a[1]), (n[0], 0, n[1]), STEP, 1, [(0, 0), (L, 0), (L, hi[1] - lo[1]), (0, hi[0] - lo[0])])
    for i in M.i[first:]:
        if M.p[i][1] == (lo[0] if (M.p[i][0], M.p[i][2]) == (a[0], a[1]) else lo[1]): M.move[i] = -.015
    return 1
for P in places:
    P.outline = []; M, S, B = P.mesh, P.floor, P.wall = Mesh(), Solid(), Solid(); P.rims = []; col = TILE[P.d["tile"]]; fs = [f for f, _ in P.faces]; UP = (0, 1, 0); DOWN = (0, -1, 0); P.mouths = []
    for f, p in P.faces:
        c = f.representative_point(); flat = p.level(c.x, c.y) if p.kind == "stairs" else None; look = p.d.get("look"); C, pat = (ROAD, 4) if look == "road" else (STEP, 1) if p.kind == "stairs" else (SLAB, 3)
        for t in pieces(f):
            q = [(x, p.y(x, z) if flat is None else flat, z) for x, z in t]; M.tri(q, UP, C, pat, [(v[0], v[2]) for v in q]); S.tri(*[(x, p.y(x, z), z) for x, z in t], UP, int(not p.open))
            if not p.open: r = [(x, p.roof(x, z), z) for x, z in t]; M.tri(r, DOWN, CEIL, 1, [(v[0], v[2]) for v in r]); B.tri(*r, DOWN)
    # walls
    def side(a, b, n, lo, hi, C, u0=0, tile=False, solid=True, seal=0):      # lo and hi: heights at a and b; one row of tiles, concrete above. They go 1,5 cm below the floor, and behind the ceiling with seal, so that no bright dots shine through the edges
        (la, lb), (ha, hb) = lo, hi
        if max(ha - la, hb - lb) < .004: return
        ha, hb = max(ha, la), max(hb, lb); L = math.hypot(b[0] - a[0], b[1] - a[1]); u = lambda q: q[0] * -n[1] + q[1] * n[0]; at = lambda q, y, k: (q[0], y + (ya if k == 0 else yb), q[1])
        cuts = [0]; h = max(ha - la, hb - lb); edge = 2.1 if tile and h > 2.15 else None; cuts = sorted({0, h, *([1.05, edge] if edge else [h * i / max(1, round(h / 1.2)) for i in range(max(1, round(h / 1.2)))])})
        for y0, y1 in zip(cuts, cuts[1:]):
            A0, A1, B0, B1 = min(la + y0, ha), min(la + y1, ha), min(lb + y0, hb), min(lb + y1, hb); first = len(M.i); t = edge and y1 <= edge + .01
            M.quad((a[0], A0, a[1]), (b[0], B0, b[1]), (b[0], B1, b[1]), (a[0], A1, a[1]), (n[0], 0, n[1]), col if t else C, 2 if t else 1, [(u(a), A0 - la), (u(b), B0 - lb), (u(b), B1 - lb), (u(a), A1 - la)])
            for i in M.i[first:]:
                x, y, z = M.p[i]; low, top = (A0, A1) if (x, z) == (a[0], a[1]) else (B0, B1)
                if y == low and not y0: M.move[i] = -.015
                elif y == top and y1 == cuts[-1] and seal: M.move[i] = seal
        if solid: B.quad((a[0], la, a[1]), (b[0], lb, b[1]), (b[0], hb, b[1]), (a[0], ha, a[1]), (n[0], 0, n[1]))
    for (a, b), who in edges(fs).items():
        m = np.add(a, b) / 2; tiles = P.d["tile"] != "none"
        if len(who) == 2:                                      # inside: steps, and where the ceiling ends or changes
            (f, p), (g, q) = P.faces[who[0]], P.faces[who[1]]; hf, hg = [t.level(*k.representative_point().coords[0]) if t.kind == "stairs" else None for k, t in ((f, p), (g, q))]; at = lambda t, h, e: h if h is not None else t.y(*e)
            fa, fb, ga, gb = at(p, hf, a), at(p, hf, b), at(q, hg, a), at(q, hg, b)
            if fa + fb > ga + gb: f, p, g, q, fa, fb, ga, gb = g, q, f, p, ga, gb, fa, fb      # f is the lower side
            if ga + gb - fa - fb > .006: side(a, b, wall_dir(a, b, f), (fa, fb), (ga, gb), STEP, solid=not (p.kind == "stairs" or q.kind == "stairs"))
            if p.open and q.open: continue
            if p.open or q.open:
                if q.open: f, p, g, q = g, q, f, p              # p: open, q: covered
                n = wall_dir(a, b, f); tops = [surface(*(np.array(e) + n * .05), P.H) if plats and any(pl.buffer(.1).contains(Point(e)) for pl, _ in plats) else P.H(*e) for e in (a, b)]; side(a, b, n, (q.roof(*a), q.roof(*b)), tops, STONE); P.rims.append((a, b, tops, n, "mouth")); P.mouths.append((a, b, q)); continue
            ra, rb, sa, sb = p.roof(*a), p.roof(*b), q.roof(*a), q.roof(*b)
            if abs(ra + rb - sa - sb) > .01:
                if ra + rb > sa + sb: f, ra, rb, sa, sb = g, sa, sb, ra, rb; hi = P.faces[who[0]][0] if f is P.faces[who[1]][0] else P.faces[who[1]][0]
                else: hi = P.faces[who[1]][0] if f is P.faces[who[0]][0] else P.faces[who[0]][0]
                side(a, b, wall_dir(a, b, hi), (ra, rb), (sa, sb), CEIL)
            continue
        f, p = P.faces[who[0]]; n = wall_dir(a, b, f); hf = p.level(*f.representative_point().coords[0]) if p.kind == "stairs" else None; fa, fb = (hf, hf) if hf is not None else (p.y(*a), p.y(*b)); out_ = m - n * .12; low = next((q for q in P.low if q["poly"].buffer(.02).contains(Point(out_))), None)
        if not p.open:
            if low:                                            # the mouth of a passage: a wall above it, facing out
                tops = [max(P.H(*e), p.roof(*e) + .05) for e in (a, b)]; side(a, b, -n, (p.roof(*a), p.roof(*b)), tops, STONE); P.rims.append((a, b, tops, -n, "mouth")); P.mouths.append((a, b, p)); P.outline.append((LineString([a, b]), n, (fa, fb), (fa, fb), True)); continue
            end = "closed" in p.d and min(fa, fb) > p.top - .02
            side(a, b, n, (fa, fb), (p.roof(*a), p.roof(*b)), STONE, tile=tiles and not p.d.get("look") and not end, seal=.015)
            if end: P.door = (a, b, n, p.top)
            if hf is not None: B.quad(*[(e[0], y, e[1]) for e, y in ((a, p.y(*a) - .3), (b, p.y(*b) - .3), (b, p.roof(*b)), (a, p.roof(*a)))], (n[0], 0, n[1]))
            continue
        tops = [low["y"](*e) if low else surface(*(np.array(e) - n * .12), P.H) for e in (a, b)]; ramp = (p.y(*a), p.y(*b)); solid = max(tops[0] - ramp[0], tops[1] - ramp[1]) >= JOIN and (min(tops[0] - ramp[0], tops[1] - ramp[1]) > -.02 or not low)
        P.outline.append((LineString([a, b]), n, (fa, fb), (max(fa, tops[0]), max(fb, tops[1])) if solid else (fa, fb), False))
        if max(tops[0] - ramp[0], tops[1] - ramp[1]) < JOIN: continue
        if solid: side(a, b, n, (fa, fb), tops, STONE)
        if not low and max(tops[0] - ramp[0], tops[1] - ramp[1]) > .25: P.rims.append((a, b, tops, -n, "side"))
    print(f"{P.name}: {len(fs)} faces, {len(M.i) // 3} triangles, {len(M.p)} corners;", "; ".join(f"stairs {len(p.steps)} steps of {p.rise * 100:.1f} cm to {p.top:.2f}" for p in P.parts if p.kind == "stairs"))

# ---------------------------------------------------------------- 4. pieces of ground that fit around the openings
ga = {(i, j): [(k, Polygon(np.array(q[1:]).reshape(-1, 3)[:, :2] / 100).buffer(0), q) for k, q in enumerate(chunk(i, j)["gw"])] for i, j in {key(x, z) for P in places for x, z in ((P.all.bounds[0], P.all.bounds[1]), (P.all.bounds[2], P.all.bounds[3]), (P.all.bounds[0], P.all.bounds[3]), (P.all.bounds[2], P.all.bounds[1]))}}
gwalls = [g for l in ga.values() for _, g, _ in l]; gtops = [np.array(q[1:]).reshape(-1, 3) / 100 for l in ga.values() for _, _, q in l]; gtree = shapely.STRtree(gwalls)
class Bit:                                                    # drawn ground of one block
    def __init__(s): s.v = {}; s.p = []; s.n = []; s.w = []; s.i = []; s.lid = {}
    def add(s, t, n, lid=None, wood=0):                       # lid: name of the place whose opening it closes; wood: 0 or 1 to 127, the direction of the boards from 0 to 180 degrees
        for q, m in zip(t, n):
            id_ = (*[round(float(v), 3) for v in q], wood); i = s.v.get(id_)
            if i is None: i = s.v[id_] = len(s.p); s.p.append(q); s.n.append(m); s.w.append(wood)
            (s.i if lid is None else s.lid.setdefault(lid, [])).append(i)
bits = collections.defaultdict(Bit); decks = collections.defaultdict(Bit); holes = collections.defaultdict(set); BN = (X1 - X0) // BLOCK
block = lambda x, z: int((x - X0) // BLOCK) + int((z - Z0) // BLOCK) * BN
def slope(x, z):                                              # normal as Terrain.patch gives it
    i, j = int(round((x - X0) / 2)), int(round((z - Z0) / 2)); g = np.array([GRID[j, i - 1] - GRID[j, i + 1], 2 * CELL, GRID[j - 1, i] - GRID[j + 1, i]]); return g / np.linalg.norm(g)
def tri_normal(t): m = np.cross(np.subtract(t[1], t[0]), np.subtract(t[2], t[0])); return m if m[1] > 0 else -m
for P in places:
    dug = unary_union([P.pits, P.lows, P.under]); near = dug.buffer(.05); x0, z0, x1, z1 = near.bounds; cells = []
    for i in range(int((x0 - X0) // HOLE), int((x1 - X0) // HOLE) + 1):
        for j in range(int((z0 - Z0) // HOLE), int((z1 - Z0) // HOLE) + 1):
            c = shapely.box(X0 + i * HOLE, Z0 + j * HOLE, X0 + (i + 1) * HOLE, Z0 + (j + 1) * HOLE)
            if near.intersects(c): cells.append(c); holes[block(*c.centroid.coords[0])].add(i % (BLOCK // HOLE) + j % (BLOCK // HOLE) * (BLOCK // HOLE))
    R = unary_union(cells); net = [R.boundary, P.under.boundary, *[q["poly"].boundary for q in P.low]]
    for (a, b), who in edges([f for f, _ in P.faces]).items():
        if len(who) == 1 or P.faces[who[0]][1].open != P.faces[who[1]][1].open: net.append(LineString([a, b]))
    for i in range(int((R.bounds[0] - X0) // 2), int((R.bounds[2] - X0) // 2) + 1):
        for j in range(int((R.bounds[1] - Z0) // 2), int((R.bounds[3] - Z0) // 2) + 1):
            x, z = X0 + i * 2, Z0 + j * 2
            if R.contains(Point(x + 1, z + 1)): net += [LineString([(x, z), (x + 2, z)]), LineString([(x, z), (x, z + 2)]), LineString([(x + 2, z), (x, z + 2)])]
    fs = [f for f in faces(net) if f.area > 1e-4 and R.contains(f.representative_point())]
    def kind(f):
        c = f.representative_point()
        for k, q in enumerate(P.low):
            if q["poly"].contains(c): return k
        return "pit" if P.pits.contains(c) else "under" if P.under.contains(c) else "top"
    ks = [kind(f) for f in fs]; ks = ["pit" if k == "top" and f.buffer(-.012).is_empty and dug.distance(f) < .01 else k for f, k in zip(fs, ks)]      # slivers beside an opening go with it: they would hang in the air
    hall = lambda x, z: next((p for p in P.parts if not p.open and p.poly.distance(Point(x, z)) < .004), None); Y = {}; touch = collections.defaultdict(set)
    for f, k in zip(fs, ks):
        for r in (f.exterior, *f.interiors):
            for q in r.coords: touch[snap(*q[:2])].add(k)
    for q, kinds in touch.items():
        lows = [k for k in kinds if isinstance(k, int)]
        for k in lows:
            y = P.low[k]["y"](*q); p = hall(*q)
            if p is None: p = next((t for t in P.parts if t.open and t.poly.distance(Point(q)) < .004), None)
            if p is not None and abs(p.y(*q) - p.lift - y) < .4: y = p.y(*q) - p.lift
            Y[k, q] = y
        if kinds - set(lows): y = P.H(*q); Y["top", q] = Y[lows[0], q] if lows and abs(Y[lows[0], q] - y) < .3 else y
    def seam(x, z):                                           # where the pieces meet the normal ground: exactly its height, between two corners as well
        i, j = (x - X0) / 2, (z - Z0) / 2; a, b = int(math.floor(i + 1e-6)), int(math.floor(j + 1e-6)); u, v = i - a, j - b
        return float(GRID[b, a]) if u < 1e-4 and v < 1e-4 else float(GRID[b, a] * (1 - v) + GRID[b + 1, a] * v) if u < 1e-4 else float(GRID[b, a] * (1 - u) + GRID[b, a + 1] * u) if v < 1e-4 else None
    for (c, q) in list(Y):
        if R.boundary.distance(Point(q)) < 1e-4 and seam(*q) is not None: Y[c, q] = seam(*q)
    N = collections.defaultdict(lambda: np.zeros(3)); out = []
    for f, k in zip(fs, ks):
        if k == "under": continue
        c = "top" if k == "pit" else k
        for t in pieces(f): q = [snap(x, z) for x, z in t]; t3 = [(x, Y[c, (x, z)], z) for x, z in q]; m = tri_normal(t3); out.append((c, k == "pit", q, t3)); [N[c, v].__iadd__(m) for v in q]
    edge = R.boundary
    for (c, q), m in N.items(): N[c, q] = slope(*q) if c == "top" and q[0] % 2 == 0 and q[1] % 2 == 0 and edge.distance(Point(q)) < .01 else m / (np.linalg.norm(m) or 1)
    thin = lambda q: abs((q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1])) / max(np.hypot(*np.subtract(q[i], q[i - 1])) for i in range(3)) < .004; out = [o for o in out if not thin(o[2])]      # no surface at all, but something to bump into
    for c, lid, q, t3 in out: x, z = np.mean([v[0] for v in q]), np.mean([v[1] for v in q]); bits[block(x, z)].add(t3, [N[c, v] for v in q], P.name if lid else None)
    P.cover = [t3 for c, lid, q, t3 in out if not lid]
    # walls where the ground in front of a mouth is lower than the ground beside it
    for (a, b), who in edges(fs).items():
        if len(who) < 2: continue
        k, l = ks[who[0]], ks[who[1]]; f = fs[who[0]]
        if isinstance(l, int): k, l, f = l, k, fs[who[1]]
        if not isinstance(k, int) or l != "top": continue
        m = np.add(a, b) / 2
        if P.all.distance(Point(m)) < .01: continue
        lo, hi = [Y[k, e] for e in (a, b)], [Y["top", e] for e in (a, b)]
        n = wall_dir(a, b, f)
        if max(hi[0] - lo[0], hi[1] - lo[1]) < JOIN: fill(P, a, b, lo, hi, n); fill(P, a, b, hi, lo, -n); continue
        own = [i for i in gtree.query(Point(m).buffer(.3)) if gwalls[i].distance(Point(m)) < .12]
        crest = lambda e: max((gtops[i][np.argsort(np.hypot(*(gtops[i][:, :2] - e).T))[:2], 2].min() for i in own if gwalls[i].distance(Point(e)) < .12), default=-99)      # height of the garden wall in front of it
        P.mesh.quad((a[0], lo[0] - .1, a[1]), (b[0], lo[1] - .1, b[1]), (b[0], hi[1], b[1]), (a[0], hi[0], a[1]), (n[0], 0, n[1]), STONE, 1, [(0, 0), (1, 0), (1, 1), (0, 1)]) if not own or any(crest(e) < h + .03 for e, h in zip((a, b), hi)) else None
        P.wall.quad((a[0], lo[0] - .1, a[1]), (b[0], lo[1] - .1, b[1]), (b[0], hi[1], b[1]), (a[0], hi[0], a[1]), (n[0], 0, n[1]))
        if max(hi[0] - lo[0], hi[1] - lo[1]) > .8: P.rims.append((a, b, hi, -n, "wall" if own else "side"))

    # small faces wherever the ground beside an opening is higher or lower than the edge of the opening
    tree = shapely.STRtree([o[0] for o in P.outline]); closed = 0
    for (a, b), who in edges(fs).items():
        if len(who) < 2: continue
        k, l = ks[who[0]], ks[who[1]]
        if k in ("pit", "under"): k, l = l, k
        if k in ("pit", "under") or l not in ("pit", "under"): continue
        m = Point(np.add(a, b) / 2); o = next((P.outline[q] for q in tree.query(m.buffer(.01)) if P.outline[q][0].distance(m) < .006), None)
        if o is None or o[4] and k == "top": continue
        line, n, floor, wall, _ = o; t = [line.project(Point(e)) / line.length for e in (a, b)]; mix = lambda v: [v[0] + (v[1] - v[0]) * q for q in t]; g = [Y[k, e] for e in (a, b)]; closed += fill(P, a, b, mix(wall), g, n) + fill(P, a, b, g, mix(floor), -n)
    print(f"{P.name}: {closed} small faces beside the openings")
# ---------------------------------------------------------------- 5. garden walls, houses and platforms make room
raised = cuts = 0
for P in places:
    zone = []
    for a, b, p in P.mouths:
        a, b = np.array(a), np.array(b); u = (b - a) / np.linalg.norm(b - a); n = wall_dir(a, b, next(f for f, q in P.faces if q is p and f.distance(Point(np.add(a, b) / 2)) < .005)); zone.append((Polygon([a - n * .55, b - n * .55, b, b + u * .06, b + u * .06 + n * .55, a - u * .06 + n * .55, a - u * .06, a]), min(p.roof(*a), p.roof(*b))))      # inside a little wider, outside exactly as wide as the mouth
    Z = unary_union([z for z, _ in zone]); lift = lambda g: min(r for z, r in zone if z.intersects(g))
    for c, l in ga.items():
        for k, g, q in l:
            free = unary_union([Z, P.all.buffer(-.1)])
            if not g.intersects(free) or g.intersection(free).area < .012: continue
            R = np.array(q[1:]).reshape(-1, 3) / 100; tops = cKDTree(R[:, :2]); new = []
            for part, up in ((g.difference(free), False), (g.intersection(Z.difference(P.pits)), True)):
                for r in F.polys(part):
                    if r.area < .01: continue
                    ring = [cm(lift(r) + .01) if up else q[0]]
                    for x, z in list(r.exterior.coords)[:-1]: d, i = tops.query((x, z), k=min(2, len(R))); w = 1 / (d + 1e-3); ring += [cm(x), cm(z), cm((R[i, 2] * w).sum() / w.sum())]
                    if up and max(ring[3::3]) <= ring[0] + 15: continue
                    if up: ring[3::3] = [max(v, ring[0] + 2) for v in ring[3::3]]      # the scan sometimes saw the path below
                    new.append(ring)
                    if up:                                    # these pieces are open at the bottom
                        for t in pieces(r): P.mesh.tri([(x, lift(r) + .01, z) for x, z in t], (0, -1, 0), STONE, 1)
            extra[c]["gw"][k] = new; raised += 1
    for (i, j) in {key(P.all.bounds[0] - 60, P.all.bounds[1] - 60), key(P.all.bounds[2], P.all.bounds[3]), key(P.all.bounds[0], P.all.bounds[3]), key(P.all.bounds[2], P.all.bounds[1]), key(P.all.bounds[0], P.all.bounds[1])}:
        D = chunk(i, j); inner = P.halls.buffer(-.03)
        for k, (bi, ax, az, ex, ez, h, bot, nt) in enumerate(D["walls"].reshape(-1, 8)):
            l = LineString([(ax / 100, az / 100), (ex / 100, ez / 100)])
            if not l.intersects(inner): continue
            for s in [g for g in getattr(l.intersection(inner), "geoms", [l.intersection(inner)]) if g.length > .05]:
                roof = max(p.roof(*c) for c in s.coords for p in [min((p for p in P.parts if not p.open), key=lambda p: p.poly.distance(Point(c)))])
                if D["b"][bi]["g"] / 100 + bot / 100 - 3 < roof: extra[i, j]["cut"].setdefault(k, []).append(sorted(cm(l.project(Point(c))) for c in (s.coords[0], s.coords[-1])) + [cm(roof + .04)]); cuts += 1
slabs = {}
def outline(r):                                               # whole centimetres without double points, which three.js would drop and then number the corners wrongly
    c = [(cm(q[0]), cm(q[1])) for q in r.coords]; c = [q for i, q in enumerate(c) if q != c[i - 1]]; return [v for q in c for v in q]
for k, (p, h) in enumerate(plats):
    pit = unary_union([q.poly.buffer(.015, join_style="mitre") for P in places for q in P.parts if q.open])
    if p.intersection(pit).area > .3 or any(P.halls.intersects(p) for P in places): slabs[k] = [[outline(r) for r in (g.exterior, *g.interiors)] for g in F.polys(p.difference(pit)) if g.area > .5]
print("garden walls cut", raised, "house walls cut", cuts, "platforms with openings", {k: [len(g) - 1 for g in v] for k, v in slabs.items()})

# ---------------------------------------------------------------- 6. bridges
BR = [q for g, p in objects if p["artzh"].startswith("Brücke") for q in F.polys(g)]; rails = [LineString(np.array(r).reshape(-1, 3)[:, :2] / 100) for r in W["rails"]]; roads = [(LineString(np.array(r[3]).reshape(-1, 2) / 10), r[0], W["names"][r[1]] if r[1] >= 0 else "", r[2]) for r in W["roads"]]
bridges = []; report = []; DS = Solid(); LIFT = .02
def deck(g, L, name, thick, keep=None, y=None, wood=None):
    """g: outline, L: lines (x, z, height) along the middle, keep: tells whether a railing stands at a point of the edge, y: height at a point if not that of the nearest point of L, wood: direction of the boards at a point"""
    def flat(x, z):
        best = (1e9, 0)
        for P in L:
            for a, b in zip(P, P[1:]):
                dx, dz = b[0] - a[0], b[1] - a[1]; l2 = dx * dx + dz * dz; t = min(1, max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / l2)); d = math.hypot(x - a[0] - dx * t, z - a[1] - dz * t)
                if d < best[0] - 1e-9: best = (d, a[2] + (b[2] - a[2]) * t)
        return best[1]
    base = y or flat; land = []                               # where the edge of the deck meets the ground it takes exactly its height, fading out over 3 m
    for s in np.arange(0, g.exterior.length, .2):
        q = g.exterior.interpolate(s); c = ground(q.x, q.y) + .012 - base(q.x, q.y)
        if abs(c) < .22: land.append((q.x, q.y, c))
    tree = cKDTree(np.array(land)[:, :2]) if land else None
    def plain(x, z):
        if not land: return base(x, z)
        d, k = tree.query((x, z)); k = land[k][2]; d = max(0, 1 - d / 3); c = ground(x, z) + .012 - base(x, z)
        if d > .9 and abs(c) < .22 and g.exterior.distance(Point(x, z)) < .005: return base(x, z) + c
        return base(x, z) + k * d * d * (3 - 2 * d)
    over = lambda x, z: ground(x, z) + .012 - plain(x, z)
    def high(x, z): return plain(x, z) + min(max(over(x, z), 0), .25)      # where the ground would poke through a little, the deck follows it
    def up(x, z, d=.75): m = np.array([plain(x - d, z) - plain(x + d, z), 2 * d, plain(x, z - d) - plain(x, z + d)]); return m / np.linalg.norm(m)      # one smooth surface for the light, otherwise the low sun shows single triangles
    net = [g.boundary]
    for P in L:
        l = LineString([p[:2] for p in P])
        for s in np.arange(0, l.length, 3): p, q = l.interpolate(s), l.interpolate(s + .01); u = np.array([q.x - p.x, q.y - p.y]); u /= np.linalg.norm(u) or 1; W_ = 2.4 if wood else 30; net.append(LineString([(p.x - u[1] * W_, p.y + u[0] * W_), (p.x + u[1] * W_, p.y - u[0] * W_)]).intersection(g))
        if y and not wood: net += [l.parallel_offset(o, side).intersection(g) for o in np.arange(0, 20, 2) for side in ("left", "right")]
    bump = {(int((x - X0) // 2), int((z - Z0) // 2)) for x in np.arange(g.bounds[0], g.bounds[2], .25) for z in np.arange(g.bounds[1], g.bounds[3], .25) if over(x, z) > 0 and g.contains(Point(x, z))}; net0 = list(net); bump |= {(int((x - X0) // 2), int((z - Z0) // 2)) for x, z, _ in land}
    for i, j in bump: a, b = X0 + i * 2, Z0 + j * 2; net += [l.intersection(g) for l in (LineString([(a, b), (a + 2, b), (a + 2, b + 2), (a, b + 2), (a, b)]), LineString([(a + 2, b), (a, b + 2)]))]      # the same triangles as the ground
    y = high; fs, below = [[f for f in faces(n) if g.buffer(.001).contains(f.representative_point())] for n in (net, net0)]; c = g.representative_point(); B = decks[block(c.x, c.y)]; X = extra[key(c.x, c.y)]; sides = X.setdefault("wood", []) if wood else X["quads"]
    for f in fs:
        w = wood(f.representative_point()) if wood else 0
        for t in pieces(f):
            t3 = [(x, y(x, z), z) for x, z in t]; B.add(t3, [up(x, z) for x, z in t], wood=w); DS.tri(*t3, (0, 1, 0))
    for f in below:
        for t in pieces(f):
            lo = [(x, plain(x, z) - thick, z) for x, z in t]; DS.tri(*lo, (0, -1, 0)); nn = np.cross(np.subtract(lo[1], lo[0]), np.subtract(lo[2], lo[0])); lo = lo if nn[1] < 0 else [lo[0], lo[2], lo[1]]; sides.append([cm(v) for q in (*lo, lo[2]) for v in q])
    rs = []
    for (a, b), who in edges(fs).items():
        if len(who) != 1: continue
        n = wall_dir(a, b, fs[who[0]]); ya, yb = y(*a), y(*b); q = [(a[0], ya - thick, a[1]), (b[0], yb - thick, b[1]), (b[0], yb, b[1]), (a[0], ya, a[1])]; nn = np.cross(np.subtract(q[1], q[0]), np.subtract(q[2], q[0])); q = q if nn[0] * n[0] + nn[2] * n[1] < 0 else [q[1], q[0], q[3], q[2]]; DS.quad(*q, (-n[0], 0, -n[1]))
        if max(ya - ground(*a), yb - ground(*b)) > .03: sides.append([cm(v) for p in q for v in p])      # none where the deck meets the ground: at dusk it would shine as a bright line
    for (a, b), who in edges(below).items():
        if len(who) != 1: continue
        n = wall_dir(a, b, below[who[0]]); ya, yb = y(*a), y(*b); m = Point(np.add(a, b) / 2); near = min((LineString([s[:2], e[:2]]) for P in L for s, e in zip(P, P[1:])), key=lambda l: l.distance(m)); u, w = np.subtract(near.coords[1], near.coords[0]) / near.length, np.subtract(b, a) / math.dist(a, b)
        if abs(u @ w) > .8 and (keep is None or keep(m)): rs.append((a, b, ya, yb, n))
    while rs:                                                 # railings, without lone short pieces
        l = [rs.pop()]; grown = True
        while grown: more = [r for r in rs if any(min(math.dist(r[i], q[j]) for i in (0, 1) for j in (0, 1)) < .05 for q in l)]; rs = [r for r in rs if r not in more]; l += more; grown = bool(more)
        if sum(math.dist(r[0], r[1]) for r in l) > 2.6: [rail(*r, .14, "deck") for r in l]
    bridges.append(dict(p=[cm(v) for q in list(g.exterior.coords)[:-1] for v in q[:2]], l=[[cm(v) for p in P for v in p[:3]] for P in L], t=cm(thick), n=name)); return y
def rail(a, b, ya, yb, n, off, kind):                         # n points to where the railing stands
    k = max(1, math.ceil(math.dist(a, b) / 2.6)); X = extra[key(*(np.add(a, b) / 2))]
    for i in range(k):
        s, e = [(a[0] + (b[0] - a[0]) * t + n[0] * off, ya + (yb - ya) * t, a[1] + (b[1] - a[1]) * t + n[1] * off) for t in (i / k, (i + 1) / k)]; X["rails"].append([*[cm(v) for v in (*s, *e)], dict(deck=0, side=1, wall=2, mouth=1)[kind]])
for P in places:                                              # openings get a kerb and a railing
    done = set(); E_ = {}
    for a, b, tops, n, kind_ in P.rims: E_.setdefault((round(n[0], 2), round(n[1], 2), kind_), []).append((a, b, tops, n))
    for (_, _, kind_), l in E_.items():                       # neighbours in one line become one piece
        left = list(l)
        while left:
            a, b, t, n = left.pop(); a, b = [*a, t[0]], [*b, t[1]]; grown = True
            while grown:
                grown = False
                for q in left:
                    c, d = [*q[0], q[2][0]], [*q[1], q[2][1]]
                    for s, e in ((c, d), (d, c)):
                        if math.dist(b[:2], s[:2]) < .002 and math.dist(a[:2], e[:2]) < 2.7: b = e; grown = True; break
                        if math.dist(a[:2], s[:2]) < .002 and math.dist(e[:2], b[:2]) < 2.7: a = e; grown = True; break
                    if grown: left.remove(q); break
            rail(a[:2], b[:2], a[2], b[2], n if kind_ != "mouth" else [-v for v in n], .13 if kind_ != "wall" else .15, kind_)
homes = {}
def house(x, z, r):                                         # is there a house within r metres?
    k = key(x, z)
    if k not in homes: homes[k] = unary_union([Polygon(np.array(b["p"][0]).reshape(-1, 2) / 100).buffer(0) for b in chunk(*k)["b"] if b["p"] and len(b["p"][0]) > 5]); shapely.prepare(homes[k])
    return homes[k].distance(Point(x, z)) < r
for g in sorted(BR, key=lambda g: -g.area):
    c = g.centroid
    if g.area < 12 or not F.inside(c.x, c.y, 4) or any(math.dist(c.coords[0], s) < 6 for s in PLAN.SKIP) or any(r.intersects(g) for r in rails): continue
    core = F.polys(g.buffer(-.3, join_style="mitre").buffer(.3, join_style="mitre"))
    if not core: print("narrower than 0.6 m, left out", c.wkt); continue
    bent = next((v for k, v in PLAN.BENT.items() if math.dist(c.coords[0], k) < 8), None); g = max(core, key=lambda q: q.area)
    med = lambda A, x, z, n, w: float(np.median(laser(A, x + n[0] * np.linspace(-w, w, 7), z + n[1] * np.linspace(-w, w, 7))))
    if bent:
        L = [[(x, z, ground(x, z) + LIFT if y is None else y) for x, z, y in l] for l in bent]; ends = [Point(l[k][:2]) for l in L for k in (0, -1) if l[k][:2] != L[1][0][:2]]
        g = unary_union([g, *[LineString([q[:2] for q in l]).intersection(e.buffer(5)).buffer(1.5, cap_style="flat") for l in L for e in ends]]).buffer(.7, join_style="mitre").buffer(-.7, join_style="mitre").simplify(.05); g = Polygon(max(F.polys(g), key=lambda q: q.area).exterior)
        deck(g, L, "path", .5, lambda m, ends=ends: min(m.distance(e) for e in ends) > 2.2); report.append(("footbridge", c, L[0], "")); continue
    want = next((v for k, v in PLAN.ROADS.items() if math.dist(c.coords[0], k) < 8), None); mine = [(l.intersection(g).length * w, l, nm, cl) for l, cl, nm, w in roads if cl != "motorway" and l.intersects(g) and (want is None or nm == want)]
    if mine and max(mine, key=lambda t: t[0])[0] > 2: _, l, name, cl = max(mine, key=lambda t: t[0]); s = l.project(c); a, b = l.interpolate(max(0, s - 5)), l.interpolate(min(l.length, s + 5)); u = np.array([b.x - a.x, b.y - a.y]); name = name or cl
    else: r = np.array(g.minimum_rotated_rectangle.exterior.coords)[:4]; u = max((r[1] - r[0], r[2] - r[1]), key=np.linalg.norm); name = "path"
    u = u / np.linalg.norm(u); n = np.array([-u[1], u[0]]); C = np.array([c.x, c.y]); v = np.array(g.exterior.coords)[:, :2] - C; t, b = v @ u, v @ n; t0, t1, b0, b1 = t.min(), t.max(), b.min(), b.max(); mb = (b0 + b1) / 2; half = (b1 - b0) / 2; at = lambda s, o=0.: C + u * s + n * (mb + o)
    def arrive(s, d):                                         # goes on until the ground is as high as the road; a deck that ends at a house stops there
        up = np.array([med(raw, *at(s + d * k), n, half * .4) for k in np.arange(0, 16, .5)]); first = next((k for k in range(21) if abs(up[k] - up[k + 5]) < .2 and up[k] > up[k:k + 12].max() - .45), None)
        for k in range(first if first is not None else 21, 24):
            y = [ground(*at(s + d * k / 2, o)) for o in np.linspace(-half * .7, half * .7, 5)]
            if max(abs(v - up[k]) for v in y) < .16: return s + d * k / 2, float(np.median(y)) + LIFT, float(np.clip((y[4] - y[0]) / (1.4 * half), -.05, .05)) if half > 2 else 0
        return s, float(up[first or 0]) + LIFT, 0
    (A, hA, cA), (B_, hB, cB) = arrive(t0, -1), arrive(t1, 1); cf = cA, cB
    S = np.linspace(A, B_, max(3, int((B_ - A) / 1.) + 1)); lin = hA + (hB - hA) * (S - A) / (B_ - A); d = np.array([med(top, *at(s), n, half * .5) for s in S]); ok = np.abs(d - lin) < .75; ok[0] = ok[-1] = True; d[0], d[-1] = hA, hB
    y = ndi.gaussian_filter1d(np.interp(S, S[ok], d[ok]), 1.5, mode="nearest") if ok.mean() > .55 else lin; y[0], y[-1] = hA, hB; low = min(ground(*at(s)) - v for s, v in zip(S, y))
    if low > -.5: continue
    L = [[(*at(s), float(v)) for s, v in zip(S[:: 3] if len(S) > 8 else S, y[:: 3] if len(S) > 8 else y)]]
    if L[0][-1][:2] != tuple(at(S[-1])): L[0].append((*at(S[-1]), float(y[-1])))
    O = np.linspace(b0 + .05, b1 - .05, max(5, int((b1 - b0) / (.5 if half > 2.5 else .2)) + 1)) - mb; sl = [float((y[min(3, len(y) - 1)] - y[0]) / (S[min(3, len(S) - 1)] - S[0])), float((y[-1] - y[max(-4, -len(y))]) / (S[-1] - S[max(-4, -len(S))]))]
    plane = lambda s, o, S=S, Y_=y, A=A, B_=B_, cf=cf, sl=sl: float(np.interp(s, S, Y_)) + sl[0] * min(0, s - A) + sl[1] * max(0, s - B_) + (cf[0] + (cf[1] - cf[0]) * min(1, max(0, (s - A) / (B_ - A)))) * o
    def reach(side, d):                                       # for each strip across the width: where the surveyed deck ends (e) and where the ground takes over (f). Most bridges end at a slant
        e, f = [], []; out = min(t1 - t0, 40) * .45
        for o in O:
            q = LineString([at(-80, o), at(80, o)]).intersection(g); v = [float((np.array(p_[:2]) - C) @ u) for k in getattr(q, "geoms", [q]) if k.length for p_ in k.coords]
            if not v or abs((min(v) if d < 0 else max(v)) - side) > out: e.append(None); f.append(None); continue
            e.append(min(v) if d < 0 else max(v)); gap = [ground(*at(e[-1] + d * k / 4, o)) - plane(e[-1] + d * k / 4, o) for k in range(68)]; hit = next((k for k in range(64 if half > 2.5 else 26) if min(gap[k:k + 4]) > -.14 or min(gap[k:k + 7]) > -.35 and max(gap[k:k + 7]) - min(gap[k:k + 7]) < .13), None); f.append(None if hit is None else e[-1] + d * hit / 4)
        m = float(np.mean([v for v in e if v is not None] or [side])); door = house(*at(m + d * .5), .9); ramp = not door and not any(v is not None for v in f)      # some lead to the door of a house
        if door: x, z = at(m); extra[key(x, z)].setdefault("doors", []).append([cm(x), cm(z), cm(plane(m, 0))])
        if ramp:                                               # it ends in the air, a step above the path: a ramp leads down
            for k in range(len(O)):
                if e[k] is not None: h = plane(e[k], O[k]) - ground(*at(e[k] + d * 3, O[k])); f[k] = e[k] + d * 4.5 * h if .3 < h < 1.8 else None
        for k in range(len(O)):                                # beside the road the ground may stay lower: as far as the strips next to it
            if e[k] is not None and f[k] is None: near = [f[m] for r in range(1, 6) for m in (k - r, k + r) if 0 <= m < len(O) and f[m] is not None and e[m] is not None]; e[k] = (e[k], near[0] if near else e[k])
        f = [v if v is not None else q[1] if isinstance(q, tuple) else None for v, q in zip(f, e)]; e = [q[0] if isinstance(q, tuple) else q for q in e]; ks = [k for k in range(len(O)) if e[k] is not None]; return O[ks], np.array([e[k] for k in ks]), np.array([f[k] if (f[k] - e[k]) * d > 0 else e[k] for k in ks]), ramp, door
    if name and name[0].isupper():                            # a street has no hollow right at the end of the deck: the laser saw the bank of the stream there
        x0_, z0_, x1_, z1_ = g.bounds; raised_ = []
        for j in range(int((z0_ - 8 - Z0) // 2), int((z1_ + 8 - Z0) // 2) + 1):
            for i in range(int((x0_ - 8 - X0) // 2), int((x1_ + 8 - X0) // 2) + 1):
                q = np.array([X0 + i * 2, Z0 + j * 2], float); s, o = (q - C) @ u, (q - C) @ n - mb; w_ = LineString([at(-90, o), at(90, o)]).intersection(g); w_ = [k for k in getattr(w_, "geoms", [w_]) if k.length > 1]
                if not w_ or not any(r[0].distance(Point(*q)) < r[3] / 2 + .5 for r in roads): continue
                e = [(np.array(k) - C) @ u for m_ in w_ for k in m_.coords]
                for end, d in ((min(e), -1), (max(e), 1)):
                    k = (s - end) * d
                    if -2.5 < k < 5: a, b = plane(end, o), ground(*at(end + 5 * d, o)); lin = a + (b - a) * max(k, 0) / 5; v = GRID[j, i]; raised_ += [(j, i, lin - .03)] if .15 < lin - v < .6 else []
        for j, i, v in raised_: GRID[j, i] = round(v, 2)
        if raised_: print("hollows filled at the bridge", name, len(raised_))
    E0, E1 = reach(t0, -1), reach(t1, 1)
    def height(x, z, C=C, u=u, n=n, mb=mb, at=at, plane=plane, E0=E0, E1=E1):      # the ends fit the ground over their whole width
        s, o = (np.array([x, z]) - C) @ u, (np.array([x, z]) - C) @ n - mb; h = plane(s, o)
        for (o_, e, f, ramp, door), d in ((E0, -1), (E1, 1)):
            if door: continue
            a, b = float(np.interp(o, o_, e)) - d * 1.5, float(np.interp(o, o_, f)); k = min(1, max(0, (s - a) / (b - a)))
            if k > 0: h += k * k * (3 - 2 * k) * float(np.clip(ground(*at(b, o)) + LIFT - plane(b, o), -1.9 if ramp else -.4, .7))
        return h
    parts = [g]
    for (o_, e, f, *_), d in ((E0, -1), (E1, 1)):
        for k in range(len(o_) - 1):
            if o_[k + 1] - o_[k] < .8: q = Polygon([at(e[k] - d * .3, o_[k]), at(f[k] + d * .02, o_[k]), at(f[k + 1] + d * .02, o_[k + 1]), at(e[k + 1] - d * .3, o_[k + 1])]); parts.append(q.buffer(.06, join_style="mitre") if q.is_valid else q.buffer(0))
    grow = max(F.polys(unary_union(parts).buffer(.1, join_style="mitre").buffer(-.1, join_style="mitre").simplify(.06)), key=lambda q: q.area); grow = Polygon(grow.exterior)
    def rim(m, C=C, u=u, n=n, mb=mb, E0=E0, E1=E1, grow=grow, height=height):      # a railing along both sides, as far as it goes down beside them
        s, o = (np.array(m.coords[0]) - C) @ u, (np.array(m.coords[0]) - C) @ n - mb
        if np.interp(o, E0[0], E0[1]) - .2 < s < np.interp(o, E1[0], E1[1]) + .2: return True
        w = next((np.array([m.x, m.y]) + n * k for k in (.7, -.7) if not grow.contains(Point(np.array([m.x, m.y]) + n * k))), None); return w is not None and ground(*w) < height(m.x, m.y) - .7
    y = deck(grow, L, name, .9 if t1 - t0 > 22 else .5, rim, height); across = lambda s: (lambda q: (min(q), max(q)))([(np.array(p_[:2]) - C) @ n for k in F.polys(grow) for p_ in LineString([C + u * s - n * 60, C + u * s + n * 60]).intersection(k).coords] or [b0, b1]) if LineString([C + u * s - n * 60, C + u * s + n * 60]).intersection(grow).geom_type == "LineString" else (b0, b1)
    over = max((ground(x, z) - y(x, z), abs(a)) for a in np.arange(A, B_, 1) for b_ in np.linspace(*across(min(max(a, t0 + 1.2), t1 - 1.2)), 9)[1:-1] for x, z in [C + u * a + n * b_])
    report.append((name, c, L[0], f"longer by {(E0[1] - E0[2]).min():.1f} to {(E0[1] - E0[2]).max():.1f} and {(E1[2] - E1[1]).min():.1f} to {(E1[2] - E1[1]).max():.1f} m, {ok.mean() * 100:.0f} % measured, {-low:.1f} m above the ground, ground at most {over[0] * 100:.0f} cm above the deck"))
# jetties in the lake: boards on posts, all at one height, down or up to the shore at their end
LAKE = W["lake"]["y"] / 100; water = F.lake(SURV)[0]; shapely.prepare(water); piers = 0
for d in PLAN.JETTIES:
    g = unary_union([q.buffer(.02) for o, p in objects if p["artzh"] == "Landungssteg" or "bridge" in d and p["artzh"].startswith("Brücke") for q in F.polys(o) if any(q.distance(LineString(l)) < .01 for l in d["lines"])]); g = max(F.polys(g), key=lambda q: q.area).simplify(.04); top_ = LAKE + d["h"]; ends = []; c = np.array(shapely.geometry.polygon.orient(g).exterior.coords)
    for a, b in zip(c, c[1:]):                                # an end at the shore goes on for 2 m, because the terrain grid only reaches its full height there
        L_ = math.dist(a, b); n = np.array([b[1] - a[1], a[0] - b[0]]) / (L_ or 1); m = (a + b) / 2
        if .4 < L_ < 8 and math.dist(m, d.get("shore", m)) < 3 and max(water.exterior.distance(Point(p)) if water.contains(Point(p)) else 0 for p in (a, b)) < 1 and not water.contains(Point(m + n * 1.6)) and not g.contains(Point(m + n * .3)): e = [a + n * 2, b + n * 2]; ends.append((LineString(e), float(np.median([ground(*(e[0] + (e[1] - e[0]) * t)) for t in np.linspace(0, 1, 9)])) + LIFT)); g = g.union(Polygon([a - n * .1, b - n * .1, e[1], e[0]]).buffer(.01, join_style="mitre"))
    g = max(F.polys(g.buffer(.05, join_style="mitre").buffer(-.05, join_style="mitre").simplify(.03)), key=lambda q: q.area); g = Polygon(g.exterior)
    def level(x, z, ends=ends, top_=top_):
        y = top_
        for l, h in ends: t = max(0, 1 - l.distance(Point(x, z)) / 3); y += (h - y) * t * t * (3 - 2 * t)
        return y
    ways = [LineString(q) for l in d["lines"] for q in zip(l, l[1:])]
    def boards(p, ways=ways): a, b = min(ways, key=lambda w: w.distance(p)).coords; return 1 + round((math.atan2(b[1] - a[1], b[0] - a[0]) + math.pi / 2) % math.pi / math.pi * 126)
    c = g.centroid; i, j = key(c.x, c.y); D = chunk(i, j)     # where a jetty leads into a boathouse, its wall has a doorway
    for k, (bi, ax, az, ex, ez, h, bot, nt) in enumerate(D["walls"].reshape(-1, 8)):
        l = LineString([(ax / 100, az / 100), (ex / 100, ez / 100)]); s = l.intersection(g.buffer(-.05))
        if s.length > .3 and any(l.crosses(LineString(q)) for q in d["lines"]) and D["b"][bi]["g"] / 100 + bot / 100 < top_ + 2.2: extra[i, j].setdefault("cut", {}).setdefault(k, []).append(sorted(cm(l.project(Point(q))) for q in (s.coords[0], s.coords[-1])) + [cm(top_ + 2.2)]); print("doorway for a jetty at", s.centroid)
    y = deck(g, [[(*p, level(*p)) for p in l] for l in d["lines"]], "jetty", .2, lambda m: False, level, boards); report.append(("jetty", g.centroid, [(0, 0, h) for _, h in ends] or [(0, 0, top_)], f"{g.area:.0f} m2, {top_ - LAKE:.2f} m above the lake, {len(ends)} ends at the shore"))
    for l in d["lines"]:                                      # posts in pairs, with a beam between them
        way = LineString(l)
        for s in np.arange(.5, way.length, 3.):
            p, q = way.interpolate(s), way.interpolate(s + .05); u = np.array([q.x - p.x, q.y - p.y]); u = u / np.linalg.norm(u); n = np.array([-u[1], u[0]]); cut_ = LineString([(p.x - n[0] * 3, p.y - n[1] * 3), (p.x + n[0] * 3, p.y + n[1] * 3)]).intersection(g); cut_ = min(getattr(cut_, "geoms", [cut_]), key=lambda t: t.distance(p))
            if cut_.length < .5: continue
            for a in cut_.coords[0][:2], cut_.coords[-1][:2]:
                x, z = np.array(a) + (np.array([p.x, p.y]) - a) / math.dist(a, p.coords[0]) * .14; low = ground(x, z)
                if low < LAKE - .1: extra[key(x, z)].setdefault("piers", []).append([cm(x), cm(z), cm(low - .4), cm(y(x, z) - .04)]); piers += 1
print("posts of jetties", piers)
for name, c, L, e in report: print(f"  {name} ({c.x:.0f}, {c.y:.0f}) {L[0][2]:.2f} to {L[-1][2]:.2f}, middle {L[len(L) // 2][2]:.2f}; {e}")

# ---------------------------------------------------------------- 7. light, traffic, files
head = dict(places=[], decks=bridges, slabs=slabs); pool = collections.defaultdict(list); count = collections.Counter()
def picture(M, m, u, n, w, h, cell, pat, base, up=(0, 1, 0)):              # m: middle, u: direction to the right as seen from the front; cell: x0, y0, x1, y1 in the picture sheet of js/passages.js, 0 to 1
    m, u, up = np.array(m, float), np.array(u, float), np.array(up, float); q = [m - u * w / 2 - up * h / 2, m + u * w / 2 - up * h / 2, m + u * w / 2 + up * h / 2, m - u * w / 2 + up * h / 2]; x0, y0, x1, y1 = cell
    M.quad(*q, n, base, pat, [(x0 * 100, y1 * 100), (x1 * 100, y1 * 100), (x1 * 100, y0 * 100), (x0 * 100, y0 * 100)])
def bar(M, a, b, n, r, col):                                  # a square bar between two points; n: sideways
    a, b = np.array(a, float), np.array(b, float); d = (b - a) / np.linalg.norm(b - a); n = np.array([n[0], 0, n[1]]); v = np.cross(n, d); v /= np.linalg.norm(v); M.fine = True
    for s, t in ((n, v), (v, n), (-n, v), (-v, n)): M.quad(a + s * r - t * r, b + s * r - t * r, b + s * r + t * r, a + s * r + t * r, s, col, 0)
    for e, o in ((a, -d), (b, d)): M.quad(e - n * r - v * r, e + n * r - v * r, e + n * r + v * r, e - n * r + v * r, o, col, 0)
    M.fine = False
CELLS = {**{f"poster{k}": (k * .25 + .012, .01, k * .25 + .238, .322) for k in range(3)}, "door": (.762, .01, .988, .322), **{f"sign{k}": (k % 2 * .5 + .004, .334 + k // 2 * .083, k % 2 * .5 + .496, .334 + k // 2 * .083 + .079) for k in range(4)}, **{f"tag{k}": (k % 2 * .5 + .004, .504 + k // 2 * .25, k % 2 * .5 + .496, .504 + k // 2 * .25 + .242) for k in range(4)}}
METAL = (150, 154, 158)
def dress(P):
    M = P.mesh; walls = [(a, b, P.faces[w[0]]) for (a, b), w in edges([f for f, _ in P.faces]).items() if len(w) == 1]
    for p in P.parts:                                         # handrails along stairs and ramps
        if p.kind == "hall": continue
        c = np.array(p.poly.exterior.coords)[:, :2]; way = LineString([q[:2] for q in p.path[0]])
        for a, b in zip(c, c[1:]):
            L = np.linalg.norm(b - a); d = (b - a) / (L or 1)
            if L < 1: continue
            m = way.project(Point((a + b) / 2)); e, f = way.interpolate(max(0, m - .3)), way.interpolate(min(way.length, m + .3)); w = np.array([f.x - e.x, f.y - e.y])
            if abs(d @ w) / np.linalg.norm(w) < .85 or min(l.distance(Point((a + b) / 2)) for l in [k[0].boundary for k in P.faces if k[1] is p]) > .01: continue
            n = wall_dir(a, b, np.array(way.interpolate(m).coords[0])); k = max(1, round(L / 5)) if p.kind == "ramp" else 1; ps = [a + d * .15 + n * .09 + (b - a - d * .3) * t / k for t in range(k + 1)]
            for s_, t_ in zip(ps, ps[1:]): bar(M, (s_[0], p.y(*s_) + .92, s_[1]), (t_[0], p.y(*t_) + .92, t_[1]), n, .024, METAL)
    for x, z, name, w, y in P.d.get("wall", []):              # pictures on the nearest wall, y: middle above the floor
        a, b, (f, p) = min(walls, key=lambda t: LineString(t[:2]).distance(Point(x, z))); a, b = np.array(a), np.array(b); d = (b - a) / np.linalg.norm(b - a); n = wall_dir(a, b, f); u = np.array([n[1], 0, -n[0]]); q = a + d * ((np.array([x, z]) - a) @ d) + n * (.02 if "tag" not in name else .008); x0, y0, x1, y1 = CELLS[name]; h = w * (y1 - y0) / (x1 - x0)
        m = np.array([q[0], p.y(*q) + y, q[1]]); picture(M, m, u, (n[0], 0, n[1]), w, h, CELLS[name], 9 if "tag" in name else 5, STONE)
        if "poster" in name:                                  # frame
            for s in (-1, 1): e = m + u * s * (w / 2 + .02); bar(M, e - [0, h / 2 + .04, 0], e + [0, h / 2 + .04, 0], n, .022, METAL); e = m + np.array([0, s * (h / 2 + .02), 0]); bar(M, e - u * w / 2, e + u * w / 2, n, .022, METAL)
    for x, z, dx, dz, front, back in P.d.get("signs", []):    # hang below the ceiling; dx, dz: where the front looks
        p = next(t for t in P.parts if not t.open and t.poly.contains(Point(x, z))); l = math.hypot(dx, dz); n = np.array([dx / l, 0, dz / l]); u = np.array([n[2], 0, -n[0]]); y = p.roof(x, z) - .24; m = np.array([x, y, z]); w, h = 1.9, 1.9 * .079 / .492
        picture(M, m + n * .03, u, n, w, h, CELLS[front], 5, STONE); picture(M, m - n * .03, -u, -n, w, h, CELLS[back], 5, STONE)
        for s in (-1, 1): e = m + u * s * w * .5; M.quad(e - n * .03 - [0, h / 2, 0], e + n * .03 - [0, h / 2, 0], e + n * .03 + [0, h / 2, 0], e - n * .03 + [0, h / 2, 0], u * s, METAL, 0); e = m + u * s * w * .4; bar(M, e + [0, h / 2, 0], e + [0, .24, 0], (n[0], n[2]), .012, METAL)
        M.quad(m - u * w / 2 - n * .03 - [0, h / 2, 0], m + u * w / 2 - n * .03 - [0, h / 2, 0], m + u * w / 2 + n * .03 - [0, h / 2, 0], m - u * w / 2 + n * .03 - [0, h / 2, 0], (0, -1, 0), METAL, 0)
    if hasattr(P, "door"): a, b, n, y = P.door; w = min(1.7, math.dist(a, b) - .2); m = np.add(a, b) / 2 + n * .02; picture(M, (m[0], y + 1.06, m[1]), (n[1], 0, -n[0]), (n[0], 0, n[1]), w, 2.1, CELLS["door"], 5, STONE)
order = [next(P for P in places if P.name == n) for n in ("Bahnhofstrasse", "Station, east", "Station, west", "Dammstrasse", "Zürichstrasse")]      # neighbours on the map are neighbours in the list: one range of triangles draws all that are close
for P in order:
    dress(P); M = P.mesh; lamps = []
    for row in P.d["lamps"]:
        l = LineString(row); m = max(1, round(l.length / 4.4))
        for q in range(m):
            s = (q + .5) * l.length / m; p, a, b = l.interpolate(s), l.interpolate(max(0, s - .1)), l.interpolate(min(l.length, s + .1)); d = np.array([b.x - a.x, b.y - a.y]); d /= np.linalg.norm(d); h = next(t for t in P.parts if t.poly.buffer(.01).contains(p)); lamps.append((p.x, h.roof(p.x, p.y), p.y, *d, False))
    f = int(np.argmin([math.dist(l[:3:2], P.d["flicker"]) for l in lamps])); lamps[f] = (*lamps[f][:5], True)
    for x, y, z, dx, dz, fl in lamps:                         # the lamp itself: a flat box below the ceiling
        c = lambda s, o, v: (x + dx * s - dz * o, y - v, z + dz * s + dx * o); W_, H_ = .075, .07; pat = 7 if fl else 6; col = (255, 250, 238)
        M.quad(c(-.62, -W_, H_), c(.62, -W_, H_), c(.62, W_, H_), c(-.62, W_, H_), (0, -1, 0), col, pat)
        for s in (-1, 1): M.quad(c(-.62, s * W_, 0), c(.62, s * W_, 0), c(.62, s * W_, H_), c(-.62, s * W_, H_), (-dz * s, 0, dx * s), col, pat); M.quad(c(.62 * s, -W_, 0), c(.62 * s, W_, 0), c(.62 * s, W_, H_), c(.62 * s, -W_, H_), (dx * s, 0, dz * s), STEP, 0)
    p = np.array(M.p, float); n = np.array(M.n); col = np.array(M.c); cov = np.array(P.cover, float).reshape(-1, 3); shade = (col[:, :3].mean(1) / 255) ** 2 * .9; shade[(col[:, 3] == 6) | (col[:, 3] == 7)] = .7
    light = bake(p, n, np.array(M.mid), np.array(M.i).reshape(-1, 3), shade, cov, np.arange(len(cov)).reshape(-1, 3), lamps); lamp = (col[:, 3] == 6) | (col[:, 3] == 7); light[lamp] = [1, 0, 0, 0]
    for i, v in M.move.items(): p[i, 1] += v
    lo, hi = p.min(0), p.max(0); head["places"].append(dict(n=P.name, box=[round(float(v), 1) for v in (*lo, *hi)], i=[count["i"], len(M.i), len(M.i) - 3 * len(M.small)], lamps=[cm(v) for l in lamps for v in (l[0], l[1] - .12, l[2])], blocks=sorted({block(x, z) for t in P.cover for x, _, z in t} | {block(x, z) for x, z in ((lo[0], lo[2]), (hi[0], hi[2]), (lo[0], hi[2]), (hi[0], lo[2]))})))
    pool["p"].append(p); pool["n"].append(np.c_[np.round(n * 127), np.zeros(len(n))]); pool["c"].append(col); pool["u"].append(np.round(np.array(M.uv, float) * 100)); pool["l"].append(np.clip(np.round(light * [110, 255, 110, 255]), 0, 255)); t = np.array(M.i).reshape(-1, 3) + count["v"]; pool["i"].append(np.r_[np.delete(t, M.small, 0), t[M.small]]); count["v"] += len(p); count["i"] += len(M.i)
    for nm, s in (("floor", P.floor), ("wall", P.wall)): v = np.array(list(s.v)); pool["s" + nm + "v"].append(v); pool["s" + nm + "i"].append(np.array(s.i) + count["s" + nm]); pool["s" + nm + "k"].append(s.k); count["s" + nm] += len(v)
    print(f"{P.name}: {len(lamps)} lamps, light {np.percentile(light[~lamp, 0], [5, 50, 95]).round(2)}, sky {np.percentile(light[:, 1], [5, 50, 95]).round(2)}, {len(M.i) // 3} triangles")
changed = np.argwhere(np.abs(GRID - OLD) > .004); gv = []; gn = []; gi = []; blocks = []
for b in sorted(set(bits) | set(decks) | set(holes)):
    row = [b, sorted(holes[b]) if b in holes else []]
    for B in (bits.get(b) or Bit(), decks.get(b) or Bit()): row += [sum(map(len, gv)), len(B.p), sum(map(len, gi)), len(B.i)]; gv.append(np.array(B.p, float).reshape(-1, 3)); gn.append(np.c_[np.round(np.array(B.n, float).reshape(-1, 3) * 127), np.array(B.w, float)]); gi.append(np.array(B.i + [i for l in B.lid.values() for i in l], int))
    row.append([[next(k for k, P in enumerate(order) if P.name == n), len(l)] for n, l in (bits[b].lid if b in bits else {}).items()])      # lids of the openings, place by place
    blocks.append(row)
no_tree = unary_union([Polygon(np.array(b["p"]).reshape(-1, 2) / 100).buffer(0) for b in bridges] + [g for P in places for g in (P.pits, P.lows)]); no_bin = unary_union([P.pits for P in places]); shapely.prepare(no_tree); shapely.prepare(no_bin)
for i in range(NI):                                           # the laser took railings and lorries on bridges for bushes; nothing stands on stairs
    for j in range(NJ):
        D = chunk(i, j); t = D["trees"].reshape(-1, 4) / 100; gone = np.flatnonzero(shapely.contains_xy(no_tree, t[:, 0], t[:, 1]))
        if len(gone): extra[i, j]["trees"] = gone.tolist()
        for k, l in D["props"].items():
            m = [n for n, v in enumerate(l) if k in ("bin", "bench", "lamp", "hydrant", "bollard", "post", "car") and no_bin.contains(Point(v[0] / 100, v[1] / 100))]
            if m: extra[i, j].setdefault("props", {})[k] = m
# bus stops: OpenStreetMap has many of them in the middle of the road, with the shelter in a lane. They go to the side, two of a pair to opposite ones
ROAD = [(l, w) for l, cl, _, w in roads if cl in ("secondary", "tertiary", "residential", "unclassified", "living_street", "service")]; rtree = shapely.STRtree([l for l, _ in ROAD]); stops = []; moved = dropped = 0
for i in range(W["ni"]):
    for j in range(W["nj"]):
        D = chunk(i, j); homes = [Polygon(np.array(b["p"][0]).reshape(-1, 2) / 100).buffer(0) for b in D["b"] if b["p"] and len(b["p"][0]) > 5]; htree = shapely.STRtree(homes)
        for k, (x, z, a) in enumerate(D["props"].get("bus", [])):
            c = Point(x / 100, z / 100); l, w = min((ROAD[q] for q in rtree.query(c.buffer(12)) if ROAD[q][1] > 4.5), key=lambda q: q[0].distance(c), default=(None, 0))
            if l is None: continue
            t = l.project(c); f = l.interpolate(t); off = l.distance(c); back = Point(x / 100 - math.cos(a / 1000) * 1.95, z / 100 - math.sin(a / 1000) * 1.95)
            if off > w / 2 + .4 and l.distance(back) > w / 2 + .3: continue      # neither the pole nor the shelter stands on the road
            q, e = l.interpolate(max(0, t - 1)), l.interpolate(min(l.length, t + 1)); d = np.array([e.x - q.x, e.y - q.y]); d /= np.linalg.norm(d); m = np.array(l.interpolate(t).coords[0]); best = []
            for side in (1, -1):
                n = np.array([-d[1], d[0]]) * side; o = m + n * (w / 2 + .7); room = Polygon([o + d * 1.8 - n * .3, o - d * 1.8 - n * .3, o - d * 1.8 + n * 2.2, o + d * 1.8 + n * 2.2])
                if any(homes[h].intersects(room) for h in htree.query(room)) or any(ROAD[h][0].distance(room) < ROAD[h][1] / 2 for h in rtree.query(room.buffer(8)) if ROAD[h][0] is not l) or no_tree.intersects(room): continue
                best.append((off > 1 and (np.array([x / 100, z / 100]) - m) @ n < 0, sum(1 for s, n_ in stops if math.dist(s, m) < 70 and n_ @ n > .5), side < 0, o, n))
            extra[i, j].setdefault("props", {}).setdefault("bus", []).append(k)
            if not best: dropped += 1; continue
            _, _, _, o, n = min(best, key=lambda v: v[:3]); stops.append((m, n)); moved += 1; extra[i, j].setdefault("stops", []).append([cm(o[0]), cm(o[1]), round(math.atan2(-n[1], -n[0]) * 1000)])
print("bus stops moved to the side", moved, "without room", dropped)
print("trees taken out", sum(len(v.get("trees", [])) for v in extra.values()), "props taken out", [v["props"] for v in extra.values() if "props" in v])
ids = {n: k for k, n in enumerate(W["names"])}; G = W["graph"]; G["e"] = [e for e in G["e"] if len(e) < 6]; nodes = {}
for a, b, _, _, p in G["e"]: nodes[tuple(p[:2])] = a; nodes[tuple(p[-2:])] = b
way = [p for r in W["roads"] if r[1] == ids["Dammstrasse"] for p in [np.array(r[3]).reshape(-1, 2)]]; one = min(way, key=lambda p: math.dist(p[-1] / 10, (-219.8, -234.2))); two = min(way, key=lambda p: math.dist(p[0] / 10, (-243.9, -198.9)))
line = np.r_[one[:-1], [(-2184, -2345), (-2217, -2300), (-2405, -2034), (-2440, -1986)], two[1:]]; G["e"].append([nodes[tuple(int(v) for v in one[0])], nodes[tuple(int(v) for v in two[-1])], 6.1, ids["Dammstrasse"], [int(v) for v in line.ravel()], 1])
def middle(l, g):                                             # the line of a street that runs beside the middle of a narrow bridge moves there, fading out over 15 m; None if there is room for both lanes
    s = [t for t in np.arange(0, l.length, .5) if g.contains(l.interpolate(t))]; off = []
    if len(s) < 10 or l.interpolate(s[0]).distance(l.interpolate(s[-1])) < 5: return None
    def across(t): p, q = l.interpolate(max(t - .5, 0)), l.interpolate(min(t + .5, l.length)); u = np.array([q.x - p.x, q.y - p.y]); u /= np.linalg.norm(u); return l.interpolate(t), np.array([-u[1], u[0]])
    for t in s[4:-4]:
        p, n = across(t); c = LineString([(p.x - n[0] * 12, p.y - n[1] * 12), (p.x + n[0] * 12, p.y + n[1] * 12)]).intersection(g); c = min([q for q in getattr(c, "geoms", [c]) if q.length], key=lambda q: q.distance(p)); a, b = [np.dot(np.array(q) - (p.x, p.y), n) for q in (c.coords[0], c.coords[-1])]; mid = (a + b) / 2; off.append(math.copysign(min(abs(mid), max(0, 2.3 - min(-a, b))), mid))
    m = float(np.median(off))
    if abs(m) < .3: return None
    out = []
    for t in sorted({0, l.length, *[l.project(Point(q)) for q in l.coords], *np.arange(1, l.length - .5, 3)}): p, n = across(t); d = max(s[0] - t, t - s[-1], 0); k = max(0, 1 - d / min(15, max(s[0] if t < s[0] else l.length - s[-1], .1))); out += [round((p.x + n[0] * m * k) * 10), round((p.y + n[1] * m * k) * 10)]
    return m, out
for e in G["e"]:
    l = LineString(np.array(e[4]).reshape(-1, 2) / 10)
    for d in bridges:
        if d["n"] != "jetty" and (r := middle(l, Polygon(np.array(d["p"][0] if isinstance(d["p"][0], list) else d["p"]).reshape(-1, 2) / 100).buffer(0))): print(f"street moved {r[0]:.1f} m towards the middle of the bridge", d["n"], l.centroid); e[4] = r[1]; l = LineString(np.array(e[4]).reshape(-1, 2) / 10)
def slim(p):                                                  # as in js/chunk-worker.js: narrow buildings are drawn with the garden walls
    c = np.array(p, float).reshape(-1, 2); d = np.roll(c, 1, 0); A = abs((d[:, 0] * c[:, 1] - c[:, 0] * d[:, 1]).sum()); P = np.hypot(*(c - d).T).sum(); return A < 130 * P and P * P / 2 > 14 * A
W["count"]["town"] = [0, 0, 0]                                # corners of walls, roofs and garden walls: js/town.js reserves room for them
for i in range(NI):
    for j in range(NJ):
        D = chunk(i, j); X = extra.get((i, j), {}); thin = [bool(b["p"]) and slim(b["p"][0]) for b in D["b"]]; wl = D["walls"].reshape(-1, 8); nt = wl[:, 7] % 10000; T_ = np.array([thin[b] for b in wl[:, 0]], bool); rings = [r for k, q in enumerate(D["gw"]) for r in (X["gw"][k] if X and k in X["gw"] else [q])]
        W["count"]["town"] = [int(a + b) for a, b in zip(W["count"]["town"], (nt[~T_].sum() * 3 + sum(120 for _ in X.get("cut", {})), len(D["rt"]) // 3, nt[T_].sum() * 3 + sum((len(r) - 1) // 3 * 9 for r in rings) + 6 * (len(X.get("quads", [])) + len(X.get("wood", []))) + (len(D["rt"]) // 3 if any(thin) else 0) // 20))]
print("corners of walls, roofs, garden walls", W["count"]["town"])
json.dump(W, open(f"{OUT}/world.json", "w"), separators=(",", ":"), ensure_ascii=False)
cat = lambda l, t: np.concatenate([np.asarray(a).reshape(-1) for a in l]).astype(t) if l else np.zeros(0, t)
head.update(blocks=blocks, feet=[[cm(v) for q in l for v in q] for P in places for l in P.d.get("feet", [])], chunks={f"{i}_{j}": v for (i, j), v in extra.items()})
size = pack(f"{OUT}/levels.bin", head, dict(gv=cat(gv, "<f4"), sfv=cat(pool["sfloorv"], "<f4"), swv=cat(pool["swallv"], "<f4"), sdv=cat([np.array(list(DS.v))], "<f4"), fixi=(changed[:, 0] * NX + changed[:, 1]).astype("<i4"), p=cat(pool["p"], "<f4"), i=cat(pool["i"], "<u2"), u=cat(pool["u"], "<i2"), n=cat(pool["n"], "<i1"), c=cat(pool["c"], "<u1"), l=cat(pool["l"], "<u1"),
    gi=cat(gi, "<u2"), gn=cat(gn, "<i1"), sfi=cat(pool["sfloori"], "<u2"), swi=cat(pool["swalli"], "<u2"), sdi=cat([DS.i], "<u2"), sfk=cat(pool["sfloork"], "<u1"), fixh=np.round(GRID[changed[:, 0], changed[:, 1]] * 100).astype("<i2")))
print("bridges", len(bridges), "blocks", len(blocks), "heights changed", len(changed), "rails", sum(len(v["rails"]) for v in extra.values()), "quads", sum(len(v["quads"]) for v in extra.values()), "corners", count["v"], "triangles", count["i"] // 3, "levels.bin", os.path.getsize(f"{OUT}/levels.bin") // 1000, "kB of", size // 1000)
