import { esc, words, api, toast, colour } from "./words.js"; import { fonts } from "./looks.js"; import { startAt, listen } from "./player.js";
const $ = (s) => document.querySelector(s), main = $("#main"); let site, turn = 0, leave = null, pv = "";
const TICK = '<svg viewBox="0 0 12 12"><path d="M1.5 6.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>', LOCK = '<svg viewBox="0 0 12 12"><rect x="1.5" y="5" width="9" height="6.5" rx="1.5" fill="currentColor"/><path d="M3.7 5V3.4a2.3 2.3 0 0 1 4.6 0V5" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>';
const day = (s) => new Date(s * 1000).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" }), n = (x, w) => `${x} ${w}${x === 1 ? "" : "s"}`;
const cover = (c) => `<div class="cover" data-k="${esc(c.kind)}" ${c.cover ? `role="img" aria-label="" style="background-image:url(&quot;${esc(encodeURI(decodeURI(c.cover)))}&quot;)"` : ""}>${c.cover ? "" : esc({ mini: "Mini course", challenge: "Challenge" }[c.kind] || "Course")}</div>`;
const bar = (c) => `<div class="bar" role="progressbar" aria-label="Your progress" aria-valuenow="${c.pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${c.pct}%"></i></div>`;
export const go = (u, replace) => { history[replace ? "replaceState" : "pushState"]({}, "", u); show(); };
const wrong = (e) => ({ offline: "You seem to be offline. Check your connection and try again.", "bad-email": "That email doesn't look right. Check it and try again.", "too-many": "That's a lot of codes. Wait an hour and try again.", "wrong-code": "That code isn't right. Check the email and try again.", expired: "That code has run out. Ask for a new one.", mail: "Sign-in emails aren't set up here yet. Please tell the course owner." })[e.code] || "Something went wrong. Try again in a moment.";

function frame() {
  document.body.dataset.look = site.look; fonts(site.look); if (site.colour) colour(document.body, site.colour); $(".brand").textContent = site.name;
  $("#nav").innerHTML = site.me ? `<span class="who">${esc(site.me)}</span><button class="btn small" id="out">Sign out</button>` : `<a class="btn small" href="/signin" data-go>Sign in</a>`;
  $("#foot").textContent = site.name; const o = $("#out"); if (o) o.onclick = async () => { await api("POST", "signout", {}); site = null; go("/"); };
}
async function show() {
  const my = ++turn, ok = () => my === turn; leave?.(); leave = null; const [, a, slug, lesson] = location.pathname.split("/"); pv = new URLSearchParams(location.search).has("preview") ? "?preview" : "";
  try {
    site ||= await api("GET", "site"); if (!ok()) return; frame(); window.scrollTo(0, 0);
    if (a === "signin") signin(); else if (a === "c" && lesson) await lessonPage(slug, lesson, ok); else if (a === "c" && slug) await coursePage(slug, ok); else home();
  } catch (e) { if (!ok()) return; main.innerHTML = e.code === "not-found" ? `<div class="empty"><h2>We couldn't find that page</h2><p>It may have moved, or you may need to sign in first.</p><a class="btn main" href="/" data-go>See the courses</a></div>` : `<div class="empty"><p>${wrong(e)}</p><button class="btn main" onclick="location.reload()">Try again</button></div>`; }
}
function home() {
  document.title = site.name; const mine = site.courses.filter((c) => c.mine).sort((x, y) => y.when - x.when), more = site.courses.filter((c) => !c.mine);
  const card = (c) => `<a class="card" href="/c/${c.slug}" data-go>${cover(c)}<div class="in"><h3>${esc(c.title)}</h3><p>${esc(c.blurb)}</p>${c.mine ? bar(c) + `<div class="meta"><span>${c.done} of ${n(c.of, "lesson")} done</span></div>` : `<div class="meta"><span>${n(c.of, "lesson")}</span><strong>${esc(c.price)}</strong></div>`}</div></a>`;
  main.innerHTML = `<div class="hero"><h1>${esc(site.name)}</h1>${site.line ? `<p>${esc(site.line)}</p>` : ""}</div>` + (mine.length ? `<h2 class="sec">Your courses</h2><div class="grid">${mine.map(card).join("")}</div>` : "") + (more.length ? `<h2 class="sec">${mine.length ? "More courses" : "Courses"}</h2><div class="grid">${more.map(card).join("")}</div>` : "") + (site.courses.length ? "" : `<div class="empty">There are no courses here yet. Come back soon.</div>`);
}
const row = (c, l, on) => { const st = l.done ? `<span class="dot done">${TICK}</span>` : l.lock ? `<span class="dot lock">${LOCK}</span>` : `<span class="dot"></span>`, sub = l.lock?.why === "later" ? "Opens " + day(l.lock.at) : l.hidden ? "Draft, only you can see this" : !c.mine && l.free ? "Free to try" : ""; return `<li><a class="row${on ? " on" : ""}" ${on ? 'aria-current="page"' : ""} href="/c/${c.slug}/${l.id}${pv}" data-go>${st}<span class="t">${esc(l.title)}${l.done ? '<span class="hide"> done</span>' : ""}${sub ? `<small>${sub}</small>` : ""}</span></a></li>`; };
const buy = (c) => c.buyUrl ? `<a class="btn main" href="${esc(c.buyUrl)}">Join this course</a>` : "";
async function coursePage(slug, ok) {
  const c = await api("GET", "course/" + slug + pv); if (!ok()) return; document.title = c.title; const all = c.parts.flatMap((p) => p.lessons), openOnes = all.filter((l) => !l.lock);
  const next = c.done === c.of && c.of ? null : openOnes.find((l) => l.id === c.last && !l.done) || openOnes.find((l) => !l.done), later = all.find((l) => l.lock?.why === "later");
  const side = c.mine ? `${bar(c)}<p style="margin:12px 0 0">${c.done} of ${n(c.of, "lesson")} done</p>${next ? `<a class="btn main" href="/c/${slug}/${next.id}${pv}" data-go>${c.done || c.last ? "Carry on" : "Start"}</a>` : c.of && c.done === c.of ? "<p style='margin:12px 0 0'><strong>You finished it. Well done.</strong></p>" : later ? `<p style="margin:12px 0 0">The next lesson opens ${day(later.lock.at)}.</p>` : ""}` : `<div class="price">${esc(c.price || "Join in")}</div><p style="margin:12px 0 0">${n(c.of, "lesson")}</p>${buy(c)}${c.me ? "" : `<a class="btn" href="/signin?next=/c/${slug}" data-go>I already have it</a>`}`;
  main.innerHTML = `<a class="back" href="/" data-go>← All courses</a><div class="course"><div><h1>${esc(c.title)}</h1><p class="lead">${esc(c.blurb)}</p>${c.parts.map((p) => `<h2 class="sec">${esc(p.title)}</h2><ul class="list">${p.lessons.map((l) => row(c, l)).join("")}</ul>`).join("") || '<div class="empty">The first lessons are on their way.</div>'}</div><aside class="side">${side}</aside></div>`;
}
async function lessonPage(slug, id, ok) {
  const [c, l] = await Promise.all([api("GET", "course/" + slug + pv), api("GET", `course/${slug}/${id}${pv}`)]); if (!ok()) return; document.title = l.title + " · " + c.title;
  const all = c.parts.flatMap((p) => p.lessons), i = all.findIndex((x) => x.id === id), me = all[i], next = all[i + 1]; let done = me.done;
  const menu = `<aside class="side" aria-label="Lessons">${c.parts.map((p) => `<h3>${esc(p.title)}</h3><ul class="list">${p.lessons.map((x) => row(c, x, x.id === id)).join("")}</ul>`).join("")}</aside>`;
  const inner = l.lock ? `<div class="empty">${l.lock.why === "later" ? `<h2>This one opens ${day(l.lock.at)}</h2><p style="margin-top:12px">You'll find it here when it's time.</p>` : `<h2>This lesson is part of the course</h2><p style="margin-top:12px">${c.price ? "The whole course is " + esc(c.price) + "." : "Join the course to open it."}</p><div class="acts">${buy(c)}${c.me ? "" : `<a class="btn" href="/signin?next=/c/${slug}/${id}" data-go>I already have it</a>`}</div>`}</div>`
    : `${l.video ? `<div class="vid">${l.video.kind === "file" ? `<video controls playsinline preload="metadata" src="${esc(l.video.src)}"></video>` : `<iframe src="${esc(startAt(l.video, c.mine && l.at > 3 ? l.at : 0))}" title="${esc(l.title)}" allow="fullscreen; picture-in-picture; encrypted-media; clipboard-write" allowfullscreen></iframe>`}</div>` : ""}<div class="words">${words(l.text)}</div>${l.files.length ? `<div class="files">${l.files.map((f) => `<a class="btn" href="${esc(f.url)}" target="_blank" rel="noopener">↓ ${esc(f.name || "Download")}</a>`).join("")}</div>` : ""}<div class="acts">${c.mine ? `<button class="btn${done ? "" : " main"}" id="done"></button>` : ""}${next ? `<a class="btn${done || !c.mine ? " main" : ""}" href="/c/${slug}/${next.id}${pv}" data-go>Next lesson →</a>` : ""}</div>`;
  main.innerHTML = `<a class="back" href="/c/${slug}${pv}" data-go>← ${esc(c.title)}</a><div class="lesson"><article><h1>${esc(l.title)}</h1>${inner}</article>${menu}</div>`;
  const put = (b) => { site = null; return api("POST", `progress/${slug}/${id}`, b); };
  const b = $("#done"); if (b) {
    const label = () => (b.innerHTML = done ? TICK.replace("<svg", '<svg width="14"') + " Done" : "Mark it done"); label();
    // The page changes at once and saves behind it. If the save fails it goes back and says so.
    const mark = async (v) => { done = v; label(); b.classList.toggle("main", !v); const d = $(".lesson .row.on .dot"); d.className = "dot" + (v ? " done" : ""); d.innerHTML = v ? TICK : ""; try { await put({ done: v }); } catch (e) { done = !v; label(); toast(wrong(e)); } };
    b.onclick = () => mark(!done); const v = $("video");
    const fr = $(".vid iframe"), hears = fr && ["YouTube", "Vimeo", "Bunny", "Mux"].includes(l.video.from);
    if (v || hears) {
      let last = l.at || 0, pos = last, dur = 0, off = () => {};
      // Within ten seconds of the end counts as finished, so next time it starts from the top.
      const keep = () => { if (Math.abs(pos - last) > 0.8) { last = pos; put({ at: dur && pos > dur - 10 ? 0 : pos }).catch(() => {}); } };
      const tick = (t, d) => { if (!Number.isFinite(t) || (!v && !t)) return; pos = t; dur = d || dur; if (Math.abs(pos - last) > 10) keep(); if (!done && dur && pos / dur > 0.95) mark(true); };
      if (v) { v.addEventListener("loadedmetadata", () => { if (l.at > 3 && l.at < v.duration - 5) { v.currentTime = l.at; toast("Carrying on from where you stopped"); } }); v.addEventListener("timeupdate", () => tick(v.currentTime, v.duration)); v.addEventListener("pause", keep); }
      else { off = listen(fr, l.video.from, tick, keep); if (l.at > 3) toast("Carrying on from where you stopped"); put({}).catch(() => {}); }
      addEventListener("pagehide", keep); leave = () => { keep(); off(); removeEventListener("pagehide", keep); };
    } else put({}).catch(() => {});
  }
}
function signin() {
  document.title = "Sign in"; const nx = new URLSearchParams(location.search).get("next") || "/", next = /^\/(?!\/|\\)/.test(nx) ? nx : "/"; let id, email = "";
  const step1 = (msg = "") => { main.innerHTML = `<form class="box"><h1>Sign in</h1><p>Use the email you joined with. We'll send you a six-digit code.</p><label class="f"><span>Your email</span><input type="email" name="e" autocomplete="email" required value="${esc(email)}"></label><p class="err" role="alert">${msg}</p><button class="btn main">Send my code</button></form>`; run(async (f) => { email = f.e.value; id = (await api("POST", "signin/start", { email })).id; step2(); }, step1); };
  const step2 = () => { main.innerHTML = `<form class="box"><h1>Check your email</h1><p>If ${esc(email)} has a course here, a code is on its way. It works for ten minutes.</p><label class="f"><span>Your code</span><input class="code" name="c" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required></label><p class="err" role="alert"></p><button class="btn main">Sign in</button><button type="button" class="btn" id="again" style="margin-top:10px">Use another email or get a new code</button></form>`; $("#again").onclick = () => step1(); run(async (f) => { await api("POST", "signin/check", { id, code: f.c.value }); site = null; go(next, true); }); };
  const run = (fn, back) => { const f = main.querySelector("form"); f.querySelector("input").focus(); f.onsubmit = async (ev) => { ev.preventDefault(); const b = f.querySelector(".main"), t = b.textContent; b.disabled = true; b.textContent = "One moment…"; try { await fn(f.elements); } catch (e) { f.querySelector(".err").textContent = wrong(e); b.disabled = false; b.textContent = t; } }; };
  step1();
}
document.addEventListener("click", (e) => { const a = e.target.closest("a[data-go]"); if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); go(a.getAttribute("href")); main.focus({ preventScroll: true }); });
addEventListener("popstate", show); show();
