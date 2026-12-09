// Run:  node tests/commands.test.mjs
import assert from "node:assert/strict";
import { isEndCommand } from "../commands.js";

for (const yes of ["bye", "Bye!", "goodbye", "good bye", "log out", "Log me out.", "logout", "please log out", "okay turn off",
  "turn it off", "turn off", "shut down", "stop", "stop listening", "I'm done", "that's all", "thanks, bye", "end the chat", "see you later",
  "Hey bot, goodbye", "I am done", "quit", "exit"])
  assert.equal(isEndCommand(yes), true, `should end: ${yes}`);

for (const no of ["", "how do I stop a loop in Scratch", "turn off the lights", "what is a log out button", "can you tell me about Python",
  "I'm done with my homework, what next", "bye bye bird is a song", "what time is my class", "exit the loop in Python how", "stop the sprite"])
  assert.equal(isEndCommand(no), false, `should NOT end: ${no}`);

console.log("commands: all ok");
