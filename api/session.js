// GET /api/session -> { loggedIn, writesEnabled }
const S = require("./_lib/store");

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return S.send(res, 405, { error: "method not allowed" });
  }
  const cfg = S.redisConfig();
  const writesEnabled = S.writesConfigured();
  if (!cfg || !writesEnabled) return S.send(res, 200, { loggedIn: false, writesEnabled: false });
  try {
    const loggedIn = await S.isAuthed(req, cfg);
    return S.send(res, 200, { loggedIn, writesEnabled: true });
  } catch (e) {
    return S.send(res, 200, { loggedIn: false, writesEnabled: false });
  }
};
