"""Street images on surveyed walls: straightens, combines and finishes the photos for build_facades.py. Nothing here runs in the game."""
import sys, os, json, math; import numpy as np, cv2
PX = 40
def lin(c): return np.array([(int(c[i:i + 2], 16) / 255) ** 2.2 for i in (5, 3, 1)])                               # '#rrggbb' as linear blue, green, red
def split(panes):
    """[x0, y0, x1, y1, columns, rows, shop] as single panes with bars of 9 cm (upright) and 5 cm between them"""
    out = []
    for p in panes:
        x0, y0, x1, y1 = p[:4]; n, m, shop = (list(p[4:]) + [1, 1, 0][len(p) - 4:])[:3]; w, h = (x1 - x0 - .09 * (n - 1)) / n, (y1 - y0 - .05 * (m - 1)) / m
        for i in range(int(n)):
            for j in range(int(m)): a, b = x0 + i * (w + .09), y0 + j * (h + .05); out.append([round(a, 2), round(b, 2), round(a + w, 2), round(b + h, 2)] + ([1] if shop else []))
    return out
def finish(im, res, top, y0, y1, panes, c, g=None, soft=1.3):
    """im: straightened wall with res pixels per metre, its first row at height top. Cuts out y0...y1, takes sun, shade and the colour of the light away: the plain wall gets the colour c (below g[1]: g[0]) everywhere"""
    H = round((y1 - y0) * PX); W = math.ceil(im.shape[1] / res * PX - .01); M = np.float32([[res / PX, 0, res / PX / 2 - .5], [0, res / PX, (top - y1) * res + res / PX / 2 - .5]]); k = res / PX
    a = cv2.warpAffine(cv2.GaussianBlur(im, (0, 0), .45 * k) if k > 1.2 else im, M, (W, H), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE).astype("f4") / 255; L = np.clip(a, 0, 1) ** 2.2; out = L.copy()
    free = np.ones((H, W), bool); Y = y1 - (np.arange(H) + .5) / PX
    for p in panes: free[max(0, round((y1 - p[3] - .2) * PX)):max(0, round((y1 - p[1] + .2) * PX)), max(0, round((p[0] - .2) * PX)):max(0, round((p[2] + .2) * PX))] = 0
    for lo, hi, col in ([(g[1], 99, c), (-9, g[1], g[0])] if g else [(-9, 99, c)]):
        zone = np.zeros((H, W), bool); zone[(Y >= lo) & (Y < hi)] = 1
        if not zone.any(): continue
        m = zone & free; lum = L.sum(2); t = lum[m]; h, e = np.histogram(np.log(t + 1e-3), 60); mid = np.exp(e[h.argmax()] + (e[1] - e[0]) / 2); m &= (lum > mid * .45) & (lum < mid * 1.9); mc = np.median(L[m], 0); ch = L / np.maximum(lum[..., None], 1e-3); m &= np.abs(ch - mc / mc.sum()).max(2) < .035        # the plain wall: the most common brightness, one colour
        for s in (soft * PX, soft * .45 * PX):                # first the slow changes, then the shade close to the eaves
            w = cv2.GaussianBlur(m.astype("f4"), (0, 0), s, borderType=cv2.BORDER_REFLECT); f = cv2.GaussianBlur(out * m[..., None], (0, 0), s, borderType=cv2.BORDER_REFLECT) / np.maximum(w, 1e-4)[..., None]; ref = np.median(out[m], 0); f = np.where(w[..., None] > .05, f, ref)
            out = np.where(zone[..., None], out * np.clip(lin(col) / f, .3 * lin(col) / ref, 3. * lin(col) / ref), out)
        out[zone] *= lin(col) / np.median(out[m], 0)
    return np.clip(np.clip(out, 0, 1) ** (1 / 2.2) * 255 + .5, 0, 255).astype("u1")

# ---------------------------------------------------------------- straight walls out of street images
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import frame as F; from fetch_facades import project
class Ground:
    def __init__(s, data): s.A, t = F.heights(data); s.nx, s.nz = t["nx"], t["nz"]
    def __call__(s, x, z):
        fx, fz = min(max((x - F.X0) / 2, 0), s.nx - 1.001), min(max((z - F.Z0) / 2, 0), s.nz - 1.001); i, j = int(fx), int(fz); u, v = fx - i, fz - j; a, b, e, f = s.A[j, i], s.A[j, i + 1], s.A[j + 1, i], s.A[j + 1, i + 1]; return a + (b - a) * u + (e - a) * v if u + v <= 1 else f + (e - f) * (1 - u) + (b - f) * (1 - v)
class Scene:
    def __init__(s, out, data, name="walls.json"):
        q = json.load(open(f"{out}/{name}")); s.out = out; s.walls = {tuple(w["w"]): w for w in q["walls"]}; s.cams = q["images"]; s.ground = Ground(data)
        for c in s.cams.values(): c["R"] = np.array(c["R"])
    def size(s, w): a = w["at"]; return math.hypot(a[2] - a[0], a[3] - a[1])
    def eye(s, c): x, z = c["p"]; return np.array([x, s.ground(x, z) + 1.6, z])
    def flat(s, w, i, x0, x1, y0, y1, res, im=None, fix=None, mode=cv2.INTER_CUBIC):
        """the wall seen from straight ahead, x from its left end, y from the level of the house, res pixels per metre. fix: homography from true places on the wall to where Mapillary's camera puts them"""
        c = s.cams[i]; im = cv2.imread(f"{s.out}/thumb/{i}.jpg") if im is None else im; l = s.size(w); ax, az, ex, ez = w["at"]; X, Y = np.meshgrid(np.arange(x0, x1, 1 / res), np.arange(y1, y0, -1 / res)); sh = X.shape
        if fix is not None: q = cv2.perspectiveTransform(np.stack([X.ravel(), Y.ravel()], 1)[None].astype("f8"), np.asarray(fix, "f8"))[0]; X, Y = q.T.reshape(2, *sh)
        o = s.eye(c); u = (l - X) / l; a, b, z = project(c, (ax + (ex - ax) * u - o[0]).ravel(), (w["ground"] + Y - o[1]).ravel(), (az + (ez - az) * u - o[2]).ravel()); k = im.shape[1] / c["w"]; a, b = a * k, b * k; a[z < .5] = -99
        m = np.hypot(np.gradient(a.reshape(sh), axis=1), np.gradient(b.reshape(sh), axis=1)).mean()               # shrinking: smooth first
        if m > 1.4 and mode != cv2.INTER_NEAREST: im = cv2.GaussianBlur(im, (0, 0), m * .4)
        return cv2.remap(im, a.reshape(sh).astype("f4"), b.reshape(sh).astype("f4"), mode, borderValue=(60, 60, 60))
def cell(sc, w, i, name, W=620, H=440, margin=4.):
    """one picture of a sheet: the wall with a line every metre. Green: where the surveyed wall should end"""
    l, top = sc.size(w), w["top"] - w["ground"]; gy = sc.ground(*[(w["at"][k] + w["at"][k + 2]) / 2 for k in (0, 1)]) - w["ground"]; x0, x1, y0, y1 = -margin, l + margin, min(gy, 0) - 1.2, top + 1.8; res = min(W / (x1 - x0), (H - 22) / (y1 - y0)); a = sc.flat(w, i, x0, x1, y0, y1, res)
    for v in range(math.ceil(x0), math.floor(x1) + 1):
        x = int((v - x0) * res); cv2.line(a, (x, 0), (x, a.shape[0] if v % 5 == 0 else 6), (0, 0, 255) if v % 5 == 0 else (0, 200, 255), 1); cv2.line(a, (x, a.shape[0] - 7), (x, a.shape[0]), (0, 200, 255), 1)
        if v % 5 == 0 or res > 26: cv2.putText(a, str(v), (x + 2, 11), 0, .36, (0, 0, 255), 1, cv2.LINE_AA)
    for v in range(math.ceil(y0), math.floor(y1) + 1):
        y = int((y1 - v) * res); cv2.line(a, (0, y), (a.shape[1] if v % 5 == 0 else 6, y), (0, 0, 255) if v % 5 == 0 else (0, 200, 255), 1); cv2.line(a, (a.shape[1] - 7, y), (a.shape[1], y), (0, 200, 255), 1)
        if v % 5 == 0 or res > 26: cv2.putText(a, str(v), (8, y - 2), 0, .36, (0, 0, 255), 1, cv2.LINE_AA)
    for v in (0, l): cv2.line(a, (int((v - x0) * res), int((y1 - top) * res)), (int((v - x0) * res), int((y1 - gy) * res)), (0, 255, 0), 1)
    q = next(q for q in w["images"] if q[0] == i); b = np.full((H, W, 3), 255, "u1"); b[22:22 + a.shape[0], :a.shape[1]] = a[:H - 22, :W]; cv2.putText(b, f"{name}  {l:.1f}x{top:.1f} gr {gy:.1f} {sc.cams[i]['day'][:7]} tree {q[5]:.0%} car {q[6]:.0%} {q[3]}px", (3, 15), 0, .45, (0, 0, 0), 1, cv2.LINE_AA); return b
