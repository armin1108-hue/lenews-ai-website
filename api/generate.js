const { DATA, E, send, body } = require("./_lib.js");
module.exports = function (req, res) {
  const data = body(req);
  const draft = E.generateDraft(data.memo || "", data.level || 1, data.youtube_url || "", data.author || "", data.org || "", DATA.articles);
  if (!draft.ok) return send(res, 400, draft);
  send(res, 200, draft);
};
