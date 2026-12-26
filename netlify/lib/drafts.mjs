// Lessons the Course Wizard has made with the owner. This site fetches them from one fixed address, shows them, and adds them only when the owner says so.
import * as db from "./store.mjs";
import { cleanCourse, createCourse, allCourses, safeUrl, video } from "./courses.mjs";

const HOME = () => process.env.WIZARDS_URL || "https://wizards.dannybunny.co", fail = (code) => Object.assign(new Error(code), { code });
export const okDraft = (id) => /^[A-Za-z0-9_-]{24,40}$/.test(id || "");
export async function fetchDraft(id) {
  if (!okDraft(id)) throw fail("draft-gone");
  let r, d; try { r = await fetch(`${HOME()}/course-draft/${id}`, { signal: AbortSignal.timeout(8000), redirect: "error" }); } catch { throw fail("draft-away"); }
  if (r.status === 404) throw fail("draft-gone"); if (!r.ok) throw fail("draft-away");
  try { const t = await r.text(); if (t.length > 2e6) throw 0; d = JSON.parse(t); } catch { throw fail("draft-away"); }
  const left = [];
  const sections = (Array.isArray(d.parts) ? d.parts : []).map((p) => ({ title: p.name, lessons: (Array.isArray(p.lessons) ? p.lessons : []).map((l) => {
    const plays = l.video && video(l.video); if (l.video && !plays) left.push({ lesson: String(l.name), link: String(l.video) });
    const files = (Array.isArray(l.files) ? l.files : []).filter((f) => { const ok = !!safeUrl(f.url); if (!ok) left.push({ lesson: String(l.name), link: String(f.url) }); return ok; });
    return { id: l.id, title: l.name, video: plays ? l.video : "", text: l.words, free: l.free, days: l.days, files, live: false };
  }) }));
  const { course } = cleanCourse({ title: d.title, kind: d.kind, blurb: d.about, price: d.price, sections }, {});
  const have = (await allCourses()).map((c) => { const ids = new Set(c.sections.flatMap((s) => s.lessons.map((l) => l.id))); return { id: c.id, ids: course.sections.flatMap((s) => s.lessons.map((l) => l.id)).filter((x) => ids.has(x)) }; }).filter((x) => x.ids.length);
  return { course, left, have, when: d.updated };
}
// `seen` is the version the owner looked at. If Claude has changed it since, they look again first.
export async function addDraft(id, to, seen) {
  const { course: d, when } = await fetchDraft(id); if (when !== seen) throw fail("draft-changed");
  if (to === "new") { if (d.kind === "challenge") d.sections.flatMap((s) => s.lessons).forEach((l, i) => (l.days = i)); const c = await createCourse(d); return { id: c.id, added: c.sections.flatMap((s) => s.lessons).length }; }
  const old = await db.get("course/" + to); if (!old) throw fail("not-found");
  const next = structuredClone(old), has = new Set(next.sections.flatMap((s) => s.lessons.map((l) => l.id))); let day = Math.max(-1, ...next.sections.flatMap((s) => s.lessons.map((l) => l.days))), added = 0;
  for (const s of d.sections) {
    const fresh = s.lessons.filter((l) => !has.has(l.id)); if (!fresh.length) continue;
    if (next.kind === "challenge") fresh.forEach((l) => (l.days = Math.min(365, ++day)));
    const home = next.sections.find((x) => x.title.trim().toLowerCase() === s.title.trim().toLowerCase()); if (home) home.lessons.push(...fresh); else next.sections.push({ ...s, lessons: fresh }); added += fresh.length;
  }
  if (next.sections.length > 60 || next.sections.some((s) => s.lessons.length > 200)) throw fail("draft-full");
  if (added) { const { course } = cleanCourse(next, old); course.v = old.v + 1; await db.set("course/" + old.id, course); }
  return { id: old.id, added };
}
