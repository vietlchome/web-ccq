"use strict";
// ============================================================
// SỔ CỦA TÔI: ghi lệnh thật, tính vị thế, vẽ lệnh lên biểu đồ.
// Phần SoCore là hàm thuần, test bằng: node test-so.js
//
// Một lệnh: { id, sym, d: "YYYY-MM-DD", t: "mua" | "ban" | "dau",
//   amt, qty   theo tiền gốc của tài sản (VND; vàng và BTC là USD; vàng tính bằng ounce)
//   auto: 1    chưa nhập giá khớp: lấy giá đóng cửa của web, tự đúng lại khi có giá ngày đó
//   base       số tiền một lần mua theo kế hoạch lúc ghi lệnh, để tính "x mấy lần"
//   vnd, fx    nếu nhập bằng đồng cho tài sản USD
//   note, u    ghi chú, thời điểm sửa cuối (để gộp hai bản) }
// "dau" là vị thế có sẵn trước khi dùng sổ.
// ============================================================
const SoCore = {
  CHI: 3.75 / 31.1034768,                       // 1 chỉ = 3,75 g, tính ra ounce
  // rows: [[ms, giá]...]. Giá phiên đầu tiên từ ngày d trở đi; chưa có thì lấy phiên cuối (tạm tính).
  priceAt(rows, d) {
    const t = Date.parse(d + "T00:00:00Z"); let lo = 0, hi = rows.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (rows[m][0] < t) lo = m + 1; else hi = m; }
    return lo < rows.length ? { px: rows[lo][1], tmp: false } : { px: rows[rows.length - 1][1], tmp: true };
  },
  resolve(x, rows) {
    if (!x.auto || !rows) return { ...x, px: x.qty ? x.amt / x.qty : 0, tmp: false };
    const p = this.priceAt(rows, x.d);
    return x.t === "ban" ? { ...x, px: p.px, amt: x.qty * p.px, tmp: p.tmp } : { ...x, px: p.px, qty: x.amt / p.px, tmp: p.tmp };
  },
  sort: L => [...L].sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : (a.t === "ban") - (b.t === "ban") || (a.c || 0) - (b.c || 0)),
  // Giá vốn bình quân: mua làm thay đổi giá vốn, bán thì không.
  position(txs, rows) {
    let qty = 0, cost = 0, real = 0, spent = 0, bad = null; const log = [];
    for (const x of this.sort(txs)) {
      const r = this.resolve(x, rows);
      if (r.t === "ban") {
        if (r.qty > qty * (1 + 1e-9) + 1e-9) bad = bad || r;
        const q = Math.min(r.qty, qty), avg = qty ? cost / qty : 0;
        r.gain = q * (r.px - avg); real += r.gain; cost -= q * avg; qty -= q;
        if (qty < 1e-9) { qty = 0; cost = 0; }
      } else { qty += r.qty; cost += r.amt; spent += r.amt; }
      r.avg = qty ? cost / qty : null; log.push(r);
    }
    return { qty, cost, real, spent, avg: qty ? cost / qty : null, log, bad };
  },
  week: d => Math.floor((Date.parse(d + "T00:00:00Z") / 864e5 + 3) / 7),       // tuần bắt đầu thứ Hai
  // Đến kỳ mua chưa? Trả { due, next }
  due(plan, txs, today) {
    const last = txs.filter(x => x.t === "mua").map(x => x.d).sort().pop(), day = 864e5, t = Date.parse(today + "T00:00:00Z");
    const iso = ms => new Date(ms).toISOString().slice(0, 10), wd = plan.wd || 0;
    const per = plan.spw || 5;
    if (plan.days < per && !wd) { if (!last) return { due: true }; const n = Date.parse(last + "T00:00:00Z") + Math.round(plan.days * 7 / per) * day; return n <= t ? { due: true } : { due: false, next: iso(n), last }; }
    const k = Math.max(1, Math.round(plan.days / per)), W = this.week(today);
    const target = last ? Math.max(this.week(last) + k, W) : W;               // trễ thì đến kỳ ngay tuần này
    const n = (target * 7 - 3 + Math.max(0, wd - 1)) * day;                    // ngày mua trong tuần đó
    return n <= t ? { due: true, last } : { due: false, next: iso(n), last, done: !!last && W - this.week(last) < k };
  },
  // Các kỳ đã qua mà không có lệnh mua, tính từ ngày bắt đầu theo kế hoạch (plan.since).
  // marks: ngày đã mua hoặc đã báo bỏ qua. Kỳ hiện tại chưa tính là quên.
  missed(plan, marks, today) {
    const day = 864e5, P = d => Date.parse(d + "T00:00:00Z"), iso = t => new Date(t).toISOString().slice(0, 10), per = plan.spw || 5, wd = plan.wd || 0; if (!plan.since) return [];
    const byWeek = plan.days >= per || wd, L = byWeek ? 7 * Math.max(1, Math.round(plan.days / per)) : Math.max(1, Math.round(plan.days * 7 / per)), base = d => byWeek ? (this.week(d) * 7 - 3) * day : P(d), off = byWeek ? Math.max(0, wd - 1) * day : 0;
    const M = marks.map(P).sort((a, b) => a - b), now = P(today), since = P(plan.since), out = []; let t = base(plan.since); const old = M.filter(m => m < t).pop(); if (old !== undefined) t = Math.max(t, base(iso(old)) + L * day);
    while (t + L * day <= now && out.length < 400) { const h = M.find(m => m >= t && m < t + L * day); if (h !== undefined) { t = base(iso(h)) + L * day; continue; } if (t + off >= since) out.push(iso(t + off)); t += L * day; }
    return out;
  },
  // Tiền dự phòng còn lại: số đã nhập + tiền để dành cộng dồn - lệnh mua + lệnh bán ghi SAU lúc nhập.
  // vnd(x): quy một lệnh ra đồng.
  cashNow(c, txs, vnd, now) { if (!c) return null; let v = c.have + c.month * Math.max(0, now - c.t) / (864e5 * 30.4375); for (const x of txs) if ((x.c || 0) > c.t && x.d >= c.d) v += x.t === "mua" ? -vnd(x) : x.t === "ban" ? vnd(x) : 0; return v; },
  // rows của web + nến K [ms, giá] -> { rows: đã vá thêm phiên đóng cửa (hoặc null), live: giá phiên đang chạy (hoặc null) }
  patchDaily(rows, K, today, open) {
    const day = t => new Date(t).toISOString().slice(0, 10), l = rows[rows.length - 1], M = new Map(K.filter(k => k[1] > 0).map(k => [day(k[0]), k[1]])), c = [...rows].reverse().slice(0, 15).find(r => M.has(day(r[0])) && day(r[0]) < today); if (!c) return null;
    const live = open && M.has(today) ? M.get(today) : null; if (Math.abs(M.get(day(c[0])) / c[1] - 1) > .0015) return { rows: null, live };
    const add = K.filter(k => k[1] > 0 && day(k[0]) > day(l[0]) && (day(k[0]) < today || !open && day(k[0]) === today)).map(k => [Date.parse(day(k[0]) + "T00:00:00Z"), k[1]]); return { rows: add.length ? rows.concat(add) : null, live };
  },
  merge(a, b) {
    const m = new Map(), del = { ...(a.del || {}) }; for (const k in b.del || {}) del[k] = Math.max(del[k] || 0, b.del[k]);
    for (const x of [...a.tx, ...b.tx]) { const o = m.get(x.id); if (!o || (x.u || 0) > (o.u || 0)) m.set(x.id, x); }
    return { v: 1, tx: [...m.values()].filter(x => !(del[x.id] >= (x.u || 0))), plan: { ...b.plan, ...a.plan }, del, cash: ((a.cash || {}).u || 0) >= ((b.cash || {}).u || 0) ? a.cash : b.cash, skip: Object.fromEntries([...new Set([...Object.keys(a.skip || {}), ...Object.keys(b.skip || {})])].map(k => [k, [...new Set([...((a.skip || {})[k] || []), ...((b.skip || {})[k] || [])])]])) };
  },
};
// "1.500.000", "1,500,000", "64,168.5", "0,0497" đều đọc được. thou=1: một dấu theo sau đúng 3 số là dấu nghìn.
function parseNum(s, thou) {
  s = String(s == null ? "" : s).replace(/[^\d.,-]/g, ""); if (!/\d/.test(s)) return null;
  const d = (s.match(/\./g) || []).length, c = (s.match(/,/g) || []).length; let dec = "";
  if (d && c) dec = s.lastIndexOf(".") > s.lastIndexOf(",") ? "." : ",";
  else if (d + c === 1) { const k = d ? "." : ",", [a, b] = s.split(k); if (!(thou && b.length === 3 && +a !== 0)) dec = k; }
  if (dec && s.split(dec).length > 2) dec = "";
  const v = parseFloat(s.split("").filter(ch => ch !== "." && ch !== "," || ch === dec).join("").replace(",", "."));
  return isFinite(v) ? v : null;
}
if (typeof module !== "undefined") module.exports = { SoCore, parseNum };

// ---------- giao diện ----------
const So = typeof window === "undefined" ? null : (() => {
  const KEY = "dca_so_v1", FX0 = 25961;
  let S = { v: 1, tx: [], plan: {}, del: {}, skip: {} }, demo = false, cur = null, pick = null, chart = null, ser = {}, marks, zone, tags, booted = false, range = "first", all = false, showKh = true;
  const $ = id => document.getElementById(id), esc = t => escAttr(t);
  const fx = () => (state.fx && state.fx.USDVND) || FX0, usd = s => assetCcy(s) === "USD", rows = s => state.fundData[s].rows;
  const unit = s => s === "GOLD" ? "chỉ" : s === "BTC" ? "BTC" : isStock(s) ? "cổ phiếu" : "CCQ", K = s => s === "GOLD" ? SoCore.CHI : 1;   // giá gốc × K = giá một đơn vị hiển thị
  // CHE SỐ TIỀN: chỉ che khi đang vẽ trang (msk), hộp nhập lệnh vẫn hiện để bạn thấy mình đang ghi gì. Mỗi máy nhớ riêng, không đồng bộ.
  const HK = "dca_che_v1", DOT = "•••"; let hide = false, msk = false; try { hide = localStorage.getItem(HK) === "1"; } catch (e) {}
  const hidden = f => (...a) => { const o = msk; msk = hide; try { return f(...a); } finally { msk = o; } }, hideBtn = () => `<button class="btn hbt" data-a="hide" aria-pressed="${hide}"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>${hide ? "" : '<path d="M4 3l16 18"/>'}</svg>${hide ? "Hiện số tiền" : "Che số tiền"}</button>`;
  const vnd = v => { if (msk) return DOT; const a = Math.abs(v), g = v < 0 ? "-" : ""; return a >= 1e9 ? g + nf2.format(a / 1e9) + " tỷ" : a >= 1e6 ? g + new Intl.NumberFormat("vi-VN", { maximumFractionDigits: a >= 1e8 ? 1 : 2 }).format(a / 1e6) + " triệu" : g + nfVND.format(a) + " đ"; };
  const natR = (v, s) => usd(s) ? new Intl.NumberFormat("vi-VN", { maximumFractionDigits: Math.abs(v) < 1000 ? 2 : 0 }).format(v) + " USD" : vnd(v), nat = (v, s) => msk ? DOT : natR(v, s);
  const price = (v, s) => usd(s) ? natR(v, s) : nfVND.format(v) + " đ";
  const qtyT = (q, s) => msk ? DOT : new Intl.NumberFormat("vi-VN", { maximumFractionDigits: s === "BTC" ? 8 : s === "GOLD" ? 2 : 2 }).format(q / K(s)) + " " + unit(s);
  const pct = v => { const r = Math.round(v * 10) / 10 || 0; return (r > 0 ? "+" : "") + nf2.format(r) + "%"; }, dmy = d => d.split("-").reverse().join("/"), cls = v => v >= 0 ? "pos" : "neg";
  const xT = v => "x" + nf2.format(Math.round(v * 10) / 10), last = s => { const r = rows(s); return r[r.length - 1]; };
  // Giá BÂY GIỜ để định giá: trực tiếp (BTC, cổ phiếu, ETF) > giá suy ra từ vị thế vừa nhập > giá đóng cửa của web.
  // Gợi ý mua vẫn dựa trên giá đóng cửa hôm trước, đúng quy tắc của chỉ báo.
  const Live = {}, dayOf = ms => new Date(ms).toISOString().slice(0, 10);
  function now(s) { const l = last(s), L = Live[s]; if (L && Date.now() - L.t < 18e5) return { px: L.px, live: L.t };
    const u = S.tx.filter(x => x.sym === s && x.t === "dau" && x.pxn && x.d > dayOf(l[0])).sort((a, b) => (b.u || 0) - (a.u || 0))[0]; return u ? { px: u.pxn, own: u.d } : { px: l[1], day: l[0] }; }
  // Nến ngày của Binance: nến đã đóng thì vá vào dữ liệu (robot chạy giữa ngày nên giá ngày cuối chưa phải giá đóng cửa),
  // nến đang chạy là giá trực tiếp. Binance lỗi thì lấy giá trực tiếp từ Coinbase.
  let tried = false;
  function patch(K) { const D0 = state.fundData.BTC, R = D0.rows, today = Math.floor(Date.now() / 864e5) * 864e5, M = new Map(R.filter(r => r[0] < today).map(r => [r[0], r[1]])), from = R[R.length - 1][0] - 3 * 864e5; let ch = R[R.length - 1][0] >= today;
    if (K[0][0] > R[R.length - 1][0] + 864e5) return false;                     // hổng dữ liệu thì không vá nửa vời
    for (const c of K) if (c[0] < today && c[0] >= from && +c[4] > 0 && M.get(c[0]) !== +c[4]) { M.set(c[0], +c[4]); ch = true; }
    if (ch) { D0.rows = [...M].sort((a, b) => a[0] - b[0]); const f = state.funds.find(x => x.symbol === "BTC"); if (f) f.lastDate = D0.rows[D0.rows.length - 1][0]; } return ch; }
  // Nhịp hỏi giá: 10 phút một lần khi trang đang mở, để không gọi các sàn quá dày. Lỗi thì thử lại sau 2 phút.
  // Bấm "Cập nhật giá" thì hỏi ngay (cách nhau ít nhất 5 giây).
  const GAP = 6e5; let btcAt = 0;
  async function pull(now1) {
    if (document.hidden || !state.fundData.BTC || !now1 && Date.now() - btcAt < GAP - 5e3) return; btcAt = Date.now(); let ch = false, got = false; const l = last("BTC")[1], ok = v => v > l * .3 && v < l * 3, opt = () => ({ cache: "no-store", signal: AbortSignal.timeout(8000) });
    try { const r = await fetch("https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1d&limit=60", opt()), K = await r.json(), v = +K[K.length - 1][4]; if (r.ok && ok(v)) { Live.BTC = { px: v, t: Date.now() }; ch = patch(K); got = true; } } catch (e) {}
    if (!got) try { const r = await fetch("https://api.coinbase.com/v2/prices/BTC-USD/spot", opt()), v = +(await r.json()).data.amount; if (r.ok && ok(v)) Live.BTC = { px: v, t: Date.now() }; } catch (e) {}
    if (!got && !(Live.BTC && Live.BTC.t >= btcAt)) btcAt = Date.now() - GAP + 12e4;
    tried = true; if (ch) renderDataStatus(state.funds, state.updatedAt);
    if ($("soDlg").open) { if (F && F.sym === "BTC") sync(); } else if (!$("pgSo").hidden) { if (syms().includes("BTC")) render(1); }
    if (state.active === "BTC" || state.vs === "BTC") { if (ch) window.render(); else liveTick(); } else if (ch) renderOverview(getParams());
  }
  // Cổ phiếu và ETF: nến ngày của VNDirect. Phiên đã đóng mà robot chưa kịp lấy thì vá thêm, phiên đang chạy là giá trực tiếp.
  // Chỉ vá khi phiên gần nhất hai bên cùng có khớp giá nhau, vì lệch nghĩa là mã vừa điều chỉnh cổ tức.
  const Got = {}, hose = s => !!state.fundData[s] && (isStock(s) || /^(E1VF|FUE)/.test(s));
  async function pullVN(now1) {
    if (document.hidden) return; const t0 = Date.now(), v = new Date(t0 + 7 * 36e5), h = v.getUTCHours() + v.getUTCMinutes() / 60, wd = v.getUTCDay(), open = wd > 0 && wd < 6 && h >= 9 && h < 15.05, today = dayOf(+v), L = [...new Set([...syms(), state.active, ...(window.SoSanh ? SoSanh.syms() : [])])].filter(s => s && hose(s) && (now1 || t0 - (Got[s] || 0) > GAP - 5e3)); if (!L.length) return;
    let mine = false, main = false; await Promise.all(L.map(async s => { Got[s] = t0; try {
      const n = Math.floor(t0 / 1000), r = await fetch(`https://dchart-api.vndirect.com.vn/dchart/history?resolution=D&symbol=${s}&from=${n - 40 * 86400}&to=${n + 86400}`, { cache: "no-store", signal: AbortSignal.timeout(9000) }), k = await r.json(); if (!r.ok || k.s !== "ok") { Got[s] = t0 - GAP + 12e4; return; }
      const D0 = state.fundData[s], nw = SoCore.patchDaily(D0.rows, k.t.map((t, i) => [t * 1000, Math.round(k.c[i] * 1000)]), today, open); if (!nw) return; const was = Live[s] && Live[s].px;
      if (nw.live) Live[s] = { px: nw.live, t: Date.now() }; else delete Live[s];
      if (nw.rows) { D0.rows = nw.rows; const f = state.funds.find(x => x.symbol === s); if (f) f.lastDate = nw.rows[nw.rows.length - 1][0]; }
      if (nw.rows || nw.live !== was) { if (syms().includes(s)) mine = true; if (s === state.active || s === state.vs) main = main || (nw.rows ? 2 : 1); } } catch (e) { Got[s] = t0 - GAP + 12e4; } }));
    if (mine) { if ($("soDlg").open) { if (F && hose(F.sym)) sync(); } else if (!$("pgSo").hidden) render(1); }
    if (window.VungGia) VungGia.refresh();
    if (window.SoSanh && L.some(s => SoSanh.syms().includes(s))) SoSanh.refresh();
    if (main === 2) { window.render(); renderDataStatus(state.funds, state.updatedAt); } else if (main) liveTick();
  }
  let refAt = 0; const hasLive = s => s === "BTC" || hose(s), hm = t => new Date(t).toTimeString().slice(0, 5), pxBtn = `<button class="lnk" data-a="px" data-pk="px">Cập nhật giá</button>`;
  async function refresh() {
    if (Date.now() - refAt < 5e3) return toast("Vừa cập nhật xong."); refAt = Date.now(); toast("Đang lấy giá…"); await Promise.all([pull(1), pullVN(1)]);
    const L = [...new Set([...syms(), state.active, ...(window.SoSanh ? SoSanh.syms() : [])])].filter(s => s && hasLive(s)), bad = L.filter(s => s === "BTC" ? !(Live.BTC && Live.BTC.t >= refAt) : Got[s] < refAt - 1e3);
    toast(bad.length ? `Chưa lấy được giá ${bad.join(", ")}, tạm dùng giá lần trước.` : `Đã cập nhật giá lúc ${hm(Date.now())}.`);
  }
  const of = s => S.tx.filter(x => x.sym === s), pos = s => SoCore.position(of(s), rows(s));
  const syms = () => [...new Set([...S.tx.map(x => x.sym), ...Object.keys(S.plan)])].filter(s => state.fundData[s]);
  const toPlan = (p, s) => ({ spw: spwSym(s), base: p.buyAmount, days: p.dcaDays, wd: p.dcaWeekday || 0, mode: p.buyMode, mult: !!p.enableMult, sd: p.stepPctBuy, sw: p.stepPctW, cap: p.multCap });
  // mã chưa có kế hoạch riêng: lấy từ trang Thử kế hoạch, đúng đơn vị tiền của mã
  const planOf = s => S.plan[s] || (() => { const q = paramsForSym(s, readLastParams()); return toPlan({ ...q, buyAmount: usd(s) ? q.buyUsd || 50 : (q.buyVnd || 1000) * 1000, stepPctBuy: s === "BTC" ? q.stepBtc || 5 : q.stepStd || 3 }, s); })();
  const asP = p => ({ buyMode: p.mode, enableMult: p.mult, stepPctBuy: p.sd, stepPctW: p.sw, multCap: p.cap });
  const planT = (p, s) => `${nat(p.base, s)}, ${cycleShort({ dcaDays: p.days, dcaWeekday: p.wd }, p.spw || 5).toLowerCase()}, ${WAYS4[wayOf({ buyMode: p.mode, enableMult: p.mult })][0].slice(4).toLowerCase()}${p.mult ? `, tối đa x${nf2.format(p.cap)}` : ""}`;
  const mulOf = x => x.t === "mua" && x.base ? x.amt / x.base : null;

  function save() { if (demo) return; try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast("Trình duyệt không lưu được sổ. Hãy bấm Xuất để giữ một bản."); } Bk.auto(); if (window.DongBo) DongBo.poke(); }
  function read() { try { const o = JSON.parse(localStorage.getItem(KEY)); if (o && Array.isArray(o.tx)) S = { v: 1, plan: {}, del: {}, skip: {}, ...o }; let fix = 0; for (const k in S.plan) if (!S.plan[k].since) { S.plan[k].since = todayISO(); fix = 1; } if (fix) localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }

  // ---------- gợi ý hôm nay ----------
  // hệ số kế hoạch tại ngày d, chỉ dùng giá trước ngày đó
  function multAt(s, d, p = planOf(s)) { const r = rows(s), A = alignCached(r); if (!emaDayEnough(r)) return p.mode === "belowOnly" ? 0 : 1; let i = r.findIndex(v => v[0] >= Date.parse(d)); if (i < 0) i = r.length; return i > 0 ? buyMultiplier(r[i - 1][1], A.emaD[i - 1], A.emaW[i - 1], asP(p)) : 1; }
  const skips = s => (S.skip || {})[s] || [], bought = s => of(s).filter(x => x.t === "mua").map(x => x.d);
  // Có giá trực tiếp thì tính độ rẻ theo giá đó, không thì theo giá đóng cửa gần nhất.
  function liveStatus(s, p) { const st = todayStatus(rows(s), asP(p)), n = now(s); if (!n.live) return st;
    const e = st.ema, w = st.emaW; return { ...st, nav: n.px, pctD: (n.px / e - 1) * 100, pctW: w === null ? null : (n.px / w - 1) * 100, below: n.px < e, belowW: w !== null && n.px < w, mult: buyMultiplier(n.px, e, w, asP(p)) }; }
  function advice(s) {
    const p = planOf(s), st = liveStatus(s, p), n = now(s), ok = emaDayEnough(rows(s)), sk = skips(s), D = SoCore.due(p, of(s).concat(sk.map(d => ({ t: "mua", d }))), todayISO());
    const m = ok ? st.mult : p.mode === "belowOnly" ? 0 : 1, why = !ok ? "Mã này chưa đủ dữ liệu EMA200 nên tính như mua đều" : st.below ? `Giá thấp hơn EMA200 ngày ${nf2.format(Math.round(-st.pctD * 10) / 10)}%${st.belowW ? `, thấp hơn EMA200 tuần ${nf2.format(Math.round(-st.pctW * 10) / 10)}%` : ""}` : `Giá cao hơn EMA200 ngày ${nf2.format(Math.round(st.pctD * 10) / 10)}%`;
    const miss = SoCore.missed(p, [...bought(s), ...sk], todayISO()).map(d => ({ d, m: multAt(s, d, p) })).filter(x => x.m > 0);
    return { p, m, why, src: n.live ? `Tính theo giá trực tiếp ${price(n.px, s)}` : `Tính theo giá đóng cửa ${fmtDate(last(s)[0])}`, amt: p.base * m, miss, off: D.done && sk.includes(D.last), ...D };
  }

  // ---------- vẽ trang ----------
  let keep = null;
  function render(soft) {
    keep = soft && chart && cur ? chart.timeScale().getVisibleRange() : null;
    const R = $("pgSo"); if (!R || !booted) return;
    if (!syms().length) { R.innerHTML = `<div class="soempty"><h2>Sổ giao dịch</h2><p>Ghi lại những lần mua thật của bạn. Sổ sẽ tính giá vốn, lãi lỗ, đánh dấu từng lệnh lên biểu đồ và nhắc kỳ mua tới nên mua bao nhiêu.</p>
      <div class="btns"><button class="btn pri" data-a="dau">Tôi đang có sẵn, nhập vị thế</button><button class="btn" data-a="dky">Tôi đã mua đều đặn, nhập một lượt</button><button class="btn" data-a="mua">Ghi một lệnh</button><button class="btn" data-a="sync">Sổ đã có ở máy khác</button><button class="btn" data-a="demo">Xem thử sổ mẫu</button></div>
      <p class="muted">Sổ chỉ nằm trong trình duyệt này, không gửi đi đâu.</p></div>`; chart = null; return; }
    if (cur !== "*" && !syms().includes(cur)) cur = null; 
    const L = syms().map(s => { const q = pos(s), n = now(s), px = n.px, f = usd(s) ? fx() : 1; return { s, q, px, n, val: q.qty * px, v: q.qty * px * f, c: q.cost * f, r: q.real * f, a: advice(s) }; }).sort((a, b) => b.v - a.v);
    if (!cur) cur = "*";
    const T = L.reduce((t, x) => ({ v: t.v + x.v, c: t.c + x.c, r: t.r + x.r }), { v: 0, c: 0, r: 0 }), due = L.filter(x => x.a.due && x.a.m > 0), anyU = L.some(x => usd(x.s));
    if (!$("soSide")) { R.innerHTML = `<div id="soNote"></div><nav class="crumb" id="soNav" aria-label="Tài sản trong sổ"></nav><div class="home" id="soHome"><section class="card hero"><div id="soHead"></div><div class="rangebar" id="soRange"></div><div class="sochw"><div id="soChart"></div><div id="soTip" hidden></div></div><div class="legend" id="soLeg"></div></section><section class="card" id="soSide"></section><section class="card" id="soCash"></section><section class="card ast" id="soLog"></section><section class="card ast" id="soPf"></section></div><p class="fxn" id="soFx"></p><div id="soBk"></div>`; mkChart(); }
    const home = cur === "*"; $("soHome").classList.toggle("one", !home); $("soHome").classList.remove("few"); skin();
    $("soNav").innerHTML = home ? "" : `<button class="back" data-s="*">Cả danh mục</button>${L.length > 1 ? L.map(x => `<button data-s="${x.s}" ${x.s === cur ? 'aria-current="true"' : ""}>${x.s}</button>`).join("") : ""}`;
    $("soNote").innerHTML = demo ? `<div class="sonote"><span><b>Đây là sổ mẫu.</b> Lệnh do web tạo ra để bạn xem thử, bấm gì cũng không lưu.</span><button class="btn pri" data-a="undemo">Bắt đầu sổ của tôi</button></div>` : Bk.note();
    fund(L);
    $("soFx").textContent = anyU ? `Vàng và BTC quy ra đồng theo tỷ giá ${nfVND.format(fx())} đ/USD${state.fx ? ", ngày " + dmy(state.fx.date) : ""}. Vàng tính theo giá thế giới, vàng SJC thường cao hơn.` : "";
    cur === "*" ? whole(L, T) : detail(L.find(x => x.s === cur)); Bk.box();
    $("soPf").hidden = !home || !L.some(x => x.q.log.length); if (!$("soPf").hidden) HieuSuat.draw($("soPf"), { A: L.map(x => ({ rows: rows(x.s), log: x.q.log, px: x.px, live: !!x.n.live, qty: x.q.qty, usd: usd(x.s), f: usd(x.s) ? fx() : 1 })), today: todayISO(), hide: msk, money: v => vnd(v) });
  }
  // ---------- tiền dự phòng ----------
  const txV = x => { const r = SoCore.resolve(x, rows(x.sym)); return x.vnd || r.amt * (usd(x.sym) ? fx() : 1); }, perW = p => p.wd ? Math.max(1, Math.round(p.days / (p.spw || 5))) : p.days / (p.spw || 5);
  const saveDef = () => Object.keys(S.plan).reduce((t, s) => state.fundData[s] ? t + S.plan[s].base * (usd(s) ? fx() : 1) / perW(S.plan[s]) * WK_MONTH : t, 0);
  // mọi mã cùng gặp lại cú sập nặng nhất của mình một lúc: cộng tiền mua theo tuần rồi mới trừ tiền để dành
  // needAll(m, k): số cần dự phòng khi mọi mã chỉ mua tối đa x k. Kết quả từng mã được nhớ lại vì chạy thử khá nặng.
  const _wk = new Map(); function weeks(s, k) { const p = S.plan[s], cap = Math.min(p.cap, k), key = JSON.stringify([s, p, cap, rows(s).length]); if (_wk.has(key)) return _wk.get(key); const q = { ...DEFAULTS, ...asP(p), enableMult: p.mult && cap > 1, multCap: cap, dcaDays: p.days, dcaWeekday: p.wd || 0, buyAmount: p.base }; let best = [], bn = -1;
    for (const e of crashes(rows(s))) { const w = stress(rows(s), q, e).wk, n = capNeed(w, p.base / perW(p)); if (n > bn) { bn = n; best = w; } } _wk.set(key, best); return best; }
  function needAll(month, k) { const W = []; for (const s of Object.keys(S.plan)) if (state.fundData[s]) weeks(s, k).forEach((v, i) => W[i] = (W[i] || 0) + v * (usd(s) ? fx() : 1)); return capNeed(W, month / WK_MONTH); }
  function fund(L) {
    const B = $("soCash"), c = S.cash; if (!c) { B.className = "card"; B.innerHTML = `<div class="hd"><h2>Tiền dự phòng</h2></div><p>Khoản để riêng, dành mua thêm khi giá rẻ. Nhập một lần, sổ tự cộng trừ và báo khi sắp hết.</p><button class="btn" data-a="cash">Nhập số tiền</button>`; return; }
    const v = SoCore.cashNow(c, S.tx, txV, Date.now()), burn = L.reduce((t, x) => t + (x.a.m > 0 ? x.a.amt * (usd(x.s) ? fx() : 1) / perW(x.a.p) : 0), 0), sv = c.month / WK_MONTH, net = burn - sv, due = L.reduce((t, x) => t + (x.a.due && x.a.m > 0 ? x.a.amt * (usd(x.s) ? fx() : 1) : 0), 0), nd = needAll(c.month, 1e9), tol = 1.05 * Object.keys(S.plan).reduce((t, s) => state.fundData[s] ? t + S.plan[s].base * (usd(s) ? fx() : 1) : t, 0), need = nd < tol ? 0 : niceUp(nd), miss = need && nd - Math.max(0, v) > tol ? need - Math.max(0, v) : 0, spare = c.month - saveDef(), wks = net > 0 ? Math.max(0, v) / net : Infinity, short = due > v;
    const run = short ? `<b class="orangec">Kỳ này cần ${vnd(due)}, nhiều hơn số còn lại ${vnd(due - Math.max(0, v))}.</b> Mua trong khả năng, phần còn lại bỏ qua. Đừng vay để mua.` : wks === Infinity ? `<b>Tiền để dành đủ nuôi kế hoạch</b> ở mức giá này, dự phòng không bị hụt đi.` : wks > 260 ? `<b>Còn rất thoải mái</b> ở mức giá này.` : `<b>Đủ mua thêm khoảng ${wks < 1 ? "chưa tới 1" : Math.floor(wks)} tuần</b> nếu giá cứ như bây giờ, tới khoảng ${dmy(dayOf(Date.now() + wks * 6048e5))}.`;
    B.className = "card" + (short ? " low" : ""); B.innerHTML = `<div class="hd"><h2>Tiền dự phòng ${hp(`Số bạn đã nhập, cộng tiền để dành theo ngày, trừ các lệnh mua ghi sau đó. Mỗi tuần để dành ${vnd(sv)}, ở mức giá này mỗi tuần mua ${vnd(burn)}. Lệch với thực tế thì bấm Cập nhật.`)}</h2><b class="${v < 0 ? "neg" : ""}">${vnd(v)}</b></div><i class="wb full"><u style="width:${need ? Math.max(0, Math.min(100, v / need * 100)).toFixed(1) : 100}%"></u></i><p class="fx">${!need ? "Không cần thêm, tiền để dành hằng tháng đã đủ mua" : !miss ? `Cần ${vnd(need)}, đã có đủ` : `Cần ${vnd(need)}, còn thiếu ${vnd(miss)}`} ${hp("Tiền cần có trước khi giá sập để mua đủ theo kế hoạch của mọi mã trong sổ, tính như cú sập nặng nhất từ 2010 của các mã xảy ra cùng một lúc." + (miss ? (spare > tol * .02 ? ` Tiền để dành còn dư mỗi tháng khoảng ${vnd(spare)} sẽ bù dần.` : " Tiền để dành vừa hết cho mức mua thường nên chưa tự bù được.") + " Đang mua lúc giá rẻ mà thấp hơn mức này là bình thường." : ""))}</p><p class="run">${run}</p><button class="btn" data-a="cash">Cập nhật</button>`;
    if (msk) B.innerHTML = `<div class="hd"><h2>Tiền dự phòng</h2><b>${need ? Math.round(Math.max(0, v) / need * 100) + "%" : "Đủ"}</b></div><i class="wb full"><u style="width:${need ? Math.max(0, Math.min(100, v / need * 100)).toFixed(1) : 100}%"></u></i><p class="fx">${!need ? "Không cần thêm, tiền để dành hằng tháng đã đủ mua" : miss ? "Số đang có so với số cần" : "Đã có đủ số cần"}</p><p class="run">${short ? `<b class="orangec">Kỳ này cần nhiều hơn số còn lại.</b> Mua trong khả năng, phần còn lại bỏ qua. Đừng vay để mua.` : run}</p><button class="btn" data-a="cash">Cập nhật</button>`;
  }
  // Gỡ một mã khỏi sổ: chưa có lệnh thì gỡ ngay, có lệnh thì hỏi trước. Cả hai đều hoàn tác được.
  async function removeSym(s) {
    const n = of(s).length; if (n && await ask(`Bỏ ${s} khỏi sổ?`, `Sổ đang có ${n} lệnh của ${s}. Bỏ mã này sẽ xoá cả ${n} lệnh đó, tổng lãi lỗ và tiền dự phòng cũng tính lại.`, [["no", "Giữ lại"], ["yes", `Xoá ${s} và ${n} lệnh`]]) !== "yes") return;
    const old = { tx: of(s), plan: S.plan[s], skip: (S.skip || {})[s] }, t = Date.now(); S.tx = S.tx.filter(x => x.sym !== s); old.tx.forEach(x => S.del[x.id] = t); delete S.plan[s]; if (S.skip) delete S.skip[s]; cur = pick = null; save(); $("pgSo").innerHTML = ""; chart = null; render(); window.scrollTo(0, 0);
    toast(`Đã bỏ ${s} khỏi sổ${n ? `, xoá ${n} lệnh` : ""}.`, () => { old.tx.forEach(x => { delete S.del[x.id]; x.u = Date.now(); }); S.tx = S.tx.concat(old.tx); if (old.plan) S.plan[s] = old.plan; if (old.skip) (S.skip = S.skip || {})[s] = old.skip; cur = s; save(); $("pgSo").innerHTML = ""; chart = null; render(); });
  }
  function cashForm() {
    const D = $("soDlg"), c = S.cash; F = null; D.innerHTML = `<form method="dialog" id="soF"><h2>Tiền dự phòng</h2><p>Chỉ tính tiền để riêng cho việc tích sản. Không tính tiền sinh hoạt và quỹ khẩn cấp.</p><label class="f"><span>Đang có sẵn (đồng)</span><input id="cH" inputmode="decimal" autocomplete="off"></label><label class="f"><span>Để dành thêm mỗi tháng (đồng)</span><input id="cM" inputmode="decimal" autocomplete="off"></label><div class="btns"><button class="btn pri" value="ok">Lưu</button><button class="btn" value="no" formnovalidate>Đóng</button></div></form>`;
    if (c) { put("cH", Math.max(0, Math.round(SoCore.cashNow(c, S.tx, txV, Date.now()))), fmt); put("cM", c.month, fmt); } else put("cM", Math.round(saveDef() / 1e4) * 1e4, fmt); D.returnValue = "";
    D.addEventListener("close", () => { if (D.returnValue !== "ok") return; const h = got("cH", 1), m = got("cM", 1); if (h === null) return toast("Chưa lưu: bạn chưa nhập số tiền đang có."); S.cash = { have: h, month: m || 0, d: todayISO(), t: Date.now(), u: Date.now() }; save(); render(); toast("Đã lưu tiền dự phòng."); }, { once: true }); D.showModal(); $("cH").focus();
  }
  function detail(x) {
    const s = x.s, a = x.a, q = x.q, g = q.cost > 0 ? (x.val / q.cost - 1) * 100 : 0, u = usd(s);
    const H = `<div class="sym">${ic(s)}<h2>${s}</h2><span class="symB">${hideBtn()}<button class="btn rm" data-a="rm">Bỏ khỏi sổ</button></span><span class="nm">${esc(nice(state.fundData[s].name || ""))}, ${x.n.live ? `giá trực tiếp <b>${price(x.px, s)}</b> lúc ${new Date(x.n.live).toTimeString().slice(0, 5)}` : x.n.own ? `giá <b>${price(x.px, s)}</b> theo vị thế bạn nhập ngày ${dmy(x.n.own)}` : `giá <b>${price(x.px, s)}</b> ngày ${fmtDate(last(s)[0])}`}${hasLive(s) ? ` ${pxBtn}` : ""}</span></div>`, N = `${(b => b ? `<div class="sonote bad"><span><b>Giá của lệnh ngày ${dmy(b.d)} có vẻ sai:</b> ${price(b.px, s)}, trong khi giá ngày đó là ${price(SoCore.priceAt(rows(s), b.d).px, s)}.</span><button class="btn" data-a="edit" data-id="${b.id}">Sửa lệnh</button></div><br>` : "")(q.log.find(t => { const w = SoCore.priceAt(rows(s), t.d).px; return t.px < w / 15 || t.px > w * 15; }))}
      ${a.miss.length ? `<div class="sonote"><span><b>Bạn chưa ghi ${a.miss.length} kỳ${a.miss.length > 4 ? "" : ": " + a.miss.map(x => dmy(x.d).slice(0, 5)).join(", ")}.</b> Đã mua thì ghi bù, không mua thì bỏ qua. Kỳ đã lỡ không cần mua dồn.</span><button class="btn" data-a="miss">Ghi bù hoặc bỏ qua</button></div>` : ""}`, D = `<div class="today ${a.due && a.m > 0 ? "on" : ""}">${a.due && a.m > 0 ? `<span class="bigx">${xT(a.m)}</span>` : ""}<div class="tx">${a.due ? a.m > 0 ? `<b>Kỳ này nên mua ${xT(a.m)}${msk ? "" : ` (${nat(a.amt, s)})`} ${hp(`${xT(a.m)} là gấp ${nf2.format(Math.round(a.m * 10) / 10)} lần mức thường${msk ? "" : " " + nat(a.p.base, s)}. Giá càng thấp so với hai đường EMA200 thì số này càng lớn, tối đa x${nf2.format(a.p.cap)}.`)}</b>` : `<b>Kỳ này nghỉ, vì kế hoạch chỉ mua khi giá dưới EMA200</b>` : `<b>${a.off ? "Kỳ này bỏ qua. " : a.done ? "Kỳ này đã mua. " : ""}Kỳ tới: ${dayName(a.next)}</b>`}<small>${a.src}. ${a.why}. ${msk ? "Nhịp mua: " : `Mức thường x1 là ${nat(a.p.base, s)}, `}${cycleShort({ dcaDays: a.p.days, dcaWeekday: a.p.wd }, a.p.spw || 5).toLowerCase()}. <button class="lnk" data-a="plan">Sửa kế hoạch</button></small></div>${a.due && a.m > 0 ? `<span class="btns"><button class="btn pri" data-a="now">Ghi đã mua</button><button class="btn" data-a="skip">Kỳ này không mua</button></span>` : ""}</div>
      ${q.bad ? `<div class="sonote bad"><span>Lệnh bán ngày ${dmy(q.bad.d)} nhiều hơn số đang có. Hãy sửa lệnh đó hoặc ghi thêm lệnh mua còn thiếu.</span></div>` : ""}`, gn = x.val - q.cost, Q = `${q.log.length ? `<div class="posv"><div class="pv"><p>${msk ? "Lãi lỗ" : "Giá trị bây giờ"}</p><b${msk && q.qty ? ` class="${cls(g)}"` : ""}>${!q.qty ? "0" : msk ? pct(g).replace(/^-/, "−") : nat(x.val, s)}</b>${q.qty && !msk ? `<span class="${cls(g)}">${gn >= 0 ? "+" : "−"}${nat(Math.abs(gn) >= 100 ? Math.round(Math.abs(gn)) : Math.abs(gn), s)}, ${pct(g).replace(/^-/, "−")}</span>` : ""}</div><dl><div><dt>Giá vốn trung bình ${hp("Tổng tiền đã bỏ ra chia cho số lượng. Bán bớt không làm giá vốn đổi.")}</dt><dd>${q.avg ? price(q.avg, s) : "—"}${s === "GOLD" && q.avg ? `<small>khoảng ${vnd(q.avg * SoCore.CHI * fx())} một chỉ</small>` : ""}</dd></div><div><dt>Đã bỏ ra</dt><dd>${nat(q.cost, s)}</dd></div><div><dt>Đang giữ</dt><dd>${q.qty ? qtyT(q.qty, s) : "0"}</dd></div></dl></div>` : ""}`;
    $("soHead").innerHTML = H + Q; $("soSide").innerHTML = D + N; draw(s, q); logT(s, q);
  }
  // cả danh mục: bảng lãi lỗ từng tài sản + giá trị so với vốn theo thời gian
  const big = v => vnd(v).replace(/ (\D+)$/, " <span>$1</span>"), sg = v => (v >= 0 ? "+" : "") + vnd(v).replace(/^-/, "−");
  const ic = s => `<span class="av" aria-hidden="true">${s[0]}</span>`;
  // tên quỹ trong dữ liệu viết hoa cả chữ, đưa về chữ thường, giữ nguyên tên viết tắt
  // tên quỹ gốc viết hoa cả chữ: bỏ "Quỹ đầu tư", hạ thường, giữ hoa tên riêng và chữ viết tắt
  const PN = ["Việt Nam", "Bảo Việt", "Bản Việt", "Rồng Việt", "Rồng Vàng", "Phú Hưng", "An Bình", "Thành Công", "VinaCapital", "Mirae Asset", "Eastspring Investments", "Manulife", "Lighthouse", "Ballad", "Bordier", "Flagship", "Discovery", "United", "Amber", "Diamond", "Lead", "Capital"], AC = /^(MB|LP|SSI|DC|VND|NTP|KIM|VCBF|ESG|DFVN|ETF|VN30|VN100|VNFIN|DCVFM|SSIAM)$/;
  const nice = n => { n = (n || "").trim(); if (n !== n.toUpperCase() || n.length < 14) return n; let t = n.replace(/^QUỸ ĐẦU TƯ /, "").split(" ").map(w => AC.test(w) ? w : w === "VNDIAMOND" ? "VNDiamond" : w.toLowerCase()).join(" "); for (const p of PN) t = t.replace(new RegExp("(^| )" + p.toLowerCase() + "(?= |$)"), "$1" + p); return t[0].toUpperCase() + t.slice(1); };
  function whole(L, T) {
    const dT = T.v - T.c, due = L.filter(x => x.a.due && x.a.m > 0), rest = L.filter(x => !due.includes(x)), F1 = x => usd(x.s) ? fx() : 1;
    const PT = v => pct(v).replace(/^-/, "−");
    $("soHead").innerHTML = `<p class="cap0">${msk ? "Lãi lỗ trên vốn đang giữ" : "Tổng giá trị"}${L.some(x => hasLive(x.s)) ? ` ${pxBtn}` : ""}</p>${hideBtn()}` + (msk ? `<h1 class="tot ${cls(dT)}">${T.c > 0 ? PT(dT / T.c * 100) : "0%"}</h1><p class="chg">Đang che số tiền trên máy này.</p>` : `<h1 class="tot">${big(T.v)}</h1><p class="chg"><b class="${cls(dT)}">${sg(dT)}</b> ${T.c > 0 ? `${PT(dT / T.c * 100)} so với ${vnd(T.c)} vốn đang giữ` : ""}${Math.abs(T.r) >= 1 ? `. Đã chốt <b class="${cls(T.r)}">${sg(T.r)}</b>` : ""}</p>`);
    $("soSide").innerHTML = `<div class="hd"><h2>Kỳ này cần mua</h2><b>${due.length ? msk ? due.length + " mã" : vnd(due.reduce((t, x) => t + x.a.amt * F1(x), 0)) : "Không có"}</b></div><ul class="todo">${due.map(x => `<li>${ic(x.s)}<div><b>${x.s}</b><small>${msk ? "Đến kỳ mua" : nat(x.a.amt, x.s)}</small></div><em title="Gấp mấy lần mức mua thường">${xT(x.a.m)}</em><button class="btn pri" data-a="now" data-sym="${x.s}">Ghi đã mua</button></li>`).join("")}${rest.map(x => `<li class="off">${ic(x.s)}<div><b>${x.s}</b><small>${x.a.due ? "Giá chưa rẻ, kỳ này nghỉ" : `${x.a.off ? "Bỏ qua kỳ này" : x.a.done ? "Đã mua kỳ này" : "Chưa đến kỳ"}, kỳ tới ${dayName(x.a.next)}`}</small></div></li>`).join("")}</ul>`;
    $("soLog").innerHTML = `<div class="hd"><h2>Tài sản</h2><span class="btns"><button class="btn" data-a="add">Thêm mã</button><button class="btn" data-a="mua">Ghi lệnh</button></span></div><table class="ast0"><thead><tr><th>Mã</th><th>Số lượng</th><th>Giá vốn</th><th>Giá bây giờ</th><th>1D</th><th>30D</th><th>Giá trị</th><th>Lãi lỗ</th><th>Tỷ trọng</th></tr></thead><tbody>${L.map(x => { const d = x.v - x.c, w = T.v ? x.v / T.v * 100 : 0; return `<tr data-s="${x.s}"><td>${ic(x.s)}<div><button class="nmb" data-s="${x.s}">${x.s}</button>${x.a.miss.length ? `<button class="xtag w" data-a="miss" data-sym="${x.s}">Quên ${x.a.miss.length} kỳ</button>` : ""}<small>${esc(nice(state.fundData[x.s].name || ""))}</small></div></td><td class="q" data-l="Số lượng">${x.q.qty ? qtyT(x.q.qty, x.s) : "—"}</td><td class="q" data-l="Giá vốn">${x.q.qty && x.q.avg ? price(x.q.avg, x.s) : "—"}</td><td class="q" data-l="Giá bây giờ">${price(x.px, x.s)}</td>${[1, 30].map(n => { const c = HsCore.chg({ rows: rows(x.s), px: x.px, live: !!x.n.live }, n, todayISO()); return `<td class="q ${HieuSuat.cl(c)}" data-l="${n}D">${HieuSuat.pc(c)}</td>`; }).join("")}<td class="v"><b>${x.q.qty ? nat(x.val, x.s) : "Chưa có lệnh"}</b></td><td class="g">${x.c > 0 ? `<b class="${cls(d)}">${pct(d / x.c * 100).replace(/^-/, "−")}</b>${msk ? "" : `<small>${usd(x.s) ? (x.val >= x.q.cost ? "+" : "−") + nat(Math.abs(x.val - x.q.cost), x.s) : sg(d)}</small>`}` : "—"}</td><td class="w"><i class="wb"><u style="width:${w.toFixed(1)}%"></u></i>${Math.round(w)}%</td></tr>`; }).join("")}</tbody></table>`;
    const P = L.map(x => ({ n: x.n, r: rows(x.s), log: x.q.log, f: usd(x.s) ? fx() : 1, i: 0, k: 0, q: 0, avg: 0, px: 0 })), day = v => new Date(v).toISOString().slice(0, 10), d0 = P.flatMap(p => p.log.map(x => x.d)).sort()[0], days = [...new Set(P.flatMap(p => p.r.map(v => day(v[0]))))].filter(d => d >= d0).concat(todayISO()).sort().filter((d, i, a) => d !== a[i - 1]), V = [], C = [];
    for (const d of days) { let v = 0, c = 0; for (const p of P) { while (p.i < p.r.length && day(p.r[p.i][0]) <= d) p.px = p.r[p.i++][1]; while (p.k < p.log.length && p.log[p.k].d <= d) { const x = p.log[p.k++]; p.q = Math.max(0, p.q + (x.t === "ban" ? -x.qty : x.qty)); p.avg = x.avg || 0; } v += p.q * (d === todayISO() ? p.n.px : p.px) * p.f; c += p.q * p.avg * p.f; } const time = Date.parse(d) / 1e3; V.push({ time, value: v / 1e6 }); C.push({ time, value: c / 1e6 }); }
    ser.ema.setData([]); ser.emaW.setData([]); marks.L = []; homeV = new Map(V.map((v, i) => [v.time, [v.value * 1e6, C[i].value * 1e6]])); if (msk) V.forEach((v, i) => { v.value = C[i].value > 0 ? (v.value / C[i].value - 1) * 100 : 0; C[i].value = 0; }); const few = V.length < 10; $("soHome").classList.toggle("few", few);
    if (few) { const mx = Math.max(T.v, T.c, 1), up = T.v >= T.c, need = T.v > 0 ? (T.c / T.v - 1) * 100 : 0; $("soHead").insertAdjacentHTML("beforeend", `<dl class="cmpb"><div><dt>Vốn đang giữ</dt><dd><i style="width:${(T.c / mx * 100).toFixed(1)}%"></i><b>${msk ? "100%" : vnd(T.c)}</b></dd></div><div><dt>Giá trị bây giờ</dt><dd class="now"><i style="width:${(T.v / mx * 100).toFixed(1)}%"></i><b>${msk ? T.c > 0 ? Math.round(T.v / T.c * 100) + "%" : "" : vnd(T.v)}</b></dd></div></dl><p class="cmpn">${T.c > 0 ? up ? `Danh mục giảm quá ${nf2.format(Math.round((1 - T.c / T.v) * 1000) / 10)}% thì mới bắt đầu lỗ.` : `Danh mục cần tăng ${nf2.format(Math.round(need * 10) / 10)}% để về hoà vốn.` : ""} Biểu đồ theo thời gian sẽ hiện khi sổ có từ 10 ngày dữ liệu.</p>`); }
    ser.px.setData(V); ser.ar.setData(V); ser.avg.setData(C); marks.refresh(); tag(); padRight(chart, 0, V.length);
    $("soRange").innerHTML = ""; $("soLeg").innerHTML = msk ? `<span class="blue">— <b>Lãi lỗ</b></span><span>- - <b>Hoà vốn</b></span><span>Đường xanh nằm trên đường chấm là đang lãi, nằm dưới là đang lỗ. Đơn vị: % trên vốn đang giữ.</span>` : `<span class="blue">— <b>Giá trị</b></span><span>- - <b>Vốn đang giữ</b></span><span>Đường xanh nằm trên đường chấm là đang lãi, nằm dưới là đang lỗ. Đơn vị: triệu đồng.</span>`;
  }
  function logT(s, q) {
    const px = now(s).px;
    $("soLog").innerHTML = `<div class="hd"><h2>Nhật ký lệnh</h2><span class="btns"><button class="btn" data-a="dky">Nhập lệnh định kỳ</button><button class="btn" data-a="dau">Nhập vị thế có sẵn</button></span></div>${q.log.length ? `<div class="tw"><table class="solog"><thead><tr><th>Ngày</th><th>Lệnh</th><th>Số tiền</th><th>Gấp vốn ${hp("Lệnh này gấp mấy lần mức mua thường của bạn.")}</th><th>Giá</th><th>Số lượng</th><th>Giá vốn sau lệnh</th><th>Lệnh này nay ${hp("Riêng lệnh đó, tính từ giá mua tới giá bây giờ.")}</th><th></th></tr></thead><tbody>${[...q.log].reverse().filter((x, i) => all || i < 12 || x.id === pick).map(x => { const m = mulOf(x), r = x.t === "ban" ? null : (px / x.px - 1) * 100;
      return `<tr data-id="${x.id}" class="${x.id === pick ? "on" : ""}"><td data-l="Ngày">${dmy(x.d)}</td><td data-l="Lệnh"><b class="k ${x.t}">${{ mua: "Mua", ban: "Bán", dau: "Có sẵn" }[x.t]}</b></td><td data-l="Số tiền">${nat(x.amt, s)}${x.vnd ? `<small>${vnd(x.vnd)}</small>` : ""}</td><td data-l="Gấp vốn">${m ? `<span class="xm ${m >= 1.5 ? "hi" : ""}">${xT(m)}</span>` : "—"}</td><td data-l="Giá">${price(x.px, s)}${x.tmp ? "<small>tạm tính</small>" : ""}</td><td data-l="Số lượng">${qtyT(x.qty, s)}</td><td data-l="Giá vốn sau lệnh">${x.avg ? price(x.avg, s) : "—"}</td><td data-l="Lệnh này nay" class="${x.t === "ban" ? cls(x.gain) : cls(r)}">${x.t === "ban" ? "chốt " + (x.gain >= 0 ? "+" : "") + nat(x.gain, s) : pct(r)}</td><td class="ac"><button class="lnk" data-a="edit" data-id="${x.id}">Sửa</button><button class="lnk" data-a="del" data-id="${x.id}">Xoá</button></td>${x.note ? `<td class="nt">${esc(x.note)}</td>` : ""}</tr>`; }).join("")}</tbody></table></div>${q.log.length > 12 && !all ? `<p><button class="btn" data-a="all">Xem cả ${q.log.length} lệnh</button></p>` : ""}<p class="muted">Bấm một lệnh để xem nó trên biểu đồ. "Tạm tính" là ngày đó chưa có giá, web sẽ tự tính lại khi có.</p>` : `<p class="muted">Chưa có lệnh nào cho ${s}.</p>`}`;
  }

  // ---------- biểu đồ ----------
  class Marks {
    constructor() { this.L = []; const me = this; this._v = [{ update() {}, zOrder: () => "top", renderer: () => ({ draw: t => t.useMediaCoordinateSpace(o => me.draw(o)) }) }]; }
    attached(o) { this.c = o.chart; this.s = o.series; this.up = o.requestUpdate; } detached() {} updateAllViews() {} paneViews() { return this._v; } refresh() { if (this.up) this.up(); }
    draw({ context: c, mediaSize: { width: W, height: H } }) {
      const ts = this.c.timeScale(), used = [], P = this.L.map(m => ({ m, x: ts.timeToCoordinate(m.time), y: this.s.priceToCoordinate(m.px) })).filter(p => p.x !== null && p.y !== null && p.x > -20 && p.x < W + 20);
      const th = themeNow(), col = m => m.t === "ban" ? th.sell : m.t === "dau" ? th.cost : m.x >= 1.5 || m.t === "nay" ? th.buy : th.buyLo;
      for (const p of P.sort((a, b) => (a.m.t !== "kh") - (b.m.t !== "kh"))) { const m = p.m, r = m.t === "kh" ? 2.6 : m.t === "nay" ? 8 : m.t === "mua" ? 3.5 + 1.6 * Math.sqrt(Math.min(m.x || 1, 10)) : 6; c.beginPath(); c.arc(p.x, p.y, r, 0, 7);
        if (m.t === "kh") { c.fillStyle = th.bg; c.fill(); c.lineWidth = 1.5; c.strokeStyle = th.buyLo; c.stroke(); continue; }
        c.fillStyle = col(m); c.fill(); c.lineWidth = 2; c.strokeStyle = th.bg; c.stroke();
        if (m.id === pick || m.t === "nay") { c.beginPath(); c.arc(p.x, p.y, r + 4, 0, 7); c.lineWidth = 2; c.strokeStyle = m.t === "nay" ? th.buy : th.nav; c.stroke(); } }
      c.textAlign = "center"; c.textBaseline = "middle";
      // thứ tự giành chỗ cho nhãn: kỳ này, lệnh đang chọn, bán và có sẵn, lệnh thật đậm nhất, rồi tới điểm của kế hoạch
      const pr = m => m.t === "nay" ? 2e3 : m.id === pick ? 1e3 : m.t === "ban" || m.t === "dau" ? 500 : m.t === "mua" ? 100 + (m.x || 1) : m.x || 1;
      const buy = [];
      for (const p of P.sort((a, b) => pr(b.m) - pr(a.m))) { const m = p.m, nay = m.t === "nay"; if (m.t === "kh") continue; if (m.t === "mua" && m.id !== pick) { buy.push(p); continue; } c.font = (nay ? "700 14px" : "600 12px") + " 'Be Vietnam Pro',sans-serif";
        const tx = m.t === "ban" ? "Bán" : m.t === "dau" ? "Có sẵn" : m.x ? xT(m.x) : "Mua", h = nay ? 24 : 19, w = c.measureText(tx).width + (nay ? 16 : 12), up = m.t === "ban" || m.t === "dau"; let y = up ? p.y - 12 - h : p.y + (nay ? 17 : 13), x = Math.max(1, Math.min(W - w - 1, p.x - w / 2));
        if (nay && y + h > H) y = p.y - 17 - h; if (y < 0 || y + h > H || used.some(u => x < u[0] + u[2] + 3 && x + w + 3 > u[0] && y < u[1] + u[3] + 2 && y + h + 2 > u[1])) continue; used.push([x, y, w, h]);
        roundedRect(c, x, y, w, h, 6); c.fillStyle = col(m); c.fill(); c.fillStyle = m.t === "mua" && !(m.x >= 1.5) ? "#fff" : m.t === "mua" || nay ? th.onBuy : "#fff"; c.fillText(tx, x + w / 2, y + h / 2 + .5); }
      // lệnh mua thật: xếp nhãn nhiều tầng, lớn trước
      const Q = buy.map(p => ({ x: p.x, y: p.y, r: 3.5 + 1.6 * Math.sqrt(Math.min(p.m.x || 1, 10)), m: p.m.x || 1, text: p.m.x ? xT(p.m.x) : "Mua" })), T = placeTags(c, Q, W, H, "600 12px 'Be Vietnam Pro',sans-serif", 19, 12, used, [[0, 0], [1, 0]]);
      T.forEach((t, k) => { if (!t) return; const p = buy[k], m = p.m; if (t.leg) { c.strokeStyle = col(m); c.lineWidth = 1; c.globalAlpha = .55; c.beginPath(); c.moveTo(p.x, t.up ? p.y - Q[k].r : p.y + Q[k].r); c.lineTo(p.x, t.up ? t.y + t.h : t.y); c.stroke(); c.globalAlpha = 1; } roundedRect(c, t.x, t.y, t.w, t.h, 6); c.fillStyle = col(m); c.fill(); c.fillStyle = !(m.x >= 1.5) ? "#fff" : th.onBuy; c.fillText(Q[k].text, t.x + t.w / 2, t.y + t.h / 2 + .5); });
    }
  }
  let homeV = new Map();
  function mkChart() {
    const LC = LightweightCharts; chart = LC.createChart($("soChart"), { autoSize: true, crosshair: { mode: LC.CrosshairMode.Normal }, localization: { priceFormatter: v => nf2.format(v < 1000 ? v : Math.round(v)) }, rightPriceScale: { scaleMargins: { top: .12, bottom: .16 } } });
    const o = { priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false };
    ser = { ar: chart.addAreaSeries({ ...o, lineWidth: 1, lineColor: "rgba(0,0,0,0)" }), ema: chart.addLineSeries({ ...o, color: "#f59e0b", lineWidth: 2 }), emaW: chart.addLineSeries({ ...o, color: "#a78bfa", lineWidth: 2, lineStyle: LC.LineStyle.Dashed }), avg: chart.addLineSeries({ ...o, color: "#3b9eff", lineWidth: 2, lineType: LC.LineType.WithSteps }), px: chart.addLineSeries({ ...o, crosshairMarkerVisible: true, lineWidth: 2 }) };
    ["ema", "emaW"].forEach(k => ser[k].applyOptions({ autoscaleInfoProvider: () => null }));
    marks = new Marks(); ser.px.attachPrimitive(marks); tags = new AxisTags(); ser.px.attachPrimitive(tags); chart.applyOptions({ timeScale: { minBarSpacing: .02 }, localization: { priceFormatter: axisFmt(v => cur === "*" && hide ? pct(v).replace(/^-/, "−") : nf2.format(v < 1000 ? v : Math.round(v)), tags) } }); theme(CHART_THEMES[document.body.classList.contains("light") ? "light" : "dark"]);
    chart.subscribeCrosshairMove(hidden(e => { const t = $("soTip"); if (!e.point || !e.time) { t.hidden = true; return; }
      if (cur === "*") { const h = homeV.get(e.time); if (!h) { t.hidden = true; return; } const d = h[0] - h[1]; t.innerHTML = `<b>${dmy(new Date(e.time * 1e3).toISOString().slice(0, 10))}</b>${msk ? "" : `<br>Giá trị ${vnd(h[0])}<br>Vốn ${vnd(h[1])}`}<br><span class="${cls(d)}">${d >= 0 ? "Lãi" : "Lỗ"} ${msk ? "" : vnd(Math.abs(d)) + ", "}${h[1] > 0 ? `${nf2.format(Math.round(Math.abs(d) / h[1] * 1000) / 10)}%` : ""}</span>`; t.hidden = false; const w = $("soChart").clientWidth; t.style.left = Math.max(4, Math.min(w - t.offsetWidth - 70, e.point.x + 14)) + "px"; t.style.top = "10px"; return; }
      let b = null, bd = 14; for (const m of marks.L) { const x = chart.timeScale().timeToCoordinate(m.time); if (x !== null && Math.abs(x - e.point.x) < bd) { bd = Math.abs(x - e.point.x); b = m; } }
      if (!b) { t.hidden = true; return; } t.innerHTML = b.tip; t.hidden = false; const w = $("soChart").clientWidth; t.style.left = Math.max(4, Math.min(w - t.offsetWidth - 70, e.point.x + 14)) + "px"; t.style.top = "10px"; }));
    chart.subscribeClick(e => { if (!e.point) return; let b = null, bd = 16; for (const m of marks.L) { const x = chart.timeScale().timeToCoordinate(m.time); if (x !== null && Math.abs(x - e.point.x) < bd) { bd = Math.abs(x - e.point.x); b = m; } } if (b && b.t !== "kh" && b.t !== "nay") choose(b.id, false); });
  }
  function draw(s, q) {
    const r = rows(s), A = alignCached(r), pt = f => r.map((v, i) => ({ time: toChartTime(v[0]), value: f(v, i) })).filter(v => v.value != null && isFinite(v.value));
    const nw = now(s), tdy = Date.parse(todayISO()) / 1e3, P0 = pt(v => v[1]); if (!nw.day && tdy > P0[P0.length - 1].time) P0.push({ time: tdy, value: nw.px }); ser.px.setData(P0); ser.ar.setData([]); ser.ema.setData(emaDayEnough(r) ? pt((v, i) => A.emaD[i]) : []); const eW = emaWeekEnough(r) ? weeklyEmaSeries(r) : null; ser.emaW.setData(eW ? pt((v, i) => eW[i]) : []);
    const T = x => { const k = Date.parse(x.d + "T00:00:00Z"); let lo = 0, hi = r.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (r[m][0] < k) lo = m + 1; else hi = m; } return toChartTime(r[lo][0]); };
    marks.L = q.log.map(x => { const m = mulOf(x), g = (now(s).px / x.px - 1) * 100; return { id: x.id, t: x.t, time: T(x), px: x.px, x: m, tip: `<b>${{ mua: "Mua", ban: "Bán", dau: "Có sẵn" }[x.t]} ${nat(x.amt, s)}${m ? ", " + xT(m) : ""}</b><br>${dayName(x.d)}/${x.d.slice(0, 4)}, giá ${price(x.px, s)}<br>${x.t === "ban" ? `Chốt ${nat(x.gain, s)}` : `Đến nay <span class="${cls(g)}">${pct(g)}</span>`}${x.note ? "<br>" + esc(x.note) : ""}` }; });
    const p0 = planOf(s), ad = advice(s);
    if (showKh) { const wk = new Set(q.log.filter(x => x.t === "mua").map(x => SoCore.week(x.d))), from = new Date(last(s)[0] - 3 * 365 * 864e5).toISOString().slice(0, 10);
      const B = runBacktest(r, { ...DEFAULTS, ...asP(p0), dcaDays: p0.days, dcaWeekday: p0.wd || 0, buyAmount: p0.base, startDate: from, endDate: "", lumpsum: 0 }).buys;
      for (const b of B) { const d = new Date(b.time).toISOString().slice(0, 10); if (wk.has(SoCore.week(d)) || ad.due && SoCore.week(d) === SoCore.week(todayISO())) continue; marks.L.push({ id: "kh", t: "kh", time: toChartTime(b.time), px: b.price, x: b.mult, tip: `<b>Kế hoạch: ${xT(b.mult)} (${nat(p0.base * b.mult, s)})</b><br>${dayName(d)}/${d.slice(0, 4)}, giá ${price(b.price, s)}<br>Sổ không có lệnh mua tuần này` }); } }
    if (ad.due && ad.m > 0) marks.L.push({ id: "nay", t: "nay", time: nw.day || tdy <= toChartTime(last(s)[0]) ? toChartTime(last(s)[0]) : tdy, px: nw.px, x: ad.m, tip: `<b>Kỳ này nên mua ${xT(ad.m)} (${nat(ad.amt, s)})</b><br>${ad.why}` });
    const av = new Map(); q.log.forEach(x => av.set(T(x), x.avg)); let c = null; const D = [];
    for (const v of r) { const t = toChartTime(v[0]); if (av.has(t)) c = av.get(t); if (av.size) D.push(c ? { time: t, value: c } : { time: t }); }
    ser.avg.setData(D.some(v => v.value) ? D.slice(D.findIndex(v => v.value)) : []); marks.refresh();
    $("soRange").innerHTML = [["first", "Từ lệnh đầu"], [12, "1 năm"], [36, "3 năm"], [60, "5 năm"], [0, "Tất cả"]].filter(b => b[0] !== "first" || q.log.length).map(b => `<button data-r="${b[0]}" class="${String(range) === String(b[0]) ? "active" : ""}">${b[1]}</button>`).join("") + `<span class="tgs"><label><input type="checkbox" id="soKh" ${showKh ? "checked" : ""}>Hiện điểm mua theo kế hoạch</label>${hp("Vòng rỗng là lúc kế hoạch bảo mua mà sổ không có lệnh. Chấm đặc là lệnh bạn đã mua thật. Rê chuột vào chấm để xem ngày, giá và bội số.")}</span>`;
    $("soLeg").innerHTML = `<span><i class="dot" style="background:var(--green)"></i>Lệnh bạn đã mua</span><span><i class="dot ring"></i>Điểm mua theo kế hoạch</span><span><i class="dot" style="background:#e5484d"></i>Bán</span><span class="blue">— <b>Giá vốn của bạn</b></span>${emaDayEnough(r) ? `<span class="orangec">— <b>EMA200 ngày</b> ${price(A.emaD[r.length - 1], s)}</span>` : ""}${eW ? `<span class="purplec">- - <b>EMA200 tuần</b> ${price(eW[r.length - 1], s)}</span>` : ""}`;
    tag(); zoom(q);
  }
  function zoom(q) {
    if (keep) { chart.timeScale().setVisibleRange(keep); keep = null; return; }
    const r = rows(cur), end = r[r.length - 1][0]; if (range === 0) return padRight(chart, 0, ser.px.data().length);
    const from = range === "first" ? q.log.length ? Math.min(Date.parse(q.log[0].d) - 45 * 864e5, end - 180 * 864e5) : end - 365 * 864e5 : end - range * 30.44 * 864e5;
    padRight(chart, Math.max(0, r.findIndex(v => v[0] >= from)), ser.px.data().length);
  }
  function choose(id, move) {
    pick = pick === id ? null : id; document.querySelectorAll("#soLog tr[data-id]").forEach(t => t.classList.toggle("on", t.dataset.id === pick)); marks.refresh();
    const m = marks.L.find(x => x.id === pick), v = chart.timeScale().getVisibleRange(); if (!m) return;
    if (move) { if (v && (m.time < v.from || m.time > v.to)) { range = 0; chart.timeScale().fitContent(); } $("soChart").scrollIntoView({ block: "center", behavior: "smooth" }); }
    else { let t = document.querySelector(`#soLog tr[data-id="${id}"]`); if (!t) { logT(cur, pos(cur)); t = document.querySelector(`#soLog tr[data-id="${id}"]`); } if (t) t.scrollIntoView({ block: "nearest", behavior: "smooth" }); }
  }
  // Trang chung: đường giá trị xanh có tô nhạt, vốn là đường chấm. Trang một mã: giá đen (trắng), giá vốn xanh.
  function skin() { if (!chart) return; const t = themeNow(), h = cur === "*", LS = LightweightCharts.LineStyle; ser.px.applyOptions({ color: h ? t.cost : t.nav }); ser.avg.applyOptions({ color: h ? t.text : t.cost, lineStyle: h ? LS.Dotted : LS.Solid }); ser.ar.applyOptions({ topColor: t.fill, bottomColor: "rgba(0,0,0,0)" }); chart.applyOptions({ grid: { vertLines: { visible: !h }, horzLines: { visible: !h } }, timeScale: { borderVisible: !h }, rightPriceScale: { borderVisible: !h } }); }
  function theme(t) { if (!chart) return; chart.applyOptions({ layout: { background: { color: t.bg }, textColor: t.text }, grid: { vertLines: { color: t.grid }, horzLines: { color: t.grid } }, timeScale: { borderColor: t.border }, rightPriceScale: { borderColor: t.border } }); ser.px.applyOptions({ color: t.nav }); ser.ema.applyOptions({ color: t.ema }); ser.emaW.applyOptions({ color: t.emaW }); skin(); marks.refresh(); if (cur) tag(); }
  const tag = () => tags.set(cur === "*" ? hide ? [[ser.px, "Lãi lỗ"]] : [[ser.px, "Giá trị"], [ser.avg, "Vốn"]] : [[ser.px, "Giá"], [ser.avg, "Giá vốn"]]);

  // ---------- hộp ghi lệnh ----------
  let F = null;
  function form(o) {
    const s = o.sym || (cur !== "*" && cur) || syms()[0] || state.active; F = { id: o.id || null, t: o.t || "mua", sym: s, ccy: o.vnd || (!o.id && usd(s) && s !== "BTC") ? "VND" : usd(s) ? "USD" : "VND", auto: o.id ? !!o.auto : true, how: "tot" };
    const held = syms(), opt = f => `<option value="${f.symbol}" ${f.symbol === s ? "selected" : ""}>${f.symbol}${f.name ? ", " + esc(f.name.slice(0, 48)) : ""}</option>`, G = [["Đang theo dõi", f => held.includes(f.symbol)], ["Quỹ và ETF", f => !f.isStock && !["GOLD", "BTC"].includes(f.symbol) && !held.includes(f.symbol)], ["Vàng, BTC", f => ["GOLD", "BTC"].includes(f.symbol) && !held.includes(f.symbol)], ["Cổ phiếu VN30", f => f.isStock && !held.includes(f.symbol)]];
    $("soDlg").innerHTML = `<form method="dialog" id="soF"><h2>${o.id ? "Sửa lệnh" : "Ghi vào sổ"}</h2><div class="seg" id="fT">${[["mua", "Mua"], ["ban", "Bán"], ["dky", "Định kỳ"], ["dau", "Có sẵn"]].filter(k => !o.id || k[0] !== "dky").map(k => `<button type="button" data-t="${k[0]}">${k[1]}</button>`).join("")}</div>
      <label class="f"><span>Mã</span><select id="fS">${G.map(g => { const L = state.funds.filter(g[1]); return L.length ? `<optgroup label="${g[0]}">${L.map(opt).join("")}</optgroup>` : ""; }).join("")}</select></label>
      <label class="f"><span id="fDl">Ngày</span><input type="date" id="fD" max="${todayISO()}" value="${o.d || todayISO()}"></label>
      <div class="f" id="fCr"><span>Nhập bằng</span><span class="tg"><span class="seg" id="fC"><button type="button" data-c="VND">Đồng</button><button type="button" data-c="USD">USD</button></span><label id="fXr">tỷ giá ${hp("Số đồng đổi 1 USD lúc bạn mua. Sửa lại nếu mua ở giá khác.")} <input id="fX" inputmode="decimal" value="${nfVND.format(o.fx || fx())}"></label></span></div>
      <label class="f" id="fAr"><span id="fAl"></span><input id="fA" inputmode="decimal" autocomplete="off"></label>
      <label class="f" id="fGr"><span id="fGl"></span><input id="fGv" inputmode="decimal" autocomplete="off"></label>
      <label class="f" id="fQr"><span id="fQl"></span><input id="fQ" inputmode="decimal" autocomplete="off"></label>
      <div class="f" id="fLr"><span>Lãi lỗ chưa ghi nhận ${hp("Phần trăm lãi lỗ sàn đang hiện cho vị thế này. Web dùng để suy ra giá hiện tại.")}</span><span class="tg"><span class="seg" id="fSg"><button type="button" data-g="1">Lãi</button><button type="button" data-g="-1">Lỗ</button></span><span class="un pc"><input id="fL" inputmode="decimal" autocomplete="off" aria-label="Phần trăm lãi lỗ"><i>%</i></span></span></div>
      <label class="f" id="fPr"><span id="fPl"></span><input id="fP" inputmode="decimal" autocomplete="off"></label>
      <div id="fK"><label class="f"><span>Đến ngày</span><input type="date" id="fE" max="${todayISO()}" value="${todayISO()}"></label>
      <div class="f"><span>Nhịp mua</span><span class="tg"><select id="fG" aria-label="Nhịp mua"><option value="1">Mỗi tuần</option><option value="2">2 tuần</option><option value="4">4 tuần</option><option value="m">Mỗi tháng</option></select><select id="fW" aria-label="Thứ">${WD.slice(1, 6).map((w, i) => `<option value="${i + 1}">${w}</option>`).join("")}</select></span></div>
      <label class="c"><input type="checkbox" id="fM"> Lúc giá rẻ có mua thêm theo kế hoạch ${hp("Tích thì kỳ nào giá rẻ, số tiền được nhân lên theo kế hoạch của mã. Bỏ tích thì mọi kỳ như nhau.")}</label></div>
      <label class="f"><span>Ghi chú</span><input id="fN" maxlength="120" value="${esc(o.note || "")}"></label>
      <div class="fpv" id="fV" aria-live="polite"></div><div class="btns"><button class="btn pri" id="fOk" value="ok">Lưu</button><button class="btn" value="no" formnovalidate>Đóng</button></div></form>`;
    fit(!!o.id);
    const k = K(s), f = o.vnd && o.fx ? o.fx : 1;
    if (o.id) { put("fA", o.vnd || o.amt, fmt); if (!o.auto || o.t === "ban") put("fQ", o.qty / k, fq); if (!o.auto) put("fP", o.amt * f / (o.qty / k), fmt);
      if (o.t === "dau") { const c = o.amt / o.qty, w = now(s).px / c - 1; put("fGv", c * f * k, fmt); F.sg = o.pxn ? (o.pl < 0 ? -1 : 1) : w < 0 ? -1 : 1; F.pick = !!o.pxn; put("fL", Math.abs(o.pl != null ? o.pl : Math.round(w * 1e4) / 100), fmt); } }
    else if (o.amt) put("fA", usd(s) && F.ccy === "VND" ? Math.round(o.amt * fx() / 1000) * 1000 : o.amt, fmt);
    sync(); $("soDlg").showModal(); if (!o.id) (F.t === "mua" || F.t === "dky" ? $("fA") : F.t === "dau" ? $("fGv") : $("fQ")).focus();
  }
  const fmt = v => new Intl.NumberFormat("vi-VN", { maximumFractionDigits: Math.abs(v) >= 1000 ? 0 : Math.abs(v) >= 1 ? 2 : 6 }).format(v), fq = v => new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 8 }).format(v);
  // Số do web tự điền thì giữ nguyên giá trị gốc, chỉ đọc lại từ chữ khi người dùng đã sửa ("3.174" không bao giờ thành 3,174).
  const put = (id, v, f) => { const e = $(id); e.value = f(v); e._t = e.value; e._v = v; }, got = (id, thou) => { const e = $(id), t = e.value.replace(/−/g, "-"); return t && e.value === e._t ? e._v : parseNum(t, thou); };
  const mny = id => got(id, 1), qn = () => got("fQ", F.sym === "BTC" || F.sym === "GOLD" ? 0 : 1);
  const rate = () => !usd(F.sym) || F.ccy === "USD" ? 1 : parseNum($("fX").value, 1) || fx();
  function labels() {      // nhãn, ô nào hiện, giá gợi ý
    const s = F.sym, u = usd(s), c = F.ccy === "USD" ? "USD" : "đồng"; if (!u) F.ccy = "VND";
    $("fT").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.t === F.t)); $("fC").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.c === F.ccy));
    $("fCr").hidden = !u; $("fXr").hidden = F.ccy !== "VND"; const open = F.t === "dau", K0 = F.t === "dky"; $("fK").hidden = !K0; $("fQr").hidden = K0; $("fW").hidden = $("fG").value === "m"; $("fAr").hidden = open; $("fPr").hidden = open || K0; $("fGr").hidden = $("fLr").hidden = !open; $("fGl").innerHTML = `Giá vốn trung bình một ${unit(s)} (${c}) ${hp("Trên sàn thường ghi là giá trung bình hoặc giá vốn.")}`;
    $("fDl").textContent = open ? "Tính đến ngày" : K0 ? "Từ ngày" : "Ngày"; $("fAl").textContent = `${F.t === "ban" ? "Tiền thu về" : K0 ? "Mỗi lần mua" : "Số tiền mua"} (${c})`; $("fQl").textContent = open ? `Tổng số đang nắm giữ (${unit(s)})` : `Số lượng (${unit(s)})`; $("fPl").textContent = `Giá một ${s === "BTC" ? "BTC" : unit(s)} (${c})`;
  }
  function sync() {
    labels(); const s = F.sym;
    const p = SoCore.priceAt(rows(s), $("fD").value || todayISO()); const lv = p.tmp && $("fD").value === todayISO() && now(s).live ? now(s).px : null; F.lv = !!lv; F.sug = (lv || p.px) * K(s) * rate(); F.tmp = p.tmp && !lv; $("fP").placeholder = `${fmt(F.sug)}, ${lv ? "trực tiếp" : "giá của web"}`;
    calc();
  }
  // đo loại lệnh cao nhất rồi giữ cố định, để hộp và nút Lưu không nhảy khi đổi lựa chọn
  function fit(edit) { const D = $("soDlg"), form = $("soF"), t = F.t, was = D.open; form.style.minHeight = ""; if (!was) { D.style.visibility = "hidden"; D.show(); } let h = 0; for (const x of ["mua", "ban", "dau", ...(edit ? [] : ["dky"])]) { F.t = x; labels(); h = Math.max(h, form.offsetHeight); } F.t = t; labels(); form.style.minHeight = h + "px"; if (!was) { D.close(); D.style.visibility = ""; } }
  const k0 = () => K(F.sym);
  function px() { return mny("fP") || F.sug; }
  // danh sách lệnh định kỳ: giá để web tự lấy, bỏ qua kỳ đã có lệnh mua
  function series() {
    const s = F.sym, a = mny("fA"), R = rate(), d0 = $("fD").value, d1 = $("fE").value, r = rows(s), lastD = new Date(last(s)[0]).toISOString().slice(0, 10), min = new Date(r[0][0]).toISOString().slice(0, 10); if (!d0 || !d1 || d0 > d1 || d1 > todayISO()) return "Chọn từ ngày trước đến ngày, không quá hôm nay."; if (!(a > 0)) return "Nhập số tiền mỗi lần mua.";
    if (d0 < min) return `Dữ liệu ${s} bắt đầu từ ${dmy(min)}.`;
    const g = $("fG").value, L = [], iso = t => new Date(t).toISOString().slice(0, 10), have = of(s).filter(x => x.t === "mua"), key = d => g === "m" ? d.slice(0, 7) : SoCore.week(d), done = new Set(have.map(x => key(x.d))), A = alignCached(r), pl = asP(planOf(s)); let skip = 0, t = Date.parse(d0), n = 0; const day0 = +d0.slice(8);
    if (g !== "m") while (new Date(t).getUTCDay() !== +$("fW").value) t += 864e5;
    for (;;) { let d; if (g === "m") { const b = new Date(d0); const y = b.getUTCFullYear(), m = b.getUTCMonth() + n; d = iso(Date.UTC(y, m, Math.min(day0, new Date(Date.UTC(y, m + 1, 0)).getUTCDate()))); } else d = iso(t + n * +g * 7 * 864e5); n++; if (d > d1) break; if (done.has(key(d))) { skip++; continue; }
      let m = 1; if ($("fM").checked) { let i = r.findIndex(v => v[0] >= Date.parse(d)); if (i < 0) i = r.length; m = i > 0 ? buyMultiplier(r[i - 1][1], A.emaD[i - 1], A.emaW[i - 1], { ...pl, buyMode: "always", enableMult: true }) : 1; }
      const x = { id: Date.now().toString(36) + "k" + n + Math.random().toString(36).slice(2, 5), sym: s, d, t: "mua", c: Date.now() + n, u: Date.now(), auto: 1, amt: a * m / R, base: a / R }; if (usd(s) && F.ccy === "VND") { x.vnd = a * m; x.fx = R; } x.qty = x.amt / SoCore.priceAt(r, d).px; const nt = $("fN").value.trim(); if (nt) x.note = nt; L.push(x); if (L.length > 2000) break; }
    return L.length ? { L, skip } : skip ? "Các kỳ này đều đã có lệnh trong sổ." : "Không có kỳ mua nào trong khoảng này.";
  }
  function calc(from) {
    if (F.t === "dau") { const g = mny("fGv"); if (!F.pick && g > 0) F.sg = now(F.sym).px < g / k0() / rate() ? -1 : 1; $("fSg").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", +b.dataset.g === (F.sg || 1))); }
    if (F.t === "dky") { const z = series(), v = $("fV"); $("fOk").disabled = typeof z === "string"; if (typeof z === "string") { v.innerHTML = z; return; } const n = SoCore.position([...of(F.sym), ...z.L], rows(F.sym)); v.innerHTML = `<b>Ghi ${z.L.length} lệnh, tổng ${nat(z.L.reduce((t, x) => t + x.amt, 0), F.sym)}.</b> Từ ${dmy(z.L[0].d)} đến ${dmy(z.L[z.L.length - 1].d)}, giá lấy theo web.${z.skip ? ` Bỏ qua ${z.skip} kỳ đã có lệnh.` : ""} Giá vốn sẽ là ${price(n.avg, F.sym)}.`; return; }
    if (F.t !== "dau") {
      const a = mny("fA"), q = qn();
      if (from === "q") { if (F.t === "mua" && a && q) { put("fP", a / q, fmt); } else if (q) put("fA", q * px(), fmt); }
      else if (from === "a" || from === "p") { if (F.t === "ban" && from === "p" && q) put("fA", q * px(), fmt); else if (a && F.t === "ban") put("fQ", +(a / px()).toFixed(8), fq); }
      F.auto = !$("fP").value.trim() && !F.lv; $("fQ").placeholder = F.t === "mua" && a ? "khoảng " + fq(+(a / px()).toFixed(F.sym === "BTC" ? 8 : 2)) : "";
      if (F.t === "mua" && from !== "q" && $("fP").value.trim() && a) put("fQ", +(a / px()).toFixed(F.sym === "BTC" ? 8 : 4), fq);
      if (F.t === "mua" && !$("fP").value.trim()) $("fQ").value = "";
    } else F.auto = false;
    const x = build(), v = $("fV");
    if (typeof x === "string") { v.innerHTML = x; $("fOk").disabled = true; return; }
    if (x.t === "dau") {
      const s = F.sym, n0 = Live[s] ? now(s) : { px: last(s)[1], day: last(s)[0] }, w = n0.px, c = x.amt / x.qty, real = (w / c - 1) * 100, val = x.amt * (1 + x.pl / 100), n2 = SoCore.position([...of(s).filter(t => t.id !== F.id), x], rows(s)), two = v => nat(v, s) + (usd(s) ? ` (${vnd(v * fx())})` : ""), gap = Math.abs(x.pxn / w - 1) * 100, wrong = Math.sign(real) !== Math.sign(x.pl) && Math.abs(real) > 3 && Math.abs(x.pl) > 3, src = n0.live ? "giá trực tiếp" : `giá web ngày ${fmtDate(n0.day)}`;
      $("fOk").disabled = !!n2.bad; v.innerHTML = `<dl class="pvd"><div><dt>Đã bỏ ra</dt><dd>${two(x.amt)}</dd></div><div><dt>Giá trị hiện tại</dt><dd>${two(val)}</dd></div><div><dt>${x.pl < 0 ? "Đang lỗ" : "Đang lãi"}</dt><dd class="${cls(x.pl)}">${val >= x.amt ? "+" : ""}${two(val - x.amt)}</dd></div><div><dt>Suy ra giá ${s} lúc này</dt><dd>${price(x.pxn, s)}</dd></div></dl>${n2.bad ? `<p class="neg">Số này không đủ cho lệnh bán ngày ${dmy(n2.bad.d)}.</p>` : wrong ? `<p class="orangec">Bạn đang chọn ${x.pl < 0 ? "Lỗ" : "Lãi"}, nhưng ${src} là ${price(w, s)}, ${real < 0 ? "thấp" : "cao"} hơn giá vốn. Có phải đang ${real < 0 ? "lỗ" : "lãi"} không?</p>` : gap > 25 ? `<p class="orangec">Giá suy ra lệch ${nf2.format(Math.round(gap))}% so với ${src} (${price(w, s)}). Kiểm tra lại ba số trên.</p>` : ""}`; return;
    }
    const others = of(F.sym).filter(t => t.id !== F.id), b = SoCore.position(others, rows(F.sym)), n = SoCore.position([...others, x], rows(F.sym)), m = mulOf(x), r = SoCore.resolve(x, rows(F.sym));
    $("fOk").disabled = !!n.bad;
    v.innerHTML = n.bad ? `<b class="neg">Không bán được: ngày đó bạn chưa có đủ ${qtyT(r.qty, F.sym)}.</b>` : `<b>${{ mua: "Mua", ban: "Bán", dau: "Đang có" }[x.t]} ${qtyT(r.qty, F.sym)}, giá ${""}${price(r.px, F.sym)}${F.sym === "GOLD" ? " một ounce" : ""}.</b>${m ? ` Gấp ${nf2.format(Math.round(m * 10) / 10)} lần mức thường.` : ""} ${x.t === "ban" ? `Lãi lỗ chốt: ${nat(n.log.find(t => t.id === x.id).gain, F.sym)}.` : b.avg ? `Giá vốn từ ${price(b.avg, F.sym)} thành ${price(n.avg, F.sym)}.` : ""}${F.auto && F.tmp ? " Ngày này chưa có giá, web tạm lấy giá gần nhất rồi tự sửa sau." : ""}`;
  }
  function build() {
    const s = F.sym, k = K(s), R = rate(), d = $("fD").value; if (!d || d > todayISO()) return "Chọn ngày không quá hôm nay.";
    if (d < new Date(rows(s)[0][0]).toISOString().slice(0, 10)) return `Dữ liệu ${s} bắt đầu từ ${fmtDate(rows(s)[0][0])}.`;
    const x = { id: F.id || Date.now().toString(36) + Math.random().toString(36).slice(2, 7), sym: s, d, t: F.t, c: F.id ? (S.tx.find(t => t.id === F.id) || {}).c : Date.now(), u: Date.now() }; let a, q;
    if (F.t === "dau") {
      q = qn(); const g = mny("fGv"), l0 = got("fL", 0), l = l0 === null ? null : Math.abs(l0) * (F.sg || 1), miss = [!(g > 0) && "giá vốn trung bình", !(q > 0) && "tổng số đang nắm giữ", l === null && "lãi lỗ %"].filter(Boolean);
      if (miss.length) return `Còn thiếu: ${miss.join(", ")}.`; if (l <= -100) return "Mức lỗ phải nhỏ hơn 100%."; a = g * q; x.pl = l; x.pxn = g / k0() / R * (1 + l / 100);
    } else { a = mny("fA"); q = F.auto && F.t === "mua" ? (a || 0) / px() : qn() || (a || 0) / px(); if (!(a > 0) || !(q > 0)) return F.t === "mua" ? "Nhập số tiền mua. Giá và số lượng có thể để trống." : "Nhập số lượng bán."; if (F.auto) x.auto = 1; }
    x.amt = a / R; x.qty = q * k; if (usd(s) && F.ccy === "VND") { x.vnd = a; x.fx = R; }
    if (F.t === "mua") { const o = F.id && S.tx.find(t => t.id === F.id); x.base = o && o.sym === s && o.base ? o.base : planOf(s).base; }
    const n = $("fN").value.trim(); if (n) x.note = n; return x;
  }
  function commit() {
    if (F.t === "dky") { const z = series(); if (typeof z === "string") return; const ids = new Set(z.L.map(x => x.id)), s = F.sym, had = S.plan[s]; if (!had) S.plan[s] = { ...planOf(s), base: z.L[0].base, since: todayISO() }; S.tx = S.tx.concat(z.L); cur = s; pick = null; range = "first"; save(); render(); toast(`Đã ghi ${z.L.length} lệnh ${s}.`, () => { S.tx = S.tx.filter(x => !ids.has(x.id)); if (!had) delete S.plan[s]; save(); render(); }); return; }
    const x = build(); if (typeof x === "string") return; S.tx = S.tx.filter(t => t.id !== x.id).concat(x); if (!S.plan[x.sym]) S.plan[x.sym] = { ...planOf(x.sym), since: todayISO() }; cur = x.sym; pick = x.t === "dau" ? null : x.id; save(); render(); toast(`Đã lưu: ${{ mua: "mua", ban: "bán", dau: "có sẵn" }[x.t]} ${x.sym}, ${nat(x.amt, x.sym)}.`); }

  // ghi bù các kỳ quên: tích = đã mua, bỏ tích = không mua
  function missForm(s) {
    const a = advice(s), D = $("soDlg"); F = null; const u = usd(s) ? "USD" : "đ";
    D.innerHTML = `<form method="dialog"><h2>Các kỳ ${s} chưa ghi</h2><p>Kỳ nào đã mua thì để dấu tích, sửa số tiền nếu khác. Giá lấy theo ngày đó.</p><div class="missw"><table class="miss">${a.miss.map((x, i) => `<tr><td><label class="c"><input type="checkbox" data-i="${i}" checked> ${dayName(x.d)}</label></td><td><span class="xtag o">${xT(x.m)}</span></td><td style="text-align:right"><input inputmode="decimal" data-v="${i}" aria-label="Số tiền ${dmy(x.d)}" > ${u}</td></tr>`).join("")}</table></div><div class="btns"><button class="btn pri" value="ok">Lưu</button><button class="btn" value="none">Không mua kỳ nào</button><button class="btn" value="no">Để sau</button></div></form>`; D.returnValue = ""; a.miss.forEach((x, i) => { const e = D.querySelector(`[data-v="${i}"]`); e.value = e._t = fmt(a.p.base * x.m); e._v = a.p.base * x.m; });
    D.addEventListener("close", () => { const v = D.returnValue; if (v !== "ok" && v !== "none") return; const add = [], sk = []; a.miss.forEach((x, i) => { const e = D.querySelector(`[data-v="${i}"]`), amt = e.value === e._t ? e._v : parseNum(e.value, 1); if (v === "ok" && D.querySelector(`[data-i="${i}"]`).checked && amt > 0) add.push({ id: Date.now().toString(36) + "b" + i + Math.random().toString(36).slice(2, 5), sym: s, d: x.d, t: "mua", c: Date.now() + i, u: Date.now(), auto: 1, amt, qty: amt / SoCore.priceAt(rows(s), x.d).px, base: a.p.base }); else sk.push(x.d); });
      const tx0 = S.tx, sk0 = skips(s); S.tx = S.tx.concat(add); (S.skip = S.skip || {})[s] = [...sk0, ...sk]; save(); render(); toast([add.length && `Đã ghi bù ${add.length} lệnh`, sk.length && `bỏ qua ${sk.length} kỳ`].filter(Boolean).join(", ") + ".", () => { S.tx = tx0; S.skip[s] = sk0; save(); render(); }); }, { once: true }); D.showModal();
  }
  let tt; function toast(m, undo) { const t = $("soToast"); t.innerHTML = `<span>${m}</span>${undo ? `<button class="lnk">Hoàn tác</button>` : ""}`; if (undo) t.lastChild.onclick = () => { undo(); t.hidden = true; }; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => t.hidden = true, undo ? 9000 : 3500); }
  function ask(h, p, B) { return new Promise(ok => { const d = $("soDlg"); d.innerHTML = `<form method="dialog"><h2>${h}</h2><p>${p}</p><div class="btns">${B.map((b, i) => `<button class="btn ${i ? "" : "pri"}" value="${b[0]}">${b[1]}</button>`).join("")}</div></form>`; d.returnValue = ""; F = null; d.addEventListener("close", () => ok(d.returnValue || "no"), { once: true }); d.showModal(); }); }

  // ---------- sổ mẫu ----------
  function mkDemo() {
    demo = true; S = { v: 1, tx: [], plan: {}, del: {}, skip: {} }; pick = null; cur = "*"; range = "first"; const P = { spw: 5, days: 5, wd: 1, mode: "always", mult: true, cap: 5 }; let n = 0;
    for (const [s, base, yr, sd] of [["E1VFVN30", 1e6, 1.6, 3], ["DCDS", 1e6, 1.1, 3], ["BTC", 30, 1.3, 8]]) { if (!state.fundData[s]) continue; const p = S.plan[s] = { ...P, spw: spwSym(s), days: spwSym(s), since: new Date(Date.now() - 21 * 864e5).toISOString().slice(0, 10), base, sd, sw: sd, cap: 5 }, r = rows(s), A = alignCached(r), t0 = r[r.length - 1][0] - yr * 365 * 864e5; let w = null, i0 = r.findIndex(v => v[0] >= t0);
      const add = o => S.tx.push({ id: "m" + n++, sym: s, c: n, u: 1, ...o }), iso = i => new Date(r[i][0]).toISOString().slice(0, 10), q0 = base * 25 / r[i0][1]; add({ d: iso(i0), t: "dau", qty: q0, amt: base * 27 });
      for (let i = i0 + 1; i < r.length; i++) { const k = SoCore.week(iso(i)); if (k === w) continue; const go = w !== null; w = k; if (!go || k % 11 === 3) continue; if (s === "E1VFVN30" && SoCore.week(todayISO()) - k <= 3) continue; const m = buyMultiplier(r[i - 1][1], A.emaD[i - 1], A.emaW[i - 1], asP(p)); add({ d: iso(i), t: "mua", base, amt: Math.round(base * m / (base / 10)) * (base / 10), qty: Math.round(base * m / (base / 10)) * (base / 10) / r[i][1] }); }
      if (s === "DCDS") { const i = r.length - 45; add({ d: iso(i), t: "ban", qty: q0 * .4, amt: q0 * .4 * r[i][1], note: "Rút bớt tiêu Tết" }); } }
    S.cash = { have: 3e7, month: 15e6, d: todayISO(), t: Date.now(), u: 1 };
    render(); window.scrollTo(0, 0);
  }

  // ---------- tự sao lưu mỗi ngày ----------
  const Bk = {
    db: null, dir: null, perm: "none", at: null, err: "", can: "showDirectoryPicker" in window,
    open() { return this.db || (this.db = new Promise((ok, no) => { const r = indexedDB.open("dca_so_backup", 1); r.onupgradeneeded = () => { r.result.createObjectStore("snaps"); r.result.createObjectStore("kv"); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); })); },
    async op(s, m, f) { const d = await this.open(); return new Promise((ok, no) => { const t = d.transaction(s, m), q = f(t.objectStore(s)); t.oncomplete = () => ok(q && q.result); t.onerror = () => no(t.error); }); },
    async init() { try { this.dir = await this.op("kv", "readonly", o => o.get("dir")) || null; if (this.dir) this.perm = await this.dir.queryPermission({ mode: "readwrite" }); } catch (e) { this.dir = null; } this.at = localStorage.getItem("dca_so_saved"); await this.run(); if (S.tx.length && !demo) render(); },
    auto() { clearTimeout(this.t); this.t = setTimeout(() => this.run().then(() => { if (!demo && $("soNote")) { $("soNote").innerHTML = this.note(); this.box(); } }), 700); },
    async run() {
      if (demo || !S.tx.length) return; const day = todayISO(), cfg = collectConfig();
      try { await this.op("snaps", "readwrite", o => o.put(cfg, day)); const k = (await this.op("snaps", "readonly", o => o.getAllKeys())).sort(); for (const x of k.slice(0, -30)) await this.op("snaps", "readwrite", o => o.delete(x)); } catch (e) {}
      if (this.dir && this.perm === "granted") try { const w = await (await this.dir.getFileHandle("dca-sao-luu-" + day + ".json", { create: true })).createWritable(); await w.write(JSON.stringify(cfg, null, 1)); await w.close(); this.err = ""; this.mark(day); } catch (e) { this.err = "Không ghi được vào thư mục sao lưu. Hãy chọn lại thư mục."; }
    },
    mark(d) { this.at = d; try { localStorage.setItem("dca_so_saved", d); } catch (e) {} },
    async pick() { try { this.dir = await showDirectoryPicker({ id: "dca", mode: "readwrite" }); this.perm = "granted"; await this.op("kv", "readwrite", o => o.put(this.dir, "dir")); await this.run(); } catch (e) { if (e.name !== "AbortError") this.err = "Trình duyệt không cho dùng thư mục này. Thử thư mục khác, ví dụ trong Documents."; } render(); },
    async allow() { this.perm = await this.dir.requestPermission({ mode: "readwrite" }); await this.run(); render(); },
    note() {
      if (!S.tx.length) return ""; if (this.err) return `<div class="sonote bad"><span>${this.err}</span><button class="btn" data-a="pickdir">Chọn lại</button></div>`;
      if (this.dir && this.perm !== "granted") return `<div class="sonote"><span>Trình duyệt cần bạn cho phép lại để tiếp tục tự sao lưu vào thư mục.</span><button class="btn" data-a="allow">Cho phép</button></div>`;
      const d = this.at ? (Date.parse(todayISO()) - Date.parse(this.at)) / 864e5 : 99; return d > 7 ? `<div class="sonote calm"><span>${DongBo.on() ? "Sổ đang đồng bộ, lấy lại được bằng mã. Nên tải thêm một bản, phòng khi mất mã." : "Sổ chưa có bản sao lưu. Xoá dữ liệu trình duyệt là mất sổ."}</span>${this.can ? `<button class="btn" data-a="pickdir">Tự sao lưu mỗi ngày</button>` : ""}<button class="btn" data-a="exp">Tải một bản</button></div>` : ""; },
    async box() { const b = $("soBk"); if (!b) return; if (demo || !S.tx.length) { b.innerHTML = ""; return; } let k = []; try { k = (await this.op("snaps", "readonly", o => o.getAllKeys())).sort().reverse(); } catch (e) {}
      b.innerHTML = `<details class="sobk"><summary>Sao lưu và khôi phục${this.at ? `, bản gần nhất ${dmy(this.at)}` : ""}</summary><p>${this.dir && this.perm === "granted" ? `Mỗi ngày mở web, sổ tự ghi vào thư mục "${esc(this.dir.name)}".` : this.can ? "Chọn một thư mục, mỗi ngày mở web sổ sẽ tự ghi một file vào đó. Chọn thư mục Google Drive hay OneDrive thì có luôn bản trên mạng." : "Trình duyệt này không tự ghi vào thư mục được. Hãy tải bản sao lưu bằng tay, hoặc dùng Chrome, Edge trên máy tính."}</p><div class="btns">${this.can ? `<button class="btn" data-a="pickdir">${this.dir ? "Đổi thư mục" : "Chọn thư mục"}</button>` : ""}<button class="btn" data-a="exp">Tải bản sao lưu</button>${k.length ? `<span class="tg"><select id="soSnap" aria-label="Bản đã lưu">${k.map(d => `<option value="${d}">Bản ngày ${dmy(d)}</option>`).join("")}</select><button class="btn" data-a="snap">Quay về bản này</button></span>` : ""}</div></details>`; },
  };

  // ---------- sự kiện ----------
  async function act(a, e) {
    const id = e.target.closest("[data-id]") && e.target.closest("[data-id]").dataset.id;
    const sy = (e.target.closest("[data-sym]") || { dataset: {} }).dataset.sym || cur;
    if (a === "mua" || a === "dau" || a === "dky") form({ t: a, sym: cur === "*" ? null : cur }); else if (a === "add") form({ t: "mua", sym: state.funds.map(f => f.symbol).find(s => !syms().includes(s)) });
    else if (a === "now") { const v = advice(sy); form({ t: "mua", sym: sy, amt: v.amt }); }
    else if (a === "skip") { const s = cur, d = todayISO(); (S.skip = S.skip || {})[s] = [...skips(s), d]; save(); render(); toast("Đã bỏ qua kỳ này.", () => { S.skip[s] = S.skip[s].filter(x => x !== d); save(); render(); }); }
    else if (a === "rm") removeSym(cur); else if (a === "miss") missForm(sy); else if (a === "cash") cashForm();
    else if (a === "plan") { const p = planOf(cur), s = cur, u = usd(s); if (demo) return toast("Đây là sổ mẫu nên không sửa kế hoạch."); saveSymParams(s, { ...paramsForSym(s, readLastParams()), dcaDays: p.days, dcaWeekday: p.wd, buyMode: p.mode, enableMult: p.mult, stepPctW: p.sw, multCap: p.cap, buyAmount: p.base, ...(u ? { buyUsd: p.base } : { buyVnd: p.base / 1000 }), ...(s === "BTC" ? { stepBtc: p.sd } : { stepStd: p.sd, stepPctBuy: p.sd }) });
      if (state.active === s) setParams(paramsForSym(s, readLastParams())); else state.vs = state.vs === s ? null : state.vs; if (state.active === s) window.render(); else setActive(s); showPage("chart"); }
    else if (a === "edit") { const x = S.tx.find(t => t.id === id); if (x) form({ ...SoCore.resolve(x, rows(x.sym)), auto: x.auto }); }
    else if (a === "del") { const x = S.tx.find(t => t.id === id); if (!x) return; S.tx = S.tx.filter(t => t !== x); S.del[id] = Date.now(); if (!S.tx.some(t => t.sym === x.sym) && !demo) delete S.plan[x.sym]; const p = planOf(x.sym); save(); render(); toast(`Đã xoá lệnh ngày ${dmy(x.d)}.`, () => { delete S.del[id]; x.u = Date.now(); S.tx.push(x); if (!S.plan[x.sym]) S.plan[x.sym] = p; cur = x.sym; save(); render(); }); }
    else if (a === "all") { all = true; logT(cur, pos(cur)); } else if (a === "demo") mkDemo(); else if (a === "sync") DongBo.open(); else if (a === "px") refresh(); else if (a === "hide") { toggleHide(); const b = $("pgSo").querySelector("[data-a=hide]"); if (b) b.focus({ preventScroll: true }); } else if (a === "undemo") { demo = false; S = { v: 1, tx: [], plan: {}, del: {}, skip: {} }; cur = pick = null; read(); $("pgSo").innerHTML = ""; render(); }
    else if (a === "exp") { exportConfig(); render(); } else if (a === "pickdir") Bk.pick(); else if (a === "allow") Bk.allow();
    else if (a === "snap") { const s = await Bk.op("snaps", "readonly", o => o.get($("soSnap").value)); if (s) { state._cfgBackup = collectConfig(); applyConfig(s, true); showCfgMsg("Đã quay về bản đã lưu.", false, true); } }
  }
  render = hidden(render); logT = hidden(logT); draw = hidden(draw); choose = hidden(choose);
  function toggleHide() { hide = !hide; try { localStorage.setItem(HK, hide ? "1" : "0"); } catch (e) {} $("soTip") && ($("soTip").hidden = true); if (!$("pgSo").hidden) render(1); }
  return {
    hiding: () => hide, toggleHide,
    init() {
      read(); booted = true; const D = document.createElement("dialog"); D.id = "soDlg"; const t = document.createElement("div"); t.id = "soToast"; t.hidden = true; t.setAttribute("role", "status"); document.body.append(D, t);
      $("pgSo").addEventListener("change", e => { if (e.target.id === "soKh") { showKh = e.target.checked; draw(cur, pos(cur)); } });
      $("pgSo").addEventListener("click", e => { const b = e.target.closest("[data-a]"); if (b) return act(b.dataset.a, e); const i = e.target.closest("[data-s]"); if (i) { cur = i.dataset.s; pick = null; all = false, showKh = true; range = "first"; render(); window.scrollTo(0, 0); return; }
        const r = e.target.closest("#soRange button"); if (r) { range = r.dataset.r === "first" ? "first" : +r.dataset.r; $("soRange").querySelectorAll("button").forEach(x => x.classList.toggle("active", x === r)); return zoom(pos(cur)); } const l = e.target.closest("#soLog tr[data-id]"); if (l) choose(l.dataset.id, true); });
      D.addEventListener("click", e => { if (!F) return; const b = e.target.closest("button"); if (!b) return; if (b.dataset.g) { F.sg = +b.dataset.g; F.pick = true; sync(); } if (b.dataset.t) { F.t = b.dataset.t; if (F.t === "dau" && !F.sg) F.sg = 1; if (!F.id && F.sym === "BTC" && !$("fGv").value && !$("fA").value) F.ccy = "USD"; sync(); } if (b.dataset.c && b.dataset.c !== F.ccy) { const r = parseNum($("fX").value, 1) || fx(), k = b.dataset.c === "USD" ? 1 / r : r, V = ["fA", "fP", "fGv"].map(i => [i, mny(i)]); F.ccy = b.dataset.c; V.forEach(([i, v]) => { if (v) put(i, v * k, fmt); }); sync(); } });
      D.addEventListener("change", e => { if (!F) return; if (e.target.id === "fS") { F.sym = e.target.value; F.ccy = F.sym === "BTC" ? "USD" : "VND"; ["fP", "fQ", "fGv", "fL"].forEach(i => $(i).value = ""); F.pick = false; fit(!!F.id); sync(); } if (["fD", "fX", "fG"].includes(e.target.id)) sync(); if (["fE", "fW", "fM"].includes(e.target.id)) calc(); });
      D.addEventListener("input", e => { if (!F) return; if (e.target.id === "fL" && /^\s*[-−]/.test(e.target.value)) { e.target.value = e.target.value.replace(/[-−]/g, ""); F.sg = -1; F.pick = true; sync(); return; } const k = { fA: "a", fQ: "q", fP: "p" }[e.target.id]; if (k || e.target.id === "fGv" || e.target.id === "fL") calc(k); });
      D.addEventListener("submit", e => { if (F && e.submitter && e.submitter.value === "ok") commit(); });
      Bk.init(); const both = () => { pull(); pullVN(); }; both(); setInterval(both, 60000); document.addEventListener("visibilitychange", both);
    },
    pullVN, refresh, hasLive, nice, held: () => demo ? [] : syms().filter(s => SoCore.position(S.tx.filter(x => x.sym === s), state.fundData[s].rows).qty > 0), show() { render(); pull(); pullVN(); }, has: () => S.tx.length > 0 && !demo, theme,
    dump() { if (!demo) return JSON.parse(JSON.stringify(S)); try { return JSON.parse(localStorage.getItem(KEY)) || { v: 1, tx: [], plan: {}, del: {}, skip: {} }; } catch (e) { return { v: 1, tx: [], plan: {}, del: {}, skip: {} }; } },
    load(o, replace) { demo = false; const e = { v: 1, tx: [], plan: {}, del: {}, skip: {} }; o = o && Array.isArray(o.tx) ? { ...e, ...o } : e; if (!replace) read(); S = replace ? o : SoCore.merge(S, o); cur = pick = null; if ($("pgSo")) $("pgSo").innerHTML = ""; chart = null; save(); if (!$("pgSo").hidden) render(); },
    // Nhận bản đã gộp từ máy khác: giữ nguyên trang đang xem, không đẩy ngược lên lại.
    syncLoad(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {} if (demo) return; S = { v: 1, plan: {}, del: {}, skip: {}, ...o }; if (cur && cur !== "*" && !syms().includes(cur)) { cur = pick = null; } if ($("pgSo").hidden || $("soDlg").open) return; if (!$("soSide") || !syms().length) { $("pgSo").innerHTML = ""; chart = null; render(); } else render(1); },
    exported() { Bk.mark(todayISO()); },
    // Cho trang Mô phỏng: mỗi mã đang có bao nhiêu và trung bình mỗi tháng kế hoạch chi bao nhiêu (tiền gốc của mã).
    forecast() { if (demo) return []; return syms().map(s => { const p = planOf(s), r = rows(s), end = r[r.length - 1][0], from = Math.max(r[0][0], end - 5 * 31557600000), mo = Math.max(1, (end - from) / (864e5 * 30.4375)), wk = p.base * (p.spw || 5) / p.days * (365.25 / 7 / 12);
      let m = wk; if (mo >= 12) try { m = runBacktest(r, { ...DEFAULTS, ...asP(p), dcaDays: p.days, dcaWeekday: p.wd || 0, buyAmount: p.base, startDate: dayOf(from), endDate: "", lumpsum: 0 }).totalInvested / mo; } catch (e) {} const u = usd(s);
      return { s, h: Math.round(pos(s).qty * now(s).px * (u ? 100 : 1)) / (u ? 100 : 1), m: u ? Math.round(m) : Math.round(m / 1e4) * 1e4 }; }).filter(x => x.h > 0 || x.m > 0); },
    askImport: o => ask("File này có sổ lệnh", `Sổ trong file có ${o.tx.length} lệnh, sổ của bạn đang có ${S.tx.length} lệnh. Gộp thì lệnh trùng chỉ giữ một bản.`, [["so", "Gộp vào sổ của tôi"], ["set", "Chỉ lấy cài đặt"], ["no", "Thôi"]]),
    usePlan(s, p) { if (demo) { demo = false; S = { v: 1, tx: [], plan: {}, del: {}, skip: {} }; read(); $("pgSo").innerHTML = ""; chart = null; } const had = S.plan[s]; S.plan[s] = { ...toPlan(p, s), since: (S.plan[s] || {}).since || todayISO() }; cur = s; save(); showPage("so"); toast(`Sổ sẽ nhắc mua ${s} theo kế hoạch này.`, () => { if (had) S.plan[s] = had; else delete S.plan[s]; cur = null; save(); $("pgSo").innerHTML = ""; chart = null; render(); }); },
    _s: () => S, now, live: s => { const n = now(s); return n.live ? n : null; }, tried: () => tried,
  };
})();
if (typeof window !== "undefined") window.So = So;
