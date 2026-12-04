// A pretend school server for trying the page on your own computer, with no real server or keys:
//   node tests/mock_server.mjs        then open  http://localhost:8000/?server=http://localhost:8787
// The bot pairs instantly. Any QR code with a UUID in it is "Ada", who has a "Python 1:1" class tomorrow.
// Chat answers are canned. Never used by the real bot.
import http from "node:http";

const PORT = process.env.PORT || 8787;
const send = (res, code, body) => { res.writeHead(code, { "content-type": "application/json", "access-control-allow-origin": "*",
  "access-control-allow-headers": "Content-Type", "access-control-allow-methods": "POST, OPTIONS" }); res.end(JSON.stringify(body)); };

http.createServer((req, res) => {
  if (req.method === "OPTIONS") return send(res, 204, {});
  let raw = ""; req.on("data", (d) => (raw += d));
  req.on("end", () => {
    const inp = raw ? JSON.parse(raw) : {}, route = req.url.replace(/^\/+|\?.*$/g, "");
    const tomorrow = new Date(Date.now() + 26 * 3600e3).toISOString();
    if (route === "register.php") return send(res, 200, { ok: true, device_id: "mock0000mock0000", kind: "web", status: "unpaired", pair_code: "MOCK1234", pair_url: "http://localhost/mock" });
    if (route === "poll.php") return send(res, 200, process.env.UNPAIRED ? { ok: true, status: "unpaired", pair_code: "MOCK1234", pair_url: "https://example.com/pair?code=MOCK1234" }
      : { ok: true, status: "paired", kind: "web", has_key: !process.env.NOKEY, location: "mock", location_name: "Mockville, CA", staff: "Pat Manager", bot_name: "Front desk", paired_on: "2026-12-04T15:00:00+00:00" });
    if (route === "student.php") return send(res, 200, { ok: true, found: true, first_name: "Ada", classes_checked: true, next_class: { name: "Python 1:1", start_at: tomorrow } });
    if (route === "chat.php") {
      if (/error/i.test(inp.text)) return send(res, 503, { ok: false, error: "key_problem" });
      const n = (inp.history || []).length / 2 + 1;
      return send(res, 200, { ok: true, reply: `You said: ${inp.text}. That was question number ${n}.` });
    }
    send(res, 404, { ok: false, error: "not_found" });
  });
}).listen(PORT, () => console.log(`mock school server on http://localhost:${PORT}`));
