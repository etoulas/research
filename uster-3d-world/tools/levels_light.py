"""Light in the underpasses, calculated beforehand by following rays: how much of the sky each corner sees, how much lamp light arrives, and what the walls throw back.
The result has four numbers for each corner: lamps, sky, the flickering lamp, and how much of the sun may shine there."""
import numpy as np
from trimesh import Trimesh
from trimesh.ray.ray_pyembree import RayMeshIntersector

def sphere(n):                                                # evenly spread directions, more of them along z (cosine weighted)
    i = np.arange(n) + .5; r = np.sqrt(i / n); a = np.pi * (1 + 5 ** .5) * i; return np.c_[r * np.cos(a), r * np.sin(a), np.sqrt(1 - r * r)]

def bake(p, n, mid, tris, shade, block_v, block_i, lamps, rays=160, rounds=3, power=7):
    """p, n, mid: corners, normals, middle of a triangle at each corner; tris: triangles; shade: how bright the surface is; block_v, block_i: the ground above, which only blocks light; lamps: [(x, y, z, dir x, dir z, flickers)]"""
    N = len(p); V = np.r_[p, block_v]; I = np.r_[tris, block_i + N]; R = RayMeshIntersector(Trimesh(V, I, process=False)); K = len(tris)
    d = mid - p; l = np.linalg.norm(d, axis=1, keepdims=True); at = p + n * .015 + d / np.maximum(l, 1e-9) * np.minimum(.05, l * .4)      # a little inside, so that light does not leak through edges
    t = np.where(np.abs(n[:, 1:2]) > .9, [[1., 0, 0]], [[0., 1, 0]]); u = np.cross(t, n); u /= np.linalg.norm(u, axis=1, keepdims=True); v = np.cross(n, u); dirs = sphere(rays); sky = np.zeros(N); hits = []
    for w in dirs:
        D = u * w[0] + v * w[1] + n * w[2]; h = R.intersects_first(at, D); miss = h < 0; sky += miss
        k = np.where((h >= 0) & (h < K))[0]; T = tris[h[k]]; a, b, c = p[T[:, 0]], p[T[:, 1]], p[T[:, 2]]; m = np.cross(b - a, c - a); s = ((a - at[k]) * m).sum(1) / np.where(np.abs((D[k] * m).sum(1)) < 1e-9, 1e-9, (D[k] * m).sum(1)); q = at[k] + D[k] * s[:, None]
        A = (m * m).sum(1); w1 = (np.cross(c - b, q - b) * m).sum(1) / A; w2 = (np.cross(a - c, q - c) * m).sum(1) / A; w1, w2 = np.clip(w1, 0, 1), np.clip(w2, 0, 1); hits.append((k, T, np.c_[w1, w2, np.clip(1 - w1 - w2, 0, 1)]))
    sky /= rays; lit = np.zeros((N, 2))
    for x, y, z, dx, dz, f in lamps:
        for s in (-.45, 0, .45):
            L = np.array([x + dx * s, y - .1, z + dz * s]); d = L - at; r2 = (d * d).sum(1); r = np.sqrt(r2); d /= r[:, None]; c = (d * n).sum(1); k = np.where((c > 0) & (r < 16) & (d[:, 1] > -.05))[0]
            if len(k): free = ~shadowed(R, at[k], d[k], r[k] - .03); k = k[free]; lit[k, int(f)] += power / 3 * c[k] * np.maximum(d[k, 1], .06) / (r2[k] + .25)
    out = np.c_[lit[:, 0], sky, lit[:, 1]]; e = out.copy()
    for _ in range(rounds):                                    # what comes back from the surfaces
        g = np.zeros_like(out)
        for k, T, w in hits: g[k] += (e[T] * shade[T][..., None] * w[..., None]).sum(1)
        e = np.c_[lit[:, 0], sky, lit[:, 1]] + g / rays
    s = np.clip((sky - .16) / .34, 0, 1); return np.c_[e, s * s * (3 - 2 * s)]

def shadowed(R, o, d, r):
    loc, k, _ = R.intersects_location(o, d, multiple_hits=False); out = np.zeros(len(o), bool)
    if len(k): out[k] = np.linalg.norm(loc - o[k], axis=1) < r[k]
    return out
