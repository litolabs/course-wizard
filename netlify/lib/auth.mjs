// Sign-in, adapted from Dan's own BYOB portal. Students use their email and a 6-digit code.
// The owner uses the password they chose when they put the portal online (ADMIN_PASSWORD).
import { createHmac, createHash, randomInt, randomBytes, timingSafeEqual } from "node:crypto";
import * as db from "./store.mjs";

export const now = () => Math.floor(Date.now() / 1000);
export const newId = (n = 12) => randomBytes(n).toString("base64url");
export const sha = (s) => createHash("sha256").update(s).digest("hex");
export const DAY = 86400;
export function cleanEmail(raw) {
  const e = String(raw || "").trim().toLowerCase();
  return e.length <= 200 && /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[a-z]{2,}$/.test(e) ? e : "";
}
// The signing secret makes itself on first use, so the owner has one less thing to set up.
let cached;
async function secret() {
  if (cached) return cached;
  cached = (await db.setOnce("private/secret", { s: randomBytes(48).toString("base64url") })).s;
  return cached;
}
const mac = async (s) => createHmac("sha256", await secret()).update(s).digest("base64url");
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };
async function sign(p) { const b = Buffer.from(JSON.stringify(p)).toString("base64url"); return b + "." + (await mac(b)); }
async function open(token, typ) {
  const [b, m] = String(token || "").split(".");
  if (!b || !m || !same(m, await mac(b))) return null;
  try { const p = JSON.parse(Buffer.from(b, "base64url").toString()); return p.typ === typ && p.exp > now() ? p : null; } catch { return null; }
}
const readCookie = (req, name) => (req.headers.get("cookie") || "").split(/;\s*/).find((c) => c.startsWith(name + "="))?.slice(name.length + 1) || "";
const cookie = (req, name, v, age) => `${name}=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${new URL(req.url).protocol === "https:" ? "; Secure" : ""}`;

export async function studentCookie(req, email) { return cookie(req, "cw_s", await sign({ typ: "s", email, exp: now() + 60 * DAY }), 60 * DAY); }
export async function student(req) { const p = await open(readCookie(req, "cw_s"), "s"); return p ? p.email : ""; }
export const studentOut = (req) => cookie(req, "cw_s", "", 0);

const passMark = async () => (await mac("pw:" + (process.env.ADMIN_PASSWORD || ""))).slice(0, 16);
export async function ownerCookie(req) { return cookie(req, "cw_o", await sign({ typ: "o", pw: await passMark(), exp: now() + 14 * DAY }), 14 * DAY); }
export async function isOwner(req) { if (!process.env.ADMIN_PASSWORD) return false; const p = await open(readCookie(req, "cw_o"), "o"); return !!p && p.pw === (await passMark()); }
export const ownerOut = (req) => cookie(req, "cw_o", "", 0);
export async function ownerLogin(password) {
  const right = process.env.ADMIN_PASSWORD || "";
  if (right.length < 8) return "no-password";
  const g = (await db.get("private/tries")) || { n: 0, until: 0 };
  if (g.until > now()) return "wait";
  if (!same(sha(String(password || "")), sha(right))) {
    const n = g.n + 1; await db.set("private/tries", n >= 5 ? { n: 0, until: now() + 900 } : { n, until: 0 });
    return n >= 5 ? "wait" : "wrong";
  }
  await db.del("private/tries"); return "ok";
}

// ---- codes ----
export async function startCode(email) {
  const k = "sends/" + sha(email), hour = Math.floor(now() / 3600), s = (await db.get(k)) || {};
  if (s.hour === hour && s.n >= 5) return { error: "too-many" };
  await db.set(k, { hour, n: s.hour === hour ? s.n + 1 : 1 });
  const id = newId(16), code = String(randomInt(0, 1000000)).padStart(6, "0");
  await db.set("code/" + id, { email, hash: await mac(id + ":" + code), exp: now() + 600, tries: 0 });
  return { id, code };
}
export async function checkCode(id, code) {
  if (!/^[\w-]{10,64}$/.test(String(id || ""))) return { error: "expired" };
  const k = "code/" + id, r = await db.get(k);
  if (!r || r.exp < now()) { if (r) await db.del(k); return { error: "expired" }; }
  if (!same(r.hash, await mac(id + ":" + String(code || "").replace(/\D/g, "")))) {
    if (++r.tries >= 5) { await db.del(k); return { error: "expired" }; }
    await db.set(k, r); return { error: "wrong-code" };
  }
  await db.del(k); return { email: r.email };
}
