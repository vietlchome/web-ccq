/* HIỆU SUẤT ĐẦU TƯ của cả tài khoản, nằm dưới bảng Tài sản trong sổ.
   "Theo lệnh thật": nối lãi lỗ từng ngày, tách tiền nạp thêm và rút ra, nên nạp tiền không bị tính là lãi.
   "Danh mục đang giữ": coi như giữ nguyên số lượng hôm nay trong suốt khoảng đó, chỉ giá thay đổi. Dùng khi sổ còn mới.
   HsCore chạy được ở Node (node test-hieu-suat.js). */
const HsCore = {
  DAY: 864e5, ms: d => Date.parse(d + "T00:00:00Z"), iso: t => new Date(t).toISOString().slice(0, 10),
  // giá đóng cửa gần nhất tính tới ngày t (null nếu mã chưa có giá)
  at(rows, t) { let a = 0, b = rows.length - 1; if (!rows.length || rows[0][0] >= t + this.DAY) return null; while (a < b) { const m = (a + b + 1) >> 1; rows[m][0] < t + this.DAY ? a = m : b = m - 1; } return rows[a][1]; },
  // giá phiên trước để tính 1D: đang có giá trực tiếp thì so với phiên đóng cửa gần nhất trước hôm nay, không thì so hai phiên cuối
  prev(rows, live, today) { const n = rows.length; if (!live) return n > 1 ? rows[n - 2][1] : null; for (let i = n - 1; i >= 0; i--) if (rows[i][0] < this.ms(today)) return rows[i][1]; return null; },
  // % thay đổi giá của một mã sau n ngày
  chg(a, n, today) { const p = n === 1 ? this.prev(a.rows, a.live, today) : this.at(a.rows, this.ms(today) - n * this.DAY); return p ? a.px / p - 1 : null; },
  // A: [{rows, log, px, f}]. Trả về từng ngày: idx (1 đồng ban đầu thành bao nhiêu), v (giá trị), net (tiền nạp ròng cộng dồn)
  real(A, today) {
    const L = A.flatMap((a, k) => a.log.map(x => ({ ...x, k }))).sort((x, y) => x.d < y.d ? -1 : x.d > y.d ? 1 : 0); if (!L.length) return [];
    const q = A.map(() => 0), end = this.ms(today), o = []; let i = 0, idx = 1, last = 0, net = 0;
    for (let t = this.ms(L[0].d); t <= end; t += this.DAY) {
      const px = A.map(a => t === end ? a.px : this.at(a.rows, t) || 0), d = this.iso(t), was = q.reduce((s, n, k) => s + n * px[k] * A[k].f, 0); let add = 0, out = 0;
      for (; i < L.length && L[i].d <= d; i++) { const x = L[i], f = A[x.k].f; if (x.t === "ban") { const n = Math.min(x.qty, q[x.k]); q[x.k] -= n; out += n * x.px * f; } else { q[x.k] += x.qty; add += x.t === "dau" ? x.qty * px[x.k] * f : x.amt * f; } }   // vị thế có sẵn: tính từ giá trị ngày nhập, lãi lỗ trước đó không biết theo ngày
      const v = q.reduce((s, n, k) => s + n * px[k] * A[k].f, 0), base = was + add; if (last > 0) idx *= was / last; if (base > 0) idx *= (v + out) / base; net += add - out; last = v; o.push({ t, idx, v, net, flow: add - out });
    } return o;
  },
  hold(A, from, today) { const B = A.filter(a => a.qty > 0), end = this.ms(today), o = []; if (!B.length || B.some(a => this.at(a.rows, from) === null)) return []; let v0 = 0; for (let t = from; t <= end; t += this.DAY) { const v = B.reduce((s, a) => s + a.qty * (t === end ? a.px : this.at(a.rows, t)) * a.f, 0); if (!o.length) v0 = v; o.push({ t, idx: v / v0, v }); } return o; },
  fall(o) { let pk = 0, d = 0; for (const x of o) { if (x.idx > pk) pk = x.idx; if (x.idx / pk - 1 < d) d = x.idx / pk - 1; } return d; },
  // cùng số tiền, cùng ngày nạp rút như bạn, nhưng bỏ vào thứ khác: nay còn bao nhiêu. i = vị trí đầu khoảng (-1: từ lúc chưa có gì), g(t) = giá của thứ đó
  same(R, i, g) { const e = R[R.length - 1], G = g(e.t); let v = i < 0 ? 0 : R[i].v * G / g(R[i].t); for (let j = i + 1; j < R.length; j++) if (R[j].flow) v += R[j].flow * G / g(R[j].t); return v; },
  // lãi mỗi năm tính cả lúc nạp từng khoản (dòng tiền thật)
  xirr(o) { const F = o.filter(x => x.flow).map(x => [x.t, x.flow]), e = o[o.length - 1], f = r => F.reduce((s, [t, c]) => s + c * Math.pow(1 + r, (e.t - t) / (365.25 * this.DAY)), 0) - e.v; let a = -.99, b = 10; if (f(a) * f(b) > 0) return null; for (let i = 0; i < 80; i++) { const m = (a + b) / 2; f(a) * f(m) <= 0 ? b = m : a = m; } return (a + b) / 2; },
};
if (typeof module !== "undefined") module.exports = { HsCore };

const HieuSuat = typeof window === "undefined" ? null : (() => {
  const KEY = "dca_hs_v1", PR = [["1", "1D"], ["7", "7D"], ["30", "30D"], ["90", "90D"], ["ytd", "Từ đầu năm"], ["365", "1 năm"], ["1095", "3 năm"], ["all", "Từ khi ghi sổ"]]; let P = { m: "", p: "30", b: "vni", r: 6 }, D = null, wired = null; try { P = { ...P, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch (e) {}
  const n1 = v => nf2.format(Math.round(v * 10) / 10), pc = v => v === null ? "—" : Math.abs(v) < .0005 ? "0%" : (v < 0 ? "−" : "+") + n1(Math.abs(v * 100)) + "%", cl = v => v === null || Math.abs(v) < .0005 ? "" : v > 0 ? "pos" : "neg", dt = t => fmtDate(t);
  const C = HsCore;
  // Các thứ để so. Mỗi thứ là một hàm giá theo ngày; tiết kiệm thì lãi cộng dồn theo lãi suất bạn nhập.
  function marks() {
    const e = C.ms(D.today), of = (k, n, rows, sym) => { if (!rows || !rows.length) return null; const nw = sym && state.fundData[sym] ? So.now(sym) : null, last = nw ? nw.px : rows[rows.length - 1][1]; return { k, n, g: t => t >= e ? last : C.at(rows, t), d1: (p => p ? last / p - 1 : null)(C.prev(rows, !!(nw && nw.live), D.today)) }; }, F = s => state.fundData[s] && state.fundData[s].rows;
    return [{ k: "tk", n: "Gửi tiết kiệm", g: t => Math.pow(1 + P.r / 100, (t - e) / (365.25 * C.DAY)), d1: Math.pow(1 + P.r / 100, 1 / 365.25) - 1 }, of("vni", "VN-Index", state.benchmark && state.benchmark.rows), of("vn30", "Quỹ ETF VN30", F("E1VFVN30"), "E1VFVN30"), of("gold", "Vàng thế giới", F("GOLD") || state.gold && state.gold.rows, "GOLD"), of("btc", "BTC", F("BTC"), "BTC")].filter(Boolean);
  }
  function span(p) { const e = C.ms(D.today); return p === "ytd" ? C.ms(D.today.slice(0, 4) + "-01-01") - C.DAY : p === "all" ? (D.R[0] ? D.R[0].t : e) : e - +p * C.DAY; }
  // một khoảng: own = % của bạn, o = đường của bạn (idx bắt đầu bằng 1), from = ngày đầu, i = vị trí đầu khoảng trong sổ
  function get(p) {
    const from = span(p), none = { own: null };
    if (p === "1") { const B = D.A.filter(a => a.qty > 0), pv = B.map(a => C.prev(a.rows, a.live, D.today)); return B.length && pv.every(Boolean) ? { own: B.reduce((s, a) => s + a.qty * a.px * a.f, 0) / B.reduce((s, a, i) => s + a.qty * pv[i] * a.f, 0) - 1 } : none; }
    if (D.mode !== "real") { const o = C.hold(D.A, from, D.today); return o.length ? { own: o[o.length - 1].idx - 1, o, from } : none; }
    if (!D.R.length || p !== "all" && D.R[0].t > from) return none; const i = p === "all" ? -1 : D.R.findIndex(x => x.t === from), z = i < 0 ? { idx: 1, v: 0, net: 0 } : D.R[i], e = D.R[D.R.length - 1];
    return { own: e.idx / z.idx - 1, gain: e.v - z.v - (e.net - z.net), o: D.R.slice(Math.max(0, i)).map(x => ({ t: x.t, idx: x.idx / z.idx })), from: i < 0 ? D.R[0].t : from, i };
  }
  const vs = (m, x, k) => k === "1" ? m.d1 : x.from === undefined || !m.g(x.from) ? null : m.g(C.ms(D.today)) / m.g(x.from) - 1;
  // ctx: { A, today, hide, money }
  function draw(box, ctx) {
    if (!box) return; if (document.activeElement && document.activeElement.id === "hsR" && ctx !== D) return; D = ctx; D.R = C.real(D.A, D.today); const days = D.R.length ? (C.ms(D.today) - D.R[0].t) / C.DAY : 0; D.mode = P.m || (days >= 30 ? "real" : "hold"); if (!D.A.some(a => a.qty > 0) && D.mode === "hold") D.mode = "real";
    const real = D.mode === "real", M = marks(), mk = M.find(m => m.k === P.b) || M[0], L = PR.filter(p => real || p[0] !== "all").map(p => ({ k: p[0], n: p[1], ...get(p[0]) })); L.forEach(x => { x.m = x.own === null ? null : vs(mk, x, x.k); if (x.o && x.o.length < 4) x.o = null; });
    const sel = L.find(x => x.k === P.p && x.o) || L.find(x => x.k === "30" && x.o) || L.filter(x => x.o).pop(), irr = real && days >= 365 ? C.xirr(D.R) : null, me = real ? "Tài khoản của bạn" : "Danh mục đang giữ", end = C.ms(D.today);
    let say = "", tb = "";
    if (sel) {
      const Q = M.map(m => ({ ...m, v: vs(m, sel, sel.k), w: real && !D.hide && m.g(sel.from) ? C.same(D.R, sel.i, m.g) - D.R[D.R.length - 1].v : null })).filter(m => m.v !== null), all = [{ k: "me", n: me, v: sel.own }, ...Q].sort((a, b) => b.v - a.v), mx = Math.max(.001, ...all.map(a => Math.abs(a.v))), neg = all.some(a => a.v < 0), pos = all.some(a => a.v > 0), z = neg ? pos ? 50 : 100 : 0, wd = neg && pos ? 50 : 100;
      const w = { ytd: "Từ đầu năm tới nay", all: "Từ khi ghi sổ tới nay", 365: "1 năm qua", 1095: "3 năm qua" }[sel.k] || sel.k + " ngày qua", cmp = k => { const m = Q.find(a => a.k === k); if (!m) return ""; const d = sel.own - m.v; return Math.abs(d) < .0005 ? `bằng ${m.n}` : `${d > 0 ? "hơn" : "kém"} ${m.n === "Gửi tiết kiệm" ? "gửi tiết kiệm" : m.n} <b>${n1(Math.abs(d * 100))} điểm %</b>`; };
      say = `${w}, ${real ? "tài khoản" : "danh mục đang giữ"} ${sel.own >= 0 ? "tăng" : "giảm"} <b class="${cl(sel.own)}">${n1(Math.abs(sel.own * 100))}%</b>${real && !D.hide ? ` (${sel.gain >= 0 ? "lãi" : "lỗ"} ${D.money(Math.abs(sel.gain))})` : ""}, ${[cmp("tk"), cmp("vni")].filter(Boolean).join(" và ")}.`;
      tb = `<h3 class="hsH">Cùng khoảng đó, bỏ tiền vào chỗ khác thì sao?</h3><div class="hsB${real && !D.hide ? " mny" : ""}">${all.map(a => `<div class="${a.k === "me" ? "me" : a.k === mk.k ? "on" : ""}">${a.k === "me" ? `<b>${a.n}</b>` : `<button class="lnk" data-hb="${a.k}" aria-pressed="${a.k === mk.k}">${a.n}</button>`}${a.k === "tk" ? `<label><input id="hsR" inputmode="decimal" value="${String(P.r).replace(".", ",")}" aria-label="Lãi suất tiết kiệm mỗi năm">%/năm</label>` : "<span></span>"}<i aria-hidden="true"><u class="${a.v < 0 ? "lo" : "hi"}" style="${a.v < 0 ? "right" : "left"}:${a.v < 0 ? 100 - z : z}%;width:${Math.abs(a.v) / mx * wd}%"></u></i><b class="p ${cl(a.v)}">${pc(a.v)}</b>${real && !D.hide ? `<small>${a.k === "me" ? "" : a.w === null ? "" : Math.abs(a.w) < 1e3 ? "bằng bạn" : `${a.w > 0 ? "nhiều hơn" : "ít hơn"} bạn ${D.money(Math.abs(a.w))}`}</small>` : ""}</div>`).join("")}</div>
        <p class="hsN">Bấm tên để vẽ đường so sánh trên biểu đồ. ${real && !D.hide ? "Cột cuối: nếu nạp đúng số tiền đó, đúng những ngày đó vào chỗ khác thì nay nhiều hay ít hơn bạn. " : ""}Lãi suất tiết kiệm đặt sẵn 6% mỗi năm, bạn sửa theo sổ của mình. VN-Index chưa gồm cổ tức. Vàng và BTC tính theo giá USD.${["30", "7", "90"].includes(sel.k) ? " Khoảng ngắn thì kết quả rất hên xui, nên xem thêm 1 năm và 3 năm." : ""}</p>`;
    }
    box.innerHTML = `<div class="hd"><h2>Hiệu suất đầu tư ${hp("Tính theo % để so được với chỗ khác. Tiền bạn nạp thêm hay rút ra không bị tính là lãi hay lỗ. 1D là so với phiên trước. Số này khác % lãi lỗ ở bảng trên, vì bảng trên so với giá vốn, còn ở đây so với giá trị đầu khoảng.")}</h2><div class="seg" role="group" aria-label="Cách tính"><button data-hm="hold" aria-pressed="${!real}">Danh mục đang giữ</button><button data-hm="real" aria-pressed="${real}">Theo lệnh thật</button></div></div>
      <p class="hsN">${real ? D.R.length ? `Tính từ ngày ghi sổ đầu tiên, ${dt(D.R[0].t)}. Vị thế có sẵn tính từ giá trị ngày bạn nhập, vì sổ không biết trước đó lên xuống ra sao.` : "Sổ chưa có lệnh nào." : "Giả sử bạn giữ nguyên số lượng hôm nay suốt khoảng đó. Cho biết các mã bạn đang giữ đi thế nào, không phải lãi lỗ thật của bạn."}</p>
      <div class="hsT">${L.map(x => `<button data-hp="${x.k}" ${x.o ? "" : "disabled"} aria-pressed="${!!sel && x.k === sel.k}"><span>${x.n}</span><b class="${x.own === null ? "na" : cl(x.own)}">${x.own === null ? "Chưa đủ" : pc(x.own)}</b><small>${x.m === null || x.m === undefined ? "" : `${mk.n} ${pc(x.m)}`}</small></button>`).join("")}</div>
      ${sel ? `<p class="hsS">${say}</p><div class="smC" id="hsC"></div><p class="legend"><span class="blue">— <b>${real ? "Tài khoản" : "Danh mục"}</b></span><span>- - <b>${mk.n}</b></span><span>Tụt sâu nhất trong khoảng này: <b>${pc(C.fall(sel.o))}</b></span>${irr === null ? "" : `<span>Lãi mỗi năm trên tiền thật: <b class="${cl(irr)}">${pc(irr)}</b> ${hp("Tính cả việc mỗi khoản tiền được nạp vào lúc nào. Số này so thẳng được với lãi suất tiết kiệm.")}</span>`}</p>${tb}` : `<p class="hsS">${real ? "Sổ mới ghi nên chưa đủ ngày để vẽ. Trong lúc chờ, xem ở Danh mục đang giữ." : "Mã bạn giữ chưa đủ dữ liệu để vẽ."}</p>`}`;
    if (wired !== box) { wired = box; const save = () => { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (x) {} };
      box.addEventListener("click", e => { const b = e.target.closest("[data-hm],[data-hp],[data-hb]"); if (!b) return; const d = b.dataset, [k, v] = d.hm ? ["m", d.hm] : d.hp ? ["p", d.hp] : ["b", d.hb]; P[k] = v; save(); draw(box, D); const f = box.querySelector(`[data-h${k}="${v}"]`); if (f) f.focus({ preventScroll: true }); });
      box.addEventListener("change", e => { if (e.target.id !== "hsR") return; const v = parseNum(e.target.value); if (v !== null && v >= 0 && v <= 30) P.r = Math.round(v * 100) / 100; save(); draw(box, D); });
      let w = 0; new ResizeObserver(() => { const c = document.getElementById("hsC"); if (c && c.clientWidth && c.clientWidth !== w) { w = c.clientWidth; chart(D.sel); } }).observe(box); }
    D.sel = sel; if (sel) { sel.bn = mk.n; const g0 = mk.g(sel.from); sel.v = g0 ? sel.o.map(q => mk.g(q.t) / g0) : null; chart(sel); }
  }
  function chart(x) {
    const box = document.getElementById("hsC"); if (!box || !x || !x.o || x.o.length < 2) return; const o = x.o, W = Math.max(260, box.clientWidth), S = W < 640, H = S ? 200 : 240, l = 48, r = 8, t = 12, b = 26, n = o.length - 1, Y = o.map(q => (q.idx - 1) * 100), Z = x.v ? x.v.map(q => (q - 1) * 100) : null, A = Y.concat(Z || [], 0); let lo = Math.min(...A), hi = Math.max(...A); const pad = Math.max(.5, (hi - lo) * .08); lo -= pad; hi += pad;
    const X = i => l + i / n * (W - l - r), y = v => t + (hi - v) / (hi - lo) * (H - t - b), st = (() => { const e = Math.pow(10, Math.floor(Math.log10((hi - lo) / 4))); return [1, 2, 5, 10].map(v => v * e).find(v => v >= (hi - lo) / 4.5); })(), G = []; for (let v = Math.ceil(lo / st) * st; v <= hi; v += st) G.push(Math.round(v * 100) / 100);
    const ln = f => f.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)} ${y(v).toFixed(1)}`).join(""), T = S ? [0, n] : [...new Set([0, Math.round(n / 3), Math.round(n * 2 / 3), n])];
    box.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${x.n}: ${pc(x.own)}${Z ? `, ${x.bn} ${pc(Z[n] / 100)}` : ""}.">${G.map(v => `<line class="${v === 0 ? "ax" : "gd"}" x1="${l}" x2="${W - r}" y1="${y(v)}" y2="${y(v)}"/><text x="${l - 8}" y="${y(v) + 4}" text-anchor="end">${v < 0 ? "−" : ""}${nf2.format(Math.abs(v))}%</text>`).join("")}${Z ? `<path class="pd" d="${ln(Z)}"/>` : ""}<path class="md" d="${ln(Y)}"/>${T.map(i => `<text x="${X(i)}" y="${H - 6}" text-anchor="${i === 0 ? "start" : i === n ? "end" : "middle"}">${dt(o[i].t).slice(0, n > 300 ? 10 : 5)}</text>`).join("")}<g class="hv" hidden><line y1="${t}" y2="${H - b}"/><circle r="4"/></g></svg><div class="smTip" hidden></div>`;
    const hv = box.querySelector(".hv"), tip = box.querySelector(".smTip"), off = () => { hv.setAttribute("hidden", ""); tip.hidden = true; };
    box.onpointermove = e => { const i = Math.round((e.clientX - box.getBoundingClientRect().left - l) / (W - l - r) * n); if (i < 0 || i > n) return off(); hv.removeAttribute("hidden"); hv.children[0].setAttribute("x1", X(i)); hv.children[0].setAttribute("x2", X(i)); hv.children[1].setAttribute("cx", X(i)); hv.children[1].setAttribute("cy", y(Y[i])); tip.innerHTML = `<b>${dt(o[i].t)}</b><span>${D.mode === "real" ? "Tài khoản" : "Danh mục"}</span><i>${pc(Y[i] / 100)}</i>${Z ? `<span>${x.bn}</span><i>${pc(Z[i] / 100)}</i>` : ""}`; tip.hidden = false; tip.style.left = (X(i) + tip.offsetWidth + 24 > W ? X(i) - tip.offsetWidth - 12 : X(i) + 12) + "px"; }; box.onpointerleave = off;
  }
  return { draw, pc, cl };
})();
if (typeof window !== "undefined") window.HieuSuat = HieuSuat;
