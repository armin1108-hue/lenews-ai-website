const { E, send, body } = require("./_lib.js");
module.exports = function (req, res) {
  const data = body(req);
  const org = String(data.org || "").trim(), contact = String(data.contact || "").trim();
  if (!org || !contact) return send(res, 400, { ok: false, error: "기관명과 연락처를 입력해 주세요." });
  send(res, 200, {
    ok: true, id: Math.floor(Date.now() / 1000) % 1000000,
    message: "참여·상담 신청이 접수되었습니다. 담당자가 확인 후 연락드립니다.",
    received: { org: org.slice(0, 80), name: String(data.name || "").slice(0, 40), contact: contact.slice(0, 60), kind: String(data.kind || "").slice(0, 60), message: String(data.message || "").slice(0, 600) },
    created_at: E.nowIso(), note: "서버리스 확장 예시 응답 — 운영에서는 메일·DB로 접수하도록 연결하세요."
  });
};
