"""Aerial photo and ground masks for every chunk.
usage: build_textures.py OVERTURE_DIR SURVEY_DIR SWISSTOPO_DIR CACHE_DIR OUT_DIR KTX_DIR [photo|masks] [new]      KTX_DIR: a folder with node_modules/ktx2-encoder

c_I_J.ktx2   2048 px photo of the 512 m chunk;  over.ktx2: the whole map at 1,23 m per pixel;  far.ktx2: 16 x 16 km for the horizon (from fetch_horizon.py)
             with "new" photos that are there already stay as they are: encoding takes a minute each
c_I_J_a.webp distance to road, pavement, water (without the lake);  c_I_J_b.webp: rail bed, building, other paved ground
             1024 px, of which 4 on each side lie outside the chunk; value 128 = edge, 32 steps per metre, positive inside"""
import sys, os, subprocess
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
import numpy as np, cv2
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import swiss, frame as F
from frame import X0, Z0, X1, Z1, CHUNK, NI, NJ
SRC, SURV, SWISS, CACHE, OUT, KTX = sys.argv[1:7]; what = sys.argv[7:] or ["photo", "masks"]
PX, PAD, RES = 1024, 4, .125

def encode(name, img, q):
    raw = f"{CACHE}/{name}.rgba"; h, w = img.shape[:2]; np.dstack([img, np.full((h, w), 255, np.uint8)]).tofile(raw)
    subprocess.run(["node", os.path.join(os.path.dirname(os.path.abspath(__file__)), "ktx.mjs"), KTX, raw, str(w), str(h), f"{OUT}/{name}.ktx2", str(q)], check=True, stdout=subprocess.DEVNULL); os.remove(raw)
    return name, os.path.getsize(f"{OUT}/{name}.ktx2") // 1000

def masks(job):
    i, j, G = job; x0, z0 = X0 + i * CHUNK, Z0 + j * CHUNK; m = 6; n = int((CHUNK + 2 * m) / RES); s = CHUNK / (PX - 2 * PAD); ch = []
    c = ((np.arange(PX) + .5 - PAD) * s + m) / RES - .5; u, v = np.meshgrid(c.astype(np.float32), c.astype(np.float32))
    for gs in G:
        d = F.distance(F.paint(gs, x0 - m, z0 - m, n, n, RES), RES); d = cv2.GaussianBlur(np.clip(d, -4, 4), (0, 0), 1.8)
        e = cv2.remap(d, u, v, cv2.INTER_LINEAR) * 32; e = np.where(np.abs(e) < 28, np.round(e), np.round(e / 4) * 4)          # 3 cm steps near the edge, 12 cm elsewhere: a third smaller files
        ch.append(np.clip(128 + e, 0, 254).astype(np.uint8))
    for k, t in enumerate("ab"): Image.fromarray(np.dstack(ch[k * 3:k * 3 + 3])).save(f"{OUT}/c_{i}_{j}_{t}.webp", lossless=True, quality=70, method=5)
    return sum(os.path.getsize(f"{OUT}/c_{i}_{j}_{t}.webp") for t in "ab") // 1000

if __name__ == "__main__":
    if "masks" in what:
        import shapely, pyarrow.parquet as pq
        from shapely.strtree import STRtree
        from pyproj import Transformer
        FWD = Transformer.from_crs(4326, 2056, always_xy=True)
        def local(a): e, n = FWD.transform(a[:, 0], a[:, 1]); return np.column_stack([e - F.E0, F.N0 - n])
        cover = F.survey(SURV, "cover"); of = lambda k: [g for g, p in cover if p["artzh"] in k]
        rail = [shapely.transform(shapely.from_wkb(s["geometry"]), local) for s in pq.read_table(f"{SRC}/segment.parquet").to_pylist() if s["subtype"] == "rail" and not any("is_abandoned" in r["values"] for r in s["rail_flags"] or [])]
        units = F.cached(CACHE, "units", None); house = [u["fp"] for u in units if u["walls"]]; plan = [g.buffer(.3) for g, p in cover if p["art"] == "Gebäude"]
        layers = [of(F.ROAD), of(F.WALK), F.still(cover), [g.buffer(2.1) for g in rail], house, of(F.HARD) + plan]; T = [STRtree(l) for l in layers]; jobs = []
        for i in range(NI):
            for j in range(NJ):
                b = shapely.box(X0 + i * CHUNK - 12, Z0 + j * CHUNK - 12, X0 + (i + 1) * CHUNK + 12, Z0 + (j + 1) * CHUNK + 12); jobs.append((i, j, [[l[k] for k in t.query(b)] for l, t in zip(layers, T)]))
        with ProcessPoolExecutor(4) as ex: s = list(ex.map(masks, jobs)); print("masks", sum(s), "kB, largest", max(s))
    if "photo" in what:
        img = F.cached(CACHE, "img", lambda: swiss.raster(SWISS, "img", .25, 3)); n = CHUNK * 4
        jobs = [("over", cv2.resize(img, (NI * 416, NJ * 416), interpolation=cv2.INTER_AREA), 128), ("far", np.load(f"{CACHE}/horizon.npy"), 128)] + [(f"c_{i}_{j}", img[j * n:j * n + n, i * n:i * n + n], 128) for i in range(NI) for j in range(NJ) if "new" not in what or not os.path.exists(f"{OUT}/c_{i}_{j}.ktx2")]
        with ThreadPoolExecutor(4) as ex:
            for r in ex.map(lambda a: encode(*a), jobs): print(*r, "kB", flush=True)
