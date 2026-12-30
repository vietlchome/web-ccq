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
  // lãi mỗi năm tính cả lúc nạp từng khoản (dòng tiền thật)
  xirr(o) { const F = o.filter(x => x.flow).map(x => [x.t, x.flow]), e = o[o.length - 1], f = r => F.reduce((s, [t, c]) => s + c * Math.pow(1 + r, (e.t - t) / (365.25 * this.DAY)), 0) - e.v; let a = -.99, b = 10; if (f(a) * f(b) > 0) return null; for (let i = 0; i < 80; i++) { const m = (a + b) / 2; f(a) * f(m) <= 0 ? b = m : a = m; } return (a + b) / 2; },
};
if (typeof module !== "undefined") module.exports = { HsCore };

const HieuSuat = typeof window === "undefined" ? null : (() => {
  const KEY = "dca_hs_v1", PR = [["1", "1D"], ["7", "7D"], ["30", "30D"], ["90", "90D"], ["ytd", "Từ đầu năm"], ["365", "1 năm"], ["all", "Từ khi ghi sổ"]]; let P = { m: "", p: "30" }, D = null, wired = null; try { P = { ...P, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch (e) {}
  const n1 = v => nf2.format(Math.round(v * 10) / 10), pc = v => v === null ? "—" : Math.abs(v) < .0005 ? "0%" : (v < 0 ? "−" : "+") + n1(Math.abs(v * 100)) + "%", cl = v => v === null || Math.abs(v) < .0005 ? "" : v > 0 ? "pos" : "neg", dt = t => fmtDate(t);
  const C = HsCore, vn = () => state.benchmark && state.benchmark.rows && state.benchmark.rows.length ? state.benchmark.rows : null;
  function span(p) { const e = C.ms(D.today); return p === "ytd" ? C.ms(D.today.slice(0, 4) + "-01-01") - C.DAY : p === "all" ? (D.R[0] ? D.R[0].t : e) : e - +p * C.DAY; }
  // chuỗi của một khoảng: idx bắt đầu bằng 1
  function get(p) {
    const real = D.mode === "real", from = span(p), V = vn(); let o, own = null, gain = null;
    if (p === "1") { const B = D.A.filter(a => a.qty > 0), pv = B.map(a => C.prev(a.rows, a.live, D.today)); own = B.length && pv.every(Boolean) ? B.reduce((s, a) => s + a.qty * a.px * a.f, 0) / B.reduce((s, a, i) => s + a.qty * pv[i] * a.f, 0) - 1 : null; return { own, vn: V && V.length > 1 ? V[V.length - 1][1] / V[V.length - 2][1] - 1 : null }; }
    if (real) { if (p !== "all" && (!D.R.length || D.R[0].t > from)) return { own: null, vn: null }; const i = p === "all" ? -1 : D.R.findIndex(x => x.t === from), z = i < 0 ? { idx: 1, v: 0, net: 0 } : D.R[i], e = D.R[D.R.length - 1]; if (!e) return { own: null, vn: null }; o = D.R.slice(Math.max(0, i)).map(x => ({ t: x.t, idx: x.idx / z.idx })); own = e.idx / z.idx - 1; gain = e.v - z.v - (e.net - z.net); } else { if (p === "all") return null; o = C.hold(D.A, from, D.today); if (!o.length) return { own: null, vn: null }; own = o[o.length - 1].idx - 1; }
    const s = p === "all" ? o[0].t : from, v0 = V && C.at(V, s); return { own, gain, o, vn: v0 ? V[V.length - 1][1] / v0 - 1 : null, v: v0 ? o.map(x => C.at(V, x.t) / v0) : null };
  }
  // ctx: { A, today, hide, money }
  function draw(box, ctx) {
    if (!box) return; D = ctx; D.R = C.real(D.A, D.today); const days = D.R.length ? (C.ms(D.today) - D.R[0].t) / C.DAY : 0; D.mode = P.m || (days >= 30 ? "real" : "hold"); if (!D.A.some(a => a.qty > 0) && D.mode === "hold") D.mode = "real";
    const real = D.mode === "real", L = PR.filter(p => real || p[0] !== "all").map(p => ({ k: p[0], n: p[1], ...get(p[0]) })); L.forEach(x => { if (x.o && x.o.length < 4) x.o = null; }); let sel = L.find(x => x.k === P.p && x.o) || L.find(x => x.k === "30" && x.o) || L.filter(x => x.o).pop();
    const irr = real && days >= 365 ? C.xirr(D.R) : null, V = vn(), fr = D.A.some(a => a.usd && a.qty > 0);
    const say = !sel || sel.own === null ? "" : (() => { const d = sel.vn === null ? null : sel.own - sel.vn, w = { ytd: "Từ đầu năm tới nay", all: "Từ khi ghi sổ tới nay" }[sel.k] || `${sel.n === "1 năm" ? "1 năm" : sel.k + " ngày"} qua`; return `${w}, ${real ? "tài khoản" : "danh mục đang giữ"} ${sel.own >= 0 ? "tăng" : "giảm"} <b class="${cl(sel.own)}">${n1(Math.abs(sel.own * 100))}%</b>${real && !D.hide && sel.gain !== null ? ` (${sel.gain >= 0 ? "lãi" : "lỗ"} ${D.money(Math.abs(sel.gain))})` : ""}${d === null ? "" : `, VN-Index ${sel.vn >= 0 ? "tăng" : "giảm"} ${n1(Math.abs(sel.vn * 100))}%. ${Math.abs(d) < .005 ? "Hai bên gần như bằng nhau" : `Bạn ${d > 0 ? "hơn" : "kém"} <b>${n1(Math.abs(d * 100))} điểm %</b>`}`}.`; })();
    box.innerHTML = `<div class="hd"><h2>Hiệu suất đầu tư ${hp("Tính theo % để so được với VN-Index. Tiền bạn nạp thêm hay rút ra không bị tính là lãi hay lỗ. 1D là so với phiên trước. Số này khác % lãi lỗ ở bảng trên, vì bảng trên so với giá vốn, còn ở đây so với giá trị đầu khoảng.")}</h2><div class="seg" role="group" aria-label="Cách tính"><button data-hm="hold" aria-pressed="${!real}">Danh mục đang giữ</button><button data-hm="real" aria-pressed="${real}">Theo lệnh thật</button></div></div>
      <p class="hsN">${real ? D.R.length ? `Tính từ ngày ghi sổ đầu tiên, ${dt(D.R[0].t)}. Vị thế có sẵn tính từ giá trị ngày bạn nhập, vì sổ không biết trước đó lên xuống ra sao.` : "Sổ chưa có lệnh nào." : "Giả sử bạn giữ nguyên số lượng hôm nay suốt khoảng đó. Cho biết các mã bạn đang giữ đi thế nào, không phải lãi lỗ thật của bạn."}</p>
      <div class="hsT">${L.map(x => `<button data-hp="${x.k}" ${x.o ? "" : "disabled"} aria-pressed="${!!sel && x.k === sel.k}"><span>${x.n}</span><b class="${x.own === null ? "na" : cl(x.own)}">${x.own === null ? "Chưa đủ" : pc(x.own)}</b><small>${x.vn === null ? "" : `VN-Index ${pc(x.vn)}`}</small></button>`).join("")}</div>
      ${sel ? `<p class="hsS">${say}</p><div class="smC" id="hsC"></div><p class="legend"><span class="blue">— <b>${real ? "Tài khoản" : "Danh mục"}</b></span>${sel.v ? `<span>- - <b>VN-Index</b></span>` : ""}<span>Tụt sâu nhất trong khoảng này: <b>${pc(C.fall(sel.o))}</b></span>${irr === null ? "" : `<span>Lãi mỗi năm trên tiền thật: <b class="${cl(irr)}">${pc(irr)}</b> ${hp("Tính cả việc mỗi khoản tiền được nạp vào lúc nào.")}</span>`}</p>` : `<p class="hsS">${real ? "Sổ mới ghi nên chưa đủ ngày để vẽ. Trong lúc chờ, xem ở Danh mục đang giữ." : "Mã bạn giữ chưa đủ dữ liệu để vẽ."}</p>`}
      ${fr ? `<p class="hsN">VN-Index là cổ phiếu Việt Nam. Danh mục có nhiều BTC hay vàng thì chỉ nên coi là mốc để tham khảo.</p>` : ""}`;
    if (wired !== box) { wired = box; box.addEventListener("click", e => { const b = e.target.closest("[data-hm],[data-hp]"); if (!b) return; if (b.dataset.hm) P.m = b.dataset.hm; else P.p = b.dataset.hp; try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (x) {} const q = b.dataset.hm ? `[data-hm="${b.dataset.hm}"]` : `[data-hp="${b.dataset.hp}"]`; draw(box, D); const f = box.querySelector(q); if (f) f.focus({ preventScroll: true }); }); let w = 0; new ResizeObserver(() => { const c = document.getElementById("hsC"); if (c && c.clientWidth && c.clientWidth !== w) { w = c.clientWidth; chart(D.sel); } }).observe(box); }
    D.sel = sel; if (sel) chart(sel);
  }
  function chart(x) {
    const box = document.getElementById("hsC"); if (!box || !x || !x.o || x.o.length < 2) return; const o = x.o, W = Math.max(260, box.clientWidth), S = W < 640, H = S ? 200 : 240, l = 48, r = 8, t = 12, b = 26, n = o.length - 1, Y = o.map(q => (q.idx - 1) * 100), Z = x.v ? x.v.map(q => (q - 1) * 100) : null, A = Y.concat(Z || [], 0); let lo = Math.min(...A), hi = Math.max(...A); const pad = Math.max(.5, (hi - lo) * .08); lo -= pad; hi += pad;
    const X = i => l + i / n * (W - l - r), y = v => t + (hi - v) / (hi - lo) * (H - t - b), st = (() => { const e = Math.pow(10, Math.floor(Math.log10((hi - lo) / 4))); return [1, 2, 5, 10].map(v => v * e).find(v => v >= (hi - lo) / 4.5); })(), G = []; for (let v = Math.ceil(lo / st) * st; v <= hi; v += st) G.push(Math.round(v * 100) / 100);
    const ln = f => f.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)} ${y(v).toFixed(1)}`).join(""), T = S ? [0, n] : [...new Set([0, Math.round(n / 3), Math.round(n * 2 / 3), n])];
    box.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${x.n}: ${pc(x.own)}${x.vn === null ? "" : `, VN-Index ${pc(x.vn)}`}.">${G.map(v => `<line class="${v === 0 ? "ax" : "gd"}" x1="${l}" x2="${W - r}" y1="${y(v)}" y2="${y(v)}"/><text x="${l - 8}" y="${y(v) + 4}" text-anchor="end">${v < 0 ? "−" : ""}${nf2.format(Math.abs(v))}%</text>`).join("")}${Z ? `<path class="pd" d="${ln(Z)}"/>` : ""}<path class="md" d="${ln(Y)}"/>${T.map(i => `<text x="${X(i)}" y="${H - 6}" text-anchor="${i === 0 ? "start" : i === n ? "end" : "middle"}">${dt(o[i].t).slice(0, n > 300 ? 10 : 5)}</text>`).join("")}<g class="hv" hidden><line y1="${t}" y2="${H - b}"/><circle r="4"/></g></svg><div class="smTip" hidden></div>`;
    const hv = box.querySelector(".hv"), tip = box.querySelector(".smTip"), off = () => { hv.setAttribute("hidden", ""); tip.hidden = true; };
    box.onpointermove = e => { const i = Math.round((e.clientX - box.getBoundingClientRect().left - l) / (W - l - r) * n); if (i < 0 || i > n) return off(); hv.removeAttribute("hidden"); hv.children[0].setAttribute("x1", X(i)); hv.children[0].setAttribute("x2", X(i)); hv.children[1].setAttribute("cx", X(i)); hv.children[1].setAttribute("cy", y(Y[i])); tip.innerHTML = `<b>${dt(o[i].t)}</b><span>${D.mode === "real" ? "Tài khoản" : "Danh mục"}</span><i>${pc(Y[i] / 100)}</i>${Z ? `<span>VN-Index</span><i>${pc(Z[i] / 100)}</i>` : ""}`; tip.hidden = false; tip.style.left = (X(i) + tip.offsetWidth + 24 > W ? X(i) - tip.offsetWidth - 12 : X(i) + 12) + "px"; }; box.onpointerleave = off;
  }
  return { draw, pc, cl };
})();
if (typeof window !== "undefined") window.HieuSuat = HieuSuat;
