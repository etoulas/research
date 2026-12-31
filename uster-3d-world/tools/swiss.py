"""Swisstopo sources: terrain, surface model, aerial photo, surveyed buildings, in the frame of frame.py."""
import csv, math, re, collections
from concurrent.futures import ProcessPoolExecutor
import numpy as np, shapely
from shapely.geometry import Polygon
from shapely.ops import unary_union
import mapbox_earcut as earcut
csv.field_size_limit(10**9)
from frame import E0, N0, X0, X1, Z0, Z1, inside
KM = [(e, n) for e in range(int(E0 + X0) // 1000, int(E0 + X1) // 1000 + 1) for n in range(int(N0 - Z1) // 1000, int(N0 - Z0) // 1000 + 1)]; SHEETS = ("31", "32", "33", "34")

def raster(d, kind, res, bands=1):
    """mosaic over the whole map, row 0 = north"""
    import rasterio
    from rasterio.enums import Resampling
    from rasterio.windows import from_bounds
    n, m = int((X1 - X0) / res), int((Z1 - Z0) / res); out = np.full((m, n) if bands == 1 else (m, n, bands), np.nan if bands == 1 else 0, np.float32 if bands == 1 else np.uint8)
    W, T = E0 + X0, N0 - Z0
    for e, k in KM:
        f = {"img": f"swissimage-dop10_2025_{e}-{k}_0.1_2056.tif", "dtm": f"swissalti3d_2026_{e}-{k}_0.5_2056_5728.tif", "dsm": f"swisssurface3d-raster_2024_{e}-{k}_0.5_2056_5728.tif"}[kind]
        c0, c1 = max(0, math.ceil((e * 1000 - W) / res - .5)), min(n, math.ceil((e * 1000 + 1000 - W) / res - .5)); r0, r1 = max(0, math.ceil((T - k * 1000 - 1000) / res - .5)), min(m, math.ceil((T - k * 1000) / res - .5))
        if c1 <= c0 or r1 <= r0: continue
        with rasterio.open(f"{d}/{f}") as s:
            b = [W + c0 * res, T - r1 * res, W + c1 * res, T - r0 * res]
            a = s.read(list(range(1, bands + 1)) if bands > 1 else 1, window=from_bounds(*b, s.transform), boundless=False, out_shape=((bands,) if bands > 1 else ()) + (r1 - r0, c1 - c0), resampling=Resampling.average if bands > 1 else Resampling.bilinear)
        if bands > 1: a = np.moveaxis(a, 0, -1)
        else: a = np.where(a < -1000, np.nan, a)
        out[r0:r1, c0:c1] = a
    return out

def tris(wkt):
    v = np.fromstring(re.sub(r"[A-Za-z(),]", " ", wkt), sep=" ").reshape(-1, 3)
    if wkt.startswith("TIN"): t = v.reshape(-1, 4, 3)[:, :3]
    else:                                                         # MULTIPOLYGON of possibly larger rings: fan them
        t = []
        for ring in re.findall(r"\(([^()]+)\)", wkt):
            p = np.fromstring(ring.replace(",", " "), sep=" ").reshape(-1, 3)[:-1]; t += [[p[0], p[i], p[i + 1]] for i in range(1, len(p) - 1)]
        t = np.array(t).reshape(-1, 3, 3)
    t = t.copy(); t[..., 0] -= E0; t[..., 1] = N0 - t[..., 1]
    return t[:, :, [0, 2, 1]]                                      # x east, y up, z south

def buildings(d, base_h):
    U = collections.defaultdict(lambda: dict(roof=[], wall=[], art="", name=None, egid=None))
    for l in ("Roof", "Wall"):
        for s in SHEETS:
            for i, r in enumerate(csv.DictReader(open(f"{d}/csv/{l}{s}.csv", encoding="utf-8-sig"))):
                if r["OBJEKTART"] == "Unterirdisches Gebaeude" or not r["SHAPE"] or "EMPTY" in r["SHAPE"]: continue
                u = U[r["GEBAEUDEEINHEIT"] or r["UUID"]]; u["art"] = r["OBJEKTART"]; u["name"] = r["NAME_KOMPLETT"] or u["name"]; u["egid"] = r["EGID"] or u["egid"]
                t = tris(r["SHAPE"]); t[..., 1] -= base_h; u["roof" if l == "Roof" else "wall"].append(t)
    with ProcessPoolExecutor(4) as ex: return [u for u in ex.map(unit, U.values(), chunksize=40) if u]

def unit(u):
    if not u["roof"]: return None
    R = np.concatenate(u["roof"]); n = np.cross(R[:, 1] - R[:, 0], R[:, 2] - R[:, 0]); L = np.linalg.norm(n, axis=1); k = L > 1e-4; R, n, L = R[k], n[k], L[k]
    if not len(R): return None
    up = n[:, 1] / L; f = up < 0; R[f] = R[f][:, [0, 2, 1]]; up = np.abs(up)
    fp = unary_union([Polygon(t[:, [0, 2]]).buffer(.02) for t, q in zip(R, up) if q > .1])
    if fp.is_empty or fp.area < 5 or not (inside(*fp.bounds[:2], 4) and inside(*fp.bounds[2:], 4)): return None
    flat = float((L * up)[up > .985].sum() / max((L * up).sum(), 1e-6)); W = walls(np.concatenate(u["wall"])) if u["wall"] else []
    return dict(roof=R, walls=W, fp=fp.simplify(.15), flat=flat, art=u["art"], name=u["name"], egid=u["egid"], top=float(R[..., 1].max()), eave=float(np.median([w["top"] for w in W])) if W else float(R[..., 1].min()),
                bottom=min(w["bot"] for w in W) if W else None)

def walls(T):
    """merge wall triangles into flat, outward facing panels with (u along, y) coordinates"""
    n = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); L = np.linalg.norm(n, axis=1); k = L > 1e-3; T, n, L = T[k], n[k], L[k]
    n = n / L[:, None]; k = np.abs(n[:, 1]) < .2; T, n, L = T[k], n[k], L[k]
    if not len(T): return []
    c = T.mean(1); o = np.average(c, axis=0, weights=L); sign = 1 if (np.einsum("ij,ij->i", n, c - o) * L).sum() > 0 else -1; n = n * sign
    A = np.arctan2(n[:, 2], n[:, 0]); G = collections.defaultdict(list); keys = []
    for i in np.argsort(-L):                                       # greedy clustering by direction and plane offset
        off = c[i, 0] * math.cos(A[i]) + c[i, 2] * math.sin(A[i])
        for j, (a, m) in enumerate(keys):
            if abs(math.remainder(A[i] - a, 2 * math.pi)) < .035 and abs(c[i, 0] * math.cos(a) + c[i, 2] * math.sin(a) - m) < .08: G[j].append(i); break
        else: keys.append((A[i], off)); G[len(keys) - 1].append(i)
    out = []
    for j, idx in G.items():
        a, m = keys[j]; nx, nz = math.cos(a), math.sin(a); tx, tz = -nz, nx          # outward = (dz, -dx) for travel d
        P = [Polygon(np.column_stack([T[i][:, 0] * tx + T[i][:, 2] * tz, T[i][:, 1]])) for i in idx]
        g = unary_union([p.buffer(.01, join_style="mitre") for p in P if p.is_valid and p.area > 1e-4]).simplify(.07)
        for p in ([g] if g.geom_type == "Polygon" else getattr(g, "geoms", [])):
            if p.geom_type != "Polygon" or p.area < .25: continue
            u0, y0, u1, y1 = p.bounds; W = u1 - u0; xy = np.array(p.exterior.coords)
            ends = [xy[xy[:, 0] < u0 + .1][:, 1].max(), xy[xy[:, 0] > u1 - .1][:, 1].max()]
            rings = [np.array(r.coords)[:-1] for r in [p.exterior, *p.interiors]]; v = np.concatenate(rings); ix = earcut.triangulate_float64(v, np.cumsum([len(r) for r in rings]).astype(np.uint32))
            tri = v[ix].reshape(-1, 3, 2) - [u0, 0]
            out.append(dict(a=(nx * m + tx * u0, nz * m + tz * u0), c=(nx * m + tx * u1, nz * m + tz * u1), n=(nx, nz), W=W, bot=y0, top=(min(ends) if min(ends) > y0 + 1 else max(ends)) + (max(0, y1 - max(min(ends), y0) - 1.2) * .5 if W > 5 else 0), peak=y1, tri=tri))
    return out

