// node test-dong-bo.js
const { SyncCore: C } = require("./dong-bo.js"), { SoCore } = require("./so.js"), A = require("assert"), M = (l, r, b) => C.merge(l, r, b, SoCore.merge.bind(SoCore));
const so = (tx, x = {}) => ({ v: 1, tx, plan: {}, del: {}, skip: {}, ...x }), t = (id, u, amt = 1) => ({ id, u, amt, sym: "ACB", d: "2026-12-0" + id }), O = (s, x = {}) => ({ so: s, sym: {}, favs: [], sim: null, ...x }), ids = o => o.so.tx.map(q => q.id).join("");
(async () => {
  const B = O(so([t("1", 1), t("2", 1)], { plan: { ACB: { base: 1 }, BTC: { base: 9 } } }), { favs: ["A", "B"], sym: { X: { a: 1 }, Y: { a: 1 } } });
  // mỗi máy thêm một lệnh → đủ cả hai; một máy xoá → mất ở cả hai; cùng sửa → bản sửa sau
  let L = O(so([t("1", 1), t("2", 1), t("3", 5)], { plan: B.so.plan })), R = O(so([t("1", 9, 7), t("4", 6)], { plan: B.so.plan, del: { 2: 8 } })); let m = M(L, R, B); A.equal(ids(m), "134"); A.equal(m.so.tx[0].amt, 7); A.equal(ids(M(R, L, B)), "134");
  // bỏ một mã ở máy A thì máy B còn kế hoạch cũ không được làm nó sống lại
  L = O(so([], { plan: { ACB: { base: 1 } } })); R = O(so([], { plan: { ACB: { base: 5 }, BTC: { base: 9 } } })); m = M(L, R, B); A.deepEqual(m.so.plan, { ACB: { base: 5 } }); A.deepEqual(M(R, L, B).so.plan, { ACB: { base: 5 } });
  // tiền dự phòng: ai sửa sau thì lấy
  const c = (h, u) => ({ have: h, u }), S = x => O(so([], { cash: x })); A.equal(M(S(c(1, 1)), S(c(2, 5)), S(c(1, 1))).so.cash.have, 2); A.equal(M(S(c(3, 9)), S(c(2, 5)), S(c(1, 1))).so.cash.have, 3); A.equal(M(S(undefined), S(c(2, 5)), S(undefined)).so.cash.have, 2);
  // yêu thích, tham số từng mã, kỳ bỏ qua
  m = M(O(so([], { skip: { A: ["d1", "d2"] } }), { favs: ["B", "C"], sym: { X: { a: 2 }, Y: { a: 1 } } }), O(so([], { skip: { A: ["d1"] } }), { favs: ["A", "B", "D"], sym: { X: { a: 1 }, Y: { a: 3 } } }), { ...B, so: { ...B.so, skip: { A: ["d1"] } } }); A.deepEqual(m.favs, ["B", "C", "D"]); A.deepEqual(m.sym, { X: { a: 2 }, Y: { a: 3 } }); A.deepEqual(m.so.skip.A, ["d1", "d2"]);
  A.equal(C.str(M(m, m, B)), C.str(m));
  const k = C.newCode(); A(C.clean(k)); A.equal(C.clean(C.show(k).toLowerCase()), k); A.equal(C.clean("https://a.b/#noi=" + k), k); A.equal(C.clean("abc"), null); A.notEqual(k, C.newCode());
  const key = await C.key(k), e = await C.lock({ a: "Việt", n: "x".repeat(50000) }, key); A.equal((await C.open(e, key)).a, "Việt"); A(!atob(e).includes("xxxxxxxx")); await A.rejects(C.open(e, await C.key(C.newCode()))); A.equal((await C.id(k)).length, 64);
  console.log("dong-bo.js: tất cả đúng");
})().catch(e => { console.error(e); process.exit(1); });
