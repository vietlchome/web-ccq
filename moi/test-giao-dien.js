// Kiểm tra giao diện theo CHUAN-THIET-KE.md. Chạy: node test-giao-dien.js
const fs = require("fs"), bad = [], ok = { h: [24, 32, 40, 48], w: ["400", "500", "600", "inherit", "normal"] };
const html = fs.readFileSync("index.html", "utf8"), src = { "giao-dien.css": fs.readFileSync("giao-dien.css", "utf8"), "so.css": fs.readFileSync("so.css", "utf8"), "web.css": fs.readFileSync("web.css", "utf8"), "index.html": html.slice(html.indexOf("<style>"), html.indexOf("</style>")) };
const inl = [...(html + fs.readFileSync("so.js", "utf8")).matchAll(/style="[^"]*font-size:[^v][^"]*"/g)].map(m => m[0]); inl.forEach(x => bad.push("cỡ chữ ghi thẳng trong thẻ: " + x));
for (const [f, t] of Object.entries(src)) {
  for (const m of t.matchAll(/font-size:\s*([^;}]+)/g)) if (!/^var\(--t(12|14|16|18|20|24|28|35|52)\)|^inherit/.test(m[1])) bad.push(`${f}: cỡ chữ ${m[1]}`);
  for (const m of t.matchAll(/font-weight:\s*([^;}!]+)/g)) if (!ok.w.includes(m[1].trim())) bad.push(`${f}: độ đậm ${m[1]}`);
  for (const m of t.matchAll(/border-radius:\s*([^;}]+)/g)) if (m[1].split(" ").some(v => !/^(0|50%|999px|[123]px|var\(--(r(4|8|12)|rc|rb)\))$/.test(v.trim()))) bad.push(`${f}: bo góc ${m[1]}`);
  if (f !== "index.html") for (const m of t.matchAll(/min-height:(\d+)px/g)) if (+m[1] >= 24 && +m[1] < 60 && !ok.h.includes(+m[1])) bad.push(`${f}: chiều cao ${m[1]}px`);
}
console.log(bad.length ? "✗ Lệch chuẩn:\n  " + [...new Set(bad)].join("\n  ") : "✓ Giao diện đúng chuẩn"); process.exit(bad.length ? 1 : 0);
