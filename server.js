// Talks to the school's server (same API as the Raspberry Pi bot): register, poll (pairing), student lookup.
// The Google key never comes to the browser: the server keeps it for the chat step.
export class ServerError extends Error {}
export class NeedsPairing extends Error {}      // the bot must be (re)paired: unpaired, needs_reauth or revoked

const STORE = "thecoderbot.device";

const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
async function sha256(text) { return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))); }

export class Server {
  constructor(baseUrl) {
    this.base = baseUrl.replace(/\/+$/, "");
    try { this.dev = JSON.parse(localStorage.getItem(STORE)) || {}; } catch { this.dev = {}; }
  }
  save() { try { localStorage.setItem(STORE, JSON.stringify(this.dev)); } catch { /* private window: re-pairs next visit */ } }
  clear() { this.dev = {}; try { localStorage.removeItem(STORE); } catch { /* ignore */ } }

  async post(script, body) {
    let r;
    try {
      r = await fetch(`${this.base}/${script}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    } catch (e) { throw new ServerError("network"); }
    let json;
    try { json = await r.json(); } catch { throw new ServerError(`${script}: HTTP ${r.status}, not JSON`); }
    return [r.status, json];
  }
  auth(extra = {}) { return { device_id: this.dev.id, secret: this.dev.secret, ...extra }; }

  async ensureRegistered() {
    if (this.dev.id && this.dev.secret) return;
    const secret = hex(crypto.getRandomValues(new Uint8Array(32)));
    const [code, body] = await this.post("register.php", { secret_hash: await sha256(secret), kind: "web" });
    if (code !== 200 || !body.ok) throw new ServerError(`register failed: ${code} ${body.error}`);
    this.dev = { id: body.device_id, secret };
    this.save();
  }

  /** The poll JSON: {status: unpaired|needs_reauth|paired|revoked, pair_url, pair_code, location_name, ...} */
  async poll() {
    const [code, body] = await this.post("poll.php", this.auth());
    if (code === 401) { this.clear(); throw new NeedsPairing("unknown_device"); }   // server forgot us: start over
    if (code !== 200 || !body.ok) throw new ServerError(`poll failed: ${code} ${body.error}`);
    return body;
  }

  /** {firstName, nextClass: {name, start_at}|null, classesChecked} for a scanned barcode, or null if Pike13 doesn't know it. */
  async lookup(barcode) {
    const [code, body] = await this.post("student.php", this.auth({ barcode }));
    if (code === 401) { this.clear(); throw new NeedsPairing("unknown_device"); }      // the server forgot us
    if (code === 403 && ["needs_pairing", "needs_reauth", "revoked"].includes(body.error)) throw new NeedsPairing(body.error);
    if (code === 429) throw new ServerError("rate_limited");
    if (code !== 200 || !body.ok) throw new ServerError(`lookup failed: ${code} ${body.error}`);
    if (!body.found) return null;
    return { firstName: body.first_name, nextClass: body.next_class || null, classesChecked: !!body.classes_checked };
  }

  /** One question. `history` is [{role: "user"|"model", text}], newest last. Returns the reply text.
   *  Errors: ServerError with .message = key_problem | quota | no_key | rate_limited | upstream | empty_reply | network. */
  async chat({ text, history = [], name = "", nextClass = "", bot = "", tz = "", extra = "" }) {
    const [code, body] = await this.post("chat.php", this.auth({ text, history: history.slice(-12), name, next_class: nextClass, bot, tz, extra }));
    if (code === 401) { this.clear(); throw new NeedsPairing("unknown_device"); }      // the server forgot us
    if (code === 403 && ["needs_pairing", "needs_reauth", "revoked"].includes(body.error)) throw new NeedsPairing(body.error);
    if (code === 429) throw new ServerError("rate_limited");
    if (code !== 200 || !body.ok) throw new ServerError(body.error || `HTTP ${code}`);
    return body.reply;
  }
}
