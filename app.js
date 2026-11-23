// theCoderBot (browser version): camera, face-following eyes, QR check-in, and the school's server
// (pairing + student lookup). Voice chat with Gemini comes next.
import { CONFIG } from "./config.js";
import { drawFace, drawPairScreen } from "./eyes.js";
import { startCamera, loadFaceDetector, findFace, FaceConfirm, makeQrScanner, makeQr, parseGuid } from "./vision.js";
import { Server, ServerError, NeedsPairing } from "./server.js";
import { formatClass, say } from "./speech.js";

const $ = (id) => document.getElementById(id);
const canvas = $("face"), ctx = canvas.getContext("2d"), video = $("cam");
const outline = $("outline"), octx = outline.getContext("2d");
const params = new URLSearchParams(location.search);
const debug = params.has("debug");
if (debug) $("debug").hidden = false;

const SERVER_URL = params.get("server") ?? CONFIG.SERVER_URL;
const server = SERVER_URL ? new Server(SERVER_URL) : null;     // no server address: camera and eyes only
const MESSAGE_SECONDS = 10;

// What the bot is doing:
//   connecting  asking the server who we are        pairing   showing the setup QR for a manager
//   idle        nobody there                        greeting  a face is there, waiting for a QR code
//   thinking    looking a student up                shown     saying hello / an error for a few seconds
const bot = {
  state: server ? "connecting" : "idle",
  look: { x: 0, y: 0 },        // smoothed pupil direction
  target: null,                // where the pupils want to go, or null
  followCx: null,              // x (camera pixels) of the face we're following now, null if nobody
  lastFaceAt: -Infinity,
  msg: null, msgAt: 0,         // what `shown` says
  paired: null,                // the last 'paired' poll from the server
  pair: null, qrUrl: null, qrMatrix: null,
  offline: false, busy: false,
  qr: null, faceBox: null,     // the last QR outline / face box, for the self-view
  faces: 0, detectMs: 0,
};
window.theCoderBot = bot;      // handy for debugging in the browser console

function resize() {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(innerWidth * dpr); canvas.height = Math.round(innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
addEventListener("resize", resize); resize();

const show = (msg) => { bot.msg = msg; bot.msgAt = performance.now() / 1000; bot.state = "shown"; };
const calm = () => (bot.followCx == null ? "idle" : "greeting");

// ---- the picture, every frame -------------------------------------------------------------------
let last = performance.now() / 1000;
function frame() {
  const t = performance.now() / 1000, dt = Math.min(0.1, t - last); last = t;

  if (bot.state === "shown" && t - bot.msgAt > MESSAGE_SECONDS) bot.state = calm();
  if (bot.followCx != null && t - bot.lastFaceAt > CONFIG.LOST_FACE_SECONDS) {   // they walked away
    bot.followCx = null; bot.target = null; faceConfirm.reset();
    if (bot.state === "greeting") bot.state = "idle";
  }
  // ease the pupils toward the target (or back to the middle)
  const goal = bot.target || { x: 0, y: 0 }, k = 1 - Math.exp(-dt * 9);
  bot.look.x += (goal.x - bot.look.x) * k; bot.look.y += (goal.y - bot.look.y) * k;

  const W = innerWidth, H = innerHeight;
  if (bot.state === "pairing") {
    drawPairScreen(ctx, W, H, { qr: bot.qrMatrix, code: bot.pair?.code || "" });
  } else {
    const hello = `Hi! I'm ${CONFIG.BOT_NAME}`, qrHint = "Hold your QR code up to the camera";
    const text = bot.offline ? { title: "No connection", subtitle: "Check the internet", mood: "idle" } : {
      connecting: { title: hello, subtitle: "Connecting...", mood: "idle" },
      idle:       { title: hello, subtitle: qrHint, mood: "idle" },
      greeting:   { title: hello, subtitle: qrHint, mood: "listening" },
      thinking:   { title: "One moment...", subtitle: "", mood: "thinking" },
      shown:      bot.msg,
    }[bot.state] || { title: hello, subtitle: "", mood: "idle" };
    drawFace(ctx, W, H, { ...text, look: bot.target || bot.state !== "idle" ? bot.look : null, t });
  }
  drawOutline(t);

  $("pairLink").hidden = bot.state !== "pairing" || !bot.pair;
  if (debug) $("debug").textContent =
    `state ${bot.state}${bot.offline ? " (offline)" : ""}  ${bot.paired?.location_name || ""}\nfaces ${bot.faces}  detect ${bot.detectMs.toFixed(1)} ms\nlook ${bot.look.x.toFixed(2)}, ${bot.look.y.toFixed(2)}\nserver ${SERVER_URL || "(none)"}`;
  requestAnimationFrame(frame);
}

// QR outline (green = a member card we can look up, yellow = some other QR code) and, in debug, the face box,
// drawn over the self-view. The picture is mirrored, so x is flipped.
function drawOutline(t) {
  const dpr = window.devicePixelRatio || 1, dw = outline.clientWidth, dh = outline.clientHeight;
  if (!dw || !video.videoWidth) return;
  if (outline.width !== Math.round(dw * dpr)) { outline.width = Math.round(dw * dpr); outline.height = Math.round(dh * dpr); }
  octx.setTransform(dpr, 0, 0, dpr, 0, 0);
  octx.clearRect(0, 0, dw, dh);
  const s = Math.max(dw / video.videoWidth, dh / video.videoHeight);          // object-fit: cover
  const ox = (dw - video.videoWidth * s) / 2, oy = (dh - video.videoHeight * s) / 2;
  const map = (p) => [dw - (p.x * s + ox), p.y * s + oy];
  octx.lineWidth = 4; octx.lineJoin = "round";
  if (bot.qr && t - bot.qr.at < 0.6) {
    octx.strokeStyle = bot.qr.color; octx.beginPath();
    bot.qr.points.map(map).forEach(([x, y], i) => (i ? octx.lineTo(x, y) : octx.moveTo(x, y)));
    octx.closePath(); octx.stroke();
  }
  if (debug && bot.faceBox && t - bot.faceBox.at < 0.5) {
    const b = bot.faceBox, [x1, y1] = map({ x: b.x, y: b.y }), [x2, y2] = map({ x: b.x + b.w, y: b.y + b.h });
    octx.lineWidth = 3; octx.strokeStyle = "#50c8ff"; octx.strokeRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
  }
}

// ---- faces ---------------------------------------------------------------------------------------
const faceConfirm = new FaceConfirm({ fresh: CONFIG.FACE_FRESH, jump: CONFIG.FACE_JUMP });

function onFace(box) {
  const t = performance.now() / 1000, W = video.videoWidth, H = video.videoHeight;
  if (!box || box.w < CONFIG.FACE_MIN_WIDTH * W) { bot.faces = 0; return; }
  bot.faces = 1; bot.faceBox = { ...box, at: t };
  const ok = faceConfirm.check(box, W, t, bot.followCx);
  if (!ok) return;                                   // not sure yet: a poster or shadow won't fool us
  bot.followCx = ok.x + ok.w / 2; bot.lastFaceAt = t;
  // The self-view is mirrored, so the bot looks toward where you appear on screen.
  bot.target = { x: ((1 - bot.followCx / W) - 0.5) * 2, y: ((ok.y + ok.h / 2) / H - 0.5) * 2 };
  if (bot.state === "idle") bot.state = "greeting";
}

async function detectLoop(detector) {
  const every = 1000 / CONFIG.DETECT_FPS;
  let lastTime = -1;
  for (;;) {
    await new Promise((r) => setTimeout(r, every));
    if (video.readyState < 2 || video.currentTime === lastTime) continue;   // no new picture yet
    lastTime = video.currentTime;
    const t0 = performance.now();
    try { onFace(findFace(detector, video, t0)); } catch (e) { console.warn("face detect:", e); }
    bot.detectMs = performance.now() - t0;
  }
}

// ---- QR codes -------------------------------------------------------------------------------------
async function qrLoop(scan) {
  const every = 1000 / CONFIG.QR_SCAN_FPS, seen = new Map();
  for (;;) {
    await new Promise((r) => setTimeout(r, every));
    if (video.readyState < 2) continue;
    let found = null;
    try { found = await scan(video); } catch { /* a bad frame; try the next */ }
    if (!found) continue;
    const t = performance.now() / 1000, guid = parseGuid(found.text);
    bot.qr = { points: found.points, color: guid ? "#00dc46" : "#ffc800", at: t };
    if (t - (seen.get(found.text) ?? -Infinity) > CONFIG.QR_REPEAT_SECONDS && await onQr(found.text, guid)) seen.set(found.text, t);
  }
}

// A student held up a card. Returns true if we acted on it (so it isn't repeated for a few seconds).
async function onQr(text, guid) {
  if (!server) { show({ title: "Got your QR code!", subtitle: text.slice(0, 60), mood: "speaking" }); return true; }
  if (bot.busy || bot.state === "pairing" || bot.state === "connecting") return false;
  if (!guid) { show({ title: "Hmm, that's not a Coder School card", subtitle: "Try your member QR code", mood: "idle" }); return true; }
  bot.busy = true; bot.state = "thinking";
  try {
    const s = await server.lookup(guid);
    if (!s) return show({ title: "I don't know that card", subtitle: "Ask a Code Coach to help", mood: "idle" }), true;
    const next = s.nextClass ? `Your next class is ${formatClass(s.nextClass.name, s.nextClass.start_at, CONFIG.TIMEZONE)}.`
      : s.classesChecked ? "You don't have any classes booked right now." : "";
    show({ title: `Hi ${s.firstName}!`, subtitle: next, mood: "speaking" });
    say(`Hi ${s.firstName}! ${next}`);
  } catch (e) {
    if (e instanceof NeedsPairing) { bot.state = "connecting"; wake(); }           // the connection loop takes over
    else show({ title: e.message === "rate_limited" ? "Whoa, one at a time!" : "I can't look that up right now",
      subtitle: e.message === "rate_limited" ? "Try again in a minute" : "Ask a Code Coach to help", mood: "idle" });
  } finally { bot.busy = false; }
  return true;
}
bot.scanText = (text) => onQr(text, parseGuid(text));     // for trying it without a camera: theCoderBot.scanText("<uuid>")

// ---- the school's server: register, wait for a manager to pair us, keep checking ------------------
let wake = () => {};
const sleep = (ms) => new Promise((r) => { const id = setTimeout(r, ms); wake = () => { clearTimeout(id); r(); }; });

async function connectionLoop() {
  const link = $("pairLink");
  for (;;) {
    try {
      await server.ensureRegistered();
      const r = await server.poll();
      bot.offline = false;
      if (r.status === "paired") {
        bot.paired = r; bot.pair = null;
        if (bot.state === "connecting" || bot.state === "pairing") bot.state = calm();
        await sleep(15000); continue;
      }
      if (r.status === "revoked") { server.clear(); bot.paired = null; continue; }   // start over with a fresh registration
      bot.paired = null;                                                             // unpaired / needs_reauth
      bot.pair = { url: r.pair_url, code: r.pair_code };
      if (bot.state !== "shown" && bot.state !== "thinking") bot.state = "pairing";
      link.href = r.pair_url;
      if (bot.qrUrl !== r.pair_url) { bot.qrUrl = r.pair_url; makeQr(r.pair_url).then((m) => { bot.qrMatrix = m; }, (e) => console.error("QR:", e)); }
      await sleep(3000);
    } catch (e) {
      if (e instanceof NeedsPairing) continue;                                       // state was cleared: register again
      console.warn("server:", e.message);
      bot.offline = true; await sleep(5000);
    }
  }
}

// ---- start ----------------------------------------------------------------------------------------
// The browser only lets a page use the camera (and speak) after a click.
$("go").addEventListener("click", async () => {
  const err = $("startError"); err.textContent = ""; $("go").disabled = true;
  frame();
  if (server) connectionLoop();
  try {
    await startCamera(video);
    $("pip").hidden = false; $("start").hidden = true;
  } catch (e) {
    // No camera (or you said no): the eyes still work, and follow the mouse so you can try the face.
    err.textContent = `${e.message || e}. Starting without the camera; the eyes will follow your mouse.`;
    addEventListener("mousemove", (m) => {
      bot.target = { x: (m.clientX / innerWidth - 0.5) * 2, y: (m.clientY / innerHeight - 0.5) * 2 };
      bot.lastFaceAt = performance.now() / 1000; bot.followCx = m.clientX;
      if (bot.state === "idle") bot.state = "greeting";
    });
    setTimeout(() => { $("start").hidden = true; }, 2500);
    return;
  }
  try { detectLoop(await loadFaceDetector()); }
  catch (e) { console.error("Face detector failed to load:", e); $("debug").hidden = false; $("debug").textContent = "face detector didn't load (offline?)"; }
  try { qrLoop(await makeQrScanner()); }
  catch (e) { console.error("QR scanner failed to load:", e); }
});
