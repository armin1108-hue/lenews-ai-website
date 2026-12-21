/* Vercel 서버리스 확장용 공용 모듈 — 브라우저와 같은 엔진(assets/engine.js)·데이터(data/lenews-data.js)를 재사용합니다. */
const DATA = require("../data/lenews-data.js");
const E = require("../assets/engine.js");

function send(res, code, obj) {
  res.statusCode = code;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(obj));
}
function body(req) {
  try {
    if (typeof req.body === "string") return JSON.parse(req.body || "{}");
    return req.body || {};
  } catch (e) { return {}; }
}
function query(req) {
  const u = new URL(req.url || "/", "https://lenews.local");
  const q = {};
  u.searchParams.forEach((v, k) => { q[k] = v; });
  return q;
}
module.exports = { DATA, E, send, body, query };
