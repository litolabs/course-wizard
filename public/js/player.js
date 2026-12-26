// Listens to a YouTube, Vimeo, Bunny or Mux player, so those videos carry on where someone stopped too. Loom doesn't share its position.
export function startAt(video, at) {
  const u = new URL(video.src);
  if (video.from === "YouTube") { u.searchParams.set("enablejsapi", "1"); u.searchParams.set("origin", location.origin); u.searchParams.set("rel", "0"); if (at) u.searchParams.set("start", at); }
  if (video.from === "Bunny" && at) u.searchParams.set("t", at);
  if (video.from === "Mux" && at) u.searchParams.set("start-time", at);
  if (video.from === "Vimeo" && at) u.hash = `t=${at}s`;
  return u.href;
}
export function listen(frame, from, onTime, onPause) {
  const home = new URL(frame.src).origin, say = (m) => frame.contentWindow?.postMessage(from !== "Vimeo" ? JSON.stringify(m) : m, home);
  const pj = from === "Bunny" || from === "Mux"; let heard = false, dur = 0, tries = 0;
  const hello = () => { if (heard || ++tries > 60) return clearInterval(t);
    if (from === "YouTube") say({ event: "listening", id: 1, channel: "widget" });
    if (from === "Vimeo") for (const value of ["timeupdate", "pause"]) say({ method: "addEventListener", value });
    if (pj) for (const value of ["timeupdate", "pause"]) say({ context: "player.js", version: "0.0.11", method: "addEventListener", value, listener: "cw-" + value }); };
  const t = setInterval(hello, 500);
  const on = (e) => {
    if (e.source !== frame.contentWindow || e.origin !== home) return;
    let m = e.data; if (typeof m === "string") try { m = JSON.parse(m); } catch { return; } if (!m || typeof m !== "object") return;
    if (from === "YouTube" && m.info && typeof m.info === "object") { heard = true; if (m.info.duration) dur = m.info.duration; if (Number.isFinite(m.info.currentTime)) onTime(m.info.currentTime, dur); if (m.info.playerState === 2) onPause(); }
    if (from === "Vimeo" && m.method === "addEventListener") heard = true;
    if (from === "Vimeo" && m.event) { if (m.event === "timeupdate" || m.event === "playProgress") { heard = true; onTime(m.data?.seconds, m.data?.duration); } if (m.event === "pause") onPause(); }
    if (pj && m.context === "player.js") { if (m.event === "timeupdate") { heard = true; onTime(m.value?.seconds, m.value?.duration); } if (m.event === "pause") onPause(); }
  };
  addEventListener("message", on); return () => { clearInterval(t); removeEventListener("message", on); };
}
