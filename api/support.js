const { DATA, E, send, body } = require("./_lib.js");
module.exports = function (req, res) {
  const data = body(req);
  const article_id = Number(data.article_id), amount = Number(data.amount);
  if (!article_id || ![1000, 5000, 10000, 30000].includes(amount)) {
    return send(res, 400, { ok: false, error: "article_id와 응원 금액(1,000/5,000/10,000/30,000원)이 필요합니다." });
  }
  const article = DATA.articles.find(a => a.id === article_id);
  if (!article) return send(res, 404, { ok: false, error: "기사를 찾을 수 없습니다." });
  const share = E.supportShare(amount);
  send(res, 200, {
    ok: true, article_id, article_title: article.title, author: article.author || "국토환경뉴스",
    amount, message: String(data.message || "").slice(0, 120), fee: amount - share, journalist_share: share, share_rate: "85%",
    created_at: E.nowIso(), note: "오마이뉴스형 원고료 후원 — 결제 수수료 제외 85%를 작성 기자에게 정산합니다(서버리스 확장 예시 응답)."
  });
};
