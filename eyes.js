// The bot's cartoon face, drawn on a canvas. Ported from render_eyes() in thecoderbot-pi (preview.py).
const BG = "#0a1432", WHITE = "#f5faff", PUPIL = "#141e46", NOSE = "#ff965a", ACCENT = "#a0dcff";

// How closed the eyelids are at time t (0 = open, 1 = shut): a quick blink every ~4 s, and a second one
// soon after now and then so it doesn't look mechanical.
export function blinkAmount(t) {
  for (const [period, offset] of [[4.3, 0.0], [11.0, 0.35]]) {
    const phase = (t + offset) % period;
    if (phase < 0.16) return 1 - Math.abs(phase - 0.08) / 0.08;
  }
  return 0;
}

/**
 * mood: "listening" | "thinking" | "speaking" | "idle"
 * look: {x, y} each -1..1, where the pupils point (null = drift on their own)
 * t: clock in seconds
 * place: the location this bot is signed in to (shown under the title), or ""
 * hint: small line under the title (e.g. how to make the eyes move), or ""
 * levels: recent microphone loudness, 0..1 each, drawn as bars under the eyes while listening (or null)
 */
export function drawFace(ctx, w, h, { title = "", subtitle = "", mood = "idle", look = null, t = 0, place = "", hint = "", levels = null } = {}) {
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, w, h);

  const r = Math.min(w * 0.14, h * 0.22);          // eye radius
  const cy = h * 0.57;

  // title at the top: as many lines as fit above the eyes, shrinking the text for a long answer
  const base = Math.max(18, Math.min(w * 0.045, h * 0.06, 44));
  const room = (cy - r) - 28;                        // height available above the eyes
  let fs = base, lines = [], pf = 0;
  for (; ; fs -= 2) {
    ctx.font = `600 ${fs}px system-ui, sans-serif`;
    lines = wrap(ctx, title, w - 48);
    pf = place || hint ? Math.max(12, fs * 0.45) : 0;
    if (lines.length * fs * 1.25 + (place ? pf * 1.6 : 0) + (hint ? pf * 1.6 : 0) <= room || fs <= 14) break;
  }
  const fit = Math.max(1, Math.floor((room - (place ? pf * 1.6 : 0) - (hint ? pf * 1.6 : 0)) / (fs * 1.25)));
  if (lines.length > fit) {                          // still too long at the smallest size: cut it with an ellipsis
    lines = lines.slice(0, fit);
    let last = lines[fit - 1];
    while (last.length > 1 && ctx.measureText(last + "...").width > w - 48) last = last.slice(0, -1);
    lines[fit - 1] = last.replace(/\s+$/, "") + "...";
  }
  ctx.fillStyle = WHITE; ctx.textAlign = "center"; ctx.textBaseline = "top";
  lines.forEach((line, i) => ctx.fillText(line, w / 2, 20 + i * fs * 1.25));
  if (place) {                                       // which location this bot is signed in to, under the title
    ctx.font = `500 ${pf}px system-ui, sans-serif`;
    ctx.fillStyle = ACCENT;
    ctx.fillText(`Location: ${place}`, w / 2, 20 + Math.max(1, lines.length) * fs * 1.25 + 2, w - 32);
  }
  if (hint) {                                        // small hint, under the title (and the location line)
    ctx.font = `400 ${pf}px system-ui, sans-serif`;
    ctx.fillStyle = ACCENT;
    ctx.fillText(hint, w / 2, 20 + Math.max(1, lines.length) * fs * 1.25 + 2 + (place ? pf * 1.6 : 0), w - 32);
  }

  const xs = [w / 2 - r * 1.5, w / 2 + r * 1.5];
  const lid = blinkAmount(t);
  const squint = mood === "speaking" ? 0.18 : 0;
  const ry = Math.max(2, r * (1 - Math.max(lid, squint)));

  // where the pupils look
  let px, py;
  if (look) {
    px = look.x * r * 0.45; py = look.y * r * 0.3;
  } else if (mood === "thinking") {
    px = r * 0.35; py = -r * 0.45;
  } else if (mood === "idle") {
    px = Math.sin(t * 0.35) * r * 0.12; py = 0;
  } else {
    px = Math.sin(t * 0.9) * r * 0.22; py = Math.sin(t * 0.55 + 1) * r * 0.1;
  }

  for (const x of xs) {
    ellipse(ctx, x, cy, r, ry, WHITE);
    if (lid < 0.6) {
      const pr = r * 0.48, oy = py * (ry / r);
      ctx.save();
      ctx.beginPath(); ctx.ellipse(x, cy, r, ry, 0, 0, Math.PI * 2); ctx.clip();   // pupils stay inside the eye
      ellipse(ctx, x + px, cy + oy, pr, pr, PUPIL);
      ellipse(ctx, x + px - pr * 0.2, cy + oy - pr * 0.35, pr * 0.25, pr * 0.25, WHITE);   // highlight
      ctx.restore();
    }
  }
  ellipse(ctx, w / 2, cy + r * 0.95, r * 0.14, r * 0.1, NOSE);

  if (levels) {                                   // the microphone: a row of bars, newest on the right, so you can see you're heard
    const top = cy + r * 1.2, bottom = h - 24 - Math.max(16, base * 0.6) * 1.8;
    const maxH = Math.min(bottom - top, h * 0.12), mid = (top + bottom) / 2;
    if (maxH > 10) {
      const n = levels.length, slot = Math.min(w * 0.014, 18), bw = slot * 0.6, x0 = w / 2 - (n * slot) / 2;
      ctx.fillStyle = ACCENT;
      levels.forEach((v, i) => {
        const bh = Math.max(4, v * maxH);
        ctx.globalAlpha = 0.35 + 0.65 * (i / n);  // older bars fade
        ctx.beginPath(); ctx.roundRect(x0 + i * slot, mid - bh / 2, bw, bh, bw / 2); ctx.fill();
      });
      ctx.globalAlpha = 1;
    }
  }

  ctx.fillStyle = ACCENT;
  ctx.textBaseline = "alphabetic";
  if (mood === "thinking") {                      // "Thinking" with dots that light up one after another
    const tf = Math.max(18, base * 0.8);
    ctx.font = `500 ${tf}px system-ui, sans-serif`;
    ctx.textAlign = "left";
    const word = "Thinking", ww = ctx.measureText(word).width, gap = tf * 0.65;
    const x0 = (w - (ww + 8 + gap * 3)) / 2, y = h - 28;
    ctx.fillText(word, x0, y);
    const lit = Math.floor(t * 2.5) % 5;          // 0..4 dots, then a pause
    for (let i = 0; i < 3; i++) {
      if (lit > i) ellipse(ctx, x0 + ww + 12 + gap * i, y - tf * 0.18, tf * 0.12, tf * 0.12, ACCENT);
    }
  } else if (subtitle) {
    ctx.font = `${Math.max(16, base * 0.6)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    // keep clear of the self-view tile in the bottom right (it is 220px wide, 120px on a small screen); "\n" starts a new line
    const pip = w <= 600 ? 120 : 220, maxW = Math.max(240, w - 2 * (pip + 32));
    subtitle.split("\n").flatMap((part) => wrap(ctx, part, maxW)).slice(0, 3).forEach((line, i, a) =>
      ctx.fillText(line, w / 2, h - 24 - (a.length - 1 - i) * base * 0.8));
  }
}

function ellipse(ctx, x, y, rx, ry, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
}

function wrap(ctx, text, maxW) {
  const lines = []; let line = "";
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const test = line ? line + " " + word : word;
    if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = word; } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

/** The "set me up" screen: a QR code a manager scans with their phone (or opens as a link). qr = {n, dark(r, c)} or null. */
/** Where the pairing screen puts things, so the page's "log in on this computer" link can sit right under the drawn line. */
export function pairLayout(w, h) {
  const fs = Math.max(20, Math.min(w * 0.05, h * 0.07, 48));
  const box = Math.min(w * 0.7, h * 0.55), y0 = h * 0.2;
  const text = Math.max(16, fs * 0.55);
  return { fs, box, y0, text, labelY: y0 + box + fs * 1.1, linkTop: y0 + box + fs * 1.1 + text * 0.55 };
}

export function drawPairScreen(ctx, w, h, { qr = null, title = "Set me up!" } = {}) {
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, w, h);
  const { fs, box, y0, text, labelY } = pairLayout(w, h), x0 = (w - box) / 2;
  ctx.fillStyle = WHITE; ctx.textAlign = "center"; ctx.textBaseline = "top";
  ctx.font = `600 ${fs}px system-ui, sans-serif`;
  ctx.fillText(title, w / 2, 20);

  ctx.fillStyle = "#fff";
  ctx.fillRect(x0, y0, box, box);
  if (qr) {
    const quiet = 2, cell = box / (qr.n + quiet * 2);
    ctx.fillStyle = "#000";
    for (let r = 0; r < qr.n; r++) for (let c = 0; c < qr.n; c++)
      if (qr.dark(r, c)) ctx.fillRect(x0 + (c + quiet) * cell, y0 + (r + quiet) * cell, Math.ceil(cell), Math.ceil(cell));
  }
  ctx.fillStyle = ACCENT; ctx.textBaseline = "alphabetic";
  ctx.font = `${text}px system-ui, sans-serif`;
  // the second half of this sentence ("log in and set up on this computer") is a link drawn by the page, same size, right below
  ctx.fillText(qr ? "Managers: scan with your phone, or" : "Connecting...", w / 2, labelY);
}
