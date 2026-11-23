// Camera, face detection and QR scanning. Everything runs in the browser; no video is sent anywhere.
// The libraries load from a CDN at a pinned version. To work offline, download these files into a
// `vendor/` folder and change the URLs below.
const MEDIAPIPE = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";
const FACE_MODEL = "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite";
const JSQR = "https://cdnjs.cloudflare.com/ajax/libs/jsQR/1.4.0/jsQR.min.js";
const QRGEN = "https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js";

export async function startCamera(video) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser can't use the camera here. Open the page over https or on localhost.");
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } }, audio: false,
  });
  video.srcObject = stream;
  await video.play();
  return stream;
}

// ---- faces -------------------------------------------------------------------------------------

export async function loadFaceDetector() {
  const { FilesetResolver, FaceDetector } = await import(`${MEDIAPIPE}/vision_bundle.mjs`);
  const fileset = await FilesetResolver.forVisionTasks(`${MEDIAPIPE}/wasm`);
  const make = (delegate) => FaceDetector.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: FACE_MODEL, delegate },
    runningMode: "VIDEO", minDetectionConfidence: 0.5,
  });
  try { return await make("GPU"); } catch { return await make("CPU"); }
}

/** The biggest face in the picture as {x, y, w, h} in pixels, or null. */
export function findFace(detector, video, nowMs) {
  const found = detector.detectForVideo(video, nowMs).detections || [];
  let best = null;
  for (const d of found) {
    const b = d.boundingBox;
    if (!best || b.width * b.height > best.w * best.h) best = { x: b.originX, y: b.originY, w: b.width, h: b.height };
  }
  return best;
}

/**
 * Act on a face only after seeing it several times in a row, in about the same place and size.
 * A single odd detection (a poster, a plant, a shadow) used to yank the head around on the Pi.
 * Ported from FaceConfirm in thecoderbot-pi (tracker.py).
 */
export class FaceConfirm {
  constructor({ fresh = 4, jump = 3, near = 0.15, ratio = 1.6, window = 0.8 } = {}) {
    Object.assign(this, { fresh, jump, near, ratio, window });
    this.cand = null;     // {cx, w, n, last}
  }
  reset() { this.cand = null; }
  /** The box to act on, or null while still unconfirmed. `lastCx` is where we are following now (null if nobody). */
  check(box, frameW, now, lastCx, jumpFrac = 0.3) {
    const cx = box.x + box.w / 2;
    let need;
    if (lastCx == null) need = this.fresh;
    else if (Math.abs(cx - lastCx) >= jumpFrac * frameW) need = this.jump;
    else { this.cand = null; return box; }
    const c = this.cand;
    if (c && now - c.last <= this.window && Math.abs(cx - c.cx) < this.near * frameW
        && 1 / this.ratio < box.w / c.w && box.w / c.w < this.ratio) {
      Object.assign(c, { cx, w: box.w, n: c.n + 1, last: now });
    } else {
      this.cand = { cx, w: box.w, n: 1, last: now };
    }
    if (this.cand.n >= need) { this.cand = null; return box; }
    return null;
  }
}

// ---- QR codes ----------------------------------------------------------------------------------

/** Returns scan(video) -> {text, points} (points = the 4 corners in camera pixels) or null.
 *  Uses the browser's own detector when there is one, else jsQR. */
export async function makeQrScanner() {
  if ("BarcodeDetector" in window) {
    try {
      const formats = await BarcodeDetector.getSupportedFormats();
      if (formats.includes("qr_code")) {
        const det = new BarcodeDetector({ formats: ["qr_code"] });
        return async (video) => {
          const q = (await det.detect(video))[0];
          return q ? { text: q.rawValue, points: q.cornerPoints.map((p) => ({ x: p.x, y: p.y })) } : null;
        };
      }
    } catch { /* fall through to jsQR */ }
  }
  await loadScript(JSQR, () => window.jsQR);
  const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d", { willReadFrequently: true });
  return async (video) => {
    const scale = 480 / video.videoWidth;
    canvas.width = 480; canvas.height = Math.round(video.videoHeight * scale);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const q = window.jsQR(img.data, img.width, img.height);
    if (!q) return null;
    const l = q.location;
    return { text: q.data, points: [l.topLeftCorner, l.topRightCorner, l.bottomRightCorner, l.bottomLeftCorner]
      .map((p) => ({ x: p.x / scale, y: p.y / scale })) };
  };
}

/** Pike13 member QR codes decode to a UUID, which is the person's barcode. */
export function parseGuid(text) {
  const m = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.exec(text || "");
  return m ? m[0].toLowerCase() : null;
}

/** A small QR generator for the pairing screen. Returns a matrix {n, dark(r, c)} for `text`. */
export async function makeQr(text) {
  await loadScript(QRGEN, () => window.qrcode);
  const qr = window.qrcode(0, "M");
  qr.addData(text); qr.make();
  return { n: qr.getModuleCount(), dark: (r, c) => qr.isDark(r, c) };
}

function loadScript(src, ready) {
  return new Promise((ok, fail) => {
    if (ready()) return ok();
    const s = document.createElement("script");
    s.src = src; s.onload = ok; s.onerror = () => fail(new Error("couldn't load " + src));
    document.head.append(s);
  });
}
