// The settings you are most likely to change. Everything else lives in app.js, eyes.js and vision.js.
export const CONFIG = {
  // Where the bot's server lives (pairing, student lookup, chat). Add ?server=<url> to the page address to try another server.
  SERVER_URL: "https://server.thecoderschool.com/thecoderbot",

  BOT_NAME: "theCoderBot",

  // The school's time zone for saying class times, e.g. "America/Los_Angeles". Blank = this computer's.
  TIMEZONE: "",

  // Seeing a face: how many frames in a row we must see it before we trust it (a poster or plant
  // can fool a single frame). `FACE_FRESH` for a new face, `FACE_JUMP` for one that appears far
  // from the last. Same idea as the Raspberry Pi version.
  FACE_FRESH: 4,
  FACE_JUMP: 3,
  FACE_MIN_WIDTH: 0.06,       // ignore faces narrower than this fraction of the picture (far away or false)
  LOST_FACE_SECONDS: 8,       // after this long with no face, the bot goes back to idle
  DETECT_FPS: 15,             // face checks per second (lower this on a slow computer)

  CHAT: true,                 // talk with students after the greeting (needs a Google key set on the setup page)
  SPEECH_PAUSE_SECONDS: 1.3,  // how long the student must be quiet before the bot takes it as the end of the question
  CHAT_IDLE_SECONDS: 60,      // end the chat after this long without the student saying anything
  TYPE_ONLY: false,           // true = always use the text box, never the microphone

  QR_SCAN_FPS: 6,
  QR_REPEAT_SECONDS: 5,       // ignore the same QR code again for this long

  // Show frame rate and what the bot sees: add ?debug=1 to the page address.
};
