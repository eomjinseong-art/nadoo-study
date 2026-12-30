// POST /api/login { password } -> httpOnly session cookie.
// Per-IP limit: 10 failed attempts per 15 minutes.
const S = require("./_lib/store");

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return S.send(res, 405, { error: "method not allowed" });
  }
  if (!S.sameOriginWrite(req)) return S.send(res, 403, { error: "forbidden" });

  const cfg = S.redisConfig();
  const pin = S.studyPin();
  if (!cfg || !pin) return S.send(res, 503, { error: "writes_locked" });

  let body;
  try {
    body = await S.readBody(req);
  } catch (e) {
    return S.send(res, 400, { error: "invalid_body" });
  }
  const password = body && typeof body.password === "string" ? body.password : "";
  if (!/^\d{4,12}$/.test(password)) return S.send(res, 400, { error: "pin_required" });

  const failKey = S.LOGIN_FAIL_PREFIX + S.clientIp(req);
  try {
    const fails = Number(await S.redis(cfg, ["GET", failKey])) || 0;
    if (fails >= S.MAX_FAILS) {
      return S.send(res, 429, { error: "too_many_attempts" }, { "Retry-After": String(S.WINDOW_SEC) });
    }
    if (!S.pinMatches(password, pin)) {
      await S.redis(cfg, ["SET", failKey, "0", "EX", String(S.WINDOW_SEC), "NX"]);
      await S.redis(cfg, ["INCR", failKey]);
      return S.send(res, 401, { error: "wrong_password" });
    }
    await S.redis(cfg, ["DEL", failKey]);
    const secret = await S.sessionSecret(cfg);
    if (!secret) return S.send(res, 503, { error: "writes_locked" });
    const token = S.signSession(secret);
    return S.send(res, 200, { ok: true }, { "Set-Cookie": S.sessionCookie(req, token) });
  } catch (e) {
    return S.send(res, 502, { error: "storage unavailable" });
  }
};
