// Things a student can say to end the chat ("bye", "log out", "turn off"). The whole sentence must be the command
// (plus polite filler like "please" or "ok"), so a question such as "how do I stop a loop in Scratch?" is never
// mistaken for one.
const FILLER = "(?:please|ok|okay|hey|hi|bot|coder bot|thecoderbot|thanks|thank you|now|for now|you can|can you|could you|would you|i want to|i would like to|let's|lets|just|go)";
const END = "(?:log ?out|log me out|sign ?out|sign me out|turn (?:yourself |it |me )?off|shut (?:yourself |it )?(?:down|off)|power (?:down|off)|"
  + "good ?bye|bye(?: bye)?|see (?:you|ya)(?: later)?|that'?s all|that is all|(?:i'?m|i am|we'?re|we are) (?:done|finished)|all done|"
  + "(?:end|stop|quit|exit)(?: the)?(?: chat| chatting| talking| conversation)?|stop listening|go to sleep|go away)";
const RE = new RegExp(`^(?:${FILLER}\\s+)*${END}(?:\\s+${FILLER})*$`);

export function isEndCommand(text) {
  const t = String(text || "").toLowerCase().replace(/[‘’]/g, "'").replace(/[^a-z' ]+/g, " ").replace(/\s+/g, " ").trim();
  return t !== "" && RE.test(t);
}
