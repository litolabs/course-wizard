// The box for a lesson's words. People see styled words and never the marks behind them. toText turns what they see back into the text we keep, and words() in words.js draws it again.
import { words } from "./words.js";
const WJ = "\u2060", SKIP = /^(SCRIPT|STYLE|HEAD|TITLE|META|LINK|TEMPLATE|IMG|SVG|VIDEO|IFRAME|OBJECT|BUTTON|SELECT|TEXTAREA)$/, BLOCK = /^(P|DIV|H[1-6]|UL|OL|LI|BLOCKQUOTE|PRE|SECTION|ARTICLE|MAIN|HEADER|FOOTER|ASIDE|FIGURE|FIGCAPTION|TABLE|TBODY|THEAD|TR|HR|DL|DT|DD)$/;
const safe = (u) => (/^https?:\/\/[^\s]+$/i.test(u || "") ? u.replace(/[()*\\\[\]"<>]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")) : "");
const literal = (t) => t.replace(/[\\*[\]]/g, "\\$&");

// One line of words, with its bold, italic and links. Two marks never touch, so they can't be read as something else.
function line(runs) {
  const r = []; for (const x of runs) { const m = x.t.match(/^(\s*)([^]*?)(\s*)$/); for (const [t, on] of [[m[1], 0], [m[2], 1], [m[3], 0]]) if (t) { const y = { t, b: !!(on && x.b), i: !!(on && x.i), u: x.u || "" }, z = r[r.length - 1]; if (z && z.b === y.b && z.i === y.i && z.u === y.u) z.t += t; else r.push(y); } }
  for (let q = 1; q < r.length - 1; q++) if (!r[q].t.trim() && r[q - 1].u === r[q].u && r[q].u === r[q + 1].u) { const [p, n] = [r[q - 1], r[q + 1]]; r[q].b = p.b && n.b; r[q].i = p.i && n.i && p.b === n.b; }
  let s = "", b = false, i = false, u = ""; const star = (m, open) => { const p = s.slice(-1); if (p && (p === "*" || (open && m === "*" && !/[\s(]/.test(p)))) s += WJ; s += m; };
  const shut = (nb, ni, nu) => { const all = u !== nu; if (i && (!ni || b !== nb || all)) { star("*"); i = false; } if (b && (!nb || all)) { star("**"); b = false; } if (u && all) { s += `](${u})`; u = ""; } };
  for (const x of r) { shut(x.b, x.i, x.u); if (x.u && !u) { s += "["; u = x.u; } if (x.b && !b) { star("**", true); b = true; } if (x.i && !i) { star("*", true); i = true; } s += literal(x.t); }
  shut(false, false, ""); return s.replace(/[ \t]+/g, " ").trim();
}
// loose is for words pasted from somewhere else, where bold can live in a style.
export function toText(root, loose) {
  const out = []; let runs = [];
  const flush = (c) => {
    const rows = [[]]; for (const x of runs) if (x.br) rows.push([]); else rows[rows.length - 1].push(x); runs = [];
    let t = rows.map(line); if (c.k !== "p") { t = t.filter(Boolean).join(" "); if (t) out.push({ k: c.k, t, top: c.top }); return; }
    t = t.map((x) => x.replace(/^(#{1,4}\s|>|[-•]\s)/, "\\$1").replace(/^(\d+)([.)]\s)/, "$1\\$2")).join("\n").replace(/\n{2,}/g, "\n\n").trim(); if (t) out.push({ k: "p", t });
  };
  const walk = (n, c) => { for (const x of n.childNodes) {
    if (x.nodeType === 3) { const v = x.nodeValue.replace(/[\u2060\u200b\ufeff]/g, "").replace(/\u00a0/g, " "); v.split(c.pre ? /\r?\n/ : /$^/).forEach((t, q) => { if (q) runs.push({ br: 1 }); t = t.replace(/\s+/g, " "); if (t) runs.push({ t, b: c.b, i: c.i, u: c.u }); }); continue; }
    if (x.nodeType !== 1) continue; const g = x.nodeName.toUpperCase(); if (SKIP.test(g)) continue; if (g === "BR") { runs.push({ br: 1 }); continue; }
    const d = { ...c }, w = (loose && x.style?.fontWeight) || "";
    if (/^(B|STRONG)$/.test(g)) d.b = true; if (/^(I|EM)$/.test(g)) d.i = true; if (g === "A") d.u = safe(x.getAttribute("href")) || c.u;
    if (w) d.b = w === "bold" || +w >= 600; if (loose && x.style?.fontStyle) d.i = x.style.fontStyle === "italic"; if (loose && c.k[0] === "h") d.b = false;
    if (g === "TD" || g === "TH") runs.push({ t: " " });
    if (!BLOCK.test(g)) { walk(x, d); continue; }
    flush(c); if (/^H[1-6]$/.test(g)) { if (c.k === "p") { d.k = +g[1] > 2 ? "h3" : "h2"; if (loose) d.b = false; } } else if (g === "UL" || g === "OL") { d.kind = g === "UL" ? "ul" : "ol"; d.top = c.top || x; } else if (g === "LI") d.k = d.kind || "ul"; else if (g === "BLOCKQUOTE" && c.k === "p") d.k = "quote"; else if (g === "PRE") d.pre = true;
    walk(x, d); flush(d);
  } };
  const c = { k: "p" }; walk(root, c); flush(c);
  let s = "", no = 0; out.forEach((x, q) => { const p = out[q - 1], same = p && p.k === x.k && (x.k === "quote" || (/^[uo]l$/.test(x.k) && p.top === x.top)); no = same ? no + 1 : 1; s += (q ? (same ? "\n" : "\n\n") : "") + ({ h2: "# ", h3: "### ", quote: "> ", ul: "- ", ol: no + ". " }[x.k] || "") + x.t; });
  return s;
}

const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const T = [["bold", "Bold", "M6 12h9a4 4 0 0 1 0 8H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h7a4 4 0 0 1 0 8"], ["italic", "Italic", "M19 4h-9M14 20H5M15 4 9 20"], ["head", "Heading", "M6 12h12M6 20V4M18 20V4"], ["ul", "List with dots", "M3 5h.01M3 12h.01M3 19h.01M8 5h13M8 12h13M8 19h13"], ["ol", "List with numbers", "M11 5h10M11 12h10M11 19h10M4 4h1v5M4 9h2M6.5 20H3.4c0-1 2.6-1.925 2.6-3.5a1.5 1.5 0 0 0-2.6-1.02"], ["link", "Link", "M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"]];
export const rich = (key, text) => `<div class="f"><span id="wl">Words</span><div class="richbox"><div class="tools" role="toolbar" aria-label="Style your words">${T.map(([k, n, d]) => `<button type="button" data-rich="${k}" aria-label="${n}" title="${n}" aria-pressed="false">${icon(d)}</button>`).join("")}</div><div class="linkbar hide"><input type="text" inputmode="url" aria-label="Where the link goes" placeholder="Paste a link, like https://yourname.com"><button type="button" class="btn small main" data-rich="linkok">Add link</button><button type="button" class="btn small" data-rich="unlink">Remove link</button><button type="button" class="btn small" data-rich="linkno">Cancel</button></div><div class="rich" contenteditable="true" role="textbox" aria-multiline="true" aria-labelledby="wl" data-l="${key}" data-ph="Write or paste your lesson here">${words(text) || "<p><br></p>"}</div></div></div>`;

const cmd = (c, v) => document.execCommand(c, false, v), sel = () => getSelection();
const at = () => { const n = sel().anchorNode, e = n && (n.nodeType === 1 ? n : n.parentElement), box = e?.closest(".rich"); return { e, box, in: (q) => { const x = e?.closest(q); return x && box && box !== x && box.contains(x) ? x : null; } }; };
const bare = (box) => box.classList.toggle("bare", !box.textContent.trim() && !box.querySelector("li,h2,h3,blockquote"));
let kept = null, dragging = false;
function show() { const a = at(); if (!a.box) return; const on = { bold: !!a.in("b,strong"), italic: !!a.in("i,em"), head: !!a.in("h2,h3"), ul: a.in("ul,ol")?.nodeName === "UL", ol: a.in("ul,ol")?.nodeName === "OL", link: !!a.in("a") }; try { on.bold = !on.head && document.queryCommandState("bold"); on.italic = document.queryCommandState("italic"); } catch {} for (const b of a.box.parentElement.querySelectorAll(".tools button")) b.setAttribute("aria-pressed", on[b.dataset.rich]); }
const back = (box) => { box.focus(); if (kept && box.contains(kept.startContainer)) { const s = sel(); s.removeAllRanges(); s.addRange(kept); } };
const closeLink = (wrap) => { wrap.querySelector(".linkbar").classList.add("hide"); back(wrap.querySelector(".rich")); };
function press(b) {
  const wrap = b.closest(".richbox"), box = wrap.querySelector(".rich"), bar = wrap.querySelector(".linkbar"), field = bar.querySelector("input"), k = b.dataset.rich;
  if (k === "linkno") return closeLink(wrap);
  if (k === "linkok") { let u = field.value.trim(); if (u && !/^https?:\/\//i.test(u)) u = "https://" + u; if (!/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(u)) { field.setAttribute("aria-invalid", "true"); return field.focus(); } closeLink(wrap); const a = at().in("a"); if (a && sel().isCollapsed) sel().selectAllChildren(a); if (sel().isCollapsed) { const x = document.createElement("a"); x.href = u; x.textContent = u.replace(/^https?:\/\//i, "").replace(/\/$/, ""); cmd("insertHTML", x.outerHTML); } else cmd("createLink", u); return done(box); }
  if (k === "unlink") { closeLink(wrap); const a = at().in("a"); if (a) sel().selectAllChildren(a); cmd("unlink"); return done(box); }
  if (!box.contains(sel().anchorNode)) { box.focus(); if (!box.contains(sel().anchorNode)) sel().selectAllChildren(box); }
  if (k === "link") { kept = sel().rangeCount ? sel().getRangeAt(0).cloneRange() : null; const a = at().in("a"); field.value = a ? a.getAttribute("href") : ""; field.removeAttribute("aria-invalid"); bar.querySelector('[data-rich="unlink"]').classList.toggle("hide", !a); bar.querySelector('[data-rich="linkok"]').textContent = a ? "Save link" : "Add link"; bar.classList.remove("hide"); return field.focus(); }
  const li = at().in("ul,ol"), h = at().in("h2,h3"), listOf = (l) => cmd(l.nodeName === "OL" ? "insertOrderedList" : "insertUnorderedList");
  if (k === "bold" || k === "italic") cmd(k);
  if (k === "head") { if (li) listOf(li); cmd("formatBlock", h ? "p" : "h2"); }
  if (k === "ul" || k === "ol") { if (h) cmd("formatBlock", "p"); cmd(k === "ol" ? "insertOrderedList" : "insertUnorderedList"); if (!at().in("ul,ol") && !at().in("p,h2,h3,blockquote")) cmd("formatBlock", "p"); }
  done(box);
}
const done = (box) => { box.dispatchEvent(new Event("input", { bubbles: true })); show(); };
function put(data) {
  const html = data.getData("text/html"), plain = data.getData("text/plain"); let t = plain;
  if (html) { const d = new DOMParser().parseFromString(html, "text/html"), marks = /\*\*\S|^#{1,4} \S/m.test(plain) && !d.body.querySelector("b,strong,h1,h2,h3,h4,li"); if (!marks) t = toText(d.body, true); }
  const h = words(t); if (!h) return; const one = /^<p>((?:(?!<\/?p>)[^])*)<\/p>$/.exec(h); if (one) { const edge = html ? "" : plain; cmd("insertHTML", (/^[ \t]/.test(edge) ? "&nbsp;" : "") + one[1] + (/[ \t]$/.test(edge) ? "&nbsp;" : "")); } else cmd("insertHTML", h);
}
export function richly(app) {
  try { cmd("defaultParagraphSeparator", "p"); cmd("styleWithCSS", false); } catch {}
  const mine = (e) => e.target.closest?.(".rich");
  app.addEventListener("mousedown", (e) => { if (e.target.closest(".tools button")) e.preventDefault(); });
  app.addEventListener("click", (e) => { const b = e.target.closest("[data-rich]"); if (b) press(b); else if (mine(e) && e.target.closest("a")) e.preventDefault(); });
  app.addEventListener("focusin", (e) => { if (mine(e)) { try { cmd("defaultParagraphSeparator", "p"); cmd("styleWithCSS", false); } catch {} bare(mine(e)); } });
  app.addEventListener("input", (e) => { const b = mine(e); if (!b) return; if (!b.firstChild || (/^delete/.test(e.inputType || "") && !b.textContent && !b.querySelector("li") && (b.children.length > 1 || b.firstChild.nodeName !== "P"))) { b.innerHTML = "<p><br></p>"; sel().collapse(b.firstChild, 0); } bare(b); });
  app.addEventListener("paste", (e) => { if (mine(e)) { e.preventDefault(); put(e.clipboardData); } });
  app.addEventListener("dragstart", (e) => { dragging = !!mine(e); }); app.addEventListener("dragend", () => { dragging = false; });
  app.addEventListener("drop", (e) => { const b = mine(e); if (!b || dragging) return; e.preventDefault(); const p = document.caretRangeFromPoint?.(e.clientX, e.clientY); b.focus(); if (p) { sel().removeAllRanges(); sel().addRange(p); } put(e.dataTransfer); });
  app.addEventListener("beforeinput", (e) => { if (mine(e) && /^format(?!Bold|Italic)/.test(e.inputType) && e.isTrusted && e.cancelable && !/^formatBlock/.test(e.inputType)) e.preventDefault(); });
  app.addEventListener("keydown", (e) => {
    if (e.target.closest(".linkbar")) { const w = e.target.closest(".richbox"); if (e.key === "Enter" && e.target.nodeName === "INPUT") { e.preventDefault(); press(w.querySelector('[data-rich="linkok"]')); } if (e.key === "Escape") { e.preventDefault(); closeLink(w); } return; }
    if (!mine(e)) return; const c = (e.metaKey || e.ctrlKey) && !e.altKey;
    if (c && e.key.toLowerCase() === "k") { e.preventDefault(); press(mine(e).parentElement.querySelector('[data-rich="link"]')); }
    if (e.key === "Enter" && e.shiftKey && at().in("li,h2,h3,blockquote")) { e.preventDefault(); cmd("insertParagraph"); }
  });
  document.addEventListener("selectionchange", show);
  new MutationObserver(() => app.querySelectorAll(".rich:not([data-on])").forEach((b) => { b.dataset.on = "1"; bare(b); })).observe(app, { childList: true, subtree: true });
}
