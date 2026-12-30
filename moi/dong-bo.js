/* ĐỒNG BỘ SỔ GIỮA CÁC MÁY bằng một mã, không cần đăng nhập.
   Mã 20 ký tự (100 bit) sinh ra hai thứ: địa chỉ ô chứa trên máy chủ và khoá mã hoá. Mã không bao giờ gửi đi.
   Mỗi lần đồng bộ: lấy bản trên máy chủ, gộp ba bên (máy này, máy chủ, bản lần trước), lưu, rồi gửi lên nếu có khác.
   SyncCore chạy được ở Node (node test-dong-bo.js). */
const SyncCore = {
  ABC: "0123456789ABCDEFGHJKMNPQRSTVWXYZ",
  newCode() { const a = crypto.getRandomValues(new Uint8Array(20)); return [...a].map(x => this.ABC[x & 31]).join(""); },
  clean(s) { const t = String(s || "").toUpperCase().replace(/^.*NOI=/, "").replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1"); return t.length === 20 && [...t].every(c => this.ABC.includes(c)) ? t : null; },
  show: c => c.match(/.{4}/g).join("-"),
  async hash(s) { return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))); },
  async id(c) { return [...await this.hash("ccq-dia-chi:" + c)].map(b => b.toString(16).padStart(2, "0")).join(""); },
  async key(c) { return crypto.subtle.importKey("raw", await this.hash("ccq-khoa:" + c), "AES-GCM", false, ["encrypt", "decrypt"]); },
  b64: a => { let s = ""; for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192)); return btoa(s); },
  async lock(o, k) { const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, new TextEncoder().encode(JSON.stringify(o)))), a = new Uint8Array(12 + c.length); a.set(iv); a.set(c, 12); return this.b64(a); },
  async open(s, k) { const a = Uint8Array.from(atob(s), c => c.charCodeAt(0)); return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: a.subarray(0, 12) }, k, a.subarray(12)))); },
  // JSON với khoá xếp thứ tự, để so hai bản không bị lệch vì thứ tự
  str(o) { return JSON.stringify(o, (k, v) => v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(x => [x, v[x]])) : v); },
  same(a, b) { return this.str(a === undefined ? null : a) === this.str(b === undefined ? null : b); },
  // Bên nào đổi so với lần đồng bộ trước thì lấy bên đó. Cả hai cùng đổi thì lấy bản có mốc u muộn hơn, không có mốc thì giữ máy này.
  pick(l, r, b) { if (this.same(l, r) || this.same(r, b)) return l; if (this.same(l, b)) return r; return l && r && (r.u || 0) > (l.u || 0) ? r : l; },
  map(l, r, b) { l = l || {}; r = r || {}; b = b || {}; const o = {}; for (const k of new Set([...Object.keys(l), ...Object.keys(r)])) { const v = this.pick(l[k], r[k], b[k]); if (v !== undefined) o[k] = v; } return o; },
  list(l, r, b) { l = l || []; r = r || []; b = b || []; return [...new Set([...l, ...r])].filter(x => l.includes(x) && r.includes(x) || !b.includes(x)); },
  // o = { so, sym, favs, sim }
  merge(L, R, B, mergeSo) {
    B = B || {}; const b = B.so || {}, s = mergeSo(L.so, R.so); s.plan = this.map(L.so.plan, R.so.plan, b.plan); s.cash = this.pick(L.so.cash, R.so.cash, b.cash); if (!s.cash) delete s.cash;
    const sk = {}; for (const k of new Set([...Object.keys(L.so.skip || {}), ...Object.keys(R.so.skip || {})])) { const v = this.list((L.so.skip || {})[k], (R.so.skip || {})[k], (b.skip || {})[k]); if (v.length) sk[k] = v.sort(); } s.skip = sk;
    s.tx.sort((x, y) => x.d < y.d ? -1 : x.d > y.d ? 1 : x.id < y.id ? -1 : 1);
    return { so: s, sym: this.map(L.sym, R.sym, B.sym), favs: this.list(L.favs, R.favs, B.favs).sort(), sim: this.pick(L.sim, R.sim, B.sim) };
  },
};
if (typeof module !== "undefined") module.exports = { SyncCore };

const DongBo = typeof window === "undefined" ? null : (() => {
  // Địa chỉ Worker trên Cloudflare (mã ở may-chu-dong-bo.js). Để trống thì nút Đồng bộ không hiện.
  const URL0 = "https://dong-bo-ccq.vietlc.workers.dev", K = "dca_sync_v1", Kb = "dca_sync_base", $ = id => document.getElementById(id);
  let C = null, api = "", key = null, id = "", busy = false, again = false, tm = 0, last = 0, err = "", qr = null, D = null;
  const store = () => { try { localStorage.setItem(K, JSON.stringify(C)); } catch (e) {} };
  const local = () => ({ so: So.dump(), sym: JSON.parse(JSON.stringify(state.symParams || {})), favs: [...state.favs].sort(), sim: JSON.parse(JSON.stringify(MoPhong.dump())) });
  const norm = o => SyncCore.str({ ...o, so: { ...o.so, tx: [...o.so.tx].sort((x, y) => x.id < y.id ? -1 : 1), skip: Object.fromEntries(Object.entries(o.so.skip || {}).filter(e => e[1].length).map(e => [e[0], [...e[1]].sort()])) } });
  const base = () => { try { return JSON.parse(localStorage.getItem(Kb)); } catch (e) { return null; } };
  async function call(m, body) { const r = await fetch(`${api}/s/${id}`, { method: m, cache: "no-store", signal: AbortSignal.timeout(15000), ...(body ? { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } } : {}) }); const o = await r.json(); if (!r.ok && r.status !== 409) throw new Error(o.loi || "Máy chủ lỗi"); return { s: r.status, ...o }; }
  function apply(M, L) {
    if (!SyncCore.same(M.so, L.so)) So.syncLoad(M.so);
    if (!SyncCore.same(M.sym, L.sym)) { state.symParams = M.sym; try { localStorage.setItem(LS_SYM_KEY, JSON.stringify(M.sym)); } catch (e) {} const a = document.activeElement; if (state.active && !SyncCore.same(M.sym[state.active], L.sym[state.active]) && !(a && /INPUT|SELECT/.test(a.tagName))) { setParams(paramsForSym(state.active, readLastParams())); window.render(); } }
    if (!SyncCore.same(M.favs, L.favs)) { state.favs = new Set(M.favs); try { localStorage.setItem(FAV_KEY, JSON.stringify(M.favs)); } catch (e) {} }
    if (!SyncCore.same(M.sim, L.sim) && M.sim) MoPhong.load(M.sim);
  }
  async function run() {
    if (!C) return; if (busy) { again = true; return; } busy = true; paint();
    try {
      let R = await call("GET");
      for (let n = 0; n < 5; n++) {
        const remote = R.v ? await SyncCore.open(R.d, key) : null; if (!C) return;
        const L = local(), M = remote ? SyncCore.merge(L, remote, base(), SoCore.merge.bind(SoCore)) : L; if (remote) apply(M, L);
        if (remote && norm(M) === norm(remote)) { localStorage.setItem(Kb, JSON.stringify(M)); break; }
        const P = await call("PUT", { v: R.v, d: await SyncCore.lock(M, key) }); if (P.s !== 409) { localStorage.setItem(Kb, JSON.stringify(M)); break; } R = P;
      }
      last = Date.now(); err = "";
    } catch (e) { err = navigator.onLine === false ? "Đang mất mạng. Có mạng lại sẽ tự gửi." : e.name === "OperationError" ? "Mã không khớp với dữ liệu trên máy chủ." : e.name === "TimeoutError" || e.name === "TypeError" ? "Chưa nối được máy chủ, sẽ tự thử lại." : e.message; }
    finally { busy = false; paint(); if (again) { again = false; poke(); } }
  }
  const poke = () => { if (!C) return; clearTimeout(tm); tm = setTimeout(() => { tm = 0; run(); }, 1200); };
  const dirty = () => { const b = base(); return !!tm || !b || norm(local()) !== norm(b); };
  async function use(code, fresh) { C = { code, t: Date.now() }; store(); localStorage.removeItem(Kb); key = await SyncCore.key(code); id = await SyncCore.id(code); await run(); if (err && !fresh) return false; return !err; }
  function off() { C = null; key = null; qr = null; clearTimeout(tm); try { localStorage.removeItem(K); localStorage.removeItem(Kb); } catch (e) {} paint(); }
  const link = () => location.origin + location.pathname + "#noi=" + C.code;
  function paint() {
    const b = $("btnSync"); if (!b) return; b.hidden = !api; b.textContent = !C ? "Đồng bộ" : busy ? "Đang đồng bộ" : err ? "Chưa đồng bộ" : "Đã đồng bộ"; b.classList.toggle("bad", !!(C && err)); document.body.classList.toggle("cosync", !!api);
    const s = $("dbS"); if (s && C) { s.textContent = busy ? "Đang đồng bộ…" : err || `Đã đồng bộ lúc ${new Date(last).toTimeString().slice(0, 5)}.`; s.className = err && !busy ? "neg" : "muted"; }
  }
  function loadQr() { return qr || (qr = new Promise((ok, no) => { if (window.qrcode) return ok(); const s = document.createElement("script"); s.src = "https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js"; s.integrity = "sha384-8FWZA6BGMXhsfO+BLtrJK0We6gg5o1JyO8xQm6peWDEUs17ACA5ziE/NIAkl9z2k"; s.crossOrigin = "anonymous"; s.onload = ok; s.onerror = () => { qr = null; no(); }; document.head.append(s); })); }
  function open(join) {
    const file = `<p class="dbf">Hoặc chuyển bằng file: <button type="button" class="lnk" data-d="exp">Xuất</button> <button type="button" class="lnk" data-d="imp">Nhập</button></p>`;
    D.innerHTML = C ? `<h2>Đồng bộ giữa các máy</h2><div class="dbt"><p id="dbS"></p><button type="button" class="lnk" data-d="now">Đồng bộ ngay</button></div>
      <section><h3>Nối điện thoại</h3><div class="db2"><div class="dbq" id="dbQ"></div><ol class="dbl"><li>Mở <b>camera</b> trên điện thoại, đưa vào mã vuông.</li><li>Bấm vào đường link hiện ra.</li><li>Web mở lên, bấm <b>Nối máy này</b>.</li><li>Nút trên cùng ghi <b>Đã đồng bộ</b> là xong.</li></ol></div></section>
      <section><h3>Nối máy tính khác</h3><ol class="dbl"><li>Trên máy đó, mở web này:<br><span class="dbu">${(location.host + location.pathname).replace(/index\.html$/, "")}</span></li><li>Bấm nút <b>Đồng bộ</b> ở góc trên bên phải.</li><li>Nhập mã dưới đây rồi bấm <b>Nối</b>:<div class="dbc"><b>${SyncCore.show(C.code)}</b><button type="button" class="btn" data-d="copy">Chép mã</button></div></li></ol></section>
      <section><h3>Nối xong thì dùng thế nào?</h3><ul class="dbl"><li>Ghi lệnh ở máy nào cũng được, web tự gửi đi ngay.</li><li>Máy kia tự nhận khi mở web. Đang mở sẵn thì 10 phút nhận một lần.</li><li>Cần thấy liền thì bấm <b>Đồng bộ ngay</b>.</li><li>Lần sau mở bằng đúng trình duyệt đã nối, đổi trình duyệt thì phải nối lại.</li></ul></section>
      <div class="dbw"><b>Giữ mã này như mật khẩu</b><ul class="dbl"><li>Ai có mã hoặc ảnh chụp mã vuông đều xem và sửa được sổ của bạn.</li><li>Hãy cất mã ở nơi riêng. Lỡ mất hết máy, nhập lại mã là lấy lại được sổ.</li></ul></div>
      ${file}<div class="btns dbz"><button type="button" class="btn pri" data-d="x">Xong</button><button type="button" class="btn" data-d="off">Ngắt máy này</button></div>`
      : join ? `<h2>Nối máy này vào sổ của bạn?</h2><p>Sổ và kế hoạch sẽ giống hệt máy kia. Nếu máy này đã có sẵn lệnh thì hai bên được gộp lại, không mất lệnh nào.</p><p id="dbE" class="neg"></p><div class="btns"><button type="button" class="btn pri" data-d="join" data-c="${join}">Nối máy này</button><button type="button" class="btn" data-d="x">Thôi</button></div>`
      : `<h2>Đồng bộ giữa các máy</h2><p>Ghi lệnh ở máy nào thì máy kia tự có, không cần đăng nhập.</p>
      <section><h3>Đây là máy đầu tiên</h3><ol class="dbl"><li>Bấm nút dưới đây để lấy mã.</li><li>Dùng mã đó để nối điện thoại hoặc máy khác.</li></ol><div class="btns"><button type="button" class="btn pri" data-d="on">Bật đồng bộ ở máy này</button></div></section>
      <section><h3>Đã bật ở máy khác rồi</h3><ol class="dbl"><li>Trên máy kia, bấm <b>Đã đồng bộ</b> để xem mã.</li><li>Nhập mã đó vào đây rồi bấm <b>Nối</b>:</li></ol><div class="dbi"><input id="dbI" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX" aria-label="Mã đồng bộ"><button type="button" class="btn" data-d="code">Nối</button></div><p id="dbE" class="neg"></p></section>
      <p>Sổ được mã hoá trên máy bạn trước khi gửi đi, máy chủ không đọc được.</p>${file}`;
    if (!D.open) D.showModal(); paint();
    if (C) loadQr().then(() => { const q = window.qrcode(0, "M"); q.addData(link()); q.make(); if ($("dbQ")) $("dbQ").innerHTML = q.createSvgTag({ cellSize: 4, margin: 8, scalable: true }); }).catch(() => { if ($("dbQ")) $("dbQ").hidden = true; });
  }
  async function act(b) {
    const a = b.dataset.d, fail = t => { if ($("dbE")) $("dbE").textContent = t; };
    if (a === "x") return D.close(); if (a === "exp") { D.close(); return exportConfig(); } if (a === "imp") { D.close(); return $("btnImport").click(); }
    if (a === "copy") { try { await navigator.clipboard.writeText(SyncCore.show(C.code)); b.textContent = "Đã chép"; } catch (e) { b.textContent = "Bôi đen mã để chép"; } return; }
    if (a === "now") return run(); if (a === "off") { if (b.dataset.sure) { off(); return open(); } b.dataset.sure = 1; b.textContent = "Bấm lần nữa để ngắt"; return; }
    b.disabled = true;
    if (a === "on") { await use(SyncCore.newCode(), true); if (err) { const t = err; off(); fail("Chưa bật được. " + t); b.disabled = false; return; } return open(); }
    if (a === "code" || a === "join") { const c = SyncCore.clean(a === "join" ? b.dataset.c : $("dbI").value); if (!c) { fail("Mã gồm 20 chữ và số. Bạn kiểm tra lại giúp."); b.disabled = false; return; }
      try { api && (id = await SyncCore.id(c)); const r = await call("GET"); if (!r.v) { fail("Không tìm thấy sổ nào với mã này."); b.disabled = false; id = C ? await SyncCore.id(C.code) : ""; return; } } catch (e) { fail("Chưa nối được máy chủ. Thử lại sau ít phút."); b.disabled = false; return; }
      await use(c); if (err) { const t = err; off(); fail(t); b.disabled = false; return; } D.close(); showPage("so"); }
  }
  return {
    poke, open: () => open(), on: () => !!C && !err,
    async init(hash) {
      try { api = (localStorage.getItem("dca_sync_url") || URL0).replace(/\/+$/, ""); } catch (e) { api = URL0; } if (!api || !crypto.subtle) return paint();
      D = document.createElement("dialog"); D.id = "dbDlg"; document.body.append(D); D.addEventListener("click", e => { const b = e.target.closest("[data-d]"); if (b) act(b); }); $("btnSync").onclick = () => open();
      try { C = JSON.parse(localStorage.getItem(K)); } catch (e) {} if (C && !SyncCore.clean(C.code)) C = null; if (C) { key = await SyncCore.key(C.code); id = await SyncCore.id(C.code); run(); } paint();
      // Nhịp: ghi lệnh thì gửi ngay; mở trang thì hỏi; đang mở thì 10 phút hỏi một lần; rời trang chỉ gửi khi còn thay đổi chưa gửi.
      let ask = Date.now(); const see = gap => { if (!C || document.hidden || Date.now() - Math.max(ask, last) < gap) return; ask = Date.now(); run(); };
      setInterval(() => see(err ? 12e4 : 6e5), 30000); document.addEventListener("visibilitychange", () => { if (!document.hidden) see(6e4); else if (C && dirty()) { clearTimeout(tm); tm = 0; run(); } }); window.addEventListener("online", run);
      const c = /^#noi=/.test(hash || "") && SyncCore.clean(hash.slice(5)); if (c && (!C || C.code !== c)) { if (C) off(); open(c); }
    },
  };
})();
if (typeof window !== "undefined") window.DongBo = DongBo;
