// node test-hieu-suat.js
const { HsCore: C } = require("./hieu-suat.js"), A = require("assert"), near = (a, b, e = 1e-9) => A(Math.abs(a - b) < e, a + " ≠ " + b), m = d => C.ms(d);
const rows = [["2026-01-05", 100], ["2026-01-06", 110], ["2026-01-07", 99], ["2026-01-09", 120]].map(r => [m(r[0]), r[1]]);
A.equal(C.at(rows, m("2026-01-08")), 99); A.equal(C.at(rows, m("2026-01-01")), null); A.equal(C.at(rows, m("2026-01-09")), 120);
A.equal(C.prev(rows, false, "2026-01-09"), 99); A.equal(C.prev(rows, true, "2026-01-09"), 99); A.equal(C.prev(rows, true, "2026-01-10"), 120);
// nạp thêm tiền không được tính là lãi: % phải bằng đúng % của giá, dù nạp gấp 10 lần ở giữa chừng
const buy = (d, qty, px) => ({ t: "mua", d, qty, px, amt: qty * px }), a = log => [{ rows, log, px: 120, f: 1, qty: 1 }];
let o = C.real(a([buy("2026-01-05", 1, 100)]), "2026-01-09"); near(o.at(-1).idx, 1.2); o = C.real(a([buy("2026-01-05", 1, 100), buy("2026-01-06", 10, 110)]), "2026-01-09"); near(o.at(-1).idx, 1.2); near(o.at(-1).v - o.at(-1).net, 11 * 120 - 100 - 1100);
// bán bớt cũng vậy
o = C.real(a([buy("2026-01-05", 4, 100), { t: "ban", d: "2026-01-07", qty: 3, px: 99, amt: 297 }]), "2026-01-09"); near(o.at(-1).idx, 1.2); near(o.at(-1).v - o.at(-1).net, 120 + 297 - 400);
// vị thế có sẵn giá vốn 200: ngày nhập không được tính lỗ, chỉ tính từ đó trở đi
o = C.real(a([{ t: "dau", d: "2026-01-06", qty: 2, px: 200, amt: 400 }]), "2026-01-09"); near(o[0].idx, 1); near(o.at(-1).idx, 120 / 110);
// mua giá khác giá đóng cửa thì chênh lệch tính ngay ngày mua; bán hết rồi mua lại vẫn nối tiếp
o = C.real(a([buy("2026-01-05", 1, 80)]), "2026-01-05"); near(o[0].idx, 120 / 80); o = C.real(a([buy("2026-01-05", 1, 100), { t: "ban", d: "2026-01-06", qty: 1, px: 110, amt: 110 }, buy("2026-01-07", 1, 99)]), "2026-01-09"); near(o.at(-1).idx, 1.1 * 120 / 99);
near(C.hold(a([]), m("2026-01-05"), "2026-01-09").at(-1).idx, 1.2); A.equal(C.hold(a([]), m("2026-01-01"), "2026-01-09").length, 0); near(C.fall([{ idx: 1 }, { idx: 2 }, { idx: 1 }, { idx: 3 }]), -.5);
// cùng tiền vào chỗ khác: nếu "chỗ khác" chính là mã đó thì phải ra đúng giá trị của bạn
{ const R = C.real(a([buy("2026-01-05", 1, 100), buy("2026-01-06", 10, 110), { t: "ban", d: "2026-01-07", qty: 3, px: 99, amt: 297 }]), "2026-01-09"), g = t => C.at(rows, t); near(C.same(R, -1, g), R.at(-1).v); near(C.same(R, 1, g), R.at(-1).v); near(C.same(R, -1, () => 1), 100 + 1100 - 297); }
near(C.xirr([{ t: 0, flow: 100, v: 100 }, { t: 365.25 * C.DAY, flow: 0, v: 110 }]), .1, 1e-6);
console.log("hieu-suat.js: tất cả đúng");
