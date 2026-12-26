import * as db from "../lib/store.mjs";
import * as A from "../lib/auth.mjs";
import * as C from "../lib/courses.mjs";
import { fetchDraft, addDraft } from "../lib/drafts.mjs";
import * as S from "../lib/stripe.mjs";
import { send, sendMany, mailReady } from "../lib/mail.mjs";

const json = (b, status = 200, cookie) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...(cookie ? { "Set-Cookie": cookie } : {}) } });
const no = (error, status = 400, more = {}) => json({ error, ...more }, status);

export default async (req) => { try { return await route(req); } catch (e) { console.error(e); return no("broken", 500); } };
export const config = { path: "/api/*" };

async function route(req) {
  const url = new URL(req.url), p = url.pathname.replace(/^\/api\//, "").split("/").map(decodeURIComponent), at = req.method + " " + p[0] + (p[0] === "owner" || p[0] === "signin" ? "/" + p[1] : "");
  if (at === "POST stripe") {
    const raw = await req.text(); if (!S.signed(raw, req.headers.get("stripe-signature"))) return no("bad-signature", 400);
    return json({ ok: await S.event(JSON.parse(raw), url.origin) });
  }
  let b = {};
  if (req.method !== "GET") {
    // Only this site's own pages may change anything.
    const from = req.headers.get("origin"); if (from && from !== url.origin) return no("wrong-site", 403);
    if (!(req.headers.get("content-type") || "").includes("application/json")) return no("bad-request", 415);
    const raw = await req.text(); if (raw.length > 3e6) return no("too-big", 413);
    try { b = JSON.parse(raw); } catch { return no("bad-request"); } if (!b || typeof b !== "object") return no("bad-request");
  }
  if (p[0] === "owner") return owner(req, at, p, b, url);

  // ---- students ----
  const me = await A.student(req);
  if (at === "POST signin/start") {
    const email = A.cleanEmail(b.email); if (!email) return no("bad-email");
    if (!mailReady()) return no("mail", 503);
    const c = await A.startCode(email); if (c.error) return no(c.error, 429);
    // The answer is the same for every email, so nobody can test who is a student here.
    if (Object.keys(await C.accessOf(email)).length) { const s = await C.settings(); try { await send(email, `${c.code} is your code for ${s.name}`, `Your sign-in code is ${c.code}\n\nIt works for ten minutes. If you didn't ask for it, you can ignore this email.\n\n${s.name}`); } catch (e) { console.error(e.message); } }
    return json({ id: c.id });
  }
  if (at === "POST signin/check") { const r = await A.checkCode(b.id, b.code); if (r.error) return no(r.error); await C.markSeen(r.email); return json({ ok: true }, 200, await A.studentCookie(req, r.email)); }
  if (at === "POST signout") return json({ ok: true }, 200, A.studentOut(req));

  const access = await C.accessOf(me);
  if (at === "GET site") {
    const list = (await C.allCourses()).filter((c) => !c.archived && (c.live || access[c.id]));
    return json({ ...(await C.settings()), me, courses: await Promise.all(list.map(async (c) => { const pr = await C.progress(me, c.id); return { slug: c.slug, title: c.title, blurb: c.blurb, kind: c.kind, cover: c.cover, price: c.price, buyUrl: access[c.id] ? "" : c.buyUrl, mine: !!access[c.id], when: pr.when || 0, ...C.tally(c, pr) }; })) });
  }
  if (p[0] === "course" || p[0] === "progress") {
    const c = await C.bySlug(p[1]); const a = c && access[c.id];
    // The owner can look over a course before anyone else sees it.
    const pv = req.method === "GET" && url.searchParams.has("preview") && (await A.isOwner(req));
    if (!c || c.archived || (!c.live && !a && !pv)) return no("not-found", 404);
    const lockOf = (l) => (pv ? null : C.lock(l, a));
    const parts = pv ? c.sections.filter((s) => s.lessons.length) : C.shown(c), flat = parts.flatMap((s) => s.lessons);
    if (at === "GET course" && !p[2]) {
      const pr = await C.progress(me, c.id);
      return json({ slug: c.slug, title: c.title, blurb: c.blurb, kind: c.kind, cover: c.cover, price: c.price, buyUrl: a ? "" : c.buyUrl, mine: !!a, me, last: flat.some((l) => l.id === pr.last) ? pr.last : "", ...C.tally(c, pr),
        parts: parts.map((s) => ({ title: s.title, lessons: s.lessons.map((l) => ({ id: l.id, title: l.title, video: !!l.video, free: l.free, done: !!pr.done[l.id], lock: lockOf(l), ...(pv && !l.live ? { hidden: true } : {}) })) })) });
    }
    const l = flat.find((x) => x.id === p[2]); if (!l) return no("not-found", 404);
    const lock = lockOf(l); if (lock) return json({ id: l.id, title: l.title, lock }, 200);
    if (at === "GET course") return json({ id: l.id, title: l.title, text: l.text, files: l.files.filter((f) => f.url), video: C.video(l.video), at: (await C.progress(me, c.id)).at[l.id] || 0 });
    if (at === "POST progress") { if (!me || !a) return no("signed-out", 401); return json(C.tally(c, await C.saveProgress(me, c.id, l.id, b))); }
  }
  return no("not-found", 404);
}

// Tells people what has been given to them, and exactly how to get in. list is [{ to, courses }], and each person gets
// one email, however many courses they were given.
const names = (a) => (a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a.at(-1));
const longDay = (d) => new Date(d).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" });
async function gift(list, note, origin) {
  const s = await C.settings(), words = String(note || "").trim().slice(0, 1000);
  return sendMany(await Promise.all(list.map(async ({ to, courses }) => {
    const first = ((await db.get("student/" + A.sha(to)))?.name || "").split(" ")[0], has = await C.accessOf(to), one = courses.length === 1, all = names(courses.map((c) => c.title));
    const lasts = (c) => (has[c.id]?.day ? `You have it until the end of ${longDay(has[c.id].day)}.` : ""), way = (c) => `Open it here ${origin}/signin?next=/c/${c.slug}`;
    const body = one ? [`${s.name} has gifted you ${all}. It's open and ready for you.${lasts(courses[0]) ? " " + lasts(courses[0]) : ""}`, words, way(courses[0])]
      : [`${s.name} has gifted you ${all}. They're open and ready for you.`, words, ...courses.map((c) => [c.title, lasts(c), way(c)].filter(Boolean).join("\n"))];
    return { to, subject: `You've been gifted ${courses.length > 2 ? courses.length + " courses" : all}`, text: [`Hello${first ? " " + first : ""},`, ...body, `Sign in with ${to} and we'll send you a six-digit code. You don't need a password.`, s.name].filter(Boolean).join("\n\n") };
  })));
}
async function owner(req, at, p, b, url) {
  if (at === "POST owner/login") { const r = await A.ownerLogin(b.password); return r === "ok" ? json({ ok: true }, 200, await A.ownerCookie(req)) : no(r, r === "wait" ? 429 : 401); }
  if (!(await A.isOwner(req))) return no("signed-out", 401);
  if (at === "POST owner/logout") return json({ ok: true }, 200, A.ownerOut(req));
  if (at === "GET owner/all") {
    const [settings, courses, students, access, prog, sales] = await Promise.all([C.settings(), C.allCourses(), db.getAll("student/"), db.getAll("access/"), db.getAll("progress/"), db.getAll("sale/")]), [own, setup] = await Promise.all([db.get("settings"), db.get("setup")]);
    const pr = Object.fromEntries(prog.map((x) => [x.key.slice(9), x.value]));
    return json({ settings, courses, named: !!own, setup: setup || {}, ready: { mail: mailReady(), stripe: S.stripeReady() }, hook: url.origin + "/api/stripe",
      sales: sales.map((x) => x.value).sort((x, y) => y.at - x.at),
      students: students.map(({ value: s }) => ({ ...s, courses: access.map((x) => x.value).filter((a) => a.email === s.email).map((a) => { const c = courses.find((x) => x.id === a.course), q = pr[A.sha(s.email) + "/" + a.course]; return c && { id: c.id, by: a.by, day: a.day || "", ended: C.ended(a), when: q?.when || 0, ...C.tally(c, q || { done: {} }) }; }).filter(Boolean) })).sort((x, y) => y.since - x.since) });
  }
  if (at === "POST owner/settings") { const s = C.cleanSettings(b); await db.set("settings", s); return json(s); }
  if (at === "POST owner/setup") { const s = { ...((await db.get("setup")) || {}) }; if (["bunny", "mux", "youtube", "vimeo", "none"].includes(b.video)) s.video = b.video; if (["later", "now"].includes(b.pay)) s.pay = b.pay; await db.set("setup", s); return json(s); }
  if (at === "POST owner/testmail") { const to = A.cleanEmail(b.email); if (!to) return no("bad-email"); if (!mailReady()) return no("mail", 503); const s = await C.settings(); try { await send(to, `Emails from ${s.name} are working`, `This is a test from your own site.\n\nYour students will now get their sign-in codes and welcome emails.\n\n${s.name}`); return json({ ok: true }); } catch (e) { console.error(e.message); return no("mail", 503); } }
  if (at === "POST owner/new") return json(await C.createCourse(b));
  if (p[1] === "draft") {
    try { if (req.method === "GET") return json(await fetchDraft(p[2])); if (req.method === "POST") return json(await addDraft(p[2], String(b.to || ""), b.seen)); }
    catch (e) { if (!e.code) throw e; return no(e.code, { "draft-away": 502, "draft-changed": 409 }[e.code] || 404); }
  }
  if (at === "POST owner/course") {
    const old = await db.get("course/" + p[2]); if (!old) return no("not-found", 404);
    if (b.v !== old.v) return no("changed-elsewhere", 409);
    const { course, bad } = C.cleanCourse(b, old); if (bad.length) return no("bad-link", 422, { bad });
    course.v = old.v + 1; await db.set("course/" + old.id, course); return json({ v: course.v });
  }
  if (at === "POST owner/access") {
    // course is one id, or a list of them.
    const courses = await Promise.all([...new Set([b.course].flat().map(String))].slice(0, 100).map((x) => db.get("course/" + x))), course = courses[0]; if (!course || courses.includes(null)) return no("not-found", 404);
    const last = C.lastDay(b); if (!last) return no("bad-day");
    if (b.give === false) return json({ ok: await C.take(A.cleanEmail(b.email), course.id) });
    if (b.undo === true) return json({ ok: await C.untake(A.cleanEmail(b.email), course.id) });
    if (b.change === true) return (await C.setLast(A.cleanEmail(b.email), course.id, last)) ? json({ ok: true }) : no("not-found", 404);
    const raw = String(b.emails || "").split(/[\s,;]+/).filter(Boolean).slice(0, 500), good = [...new Set(raw.map(A.cleanEmail).filter(Boolean))], bad = raw.filter((x) => !A.cleanEmail(x));
    // Anything someone already has is left as it is. had names it, when it's one person who got the rest.
    const fresh = []; let had = [];
    for (const e of good) { const got = []; for (const c of courses) if (await C.give(e, c.id, { by: "you" }, good.length === 1 ? b.name : "", last)) got.push(c); if (got.length) fresh.push({ to: e, courses: got }); if (good.length === 1 && got.length) had = courses.filter((c) => !got.includes(c)).map((c) => c.title); }
    const missed = b.tell === true ? await gift(fresh, b.note, url.origin) : [];
    return json({ added: fresh.length, already: good.length - fresh.length, bad, sent: b.tell === true ? fresh.length - missed.length : 0, missed, ...(had.length ? { had } : {}) });
  }
  if (at === "POST owner/remind") {
    const course = await db.get("course/" + b.course), email = A.cleanEmail(b.email); if (!course || !(await C.accessOf(email))[course.id]) return no("not-found", 404);
    return (await gift([{ to: email, courses: [course] }], "", url.origin)).length ? no("mail", 503) : json({ ok: true });
  }
  if (at === "POST owner/match") { const n = await S.match(String(b.sale || ""), String(b.course || ""), url.origin); return n ? json({ ok: n }) : no("not-found", 404); }
  return no("not-found", 404);
}
