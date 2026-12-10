// theCoderBot (browser version): camera, face-following eyes, QR check-in, and the school's server
// (pairing + student lookup). Voice chat with Gemini comes next.
import { CONFIG } from "./config.js";
import { drawFace, drawPairScreen, pairLayout } from "./eyes.js";
import { makeMeter } from "./meter.js";
import { isEndCommand } from "./commands.js";
import { startCamera, loadFaceDetector, findFace, FaceConfirm, makeQrScanner, makeQr, parseGuid } from "./vision.js?v=2";     // the ?v= makes browsers (Safari!) fetch the new file; bump it when vision.js changes
import { Server, NeedsPairing } from "./server.js";
import { formatClass, say, stopSpeaking } from "./speech.js";
import { makeInput } from "./chat.js";

const $ = (id) => document.getElementById(id);
const canvas = $("face"), ctx = canvas.getContext("2d"), video = $("cam");
const outline = $("outline"), octx = outline.getContext("2d");
const params = new URLSearchParams(location.search);
const debug = params.has("debug");
if (debug) $("debug").hidden = false;

const SERVER_URL = params.get("server") ?? CONFIG.SERVER_URL;
const server = SERVER_URL ? new Server(SERVER_URL) : null;     // no server address: camera and eyes only
const MESSAGE_SECONDS = 10;
const BUILD = "2026-11-22 mic-restart";                     // shown in the debug box, so you can tell which version is running

// What the bot is doing:
//   connecting  asking the server who we are        pairing   showing the setup QR for a manager
//   idle        nobody there                        greeting  a face is there, waiting for a QR code
//   thinking    looking a student up                shown     saying hello / an error for a few seconds
//   chat        talking with a student (mood: listening | thinking | speaking)
const bot = {
  state: server ? "connecting" : "idle",
  look: { x: 0, y: 0 },        // smoothed pupil direction
  target: null,                // where the pupils want to go, or null
  followCx: null,              // x (camera pixels) of the face we're following now, null if nobody
  lastFaceAt: -Infinity,
  msg: null, msgAt: 0,         // what `shown` says
  chat: null, mood: "listening", caption: "",   // the conversation in progress, and what the face is doing / showing
  paired: null,                // the last 'paired' poll from the server
  pair: null, qrUrl: null, qrMatrix: null,
  offline: false, busy: false,
  qr: null, faceBox: null,     // the last QR outline / face box, for the self-view
  faces: 0, detectMs: 0, qrInfo: "loading scanner...",
  heard: "", chatResult: "",   // for ?debug=1: what the microphone heard, and how the server answered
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
    drawPairScreen(ctx, W, H, { qr: bot.qrMatrix });
  } else {
    const hello = `Hi, I'm ${CONFIG.BOT_NAME}`;
    const text = bot.offline ? { title: "No connection", subtitle: "Check the internet", mood: "idle" } : {
      connecting: { title: hello, subtitle: "Connecting...", mood: "idle" },
      idle:       { title: hello, subtitle: "", mood: "idle" },          // the QR line is the HTML #qrHint, so it can have a ? button
      greeting:   { title: hello, subtitle: "", mood: "listening" },
      thinking:   { title: "One moment...", subtitle: "", mood: "thinking" },
      shown:      bot.msg,
      chat:       { title: bot.caption || (bot.chat ? `Hi ${bot.chat.name}!` : hello), subtitle: bot.mood === "listening" ? (input.usingMic ? "Listening..." : 'Type below, or type "bye" to finish') : "", mood: bot.mood },
    }[bot.state] || { title: hello, subtitle: "", mood: "idle" };
    const place = bot.paired ? bot.paired.location_name || bot.paired.location || "" : "";
    const hint = (bot.state === "idle" || bot.state === "greeting") && !bot.offline
      ? (bot.noCamera ? "Move your mouse and watch my eyes follow it" : "Step in front of the camera and move around: my eyes follow you") : "";
    const listening = bot.state === "chat" && bot.mood === "listening" && input.usingMic;
    if (listening) meter.sample(t);
    const levels = listening && meter.on ? meter.levels : null;
    if (listening && !bot.caption) {            // say what the bot is doing, and notice if the microphone hears nothing
      if (bot.listenSince == null) bot.listenSince = t;
      text.subtitle = t - bot.listenSince > 4 && meter.on && meter.quietFor(t) > 4 ? "I can't hear anything. Is your microphone on?" : 'Listening... (say "bye" to finish)';
    } else bot.listenSince = null;
    drawFace(ctx, W, H, { ...text, place, hint, levels, look: bot.target || bot.state !== "idle" ? bot.look : null, t });
  }
  drawOutline(t);

  if (bot.state !== "chat" && meter.on) meter.stop();                  // the microphone is only on during a chat
  const qh = $("qrHint");
  qh.hidden = !((bot.state === "idle" || bot.state === "greeting") && !bot.offline);
  if (!qh.hidden) qh.style.fontSize = `${Math.max(16, Math.min(W * 0.045, H * 0.06, 44) * 0.6)}px`;
  const pl = $("pairLink");
  pl.hidden = bot.state !== "pairing" || !bot.pair || !bot.qrMatrix;
  if (!pl.hidden) { const L = pairLayout(W, H); pl.style.top = `${L.linkTop}px`; pl.style.fontSize = `${L.text}px`; }
  $("typeform").hidden = !(bot.state === "chat" && !input.usingMic);           // the text box, when there is no microphone
  if (debug) $("debug").textContent =
    `build ${BUILD}  state ${bot.state}${bot.offline ? " (offline)" : ""}  ${bot.paired?.location_name || ""}\nheard: ${bot.heard}\nserver: ${bot.chatResult}\nfaces ${bot.faces}  detect ${bot.detectMs.toFixed(1)} ms\nqr ${bot.qrInfo}\nlook ${bot.look.x.toFixed(2)}, ${bot.look.y.toFixed(2)}\nserver ${SERVER_URL || "(none)"}`;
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
  let frames = 0, errors = 0, lastErr = "";
  for (;;) {
    await new Promise((r) => setTimeout(r, every));
    if (video.readyState < 2) { bot.qrInfo = "waiting for the camera picture"; continue; }
    let found = null;
    try { found = await scan(video); frames++; } catch (e) { errors++; lastErr = String(e.message || e).slice(0, 60); if (errors === 1) console.warn("QR scan:", e); }   // a bad frame; try the next
    bot.qrInfo = `${scan.kind?.() || "?"}, ${frames} looks, ${errors} errors${lastErr ? " (" + lastErr + ")" : ""}`;
    if (!found) continue;
    const t = performance.now() / 1000, guid = parseGuid(found.text);
    bot.qr = { points: found.points, color: guid ? "#00dc46" : "#ffc800", at: t };
    if (t - (seen.get(found.text) ?? -Infinity) > CONFIG.QR_REPEAT_SECONDS && await onQr(found.text, guid)) seen.set(found.text, t);
  }
}

// A student held up a card. Returns true if we acted on it (so it isn't repeated for a few seconds).
async function onQr(text, guid) {
  if (!server) { show({ title: "Got your QR code!", subtitle: text.slice(0, 60), mood: "speaking" }); return true; }
  if (bot.busy || bot.state === "pairing" || bot.state === "connecting") return false;     // a new card during a chat starts a new chat
  if (!guid) { show({ title: "Hmm, that's not a theCoderSchool card", subtitle: "Try your member QR code", mood: "idle" }); return true; }
  bot.busy = true; bot.state = "thinking";
  try {
    const s = await server.lookup(guid);
    if (!s) {   // the card may simply belong to a different location than the one this bot is set up for
      const place = bot.paired?.location_name || bot.paired?.location;
      return show({ title: "I don't know that card", subtitle: place ? `Maybe this student is from another location? I'm set up for ${place}.` : "Maybe this student is from another location? Ask a Code Coach to help", mood: "idle" }), true;
    }
    const next = s.nextClass ? `Your next class is ${formatClass(s.nextClass.name, s.nextClass.start_at, CONFIG.TIMEZONE)}.`
      : s.classesChecked ? "You don't have any classes booked right now." : "";
    const greeting = `Hi ${s.firstName}! ${next}`.trim();
    try { const r = await server.poll(); if (r.status === "paired") bot.paired = r; } catch { /* keep what we knew */ }   // the Google key may have been added since the last check-in
    if (CONFIG.CHAT && bot.paired?.has_key) startChat(s.firstName, next, greeting);
    else {                                                                                                 // no Google key set: greeting only
      const note = CONFIG.CHAT ? "I can't chat yet: no Google key is set." : "";
      show({ title: `Hi ${s.firstName}!`, subtitle: [next, note].filter(Boolean).join("\n"), mood: "speaking" }); say(greeting);
    }
  } catch (e) {
    if (e instanceof NeedsPairing) { bot.state = "connecting"; wake(); }           // the connection loop takes over
    else show({ title: e.message === "rate_limited" ? "Whoa, one at a time!" : "I can't look that up right now",
      subtitle: e.message === "rate_limited" ? "Try again in a minute" : "Ask a Code Coach to help", mood: "idle" });
  } finally { bot.busy = false; }
  return true;
}
// ---- chatting ---------------------------------------------------------------------------------------
const meter = makeMeter();
const input = makeInput({ form: $("typeform"), box: $("typebox"), forceTyping: CONFIG.TYPE_ONLY || params.has("type"), pauseSeconds: CONFIG.SPEECH_PAUSE_SECONDS, debug });
const timeZone = () => CONFIG.TIMEZONE || Intl.DateTimeFormat().resolvedOptions().timeZone;

// Facts about this location, from local_info.txt (lines starting with # are notes)
let localInfo = "";
fetch("local_info.txt").then((r) => (r.ok ? r.text() : "")).then((t) => {
  localInfo = t.split("\n").filter((l) => !l.trim().startsWith("#")).join("\n").trim().slice(0, 2000);
}).catch(() => {});

// a short pause after the bot stops talking, so the microphone never catches the end of its own voice
const quiet = () => new Promise((r) => setTimeout(r, 600));

function startChat(name, nextSentence, greeting) {
  input.cancel(); stopSpeaking();
  const chat = bot.chat = { name, nextSentence, history: [], lastHeard: performance.now() / 1000 };
  if (input.usingMic) meter.start();                                   // the level bars: asks for the microphone the first time
  (async () => {
    bot.state = "chat"; bot.mood = "speaking"; bot.caption = `Hi ${name}!`;
    await say(greeting);
    await quiet();
    chat.lastHeard = performance.now() / 1000;
    while (bot.chat === chat) {
      bot.state = "chat"; bot.mood = "listening"; bot.caption = "";
      if (!input.usingMic) $("typebox").focus();
      const said = await input.next(8000, (words) => { bot.caption = words; bot.heard = words; });   // show what is heard as they talk
      if (bot.chat !== chat) return;                                   // a new student took over
      if (!said) {
        if (performance.now() / 1000 - chat.lastHeard > CONFIG.CHAT_IDLE_SECONDS) break;
        continue;
      }
      if (isEndCommand(said)) {                                        // "bye", "log out", "turn off": back to the QR prompt
        bot.caption = `Bye, ${chat.name}!`; bot.mood = "speaking"; bot.heard = said; bot.chatResult = "ended by student";
        await say(`Okay, bye ${chat.name}!`);
        break;
      }
      bot.caption = said; bot.mood = "thinking"; bot.heard = said; bot.chatResult = "asking...";
      let reply, end = false;
      try {
        reply = await server.chat({ text: said, history: chat.history, name: chat.name, nextClass: chat.nextSentence,
          bot: CONFIG.BOT_NAME, tz: timeZone(), extra: localInfo });
        chat.history.push({ role: "user", text: said }, { role: "model", text: reply });
        bot.chatResult = `ok: "${reply.slice(0, 50)}"`;
      } catch (e) { bot.chatResult = `error: ${e.message}`; ({ line: reply, end } = problemLine(e)); }
      console.log("[chat] heard:", said, "->", bot.chatResult);
      if (bot.chat !== chat) return;
      bot.mood = "speaking"; bot.caption = reply;
      await say(reply);
      await quiet();
      chat.lastHeard = performance.now() / 1000;                       // the student's quiet time starts when the bot stops
      if (end) break;
    }
    if (bot.chat === chat) { bot.chat = null; input.cancel(); bot.caption = ""; bot.state = calm(); }
  })();
}

// What the bot says when it can't answer, and whether the chat is over
function problemLine(e) {
  if (e instanceof NeedsPairing) { bot.state = "connecting"; bot.chat = null; wake(); return { line: "I need to be set up again.", end: true }; }
  switch (e.message) {
    case "key_problem": case "quota": case "no_key": return { line: "I can't chat right now. Ask a Code Coach!", end: true };
    case "rate_limited": return { line: "Whoa, slow down a little!", end: false };
    case "network": return { line: "I can't reach the internet right now.", end: false };
    default: return { line: "Hmm, I'm not sure. Ask a Code Coach!", end: false };
  }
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

// ---- settings: where this bot is set up, and a way to set it up again -------------------------------
const dlg = $("settings");
function openSettings() {
  const p = bot.paired || {}, where = p.location_name || p.location;
  const when = p.paired_on ? new Date(p.paired_on).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "";
  $("setStatus").textContent = !server ? "Running without a school server (camera and eyes only)."
    : where ? `${p.bot_name ? p.bot_name + ": s" : "S"}et up${p.staff ? " by " + p.staff : ""}${when ? " on " + when : ""} for ${where}.`
    : "Not set up yet.";
  const loc = p.location;
  $("setManage").href = server ? `${SERVER_URL.replace(/\/+$/, "")}/setup.php${loc ? "?loc=" + encodeURIComponent(loc) : ""}` : "#";
  $("setManage").hidden = !server;
  dlg.showModal();
}
$("startSettings").addEventListener("click", openSettings);
$("gear").addEventListener("click", openSettings);          // the same dialog, reachable after the bot has started
// The start page says plainly whether this bot is set up, and the big button matches:
//   not set up -> "Set up Bot" (shows the setup code on screen for a manager to scan), no settings link
//   set up     -> "Start the bot", and the settings link
function renderStart(state, where = "") {
  const status = $("startStatus"), note = $("startNote");
  status.classList.toggle("todo", state === "unpaired");
  $("startInfo").hidden = state === "unpaired";             // what the bot does: shown once it is set up (or when there is no server)
  if (state === "unpaired") {
    status.textContent = "This bot isn't set up yet.";
    note.textContent = "Each browser needs a one-time setup. Click Set up Bot. A setup code will appear: a manager scans it with a phone to connect this bot to your location. Be sure the manager logs into the physical location of this bot.";
    $("go").textContent = "Set up Bot"; $("startSettings").hidden = true;
  } else if (state === "paired") {
    const nm = bot.paired?.bot_name;                        // same name the Settings dialog shows, so the two can be matched
    status.textContent = `${nm ? nm + ": s" : "S"}et up for ${where}`;
    note.textContent = "Your browser may ask to use the camera, and the microphone when someone chats.";
    $("go").textContent = "Start the bot"; $("startSettings").hidden = false;
  } else {                                                  // no school server, or couldn't check yet
    status.textContent = "";
    note.textContent = "Your browser may ask to use the camera, and the microphone when someone chats.";
    $("go").textContent = "Start the bot"; $("startSettings").hidden = true;
  }
}
// (a page view never registers a bot: a computer that has never registered is simply not set up)
// The server answer takes a moment, so show what we saw last time straight away and correct it when the answer arrives.
const LAST = "thecoderbot.last";
const rememberPaired = (r) => { try { localStorage.setItem(LAST, JSON.stringify({ location: r.location, location_name: r.location_name, staff: r.staff, bot_name: r.bot_name, paired_on: r.paired_on, has_key: r.has_key })); } catch { /* private window */ } };
const forgetPaired = () => { try { localStorage.removeItem(LAST); } catch { /* ignore */ } };
if (server && !server.dev.id) renderStart("unpaired");
else if (server) {
  try { const last = JSON.parse(localStorage.getItem(LAST)); if (last?.location) { bot.paired = last; renderStart("paired", last.location_name || last.location); } } catch { /* nothing remembered */ }
  server.poll().then((r) => {
    if (r.status === "paired") { bot.paired = r; rememberPaired(r); renderStart("paired", r.location_name || r.location); }
    else { forgetPaired(); bot.paired = null; renderStart("unpaired"); }
  }).catch((e) => {
    if (e instanceof NeedsPairing) { forgetPaired(); bot.paired = null; renderStart("unpaired"); }   // the server no longer knows this bot
    else if (!bot.paired) renderStart("unknown");                                                   // couldn't reach it: keep what we showed
  });
} else renderStart("unknown");
$("setClose").addEventListener("click", () => dlg.close());
$("qrHelp").addEventListener("click", () => $("qrInfo").showModal());
$("qrClose").addEventListener("click", () => $("qrInfo").close());
// every popup: the X closes it, and so does a click on the dimmed area outside it
for (const d of document.querySelectorAll("dialog")) {
  d.querySelector(".xclose")?.addEventListener("click", () => d.close());
  d.addEventListener("click", (e) => {
    if (e.target !== d) return;                                    // a click on something inside (or a keyboard "click" on a button)
    const r = d.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
  });
}
$("howMore").addEventListener("click", () => { const d = $("howInfo"); d.showModal(); d.scrollTop = 0; });
$("howClose").addEventListener("click", () => $("howInfo").close());
$("forkMore").addEventListener("click", () => { const d = $("forkInfo"); d.showModal(); d.scrollTop = 0; });
$("forkClose").addEventListener("click", () => $("forkInfo").close());
// ---- start ----------------------------------------------------------------------------------------
// The browser only lets a page use the camera (and speak) after a click.
$("go").addEventListener("click", async () => {
  const err = $("startError"); err.textContent = ""; $("go").disabled = true;
  frame();
  if (server) connectionLoop();
  try {
    await startCamera(video);
    $("pip").hidden = false; $("start").hidden = true; $("gear").hidden = false;
  } catch (e) {
    // No camera (or you said no): the eyes still work, and follow the mouse so you can try the face.
    bot.noCamera = true;
    err.textContent = `${e.message || e}. Starting without the camera; the eyes will follow your mouse.`;
    addEventListener("mousemove", (m) => {
      bot.target = { x: (m.clientX / innerWidth - 0.5) * 2, y: (m.clientY / innerHeight - 0.5) * 2 };
      bot.lastFaceAt = performance.now() / 1000; bot.followCx = m.clientX;
      if (bot.state === "idle") bot.state = "greeting";
    });
    setTimeout(() => { $("start").hidden = true; $("gear").hidden = false; }, 2500);
    return;
  }
  // The two load separately, so a slow or failed face detector never stops QR cards from being read.
  makeQrScanner().then(qrLoop, (e) => { console.error("QR scanner failed to load:", e); bot.qrInfo = "DIDN'T LOAD: " + String(e.message || e).slice(0, 70); });
  loadFaceDetector().then(detectLoop, (e) => { console.error("Face detector failed to load:", e); $("debug").hidden = false; $("debug").textContent = "face detector didn't load (offline?)"; });
});
