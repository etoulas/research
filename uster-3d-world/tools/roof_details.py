"""What stands on the roofs: chimneys, vents and technical boxes from raw laser points, solar panels from the summer photo of 2026.
Everything is measured. A registered solar plant that the photo does not show is left out. Used by build_details.py; by itself it prints numbers.
usage: roof_details.py DETAILS_DIR DATA_DIR SWISSTOPO_DIR      (output of fetch_details.py, finished map, output of fetch_swisstopo.sh)"""
import sys, os, json, pickle, math
import numpy as np, shapely, cv2
from shapely import STRtree
from multiprocessing import get_context
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import frame as F
box = lambda n: np.ones((n, n), "u1")
close = lambda m, n: cv2.morphologyEx(m, cv2.MORPH_CLOSE, box(n)); open_ = lambda m, n: cv2.morphologyEx(m, cv2.MORPH_OPEN, box(n)); grow = lambda m, n: cv2.dilate(m, box(2 * n + 1)); shrink = lambda m, n: cv2.erode(m, box(2 * n + 1))

def town(data, x0=F.X0, z0=F.Z0, x1=F.X1, z1=F.Z1):
    """map pieces that touch this area: [(i, j, k, building)], their outlines, roof triangles in metres, building of each triangle"""
    B, P, T, O = [], [], [], []
    for i in range(F.NI):
        for j in range(F.NJ):
            cx, cz = F.X0 + (i + .5) * F.CHUNK, F.Z0 + (j + .5) * F.CHUNK
            if cx + 300 < x0 or cx - 300 > x1 or cz + 300 < z0 or cz - 300 > z1: continue
            d = F.unpack(f"{data}/c_{i}_{j}.bin"); n = len(B); t = d["rt"].reshape(-1, 3, 3) / 80. + [cx, 0, cz]; p = [shapely.Polygon(np.array(b["p"][0]).reshape(-1, 2) / 100).buffer(0) if b["p"] else shapely.Point(1e9, 1e9) for b in d["b"]]
            c = t.mean(1); o = np.full(len(t), -1); q = STRtree(p).query(shapely.points(c[:, 0], c[:, 2]), predicate="intersects"); o[q[0]] = q[1] + n; B += [(i, j, k, b) for k, b in enumerate(d["b"])]; P += p; T.append(t); O.append(o)
    return B, P, np.concatenate(T), np.concatenate(O)
def long_side(p):                                             # direction of the longest wall
    c = shapely.get_coordinates(p.exterior if p.geom_type == "Polygon" else p.convex_hull.exterior); v = np.diff(c, axis=0); v = v[np.argmax(np.hypot(*v.T))]; return math.atan2(v[1], v[0])

# ---------------------------------------------------------------- shapes in the laser points
RES, N, C = .1, 10000, 2                                      # cells of 10 cm on a tile of 1 km, shapes are found on cells of 20 cm
def raster(T, O, x0, z0):
    """height of the highest roof and its building"""
    roof, own = np.full((N, N), np.nan, "f4"), np.full((N, N), -1, "i4")
    for t, k in zip(T, O):
        a = (t[:, [0, 2]] - [x0, z0]) / RES; lo = np.maximum(np.floor(a.min(0)).astype(int), 0); hi = np.minimum(np.ceil(a.max(0)).astype(int) + 1, N)
        if (hi <= lo).any(): continue
        X, Z = np.meshgrid(np.arange(lo[0], hi[0]) + .5, np.arange(lo[1], hi[1]) + .5); (ax, az), (bx, bz), (cx, cz) = a; D = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz)
        if abs(D) < 1e-6: continue
        u = ((bz - cz) * (X - cx) + (cx - bx) * (Z - cz)) / D; v = ((cz - az) * (X - cx) + (ax - cx) * (Z - cz)) / D; w = 1 - u - v; y = (u * t[0, 1] + v * t[1, 1] + w * t[2, 1]).astype("f4")
        s = np.s_[lo[1]:hi[1], lo[0]:hi[0]]; g = (np.minimum(np.minimum(u, v), w) > -1e-3) & ~(roof[s] >= y); roof[s][g] = y[g]; own[s][g] = k
    return roof, own
def tops(job):
    """one laser tile: [x, z, height of the roof below, direction, length, width, height, piece i, j, building, flat roof?, darkness in the photo, laser points]"""
    import laspy, rasterio
    (e, n), src, data, photos = job; x0, z0 = e * 1000 - F.E0, F.N0 - (n + 1) * 1000; B, P, T, O = town(data, x0, z0, x0 + 1000, z0 + 1000); roof, own = raster(T, O, x0, z0); M = N // C; near = []
    with laspy.open(f"{src}/laz/swisssurface3d_2024_{e}-{n}_2056_5728.copc.laz") as f:
        for c in f.chunk_iterator(4_000_000):
            k = np.isin(np.asarray(c.classification), (1, 6)); X = ((np.asarray(c.x)[k] - e * 1000) / RES).astype("i4").clip(0, N - 1); Z = (((n + 1) * 1000 - np.asarray(c.y)[k]) / RES).astype("i4").clip(0, N - 1); r = roof[Z, X]; m = np.isfinite(r); near.append(np.c_[X[m], Z[m], np.asarray(c.z)[k][m] - r[m]].astype("f4"))
    a = np.concatenate(near); X, Z, d = a[:, 0].astype(int), a[:, 1].astype(int), a[:, 2] - float(np.median(a[:, 2]))      # the median is the height of the station
    top, plain = np.zeros((M, M), "f4"), np.zeros((M, M), "u1"); m = (d > .35) & (d < 4.5); np.maximum.at(top, (Z[m] // C, X[m] // C), d[m]); k = np.abs(d) < .3; plain[Z[k] // C, X[k] // C] = 1
    high = np.nan_to_num(roof, nan=-1e3).reshape(M, C, M, C).max((1, 3)); count, lab, stats, _ = cv2.connectedComponentsWithStats((close((top > 0).astype("u1"), 3) | (top > 0)).astype("u1"), connectivity=8); order = np.argsort(lab[Z[m] // C, X[m] // C], kind="stable"); L = lab[Z[m] // C, X[m] // C][order]; Q = np.c_[X[m], Z[m], d[m]][order]; cut = np.searchsorted(L, np.arange(count + 1))
    img = cv2.cvtColor(rasterio.open(f"{photos}/swissimage-dop10_2025_{e}-{n}_0.1_2056.tif").read([1, 2, 3], out_shape=(3, M, M)).transpose(1, 2, 0), cv2.COLOR_RGB2LAB)[..., 0]; tall = np.full(len(B), -1e3); np.maximum.at(tall, O[O >= 0], T[O >= 0][:, :, 1].max(1)); out = []
    for i in range(1, count):
        x, z, w, h, _ = stats[i]; p = Q[cut[i]:cut[i + 1]]
        if max(w, h) * .2 > 8 or min(w, h) * .2 < .35 or len(p) < 5 or p[:, 2].max() < .5: continue
        R = 30; g = np.s_[max(z - 4, 0):z + h + 4, max(x - 4, 0):x + w + 4]; far = np.s_[max(z - R, 0):z + h + R, max(x - R, 0):x + w + R]; me = (lab[g] == i).astype("u1"); ring = (grow(me, 3) > 0) & (grow(me, 1) == 0); on = high[g] > -900
        if not ring.any() or on[ring].mean() < .75 or (plain[g] > 0)[ring].sum() < .75 * max(1, ((plain[g] > 0) | (top[g] > 0))[ring].sum()): continue      # the roof around it must be where the map has it
        mz, mx = int(np.median(p[:, 1])), int(np.median(p[:, 0])); o = int(own[mz, mx])
        if o < 0 or B[o][3]["s"] == 7: continue
        under = roof[p[:, 1].astype(int), p[:, 0].astype(int)]; t = float(np.percentile(p[:, 2] + under, 92)); around = high[g][(grow(me, 3) > 0) & on]
        if t < around.max() + .35: continue                   # as high as the roof beside it: the edge between two parts of a house
        level = around.max() - around.min() < .3
        if level and ((grow(me, 4) > 0) & ~on).any(): continue      # railings and gutters at the edge of a flat roof
        if level and high[far].max() > around.max() + 2 and own[z * C, x * C] == o: continue      # a terrace beside a higher storey: tables and parasols are nobody's business
        A = long_side(P[o]); turn = np.array([[math.cos(A), math.sin(A)], [-math.sin(A), math.cos(A)]]); body = p[p[:, 2] > .35 * p[:, 2].max()]; l = (body[:, :2] + .5) * RES @ turn.T; lo, up = np.percentile(l, 3, 0), np.percentile(l, 97, 0); size = up - lo + .08; mid = (lo + up) / 2 @ turn; base = float(under.min())
        cells = len(np.unique(((l - lo + .04) / .25).astype(int) @ [1, 1000])) * .0625 / (size[0] * size[1])      # how much of the shape the points really cover
        if np.ptp(under) > 1.3 or t - base > 4.2 or (size.min() < .5 and size.max() > 1.5) or (size.max() > 1.8 and cells < .6): continue      # across two roofs, railings, ropes of antennas, furniture
        out.append((mid[0] + x0, mid[1] + z0, base, A, size[0], size[1], t - base, *B[o][:3], level, float(np.median(img[z:z + h, x:x + w][me[4 if z >= 4 else z:, 4 if x >= 4 else x:][:h, :w] > 0])), len(p)))
    return out

# ---------------------------------------------------------------- solar panels in the photo
EDGE, PER_KW = 3, 5.2                                         # metres around the house in its photo; square metres of panel for one kilowatt
def solar_houses(src, data):
    """{(i, j, k): [kilowatts, outline, roof triangles]} of the registered plants"""
    B, P, T, O = town(data); tree = STRtree(P); order = np.argsort(O, kind="stable"); cut = np.searchsorted(O[order], np.arange(len(B) + 1)); H = {}
    for x, z, kw, _ in json.load(open(f"{src}/plants.json")):
        p = shapely.Point(x, z); q = int(tree.nearest(p))
        if P[q].distance(p) < 15: H.setdefault(B[q][:3], [0, P[q], T[order[cut[q]:cut[q + 1]]]])[0] += kw
    return H
def faces(T):
    """roof triangles joined to planes y = a x + b z + c"""
    out = []
    for t in T:
        n = np.cross(t[1] - t[0], t[2] - t[0])
        if abs(n[1]) < 1e-3: continue
        a, b = -n[0] / n[1], -n[2] / n[1]; c = t[0, 1] - a * t[0, 0] - b * t[0, 2]; m = t.mean(0); p = next((p for p in out if abs(p[0] - a) < .06 and abs(p[1] - b) < .06 and abs(p[0] * m[0] + p[1] * m[2] + p[2] - m[1]) < .15), None)
        if p: p[3].append(t)
        else: out.append((a, b, c, [t]))
    return out
def rects(m, cell, least, most=24):
    """covers a mask with few rectangles, the largest first"""
    out = []; m = m.copy()
    while len(out) < most:
        h = np.zeros(m.shape[1], int); best = (0,)
        for y in range(m.shape[0]):
            h = np.where(m[y], h + 1, 0); st = []
            for x, v in enumerate([*h.tolist(), 0]):
                s = x
                while st and st[-1][1] >= v:
                    s, u = st.pop()
                    if u * (x - s) > best[0]: best = (u * (x - s), s, y - u + 1, x - s, u)
                st.append((s, v))
        if best[0] * cell * cell < least or min(best[3], best[4]) * cell < .7: break
        _, x, y, w, h_ = best; out.append((x * cell, y * cell, w * cell, h_ * cell)); m[y:y + h_, x:x + w] = False
    return out
def onto(c, x0, z0, r, photos):
    """how far the photo on the roofs of the game shows these panels beside their place, in cells: houses lean in it, up to 2,2 m"""
    import rasterio
    h, w = c.shape; e, n = int((x0 + F.E0) // 1000), int((F.N0 - z0) // 1000); u, v = (x0 + F.E0 - e * 1000) * 10, ((n + 1) * 1000 - F.N0 + z0) * 10; k = r * 10; W = int(w * k), int(h * k)
    if u + W[0] > 10000 or v + W[1] > 10000: return 0, 0      # on the edge of two photos
    im = rasterio.open(f"{photos}/swissimage-dop10_2025_{e}-{n}_0.1_2056.tif").read([1, 2, 3], window=((int(v), int(v) + W[1]), (int(u), int(u) + W[0]))).transpose(1, 2, 0); lab = cv2.cvtColor(cv2.GaussianBlur(cv2.resize(im, (w, h), interpolation=cv2.INTER_AREA), (0, 0), .1 / r), cv2.COLOR_RGB2LAB).astype("f4")
    f = np.clip(-(lab[..., 0] - np.median(lab[..., 0])) * .5 - (lab[..., 2] - 128), -30, 30); rim = (grow(c, round(.6 / r)) > 0) & (c == 0); K = (c / c.sum() - rim / rim.sum()).astype("f4"); m = round(2.2 / r); s = cv2.matchTemplate(cv2.copyMakeBorder(f, m, m, m, m, cv2.BORDER_REPLICATE), K, cv2.TM_CCORR); y, x = np.mgrid[-m:m + 1, -m:m + 1]; s = s - 2 * np.hypot(x, y) * r
    j = np.unravel_index(np.argmax(s), s.shape); return (int(j[1]) - m, int(j[0]) - m) if s[j] > 7 else (0, 0)      # not to be seen there: built later
def panels(job):
    """one house: [x, z, height, direction, length, width, slope to x, slope to z]"""
    key, kw, P, T, path, photos = job; cv2.setNumThreads(1); im = cv2.imread(path); r = .1
    if im is None: return key, None
    if im.shape[0] * im.shape[1] > 250_000: im = cv2.resize(im, None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA); r = .2
    k = round(.2 / r) ; x0, z0 = P.bounds[0] - EDGE, P.bounds[1] - EDGE; h, w = im.shape[:2]; L, A, B = [c.astype("f4") for c in cv2.split(cv2.GaussianBlur(cv2.cvtColor(im, cv2.COLOR_BGR2LAB), (0, 0), .5 * k))]; A -= 128; B -= 128
    pl = faces(T); H = np.full((h, w), -1); Y = np.full((h, w), -1e9, "f4"); X, Z = np.meshgrid((np.arange(w) + .5) * r + x0, (np.arange(h) + .5) * r + z0)
    for i, (a, b, c, ts) in enumerate(pl):
        m = np.zeros((h, w), "u1")
        for t in ts: cv2.fillConvexPoly(m, np.round((t[:, [0, 2]] - [x0, z0]) / r * 16).astype("i4"), 1, shift=4)
        y = (a * X + b * Z + c).astype("f4"); g = (m > 0) & (y > Y); H[g] = i; Y[g] = y[g]
    on = (H >= 0).astype("u1")
    if not on.any(): return key, None
    # the bluest and darkest part of the roof, as large as the registered power needs; a little more or less where the shape is cleaner that way
    want = min(kw * PER_KW, on.sum() * r * r * .9); f = np.where(L > 16, -B + .12 * (np.median(L[on > 0]) - L) - .35 * np.maximum(A, 0), -99.).astype("f4"); f = cv2.blur(f, (2 * k + 1, 2 * k + 1)); inner = shrink(on, k); gap = 2 * k + 1 if want < 120 else 5 * k + 1; best = None; s = 3 * k
    for dy, dx in [(0, 0)] + [(y, x) for y in (-s, 0, s) for x in (-s, 0, s) if y or x]:      # roofs stand up to 0,8 m beside their place in the photo
        g = cv2.warpAffine(inner, np.float32([[1, 0, dx], [0, 1, dy]]), (w, h)); v = np.sort(f[g > 0])[::-1]
        for more in (.7, .85, 1., 1.2, 1.4):
            n = int(want * more / r / r)
            if n >= len(v): continue
            c = g * (f >= max(v[n], 3.)); raw = c.sum(); c = open_(close(c, gap), 4 * k) * g; a = int(c.sum())
            if a * r * r < 3 or a == g.sum(): continue
            q = f[c > 0].mean() - f[(g > 0) & (c == 0)].mean(); score = q * a / max(raw, a) - 14 * abs(math.log(a * r * r / want)) - .17 * math.hypot(dx, dy) * 2 / k
            if best is None or score > best[0]: best = (score, c, dx, dy, q)
    if best is None or best[4] < 5: return key, None
    _, c, dx, dy, _ = best; n, lab = cv2.connectedComponents(c); rest = f[(on > 0) & (c == 0)]; rest = np.median(rest) if len(rest) else 0; me = [f[lab == i].mean() - rest for i in range(1, n)]
    for i, v in enumerate(me):
        if v < .6 * max(me): c[lab == i + 1] = 0              # a dark corner beside real panels
    if c.sum() * r * r < .45 * want: return key, None         # the photo does not show what is registered
    c = cv2.warpAffine(c, np.float32([[1, 0, -dx], [0, 1, -dy]]), (w, h)); dx, dy = onto(c, x0, z0, r, photos); c = cv2.warpAffine(c, np.float32([[1, 0, dx], [0, 1, dy]]), (w, h)); out = []
    for i, (a, b, y, _) in enumerate(pl):
        m = c * shrink((H == i).astype("u1"), 1)
        if m.sum() * r * r < 1.5: continue
        ang = math.atan2(b, a) if math.hypot(a, b) > .05 else long_side(P); u = np.array([math.cos(ang), math.sin(ang)]); v = np.array([-u[1], u[0]]); zz, xx = np.nonzero(m); q = np.c_[(xx + .5) * r + x0, (zz + .5) * r + z0]; s, t = q @ u, q @ v; cell = .2 if r < .15 else .4; s0, t0 = s.min(), t.min()
        g = np.zeros((int((t.max() - t0) / cell) + 1, int((s.max() - s0) / cell) + 1), int); np.add.at(g, (((t - t0) / cell).astype(int), ((s - s0) / cell).astype(int)), 1); g = close(np.pad(g >= 2, 2).astype("u1"), 3)[2:-2, 2:-2] > 0
        for x, z, l, wd in rects(g, cell, 1.4): m_ = u * (s0 + x + l / 2) + v * (t0 + z + wd / 2); out.append((m_[0], m_[1], a * m_[0] + b * m_[1] + y, ang, l, wd, a, b))
    return key, out

def rows(S, R, H):
    """the laser sees tilted rows of panels on flat roofs too: no boxes for them. Where the photo showed none, two or more such rows are the panels"""
    low = lambda s: s[6] < 1.15 and max(s[4:6]) > 1.4 and min(s[4:6]) > .55; by = {}
    for s in S:
        if s[7:10] in H and low(s): by.setdefault(s[7:10], []).append(s)
    gone = set()
    for k, L in by.items():
        near = [s for s in L if any(math.hypot(max(abs((s[0] - q[0]) * math.cos(q[3]) + (s[1] - q[1]) * math.sin(q[3])) - q[4] / 2, 0), max(abs((s[1] - q[1]) * math.cos(q[3]) - (s[0] - q[0]) * math.sin(q[3])) - q[5] / 2, 0)) < 1.6 for q in R.get(k, []))]; gone.update(map(id, near)); L = [s for s in L if id(s) not in gone and s[10]]
        if len(L) > 1:
            R.setdefault(k, [])
            for x, z, y, a, l, w, h, *_ in L:                 # the raised side looks away from the sun
                long = l > w; t = a + (math.pi / 2 if long else 0); g = .17 * (1 if math.sin(t) < 0 else -1); R[k].append((x, z, y + h * .55, t, w if long else l, l if long else w, g * math.cos(t), g * math.sin(t)))
            gone.update(map(id, L))
    return [s for s in S if id(s) not in gone]
def measure(src, data, photos, jobs=3):
    """(shapes on roofs, panels {house: list}, {house: kilowatts}); kept in SRC/roofs.pkl"""
    p = f"{src}/roofs.pkl"
    if os.path.exists(p): return pickle.load(open(p, "rb"))
    H = solar_houses(src, data)
    with get_context("fork").Pool(jobs) as pool:
        S = [s for r in pool.imap(tops, [(q, src, data, photos) for q in F.KM]) for s in r]; R = dict(pool.imap(panels, [(k, kw, P, T, f"{src}/solar/{'_'.join(map(str, k))}.png", photos) for k, (kw, P, T) in H.items()], chunksize=4))
    R = {k: v for k, v in R.items() if v}; S = rows(S, R, H); r = S, R, {k: v[0] for k, v in H.items()}; pickle.dump(r, open(p, "wb")); return r
if __name__ == "__main__":
    S, R, H = measure(*sys.argv[1:4]); a = np.array([s[4:7] for s in S]); flat = np.array([s[10] for s in S]); print("shapes", len(S), "on flat roofs", int(flat.sum()), "houses", len({s[7:10] for s in S}), "length, width, height", np.percentile(a, [5, 50, 95], axis=0).round(2).tolist())
    q = np.array([sum(p[4] * p[5] * math.sqrt(1 + p[6] ** 2 + p[7] ** 2) for p in R[k]) / (H[k] * PER_KW) for k in R]); print("solar houses", len(H), "found", len(R), "panels", sum(map(len, R.values())), "area / registered", np.percentile(q, [10, 25, 50, 75, 90]).round(2).tolist())
