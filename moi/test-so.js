// node test-so.js
const { SoCore: C, parseNum: n } = require("./so.js"), A = require("assert"), D = s => Date.parse(s + "T00:00:00Z"), near = (a, b) => A(Math.abs(a - b) < 1e-6, a + " != " + b);
near(n("1.500.000", 1), 15e5); near(n("1,500,000", 1), 15e5); near(n("64,168,160", 1), 64168160); near(n("0.04970835"), .04970835); near(n("0,0497", 1), .0497); near(n("1.000", 1), 1000); near(n("1.234"), 1.234); near(n("64,168.5"), 64168.5); near(n("1.234,5", 1), 1234.5); near(n("-12,5"), -12.5); A.strictEqual(n("abc"), null); near(n("0.500", 1), .5);
const R = [["2026-01-05", 10], ["2026-01-06", 20], ["2026-01-12", 25]].map(r => [D(r[0]), r[1]]);
let p = C.position([{ id: 1, d: "2026-01-05", t: "mua", amt: 100, qty: 10 }, { id: 2, d: "2026-01-06", t: "mua", amt: 100, qty: 5 }, { id: 3, d: "2026-01-12", t: "ban", amt: 125, qty: 5 }], R);
near(p.avg, 200 / 15); near(p.qty, 10); near(p.real, 125 - 5 * 200 / 15); near(p.cost, 2000 / 15); A(!p.bad);
A(C.position([{ id: 1, d: "2026-01-05", t: "ban", amt: 1, qty: 1 }], R).bad);
near(C.resolve({ auto: 1, t: "mua", d: "2026-01-07", amt: 100 }, R).qty, 4); A(C.resolve({ auto: 1, t: "mua", d: "2026-01-20", amt: 100 }, R).tmp);
const P = { days: 5, wd: 1 }, m = d => [{ t: "mua", d }];
A(C.due(P, [], "2026-12-28").due); A(!C.due(P, m("2026-12-28"), "2026-12-29").due); A.equal(C.due(P, m("2026-12-28"), "2026-12-29").next, "2027-01-04"); A(C.due(P, m("2026-12-27"), "2026-12-28").due);
A.equal(C.due({ days: 5, wd: 4 }, m("2026-12-24"), "2026-12-28").next, "2026-12-31"); A.equal(C.due({ days: 20, wd: 1 }, m("2026-12-21"), "2026-12-28").next, "2027-01-18"); A(C.due({ days: 10, wd: 0 }, m("2026-11-02"), "2026-12-28").due);
A.equal(C.due({ days: 5, wd: 0, spw: 7 }, m("2026-12-25"), "2026-12-28").next, "2026-12-30"); A(!C.due({ days: 7, wd: 0, spw: 7 }, m("2026-12-28"), "2026-12-29").due);
const Q = { days: 5, wd: 1, since: "2026-12-01" };
A.deepEqual(C.missed(Q, [], "2026-12-29"), ["2026-12-07", "2026-12-14", "2026-12-21"]); A.deepEqual(C.missed(Q, ["2026-12-09", "2026-12-21"], "2026-12-29"), ["2026-12-14"]); A.deepEqual(C.missed({ ...Q, since: "2026-12-29" }, [], "2026-12-29"), []);
A.deepEqual(C.missed({ days: 10, wd: 0, since: "2026-11-30" }, ["2026-12-02"], "2026-12-29"), ["2026-12-14"]); A.deepEqual(C.missed({ days: 5, spw: 7, since: "2026-12-10" }, ["2026-12-16"], "2026-12-29"), ["2026-12-10", "2026-12-21"]);
const a = { tx: [{ id: 1, u: 1, v: "cũ" }, { id: 2, u: 1 }], plan: {}, del: {} }, b = { tx: [{ id: 1, u: 5, v: "mới" }, { id: 3, u: 1 }], plan: {}, del: { 2: 9 } }, g = C.merge(a, b);
A.deepEqual(g.tx.map(x => x.id).sort(), [1, 3]); A.equal(g.tx.find(x => x.id === 1).v, "mới");
const cs = { have: 1000, month: 304.375, d: "2026-12-01", t: 1000 }, v0 = x => x.amt;
near(C.cashNow(cs, [{ t: "mua", d: "2026-12-05", c: 2000, amt: 100 }, { t: "mua", d: "2026-11-05", c: 2000, amt: 7 }, { t: "mua", d: "2026-12-05", c: 500, amt: 9 }, { t: "ban", d: "2026-12-06", c: 2000, amt: 30 }, { t: "dau", d: "2026-12-06", c: 2000, amt: 500 }], v0, 1000 + 10 * 864e5), 1000 + 100 - 100 + 30); A.strictEqual(C.cashNow(null, [], v0, 1), null);
const K0 = [["2026-12-24", 18350], ["2026-12-25", 18550], ["2026-12-28", 18550], ["2026-12-29", 18500]].map(r => [D(r[0]), r[1]]), W = K0.slice(0, 2);
let z = C.patchDaily(W, K0, "2026-12-29", true); A.equal(z.live, 18500); A.equal(z.rows.length, 3); A.equal(z.rows[2][1], 18550);                 // trong phiên: vá thứ Hai, hôm nay là giá trực tiếp
z = C.patchDaily(W, K0, "2026-12-29", false); A.equal(z.live, null); A.equal(z.rows.length, 4);                                                 // đóng cửa rồi: vá cả hôm nay
z = C.patchDaily([[W[0][0], 17000], [W[1][0], 17200]], K0, "2026-12-29", true); A.equal(z.rows, null); A.equal(z.live, 18500);                      // vừa chia cổ tức: không vá lẫn hai thang giá
A.equal(C.patchDaily(K0, K0, "2026-12-29", false).rows, null);
console.log("so.js: tất cả đúng");
