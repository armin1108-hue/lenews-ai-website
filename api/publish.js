const { DATA, E, send, body } = require("./_lib.js");
module.exports = function (req, res) {
  const data = body(req);
  const art = data.article || {};
  const title = String(art.title || "").trim(), text = String(art.body || "").trim();
  if (!title || !text) return send(res, 400, { ok: false, error: "title과 body가 필요합니다." });
  const section = DATA.sections.includes(art.section) ? art.section : E.guessSection(title + " " + text);
  const slug = E.slugify(title, "cms");
  const summary = art.summary || E.summarize(text);
  const highlights = art.highlights || E.highlightSpans(text, 4);
  const tags = art.tags || E.keywords(text, 5);
  const author = data.author || art.author || "국토환경뉴스 AI 뉴스룸";
  const published_at = art.published_at || E.today();
  const article_url = "https://lenews.kr/ai-newsroom/" + slug;
  const badges = E.buildBadges(title, author, data.org || "", section, article_url, published_at, tags);
  send(res, 200, {
    ok: true, duplicate: false,
    article: { id: null, slug, section, title, dek: art.dek || summary[0] || "", body: text, author, published_at,
      source_url: article_url, source_name: "국토환경뉴스", source_type: "cms", youtube_url: art.youtube_url || "",
      youtube_title: art.youtube_title || "", badge: badges[1].name + " (" + badges[0].name + ")", tags, summary, highlights },
    badges, article_url, message: "‘" + title + "’ 기사가 발행 대기 상태로 준비되었습니다.",
    note: "Vercel 서버리스는 상태가 없으므로 영구 저장은 브라우저 localStorage 또는 KV/Supabase 연동이 필요합니다."
  });
};
