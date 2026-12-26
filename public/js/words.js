export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// A mark with \ in front of it is just that character. It's swapped for a stand-in while the words are drawn, then put back.
const MARKS = "\\*#>-•[].)", hide = (t) => t.replace(/\\([\\*#>\-•[\].)])/g, (_, c) => String.fromCharCode(0xe000 + MARKS.indexOf(c))), unhide = (h) => h.replace(/[\ue000-\ue009]/g, (c) => esc(MARKS[c.charCodeAt(0) - 0xe000])).replace(/\u2060/g, "");
// Lesson words. Headings, bold, italic, links, lists and quotes. Everything is escaped first, so pasted code can never run.
const inline = (s) => esc(s).replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>').replace(/\*\*\*([^*\s][^*]*)\*\*\*/g, "<strong><em>$1</em></strong>").replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/(^|[\s(>\u2060])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>");
export function words(t) {
  let out = "", list = "", para = []; const flush = () => { if (para.length) out += "<p>" + para.join("<br>") + "</p>"; para = []; if (list) out += `</${list}>`; list = ""; };
  for (const raw of hide(String(t || "")).split(/\r?\n/)) {
    const l = raw.trim(); let m;
    if (!l) { flush(); continue; }
    if ((m = l.match(/^(#{1,4})\s+(.+)/))) { flush(); const h = m[1].length > 2 ? "h3" : "h2"; out += `<${h}>${inline(m[2])}</${h}>`; }
    else if ((m = l.match(/^>\s?(.*)/))) { flush(); out += `<blockquote>${inline(m[1])}</blockquote>`; }
    else if ((m = l.match(/^(?:([-*•])|\d+[.)])\s+(.+)/))) { const k = m[1] ? "ul" : "ol"; if (list !== k) { flush(); out += `<${k}>`; list = k; } out += `<li>${inline(m[2])}</li>`; }
    else { if (list) flush(); para.push(inline(l)); }
  }
  flush(); return unhide(out);
}
export async function api(method, path, body) {
  let r; try { r = await fetch("/api/" + path, { method, headers: body ? { "Content-Type": "application/json" } : {}, body: body && JSON.stringify(body), keepalive: !!body && JSON.stringify(body).length < 60000 }); } catch { throw Object.assign(new Error("offline"), { code: "offline" }); }
  const j = await r.json().catch(() => ({ error: "broken" })); if (!r.ok) throw Object.assign(new Error(j.error), { code: j.error, more: j }); return j;
}
let tt; export function toast(msg, act, fn) { const t = document.getElementById("toast"); t.innerHTML = `<span>${esc(msg)}</span>` + (act ? `<button>${esc(act)}</button>` : ""); if (act) t.querySelector("button").onclick = () => { t.className = ""; fn(); }; t.className = "on"; clearTimeout(tt); tt = setTimeout(() => (t.className = ""), act ? 9000 : 3500); }
export function colour(el, hex) { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); const on = 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18 ? "#111" : "#fff"; for (const [k, v] of [["accent", hex], ["on", on], ["btn", hex], ["btn-on", on]]) el.style.setProperty("--" + k, v); }
