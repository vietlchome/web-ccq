// node test-so-sanh-2-ma.js
const fs = require("fs"), A = require("assert"), dir = fs.existsSync("data") ? "data" : "../data", { VsCore: C } = require("./so-sanh-2-ma.js"), { SimCore: S } = require("./mo-phong.js"), E = require("./engine.js"), load = s => JSON.parse(fs.readFileSync(`${dir}/${s}.json`)).rows, near = (a, b, e = 1e-9) => A(Math.abs(a - b) < e, a + " ≠ " + b), rate = (v, m) => S.rate(v, 0, 1 / m, 0, m);
const D = 864e5, R = f => Array.from({ length: 800 }, (_, i) => [i * D, f(i)]), up = R(i => 100 + i), flat = R(() => 50), no = { emaD: [], emaW: [] };
let { g, end } = C.grid(up, flat), a = C.prep(up, no, null, g, end), b = C.prep(flat, no, null, g, end); near(C.gain(b, 0, g.length, b.last), 0); A(C.gain(a, 0, g.length, a.last) > .5);
const p = C.path(a, 0, 1000), q = C.path(b, 0, 1000); near(p.at(-1).c, 1000, 1e-6); near(p.at(-1).v / 1000 - 1, C.gain(a, 0, g.length, a.last), 1e-9); near(C.mix(p, q, .3).at(-1).v, .3 * p.at(-1).v + .7 * q.at(-1).v, 1e-6); A.equal(C.worst(q).money, 0);
A.equal(C.mult(90, 100, 100, [10, 10, 3]), 2); A.equal(C.mult(110, 100, 100, [10, 10, 3]), 1); A.equal(C.mult(50, 100, 100, [10, 10, 3]), 3);
const dr = C.drop([[0, 10], [1, 20], [2, 10], [3, 15], [4, 21]], 0, 9); near(dr.d, -.5); A(dr.back > 0); A.equal(C.drop([[0, 20], [1, 10]], 0, 9).back, null);
// dữ liệu thật: đổi chỗ hai mã thì kết quả phải đối xứng; dồn đáy và mua đều đều quy về cùng tổng tiền
const x = load("ACB"), y = load("FPT"), G = C.grid(x, y), ex = E.alignToRows(x, 200), ey = E.alignToRows(y, 200); for (const st of [null, [12, 12, 3]]) { const X = C.prep(x, ex, st, G.g, G.end), Y = C.prep(y, ey, st, G.g, G.end), r = C.roll(X, Y, 3, rate), r2 = C.roll(Y, X, 3, rate); A(r.length > 100); r.forEach((v, i) => near(v.d, -r2[i].d, 1e-9)); near(C.path(X, 100, 3e8).at(-1).c, 3e8, 1); near(C.path(Y, 100, 3e8).at(-1).c, 3e8, 1); }
A(Math.abs(C.together(C.prep(x, ex, null, G.g, G.end), C.prep(x, ex, null, G.g, G.end), 0) - 1) < 1e-9);
console.log("so-sanh-2-ma.js: tất cả đúng");
