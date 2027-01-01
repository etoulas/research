"""Photos of whole facades out of street images: straightened by hand, cleaned and with even light, for build_facades.py.
usage: photo_facades.py IMAGE_DIR DATA_DIR PHOTO_DIR [column_row_wall ...]      IMAGE_DIR: see fetch_facades.py. Reads facades.json and photos.json, writes PHOTO_DIR/column_row_wall.png with 40 pixels per metre
photos.json has one line per wall, all in metres; x from the left end, y from the level of the house:
  w [column, row, wall]   img: the image   up, low [x left, x right, y left, y right]: an upper and a lower level line with the corners of the wall, as Mapillary's camera sees them   ground, eaves: where the wall begins and ends there
  most: limit for height against width, or scale and street: both given   cut [lower, upper edge] of the photo   keep: outline of what is used, or roof: the surveyed outline moved down by this much; fill [x0, y0, x1, y1]: plain wall for the rest
  do: what hides the wall is replaced, box first: copy box dx dy (the same wall further on) | tile box, plain piece | image number box (another street image) | from wall box dx dy | wire x0 y0 x1 y1 width | blur box width (faces on posters) | unblue (windscreen tint)
The photos of walls 4_3_5 and 5_3_2362 come from the trial, put together from several images; they are in tools/photos."""
import sys, os, json, math; import numpy as np, cv2, shapely
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from align_facades import *; import frame as F, build_facades as B
HERE = os.path.dirname(os.path.abspath(__file__)); R = 60; GAP = 60                                                # pixels per metre while working, the grey of missing parts
read = lambda f: {tuple(e["w"]): e for e in map(json.loads, open(f"{HERE}/{f}"))}
class Photos:
    def __init__(s, images, data): s.sc, s.data, s.E, s.P, s.C, s.done = Scene(images, data), data, read("facades.json"), read("photos.json"), {}, {}
    def outline(s, k):
        """length of the wall, its surveyed outline, height of the street in front, height at the two ends and at the ridge"""
        i, j, n = k; w = s.sc.walls[k]; l = s.sc.size(w); ax, az, ex, ez = w["at"]
        if (i, j) not in s.C: s.C[i, j] = F.unpack(f"{s.data}/c_{i}_{j}.bin")
        g = B.shape(s.C[i, j], n); nx, nz = -(ez - az) / l, (ex - ax) / l; o = s.sc.eye(s.sc.cams[w["images"][0][0]]); q = .5 * (1 if (o[0] - ax) * nx + (o[2] - az) * nz > 0 else -1)
        at = lambda x: s.sc.ground(ax + (ex - ax) * (l - x) / l + nx * q, az + (ez - az) * (l - x) / l + nz * q) - w["ground"]; top = lambda x: (lambda c: c.bounds[3] if not c.is_empty else 0)(g.intersection(shapely.box(l - x - .03, -9, l - x + .03, 99)))
        return l, g, np.mean([at(x) for x in (0, l / 2, l)]), (top(.05) + top(l - .05)) / 2, g.bounds[3]
    def fix(s, k):
        """homography from true places on the wall to the ones read by hand. The width is the surveyed one; the height follows it, a little more or less where ground and eaves ask for it"""
        e = s.P[k]; U, D = e["up"], e["low"]; l, g, street, eaves, ridge = s.outline(k); wide = l / ((U[1] - U[0] + D[1] - D[0]) / 2); r = (eaves - .4 - street) / (e["eaves"] - e["ground"]) / wide
        b, g0 = e.get("scale") or wide * min(max(r, .93), e.get("most", 1.08)), e.get("street", street); t = lambda y: g0 + (y - e["ground"]) * b; tu, td = t((U[2] + U[3]) / 2), t((D[2] + D[3]) / 2)
        return cv2.findHomography(np.array([[0, tu], [l, tu], [0, td], [l, td]], "f8"), np.array([[U[0], U[2]], [U[1], U[3]], [D[0], D[2]], [D[1], D[3]]], "f8"))[0]
    def straight(s, k):
        if k not in s.done: l, *_, ridge = s.outline(k); s.done[k] = s.sc.flat(s.sc.walls[k], s.P[k]["img"], 0, l, 0, ridge + .1, R, fix=s.fix(k)), round(ridge + .1, 3)
        return s.done[k]
    def also(s, k, i, M=5, reach=5.5):
        """another image of the same wall, laid on the straightened one by what both show"""
        a, y1 = s.straight(k); l = s.sc.size(s.sc.walls[k]); b = s.sc.flat(s.sc.walls[k], i, -M, l + M, -2, y1 + 4, 60); S, C = cv2.SIFT_create(9000, contrastThreshold=.02), cv2.createCLAHE(4, (12, 12)); find = lambda x: S.detectAndCompute(C.apply(cv2.cvtColor(x, cv2.COLOR_BGR2GRAY)), (x.sum(2) != 3 * GAP).astype("u1"))
        (ka, da), (kb, db) = find(a), find(b); da, db = (np.sqrt(d / (d.sum(1, keepdims=True) + 1e-6)) for d in (da, db)); pa, pb = (np.float32([q.pt for q in K]) for K in (ka, kb)); aa, ab = (np.float32([q.angle for q in K]) for K in (ka, kb)); sa, sb = (np.float32([q.size for q in K]) for K in (ka, kb)); q = pb - np.float32([M * R, 4 * R]); best = {}
        for o in range(0, len(q), 1500):                      # only pairs of about the same place, size and direction
            D = db[o:o + 1500] @ da.T; u = q[o:o + 1500]; D[np.hypot(u[:, 0, None] - pa[None, :, 0], u[:, 1, None] - pa[None, :, 1]) > reach * R] = -1; D[np.abs((ab[o:o + 1500, None] - aa[None] + 180) % 360 - 180) > 25] = -1; D[np.abs(np.log2(sb[o:o + 1500, None] / sa[None])) > 1] = -1
            j = D.argmax(1); v = D[np.arange(len(j)), j]; D[np.hypot(pa[j, 0, None] - pa[None, :, 0], pa[j, 1, None] - pa[None, :, 1]) < 6] = -1; m = D.max(1)
            for x in np.flatnonzero((v > .5) & (np.sqrt(np.maximum(2 - 2 * v, 0)) < .86 * np.sqrt(np.maximum(2 - 2 * m, 1e-6)))):
                if j[x] not in best or best[j[x]][1] < v[x]: best[j[x]] = (o + x, v[x])
        ia = np.array(list(best)); ib = np.array([best[y][0] for y in ia]); H, ok = cv2.findHomography(pb[ib], pa[ia], cv2.USAC_MAGSAC, 4., maxIters=40000, confidence=.9999); ok = ok.ravel() > 0; off = np.median(np.hypot(*(cv2.perspectiveTransform(pb[ib][ok][None], H)[0] - pa[ia][ok]).T)) / R
        assert ok.sum() > 100 and off < .04, (k, i, int(ok.sum()), off); return cv2.warpPerspective(b, H, (a.shape[1], a.shape[0]), flags=cv2.INTER_CUBIC, borderValue=(GAP,) * 3)
    def trees(s, k):
        """share of the wall behind trees in the main image, as the model of fetch_facades.py sees them (class 8)"""
        e = s.P[k]; l, g, *_ = s.outline(k); y0, y1 = e["cut"]; seg, im = (cv2.imread(f"{s.sc.out}/thumb/{e['img']}.{x}", f) for x, f in (("png", 0), ("jpg", 1))); m = s.sc.flat(s.sc.walls[k], e["img"], 0, l, y0, y1, 20, im=np.dstack([cv2.resize(seg, im.shape[1::-1], interpolation=cv2.INTER_NEAREST)] * 3), fix=s.fix(k), mode=cv2.INTER_NEAREST)[..., 0]; wall = np.zeros(m.shape, "u1")
        for p in s.parts(k): cv2.fillPoly(wall, [np.int32([[x * 20, (y1 - y) * 20] for x, y in p])], 1)
        return float((m == 8)[wall > 0].mean())
    def parts(s, k): e = s.P[k]; l, g, *_ = s.outline(k); return [e["keep"]] if "keep" in e else [[(l - x, y - e.get("roof", 0)) for x, y in q.exterior.coords] for q in getattr(g, "geoms", [g])]
    def clean(s, k):
        im, y1 = s.straight(k); im = im.astype("f4"); h, w = im.shape[:2]; e = s.P[k]; box = lambda x0, y0, x1, y: (max(0, round(x0 * R)), max(0, round((y1 - y) * R)), min(w, round(x1 * R)), min(h, round((y1 - y0) * R)))
        def put(b, src): m = np.zeros((h, w), "f4"); m[b[1]:b[3], b[0]:b[2]] = 1; m = cv2.GaussianBlur(m, (0, 0), 1.6, borderType=cv2.BORDER_REPLICATE)[..., None]; return im * (1 - m) + src * m
        def shift(a, dx, dy): return cv2.warpAffine(a, np.float32([[1, 0, round(dx * R)], [0, 1, -round(dy * R)]]), (w, h), flags=cv2.INTER_NEAREST | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
        def plain(q):                                         # a piece of wall, mirrored again and again
            b = box(*q); p = im[b[1]:b[3], b[0]:b[2]]; p = p - cv2.GaussianBlur(p, (0, 0), 25, borderType=cv2.BORDER_REFLECT) + np.median(p.reshape(-1, 3), 0); p = np.median(p.reshape(-1, 3), 0) * .4 + p * .6; b = np.hstack([p, p[:, ::-1]]); b = np.vstack([b, b[::-1]]); return np.tile(b, (h // b.shape[0] + 1, w // b.shape[1] + 1, 1))[:h, :w]
        for what, *o in e.get("do", []):
            if what == "copy":                                # in the brightness of its new place
                a = shift(im, *o[4:6]); b = box(*o[:4]); z = np.zeros((h, w), bool); z[max(0, b[1] - 14):b[3] + 14, max(0, b[0] - 14):b[2] + 14] = 1; z[b[1]:b[3], b[0]:b[2]] = 0; r = np.maximum(im[z], 1) / np.maximum(a[z], 1); r = r[(np.abs(im[z] - GAP).max(1) > 2) & (np.abs(np.log(r)).max(1) < .35)]; im = put(b, a * (np.clip(np.median(r, 0), .85, 1.18) if len(r) > 200 else 1))
            elif what == "tile": im = put(box(*o[:4]), plain(o[4:8]))
            elif what == "image":
                a = s.also(k, o[0]).astype("f4"); ok = (np.abs(a - GAP).max(2) > 2) & (np.abs(im - GAP).max(2) > 2); b = box(*o[1:5]); z = np.zeros((h, w), bool); z[max(0, b[1] - 60):b[3] + 60, max(0, b[0] - 120):b[2] + 120] = 1; z &= ok; im = put(b, a * (np.median(im[z], 0) / np.median(a[z], 0) if z.sum() > 500 else 1))
            elif what == "from": a, y = s.straight(tuple(o[0])); im = put(box(*o[1:5]), cv2.warpAffine(a.astype("f4"), np.float32([[1, 0, round(o[5] * R)], [0, 1, round((y - y1) * R) - round(o[6] * R)]]), (w, h), flags=cv2.INTER_NEAREST | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE))
            elif what == "wire": m = np.zeros((h, w), "u1"); cv2.line(m, (int(o[0] * R), int((y1 - o[1]) * R)), (int(o[2] * R), int((y1 - o[3]) * R)), 255, int(o[4] * R)); im = cv2.inpaint(np.clip(im, 0, 255).astype("u1"), m, 3, cv2.INPAINT_TELEA).astype("f4")
            elif what == "blur": im = put(box(*o[:4]), cv2.GaussianBlur(im, (0, 0), o[4] * R))
            elif what == "unblue": q = np.clip(im[..., 0] - np.maximum(im[..., 1], im[..., 2]), 0, 255); im = im.copy(); im[..., 0] -= q; im[..., 2] += .5 * np.clip(im[..., 0] - im[..., 2], 0, 60)
        if "keep" in e or "roof" in e:
            m = np.zeros((h, w), "u1")
            for p in s.parts(k): cv2.fillPoly(m, [np.int32([[x * R, (y1 - y) * R] for x, y in p])], 255)
            m = cv2.GaussianBlur(m.astype("f4") / 255, (0, 0), 1.6, borderType=cv2.BORDER_REPLICATE)[..., None]; im = im * m + plain(e["fill"]) * (1 - m)
        return np.clip(im, 0, 255).astype("u1"), y1
if __name__ == "__main__":
    images, data, out, *names = sys.argv[1:]; s = Photos(images, data)
    for k in [tuple(map(int, n.split("_"))) for n in names] or s.P:
        im, y1 = s.clean(k); e = s.E[k]; t = s.trees(k); print(k, f"trees {t:.1%}"); assert t <= .03 and t <= e["photo"]["trees"] + .001, k; cv2.imwrite(f"{out}/{'_'.join(map(str, k))}.png", finish(im, R, y1, *s.P[k]["cut"], e["photo"]["panes"], e["c"], e.get("g")))
