// End-to-end test of server.js against the server's local test stack. Run via the server's harness:
//   RUN_CMD='cd <thecoderbot-web> && node tests/server_client.test.mjs' <AppServer>/thecoderbot/tests/run.sh
import assert from "node:assert/strict";
import { Server, NeedsPairing } from "../server.js";

const BASE = process.env.T_BASE;
assert.ok(BASE, "run this through the server's tests/run.sh (it sets T_BASE)");
const MANAGER = "testloc|7|manager|goodtoken|Jane Manager";    // the test stack's stub login cookie

async function pair(code, key = "GOODKEYGOODKEYGOODKEY12345") {                                      // what a manager does on their phone
  const cookie = "testlogin=" + encodeURIComponent(MANAGER);
  const page = await (await fetch(`${BASE}/setup.php?pair=${code}`, { headers: { cookie } })).text();
  const csrf = /name="csrf" value="([0-9a-f]+)"/.exec(page)?.[1];
  assert.ok(csrf, "setup page gave a csrf token");
  const res = await (await fetch(`${BASE}/setup.php`, { method: "POST", headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ csrf, action: "pair", pair: code, google_key: key }) })).text();
  assert.match(res, /Done!/);
}

const s = new Server(BASE);
await s.ensureRegistered();
assert.match(s.dev.id, /^[0-9a-f]{16}$/);

let r = await s.poll();
assert.equal(r.status, "unpaired");
assert.match(r.pair_url, /setup\.php\?pair=/);
await assert.rejects(s.lookup("e0a0ad6e-f95a-4d57-8f21-83d24795c600"), NeedsPairing);      // not paired yet

await pair(r.pair_code);
r = await s.poll();
assert.equal(r.status, "paired");
assert.equal(r.kind, "web");
assert.equal(r.has_key, true);
assert.equal(r.google_key, undefined, "a browser bot must never be sent the Google key");

const ada = await s.lookup("e0a0ad6e-f95a-4d57-8f21-83d24795c600");
assert.equal(ada.firstName, "Ada");
assert.equal(ada.nextClass.name, "Python 2");
assert.equal(await s.lookup("00000000-0000-0000-0000-000000000000"), null);

// chat: the server (not the browser) talks to Gemini; the test stack's fake Google echoes what it was sent
const reply = JSON.parse(await s.chat({ text: "What is Scratch?", name: "Ada", nextClass: "Your next class is Python 2 today at 5pm.",
  bot: "Zed", tz: "America/Los_Angeles", extra: "Open Monday to Friday.", history: [{ role: "user", text: "Hi" }, { role: "model", text: "Hello!" }] }));
assert.equal(reply.last, "What is Scratch?");
assert.equal(reply.turns, 3);
assert.match(reply.system, /You are Zed/);
assert.match(reply.system, /child named Ada/);
assert.match(reply.system, /Open Monday to Friday\./);
const keyless = new Server(BASE); await keyless.ensureRegistered(); await pair((await keyless.poll()).pair_code, "");
await assert.rejects(keyless.chat({ text: "hi" }), (e) => e.message === "no_key");
await assert.rejects(new Server(BASE).chat({ text: "hi" }), NeedsPairing);              // not even registered

const stale = new Server(BASE); stale.dev = { id: "ffffffffffffffff", secret: "x" };       // unknown device
await assert.rejects(stale.poll(), NeedsPairing);
assert.deepEqual(stale.dev, {});
console.log("server client: all ok");
