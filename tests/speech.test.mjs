// Run:  node tests/speech.test.mjs
import assert from "node:assert/strict";
import { spokenName, sayTime, formatWhen, formatClass } from "../speech.js";
import { parseGuid } from "../vision.js";

assert.equal(spokenName("Python 1:1"), "Python one on one");
assert.equal(spokenName("1 : 1 Coaching"), "one on one Coaching");
assert.equal(spokenName("Scratch 11:15"), "Scratch 11:15");     // times and other numbers untouched
assert.equal(sayTime(17, 0), "5pm");
assert.equal(sayTime(17, 30), "5:30pm");
assert.equal(sayTime(12, 0), "noon");
assert.equal(sayTime(0, 0), "midnight");
assert.equal(sayTime(9, 5), "9:05am");

const tz = "America/Los_Angeles", now = new Date("2026-11-22T20:00:00Z");   // Sun Nov 22, 12:00 pm Pacific
assert.equal(formatWhen("2026-11-23T01:00:00Z", now, tz), "today at 5pm");                    // 5pm Sunday Pacific
assert.equal(formatWhen("2026-11-24T01:30:00Z", now, tz), "tomorrow at 5:30pm");
assert.equal(formatWhen("2026-11-26T00:00:00Z", now, tz), "on Wednesday at 4pm");
assert.equal(formatWhen("2026-12-02T00:00:00Z", now, tz), "on Tuesday, December 1 at 4pm");
assert.equal(formatWhen("2026-11-23T01:00:00", now, tz), "today at 5pm");                     // no offset = UTC
assert.match(formatClass("Robotics 1:1", "2026-11-23T01:00:00Z", tz), /^Robotics one on one /);

assert.equal(parseGuid("https://x/y?id=E0A0AD6E-F95A-4D57-8F21-83D24795C600"), "e0a0ad6e-f95a-4d57-8f21-83d24795c600");
assert.equal(parseGuid("hello"), null);
console.log("speech + guid: all ok");
