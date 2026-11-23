// Listening to the student: the browser's speech recognition (Chrome and Edge), or a text box when there is no
// microphone or the browser can't do speech. Recognition runs while the bot is NOT talking, so it never hears itself.
// Note: Chrome's speech recognition sends the audio to Google's speech service.
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

export function makeInput({ form, box, forceTyping = false, pauseSeconds = 1.3, debug = false }) {
  let micOk = !!SR && !forceTyping;
  let rec = null, active = null, typedResolve = null, failures = 0;

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const v = box.value.trim(); box.value = "";
    if (v && typedResolve) typedResolve(v);
  });

  function stopRecognition() {
    active?.(null); active = null;
    try { rec?.abort(); } catch { /* already stopped */ }
    rec = null;
  }

  // One try at hearing what the student says. Keeps listening through short pauses ("What ... is Scratch?") and, if
  // the browser ends its listening session in the middle of a sentence, starts another and carries on. Finishes once
  // they have been quiet for `pauseSeconds`. Resolves with the words, or null if nobody spoke within `ms`.
  // `onWords` gets the words so far, to show on screen while they talk. With `debug`, every microphone event is
  // logged to the browser console as [mic].
  function hear(ms, onWords) {
    return new Promise((resolve) => {
      const t0 = Date.now();
      const log = (...a) => { if (debug) console.log("[mic]", ((Date.now() - t0) / 1000).toFixed(2) + "s", ...a); };
      let done = false, carried = "", final = "", interim = "", quiet = null, restarts = 0;
      const words = () => (carried + " " + final + " " + interim).replace(/\s+/g, " ").trim();
      const finish = (v) => {
        if (done) return;
        done = true; clearTimeout(noSpeech); clearTimeout(tooLong); clearTimeout(quiet);
        try { rec?.abort(); } catch { /* ok */ }
        log("done:", JSON.stringify(v)); resolve(v);
      };
      active = finish;
      const noSpeech = setTimeout(() => finish(null), ms);                // nobody started talking
      const tooLong = setTimeout(() => finish(words() || null), 25000);   // never listen forever

      function session() {
        const r = rec = new SR();
        r.lang = "en-US"; r.continuous = true; r.interimResults = true; r.maxAlternatives = 1;
        for (const ev of ["start", "audiostart", "soundstart", "speechstart", "speechend", "soundend", "audioend"]) r["on" + ev] = () => log(ev);
        r.onresult = (e) => {
          clearTimeout(noSpeech); failures = 0;
          final = ""; interim = "";
          for (let i = 0; i < e.results.length; i++) {
            if (e.results[i].isFinal) final += e.results[i][0].transcript + " "; else interim += e.results[i][0].transcript;
          }
          log("result", JSON.stringify({ final: final.trim(), interim }));
          onWords?.(words());
          clearTimeout(quiet); quiet = setTimeout(() => finish(words() || null), pauseSeconds * 1000);
        };
        r.onerror = (e) => {
          log("error", e.error);
          if (e.error === "not-allowed" || e.error === "service-not-allowed") { micOk = false; finish(words() || null); }   // no mic permission
          else if (e.error === "network" && ++failures >= 3) { micOk = false; finish(words() || null); }                    // speech service unreachable
        };
        r.onend = () => {
          log("end");
          if (done) return;
          carried = words(); final = interim = "";
          if (carried && restarts < 4) { restarts++; log("session ended mid-sentence: listening again"); session(); }
          else finish(carried || null);
        };
        try { r.start(); } catch (e) { log("start failed", String(e)); finish(words() || null); }
      }
      session();
    });
  }

  return {
    get usingMic() { return micOk; },
    /** The student's next sentence (typed or spoken), or null if nobody said anything within `ms`. `onWords(text)` is called as they talk. */
    async next(ms = 8000, onWords = null) {
      const typed = new Promise((res) => { typedResolve = res; });
      const heard = micOk ? hear(ms, onWords) : new Promise((res) => setTimeout(() => res(null), ms));
      const v = await Promise.race([typed, heard]);
      typedResolve = null; stopRecognition();
      if (!v && micOk) await new Promise((r) => setTimeout(r, 300));       // never spin if the browser fails instantly
      return v;
    },
    /** Stop listening now (a new student arrived, or the chat ended). */
    cancel() { typedResolve?.(null); stopRecognition(); },
  };
}
