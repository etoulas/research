"""The shared map frame and the official survey polygons in that frame.
Local frame: origin = Uster station, x = east, z = south (metres), y = up (metres above the station).
All horizontal coordinates come from Swiss LV95 (EPSG:2056)."""
import os, json, pickle
import numpy as np, shapely
from shapely.geometry import shape, Polygon
from shapely.affinity import affine_transform

E0, N0 = 2696659.18, 1245227.60
X0, X1, Z0, Z1 = -2560, 2048, -1536, 2048          # map edges; everything else is derived from these
CHUNK = 512                                         # metres; the map is NI x NJ chunks
NI, NJ = (X1 - X0) // CHUNK, (Z1 - Z0) // CHUNK
EDGE = 94                                           # players are kept this far inside
W2, H2 = (X1 - X0) * 2, (Z1 - Z0) * 2               # size of the half-metre rasters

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

def terrain(d):
    """the published height grid in metres (row 0 = north) and its cell size"""
    import gzip
    out = []
    for k in (0, 1):
        b = gzip.decompress(open(f"{d}/terrain_{k}.bin", "rb").read()); n = int.from_bytes(b[:4], "little"); h = json.loads(b[4:4 + n]); t, o, l = h["sec"]["h"]
        out.append(np.frombuffer(b, "<" + t, l, 4 + n + o).reshape(h["nz"], h["nx"]).astype(np.int64).cumsum(0).cumsum(1) / 100)
    return np.concatenate(out), h["cell"]
