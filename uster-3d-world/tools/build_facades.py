"""Facades measured in street images, written as facades.bin (a table for the shader, windows of the photos) and facades.ktx2 (the photos).
usage: build_facades.py PHOTO_DIR KTX_DIR DATA_DIR [QUALITY]      reads facades.json next to this script; PHOTO_DIR has the finished photos from photo_facades.py (40 pixels per metre), two more are in tools/photos, KTX_DIR see ktx.mjs
One line of facades.json is one wall. Everything is in metres, x from the left end of the wall as seen from the street, y from the level of the house:
  w [column, row, wall]   img, by, day: the main image and its photographer   c: colour of the wall   g [colour, height]: another colour at the bottom   s [colour, width]: shutters   f [colour, panes]: frames, 16 more panes stand for thin bars across
  up [x of the first window, distance, number, y of the lowest sill, distance of storeys, storeys, width, height]   no [[storey, window], ...]: windows that are not there   half [storeys moved by half a distance]
  gr [what (1 windows, 2 shop front), x of the first window or left end, distance, number, width, height, sill]   bal [[x0, x1, y, storeys, distance, depth, colour], ...]   st: drawn like this kind of house   o: letters, a shutters also on the ground floor, b stone frames, c downpipe   guess: 1 if only the colours could be read
  photo {"y": lower edge, "h": height, "panes": [[x0, y0, x1, y1, 1 if it is a shop window], ...], "more": [other images used], "sign": name of a shop whose sign is in the photo already, "trees": share of the wall behind trees in the main image, at most 0.03}"""
import sys, os, json, math, subprocess, tempfile, collections; import numpy as np, cv2, shapely
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import frame as F, posters
HERE = os.path.dirname(os.path.abspath(__file__)); PX, WIDE, PAD = 40, 2048, 8
def enc(c):                                             # a colour for the shader, which squares it and lifts the dark reds a little
    L = [min((int(c[i:i + 2], 16) / 255) ** 2.2, 1) for i in (1, 3, 5)]; r = math.sqrt(L[0])
    for _ in range(9): r = math.sqrt(L[0] / (1.25 - .25 * r))
    return [round(255 * min(v, 1)) for v in (r, *(math.sqrt(x / (1.25 - .25 * r)) for x in L[1:]))]
B2 = lambda v: [max(0, min(65535, round(v * 100))) & 255, max(0, min(65535, round(v * 100))) >> 8]; U8 = lambda v, k: max(0, min(255, round(v / k)))
def row(e, l, H, pic=None):
    """the 64 numbers of a wall, see TABLE in js/materials.js. u in the game runs from the right end to the left"""
    o = e.get("o", ""); x0, dx, n, y0, dy, nf, w, h = e.get("up") or (1, 2, 0, 3, 3, 0, 1, 1); k, gx, gd, gn, gw, gh, gs = e.get("gr") or (0, 0, 1, 0, 1, 1, 1); n, nf, gn = int(n), min(int(nf), 8), int(gn); dx = max(dx, w + .3) if n == 1 else dx; gd = max(gd, gw + .3) if k == 1 and gn == 1 else gd; half = sum(1 << s for s in e.get("half", []))
    R = enc(e["c"]) + [("a" in o) + 2 * ("b" in o) + 4 * ("c" in o)]; R += enc(e["g"][0] if e.get("g") else e["c"]) + [U8(gs + gh + .6 if k == 2 else e["g"][1] if e.get("g") else 0, .05)]
    R += (enc(e["s"][0]) + [U8(e["s"][1], .01)]) if e.get("s") else [0] * 4; R += enc(e["f"][0]) + [e["f"][1]]
    u0 = l - (x0 + (n - 1) * dx); R += B2(u0) + B2(dx) + B2(y0) + B2(dy) + [U8(w, .02), U8(h, .02), nf, min(n, 255)] + [U8(gw, .02), U8(gh, .02), U8(gs, .02), k]
    R += B2(l - gx - (gn * gd if k == 2 else (gn - 1) * gd)) + B2(gd) + [min(gn, 255), e.get("st", 0), 0, half]; bits = [0xffff] * 8
    for s, c in e.get("no", []):
        if s < 8: bits[s] &= ~(1 << ((n - 1 - c - ((half >> s) & 1)) % 16)) & 0xffff
    for s in range(8):
        if (half >> s) & 1 and n < 17: bits[s] &= ~(1 << (n - 1))                                                  # a row moved by half a distance has one window less
    R += [v for b in bits for v in (b & 255, b >> 8)]
    if pic: assert nf < 7; R[38] = U8(pic[4], .05); R[52:54] = [pic[5] & 255, pic[5] >> 8]; R += [v for a in pic[:4] for v in (a & 255, a >> 8)]
    else: R += [0] * 8
    assert len(R) == 64 and all(0 <= v < 256 for v in R), (e["w"], R); return R
def shape(D, k):
    """the outline of wall k: u from its right end, height above the house level, in metres"""
    n = D["walls"].reshape(-1, 8)[:, 7] % 10000; o = int(n[:k].sum()); return shapely.unary_union([shapely.Polygon(t) for t in D["wt"].reshape(-1, 3, 2)[o:o + n[k]] / 100.]).buffer(.03)
def gable(e, l, P):
    """windows in the gable above the rows that could be read: most houses here have some. A guess, trim() takes away what does not fit"""
    if not e.get("up") or e["up"][2] * e["up"][5] == 0 or l < 3: return 0
    x0, dx, n, y0, dy, nf, w, h = e["up"]; top = P.bounds[3]; side = [shapely.box(u, -9, u + .1, 99).intersection(P).bounds[3] for u in (.05, l - .15)]; old = nf
    while nf < 7 and y0 + nf * dy + h < top - .5 and y0 + nf * dy + h > min(side) - .2: nf += 1
    e["up"][5] = nf; return nf - old
def trim(e, l, P):
    """takes away the windows that would reach over the edge of the wall, above sloping eaves for example. Returns their number"""
    x0, dx, n, y0, dy, nf, w, h = e.get("up") or (1, 2, 0, 3, 3, 0, 1, 1); n, nf = int(n), int(nf); off = [list(q) for q in e.get("no", [])]; old = len(off); P = P.buffer(0); fit = lambda x, y, w, h: P.contains(shapely.box(l - x - w / 2, y, l - x + w / 2, y + h))
    for s in range(nf):
        for c in range(n):
            if [s, c] not in off and not fit(x0 + (c + .5 * (s in e.get("half", []))) * dx, y0 + s * dy, w, h): off.append([s, c])
    lost = len(off) - old
    while nf and all([nf - 1, c] in off for c in range(n)): off = [q for q in off if q[0] != nf - 1]; nf -= 1
    if n > 16 and lost: nf = min([q[0] for q in off] or [nf]); off = []            # the table has room for 16 columns
    if e.get("up"): e["up"][5] = nf
    if off: e["no"] = sorted(off)
    g = e.get("gr")
    if g and g[0] == 1:
        runs, k = [(0, 0)], 0                              # the longest row of windows that fit
        for c in range(int(g[3])): k = k + 1 if fit(g[1] + c * g[2], g[6], g[4], g[5]) else 0; runs.append((k, k - 1 - c))
        k, c = max(runs); lost += g[3] - k; g[1] -= c * g[2]; g[3] = k
        if not k: del e["gr"]
    return lost
def rest(e, l, H, shop, bot=0):
    """the other walls of the house: same colour and kind of windows, as many as fit. A guess. bot: where the wall begins, high up for dormers"""
    x0, dx, n, y0, dy, nf, w, h = e.get("up") or (1, 3, 0, 3, 3, 0, 1, 1.3); q = {k: v for k, v in e.items() if k in ("c", "g", "s", "f", "st", "w")}; dx = max(dx, w + .5); q["o"] = e.get("o", "").replace("c", "")
    m = int((l - .9) / dx) if l > 1.9 else 0; q["up"] = [(l - (m - 1) * dx) / 2 if m else 0, dx, m, y0, dy, max(0, min(nf + 2, int((H - y0 - h - .25) / dy) + 1)) if m and n else 0, w, h]; g = e.get("gr"); gm = int(l / 2.9)
    if bot > 2.5:                                         # a dormer or the wall above a lower roof: one row of smaller windows in the middle
        w, h = min(w, l * .5, 1.1), min(h, (H - bot) * .55, 1.3); m = max(1, int((l - .6) / max(dx, w + .8))) if l > 1.2 and H - bot > 1.3 and n else 0; q["up"] = [(l - (m - 1) * dx) / 2, dx, m, bot + (H - bot - h) * .4, 3, 1 if m else 0, w, h]; return q
    if shop and gm: q["gr"] = [2, .2, (l - .4) / gm, gm, 1, 2.3, .4]
    elif g and g[0] == 1 and m: q["gr"] = [1, q["up"][0], dx, m, g[4], g[5], g[6]]
    elif m and y0 > 2.9 and n: q["gr"] = [1, q["up"][0], dx, m, w, h, max(.3, y0 - dy)]
    return q
def windows(panes, side=.36, up=.14):
    """which window each pane belongs to: panes with only a bar between them light up together at night. Shop windows are 255"""
    n = list(range(len(panes))); near = lambda a, b: a[0] - side < b[2] and b[0] - side < a[2] and a[1] - up < b[3] and b[1] - up < a[3]
    for i, a in enumerate(panes):
        for j, b in enumerate(panes[:i]):
            if n[i] != n[j] and not (a[4:] == [1] or b[4:] == [1]) and near(a, b): old = n[i]; n = [n[j] if v == old else v for v in n]
    o = sorted(set(n)); assert len(o) < 255; return [255 if p[4:] == [1] else o.index(v) for p, v in zip(panes, n)]
def main(photos, ktx, out, quality="180"):
    E = [json.loads(s) for s in open(f"{HERE}/facades.json") if s.strip()]; by = collections.defaultdict(list); [by[tuple(e["w"][:2])].append(e) for e in E]; P = []
    for e in E:
        if not e.get("photo"): continue
        n = "_".join(map(str, e["w"])) + ".png"; im = cv2.imread(f"{photos}/{n}" if os.path.exists(f"{photos}/{n}") else f"{HERE}/photos/{n}"); assert im is not None, n; w, h = (math.ceil(v / 4) * 4 for v in (im.shape[1], im.shape[0])); P.append((h, w, tuple(e["w"]), im))
    P.sort(key=lambda p: (-p[0], p[2])); at = {}; x = y = PAD; high = 0                                            # shelves of falling height
    for h, w, k, im in P:
        if x + w + PAD > WIDE: x = PAD; y += high + 2 * PAD; high = 0
        at[k] = (x, y, w, h); x += w + 2 * PAD; high = max(high, h)
    sheet, post = posters.strip(WIDE); y += high + PAD * bool(P); base = y = math.ceil(y / 4) * 4; post = [[a, b + y, w, h] for a, b, w, h in post]; tall = math.ceil((y + sheet.size[1]) / 64) * 64      # the posters for the boards lie below the photos
    A = np.full((tall, WIDE, 3), 128, "u1"); M = np.zeros((tall // 4, WIDE // 4, 2), "u1"); A[base:base + sheet.size[1]] = np.asarray(sheet)[:, :, ::-1]
    for h, w, k, im in P:
        x, y = at[k][:2]; A[y - PAD:y + h + PAD, x - PAD:x + w + PAD] = cv2.copyMakeBorder(im, PAD, h - im.shape[0] + PAD, PAD, w - im.shape[1] + PAD, cv2.BORDER_REPLICATE); p = next(e for e in E if tuple(e["w"]) == k)["photo"]; X, Y = np.meshgrid((np.arange(w // 4) + .5) * .1, p["y"] + p["h"] - (np.arange(h // 4) + .5) * .1); d = [np.maximum(np.maximum(r[0] - X, X - r[2]), np.maximum(r[1] - Y, Y - r[3])) for r in p["panes"]]; assert len(d) < 256, k        # the two nearest panes, counted from 1
        while len(d) < 2: d.append(np.full(X.shape, 99.))
        o = np.argsort(np.stack(d), axis=0, kind="stable")[:2]; M[y // 4:(y + h) // 4, x // 4:(x + w) // 4] = np.where(np.take_along_axis(np.stack(d), o, 0) < 90, o + 1, 0).transpose(1, 2, 0)
    T, C, count, panes, first = [], {}, collections.Counter(), [], {}
    for e in E:                                               # the list of panes comes first in the table, 8 in a row: left, lower, right, upper edge in cm. Left and right edge also carry the number of the window, as 40 m times its two digits with base 16
        if e.get("photo"): n = windows(e["photo"]["panes"]); assert max(r[2] for r in e["photo"]["panes"]) < 39; first[tuple(e["w"])] = len(panes); panes += [[r[0] + 40 * (k % 16), r[1], r[2] + 40 * (k // 16), r[3]] for k, r in zip(n, e["photo"]["panes"])]
    b = bytes(v for r in panes for q in r for v in B2(q)); T = [list(b[k:k + 64].ljust(64, b"\0")) for k in range(0, len(b), 64)]
    for (i, j), L in sorted(by.items()):
        D = F.unpack(f"{out}/c_{i}_{j}.bin"); q = D["walls"].reshape(-1, 8); ln = np.hypot(q[:, 3] - q[:, 1], q[:, 4] - q[:, 2]) / 100; done, houses, rows, bal = {}, {}, [], []
        for e in L:
            k = e["w"][2]; pic = at.get((i, j, k)); P = shape(D, k); count["rows in gables"] += 0 if pic else gable(e, ln[k], P); count["windows outside"] += trim(e, ln[k], P); see = e
            if pic and e.get("up"): u = e["up"]; see = {**e, "up": [*u[:5], sum(u[3] + s * u[4] + u[7] < e["photo"]["y"] for s in range(int(u[5]))), *u[6:]]}        # only the windows below the photo are drawn
            done[k] = row(see, ln[k], q[k, 5] / 100, pic and (*pic, e["photo"]["y"], first.get((i, j, k)))); count["photos"] += bool(pic); count["measured walls"] += 1; b = int(q[k, 0]); old = houses.get(b); houses[b] = e if old is None or ln[old["w"][2]] < ln[k] else old
            for x0, x1, y, n, dy, deep, c in e.get("bal", []):
                for s in range(int(n)): bal += [k, round((ln[k] - x1) * 100), round((ln[k] - x0) * 100), round((y + s * dy) * 100), round(deep * 100), int(c[1:], 16)]
        for b, e in houses.items():
            for k in np.flatnonzero(q[:, 0] == b):
                if int(k) not in done: P = shape(D, k); r = rest(e, ln[k], P.bounds[3], q[k, 7] >= 10000, q[k, 6] / 100); count["windows outside, other walls"] += trim(r, ln[k], P); done[int(k)] = row(r, ln[k], q[k, 5] / 100); count["other walls"] += 1
        for k in sorted(done): rows += [k, len(T)]; T.append(done[k])
        C[f"{i}_{j}"] = dict(rows=rows, bal=bal, shown=sorted(e["w"][2] for e in L if e.get("photo") and e["photo"]["y"] <= 2)); count["houses"] += len(houses)
    who = collections.defaultdict(list)
    for e in E:
        for i, n in [(e["img"], e["by"])] + [tuple(m) for m in (e.get("photo") or {}).get("more", [])]:
            if e.get("photo") and i not in who[n]: who[n].append(i)
            else: who[n]
    SIGNS = json.load(open(f"{HERE}/street_signs.json")); [who[n] for *_, n, _ in SIGNS["signs"]]; [who[q[5]] for q in SIGNS["boards"]]      # read by eye too
    size = F.pack(f"{out}/facades.bin", dict(chunks=C, posters=post, own=[e["photo"]["sign"] for e in E if (e.get("photo") or {}).get("sign")], credits={n: sorted(v) for n, v in sorted(who.items())}), dict(tab=np.array(T, "u1").reshape(-1), mask=M.reshape(-1))); assert len(T) < 65536
    with tempfile.TemporaryDirectory() as t:
        open(t + "/a", "wb").write(np.dstack([A[:, :, ::-1], np.full(A.shape[:2], 255, "u1")]).tobytes()); subprocess.run(["node", f"{HERE}/ktx.mjs", ktx, t + "/a", str(WIDE), str(tall), f"{out}/facades.ktx2", quality], check=True)
    assert os.path.getsize(f"{out}/facades.ktx2") < 2e6, "picture too large"; print(dict(count), "photo picture", WIDE, tall, "facades.bin", os.path.getsize(f"{out}/facades.bin") // 1000, "kB, facades.ktx2", os.path.getsize(f"{out}/facades.ktx2") // 1000, "kB"); return A
if __name__ == "__main__": main(*sys.argv[1:])
