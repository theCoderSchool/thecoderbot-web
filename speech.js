// Saying things out loud, and how times and class names are said. Ported from thecoderbot-pi (pike13.py).

/** Class names are spoken: "1:1" means "one on one", not "one colon one". */
export function spokenName(name) { return String(name).replace(/\b1\s*:\s*1\b/g, "one on one"); }

function parts(date, tz) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: tz || undefined, hourCycle: "h23", year: "numeric", month: "long",
    day: "numeric", weekday: "long", hour: "numeric", minute: "numeric" });
  return Object.fromEntries(f.formatToParts(date).map((p) => [p.type, p.value]));
}

/** 5:00 PM -> "5pm", 5:30 PM -> "5:30pm", 12:00 -> "noon", 0:00 -> "midnight". */
export function sayTime(hour, minute) {
  if (hour === 12 && minute === 0) return "noon";
  if (hour === 0 && minute === 0) return "midnight";
  return `${hour % 12 || 12}${minute === 0 ? "" : ":" + String(minute).padStart(2, "0")}${hour < 12 ? "am" : "pm"}`;
}

/** A start time the way a person says it, in the school's local time: "today at 5pm", "tomorrow at 5:30pm",
 *  "on Wednesday at 4pm", "on Wednesday, November 20 at 4pm". `tz` is an IANA name; blank = this computer's. */
export function formatWhen(iso, now = new Date(), tz = "") {
  const d = new Date(/(Z|[+-]\d\d:?\d\d)$/.test(iso) ? iso : iso + "Z");   // no offset given: UTC, as Pike13 does
  const a = parts(d, tz), b = parts(now, tz);
  const day = (p) => Date.UTC(+p.year, new Date(`${p.month} 1, 2000`).getMonth(), +p.day);
  const days = Math.round((day(a) - day(b)) / 86400000);
  const at = `at ${sayTime(+a.hour, +a.minute)}`;
  if (days <= 0) return `today ${at}`;
  if (days === 1) return `tomorrow ${at}`;
  if (days < 7) return `on ${a.weekday} ${at}`;
  return `on ${a.weekday}, ${a.month} ${a.day} ${at}`;
}

export function formatClass(name, iso, tz = "") { return `${spokenName(name)} ${formatWhen(iso, new Date(), tz)}`; }

/** Say it with the browser's own voice. Resolves when it has finished (or can't speak). */
export function say(text) {
  return new Promise((done) => {
    if (!("speechSynthesis" in window) || !text) return done();
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "en-US"; u.rate = 1.0; u.pitch = 1.1;
    // a long answer should not hang the bot if the browser never fires `end`
    const guard = setTimeout(done, 5000 + text.length * 90);
    u.onend = u.onerror = () => { clearTimeout(guard); done(); };
    speechSynthesis.speak(u);
  });
}

export function stopSpeaking() { if ("speechSynthesis" in window) speechSynthesis.cancel(); }
