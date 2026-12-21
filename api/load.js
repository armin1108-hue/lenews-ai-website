const { DATA, E, send } = require("./_lib.js");
module.exports = function (req, res) {
  const by_section = {};
  DATA.articles.forEach(a => { by_section[a.section] = (by_section[a.section] || 0) + 1; });
  send(res, 200, {
    ok: true, app: "국토환경뉴스 AI 신문방송 시스템", version: DATA.meta.version, sections: DATA.sections,
    articles: DATA.articles, queue: DATA.queue, recent_ingest: DATA.recent_ingest,
    last_ingest: DATA.meta.last_ingest || null, sources: DATA.sources,
    stats: { articles: DATA.articles.length, by_section, queue_pending: DATA.queue.length, threshold: E.FIT_THRESHOLD }
  });
};
