# thecoderbot-web

theCoderBot in your browser: a friendly robot face whose eyes follow you, with a small self-view of your
camera (like a video call) and a QR-code check-in. No Raspberry Pi needed. The Pi version is
[thecoderbot-pi](https://github.com/theCoderSchool/thecoderbot-pi).

**Status: early prototype.** Working now: camera, face-following eyes, self-view, QR scanning.
Coming next: pairing with the school server, greeting students by name, voice chat with Gemini.

## Try it
It is plain files: no install, no build. The browser only allows the camera on `localhost` or `https`,
so serve the folder instead of double-clicking `index.html`:

```bash
python3 -m http.server 8000
```

Open <http://localhost:8000>, click **Start the bot** and allow the camera. Use Chrome or Edge for
the best results. Add `?debug=1` to the address to see what the bot sees.

No camera? The eyes follow your mouse instead.

## Make it yours
Change `config.js` first (the bot's name, how fast it reacts). Then ask your AI assistant
(for example Claude Code, run in this folder) for what you want: a different face, a new greeting,
other colors. See `CLAUDE.md`, which tells the assistant how the project fits together.

| File | What it does |
|---|---|
| `config.js` | The settings you'll most likely change |
| `app.js` | The bot's behavior: idle, greeting, QR scanned |
| `eyes.js` | Draws the face |
| `vision.js` | Camera, face detection, QR scanning |
| `style.css`, `index.html` | The page |

## Privacy
Video stays on the computer: faces and QR codes are detected in the browser. Only the text of a
scanned QR code will be sent to the school's server (once that part exists).

## Notes
- Face detection (MediaPipe) and the QR fallback (jsQR) load from a CDN at pinned versions.
  To work offline, download them into a `vendor/` folder and change the URLs at the top of `vision.js`.
