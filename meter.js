// A live microphone level, so the student can SEE that the bot is listening. It only measures loudness
// (nothing is recorded or sent anywhere); the words themselves are heard by the browser's speech recognition.
const BARS = 36;

export function makeMeter() {
  let stream = null, ac = null, analyser = null, buf = null, starting = null, last = 0;
  const levels = new Array(BARS).fill(0);     // newest on the right; each is 0..1
  let loud = 0;                               // how long ago (seconds) we last heard anything loud enough to count as sound

  async function open() {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      ac = new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === "suspended") await ac.resume().catch(() => {});
      analyser = ac.createAnalyser(); analyser.fftSize = 512;
      ac.createMediaStreamSource(stream).connect(analyser);
      buf = new Uint8Array(analyser.fftSize);
      return true;
    } catch { stream = null; return false; }   // no microphone, or the student said no
  }

  return {
    get on() { return !!analyser; },
    /** Turn the microphone level on (asks permission the first time). Safe to call again. */
    start() { return analyser ? Promise.resolve(true) : (starting ||= open().finally(() => { starting = null; })); },
    /** Turn it off, so the browser's "microphone in use" light goes out. */
    stop() {
      stream?.getTracks().forEach((t) => t.stop()); stream = null;
      ac?.close().catch(() => {}); ac = null; analyser = null; buf = null;
      levels.fill(0); loud = 0;
    },
    /** Call every frame with the clock in seconds; takes a reading about 20 times a second. */
    sample(t) {
      if (!analyser || t - last < 0.05) return;
      last = t;
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; sum += v * v; }
      const level = Math.min(1, Math.sqrt(sum / buf.length) * 5);     // 0 = silence, 1 = loud
      levels.push(level); levels.shift();
      if (level > 0.08) loud = t;
    },
    levels,
    /** Seconds since the microphone last picked up real sound (Infinity before the first). */
    quietFor(t) { return loud ? t - loud : Infinity; },
  };
}
