// MÁY CHỦ ĐỒNG BỘ SỔ, chạy trên Cloudflare Workers (gói miễn phí), dữ liệu nằm trong D1.
// Dán nguyên file này vào Worker, rồi nối một database D1 với tên biến là DB.
// Máy chủ chỉ giữ khối dữ liệu đã mã hoá ở trình duyệt, không có khoá nên không đọc được sổ.
const CHO_PHEP = ["https://vietlchome.github.io", "http://localhost:8002", "http://localhost:8003", "http://localhost:8130"];
const TOI_DA = 600000;   // ký tự cho mỗi sổ
let sanSang = null;

export default {
  async fetch(req, env) {
    const goc = req.headers.get("Origin") || "", H = { "Access-Control-Allow-Origin": CHO_PHEP.includes(goc) ? goc : CHO_PHEP[0], "Access-Control-Allow-Methods": "GET,PUT,DELETE,OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400", "Vary": "Origin", "Cache-Control": "no-store" };
    const tra = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...H, "Content-Type": "application/json" } });
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: H });
    const m = /^\/s\/([0-9a-f]{64})$/.exec(new URL(req.url).pathname);
    if (!m) return tra({ ok: true, ten: "dong-bo-ccq" });
    if (!env.DB) return tra({ loi: "Chưa nối database D1 với tên biến DB" }, 500);
    try {
      await (sanSang = sanSang || env.DB.prepare("CREATE TABLE IF NOT EXISTS so (id TEXT PRIMARY KEY, v INTEGER NOT NULL, d TEXT NOT NULL, t INTEGER NOT NULL)").run().catch(e => { sanSang = null; throw e; }));
      const id = m[1], doc = () => env.DB.prepare("SELECT v, d FROM so WHERE id = ?").bind(id).first();
      if (req.method === "GET") { const r = await doc(); return r ? tra(r) : tra({ v: 0 }); }
      if (req.method === "DELETE") { await env.DB.prepare("DELETE FROM so WHERE id = ?").bind(id).run(); return tra({ ok: true }); }
      if (req.method === "PUT") {
        const chu = await req.text(); if (chu.length > TOI_DA) return tra({ loi: "Sổ quá lớn" }, 413);
        let o; try { o = JSON.parse(chu); } catch (e) { return tra({ loi: "Dữ liệu hỏng" }, 400); }
        if (typeof o.d !== "string" || !Number.isInteger(o.v) || o.v < 0) return tra({ loi: "Dữ liệu hỏng" }, 400);
        // Chỉ ghi khi máy gửi đang cầm bản mới nhất; không thì trả bản hiện có để máy đó gộp rồi gửi lại.
        const kq = o.v === 0 ? await env.DB.prepare("INSERT INTO so (id, v, d, t) VALUES (?, 1, ?, ?) ON CONFLICT(id) DO NOTHING").bind(id, o.d, Date.now()).run()
          : await env.DB.prepare("UPDATE so SET v = v + 1, d = ?, t = ? WHERE id = ? AND v = ?").bind(o.d, Date.now(), id, o.v).run();
        return kq.meta.changes ? tra({ v: o.v + 1 }) : tra(await doc() || { v: 0 }, 409);
      }
      return tra({ loi: "Không hỗ trợ" }, 405);
    } catch (e) { return tra({ loi: "Máy chủ lỗi" }, 500); }
  },
};
