"""The shared map frame and the official survey polygons in that frame.
Local frame: origin = Uster station, x = east, z = south (metres), y = up (metres above the station).
All horizontal coordinates come from Swiss LV95 (EPSG:2056)."""
import os, json, gzip, pickle
import numpy as np, shapely
from shapely.geometry import shape, Polygon
from shapely.affinity import affine_transform

E0, N0 = 2696659.18, 1245227.60
X0, X1, Z0, Z1 = -2560, 2048, -1536, 2048          # map edges; everything else is derived from these
CHUNK = 512                                         # metres; the map is NI x NJ chunks
NI, NJ = (X1 - X0) // CHUNK, (Z1 - Z0) // CHUNK
EDGE = 94                                           # players are kept this far inside
W2, H2 = (X1 - X0) * 2, (Z1 - Z0) * 2               # size of the half-metre rasters

KM = [(e, n) for e in range(int(E0 + X0) // 1000, int(E0 + X1) // 1000 + 1) for n in range(int(N0 - Z1) // 1000, int(N0 - Z0) // 1000 + 1)]      # kilometre tiles of swisstopo
SHEETS = ("31", "32", "33", "34")                   # quarters of map sheet 1092 with the buildings

def inside(x, z, m=0): return X0 + m <= x <= X1 - m and Z0 + m <= z <= Z1 - m
def box(m=0): return shapely.box(X0 + m, Z0 + m, X1 - m, Z1 - m)
def polys(g):
    if g.is_empty: return []
    if g.geom_type == "Polygon": return [g]
    return [p for q in getattr(g, "geoms", []) for p in polys(q)]
def cached(d, name, fn):
    p = f"{d}/{name}.pkl"
    if os.path.exists(p): return pickle.load(open(p, "rb"))
    r = fn(); pickle.dump(r, open(p, "wb")); return r

# How each surveyed ground type is drawn. Anything not listed is green (gardens, meadows, fields, woods).
ROAD = {"Strasse, Weg"}
WALK = {"Trottoir", "Verkehrsinsel befestigt"}
HARD = {"Veloweg, Fussweg", "Parkplatz", "Hausumschwung befestigt", "Andere befestigte Fläche", "Sportanlage befestigt", "Landwirtschaftsstrasse", "Waldstrasse", "Bahngebiet"}
WATER = {"Fliessgewässer", "See, Weiher", "Wasserbecken"}

def survey(d, layer):
    """[(geometry in the local frame, properties)]"""
    out = []
    for f in json.load(open(f"{d}/{layer}.json")):
        g = affine_transform(shape(f["geometry"]), [1, 0, 0, -1, -E0, N0])
        if "Polygon" in g.geom_type and not g.is_valid: g = g.buffer(0)
        if g.intersects(box(-20)): out.append((g, f["properties"]))
    return out

LAKE_H = 435.19                                      # level of the Greifensee in metres above the sea, from swissALTI3D
def lake(d):
    """outline of the Greifensee with its reeds, and the reeds alone"""
    from shapely.ops import unary_union
    fs = [(affine_transform(shape(f["geometry"]), [1, 0, 0, -1, -E0, N0]).buffer(0), f["properties"]["artzh"]) for f in json.load(open(f"{d}/lake.json"))]; big = unary_union([g.buffer(.05) for g, k in fs if k.startswith("See") and g.area > 1e5])
    reeds = [g for g, k in fs if k == "Schilfgürtel" and g.distance(big) < 1]; whole = unary_union([big, *[g.buffer(.05) for g in reeds]]).buffer(.3, join_style="mitre").buffer(-.35, join_style="mitre"); return Polygon(max(polys(whole), key=lambda p: p.area)), unary_union(reeds)

def pack(path, meta, arrays):
    """gzip of: uint32 length of the JSON head, the head (with array offsets), then the arrays, all 4-byte aligned"""
    sec, blob = {}, b""
    for k, a in arrays.items(): blob += b"\0" * (-len(blob) % 4); sec[k] = [a.dtype.str[1:], len(blob), a.size]; blob += a.tobytes()
    head = json.dumps({**meta, "sec": sec}, separators=(",", ":"), ensure_ascii=False).encode(); head += b" " * (-len(head) % 4)
    with open(path, "wb") as f: f.write(gzip.compress(len(head).to_bytes(4, "little") + head + blob, 9, mtime=0))
    assert os.path.getsize(path) < 2e6, path; return len(head) + len(blob)
def unpack(path):
    b = gzip.decompress(open(path, "rb").read()); n = int.from_bytes(b[:4], "little"); H = json.loads(b[4:4 + n])
    for k, (t, o, l) in H["sec"].items(): H[k] = np.frombuffer(b, dtype="<" + t, count=l, offset=4 + n + o)
    return H
PARTS = 2                                           # terrain_0.bin ...: rows of the height grid from north to south, one file would be too large
def heights(out):
    """the height grid in metres, and the head of the first file"""
    T = [unpack(f"{out}/terrain_{k}.bin") for k in range(PARTS)]; return np.concatenate([t["h"] for t in T]).reshape(T[0]["nz"], T[0]["nx"]).astype(np.int64).cumsum(0).cumsum(1) / 100, T[0]

def still(cover):
    """streams, ponds and basins, without the lake, which has a bed and a surface of its own"""
    return [g for g, p in cover if p["artzh"] in WATER and g.area < 1e5]

def paint(gs, x0, z0, w, h, res):
    """boolean raster of polygons; row 0 = north, pixel (0,0) starts at x0,z0"""
    import cv2
    im = np.zeros((h, w), np.uint8); S = 6; k = (1 << S) / res
    for g in gs:
        for p in polys(g):
            c = [np.round((np.array(r.coords)[:, :2] - [x0, z0]) * k - (1 << S) / 2).astype(np.int32).reshape(-1, 1, 2) for r in (p.exterior, *p.interiors)]
            if len(c) == 1: cv2.fillPoly(im, c, 1, shift=S)
            else:                                       # holes must not erase what is already painted there
                b = [int(np.floor(v)) for v in ((p.bounds[0] - x0) / res, (p.bounds[1] - z0) / res)]; e = [int(np.ceil(v)) + 2 for v in ((p.bounds[2] - x0) / res, (p.bounds[3] - z0) / res)]
                a = [max(b[0] - 1, 0), max(b[1] - 1, 0)]; e = [min(e[0], w), min(e[1], h)]
                if e[0] <= a[0] or e[1] <= a[1]: continue
                t = np.zeros((e[1] - a[1], e[0] - a[0]), np.uint8); cv2.fillPoly(t, [q - np.array([a[0] << S, a[1] << S], np.int32) for q in c], 1, shift=S)
                im[a[1]:e[1], a[0]:e[0]] |= t
    return im.astype(bool)
def distance(m, res):
    """signed distance to the edge in metres, positive inside"""
    import cv2
    if not m.any(): return np.full(m.shape, -99., np.float32)
    u = m.astype(np.uint8); f = lambda a: cv2.distanceTransform(a, cv2.DIST_L2, cv2.DIST_MASK_PRECISE)
    return np.where(m, f(u) - .5, .5 - f(1 - u)).astype(np.float32) * res if not m.all() else np.full(m.shape, 99., np.float32)
