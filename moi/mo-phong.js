/* MÔ PHỎNG: từ hôm nay góp đều thì sau này có bao nhiêu.
   SimCore chạy được cả ở Node (node test-mo-phong.js) lẫn trình duyệt.
   Cách tính:
   1. Lấy mức tăng giảm từng THÁNG từ 2007 tới nay. Mỗi kịch bản ghép các đoạn 12 tháng liền nhau bốc ngẫu nhiên;
      mọi mã dùng chung đoạn thời gian nên khi cả thị trường sập thì các mã cùng sập như thật.
   2. Quỹ non tuổi thiếu tháng nào thì suy ra từ VN-Index theo độ nhạy của chính nó.
   3. Mức tăng dài hạn KHÔNG lấy nguyên quá khứ: kéo về mức thận trọng của từng loại (ANCHOR).
      Lịch sử càng ngắn, giá càng giật thì kéo càng mạnh.
   4. BTC mấy năm nay bớt giật hơn hẳn trước, nên biên độ được thu theo 5 năm gần nhất.
      Ba giới hạn để đuôi không ra số viển vông: độ giật giảm dần còn cỡ một cổ phiếu sau 10 năm (dữ liệu: 87% năm 2016-18,
      46% hai năm gần nhất), phần không chắc của mức tăng tối đa 4% mỗi năm, và tổng giá trị BTC không vượt tổng giá trị vàng.
   5. Góp đều vào mã giật mạnh làm kết quả giữa cao hơn mức tăng của chính các mã. Phần này không chắc có thật,
      nên hạ đều (damp) để mức sinh lời thường gặp bằng đúng trung bình của các mã.
   6. Mức giữa của từng tháng được neo đúng vào mức tăng trung bình đã đặt, để kết quả không rung theo may rủi của lần bốc.
   7. Giữ càng lâu thì kết quả càng bớt chênh, vì tăng nóng rồi thường nguội lại. Xáo tháng ngẫu nhiên làm mất tính chất này
      nên biên độ được thu dần còn 60% từ năm thứ 5 (NARROW). Con số 60% chọn để khớp kết quả góp đều 10 năm có thật của
      30 cổ phiếu và các quỹ từ 2004 tới nay (node test-mo-phong.js soi). Riêng phía xấu của cổ phiếu lẻ và BTC thu ít hơn (80%), vì dữ liệu chỉ có mã còn sống.
   8. Mỗi kịch bản còn lệch thêm một chút vì không ai biết chắc mức tăng dài hạn. */
const SimCore = {
  N: 4000, FROM: 2007 * 12, BLOCK: 12, INFL: .04,
  ANCHOR: { fund: [.09, .04], stock: [.09, .04], gold: [.05, .03], btc: [.08, .08] },   // [mức thận trọng, độ không chắc]
  rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; },
  gauss(r) { return Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()); },
  // Map tháng -> ln(giá cuối tháng / cuối tháng trước). Bỏ tháng cuối nếu chưa hết tháng.
  monthly(rows) {
    const m = new Map(), key = t => { const d = new Date(t); return d.getUTCFullYear() * 12 + d.getUTCMonth(); }; for (const r of rows) if (r[1] > 0) m.set(key(r[0]), r[1]);
    const l = rows[rows.length - 1][0], lk = key(l); if (key(l + 5 * 864e5) === lk) m.delete(lk);
    const o = new Map(); for (const [k, v] of m) if (m.has(k - 1)) o.set(k, Math.log(v / m.get(k - 1))); return o;
  },
  stat(R) { const a = [...R.values()], n = a.length, mu = n ? a.reduce((s, x) => s + x, 0) / n : 0; return { n, mu, sd: n > 2 ? Math.sqrt(a.reduce((s, x) => s + (x - mu) ** 2, 0) / (n - 1)) : 0 }; },
  // Mức tăng mỗi năm dùng để tính, và độ không chắc của nó.
  growth(rows, kind, R) {
    R = R || this.monthly(rows); const s = this.stat(R), [a, tau] = this.ANCHOR[kind], A = Math.log(1 + a), T = s.n / 12, v = Math.max(s.sd * Math.sqrt(12), kind === "fund" && s.n < 24 ? .18 : .01) ** 2;
    const w = T ? tau * tau / (tau * tau + v / T) : 0, g = Math.exp(w * s.mu * 12 + (1 - w) * A) - 1;
    return { years: T, hist: T >= 1 ? Math.exp(s.mu * 12) - 1 : null, dca: () => T >= 1 ? this.rate([...R.values()].reduce((v, x) => (v + 1) * Math.exp(x), 0), 0, 1, 0, s.n) : null, g: Math.round(Math.max(-.05, Math.min(.2, g)) * 200) / 200, sd: Math.min(.04, tau * Math.sqrt(1 - w)), vol: s.sd * Math.sqrt(12) };
  },
  NARROW: .6, CALM_TO: .3,   // độ giật mỗi năm của BTC sau 10 năm
  // Giá BTC tối đa so với hôm nay: bằng tổng giá trị vàng (216 nghìn tấn trên mặt đất), vàng tăng 5% mỗi năm.
  room(gold, btc) { return gold > 0 && btc > 0 ? Math.max(3, gold * 6.95e9 / (btc * 20e6)) : 25; },
  calm(R, kind) { if (kind !== "btc" || R.size < 84) return 1; return Math.min(1, this.stat(new Map([...R].slice(-60))).sd / this.stat(R).sd); },
  // Chuỗi tháng đầy đủ, đã trừ trung bình, trên khung [from, to].
  series(R, base, from, to, kind, seed) {
    const r = this.rng(seed), out = [], vn = kind === "fund" || kind === "stock"; let b = 0, res = [];
    if (vn) { const P = [...R].filter(([k]) => base.has(k)).map(([k, v]) => [base.get(k), v]), n = P.length, mx = n ? P.reduce((s, p) => s + p[0], 0) / n : 0, my = n ? P.reduce((s, p) => s + p[1], 0) / n : 0, sb = this.stat(base).sd ** 2; let c = 0, x = 0; for (const p of P) { c += (p[0] - mx) * (p[1] - my); x += (p[0] - mx) ** 2; }
      b = (c + 12 * .8 * sb) / (x + 12 * sb); res = P.map(p => p[1] - my - b * (p[0] - mx)); } else { const m = this.stat(R).mu; res = [...R.values()].map(v => v - m); }
    if (res.length < 6) res = [-.03, -.015, 0, 0, .015, .03];
    const mb = this.stat(base).mu; for (let k = from; k <= to; k++) out.push(R.has(k) ? R.get(k) : (vn ? b * ((base.has(k) ? base.get(k) : mb) - mb) : 0) + res[Math.floor(r() * res.length)]);
    const m = out.reduce((s, v) => s + v, 0) / out.length; return out.map(v => v - m);
  },
  /* assets: [{rows, kind, have, add, g?, seed}], o: {years, up (mỗi năm góp thêm bao nhiêu, .1 = 10%), base: rows VN-Index}
     Chạy một lần cho years năm rồi cut(y) để xem ở năm y, nên kéo thanh năm không phải tính lại.
     Với mỗi kịch bản: H = phần từ tiền đang có, C = phần từ tiền góp. */
  run(assets, o) {
    if (o.damp == null) { const small = d => this.run(assets, { ...o, years: 10, N: 2000, raw: 1, damp: d }), a = small(0); let d = 0, r = a;
      if (a.h0 + a.m0 > 0) for (let k = 0; k < 2; k++) { d += Math.log((1 + r.rate[2]) / (1 + r.target)); r = small(d); }
      return this.run(assets, { ...o, damp: d }); }
    const N = o.N || this.N, M = o.years * 12, base = this.monthly(o.base), to = Math.max(...base.keys()), from = Math.max(this.FROM, Math.min(...base.keys())), L = to - from + 1, r = this.rng(20261229);
    const A = assets.map((a, i) => { const R = this.monthly(a.rows), G = this.growth(a.rows, a.kind, R), g = a.g == null ? G.g : a.g; return { ...a, sd: G.sd, S: this.series(R, base, from, to, a.kind, a.seed || i + 1).map(v => v * this.calm(R, a.kind)), mu: (Math.log(1 + g) - o.damp) / 12, g0: g }; });
    for (const a of A) if (a.kind === "btc") { const v = this.stat(new Map(a.S.map((x, i) => [i, x]))).sd * Math.sqrt(12), end = Math.min(1, this.CALM_TO / v); a.fade = Float64Array.from({ length: M }, (_, t) => 1 - (1 - end) * Math.min(1, t / 120)); a.lim = Float64Array.from({ length: M }, (_, t) => Math.log(o.room || 25) + (t + 1) / 12 * Math.log(1.05)); }
    const mk = n => Array.from({ length: n }, () => new Float64Array(N)), V = mk(M + 1), H = mk(M + 1), W = mk(o.years + 1), WP = mk(o.years + 1), paid = [0], kinds = ["vn", "gold", "btc"];
    const h0 = A.reduce((s, a) => s + a.have, 0), m0 = A.reduce((s, a) => s + a.add, 0); paid[0] = h0; for (let t = 1; t <= M; t++) paid.push(paid[t - 1] + m0 * (1 + (o.up || 0)) ** Math.floor((t - 1) / 12));
    for (let p = 0; p < N; p++) {
      const idx = new Int32Array(M); for (let t = 0; t < M; t += this.BLOCK) { const s = Math.floor(r() * L); for (let j = 0; j < this.BLOCK && t + j < M; j++) idx[t + j] = (s + j) % L; }
      const z = {}; for (const k of kinds) z[k] = this.gauss(r);
      const h = new Float64Array(M + 1), c = new Float64Array(M + 1); h[0] = h0;
      for (const a of A) { let x = a.have, y = 0; const d = a.mu + z[a.kind === "gold" || a.kind === "btc" ? a.kind : "vn"] * a.sd / 12; let lp = 0; for (let t = 0; t < M; t++) { let e = a.S[idx[t]] * (a.fade ? a.fade[t] : 1) + d; if (a.lim && lp + e > a.lim[t]) e = a.lim[t] - lp; lp += e; const f = Math.exp(e); x *= f; y = (y + a.add * (1 + (o.up || 0)) ** Math.floor(t / 12)) * f; h[t + 1] += x; c[t + 1] += y; } }
      for (let t = 0; t <= M; t++) { const v = h[t] + c[t]; V[t][p] = v; H[t][p] = h[t];}
    }
    if (!o.raw) { const X = A.map(a => a.have); for (let t = 0; t <= M; t++) { if (t) A.forEach((a, i) => { X[i] = (X[i] + a.add * (1 + (o.up || 0)) ** Math.floor((t - 1) / 12)) * (1 + a.g0) ** (1 / 12); }); const m = this.at(V[t].slice().sort(), .5), T1 = X.reduce((x, y) => x + y, 0), e = 1 - (1 - this.NARROW) * Math.min(1, Math.max(0, t - 12) / 48), solo = T1 > 0 ? X.reduce((x, y, i) => x + (A[i].kind === "stock" || A[i].kind === "btc" ? y : 0), 0) / T1 : 0, eb = e + (1 - e) * .5 * solo; if (m > 0) for (let p = 0; p < N; p++) { const v = V[t][p], n = v > 0 ? T1 * (v / m) ** (v < m ? eb : e) : 0; H[t][p] *= v > 0 ? n / v : 1; V[t][p] = n; } } }
    for (let p = 0; p < N; p++) { let w = 0, wp = 0; for (let t = 0; t <= M; t++) { const l = V[t][p] - paid[t]; if (l < w) { w = l; wp = l / paid[t]; } if (t % 12 === 0) { W[t / 12][p] = w; WP[t / 12][p] = wp; } } }
    const Q = [.1, .25, .5, .75, .9], S = V.map(a => a.slice().sort()), q = S.map(a => Q.map(x => this.at(a, x))), loss = S.map((a, t) => { let n = 0; while (n < N && a[n] < paid[t] - 1e-6) n++; return n / N; });
    const up = o.up || 0, cut = y => { const t = y * 12, wi = [...W[y].keys()].sort((a, b) => W[y][b] - W[y][a]), wo = x => { const i = wi[Math.min(N - 1, Math.floor(x * N))]; return [W[y][i], WP[y][i]]; };
      return { M: t, paid: paid.slice(0, t + 1), q: q.slice(0, t + 1), loss, end: V[t], H: H[t], C: V[t].map((v, i) => v - H[t][i]), h0, m0, up, worst: wo(.5), worstBad: wo(.9), rate: q[t].map(v => this.rate(v, h0, m0, up, t)) }; };
    const reach = (y, goal) => { let n = 0; for (const v of V[y * 12]) if (v >= goal) n++; return n / N; };
    return { ...cut(o.years), cut, reach, used: A.map(a => a.g0), target: this.rate(A.reduce((s, a) => { let x = a.have; for (let t = 0; t < M; t++) x = (x + a.add * (1 + up) ** Math.floor(t / 12)) * (1 + a.g0) ** (1 / 12); return s + x; }, 0), h0, m0, up, M) };
  },
  // Lãi mỗi năm quy đổi: gửi h0 ngay và góp m0 mỗi tháng với lãi đều này thì ra đúng v.
  rate(v, h0, m0, up, M) { if (!(h0 + m0 > 0) || !M) return 0; const f = r => { const i = (1 + r) ** (1 / 12); let x = h0; for (let t = 0; t < M; t++) x = (x + m0 * (1 + up) ** Math.floor(t / 12)) * i; return x; }; let a = -.95, b = 3; for (let k = 0; k < 50; k++) { const c = (a + b) / 2; if (f(c) < v) a = c; else b = c; } return (a + b) / 2; },
  at(sorted, x) { const i = x * (sorted.length - 1), a = Math.floor(i); return sorted[a] + (sorted[Math.min(a + 1, sorted.length - 1)] - sorted[a]) * (i - a); },
  // Mỗi tháng phải góp bao nhiêu để đạt goal với khả năng conf. Tiền cuối kỳ tỷ lệ thuận với mức góp nên tính thẳng, không cần dò.
  need(R, goal, conf) { if (!(R.m0 > 0)) return null; const a = Float64Array.from(R.C, (c, i) => Math.max(0, (goal - R.H[i]) / (c / R.m0))).sort(); return this.at(a, conf); },
  // Phổ kết quả: cột chia theo bội số của tiền bỏ ra, luôn có vạch đúng tại hoà vốn và tại lãi 100%.
  spread(R, bars) {
    const paid = R.paid[R.M], S = Float64Array.from(R.end).sort(), lo = Math.min(paid, Math.max(this.at(S, .03), paid * .02)), hi = Math.max(this.at(S, .97), paid * 1.01), n = Math.max(1, Math.min(8, Math.round(bars / Math.max(.5, Math.log2(hi / lo)))));
    let a = Math.floor(Math.log2(lo / paid) * n) + 1, b = Math.ceil(Math.log2(hi / paid) * n) - 1; a = Math.min(a, 0); b = Math.max(b, a + 1);
    const E = []; for (let k = a; k <= b; k++) E.push({ m: k / n, v: paid * 2 ** (k / n) }); const cnt = new Array(E.length + 1).fill(0); for (const v of S) { let i = 0; while (i < E.length && v >= E[i].v - 1e-6) i++; cnt[i]++; }
    let left = 1; return { n, paid, edges: E.map(e => e.v), bars: cnt.map((c, i) => { const p = c / S.length, o = { p, from: i ? E[i - 1].v : null, to: i < E.length ? E[i].v : null, tone: i < E.length && E[i].m <= 0 ? "l" : i < E.length && E[i].m <= 1 ? "w" : "g", least: left }; left -= p; return o; }) };
  },
  chance(R, goal) { let n = 0; for (const v of R.end) if (v >= goal) n++; return n / R.end.length; },
};
if (typeof module !== "undefined") module.exports = { SimCore };

// ---------- giao diện ----------
const MoPhong = typeof window === "undefined" ? null : (() => {
  const KEY = "dca_sim_v1", $ = id => document.getElementById(id), n1 = v => nf2.format(Math.round(v * 10) / 10), usd = s => assetCcy(s) === "USD", fx = () => (state.fx && state.fx.USDVND) || 25961, F = s => usd(s) ? fx() : 1;
  let P = { y: 10, up: 0, goal: 0, infl: SimCore.INFL * 100, rows: null }, rows = [], src = "", R = null, X = null, goal = 0, tm = 0, built = false;
  // Số mô phỏng chỉ đáng tin ở 2-3 chữ số đầu, nên làm tròn hẳn khi hiện.
  const mon = v => { const a = Math.abs(v), g = v < 0 ? "−" : ""; if (a < 1e5) return g + nfVND.format(Math.round(a / 1e3) * 1e3) + " đ"; const e = Math.pow(10, Math.floor(Math.log10(a)) - 2), r = Math.round(a / e) * e; return g + (r >= 1e9 ? nf2.format(r / 1e9) + " tỷ" : nf2.format(r / 1e6) + " triệu"); };
  const mon2 = v => { const e = Math.pow(10, Math.floor(Math.log10(v)) - 1), r = Math.round(v / e) * e; return r >= 1e9 ? nf2.format(r / 1e9) + " tỷ" : nf2.format(r / 1e6) + " tr"; };
  const pc = v => (v < 0 ? "−" : "") + nfVND.format(Math.abs(Math.round(v * 100))) + "%", num = (v, s) => usd(s) ? new Intl.NumberFormat("vi-VN", { maximumFractionDigits: v < 100 ? 2 : 0 }).format(v) : nfVND.format(Math.round(v));
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) {} };
  const G = s => SimCore.growth(state.fundData[s].rows, kindOf(s)), gc = {}, g = s => gc[s] || (gc[s] = G(s));
  function source() {
    if (P.rows) { src = "own"; return P.rows.filter(r => state.fundData[r.s]).map(r => ({ ...r })); }
    const L = So.forecast(); if (L.length) { src = "so"; return L; } src = ""; return [{ s: state.fundData.E1VFVN30 ? "E1VFVN30" : state.funds[0].symbol, h: 0, m: 3e6 }];
  }
  function calc() {
    const A = rows.map((r, i) => ({ rows: state.fundData[r.s].rows, kind: kindOf(r.s), have: (r.h || 0) * F(r.s), add: (r.m || 0) * F(r.s), g: r.g, seed: [...r.s].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7) })).filter(a => a.have + a.add > 0);
    R = A.length ? SimCore.run(A, { years: 30, up: P.up / 100, room: SimCore.room(state.gold && state.gold.rows[state.gold.rows.length - 1][1], state.fundData.BTC && state.fundData.BTC.rows[state.fundData.BTC.rows.length - 1][1]), base: (state.benchmark && state.benchmark.rows) || state.fundData.E1VFVN30.rows }) : null;
  }
  const yOpt = [5, 10, 15, 20];
  function build() {
    $("pgSim").innerHTML = `<section class="card" id="smTop"><div class="smH"><div><p class="cap0" id="smCap"></p><h1 class="tot" id="smMid"></h1><p class="smS" id="smSub"></p></div>
      <div class="smY"><label for="smR">Mô phỏng <b id="smYt"></b></label><input type="range" id="smR" min="1" max="30" step="1"><div class="seg">${yOpt.map(y => `<button data-y="${y}">${y} năm</button>`).join("")}</div></div></div>
      <h2 class="smT2" id="smPt"></h2><div class="smC" id="smP"></div><ul class="spk" id="smB"></ul><p class="smPs" id="smPs" aria-live="polite"></p></section>
      <section class="card" id="smW"><div class="hd"><h2>Số tiền lớn dần theo năm</h2></div><dl class="sm3" id="sm3"></dl><div class="smC" id="smC"></div><div class="legend"><span class="blue">— <b>Thường gặp</b></span><span><i class="bandk"></i>Khoảng từ xấu tới tốt</span><span>- - <b>Tiền bỏ ra</b></span></div></section>
      <div class="kpis" id="smK"></div>
      <section class="card" id="smA"></section>
      <section class="card" id="smG"><div class="hd"><h2>Mục tiêu của bạn</h2></div><div class="smGi"><label class="f"><span>Tôi muốn có</span><span class="un0"><input id="smGo" inputmode="numeric" autocomplete="off"><i>đ</i></span></label><p id="smGc"></p></div><p class="smGs" id="smGs"></p><table class="smGt" id="smGn"></table></section>
      <details class="sobk card" id="smD"><summary>Web tính thế nào, tin được tới đâu</summary><div id="smN"></div></details>`;
    built = true;
  }
  function table() {
    const O = [["Quỹ và ETF", f => kindOf(f.symbol) === "fund"], ["Cổ phiếu", f => kindOf(f.symbol) === "stock"], ["Vàng và BTC", f => ["gold", "btc"].includes(kindOf(f.symbol))]], opt = s => O.map(o => `<optgroup label="${o[0]}">${state.funds.filter(o[1]).map(f => `<option${f.symbol === s ? " selected" : ""}>${f.symbol}</option>`).join("")}</optgroup>`).join("");
    $("smA").innerHTML = `<div class="hd"><h2>Tài sản và kế hoạch đang dùng</h2><span class="btns">${src === "own" ? `<button class="btn" data-a="reset">${So.forecast().length ? "Lấy lại từ sổ" : "Về mặc định"}</button>` : ""}<button class="btn" data-a="add">Thêm mã</button></span></div>
      <p class="lead">${src === "so" ? "Lấy từ sổ giao dịch của bạn. Sửa số ở đây chỉ để thử, không đổi sổ." : src === "own" ? "Bạn đang thử bộ số riêng, sổ giao dịch không đổi." : "Sổ của bạn chưa có lệnh nên web lấy một ví dụ. Bạn sửa thành số của mình."}</p>
      <table class="smT"><thead><tr><th>Mã</th><th>Đang có</th><th>Góp mỗi tháng ${hp("Số lấy từ sổ là trung bình mỗi tháng nếu chạy đúng kế hoạch này trong 5 năm qua, đã gồm những kỳ mua thêm lúc rẻ.")}</th><th>Sinh lời mỗi năm ${hp("Web gợi ý thấp hơn quá khứ khi quá khứ tăng quá mạnh hoặc dữ liệu còn ngắn. Bạn sửa được.")}</th><th></th></tr></thead><tbody>${rows.map((r, i) => { const q = g(r.s), c = usd(r.s) ? "USD" : "đ"; return `<tr data-i="${i}"><td><select data-k="s" aria-label="Mã">${opt(r.s)}</select></td><td data-l="Đang có"><span class="un0"><input data-k="h" inputmode="decimal" autocomplete="off" aria-label="Đang có ${r.s}" value="${num(r.h || 0, r.s)}"><i>${c}</i></span></td><td data-l="Góp mỗi tháng"><span class="un0"><input data-k="m" inputmode="decimal" autocomplete="off" aria-label="Góp mỗi tháng ${r.s}" value="${num(r.m || 0, r.s)}"><i>${c}</i></span></td><td data-l="Sinh lời mỗi năm"><span class="un0 sh"><input data-k="g" inputmode="decimal" autocomplete="off" aria-label="Sinh lời mỗi năm ${r.s}" value="${n1((r.g == null ? q.g : r.g) * 100)}"><i>%</i></span><small>${r.g == null ? "Đang dùng mức web gợi ý" : `Bạn đặt. Web gợi ý ${n1(q.g * 100)}%`}</small><small>${q.hist == null ? "Chưa đủ 1 năm dữ liệu thật" : `Thực tế ${n1(q.years)} năm qua: góp đều ${n1((q.d == null ? q.d = q.dca() : q.d) * 100)}%, mua một lần ${n1(q.hist * 100)}%`}</small></td><td>${rows.length > 1 ? `<button class="lnk" data-a="del">Bỏ</button>` : ""}</td></tr>`; }).join("")}</tbody><tfoot><tr><th>Tổng</th><td data-l="Đang có" id="smTh"></td><td data-l="Góp mỗi tháng" id="smTm"></td><td data-l="Sinh lời mỗi năm" id="smTg"></td><td></td></tr></tfoot></table>
      <label class="smU">Mỗi năm tăng mức góp thêm <span class="un0 sh"><input id="smUp" inputmode="decimal" autocomplete="off" value="${n1(P.up)}"><i>%</i></span></label>`;
  }
  function view() {
    $("smR").value = P.y; $("smYt").textContent = P.y + " năm"; $("smR").style.setProperty("--p", (P.y - 1) / 29 * 100 + "%"); $("smR").setAttribute("aria-valuetext", P.y + " năm"); document.querySelectorAll("#pgSim .seg button").forEach(b => b.setAttribute("aria-pressed", +b.dataset.y === P.y));
    const none = !R; ["smK", "smB", "smG", "smW", "smP", "smPt", "smPs"].forEach(i => $(i).hidden = none); if (none) { $("smCap").textContent = "Chưa có gì để mô phỏng"; $("smMid").textContent = ""; $("smSub").textContent = "Nhập số tiền đang có hoặc mức góp mỗi tháng ở bảng bên dưới."; return; }
    X = R.cut(P.y); const M = X.M, q = X.q[M], paid = X.paid[M], d = new Date(), end = `${d.getMonth() + 1}/${d.getFullYear() + P.y}`, gain = q[2] - paid;
    $("smCap").textContent = `Giữ kế hoạch như hiện tại, tới ${end} thường có khoảng`; $("smMid").innerHTML = mon(q[2]).replace(/ (\D+)$/, " <span>$1</span>");
    $("smSub").innerHTML = `Bạn bỏ ra ${mon(paid)}, ${gain >= 0 ? "lãi" : "lỗ"} khoảng <b class="${gain >= 0 ? "pos" : "neg"}">${mon(Math.abs(gain))}</b>. Mức sinh lời hợp lý để trông đợi: <b>${pc(X.rate[2])} mỗi năm</b>.`;
    const pl = v => v >= paid ? `Lãi ${mon(v - paid)}` : `Lỗ ${mon(paid - v)}`, cl = v => v >= paid ? "pos" : "neg";
    $("sm3").innerHTML = [["Nếu xấu", 1, 75], ["Thường gặp", 2, 50], ["Nếu tốt", 3, 25]].map(c => { const v = q[c[1]]; return `<div class="${c[1] === 2 ? "on" : ""}"><dt>${c[0]}</dt><dd><b>${mon(v)}</b></dd><small class="${cl(v)}">${pl(v)}, ${pc(X.rate[c[1]])} mỗi năm</small><p>Khả năng có từ ${mon(v)} trở lên: <b>${c[2]}%</b></p></div>`; }).join("");
    const K = (t, v, s, c, tip) => `<div class="kpi"><div class="k">${t} ${tip ? hp(tip) : ""}</div><div class="v ${c || ""}">${v}</div><div class="s">${s}</div></div>`;
    phase();
    $("smK").innerHTML = K("Dọc đường có lúc lỗ khoảng", mon(-X.worst[0]), `Gặp lúc rất xấu có thể lỗ ${mon(-X.worstBad[0])}`, "neg", "Trên đường đi, tài khoản có lúc thấp hơn tiền đã bỏ ra. Cuối kỳ vẫn có thể lãi.")
      + K("Trường hợp rất xấu, cuối kỳ còn", mon(q[0]), pl(q[0]), cl(q[0]), "Khả năng tệ hơn mức này là 10%.")
      + `<div class="kpi"><div class="k">Sức mua tương đương ${hp("Tiền sau này mua được ít hơn bây giờ. Số này quy mức thường gặp về sức mua của tiền hôm nay.")}</div><div class="v">${mon(real(q[2]))} hôm nay</div><div class="s"><label class="smI">Nếu lạm phát mỗi năm <span class="un0 sh"><input id="smInf" inputmode="decimal" autocomplete="off" value="${n1(P.infl)}"><i>%</i></span></label></div></div>`;
    chart(end); goals();
    const th = rows.reduce((s, r) => s + (r.h || 0) * F(r.s), 0), tb = rows.reduce((s, r) => s + (r.m || 0) * F(r.s), 0); $("smTh").textContent = mon(th); $("smTm").textContent = mon(tb); $("smTg").textContent = `Khoảng ${pc(X.rate[2])}`;
    const bt = rows.filter(r => kindOf(r.s) === "btc").reduce((s, r) => s + ((r.h || 0) + (r.m || 0) * 60) * F(r.s), 0) / Math.max(1, th + tb * 60);
    $("smN").innerHTML = `<p>Web lấy mức tăng giảm thật từng tháng từ 2007 tới nay, gồm cả các cú sập 2008, 2020 và 2022, xáo lại 4.000 lần rồi tính kế hoạch của bạn ra bao nhiêu tiền. "Lỗ: 30%" nghĩa là 30% trong 4.000 lần đó bạn có ít hơn số tiền đã bỏ ra.</p><p>Mức sinh lời gợi ý thấp hơn quá khứ có chủ ý. Web kéo về mức dài hạn thận trọng: quỹ và cổ phiếu 9%, vàng 5%, BTC 8% mỗi năm. Mã càng lên xuống mạnh hoặc dữ liệu càng ngắn thì kéo càng nhiều.</p><p>Giữ càng lâu thì khoảng chênh giữa xấu và tốt càng hẹp lại, tính theo % mỗi năm. Web chỉnh độ hẹp này theo kết quả góp đều 10 năm có thật của các quỹ và cổ phiếu Việt Nam. Riêng BTC, web cho mức lên xuống dịu dần trong 10 năm tới, và không cho tổng giá trị BTC vượt tổng giá trị vàng.</p><p>Thử trên quá khứ: khoảng mà web cho là có 80% khả năng thì kết quả thật rơi vào khoảng 80% số lần, với 3 và 5 năm. Từ 10 năm trở lên dữ liệu còn ít nên chỉ xem để tham khảo. Web cũng chưa tính được trường hợp một mã bị huỷ niêm yết hay mất trắng.</p><p>Chưa tính thuế, phí mua bán và thay đổi tỷ giá. Mỗi tháng góp một số bằng nhau, không mô phỏng việc dồn tiền lúc rẻ. Đây là ước lượng, không phải dự báo hay lời hứa.${bt > .5 ? ` BTC chiếm khoảng ${pc(bt)} số tiền nên khoảng chênh giữa xấu và tốt rất rộng.` : ""}</p>`;
  }
  const real = v => v / (1 + P.infl / 100) ** P.y;
  function phase() {
    const box = $("smP"), W = Math.max(280, box.clientWidth), S = W < 640, D = SimCore.spread(X, S ? 7 : 11), B = D.bars, n = B.length, H = S ? 280 : 340, t = 56, b = 56, bw = W / n, mx = Math.max(...B.map(o => o.p)), y = p => H - b - p / mx * (H - t - b), lab = v => mon2(v), pp = v => { const r = Math.round(v * 100); return r < 1 && v > 0 ? "<1%" : r + "%"; };
    const q = X.q[X.M], pos = v => { let i = 0; while (i < n - 1 && v >= B[i].to) i++; const o = B[i], f = o.from == null ? .5 : o.to == null ? .5 : Math.log(v / o.from) / Math.log(o.to / o.from); return (i + f) * bw; }, xm = pos(q[2]), xp = D.edges.findIndex(v => Math.abs(v - D.paid) < 1) + 1, sum = k => Math.round(B.filter(o => o.tone === k).reduce((a, o) => a + o.p, 0) * 100), l = sum("l"), g = sum("g");
    $("smPt").textContent = `Sau ${P.y} năm bạn có thể có bao nhiêu?`;
    const clash = Math.abs(xm - xp * bw) < (S ? 150 : 190), an = (x, w) => x < w / 2 ? "start" : x > W - w / 2 ? "end" : "middle", every = Math.max(1, Math.ceil((S ? 62 : 74) / bw)), i0 = xp - 1;
    box.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Phổ kết quả sau ${P.y} năm. ${B.filter(o => o.p > .005).map(o => `${o.from == null ? "Dưới " + lab(o.to) : o.to == null ? "Trên " + lab(o.from) : lab(o.from) + " tới " + lab(o.to)}: ${pp(o.p)}`).join(". ")}.">
      ${B.map((o, i) => `<g class="pb ${o.tone}" data-i="${i}"><rect class="hit" x="${i * bw}" y="${t}" width="${bw}" height="${H - t - b}"/><path d="M${i * bw + 2} ${H - b}V${Math.min(H - b, y(o.p) + 4)}q0 -4 4 -4H${(i + 1) * bw - 6}q4 0 4 4V${H - b}Z"/></g>`).join("")}
      <line class="ax" x1="0" x2="${W}" y1="${H - b}" y2="${H - b}"/>${D.edges.map((v, i) => (i - i0) % every ? "" : `<line class="ax" x1="${(i + 1) * bw}" x2="${(i + 1) * bw}" y1="${H - b}" y2="${H - b + 6}"/><text x="${(i + 1) * bw}" y="${H - b + 22}" text-anchor="middle">${lab(v)}</text>`).join("")}
      <text x="0" y="${H - 6}">Ít tiền hơn</text><text x="${W}" y="${H - 6}" text-anchor="end">Nhiều tiền hơn</text>
      <g class="mk"><line x1="${xp * bw}" x2="${xp * bw}" y1="${clash ? 36 : 18}" y2="${H - b}"/><text x="${xp * bw}" y="${clash ? 30 : 12}" text-anchor="${clash ? (xp * bw > (S ? 80 : 130) ? "end" : "start") : an(xp * bw, 160)}">${S ? "Bỏ" : "Tiền bỏ"} ra ${mon(D.paid)}</text></g><g class="mk m"><line x1="${xm}" x2="${xm}" y1="18" y2="${H - b}"/><text x="${xm}" y="12" text-anchor="${an(xm, 170)}">Thường gặp ${mon(q[2])}</text></g>${B.map((o, i) => `<text class="pv" x="${(i + .5) * bw}" y="${y(o.p) - 8}" text-anchor="middle">${pp(o.p)}</text>`).join("")}</svg>`;
    $("smB").innerHTML = [["l", l, "Bị lỗ"], ["w", 100 - l - g, "Có lãi từ 0% tới 100%"], ["g", g, "Có lãi từ 100% trở lên"]].map(o => `<li><i class="${o[0]}"></i><div><b>${o[2]}</b><small>Khả năng khoảng ${o[1]}%</small></div></li>`).join("");
    const base = `Một nửa khả năng là bạn có từ <b>${mon(q[1])}</b> tới <b>${mon(q[3])}</b>. ${S ? "Chạm" : "Rê chuột"} vào một cột để xem chi tiết.`, say = i => { box.querySelectorAll(".pb").forEach(e => e.classList.toggle("on", +e.dataset.i === i)); box.firstChild.classList.toggle("pick", i != null); if (i == null) return $("smPs").innerHTML = base; const o = B[i]; $("smPs").innerHTML = `Khả năng có ${o.from == null ? `dưới <b>${mon(o.to)}</b>` : o.to == null ? `trên <b>${mon(o.from)}</b>` : `từ <b>${mon(o.from)}</b> tới <b>${mon(o.to)}</b>`}: <b>${pp(o.p)}</b>.${o.from != null && o.to != null ? ` Khả năng có từ ${mon(o.from)} trở lên: <b>${pp(o.least)}</b>.` : ""}`; };
    say(null); const at = e => { const g = e.target.closest(".pb"); say(g ? +g.dataset.i : null); }; box.onpointermove = at; box.onpointerdown = at; box.onpointerleave = e => { if (e.pointerType === "mouse") say(null); };
  }
  function goals() {
    goal = P.goal || (() => { const v = R.cut(10).q[120][2] * 1.5, e = Math.pow(10, Math.floor(Math.log10(v))); return Math.ceil(v / e) * e; })(); const i = $("smGo"); if (document.activeElement !== i) i.value = nfVND.format(goal);
    const c = SimCore.chance(X, goal), m0 = X.m0, L = [.5, .75, .9].map(k => ({ k, m: SimCore.need(X, goal, k) })).filter(r => r.m > 0 && Math.abs(r.k - c) > .02), T0 = [...L, { k: c, m: m0, now: true }].sort((a, b) => a.m - b.m || a.k - b.k);
    $("smGc").innerHTML = `sau ${P.y} năm nữa, sức mua như ${mon(real(goal))} hôm nay`;
    const up = L.find(r => r.m > m0); let wait = ""; if (up) { let y = P.y + 1; while (y <= 30 && R.reach(y, goal) < up.k) y++; if (y <= 30) wait = ` Hoặc vẫn góp như cũ và chờ thêm <b>${y - P.y} năm</b>.`; }
    $("smGs").innerHTML = (m0 > 0 ? `Bạn đang góp <b>${mon(m0)}</b> mỗi tháng, khả năng đạt mục tiêu là <b>${pc(c)}</b>.` : `Không góp thêm thì khả năng đạt mục tiêu là <b>${pc(c)}</b>.`) + (up ? ` Muốn lên ${pc(up.k)} thì góp thêm <b>${mon(up.m - m0)}</b> mỗi tháng.${wait}` : m0 > 0 ? " Kế hoạch hiện tại đã đủ chắc." : " Nhập mức góp ở bảng trên để so sánh.");
    $("smGn").innerHTML = `<thead><tr><th>Góp mỗi tháng</th><th>So với bây giờ</th><th>Khả năng đạt ${mon(goal)}</th><th></th></tr></thead><tbody>${T0.map(r => `<tr class="${r.now ? "on" : ""}"><td><b>${r.m > 0 ? mon(r.m) : "0 đ"}</b></td><td>${r.now ? "Đang góp" : `${r.m > m0 ? "Thêm" : "Bớt"} ${mon(Math.abs(r.m - m0))}`}</td><td><div class="gb"><span class="wb"><u style="width:${r.k * 100}%"></u></span><b>${pc(r.k)}</b></div></td><td>${r.now ? "" : `<button class="btn" data-m="${r.m}">Thử mức này</button>`}</td></tr>`).join("")}</tbody>`;
  }
  function chart(end) {
    const box = $("smC"), W = Math.max(280, box.clientWidth), S = W < 640, H = S ? 260 : 360, l = 4, r = S ? 4 : 148, t = 16, b = 28, M = X.M, mx = Math.max(X.q[M][3], X.paid[M], ...X.q.map(q => q[3])) * 1.04, x = k => l + k / M * (W - l - r), y = v => H - b - v / mx * (H - t - b);
    const ln = f => X.q.map((q, k) => `${k ? "L" : "M"}${x(k).toFixed(1)} ${y(f(q, k)).toFixed(1)}`).join(""), st0 = mx / 4, e = Math.pow(10, Math.floor(Math.log10(st0))), st = [1, 2, 2.5, 5, 10].map(v => v * e).find(v => v >= st0), g0 = []; for (let v = st; v < mx; v += st) g0.push(v);
    const Y0 = new Date().getFullYear(), sy = P.y <= 6 ? 1 : P.y <= 12 ? 2 : 5, xs = []; for (let k = P.y <= 1 ? 1 : 0; k <= P.y; k += sy) xs.push(k);
    let E = [["Nếu tốt", X.q[M][3], ""], ["Thường gặp", X.q[M][2], "m"], ["Nếu xấu", X.q[M][1], ""], ["Tiền bỏ ra", X.paid[M], "p"]].map(a => ({ n: a[0], v: a[1], c: a[2], y: y(a[1]) })).sort((a, b) => a.y - b.y); for (let k = 1; k < 4; k++) E[k].y = Math.max(E[k].y, E[k - 1].y + 36); const ov = E[3].y - (H - b - 20); if (ov > 0) { E[3].y -= ov; for (let k = 2; k >= 0; k--) E[k].y = Math.min(E[k].y, E[k + 1].y - 36); }
    box.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Số tiền theo năm. Nếu xấu ${mon(X.q[M][1])}, thường gặp ${mon(X.q[M][2])}, nếu tốt ${mon(X.q[M][3])}, tiền bỏ ra ${mon(X.paid[M])}.">
      ${g0.map(v => `<line class="gd" x1="${l}" x2="${W - r}" y1="${y(v)}" y2="${y(v)}"/>`).join("")}<line class="ax" x1="${l}" x2="${W - r}" y1="${H - b}" y2="${H - b}"/>
      <path class="bd" d="${ln(q => q[3])}${X.q.map((q, k) => [k, q[1]]).reverse().map(p => `L${x(p[0]).toFixed(1)} ${y(p[1]).toFixed(1)}`).join("")}Z"/><path class="pd" d="${ln((q, k) => X.paid[k])}"/><path class="md" d="${ln(q => q[2])}"/>
      ${g0.map(v => `<text class="gt" x="${l}" y="${y(v) - 5}">${mon(v)}</text>`).join("")}${xs.map(k => `<text x="${x(k * 12)}" y="${H - 8}" text-anchor="${k === 0 ? "start" : k === P.y ? "end" : "middle"}">${k ? Y0 + k : "Bây giờ"}</text>`).join("")}
      ${S ? "" : E.map(a => `<text class="el ${a.c}" x="${W - r + 12}" y="${a.y}">${a.n}<tspan x="${W - r + 12}" dy="17">${mon(a.v)}</tspan></text>`).join("")}<g class="hv" hidden><line y1="${t}" y2="${H - b}"/><circle r="5"/></g></svg><div class="smTip" hidden></div>`;
    const hv = box.querySelector(".hv"), tip = box.querySelector(".smTip"), off = () => { hv.setAttribute("hidden", ""); tip.hidden = true; };
    box.onpointermove = ev => { const B = box.getBoundingClientRect(), k = Math.round((ev.clientX - B.left - l) / (W - l - r) * M); if (k < 0 || k > M) return off(); const q = X.q[k], X0 = x(k), dt = new Date(); dt.setDate(1); dt.setMonth(dt.getMonth() + k); hv.removeAttribute("hidden"); hv.firstChild.setAttribute("x1", X0); hv.firstChild.setAttribute("x2", X0); hv.lastChild.setAttribute("cx", X0); hv.lastChild.setAttribute("cy", y(q[2]));
      tip.innerHTML = `<b>${k ? `Tháng ${dt.getMonth() + 1}/${dt.getFullYear()}` : "Bây giờ"}</b><span>Nếu tốt</span><i>${mon(q[3])}</i><span>Thường gặp</span><i>${mon(q[2])}</i><span>Nếu xấu</span><i>${mon(q[1])}</i><span>Tiền bỏ ra</span><i>${mon(X.paid[k])}</i>`; tip.hidden = false; tip.style.left = (X0 + tip.offsetWidth + 24 > W ? X0 - tip.offsetWidth - 12 : X0 + 12) + "px"; };
    box.onpointerleave = off;
  }
  const again = () => { clearTimeout(tm); tm = setTimeout(() => { calc(); view(); }, 30); }, own = full => { P.rows = rows.map(r => ({ ...r })); const was = src; src = "own"; keep(); if (full || was !== "own") setTimeout(() => { const a = document.activeElement, i = a && a.closest && a.closest("#smA tr[data-i]"), k = a && a.dataset.k; table(); if (i && k) { const z = document.querySelector(`#smA tr[data-i="${i.dataset.i}"] [data-k="${k}"]`); if (z) { z.focus(); if (z.select) z.select(); } } }); again(); };
  function setY(y) { P.y = y; keep(); view(); }
  function init() {
    try { P = { ...P, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch (e) {} if (!isFinite(P.infl)) P.infl = 4; P.y = Math.min(30, Math.max(1, Math.round(+P.y) || 10)); const pg = $("pgSim");
    pg.addEventListener("input", e => { if (e.target.id === "smR") setY(+e.target.value); });
    pg.addEventListener("change", e => { const t = e.target, k = t.dataset.k, tr = t.closest("tr[data-i]");
      if (t.id === "smGo") { P.goal = parseNum(t.value, 1) || 0; keep(); t.value = nfVND.format(P.goal || goal); goals(); if (!P.goal) t.value = nfVND.format(goal); return; }
      if (t.id === "smInf") { const v = parseNum(t.value); P.infl = Math.min(30, Math.max(0, v == null ? 4 : v)); keep(); return setTimeout(view); }
      if (t.id === "smUp") { P.up = Math.min(50, Math.max(0, parseNum(t.value) || 0)); t.value = n1(P.up); keep(); return again(); }
      if (!tr || !k) return; const r = rows[+tr.dataset.i];
      if (k === "s") { const a = F(r.s), b = F(t.value); r.s = t.value; r.h = 0; r.m = Math.round((r.m || 0) * a / b); delete r.g; return own(true); }
      if (k === "g") { const neg = /^\s*[-−]/.test(t.value), v = parseNum(t.value.replace(/[-−]/g, "")); if (v == null) delete r.g; else { r.g = Math.min(50, Math.max(-20, neg ? -v : v)) / 100; if (Math.abs(r.g - g(r.s).g) < 5e-4) delete r.g; } return own(true); }
      r[k] = Math.max(0, parseNum(t.value, !usd(r.s)) || 0); t.value = num(r[k], r.s); own(); });
    pg.addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.y) return setY(+b.dataset.y);
      if (b.dataset.m) { const m0 = rows.reduce((s, r) => s + (r.m || 0) * F(r.s), 0), f = +b.dataset.m / m0; rows.forEach(r => { const v = (r.m || 0) * f; r.m = usd(r.s) ? Math.ceil(v) : Math.ceil(v / 1e4) * 1e4; }); own(true); return; }
      const a = b.dataset.a; if (a === "reset") { P.rows = null; P.up = 0; keep(); rows = source(); table(); again(); } else if (a === "del") { rows.splice(+b.closest("tr").dataset.i, 1); own(true); }
      else if (a === "add") { const f = ["E1VFVN30", "DCDS", "GOLD", "BTC", ...state.funds.map(x => x.symbol)].find(s => state.fundData[s] && !rows.some(r => r.s === s)); rows.push({ s: f, h: 0, m: usd(f) ? 40 : 1e6 }); own(true); } });
    let w = 0; new ResizeObserver(() => { const c = $("smC"); if (c && c.clientWidth && c.clientWidth !== w && X && R) { w = c.clientWidth; phase(); chart(""); } }).observe(pg);
  }
  return { init, show() { if (So.hiding()) { built = false; $("pgSim").innerHTML = `<section class="card"><h2>Đang che số tiền</h2><p class="lead">Trang này tính từ số tiền thật trong sổ của bạn nên đang được ẩn.</p><button class="btn pri" id="smShow">Hiện số tiền</button></section>`; $("smShow").onclick = () => { So.toggleHide(); this.show(); }; return; } if (!built) build(); rows = source(); table(); calc(); view(); }, dump: () => P, load(o) { if (o && typeof o === "object") { P = { ...P, ...o }; keep(); if (built && !$("pgSim").hidden) this.show(); } } };
})();
if (typeof window !== "undefined") window.MoPhong = MoPhong;
