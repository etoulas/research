// Bodies of the cars, computed from a few numbers per kind: outline seen from above, shoulder line, roof line. No model of a real maker.
// One shape carries everything, so a kind costs a single draw call: paint, glass, lamps, cabin, driver and wheels that turn in the shader.
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { U } from './materials.js';

// L length, W width, H height, b height of the shoulder line in the middle; lo ground clearance; cab: rear foot, rear top, front top, front foot of the cabin as shares of half the length;
// belt: shoulder line [place, height], nose/tail: how round seen from above (higher is squarer), posts: pillars between the windows, blind: no windows behind this place; top speed m/s, pull m/s², grip
export const AUTOS = [
  { name: 'Hatchback', L: 3.95, W: 1.74, H: 1.45, b: .80, lo: .20, cab: [-.95, -.62, .10, .56], belt: [[-1, .84], [-.6, .88], [0, .85], [.56, .83], [.86, .78], [1, .70]], nose: 3.4, tail: 5, posts: [-.42, .02], top: 38, pull: 4.1, grip: 1.9 },
  { name: 'Estate', L: 4.60, W: 1.80, H: 1.46, b: .80, lo: .19, cab: [-.95, -.80, .06, .46], belt: [[-1, .82], [-.6, .87], [0, .84], [.46, .83], [.86, .77], [1, .69]], nose: 3.6, tail: 5, posts: [-.56, -.24, .06], rails: 1, top: 44, pull: 4.6, grip: 1.95 },
  { name: 'SUV', L: 4.45, W: 1.86, H: 1.66, b: .92, lo: .29, cab: [-.94, -.76, .08, .48], belt: [[-1, .96], [-.6, 1.01], [0, .98], [.48, .98], [.86, .94], [1, .85]], nose: 4.2, tail: 5.5, posts: [-.55, -.22, .08], rails: 1, clad: 1, top: 42, pull: 4.4, grip: 1.85 },
  { name: 'Saloon', L: 4.72, W: 1.84, H: 1.43, b: .80, lo: .17, cab: [-.76, -.38, .10, .47], belt: [[-1, .86], [-.75, .88], [0, .83], [.47, .81], [.86, .75], [1, .66]], nose: 3.5, tail: 4.2, posts: [-.42, -.13, .10], top: 50, pull: 5.2, grip: 2.0 },
  { name: 'City car', L: 3.52, W: 1.65, H: 1.52, b: .84, lo: .19, cab: [-.95, -.72, .18, .68], belt: [[-1, .88], [-.6, .91], [0, .87], [.68, .86], [.88, .81], [1, .71]], nose: 2.9, tail: 3.4, posts: [-.30], top: 34, pull: 3.8, grip: 1.85 },
  { name: 'Van', L: 5.05, W: 1.95, H: 1.98, b: 1.02, lo: .22, cab: [-.965, -.93, .30, .68], belt: [[-1, 1.02], [-.6, 1.04], [0, 1.03], [.68, 1.03], [.88, .98], [1, .84]], nose: 4.2, tail: 8, posts: [.06, .32], blind: .06, top: 38, pull: 3.5, grip: 1.75 },
  { name: 'Coupé', L: 4.38, W: 1.88, H: 1.26, b: .74, lo: .14, cab: [-.80, -.26, .02, .42], belt: [[-1, .86], [-.7, .86], [-.2, .77], [.42, .76], [.74, .72], [1, .60]], nose: 3.0, tail: 3.8, posts: [-.22], wing: 1, top: 62, pull: 7.2, grip: 2.35 }
];
export const WHEEL = .62, RADIUS = .32;                      // wheels stand at this share of half the length
const { clamp, lerp } = THREE.MathUtils, smooth = (x, a, b) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }, C3 = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const curve = pts => x => { let i = 0; while (i < pts.length - 2 && x > pts[i + 1][0]) i++; const [a, b] = [pts[i], pts[i + 1]], t = clamp((x - a[0]) / (b[0] - a[0]), 0, 1), m = j => { const p = pts[Math.max(0, j - 1)], q = pts[Math.min(pts.length - 1, j + 1)]; return (q[1] - p[1]) / (q[0] - p[0]); }, h = b[0] - a[0], t2 = t * t, t3 = t2 * t; return a[1] * (2 * t3 - 3 * t2 + 1) + m(i) * h * (t3 - 2 * t2 + t) + b[1] * (3 * t2 - 2 * t3) + m(i + 1) * h * (t3 - t2); };

// kinds of surface: [paint share, roughness, metal, lamp]; lamp 1 head, 2 tail and brake, 3 turn left, 4 turn right, 5 reverse, 6 glass, 7 driver
const PAINT = [1, .34, .25, 0], BLACK = [0, .55, 0, 0], RUBBER = [0, .92, 0, 0], ALU = [0, .28, .85, 0], CLOTH = [0, .95, 0, 0], GLASS = [0, .03, .75, 6], SCREEN = [0, .03, .5, 6];      // glass: the third number says how much of it covers what is behind
class Skin {                                                 // collects triangles with colour, surface and wheel
  constructor() { this.g = []; }
  put(geo, col, m, wheel = [0, 0, 0, 0], crease = .62) {
    if (geo.index) geo = geo.toNonIndexed(); for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal') geo.deleteAttribute(k); geo.deleteAttribute('normal'); geo.computeVertexNormals(); geo = toCreasedNormals(geo, crease);
    const n = geo.attributes.position.count, c = new Float32Array(n * 3), a = new Float32Array(n * 4), w = new Float32Array(n * 4), k = C3(col); for (let i = 0; i < n; i++) { c.set(k, i * 3); a.set(m, i * 4); w.set(wheel, i * 4); }
    geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); geo.setAttribute('aM', new THREE.BufferAttribute(a, 4)); geo.setAttribute('aW', new THREE.BufferAttribute(w, 4)); this.g.push(geo); return this;
  }
  sheet(rows, ...a) {                                        // rows of points as a net of triangles
    const p = []; for (let i = 0; i + 1 < rows.length; i++) for (let k = 0; k + 1 < rows[i].length; k++) { const [A, B, C, D] = [rows[i][k], rows[i][k + 1], rows[i + 1][k], rows[i + 1][k + 1]]; for (const t of [[A, C, B], [B, C, D]]) { const [u, v, w] = t, ax = v[0] - u[0], ay = v[1] - u[1], az = v[2] - u[2], bx = w[0] - u[0], by = w[1] - u[1], bz = w[2] - u[2]; if (Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx) > 1e-7) p.push(...u, ...v, ...w); } }
    if (!p.length) return this; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); return this.put(g, ...a);
  }
  box(x, y, z, w, h, d, col, m, turn) { const g = new THREE.BoxGeometry(w, h, d); if (turn) g.rotateZ(turn); return this.put(g.translate(x, y, z), col, m); }
  done() { return mergeGeometries(this.g); }
}

export const seatOf = k => { const S = AUTOS[k], f = S.L / 2, [, , a, b] = S.cab.map(v => v * f); return [a + (b - a) * .1 - .30 - .13, Math.min(S.lo + .28 + (S.b - .8) * .8, S.H - .94) + .76, -.37]; };      // eyes of the driver
export function autoGeo(k, fine = 1) {                       // fine: 1 near, .5 phones, 0 far away
  const S = AUTOS[k], f = S.L / 2, w = S.W / 2, far = !fine, skin = new Skin(), belt = curve(S.belt.map(([x, y]) => [x * f, y])), X = WHEEL * f, Ra = .385, seg = n => Math.max(1, Math.round(n * (far ? .3 : fine)));
  const [xr, xrt, xft, xf] = S.cab.map(v => v * f), width = x => w * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(x) / f, x > 0 ? S.nose : S.tail)), 1 / (x > 0 ? S.nose : S.tail));
  // outline from the middle of the tail along the side to the middle of the nose, as [x, z]
  const O = [], add = (n, g) => { for (let i = 0; i <= n; i++) { const p = g(i / n), q = O.at(-1); if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-3) O.push(p); } }, byZ = (z, s) => [s * f * Math.pow(Math.max(0, 1 - Math.pow(z / w, s > 0 ? S.nose : S.tail)), 1 / (s > 0 ? S.nose : S.tail)), z], zc = s => width(s * f * .955);
  add(seg(5), t => byZ(t * zc(-1), -1)); const arcs = xw => far ? [xw - Ra, xw - .2, xw + .2, xw + Ra] : Array.from({ length: seg(12) + 1 }, (_, i) => xw - Math.cos(i / seg(12) * Math.PI) * Ra), along = [-f * .955, ...arcs(-X), -f * .3, 0, f * .3, ...arcs(X), f * .955].sort((a, b) => a - b); for (const x of along) O.push([x, width(x)]);
  add(seg(6), t => byZ((1 - t) * zc(1), 1));
  const sill = x => { const d = Math.min(Math.abs(x - X), Math.abs(x + X)); return Math.max(S.lo + .05 * smooth(Math.abs(x) / f, .8, 1), d < Ra ? RADIUS + Math.sqrt(Ra * Ra - d * d) : 0); }, flare = x => { const d = Math.min(Math.abs(x - X), Math.abs(x + X)); return .022 * Math.exp(-Math.pow((d - Ra * .6) / .28, 2)); };
  const side = (i, y, out = 0) => {                          // point of the shell at outline point i and height y
    const [x, z] = O[i], a = O[Math.max(0, i - 1)], b = O[Math.min(O.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = i === 0 ? -1 : i === O.length - 1 ? 1 : -(b[1] - a[1]) / l, nz = i === 0 || i === O.length - 1 ? 0 : (b[0] - a[0]) / l;
    const t = clamp((y - S.lo) / (belt(x) - S.lo), 0, 1), end = Math.abs(nx), side_ = 1 - end, inn = side_ * (.055 * (1 - t) ** 2.2 + .05 * t ** 7 + .016 * smooth(t, .60, .68) * (1 - smooth(t, .70, .95)) - flare(x) * (1 - t * .7)) + end * ((nx > 0 ? .13 : .06) * Math.max(0, t - .42) ** 1.6 * 2.2 + .07 * (1 - t) ** 3) - out;
    return [x - nx * inn, y, z - nz * inn];
  };
  const rows = far ? [0, .55, 1] : fine < 1 ? [0, .3, .62, .72, .92, 1] : [0, .14, .34, .58, .66, .74, .88, .96, 1], mir = r => r.map(([x, y, z]) => [x, y, -z]).reverse();
  const shell = O.map(([x], i) => rows.map(t => side(i, lerp(sill(x), belt(x), t)))); skin.sheet(shell, 0xffffff, PAINT); skin.sheet(shell.map(mir), 0xffffff, PAINT);
  // bonnet and boot: from edge to edge with a slight crown and two creases
  const top = shell.map(r => r.at(-1)), N = far ? 2 : 8, deck = (a, b) => skin.sheet(top.slice(a, b + 1).map(([x, y, z]) => Array.from({ length: N + 1 }, (_, i) => { const u = 1 - 2 * i / N; return [x, y + (.045 * (1 - u * u) + .010 * smooth(Math.abs(u), .45, .6) * (1 - smooth(Math.abs(u), .72, .95))) * Math.min(1, z / w * 1.4), z * u]; })), 0xffffff, PAINT);
  const iF = top.findIndex(p => p[0] > xf - .02 && p[0] > 0), iR = top.findLastIndex(p => p[0] < xr + .02 && p[0] < 0); deck(Math.max(0, iF - 1), top.length - 1); if (iR > 0) deck(0, Math.min(iR + 1, top.length - 1));
  // cabin: roof line as the lowest of three soft curves, windows between frames
  const soft = (a, b, k) => { const h = clamp(.5 + .5 * (b - a) / k, 0, 1); return lerp(b, a, h) - k * h * (1 - h); }, HH = S.H - .02, foot = x => belt(clamp(x, -f * .97, f * .97)) - .012;
  const roof = x => Math.max(foot(x), soft(soft(foot(xr) + (x - xr) / (xrt - xr) * (HH - foot(xr)), HH - .05 * ((x - (xrt + xft) / 2) / ((xft - xrt) / 2 + .2)) ** 2, .10), foot(xf) + (xf - x) / (xf - xft) * (HH - foot(xf)), .10)), base = x => width(clamp(x, -f * .93, f)) * .945, tz = (x, y) => base(x) * (1 - .235 * Math.pow(clamp((y - foot(x)) / (S.H - foot(x)), 0, 1), 1.35));
  const cols = [], P = S.posts.map(p => p * f), nC = far ? 5 : fine < 1 ? 14 : 24; for (let i = 0; i <= nC; i++) cols.push(lerp(xr, xf, .5 - .5 * Math.cos(i / nC * Math.PI) * .25 - .375 + .75 * i / nC)); cols[0] = xr; cols[nC] = xf; if (!far) for (const p of P) cols.push(p - .035, p + .035); cols.sort((a, b) => a - b);
  const post = x => P.some(p => Math.abs(x - p) < .036) || S.blind && x < S.blind * f, edge = far ? .08 : .062;
  for (let i = 0; i + 1 < cols.length; i++) {
    const a = cols[i], b = cols[i + 1], solid = post((a + b) / 2) && !far || S.blind && (a + b) / 2 < S.blind * f, y = x => { const lo = foot(x), hi = roof(x), m = Math.min(lo + .03, hi), q = Math.max(m, hi - edge); return [lo, m, q, hi]; }, col = (x, s) => y(x).map(v => [x, v, s * tz(x, v)]);
    for (const s of [1, -1]) { const A = col(a, s), B = col(b, s), q = (u, v, ...m) => skin.sheet(s > 0 ? [[A[u], A[v]], [B[u], B[v]]] : [[B[u], B[v]], [A[u], A[v]]], ...m); q(0, 1, solid && !P.some(p => Math.abs((a + b) / 2 - p) < .036) ? 0xffffff : 0x0c0d0f, solid ? PAINT : BLACK); q(1, 2, ...(solid ? P.some(p => Math.abs((a + b) / 2 - p) < .036) ? [0x0c0d0f, BLACK] : [0xffffff, PAINT] : [0x10161a, GLASS])); q(2, 3, 0xffffff, PAINT); }
    // roof with windscreen and rear window
    const cap = x => { const h = roof(x), z = tz(x, h), slope = 1 - smooth(h, S.H - .16, S.H - .05); return Array.from({ length: N + 3 }, (_, j) => { const u = j === 0 ? 1 : j === N + 2 ? -1 : (1 - 2 * (j - 1) / N) * .93; return [x + (x > (xrt + xft) / 2 ? 1 : -1) * slope * .10 * (1 - u * u) * Math.min(1, (h - foot(x)) * 5), h + .028 * (1 - u * u) * (1 - slope * .5), z * u]; }); }, m = (a + b) / 2, win = m > xft + .05 && m < xf - .03 || m < xrt - .05 && m > xr + .04 && !S.blind;
    const A = cap(a), B = cap(b); if (!win) skin.sheet([A, B], 0xffffff, PAINT); else { skin.sheet([A.slice(1, -1), B.slice(1, -1)], 0x10161a, m > 0 ? SCREEN : GLASS); skin.sheet([A.slice(0, 2), B.slice(0, 2)], 0xffffff, PAINT); skin.sheet([A.slice(-2), B.slice(-2)], 0xffffff, PAINT); }
  }
  // patches that lie on the shell: from outline point to outline point, between two heights
  const patch = (a, b, y0, y1, out, col, m, both = true, mL = m) => { const g = s => { const r = []; for (let i = a; i <= b; i++) r.push([0, .5, 1].map(t => { const [x, y, z] = side(i, lerp(typeof y0 === 'function' ? y0(i) : y0, typeof y1 === 'function' ? y1(i) : y1, t), out); return [x, y, z * s]; })); return s > 0 ? r : r.map(q => q.reverse()); }; skin.sheet(g(1), col, m); if (both) skin.sheet(g(-1), col, mL); }, last = O.length - 1, yN = belt(f * .97), yT = belt(-f * .97), nose = last - seg(6), tail = seg(5);
  const lampF = [nose - 2, last - Math.max(1, Math.round(seg(6) * .55))], thin = i => clamp((i - nose + 1) / (lampF[1] - nose + 1), 0, 1), lampR = [Math.max(0, Math.round(seg(5) * .5)), tail + 1];
  if (!far) {
    { const hi = i => belt(O[i][0]) - .045 - .02 * thin(i), lo_ = i => hi(i) - .115 + .055 * thin(i); patch(lampF[0], lampF[1], lo_, hi, .004, 0x0b0c0e, [0, .08, 0, 0]); patch(lampF[0], lampF[1], i => lerp(lo_(i), hi(i), .52), i => lerp(lo_(i), hi(i), .86), .009, 0xf4f7fa, [0, .05, .1, 1]); patch(lampF[0] + 1, lampF[1], i => lerp(lo_(i), hi(i), .12), i => lerp(lo_(i), hi(i), .36), .009, 0xaab2ba, [0, .12, .5, 1]); } patch(lampR[0], lampR[1], yT - (S.blind ? .42 : .24), yT - (S.blind ? .10 : .12), .006, 0x7a0d0c, [0, .12, 0, 2]); patch(lampR[0], lampR[1], yT - .285, yT - .245, .006, 0x9a4a10, [0, .15, 0, 4], true, [0, .15, 0, 3]);
    patch(lampF[0] - 1, lampF[0], yN - .33, yN - .30, .005, 0xc06a18, [0, .15, 0, 4], true, [0, .15, 0, 3]); if (tail > 2) patch(0, 1, S.lo + .13, S.lo + .16, .007, 0xd8dcdf, [0, .15, 0, 5]);
    // grille, air intakes, plates, bumpers
    const g0 = last - Math.round(seg(6) * .55); patch(g0, last, yN - (S.clad ? .27 : .19), yN - .085, .003, 0x0b0c0e, BLACK); patch(g0, last, yN - .090, yN - .080, .008, 0xc8ccd0, ALU); for (const t of [.35, .68]) patch(g0, last, lerp(yN - (S.clad ? .27 : .19), yN - .085, t) - .004, lerp(yN - (S.clad ? .27 : .19), yN - .085, t) + .004, .007, 0x55595e, ALU); patch(nose, last, S.lo + .06, S.lo + .20, .004, 0x0e0f11, BLACK); patch(0, tail, S.lo + .03, S.lo + .14, .004, 0x0e0f11, BLACK);
    skin.box(f + .012 - .05 * (S.nose < 3.3), S.lo + .29, 0, .018, .105, .42, 0xe9e9e4, [0, .4, 0, 0]).box(-f - .012, S.blind ? .58 : .56, 0, .018, .105, .42, 0xe9e9e4, [0, .4, 0, 0]).box(f + .02 - .05 * (S.nose < 3.3), S.lo + .29, -.175, .008, .085, .045, 0xc22a22, [0, .4, 0, 0]).box(-f - .02, S.blind ? .58 : .56, .175, .008, .085, .045, 0xc22a22, [0, .4, 0, 0]);
    if (S.clad) { const a = O.findIndex(p => p[0] > -X + Ra), b = O.findLastIndex(p => p[0] < X - Ra); patch(a, b, S.lo, S.lo + .13, .010, 0x17181a, RUBBER); }
    // doors: seams, handles; mirrors, wipers, roof rails, aerial, spoiler, exhaust
    const at = x => { let b = 0; O.forEach((p, i) => { if (Math.abs(p[0] - x) < Math.abs(O[b][0] - x)) b = i; }); return b; }, seam = x => { for (const s of [1, -1]) { const r = [.02, .3, .55, .66, .74, .9, 1].map(t => { const y = lerp(S.lo + .07, belt(x), t), z = side(at(x), y, .0025); const zz = Math.abs(z[2]); return [[x - .004, y, s * zz], [x + .004, y, s * zz]]; }); skin.sheet(s > 0 ? r : r.map(q => q.reverse()), 0x07080a, RUBBER); } };
    const doors = [...P.filter(p => p > -X + .30 && p < X - .3), xf * .98 > X - Ra ? X - Ra - .03 : xf * .98]; for (const x of doors) seam(x); if (P.length > 1 || S.L > 3.9) seam(Math.max(-X + Ra + .02, P[0] - (P.length > 1 ? 0 : .3)));
    for (const x of doors) for (const s of [1, -1]) skin.box(x - .17, belt(x) - .115, s * (width(x) - .020), .17, .022, .03, 0xffffff, PAINT);
    for (const s of [1, -1]) { const x = xf - .30, z = base(x); skin.put(new THREE.SphereGeometry(1, 8, 6).scale(.075, .062, .115).translate(x, foot(x) + .10, s * (z + .13)), 0xffffff, PAINT); skin.box(x - .078 + .012, foot(x) + .10, s * (z + .13), .01, .09, .17, 0x8fa3ad, [0, .02, 1, 0]).box(x, foot(x) + .05, s * (z + .03), .05, .03, .12, 0x0d0e10, BLACK); if (S.rails) skin.box((xrt + xft) / 2, S.H + .005, s * (tz(0, S.H) - .05), (xft - xrt) * .95, .022, .03, 0xaeb4b9, ALU); skin.box(xf - .02, foot(xf) + .035, s * .28 - .12, .02, .012, .5, 0x08090a, BLACK); }
    skin.box(xrt + .16, S.H + .055, 0, .10, .06, .025, 0x0d0e10, BLACK); if (S.wing) skin.box(-f + .16, yT + .075, 0, .20, .018, S.W * .74, 0x0d0e10, BLACK).box(-f + .18, yT + .03, w * .5, .12, .08, .02, 0x0d0e10, BLACK).box(-f + .18, yT + .03, -w * .5, .12, .08, .02, 0x0d0e10, BLACK);
    for (const s of S.top > 45 ? [1, -1] : [1]) skin.put(new THREE.CylinderGeometry(.036, .036, .12, 10, 1, true).rotateZ(Math.PI / 2).translate(-f + .03, S.lo + .06, s * w * .52), 0x9a9da0, ALU);
    // inside: floor, seats, dashboard, wheel; the driver is folded away unless the car says so
    const floor = S.lo + .12 + (S.b - .8) * .8, seat = (x, z, wide = .46) => { const y = floor + .20; skin.box(x, y, z, .48, .14, wide, 0x24262a, CLOTH, .12); skin.box(x - .27, y + .33, z, .13, .60, wide, 0x24262a, CLOTH, .22); skin.box(x - .36, y + .72, z, .08, .15, wide * .5, 0x1d1f22, CLOTH, .22); }, sx = lerp(xft, xf, .1) - .30;
    skin.box(0, S.lo + .06, 0, S.L * .78, .10, S.W * .70, 0x0b0c0e, RUBBER); for (const s of [1, -1]) skin.box(0, (S.lo + belt(0)) / 2 + .05, s * w * .80, X * 1.1, belt(0) - S.lo - .16, .05, 0x17191c, CLOTH); seat(sx, -.37); seat(sx, .37); if (!S.blind && !S.wing) seat(sx - .95, 0, 1.16);
    skin.box(sx + .78, belt(sx + .7) - .09, 0, .42, .17, S.W * .74, 0x15171a, [0, .8, 0, 0], .06); skin.box(sx + .60, belt(sx + .6) - .015, -.37, .14, .08, .34, 0x0c0d0f, BLACK); skin.box(sx + .575, belt(sx + .6) - .08, .02, .02, .13, .24, 0x0a1a24, [0, .1, 0, 0]);
    skin.put(new THREE.TorusGeometry(.18, .016, 5, 18).rotateY(Math.PI / 2).rotateZ(.35).translate(sx + .48, belt(sx) - .055, -.37), 0x101113, RUBBER).box(sx + .49, belt(sx) - .06, -.37, .02, .05, .33, 0x101113, RUBBER, .35);
    const Y = Math.min(floor + .16, S.H - .94), D = [0, .85, 0, 7]; skin.put(new THREE.CapsuleGeometry(.155, .30, 3, 8).rotateZ(.2).scale(1, 1, 1.25).translate(sx - .14, Y + .30, -.37), 0x39465a, D).put(new THREE.SphereGeometry(.112, 9, 7).scale(1, 1.2, .92).translate(sx - .20, Y + .74, -.37), 0xc99f82, D).put(new THREE.SphereGeometry(.120, 8, 6, 0, 6.3, 0, 1.75).scale(1, 1.15, .95).rotateZ(.35).translate(sx - .215, Y + .76, -.37), 0x2c2119, D);
    for (const s of [1, -1]) skin.put(new THREE.CapsuleGeometry(.045, .42, 2, 6).rotateZ(1.25).translate(sx + .16, Y + .33, -.37 + s * .19), 0x39465a, D);
    // wheel houses
    for (const x of [X, -X]) for (const s of [1, -1]) { const r = []; for (let i = 0; i <= 10; i++) { const a = i / 10 * Math.PI, u = x - Math.cos(a) * Ra, y = Math.max(S.lo, RADIUS + Math.sin(a) * Ra), z = width(u) + flare(u) * .5; r.push([[u, y, s * (z - .012)], [u, y, s * (z - .32)]]); } skin.sheet(r, 0x0a0a0b, RUBBER); }
  }
  // wheels: tyre with rounded shoulders, rim with five double spokes, disc behind
  const nW = far ? 8 : fine < 1 ? 14 : 22, rim = (geo, x, s, col, m) => skin.put(geo.translate(x, RADIUS, s * (w - .14)), col, m, [x, RADIUS, s * (w - .14), x > 0 ? 1 : 2]);
  for (const x of [X, -X]) for (const s of [1, -1]) {
    const lathe = pts => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), nW).rotateX(Math.PI / 2 * s); if (far) { rim(new THREE.CylinderGeometry(RADIUS, RADIUS, .2, 8).rotateX(Math.PI / 2), x, s, 0x15161a, RUBBER); rim(new THREE.CircleGeometry(.2, 8).rotateY(s > 0 ? 0 : Math.PI).translate(0, 0, s * .104), x, s, 0x8f9498, ALU); continue; }
    rim(lathe([[.215, .098], [.235, .108], [.285, .106], [.310, .088], [.32, .055], [.32, -.055], [.305, -.09], [.22, -.1]]), x, s, 0x131416, RUBBER); rim(lathe([[.222, .100], [.212, .086], [.200, .04], [.198, -.09]]), x, s, S.wing ? 0x3a3d42 : 0xb9bec3, ALU); rim(new THREE.CylinderGeometry(.15, .15, .02, 14).rotateX(Math.PI / 2).translate(0, 0, -s * .02), x, s, 0x6b6d70, ALU); rim(new THREE.CylinderGeometry(.045, .055, .05, 8).rotateX(Math.PI / 2).translate(0, 0, s * .066), x, s, 0x8b9095, ALU);
    for (let i = 0; i < 5; i++) for (const d of fine < 1 ? [0] : [-.15, .15]) rim(new THREE.BoxGeometry(.175, fine < 1 ? .06 : .030, .022).translate(.122, 0, 0).rotateY(-s * .10).rotateZ(i * 1.2566 + d).translate(0, 0, s * .072), x, s, S.wing ? 0x3a3d42 : 0xb9bec3, ALU);
  }
  if (far) { skin.sheet([[[-f * .98, .04, -w * 1.05], [f * .98, .04, -w * 1.05]], [[-f * .98, .04, w * 1.05], [f * .98, .04, w * 1.05]]].map(r => r), 0x060606, RUBBER); skin.box(f - .10, yN - .15, 0, .16, .10, S.W * .80, 0xdfe5ea, [0, .1, 0, 1]).box(-f + .08, yT - .18, 0, .16, .11, S.W * .84, 0x7a0d0c, [0, .15, 0, 2]); }
  return skin.done();
}

// aX per car: turn of the wheels, steering (positive to the left), lamps as a sum (1 lights, 2 brake, 4 left, 8 right, 16 reverse), driver 0 or 1
export function autoMat(near, msaa) {
  const m = near ? new THREE.MeshPhysicalMaterial({ vertexColors: true, clearcoat: 1, clearcoatRoughness: .04, side: THREE.DoubleSide }) : new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, envMapIntensity: 1.1 });
  if (near && msaa) Object.assign(m, { alphaToCoverage: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor });      // half of the samples of a window let the seats show through; its share must not end up as a mirror, see post.js
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uTime: U.time, uNight: U.night, tNoise: U.noise });
    s.vertexShader = 'attribute vec4 aM,aW,aX;varying vec4 vM;varying vec3 vO;flat varying vec4 vX;\nvec3 roll(vec3 v,bool at){if(aW.w<.5)return v;vec3 p=at?v-aW.xyz:v;float a=-aX.x,c=cos(a),s=sin(a);p.xy=vec2(c*p.x-s*p.y,s*p.x+c*p.y);if(aW.w<1.5){float b=-aX.y;c=cos(b);s=sin(b);p.xz=vec2(c*p.x-s*p.z,s*p.x+c*p.z);}return at?p+aW.xyz:p;}\n' + s.vertexShader
      .replace('#include <color_vertex>', '#include <color_vertex>\n#ifdef USE_INSTANCING_COLOR\nvColor.rgb=color.rgb*mix(vec3(1.),instanceColor.rgb,aM.x);\n#endif\nvM=aM;vX=aX;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal=roll(objectNormal,false);').replace('#include <begin_vertex>', 'vec3 transformed=roll(position,true);vO=position;if(aM.w>6.5&&aX.w<.5)transformed=vec3(0.,.3,0.);');
    s.fragmentShader = 'uniform float uTime,uNight;uniform sampler2D tNoise;varying vec4 vM;varying vec3 vO;flat varying vec4 vX;\n' + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
      float pane_=step(5.5,vM.w)*step(vM.w,6.5),lamp=floor(vM.w+.5),L_=floor(vX.z+.5),on=mod(L_,2.),br=mod(floor(L_/2.),2.),bl=mod(floor(L_/4.),2.),bR=mod(floor(L_/8.),2.),rv=mod(floor(L_/16.),2.),blink=step(.5,fract(uTime*1.45));
      ${near ? `vec4 dn=texture2D(tNoise,vO.xy*.9+vO.z*.3);float dirt=smoothstep(.62,.18,vO.y+dn.g*.25)*.55*step(.5,vM.x);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.16,.14,.115),dirt*(.35+.5*dn.b));` : 'float dirt=0.;'}
      bool lining=!gl_FrontFacing&&vM.x>.5;if(lining){dirt=0.;diffuseColor.rgb=vec3(.045,.046,.05);}      // sheet metal has a dark lining inside
      ${near && msaa ? 'if(pane_>.5){if(!gl_FrontFacing)discard;diffuseColor.a=vM.z;}' : ''}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=lining?.95:mix(vM.y,.75,dirt);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=pane_>.5||lining?0.:vM.z;')
      .replace('#include <emissivemap_fragment>', `vec3 em=vec3(0.);if(lamp==1.)em=vec3(1.,.93,.80)*(on*mix(2.5,9.,uNight)+.02);else if(lamp==2.)em=vec3(1.,.028,.012)*(on*.5+br*2.4);else if(lamp==3.)em=vec3(1.,.36,.02)*bl*blink*2.6;else if(lamp==4.)em=vec3(1.,.36,.02)*bR*blink*2.6;else if(lamp==5.)em=vec3(1.)*rv*3.;totalEmissiveRadiance+=em;`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n' + (near ? 'material.clearcoat*=lining?0.:max(vM.x*(1.-dirt*.8),step(.5,vM.w)*step(vM.w,6.5));' : ''));
  }; m.customProgramCacheKey = () => 'auto' + near + !!msaa; return m;
}
// light on the road in front of cars, at night only. With smooth edges u can be a little more than 1 there, and a power of a negative number is no number
export function beamMat() {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: { n: U.night }, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}',
    fragmentShader: 'varying vec2 u;uniform float n;float c(float o,float x){float a=(u.y-.5)*7.6-o,w=.45+x*1.7;return exp(-a*a/(w*w))*smoothstep(0.,.14,x)*pow(1.-x,1.8);}void main(){float x=clamp(u.x,0.,1.),s=min(u.y,1.-u.y)*7.6;gl_FragColor=vec4(vec3(1.,.90,.74)*(c(.55,x)+c(-.55,x))*smoothstep(0.,1.,s)*.15*n,0.);}' });
}
