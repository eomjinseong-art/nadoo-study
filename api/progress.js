// GET  /api/progress -> public progress. Missing storage returns an empty read-only list.
// POST /api/progress { topicId, done } -> requires the session cookie.
const S = require("./_lib/store");

module.exports = async function handler(req, res) {
  const cfg = S.redisConfig();
  const writesEnabled = S.writesConfigured();

  if (req.method === "GET") {
    if (!cfg) {
      return S.send(res, 200, { items: {}, updatedAt: 0, writesEnabled: false });
    }
    try {
      const cur = await S.readProgress(cfg);
      return S.send(res, 200, { items: cur.items, updatedAt: cur.updatedAt, writesEnabled });
    } catch (e) {
      return S.send(res, 200, { items: {}, updatedAt: 0, writesEnabled: false });
    }
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return S.send(res, 405, { error: "method not allowed" });
  }
  if (!S.sameOriginWrite(req)) return S.send(res, 403, { error: "forbidden" });
  if (!cfg || !writesEnabled) return S.send(res, 503, { error: "writes_locked" });

  try {
    if (!(await S.isAuthed(req, cfg))) return S.send(res, 401, { error: "unauthorized" });
    let body;
    try {
      body = await S.readBody(req);
    } catch (e) {
      return S.send(res, 400, { error: "invalid_body" });
    }
    const topicId = body && typeof body.topicId === "string" ? body.topicId : "";
    if (!S.TOPIC_IDS.has(topicId)) return S.send(res, 400, { error: "unknown_topic" });
    const done = Boolean(body.done);
    const now = Date.now();
    const out = await S.updateProgress(cfg, (items) => {
      const next = Object.assign({}, items);
      next[topicId] = { done, t: now };
      return next;
    });
    return S.send(res, 200, { items: out.items, updatedAt: out.updatedAt });
  } catch (e) {
    return S.send(res, 502, { error: "storage unavailable" });
  }
};
