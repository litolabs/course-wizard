// Emails go through the owner's own Resend account. The practice copy catches them instead.
export const mailReady = () => globalThis.__practiceMail ? !globalThis.__practiceOff?.mail : !!(process.env.RESEND_KEY && process.env.MAIL_FROM);
const post = async (path, body) => { const r = await fetch("https://api.resend.com/" + path, { method: "POST", headers: { Authorization: "Bearer " + process.env.RESEND_KEY, "Content-Type": "application/json" }, body: JSON.stringify(body) }); if (!r.ok) throw new Error("mail " + r.status); };
const shape = (m) => ({ from: process.env.MAIL_FROM, to: [m.to], subject: m.subject, text: m.text });
export async function send(to, subject, text) {
  if (globalThis.__practiceMail) return globalThis.__practiceMail({ to, subject, text });
  if (!mailReady()) throw new Error("mail-not-set-up");
  await post("emails", shape({ to, subject, text }));
}
// Many at once, a hundred to a request. Returns the addresses that didn't get theirs, so the owner can be told.
export async function sendMany(list) {
  if (!mailReady()) return list.map((m) => m.to);
  const missed = [];
  for (let i = 0; i < list.length; i += 100) {
    const some = list.slice(i, i + 100);
    try { if (globalThis.__practiceMail) for (const m of some) await globalThis.__practiceMail(m); else await post("emails/batch", some.map(shape)); } catch (e) { console.error("gift email", e.message); missed.push(...some.map((m) => m.to)); }
  }
  return missed;
}
