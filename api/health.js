const { DATA, E, send } = require("./_lib.js");
module.exports = function (req, res) {
  send(res, 200, { ok: true, app: "국토환경뉴스 AI 신문방송 웹/앱 (Vercel 서버리스 확장)", articles: DATA.articles.length, queue_pending: DATA.queue.length, time: E.nowIso() });
};
