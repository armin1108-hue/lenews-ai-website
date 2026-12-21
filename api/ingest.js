const { DATA, E, send, body } = require("./_lib.js");
module.exports = function (req, res) {
  const data = body(req);
  const keys = Array.isArray(data.sources) && data.sources.length ? data.sources : DATA.sources.map(s => s.key);
  const max = Math.max(1, Math.min(5, parseInt(data.max_items || 3, 10) || 3));
  const pool = DATA.feedSnapshot.filter(f => keys.includes(f.source_key));
  const scored = pool.map(f => Object.assign({ f }, E.fitScore(f.title, f.desc || ""))).filter(x => x.score >= E.FIT_THRESHOLD && x.section);
  scored.sort((a, b) => b.score - a.score);
  const items = scored.slice(0, max).map(x => {
    const koTitle = x.f.title_ko || (x.f.lang === "en" ? E.fallbackTitleKo(x.f.title) : x.f.title);
    const koDesc = x.f.desc_ko || (x.f.lang === "en" ? "" : (x.f.desc || ""));
    const tr = E.transformCandidate(x.f, x.score, x.section, koTitle, koDesc);
    tr.raw_id = E.sha1(x.f.link + x.f.title).slice(0, 16);
    return tr;
  });
  send(res, 200, {
    ok: true, mode: data.mode === "auto" ? "auto" : "review", fetched: pool.length,
    passed_fit: scored.length, filtered_out: pool.length - scored.length, threshold: E.FIT_THRESHOLD,
    items, message: "스냅샷 " + pool.length + "건 분석 → 적합도 통과 " + scored.length + "건 → " + items.length + "건 재구성",
    note: "Vercel 서버리스에서는 실시간 RSS 수집으로 교체할 수 있습니다(운영 스케줄러 권장)."
  });
};
