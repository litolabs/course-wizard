// Everything the portal remembers. Netlify Blobs when online, plain files in the practice copy.
// The owner's courses live here too, so adding a lesson never needs a new deploy.
import { mkdir, readFile, writeFile, rename, unlink, readdir } from "node:fs/promises";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

let blobs;
async function remote() {
  if (!blobs) { const { getStore } = await import("@netlify/blobs"); blobs = getStore({ name: "portal", consistency: "strong" }); }
  return blobs;
}
const dir = () => process.env.PORTAL_DATA_DIR || "";
const file = (key) => join(dir(), encodeURIComponent(key) + ".json");

export async function get(key) {
  if (!dir()) return (await (await remote()).get(key, { type: "json" })) ?? null;
  try { return JSON.parse(await readFile(file(key), "utf8")); } catch (e) { if (e.code === "ENOENT") return null; throw e; }
}
export async function set(key, value) {
  if (!dir()) { await (await remote()).setJSON(key, value); return; }
  await mkdir(dir(), { recursive: true });
  const tmp = join(dir(), "." + randomBytes(6).toString("hex"));
  await writeFile(tmp, JSON.stringify(value)); await rename(tmp, file(key));
}
// Saves only when nothing is there yet. Returns the value that won.
export async function setOnce(key, value) {
  if (!dir()) { await (await remote()).setJSON(key, value, { onlyIfNew: true }); return get(key); }
  await mkdir(dir(), { recursive: true });
  try { await writeFile(file(key), JSON.stringify(value), { flag: "wx" }); } catch (e) { if (e.code !== "EEXIST") throw e; }
  return get(key);
}
export async function del(key) {
  if (!dir()) { await (await remote()).delete(key); return; }
  try { await unlink(file(key)); } catch (e) { if (e.code !== "ENOENT") throw e; }
}
export async function list(prefix) {
  if (!dir()) { const r = await (await remote()).list({ prefix }); return r.blobs.map((b) => b.key); }
  let names = []; try { names = await readdir(dir()); } catch {}
  return names.filter((n) => n.endsWith(".json")).map((n) => decodeURIComponent(n.slice(0, -5))).filter((k) => k.startsWith(prefix)).sort();
}
export const getAll = async (prefix) => Promise.all((await list(prefix)).map(async (key) => ({ key, value: await get(key) }))).then((r) => r.filter((x) => x.value));
