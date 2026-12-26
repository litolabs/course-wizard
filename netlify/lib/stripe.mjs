// Sales. Stripe tells the portal about each payment, signed with the owner's STRIPE_WEBHOOK_SECRET.
// The first sale from a new payment link waits in Sales until the owner says which course it's for. After that it's automatic.
import { createHmac, timingSafeEqual } from "node:crypto";
import * as db from "./store.mjs";
import { now, cleanEmail } from "./auth.mjs";
import { allCourses, give, take, settings } from "./courses.mjs";
import { send } from "./mail.mjs";

export const stripeReady = () => !globalThis.__practiceOff?.stripe && !!process.env.STRIPE_WEBHOOK_SECRET;
export function signed(raw, header, secret = process.env.STRIPE_WEBHOOK_SECRET) {
  if (!secret) return false;
  const parts = String(header || "").split(",").map((p) => p.split("=")), t = parts.find((p) => p[0] === "t")?.[1];
  if (!t || Math.abs(now() - +t) > 300) return false;
  const want = Buffer.from(createHmac("sha256", secret).update(t + "." + raw).digest("hex"));
  return parts.some(([k, v]) => k === "v1" && v?.length === want.length && timingSafeEqual(Buffer.from(v), want));
}
async function open(sale, course, origin) {
  await give(sale.email, course.id, { by: "sale", ref: sale.id }, sale.name);
  await db.set("sale/" + sale.id, { ...sale, course: course.id, state: "open" });
  try { const s = await settings(); await send(sale.email, `${course.title} is ready for you`, `Hello${sale.name ? " " + sale.name.split(" ")[0] : ""},\n\nThank you for joining ${course.title}.\n\nOpen it here ${origin}/c/${course.slug}\n\nSign in with this email address and we'll send you a code.\n\n${s.name}`); } catch (e) { console.error("welcome email", e.message); }
}
export async function event(ev, origin) {
  const o = ev?.data?.object || {};
  if (ev.type === "checkout.session.completed" || ev.type === "checkout.session.async_payment_succeeded") {
    if (!["paid", "no_payment_required"].includes(o.payment_status)) return "waiting";
    const had = await db.get("sale/" + o.id); if (had && had.state !== "match") return "already";
    const email = cleanEmail(o.customer_details?.email || o.customer_email); if (!email) return "no-email";
    const sale = { id: o.id, email, name: o.customer_details?.name || "", link: typeof o.payment_link === "string" ? o.payment_link : "", pay: typeof o.payment_intent === "string" ? o.payment_intent : "", amount: o.amount_total || 0, currency: o.currency || "", at: now(), state: "match" };
    const course = sale.link && (await allCourses()).find((c) => (c.links || []).includes(sale.link));
    if (!course) { await db.set("sale/" + sale.id, sale); return "match"; }
    await open(sale, course, origin); return "open";
  }
  if (ev.type === "charge.refunded" && o.refunded === true && o.payment_intent) {
    for (const { value: s } of await db.getAll("sale/")) if (s.pay === o.payment_intent) { if (s.course) await take(s.email, s.course, s.id); await db.set("sale/" + s.id, { ...s, state: "refunded" }); return "refunded"; }
  }
  return "ignored";
}
export async function match(id, courseId, origin) {
  const sale = await db.get("sale/" + id), course = await db.get("course/" + courseId);
  if (!sale || !course || sale.state !== "match") return false;
  if (sale.link) {
    for (const c of await allCourses()) if (c.id !== courseId && (c.links || []).includes(sale.link)) return false;
    await db.set("course/" + courseId, { ...course, links: [...new Set([...(course.links || []), sale.link])] });
  }
  const twins = (await db.getAll("sale/")).map((x) => x.value).filter((s) => s.state === "match" && (s.id === id || (sale.link && s.link === sale.link)));
  for (const s of twins) await open(s, course, origin);
  return twins.length;
}
