// Run:  node tests/chat_input.test.mjs     (a fake speech recognizer stands in for the browser's)
import assert from "node:assert/strict";

const made = [];
class FakeSR { constructor() { made.push(this); } start() {} abort() { this.aborted = true; } }
globalThis.window = globalThis;
globalThis.webkitSpeechRecognition = FakeSR;
const { makeInput } = await import("../chat.js");

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const result = (isFinal, text) => ({ isFinal, 0: { transcript: text } });
const say = (rec, ...results) => rec.onresult({ results });
function setup(pauseSeconds = 0.15) {
  let submit; const form = { hidden: true, addEventListener: (_, f) => { submit = f; } }, box = { value: "" };
  return { input: makeInput({ form, box, pauseSeconds }), type: (t) => { box.value = t; submit({ preventDefault() {} }); } };
}

// a pause in the middle of the question must not cut it off: "What" ... "is Scratch?"
{ const { input } = setup(); made.length = 0; const seen = [];
  const p = input.next(2000, (w) => seen.push(w));
  await wait(10); say(made[0], result(false, "what"));
  await wait(60); say(made[0], result(true, "what"), result(false, "is scratch"));      // spoken again within the pause
  assert.equal(await p, "what is scratch");
  assert.deepEqual(seen, ["what", "what is scratch"], "words so far are reported while talking"); }

// final and interim parts are joined, and the question ends only after the quiet pause
{ const { input } = setup(0.1); made.length = 0; const t0 = Date.now();
  const p = input.next(2000); await wait(5);
  say(made[0], result(true, "tell me"), result(true, "about robots"));
  assert.equal(await p, "tell me about robots");
  assert.ok(Date.now() - t0 >= 100, "waited for the quiet pause"); }

// the browser ends its listening session after the first word: listen again and join the rest
{ const { input } = setup(0.15); made.length = 0;
  const p = input.next(2000);
  await wait(5); say(made[0], result(true, "what"));
  made[0].onend();                                              // session over, mid-sentence
  await wait(20);
  assert.equal(made.length, 2, "a new session was started");
  say(made[1], result(true, "is scratch"));
  assert.equal(await p, "what is scratch"); }

// a session that ends with no words at all is just silence
{ const { input } = setup(); made.length = 0;
  const p = input.next(2000); await wait(5);
  made[0].onend();
  assert.equal(await p, null); }

// nobody speaks: null after the wait
{ const { input } = setup(); made.length = 0;
  assert.equal(await input.next(80), null); }

// no microphone permission: switch to the text box
{ const { input } = setup(); made.length = 0;
  const p = input.next(2000); await wait(5);
  made[0].onerror({ error: "not-allowed" });
  await p;
  assert.equal(input.usingMic, false); }

// typing wins over listening
{ const { input, type } = setup(); made.length = 0;
  const p = input.next(2000); await wait(5);
  type("hello typed");
  assert.equal(await p, "hello typed"); }

console.log("chat input: all ok");
