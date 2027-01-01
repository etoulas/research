"""Which walls do street images show, and what stands in front of them? For tools/build_facades.py.
usage: fetch_facades.py OUTDIR DATA_DIR MODEL_DIR      writes walls.json (every wall seen well, with its best images), thumb/ID.jpg and thumb/ID.png (what every pixel shows)
MODEL_DIR has frozen_inference_graph.pb of deeplabv3_mnv2_cityscapes_train (Apache 2.0, github.com/tensorflow/models); needs tensorflow. Mapillary token: see fetch_details.py"""
import sys, os, json, math, time, collections, urllib.parse; import numpy as np, cv2, shapely
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import frame as F
from shapely.strtree import STRtree
from pyproj import Transformer
from concurrent.futures import ThreadPoolExecutor
TURN = math.radians(.93)                                      # true north against the north of the map, in Uster
T, I = Transformer.from_crs(2056, 4326, always_xy=True), Transformer.from_crs(4326, 2056, always_xy=True)
def get(path, **k):
    from fetch_details import get as raw
    head = {"Authorization": "OAuth " + os.environ["MAPILLARY_TOKEN"]} if os.environ.get("MAPILLARY_TOKEN") else {}; return json.loads(raw("https://graph.mapillary.com/" + path + "?" + urllib.parse.urlencode(k), head))
def images(S=256):
    """id -> camera: R and p (x, z), f, k1, k2 relative to the larger side, w, h, day, by, quality. The camera data belong to the picture as it was taken; pictures taken upside down are stored upright"""
    def cell(a):
        p = [T.transform(F.E0 + a[0] + i * S, F.N0 - a[1] - j * S) for i in (0, 1) for j in (0, 1)]; box = [f(q[k] for q in p) for f in (min, max) for k in (0, 1)]
        return get("images", fields="id,computed_geometry,captured_at,computed_rotation,camera_type,camera_parameters,width,height,creator,quality_score,exif_orientation", bbox=",".join("%.6f" % v for v in box), limit=2000).get("data", [])
    out = {}
    with ThreadPoolExecutor(10) as ex:
        for r in ex.map(cell, [(x, z) for x in range(F.X0, F.X1, S) for z in range(F.Z0, F.Z1, S)]):
            for f in r:
                if f.get("camera_type") != "perspective" or "computed_rotation" not in f or "computed_geometry" not in f: continue
                e, n = I.transform(*f["computed_geometry"]["coordinates"]); x, z = e - F.E0, F.N0 - n
                if F.inside(x, z): out[f["id"]] = dict(R=np.diag([-1, -1, 1] if f.get("exif_orientation") == 3 else [1, 1, 1]) @ cv2.Rodrigues(np.array(f["computed_rotation"], float))[0], p=(x, z), f=f["camera_parameters"][0], k=f["camera_parameters"][1:3], w=f["width"], h=f["height"], day=time.strftime("%Y-%m-%d", time.gmtime(f["captured_at"] / 1000)), by=f["creator"].get("username", "?"), q=f.get("quality_score") or 0)
    return out
def project(c, X, Y, Z):
    """metres east, up and south of the camera -> pixels of the picture, and the depth"""
    E, N = X * math.cos(TURN) + Z * math.sin(TURN), X * math.sin(TURN) - Z * math.cos(TURN); q = c["R"] @ np.stack([np.ravel(v) for v in np.broadcast_arrays(E, N, Y)]); z = np.maximum(q[2], .3); u, v = q[0] / z, q[1] / z; r = np.minimum(u * u + v * v, 1.2); k = c["f"] * (1 + c["k"][0] * r + c["k"][1] * r * r) * max(c["w"], c["h"]); return u * k + c["w"] / 2, v * k + c["h"] / 2, q[2]
def walls(data):
    W = []
    for i in range(F.NI):
        for j in range(F.NJ):
            D = F.unpack(f"{data}/c_{i}_{j}.bin"); B = D["b"]
            for k, q in enumerate(D["walls"].reshape(-1, 8)): g = B[q[0]]["g"] / 100; W.append((i, j, k, q[0], q[1] / 100, q[2] / 100, q[3] / 100, q[4] / 100, g + q[6] / 100 * (q[6] > 150), g + q[5] / 100, q[6], B[q[0]]["s"], g))
    return np.array(W, float)
def seen(M, W, EYE=1.7, far=45, least=.6, px=18):
    """walls that an image shows: wall -> [(how good, share in view, pixels per metre, cosine, image)]"""
    L = np.hypot(W[:, 6] - W[:, 4], W[:, 7] - W[:, 5]); line = shapely.linestrings(np.stack([W[:, 4:6], W[:, 6:8]], 1)); every = STRtree(line); main = np.flatnonzero((L > 3.5) & (W[:, 9] - W[:, 8] > 2.6) & (W[:, 10] < 160)); some = STRtree(line[main]); best = collections.defaultdict(list); fr = (np.arange(8) + .5) / 8
    for id_, c in M.items():
        A = np.array(c["p"])
        for m in main[some.query(shapely.Point(A), "dwithin", far)]:
            a, e = W[m, 4:6], W[m, 6:8]; t = (e - a) / L[m]; d = (A[0] - a[0]) * t[1] - (A[1] - a[1]) * t[0]
            if d < 2.5: continue
            g, top = W[m, 8], W[m, 9]; eye = g + EYE; P = a + (e - a) * fr[:, None]; h = np.array([g + 1, (g + top) / 2, top - .4]); u, v, z = project(c, np.repeat(P[:, 0] - A[0], 3), np.tile(h - eye, 8), np.repeat(P[:, 1] - A[1], 3)); ok = (z > .5) & (u > 0) & (u < c["w"]) & (v > 0) & (v < c["h"])
            if ok.mean() < least: continue
            D = np.hypot(*(P - A).T).mean(); cos = d / D; pm = cos * c["f"] * max(c["w"], c["h"]) / D
            if cos < .35 or pm < px: continue
            for n in range(8):                                # is another house in between?
                r = P[n] - A
                for o in every.query(shapely.linestrings([A, P[n]]), "intersects"):
                    s = W[o, 6:8] - W[o, 4:6]; den = r[0] * s[1] - r[1] * s[0]
                    if o == m or abs(den) < 1e-9: continue
                    f = ((W[o, 4] - A[0]) * s[1] - (W[o, 5] - A[1]) * s[0]) / den
                    if .01 <= f <= .985: y = eye + (h - eye) * f; ok[n * 3:n * 3 + 3] &= ~((y < W[o, 9]) & (y > W[o, 8] - 3))
            if ok.mean() >= least: best[int(m)].append((round(float(ok.mean() * cos * min(pm, 60) / 60 * (.3 + c["q"])), 3), round(float(ok.mean()), 2), round(float(pm)), round(float(cos), 2), id_))
    return {m: sorted(q, reverse=True) for m, q in best.items()}, L
def corrected(c, W, m): return np.array([c["p"][0], W[m, 8] + 1.7, c["p"][1]])
def front(c, seg, W, L, m, step=.25):
    """shares of the wall where the image shows trees, things that move or stand alone, and a house"""
    a, e = W[m, 4:6], W[m, 6:8]; eye = corrected(c, W, m); U, Y = np.meshgrid(np.arange(.2, L[m] - .1, step), np.arange(W[m, 8] + .8, W[m, 9] - .5, step)); u, v, z = project(c, a[0] + (e[0] - a[0]) * U.ravel() / L[m] - eye[0], Y.ravel() - eye[1], a[1] + (e[1] - a[1]) * U.ravel() / L[m] - eye[2])
    h, w = seg.shape; x, y = (u * w / c["w"]).astype(int), (v * h / c["h"]).astype(int); ok = (z > .5) & (x >= 0) & (x < w) & (y >= 0) & (y < h); s = seg[y[ok], x[ok]]
    return [round(float(np.isin(s, k).mean()), 3) if len(s) else 1. for k in ((8,), (5, 6, 7, 11, 12, 13, 14, 15, 16, 17, 18), (2, 3, 4))]
def upright(c, seg):
    """is the sky where the camera data put it? (road and sky have to be visible)"""
    q = [np.argwhere(np.isin(seg, k)) for k in ((10,), (0, 1))]
    if min(map(len, q)) < .02 * seg.size: return True
    d = (q[0].mean(0) - q[1].mean(0))[::-1]; up = (c["R"] @ np.array([0, 0, 1.]))[:2]; return d @ up > .6 * np.hypot(*d) * np.hypot(*up)
def sharp(c, im, W, L, m):
    """fine against coarse detail of the wall in the image: about .25 is sharp, .1 is blurred by movement"""
    a, e = W[m, 4:6], W[m, 6:8]; eye = corrected(c, W, m); g = np.linspace(.05, .95, 12); U, Y = np.meshgrid(g, W[m, 8] + (W[m, 9] - W[m, 8]) * np.linspace(.2, .9, 8)); u, v, z = project(c, a[0] + (e[0] - a[0]) * U.ravel() - eye[0], Y.ravel() - eye[1], a[1] + (e[1] - a[1]) * U.ravel() - eye[2]); k = im.shape[1] / c["w"]; u, v = u[z > .5] * k, v[z > .5] * k
    if len(u) < 9: return 0.
    b = im[int(max(0, v.min())):int(max(1, v.max())), int(max(0, u.min())):int(max(1, u.max()))]
    if min(b.shape[:2]) < 24: return 0.
    b = b.astype("f4"); f, h = [cv2.GaussianBlur(b, (0, 0), s) for s in (1., 4.)]; return round(float(np.abs(b - f).mean() / (np.abs(b - h).mean() + 1.5)), 3)
def mark(out, model, ids):
    """what every pixel shows, as a picture of class numbers"""
    os.environ["TF_CPP_MIN_LOG_LEVEL"] = "3"; import tensorflow as tf; g = tf.compat.v1.GraphDef(); g.ParseFromString(open(model + "/frozen_inference_graph.pb", "rb").read()); G = tf.Graph()
    with G.as_default(): tf.import_graph_def(g, name="")
    with tf.compat.v1.Session(graph=G, config=tf.compat.v1.ConfigProto(intra_op_parallelism_threads=3, inter_op_parallelism_threads=1)) as s:
        for i in ids:
            im = cv2.imread(f"{out}/thumb/{i}.jpg"); k = min(1025 / im.shape[1], 769 / im.shape[0]); q = cv2.resize(im, None, fx=k, fy=k, interpolation=cv2.INTER_AREA); cv2.imwrite(f"{out}/thumb/{i}.png", s.run("SemanticPredictions:0", {"ImageTensor:0": q[None, :, :, ::-1]})[0].astype("u1"))
def main(out, data, model, per=3):
    os.makedirs(out + "/thumb", exist_ok=True); M = images(); W = walls(data); S, L = seen(M, W); use = sorted({q[4] for v in S.values() for q in v[:per]}); print("images", len(M), "walls", len(S), "houses", len({tuple(W[m, [0, 1, 3]]) for m in S}), "images needed", len(use), flush=True)
    def load(i):
        p = f"{out}/thumb/{i}.jpg"
        if not os.path.exists(p):
            from fetch_details import get as raw
            b = raw(get(i, fields="thumb_2048_url")["thumb_2048_url"]); open(p + ".part", "wb").write(b); os.replace(p + ".part", p)
    for again in range(5):                                    # the image server has bad moments: what failed is tried again later
        with ThreadPoolExecutor(8) as ex: todo = [f for f in [ex.submit(load, i) for i in use] if f.exception()]
        if not todo: break
        print("missing", len(todo), flush=True); time.sleep(20)
    use = [i for i in use if os.path.exists(f"{out}/thumb/{i}.jpg")]
    print("loaded", flush=True); left = [i for i in use if not os.path.exists(f"{out}/thumb/{i}.png")]
    if left: mark(out, model, left)
    have = set(use); S = {m: [q for q in v if q[4] in have][:8] for m, v in S.items()}; jobs = collections.defaultdict(list); [jobs[q[4]].append((m, n)) for m, v in S.items() for n, q in enumerate(v)]; found = {}      # what was loaded for other walls helps here too
    def look(i):                                              # everything about one image at once, so that it is read only once
        seg, grey = cv2.imread(f"{out}/thumb/{i}.png", 0), cv2.imread(f"{out}/thumb/{i}.jpg", 0)
        if not upright(M[i], seg): return 1
        for m, n in jobs[i]: found[m, n] = [i, *S[m][n][:4], *front(M[i], seg, W, L, m), sharp(M[i], grey, W, L, m)]
        return 0
    with ThreadPoolExecutor(4) as ex: print("camera data wrong", sum(ex.map(look, use)), flush=True)
    R = []
    for m, v in S.items():
        q = [found[m, n] for n in range(len(v)) if (m, n) in found]
        if q: R.append(dict(w=[int(x) for x in W[m, :3]], house=int(W[m, 3]), at=[round(float(x), 2) for x in W[m, 4:8]], ground=round(float(W[m, 12]), 2), top=round(float(W[m, 9]), 2), s=int(W[m, 11]), images=q))
    used = {q[0] for r in R for q in r["images"]}; json.dump(dict(walls=R, images={i: dict(c, R=c["R"].tolist()) for i, c in M.items() if i in used}), open(out + "/walls.json", "w")); print("written", len(R))
if __name__ == "__main__": main(*sys.argv[1:4])
