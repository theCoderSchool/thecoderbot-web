# theCoderBot (web)

A browser app: a cartoon robot face whose eyes follow the person in front of the camera, with a
self-view tile and QR check-in. Plain static files: no build step, no npm, no framework. Keep it that way
so a non-programmer can edit it.

## Run it
`python3 -m http.server 8000`, then open http://localhost:8000 (the camera needs localhost or https).
Add `?debug=1` for the on-screen debug box. `window.theCoderBot` in the browser console shows the bot's state.

## Files
- `config.js`: settings (bot name, thresholds). Start here for small changes.
- `app.js`: the state machine (`idle` -> `greeting` -> `scanned`), the render loop, the face and QR loops.
- `eyes.js`: `drawFace(ctx, w, h, {title, subtitle, mood, look, t})` draws everything on the canvas.
  Moods: `idle`, `listening`, `thinking`, `speaking`. `look` is `{x, y}` in -1..1.
- `vision.js`: camera, MediaPipe face detector, `FaceConfirm`, QR scanner.
- `index.html`, `style.css`: the page.

## Rules
- **Never put an API key, token or password in this folder.** The browser shows everything to anyone at the
  computer. The Google (Gemini) key and Pike13 token stay on the school's server; the browser only talks to it.
- Video must never leave the computer. Detect faces and QR codes locally.
- The self-view is mirrored (`scaleX(-1)`); `onFace` in `app.js` mirrors the x position to match.
- Don't act on a face from a single frame. `FaceConfirm` (4 sightings in a row for a new face) exists because
  posters and shadows fooled the Raspberry Pi version.
- Keep it working in Chrome and Edge first. Safari and Firefox lack `BarcodeDetector`, so the QR scanner
  falls back to jsQR.
- The `hidden` attribute is forced to `display: none` in `style.css`; keep that rule.

## Server (not built into the page yet)
`SERVER_URL` in `config.js` is the school's server. It has `register.php`, `poll.php` (pairing), `student.php`
(QR code to first name and next class). Same API as the Raspberry Pi bot (see the thecoderbot-pi `docs/SERVER.md`).
Browser pages on other origins also need CORS headers from the server.
