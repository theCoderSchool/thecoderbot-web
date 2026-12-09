# thecoderbot-web

theCoderBot in your browser: a friendly robot face whose eyes follow you, with a small self-view of your
camera (like a video call) and a QR-code check-in. No Raspberry Pi needed. The Pi version is
[thecoderbot-pi](https://github.com/theCoderSchool/thecoderbot-pi).

**Status: early version.** Working: camera, face-following eyes, self-view, QR check-in, pairing with the
school's server, greeting students by name, and voice chat with Gemini.

## Try it
It is plain files: no install, no build. The browser only allows the camera on `localhost` or `https`,
so serve the folder instead of double-clicking `index.html`:

```bash
python3 -m http.server 8000
```

Open <http://localhost:8000>, click **Start the bot** and allow the camera. Use Chrome or Edge for
the best results. Add `?debug=1` to the address to see what the bot sees.

No camera? The eyes follow your mouse instead.

## How it works
1. The first time, the bot shows a **Set me up!** screen. A manager scans its QR code with a phone (or clicks the
   link) and logs in with Pike13 to connect it to your location. The manager also pastes the Google API key there.
2. A student holds their member QR code up to the camera. The bot says hello and their next class.
3. Then they can just talk to it. Use **Chrome or Edge** for voice. Without a microphone (or in another browser)
   a text box appears so you can type instead. After 60 seconds of quiet the chat ends, or sooner if the student says "bye", "log out" or "turn off" (see `commands.js`).

The Google key stays on the school's server. The browser never sees it.

**Managing a bot** (disconnect it, change the Google key, switch location): on the start page click **Settings**. It says who set
the bot up, when, and for which location, with one link to the manager's page (Pike13 login). Disconnecting a bot there makes it
show the setup code again, so a manager can pair it afresh.

## Tell the bot about your location
Copy `local_info.example.txt` to `local_info.txt` (your copy is not tracked by git), then edit it: your hours, camps, address. The bot can state anything written there. Keep it short and
don't put anything private in it, because it is sent to the server with each question.

## Trying it without the real server
```bash
node tests/mock_server.mjs
```
then open <http://localhost:8000/?server=http://localhost:8787&debug=1>. A pretend server pairs the bot at once and
answers with canned replies. In the browser console, `theCoderBot.scanText("e0a0ad6e-f95a-4d57-8f21-83d24795c600")`
acts like holding up a card. Add `&type=1` to use the text box instead of the microphone.

## Make it yours
Change `config.js` first (the bot's name, how fast it reacts). Then ask your AI assistant
(for example Claude Code, run in this folder) for what you want: a different face, a new greeting,
other colors. See `CLAUDE.md`, which tells the assistant how the project fits together.

| File | What it does |
|---|---|
| `config.js` | The settings you'll most likely change |
| `app.js` | The bot's behavior: pairing, greeting, chat |
| `eyes.js` | Draws the face |
| `vision.js` | Camera, face detection, QR scanning |
| `style.css`, `index.html` | The page |

## Privacy
Video stays on the computer: faces and QR codes are detected in the browser. Only the barcode inside a scanned
QR code and the student's questions are sent to the school's server.

Voice: Chrome and Edge turn speech into text with an online speech service, so the **audio goes to Google's
speech service** (not to the school's server). If that matters at your location, set `TYPE_ONLY: true` in
`config.js` to use the text box instead.

## Notes
- Face detection (MediaPipe) and the QR fallback (jsQR) load from a CDN at pinned versions.
  To work offline, download them into a `vendor/` folder and change the URLs at the top of `vision.js`.

## License

MIT, see [LICENSE](LICENSE). `vendor/jsQR.js` is jsQR by Cosmo Wolfe, Apache-2.0.
