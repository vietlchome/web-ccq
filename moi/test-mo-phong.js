// node test-mo-phong.js
const fs = require("fs"), A = require("assert"), { SimCore: C } = require("./mo-phong.js"), load = s => JSON.parse(fs.readFileSync(`../data/${s}.json`)).rows, VN = load("VNINDEX");
const near = (a, b, e, m) => A(Math.abs(a - b) <= e * Math.abs(b), `${m || ""} ${a} ≠ ${b}`);
const one = (s, kind, have, add, years, x = {}) => C.run([{ rows: load(s), kind, have, add, ...x }], { years, up: x.up, base: VN });
let r = one("E1VFVN30", "fund", 100, 0, 10, { g: .1 }); near(r.q[120][2], 100 * 1.1 ** 10, .06, "trung vị phải đúng mức tăng đã đặt"); A(r.q[0].every(v => v === 100));
r = one("E1VFVN30", "fund", 0, 5, 10); near(r.paid[120], 600, 1e-9); for (const q of r.q.slice(1)) for (let i = 1; i < 5; i++) A(q[i] >= q[i - 1]);
r = one("E1VFVN30", "fund", 0, 10, 3, { up: .1 }); near(r.paid[36], 120 * (1 + 1.1 + 1.21), 1e-9);
const a = one("BTC", "btc", 50, 5, 10), b = one("BTC", "btc", 50, 5, 10); A.deepEqual(a.q, b.q);            // cùng đầu vào, cùng kết quả
r = one("DCDS", "fund", 50, 5, 10); for (const c of [.5, .75, .9]) { const m = C.need(r, 2000, c), k = one("DCDS", "fund", 50, m, 10); near(C.chance(k, 2000), c, .05, "tính ngược rồi chạy xuôi phải ra lại"); }
A.equal(C.need(one("DCDS", "fund", 5000, 5, 10), 10, .9), 0); for (const s of ["MADEF", "SSI-PDF", "TCX"]) { const k = one(s, s === "TCX" ? "stock" : "fund", 10, 1, 20); A(k.q.flat().every(Number.isFinite), s); }
r = one("E1VFVN30", "fund", 100, 5, 10); const r5 = one("E1VFVN30", "fund", 100, 5, 5); A(Math.abs(C.rate(100 * 1.1 ** 10, 100, 0, 0, 120) - .1) < 1e-6); near(r.cut(5).rate[2], r5.rate[2], .12, "cắt ở năm 5"); A(Math.abs(r.rate[2] - r.used[0]) < .02, "mức sinh lời thường gặp phải sát mức đã đặt");
for (const s of ["VIC", "HPG", "FPT", "BTC", "GOLD", "SAB"]) { const g = C.growth(load(s), s === "BTC" ? "btc" : s === "GOLD" ? "gold" : "stock"); A(g.g <= .2 && g.g >= -.05); }
r = one("BTC", "btc", 60, 5, 15); for (const y of [1, 5, 15]) for (const n of [7, 11]) { const x = r.cut(y), d = C.spread(x, n), sum = k => d.bars.filter(b => b.tone === k).reduce((a, b) => a + b.p, 0); near(d.bars.reduce((a, b) => a + b.p, 0), 1, 1e-9); A(Math.abs(sum("l") - x.loss[x.M]) < 1e-3, "phần đỏ phải bằng khả năng lỗ"); A(Math.abs(sum("g") - C.chance(x, 2 * x.paid[x.M])) < 1e-3); A(d.bars.length <= 22 && d.bars.length >= 3, "số cột " + d.bars.length); }
{ const g0 = C.rng, m = []; for (const k of [0, 5, 9]) { C.rng = a => g0(a === 20261229 ? a + k : a); m.push(one("BTC", "btc", 60, 5, 15).q[180][2]); } C.rng = g0; near(m[1], m[0], .002, "mức thường gặp không được rung theo lần bốc"); near(m[2], m[0], .002); }
console.log("mo-phong.js: tất cả đúng");
if (process.argv[2]) {   // node test-mo-phong.js soi  → đứng ở quá khứ, mô phỏng tới, so với chuyện đã xảy ra
  const S = [["VNINDEX", "fund"], ["DCDS", "fund"], ["E1VFVN30", "fund"], ["SSISCA", "fund"], ["VCBF-BCF", "fund"], ["FPT", "stock"], ["HPG", "stock"], ["MBB", "stock"], ["VNM", "stock"], ["BVH", "stock"], ["MSN", "stock"], ["GOLD", "gold"], ["BTC", "btc"]];
  for (const Y of [3, 5]) { let T = [0, 0, 0, 0]; for (const [s, k] of S) { const R = load(s), t0 = R[0][0]; let c = [0, 0, 0, 0]; for (let y = 2012; y <= 2027 - Y; y += .5) { const o = Date.UTC(Math.floor(y), y % 1 ? 6 : 0, 1), cut = R.filter(x => x[0] < o); if (o - t0 < 2 * 31557600000 || o + Y * 31557600000 > R.at(-1)[0] + 6 * 864e5) continue;
      const sim = C.run([{ rows: cut, kind: k, have: 0, add: 1 }], { years: Y, base: VN.filter(x => x[0] < o), N: 600 }), px = t => { let v; for (const x of R) { if (x[0] > t) break; v = x[1]; } return v; }; let q = 0; for (let m = 0; m < Y * 12; m++) q += 1 / px(Date.UTC(Math.floor(y), (y % 1 ? 6 : 0) + m, 1)); const real = q * px(Date.UTC(Math.floor(y) + Y, y % 1 ? 6 : 0, 1)), z = sim.q[Y * 12];
      c[0]++; if (real < z[0]) c[1]++; else if (real > z[4]) c[3]++; else c[2]++; } T = T.map((v, i) => v + c[i]); console.log(Y + " năm", s.padEnd(9), "lần thử", c[0], "| dưới mức xấu", c[1], "| trong khoảng", c[2], "| trên mức tốt", c[3]); }
    console.log(`→ ${Y} năm: trong khoảng ${(T[2] / T[0] * 100).toFixed(0)}% (nên quanh 80), dưới ${(T[1] / T[0] * 100).toFixed(0)}%, trên ${(T[3] / T[0] * 100).toFixed(0)}%`); }
}
