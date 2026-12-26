// What a course is, who can open what, and how far they've got.
import { createHash } from "node:crypto";
import * as db from "./store.mjs";
import { now, newId, sha, DAY } from "./auth.mjs";

export const LOOKS = ["studio", "forest", "berry"];
// The Course Wizard can put a name, a line and a look in the set-up link. They count until the owner saves their own.
export const DEFAULTS = { name: "My Courses", line: "", look: "studio", colour: "" };
const setUp = () => cleanSettings({ name: process.env.SITE_NAME, line: process.env.SITE_LINE, look: String(process.env.SITE_LOOK || "").toLowerCase() });
export const settings = async () => { const s = await db.get("settings"); return s ? cleanSettings(s) : setUp(); };
const str = (v, n) => String(v ?? "").replace(/\u0000/g, "").trim().slice(0, n);
export function safeUrl(v) {
  const s = str(v, 1000); if (!s) return "";
  try { const u = new URL(s); return u.protocol === "https:" || (u.protocol === "http:" && ["127.0.0.1", "localhost"].includes(u.hostname)) ? u.href : null; } catch { return null; }
}
export function cleanSettings(b) {
  return { name: str(b.name, 60) || DEFAULTS.name, line: str(b.line, 160), look: LOOKS.includes(b.look) ? b.look : DEFAULTS.look, colour: /^#[0-9a-f]{6}$/i.test(b.colour) ? b.colour : DEFAULTS.colour };
}

// ---- video links ----
export function video(link) {
  const s = safeUrl(link); if (!s) return null;
  const u = new URL(s), h = u.hostname.replace(/^www\./, ""), seg = u.pathname.split("/").filter(Boolean);
  const id = (v, re) => (re.test(v || "") ? v : "");
  if (["youtube.com", "m.youtube.com", "youtu.be", "youtube-nocookie.com"].includes(h)) {
    const v = id(h === "youtu.be" ? seg[0] : u.searchParams.get("v") || (["embed", "shorts", "live"].includes(seg[0]) ? seg[1] : ""), /^[\w-]{11}$/);
    return v ? { kind: "embed", from: "YouTube", src: "https://www.youtube-nocookie.com/embed/" + v } : null;
  }
  if (h === "vimeo.com" || h === "player.vimeo.com") {
    const i = seg.findIndex((x) => /^\d+$/.test(x)); if (i < 0) return null;
    const hash = u.searchParams.get("h") || id(seg[i + 1], /^[0-9a-f]+$/);
    return { kind: "embed", from: "Vimeo", src: "https://player.vimeo.com/video/" + seg[i] + (hash ? "?h=" + encodeURIComponent(hash) : "") };
  }
  if (h === "loom.com") { const v = id(seg[1], /^[0-9a-f]{32}$/); return v ? { kind: "embed", from: "Loom", src: "https://www.loom.com/embed/" + v } : null; }
  if (h === "iframe.mediadelivery.net" || h === "player.mediadelivery.net") {
    const lib = id(seg[1], /^\d+$/), v = id(seg[2], /^[0-9a-f-]{36}$/); if (!lib || !v) return null;
    let q = ""; const key = process.env.BUNNY_EMBED_KEY;
    if (key) { const exp = now() + 4 * 3600; q = `?token=${createHash("sha256").update(key + v + exp).digest("hex")}&expires=${exp}`; }
    return { kind: "embed", from: "Bunny", src: `https://iframe.mediadelivery.net/embed/${lib}/${v}${q}` };
  }
  if (h === "player.mux.com" || h === "stream.mux.com") { const v = id((seg[0] || "").replace(/\.m3u8$/, ""), /^[A-Za-z0-9]{20,80}$/); return v ? { kind: "embed", from: "Mux", src: "https://player.mux.com/" + v } : null; }
  return /\.(mp4|m4v|webm|mov)$/i.test(u.pathname) ? { kind: "file", from: "Video file", src: u.href } : null;
}

// ---- courses ----
const idOk = (v) => (/^[\w-]{4,40}$/.test(v || "") ? v : newId(6));
export const KINDS = ["course", "mini", "challenge"];
export function cleanCourse(b, old) {
  const bad = []; const link = (v, where) => { const r = safeUrl(v); if (r === null) { bad.push(where); return str(v, 1000); } return r; };
  const seen = new Set(); const uid = (v) => { let i = idOk(v); while (seen.has(i)) i = newId(6); seen.add(i); return i; };
  const c = {
    ...old, title: str(b.title, 120) || "Untitled course", blurb: str(b.blurb, 400), price: str(b.price, 30),
    kind: KINDS.includes(b.kind) ? b.kind : "course", live: b.live === true, archived: b.archived === true,
    cover: link(b.cover, "The cover picture link"), buyUrl: link(b.buyUrl, "The buy link"),
    sections: (Array.isArray(b.sections) ? b.sections : []).slice(0, 60).map((s) => ({
      id: uid(s.id), title: str(s.title, 120), lessons: (Array.isArray(s.lessons) ? s.lessons : []).slice(0, 200).map((l) => {
        const title = str(l.title, 160) || "Untitled lesson", v = link(l.video, `The video link in "${title}"`);
        if (v && !bad.some((x) => x.includes(`"${title}"`)) && !video(v)) bad.push(`The video link in "${title}"`);
        return { id: uid(l.id), title, video: v, text: String(l.text ?? "").slice(0, 60000), live: l.live === true, free: l.free === true, days: Math.min(365, Math.max(0, Math.floor(+l.days) || 0)),
          files: (Array.isArray(l.files) ? l.files : []).slice(0, 20).map((f) => ({ name: str(f.name, 100), url: link(f.url, `A file link in "${title}"`) })).filter((f) => f.name || f.url) };
      }),
    })),
  };
  return { course: c, bad: [...new Set(bad)] };
}
export const slugOf = (t) => str(t, 80).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "course";
export const allCourses = async () => (await db.getAll("course/")).map((x) => x.value).sort((a, b) => a.made - b.made);
export const bySlug = async (slug) => (await allCourses()).find((c) => c.slug === slug) || null;
export async function createCourse(b) {
  const taken = new Set((await allCourses()).map((c) => c.slug)), base = slugOf(b.title); let slug = base; for (let i = 2; taken.has(slug); i++) slug = base + "-" + i;
  const old = { id: newId(6), slug, made: Date.now(), v: 1, links: [] };
  const { course } = cleanCourse({ title: b.title, kind: b.kind, blurb: b.blurb, price: b.price, sections: Array.isArray(b.sections) && b.sections.length ? b.sections : [{ title: "Part one", lessons: [{ title: "Lesson one" }] }] }, old);
  await db.set("course/" + course.id, course); return course;
}

// ---- access ----
const ak = (email, course) => `access/${sha(email)}/${course}`;
// Access can have a last day. day is that date as the owner sees it, until is the second it's over where the owner is.
export const ended = (a) => !!a.until && now() >= a.until;
// The last day the owner asked for. {} is no time limit, null is a day that can't be right.
export function lastDay(b) {
  if (!b.until && !b.day) return {};
  const day = String(b.day), until = Math.floor(+b.until), off = until - Date.parse(day) / 1000 - DAY;
  return /^20\d\d-\d\d-\d\d$/.test(day) && until > now() && Math.abs(off) <= 15 * 3600 ? { until, day } : null;
}
export const accessOf = async (email) => (email ? Object.fromEntries((await db.getAll(`access/${sha(email)}/`)).filter((x) => !ended(x.value)).map((x) => [x.value.course, x.value])) : {});
export async function give(email, course, how, name = "", last = {}) {
  const k = "student/" + sha(email), s = await db.get(k);
  if (!s || (name && s.name !== name)) await db.set(k, { email, name: str(name, 80) || s?.name || "", since: s?.since || now(), seen: s?.seen || 0 });
  const had = await db.get(ak(email, course)), live = had && !ended(had);
  // Buying a course you only had for a while makes it yours for good. A refund puts the end date back.
  const bought = live && had.until && how.by === "sale";
  if (live && !bought) return false;
  await db.set(ak(email, course), { email, course, since: had?.since || now(), by: how.by, ref: how.ref || "", ...last, ...(bought ? { was: { by: had.by, ref: had.ref, until: had.until, day: had.day } } : {}) });
  return true;
}
export async function take(email, course, ref) {
  const a = await db.get(ak(email, course)); if (!a || (ref && a.ref !== ref)) return false;
  const { was, ...rest } = a;
  if (ref && was) { await db.set(ak(email, course), { ...rest, ...was }); return true; }
  if (!ref) await db.set("taken/" + ak(email, course), a); // what Undo brings back, end date and all
  await db.del(ak(email, course)); return true;
}
export async function untake(email, course) {
  const k = ak(email, course), a = await db.get("taken/" + k); if (!a) return false;
  if (!(await db.get(k))) await db.set(k, a);
  await db.del("taken/" + k); return true;
}
export async function setLast(email, course, last) {
  const a = await db.get(ak(email, course)); if (!a) return false;
  const { until, day, ...rest } = a; await db.set(ak(email, course), { ...rest, ...last }); return true;
}
export async function markSeen(email) { const k = "student/" + sha(email), s = await db.get(k); if (s) await db.set(k, { ...s, seen: now() }); }

// ---- what one person may see ----
export function lock(l, a) { if (l.free) return null; if (!a) return { why: "buy" }; const at = a.since + l.days * DAY; return l.days && at > now() ? { why: "later", at } : null; }
export const shown = (c) => c.sections.map((s) => ({ ...s, lessons: s.lessons.filter((l) => l.live) })).filter((s) => s.lessons.length);
const pk = (email, course) => `progress/${sha(email)}/${course}`;
export const progress = async (email, course) => (email && (await db.get(pk(email, course)))) || { done: {}, at: {}, last: "" };
export async function saveProgress(email, course, lesson, b) {
  const p = await progress(email, course);
  if (b.done === true) p.done[lesson] ||= now(); if (b.done === false) delete p.done[lesson];
  if (Number.isFinite(b.at)) p.at[lesson] = Math.max(0, Math.min(86400, Math.round(b.at)));
  p.last = lesson; p.when = now(); await db.set(pk(email, course), p); return p;
}
export function tally(c, p) { const ids = shown(c).flatMap((s) => s.lessons.map((l) => l.id)), done = ids.filter((i) => p.done[i]).length; return { done, of: ids.length, pct: ids.length ? Math.round((done / ids.length) * 100) : 0 }; }
