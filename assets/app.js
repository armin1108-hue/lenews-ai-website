/* ═══════════════════════════════════════════════════════════════════════
   국토환경뉴스 · 국토환경TV AI 신문방송 웹/앱 — 프런트엔드 (정적 배포판)
   데이터: data/lenews-data.js (lenews.kr 공개 기사 23건 + 공개 피드 스냅샷)
   엔진: assets/engine.js (검색 RAG · 뉴스룸 CMS · 적합도 필터 · NotebookLM 도우미)
   상태: 브라우저 localStorage (발행 기사 · 응원 후원 · 검수 대기열 · 상담 접수)
   ═══════════════════════════════════════════════════════════════════════ */
(function () {
  "use strict";
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const E = window.LenewsEngine;
  const SEED = window.LENEWS_SEED;
  const LS_KEY = "lenews-web.v1";
  const won = (n) => "₩" + Number(n || 0).toLocaleString("ko-KR");
  const pad2 = (n) => String(n).padStart(2, "0");

  /* ── 상태 영속화 ─────────────────────────────── */
  function blankPersist() {
    return { published: [], extraQueue: [], queueOverride: {}, supports: [], inquiries: [], last_ingest: null, seq: { article: 0, queue: 0, support: 0, inquiry: 0 } };
  }
  function loadPersist() {
    try {
      const p = JSON.parse(localStorage.getItem(LS_KEY) || "null");
      if (p && typeof p === "object") return Object.assign(blankPersist(), p, { seq: Object.assign({ article: 0, queue: 0, support: 0, inquiry: 0 }, p.seq || {}) });
    } catch (e) { /* ignore */ }
    return blankPersist();
  }
  let PERSIST = loadPersist();
  function savePersist() { try { localStorage.setItem(LS_KEY, JSON.stringify(PERSIST)); } catch (e) { /* ignore */ } }

  const DATA = {
    meta: SEED.meta, sections: SEED.sections || ["전체"],
    articles: [], queue: [], recent_ingest: [], feedSnapshot: SEED.feedSnapshot || [], sources: SEED.sources || [],
    supports: [], inquiries: [], last_ingest: null
  };
  let ALL_QUEUE = [];

  function rebuildData() {
    const seedArts = (SEED.articles || []).map(a => Object.assign({}, a));
    const seen = new Set(seedArts.map(a => a.slug));
    const pub = (PERSIST.published || []).filter(a => !seen.has(a.slug)).map(a => Object.assign({}, a));
    DATA.articles = seedArts.concat(pub);
    DATA.articles.sort((a, b) => String(b.published_at || "").localeCompare(String(a.published_at || "")) || (b.id || 0) - (a.id || 0));
    const q = (SEED.queue || []).map(it => Object.assign({}, it)).concat((PERSIST.extraQueue || []).map(it => Object.assign({}, it)));
    ALL_QUEUE = q;
    for (const it of q) {
      const ov = PERSIST.queueOverride[it.id];
      if (ov) { it.status = ov.status; if (ov.article_id != null) it.article_id = ov.article_id; }
    }
    DATA.queue = q.filter(it => it.status === "pending").sort((a, b) => (b.score || 0) - (a.score || 0) || b.id - a.id);
    DATA.recent_ingest = q.filter(it => it.status === "published").sort((a, b) => b.id - a.id).slice(0, 12);
    DATA.supports = PERSIST.supports || [];
    DATA.inquiries = PERSIST.inquiries || [];
    DATA.last_ingest = PERSIST.last_ingest || (SEED.meta && SEED.meta.last_ingest) || null;
    PERSIST.seq.article = Math.max(PERSIST.seq.article || 0, 0, ...DATA.articles.map(a => a.id || 0));
    PERSIST.seq.queue = Math.max(PERSIST.seq.queue || 0, 0, ...q.map(it => it.id || 0));
    PERSIST.seq.support = Math.max(PERSIST.seq.support || 0, 0, ...DATA.supports.map(s => s.id || 0));
    PERSIST.seq.inquiry = Math.max(PERSIST.seq.inquiry || 0, 0, ...DATA.inquiries.map(i => i.id || 0));
    S.research = null;
  }

  const S = {
    mod: "portal", section: "전체", openId: null,
    cardSummary: new Set(), cardMark: new Set(),
    detail: { summary: true, marks: false, tv: true, badge: true },
    level: 1, generated: null, chosenTitle: 0, published: null,
    research: null, ingestRun: null,
    supAmount: 5000, supMsg: "",
    nbTab: "info", nbTarget: "current", leadInit: false
  };

  const SAMPLE_MEMO = "아름다운학교운동본부는 2026년 12월 17일 오후 2시 고려대학교 백주년기념관에서 제27회 아름다운학교 대상 및 제5회 기후변화 대응 ESG경영대상 시상식을 개최했다.\n이번 시상식에서는 교육기관 28개 기관과 ESG경영 우수기관 12개 기관 등 총 40개 기관이 수상의 영예를 안았다.\n교육부장관상에는 도안초등학교, 부산개성중학교, 청원여자중학교가, 기후에너지환경부장관상에는 양도중학교가 수상했다.\n고려대학교 지속가능원이 ESG경영대상 대상을 받았고, 국토환경뉴스는 수상기관의 우수 교육활동과 ESG 실천사례를 기사와 영상으로 확산할 예정이다.\n아름다운학교운동본부 이인규 상임대표는 \"아이들의 오늘을 바꾸는 작은 실천이 미래교육의 큰 씨앗이 된다\"고 밝혔다.";

  const LEVELS = [
    { n: 1, t: "1단계 · 입문·현장형", s: "초안·제목·태그", f: "현장 사진·메모·보도자료 입력 → AI가 기사 초안·제목·태그를 자동 생성해 취재 진입장벽을 낮춥니다." },
    { n: 2, t: "2단계 · 활용·멀티형", s: "요약·형광펜·영상·영문", f: "기사 1건을 AI로 3줄 요약·형광펜·영문 요약·국토환경TV(Vids) 숏폼 영상 대본까지 확장 제작합니다." },
    { n: 3, t: "3단계 · 심층·데이터형", s: "아카이브·ESG 지표", f: "자사 아카이브 교차 검증과 ESG 지표 구조화로 심층 기획 보도와 팩트체크를 뒷받침합니다." },
    { n: 4, t: "4단계 · 데스크·총괄형", s: "팩트체크·승인·컨설팅", f: "환각·팩트 체크리스트, 최종 발행 승인, 기관 홍보 컨설팅을 총괄합니다." }
  ];
  const SERVICES = [
    ["①", "소속기관 홍보기자 양성교육", "지자체·기관·기업·학교 홍보 담당자와 학생·시민 기자를 대상으로 AI 기사 작성·영상 제작·팩트체크를 위탁 교육합니다. 한국교육연구소 <b>AI활용능력 1·2급</b> 자격증(동영상 10차시 + 대면 6시간)과 연계되며, <b>A트랙(기관 파견 홍보기자)</b>과 기관 예산 없이 도전하는 <b>B트랙(수익공유 독립·청년기자)</b>으로 운영합니다."],
    ["②", "홍보·광고 대행", "참여 기관·기업의 정책·ESG·교육혁신 성과를 국토환경뉴스 지면, AI 3줄 요약, 영문 기사, 국토환경TV 숏폼으로 패키징해 유료 홍보·광고로 집행합니다. 배너·기사형 기획보도·영상 패키지·기관 연간 패키지 단가는 아래 <b>시장가 단가표</b>를 참고하세요."],
    ["③", "기사 작성 디지털 배지", "기사 작성·발행 실적에 따라 ‘AI 홍보기자·미디어 리터러시’ 디지털 배지(Open Badges 3.0)를 발급해 지속 기고 동기를 부여합니다."],
    ["④", "기사 증빙 기반 활동 인증 배지", "기사에 담긴 실제 ESG·탄소중립·봉사·교육혁신 활동을 <b>국토환경뉴스 기사 원문 링크(Evidence URL)</b>로 증빙하는 활동 인증 디지털 배지입니다. 포트폴리오·기관 ESG 증빙에 활용합니다."],
    ["⑤", "AI·지속가능성 이벤트", "국토환경뉴스 아카이브와 기후위기·아름다운학교 사례를 활용한 AI 콘텐츠 창작대회, ESG 챌린지, 포럼을 정례화합니다."],
    ["⑥", "4단계 AI 직무 배분 + 기사·영상 동시 제작", "기자 역량에 따라 1~4단계 AI 직무를 배분하고, 같은 취재로 기사와 국토환경TV 유튜브 영상을 동시에 제작·상호 연계합니다."]
  ];

  /* A트랙 — 기관 파견 홍보기자 (확정 요금 · 소속기관 납부 전제, VAT 별도) */
  const FEE_TRACKS = [
    { tag: "A트랙 · 수습기자", sub: "수습기자증 → 인턴 6개월", total: "320,000", totalNote: "1인 · 6개월 기준",
      rows: [
        { name: "블록체인 수습기자증 (디지털 배지)", desc: "발급비(1회) · 소속기관 납부 전제", price: "50,000", note: "원" },
        { name: "AI활용교육 2급 자격증 과정", desc: "동영상 10차시 + 대면 6시간", price: "150,000", note: "원" },
        { name: "인턴실습 6개월 월회비", desc: "소속기관 납부 전제", price: "20,000", note: "원 / 월 · 6개월 120,000원" }
      ] },
    { tag: "A트랙 · 정식기자", sub: "정식기자증 → AI활용교육 1급", total: "560,000", totalNote: "1인 · 연간 기준",
      rows: [
        { name: "블록체인 정식기자증 (디지털 배지)", desc: "월회비 · 소속기관 납부 전제", price: "30,000", note: "원 / 월 · 연 360,000원" },
        { name: "AI활용교육 1급 자격증 과정", desc: "동영상 10차시 + 대면 6시간", price: "200,000", note: "원" }
      ] }
  ];

  /* B트랙 — 수익공유 독립·청년기자 (오마이뉴스형 후원 + 광고 R/S + 2단계 협동조합) */
  const B_TRACK = {
    title: "B트랙 · 수익공유 독립·청년기자",
    sub: "기관 예산 없이 시작 — 독자 후원 85% 정산 · 광고 R/S 20~30% · 2단계 협동조합",
    lead: "개인 참여자의 진입장벽을 낮추기 위해 <b>일정 기사·영상 실적 달성 시 교육비 환급·장학</b>을 제공하고, 오마이뉴스형 독자 후원과 광고 유치 인센티브, 2단계 협동조합 거버넌스로 이어지는 3대 수익 공유 모델을 운영합니다.",
    cards: [
      { tagline: "REVENUE SHARE ①", title: "오마이뉴스형 「이 기자 응원하기」", big: "85%",
        desc: "<b>결제 수수료를 제외한 응원금 85%</b>를 작성 기자에게 직접 정산합니다.",
        bullets: ["독자 응원 1,000 / 5,000 / 10,000 / 30,000원", "정식기자 승격 후 기사+영상 연계 발행 건당 기본 원고료·성과급", "응원 누적·정산 내역은 기사 화면에서 투명하게 확인"] },
      { tagline: "REVENUE SHARE ②", title: "홍보·광고 유치 영업 인센티브", big: "20~30%",
        desc: "기자가 직접 연결한 기획보도·국토환경TV 패키지·연간 회원 계약 매출의 <b>20~30%를 기자에게 배분</b>합니다.",
        bullets: ["기사형 기획보도 · TV 영상 패키지 · 배너 · 기관 연간 회원", "직접 유치 계약일수록 높은 배분율(20→30%)", "수습·청년기자도 실적에 따라 즉시 참여"] },
      { tagline: "GOVERNANCE ③", title: "2단계 협동조합형 거버넌스", big: "2단계",
        desc: "1단계(1~2년차)에는 국토환경뉴스가 플랫폼·AI·영업을 책임지고, 흑자 안착 후 실적을 올린 정식기자에게 <b>조합원·배당 자격</b>을 부여합니다.",
        bullets: ["1단계: 후원·원고료·R/S 파트너로 참여", "2단계: 하이브리드 협동조합으로 전환", "정식기자 실적 기준: 발행·유치·정산 기여도"] }
    ],
    roadmap: [
      { b: "STAGE 1 · 1~2년차", h5: "하이브리드 플랫폼 참여", p: "국토환경뉴스가 플랫폼·AI·영업·정산을 책임집니다. 기자는 후원 85% 정산, 기사·영상 원고료, 광고 R/S(20~30%) 파트너로 참여하며, 수습 6개월 32만 원·정식 연 56만 원의 A트랙 요금과 별개로 기관 예산 없이 시작할 수 있습니다." },
      { b: "STAGE 2 · 흑자 안착 후", h5: "협동조합 조합원·배당", p: "일정 실적(발행 건수·유치 실적·정산 기여)을 올린 정식기자에게 조합원 자격과 배당 자격을 부여하는 하이브리드 협동조합으로 전환합니다. 의사결정·수익 배분 구조를 기자 공동체가 함께 가져갑니다." }
    ]
  };

  /* 홍보·광고 시장가 단가표 (2026년 12월 조사 · VAT 별도) */
  const RATE_BLOCKS = [
    { title: "배너 광고", unit: "월간 · VAT 별도", sub: "노출 위치별 월 단가 · 3개월 5% / 6개월 10% / 12개월 20% 할인",
      items: [
        { name: "메인 상단 헤드라인", desc: "PC 메인 최상단 · 970×90", price: "500,000", note: "원 / 월", src: "태극뉴스 50만 · 강사뉴스 헤더 20만 · 국방일보 200만" },
        { name: "메인 우측 사이드", desc: "300×250", price: "400,000", note: "원 / 월", src: "태극뉴스 40만 · 강사뉴스 15만" },
        { name: "기사 본문 하단", desc: "728×90", price: "350,000", note: "원 / 월", src: "태극뉴스 35만 · 강사뉴스 15만" },
        { name: "모바일 상단", desc: "320×100", price: "300,000", note: "원 / 월", src: "태극뉴스 30만" },
        { name: "섹션 스폰서", desc: "아름다운학교·ESG·국토·환경 섹션 상단 + 해당 기사 3건 하단", price: "600,000", note: "원 / 월", src: "국방일보·전문지 프리미엄 구좌(100~200만)의 중간 수준" }
      ] },
    { title: "기사형 기획보도", unit: "건당 · VAT 별도", sub: "광고 표시를 분리해 기사와 광고를 구분합니다",
      items: [
        { name: "보도자료 게재", desc: "제공 원고 편집·게재 + AI 3줄 요약·형광펜", price: "150,000", note: "원 / 건", src: "태극뉴스 10만 · 강사뉴스 5~9만 · 뉴스온 중급 16.5만" },
        { name: "기획보도", desc: "취재·작성·사진 + AI 3줄 요약·형광펜·영문 요약", price: "400,000", note: "원 / 건", src: "태극뉴스 홍보기사 30만 · 뉴스온 프리미엄 27.5만 · 언론홍보 건별 100만(가정)" },
        { name: "심층 기획·ESG 데이터형", desc: "3단계 AI 아카이브 교차검증·ESG 지표 구조화 포함", price: "600,000", note: "원 / 건", src: "건축사신문 홍보기사 150~200만 · 동아사이언스 기사 2p 400~500만" },
        { name: "인터뷰·현장 르포", desc: "현장 취재·인물 인터뷰 기사", price: "500,000", note: "원 / 건", src: "언론홍보 인터뷰·현장 취재 시장가" }
      ] },
    { title: "국토환경TV 영상 + 기사 연계", unit: "편·건당 · VAT 별도", sub: "유튜브 영상과 기사 원문을 서로 링크합니다",
      items: [
        { name: "숏폼 1편", desc: "30~60초 세로형 · AI 대본·자막·썸네일", price: "300,000", note: "원 / 편", src: "크몽 평균 13만 · 쿼이 20~80만 · 아이엔AI 편당 59만" },
        { name: "유튜브 영상 1편", desc: "3~5분 · 현장 취재·편집·자막", price: "1,000,000", note: "원 / 편", src: "쿼이 인터뷰 100~300만 · 플래넘 49만(AI) · 크몽 55~330만" },
        { name: "기사+영상 연계 패키지", desc: "기사 1건 + 숏폼 1편 + 기사↔유튜브 상호 링크·설명란·고정댓글", price: "1,500,000", note: "원 / 건", src: "기사형 광고 40만 + 숏폼 30만 + 제작·연계 운영" },
        { name: "TV 롱폼 패키지", desc: "유튜브 1편 + 기사 1건 + 숏폼 2편", price: "2,500,000", note: "원 / 건", src: "촬영 포함 유튜브 100~300만 + 숏폼 2편" },
        { name: "월간 TV 패키지", desc: "숏폼 4편 + 기사 4건 + 배너 1개월", price: "2,000,000", note: "원 / 월", src: "턴키하우스 라이트 150만 · 아이엔AI 운영 190만" }
      ] },
    { title: "기관 연간 회원·홍보 패키지", unit: "연간 · VAT 별도", sub: "단품 합산 대비 25~43% 할인",
      items: [
        { name: "기관 회원 (기본)", desc: "AI 3줄 요약·영문 기사 4건 + 활동 인증 배지 10건", price: "1,200,000", note: "원 / 년", src: "학교·소규모 기관" },
        { name: "기관 홍보 회원 (표준)", desc: "기사 8건(기획보도 2건) + 숏폼 4편 + 배너 3개월 + 배지 30건", price: "3,000,000", note: "원 / 년", src: "지자체·기업·대학" },
        { name: "기관 홍보 프리미엄", desc: "기사 12건(기획 4건) + 유튜브 2편 + 숏폼 8편 + 배너 6개월 + 성과리포트 + 홍보기자 교육 2명 + 배지 50건", price: "6,000,000", note: "원 / 년", src: "ESG 공시·사회공헌 기관" },
        { name: "지자체·공공기관 언론홍보 연간", desc: "기사·영상·교육·배지·모니터링 맞춤 구성", price: "20,000,000", note: "원~ / 년", src: "광주시 언론홍보 전략사업 6,000만 · 우체국물류지원단 3,005만" }
      ] }
  ];

  function feeHubHTML() {
    const cards = FEE_TRACKS.map(t => `
      <article class="fee-card">
        <header class="fee-head">
          <div><span class="fee-tag">${esc(t.tag)}</span><h4>${esc(t.sub)}</h4></div>
          <div class="fee-sum"><b>${esc(t.total)}</b><small>${esc(t.totalNote)}</small></div>
        </header>
        <ul class="fee-rows">
          ${t.rows.map(r => `<li class="fee-row"><div><span class="fr-name">${esc(r.name)}</span><span class="fr-desc">${esc(r.desc)}</span></div><div class="fr-price">${esc(r.price)}<small>${esc(r.note)}</small></div></li>`).join("")}
        </ul>
      </article>`).join("");
    const bCards = B_TRACK.cards.map(c => `
      <article class="b-card">
        <span class="tagline">${esc(c.tagline)}</span>
        <h4>${esc(c.title)}</h4>
        <span class="big">${esc(c.big)}</span>
        <p>${c.desc}</p>
        <ul>${c.bullets.map(b => `<li>${esc(b)}</li>`).join("")}</ul>
      </article>`).join("");
    const roadmap = B_TRACK.roadmap.map(r => `<div class="road-step"><b>${esc(r.b)}</b><h5>${esc(r.h5)}</h5><p>${esc(r.p)}</p></div>`).join("");
    const rates = RATE_BLOCKS.map(b => `
      <div class="rate-block">
        <h4>${esc(b.title)} <small>${esc(b.unit)}</small></h4>
        <p class="rate-sub">${esc(b.sub)}</p>
        <div class="rate-list">
          ${b.items.map(it => `<div class="rate-row"><div><span class="rr-name">${esc(it.name)}</span><span class="rr-desc">${esc(it.desc)}</span><span class="rr-src">근거: ${esc(it.src)}</span></div><div class="rr-price">${esc(it.price)}<small>${esc(it.note)}</small></div></div>`).join("")}
        </div>
      </div>`).join("");
    return `
      <div class="hub-block" id="feeSec">
        <h3 class="hub-title">A트랙 · 기관 파견 홍보기자 요금표 <small>소속기관 납부 전제 · VAT 별도</small></h3>
        <p class="hub-note">한국교육연구소 AI활용교육(동영상 10차시 + 대면 6시간)과 아름다운학교운동본부 블록체인 기자증(디지털 배지)을 묶은 두 단계 트랙입니다.</p>
        <div class="fee-grid">${cards}</div>
      </div>
      <div class="hub-block" id="trackBSec">
        <h3 class="hub-title">B트랙 · 수익공유 독립·청년기자 <small>${esc(B_TRACK.sub)}</small></h3>
        <div class="track-b">
          <p class="lead-line">${B_TRACK.lead}</p>
          <div class="b-cards">${bCards}</div>
          <div class="roadmap">${roadmap}</div>
        </div>
      </div>
      <div class="hub-block" id="rateSec">
        <h3 class="hub-title">홍보·광고 시장가 단가표 <small>2026년 12월 국내 시장 조사 기준 · VAT 별도</small></h3>
        <p class="hub-note">국내 인터넷신문·전문지 배너, 기사형 광고, 유튜브·숏폼 제작·운영 대행의 공개 단가를 조사해 국토환경뉴스·국토환경TV에 맞게 책정했습니다. 3개월 5% · 6개월 10% · 12개월 20% 장기계약 할인을 적용할 수 있습니다.</p>
        ${rates}
        <details class="src-details"><summary>시장 단가 조사 근거 보기</summary>
          <ul class="src-ul">
            <li><b>배너</b> — 강사뉴스(교육 인터넷신문) 월 15~20만, 태극뉴스(지역 인터넷신문) 월 30~50만, 국방일보 월 100~200만, 건축사(월간 전문지) 월 130~200만, 경인일보 400~1,000만, 전자신문 700~1,500만, 아시아투데이 800~2,000만.</li>
            <li><b>기사형 광고</b> — 태극뉴스 홍보기사 30만·보도자료 10만, 강사뉴스 5~9만, 미디어-X 4.5~10만, 뉴스온(언론홍보 대행) 11~44만, 언론홍보 건별 가정 100만·월 운영 250만.</li>
            <li><b>영상·숏폼</b> — 크몽 숏폼 평균 13만(2~34만+)·유튜브 평균 150만(20~300만+), 쿼이 숏폼 20~80만·인터뷰 100~300만, 플래넘 유튜브 1편 49만(AI), 아이엔AI 쇼츠 10편 590만(편당 59만)·운영 월 190만, 턴키하우스 월 150~480만, 어썸크루미디어 숏폼 100~300만·운영 월 600~1,000만.</li>
            <li><b>기관·언론홍보</b> — 광주시 언론홍보 전략사업 6,000만 원/년, 우체국물류지원단 언론홍보 대행 3,005만 원, 뉴스프론트 패키지 40~200만(6~19회).</li>
          </ul>
        </details>
      </div>`;
  }

  /* ── 공통 도구 ─────────────────────────────── */
  let toastT;
  function toast(msg) {
    const t = $("#toast"); if (!t) return;
    t.textContent = msg; t.classList.add("on");
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 3200);
  }
  function applyMarks(text, highlights) {
    const hs = (highlights || []).filter(h => h && text.indexOf(h) >= 0).sort((a, b) => b.length - a.length);
    if (!hs.length) return esc(text);
    let out = "", i = 0;
    while (i < text.length) {
      let best = -1, bh = null;
      for (const h of hs) { const p = text.indexOf(h, i); if (p >= 0 && (best < 0 || p < best || (p === best && h.length > bh.length))) { best = p; bh = h; } }
      if (best < 0) { out += esc(text.slice(i)); break; }
      out += esc(text.slice(i, best)) + "<mark>" + esc(bh) + "</mark>";
      i = best + bh.length;
    }
    return out;
  }
  function bodyHTML(text, marks, highlights) {
    const paras = String(text || "").split(/\n+/).map(p => p.trim()).filter(Boolean);
    return paras.map(p => "<p>" + (marks ? applyMarks(p, highlights) : esc(p)) + "</p>").join("");
  }
  function firstSentences(text, n) {
    const s = String(text || "").split(/(?<=[.!?])\s+/);
    return s.slice(0, n).join(" ");
  }
  function articleById(id) { return (DATA.articles || []).find(a => a.id === id); }
  function feedTag(a) {
    if (a.source_type === "global" || a.source_type === "gov")
      return '<span class="tag feed">' + (a.source_type === "global" ? "글로벌 자동수집" : "국가기관 자동수집") + "</span>";
    if (a.source_type === "cms") return '<span class="tag feed">AI 뉴스룸 발행</span>';
    return "";
  }
  function supportStats(articleId) {
    const list = (DATA.supports || []).filter(s => s.article_id === articleId);
    return { count: list.length, total: list.reduce((a, s) => a + (Number(s.amount) || 0), 0), share: list.reduce((a, s) => a + (Number(s.share) || 0), 0), list };
  }
  function supportChipHTML(articleId) {
    const st = supportStats(articleId);
    if (!st.count) return "";
    return `<span class="sup-chip" title="오마이뉴스형 원고료 후원"><svg class="glyph"><use href="#i-heart"></use></svg>응원 ${st.count} · ${won(st.total)}</span>`;
  }
  function ob3For(a) {
    const ev = a.source_url && a.source_url.startsWith("http") ? a.source_url : ("https://lenews.kr/ai-newsroom/" + a.slug);
    return {
      "@context": ["https://www.w3.org/ns/credentials/v2", "https://purl.imsglobal.org/spec/ob/v3p0/context-3.0.3.json"],
      type: ["VerifiableCredential", "OpenBadgeCredential"],
      name: "기사 증빙 활동 인증",
      issuer: { id: "https://www.lenews.kr/issuers/lenews-beautiful-school", type: ["Profile"], name: "국토환경뉴스 × 아름다운학교운동본부" },
      validFrom: (a.published_at || "2026-12-21") + "T00:00:00Z",
      credentialSubject: {
        type: ["AchievementSubject"],
        achievement: { id: "https://www.lenews.kr/badges/achievements/activity-evidence", type: ["Achievement"], name: "기사 증빙 활동 인증",
          criteria: { narrative: "국토환경뉴스 기사 원문 링크를 공식 증빙(Evidence URL)으로 제출한 기관·학교·개인에게 발급" } },
        evidence: [{ id: ev, type: ["Evidence"], name: "기사 원문: " + a.title }]
      }
    };
  }

  /* ── 모듈 전환 ─────────────────────────────── */
  function switchMod(mod) {
    S.mod = mod;
    $$(".modtab").forEach(b => b.setAttribute("aria-selected", b.dataset.mod === mod ? "true" : "false"));
    $$(".bottom-nav button").forEach(b => b.setAttribute("aria-selected", b.dataset.mod === mod ? "true" : "false"));
    $$(".view").forEach(v => v.classList.remove("on"));
    const v = $("#view-" + mod); if (v) v.classList.add("on");
    if (mod === "portal") renderPortal();
    if (mod === "research") renderResearch();
    if (mod === "newsroom") renderNewsroom();
    if (mod === "ingest") renderIngest();
    if (mod === "support") renderSupport();
    window.scrollTo({ top: 0, behavior: "auto" });
  }
  $$(".modtab").forEach(b => b.addEventListener("click", () => switchMod(b.dataset.mod)));
  $$(".bottom-nav button").forEach(b => b.addEventListener("click", () => switchMod(b.dataset.mod)));

  /* ── ① 독자 포털 ─────────────────────────────── */
  function renderSectionBar() {
    const sections = DATA.sections || ["전체"];
    const countOf = (s) => s === "전체" ? DATA.articles.length : DATA.articles.filter(a => a.section === s).length;
    $("#sectionBar").innerHTML = sections.map(s =>
      `<button class="secbtn" type="button" data-sec="${esc(s)}" aria-pressed="${s === S.section}">${esc(s)}<small>${countOf(s)}</small></button>`).join("");
    $$("#sectionBar .secbtn").forEach(b => b.addEventListener("click", () => { S.section = b.dataset.sec; S.openId = null; renderPortal(); }));
  }
  function openArticle(id) {
    S.openId = Number(id); S.detail = { summary: true, marks: false, tv: true, badge: true };
    S.supMsg = ""; S.supAmount = 5000;
    renderPortal(); window.scrollTo({ top: 0, behavior: "auto" });
  }
  function renderPortal() {
    renderSectionBar();
    if (S.openId != null) {
      if (articleById(S.openId)) { renderDetail(S.openId); return; }
      S.openId = null;
    }
    $("#portalIndex").hidden = false;
    $("#articleDetail").hidden = true;
    const list = (DATA.articles || []).filter(a => S.section === "전체" || a.section === S.section);
    if (!list.length) {
      $("#portalLead").innerHTML = "";
      $("#portalClips").innerHTML = '<div class="empty-note">이 면에는 아직 기사가 없습니다. AI 뉴스룸에서 발행하거나 글로벌 자동 수집을 실행해 보세요.</div>';
      return;
    }
    /* 리드 기사: 자사 취재(lenews) 기사를 우선하되, 없으면 첫 기사 */
    const leadIdx = Math.max(0, list.findIndex(a => a.source_type === "lenews"));
    const lead = list[leadIdx];
    const rest = list.filter(x => x.id !== lead.id);
    if (!S.leadInit) { S.leadInit = true; S.cardSummary.add(lead.id); }
    const sumOn = S.cardSummary.has(lead.id);
    $("#portalLead").innerHTML = `
      <article class="lead">
        <div>
          <div class="kicker"><span class="tag">리드 기사</span><span>${esc(lead.section)}</span><span>${esc(lead.published_at)}</span>${feedTag(lead)}${supportChipHTML(lead.id)}</div>
          <button class="hit" type="button" data-open="${lead.id}" aria-label="${esc(lead.title)} 기사 열기">
            <h2>${esc(lead.title)}</h2>
          </button>
          <p class="dek">${esc(lead.dek)}</p>
          <div class="byline"><span>${esc(lead.author)}</span>${lead.source_name && lead.source_name !== lead.author ? '<span>' + esc(lead.source_name) + '</span>' : ''}${lead.badge ? '<span>배지: ' + esc(lead.badge) + '</span>' : ''}</div>
          <div class="tgl-row">
            <button class="tgl" type="button" data-sum="${lead.id}" aria-pressed="${sumOn}"><svg class="glyph"><use href="#i-list"></use></svg>AI 3줄 요약</button>
            <button class="tgl mark" type="button" data-mark="${lead.id}" aria-pressed="${S.cardMark.has(lead.id)}"><svg class="glyph"><use href="#i-pencil"></use></svg>노란 형광펜</button>
            <button class="tgl" type="button" data-open="${lead.id}"><svg class="glyph"><use href="#i-play"></use></svg>국토환경TV 연계${lead.youtube_url ? "" : " 준비 중"}</button>
          </div>
          ${S.cardMark.has(lead.id) ? '<div class="snip">' + applyMarks(firstSentences(lead.body, 3), lead.highlights) + "</div>" : ""}
        </div>
        <aside class="ai-box" aria-label="리드 기사 AI 요약">
          <div class="ai-label">AI DESK — 3줄 핵심 요약</div>
          <h3>${esc(lead.title)}</h3>
          ${sumOn ? ((lead.summary || []).length ? "<ol>" + lead.summary.map(s => "<li>" + esc(s) + "</li>").join("") + "</ol>" : '<p class="tiny">요약이 아직 없습니다.</p>') : '<p class="tiny">요약 숨김 — [AI 3줄 요약] 버튼을 누르면 3줄 핵심 요약이 표시됩니다.</p>'}
          <div class="snip"><b>핵심 팩트</b> — ${(lead.highlights || []).slice(0, 2).map(h => esc(h)).join(" · ") || "표시할 수치 없음"}</div>
          <div class="tgl-row"><button class="btn ghost sm" type="button" data-open="${lead.id}">기사 전문 읽기</button></div>
        </aside>
      </article>`;
    $("#portalClips").innerHTML = rest.map(a => clipHTML(a)).join("") || '<div class="empty-note">이 면의 다른 기사가 아직 없습니다.</div>';
    bindPortalEvents();
  }
  function clipHTML(a) {
    const sumOn = S.cardSummary.has(a.id), markOn = S.cardMark.has(a.id);
    return `<article class="clip">
      <button class="clip-hit" type="button" data-open="${a.id}" aria-label="${esc(a.title)} 기사 열기"></button>
      <div class="kicker"><span class="tag ${a.source_type === "lenews" ? "green" : ""}">${esc(a.section)}</span><span>${esc(a.published_at)}</span>${feedTag(a)}${supportChipHTML(a.id)}</div>
      <h3>${esc(a.title)}</h3>
      <p class="dek">${esc(a.dek)}</p>
      ${sumOn ? '<div class="mini-sum"><ol>' + (a.summary || []).map(s => "<li>" + esc(s) + "</li>").join("") + "</ol></div>" : ""}
      ${markOn ? '<div class="mini-snip">' + applyMarks(firstSentences(a.body, 2), a.highlights) + "</div>" : ""}
      <div class="tgl-row">
        <button class="tgl" type="button" data-sum="${a.id}" aria-pressed="${sumOn}"><svg class="glyph"><use href="#i-list"></use></svg>3줄 요약</button>
        <button class="tgl mark" type="button" data-mark="${a.id}" aria-pressed="${markOn}"><svg class="glyph"><use href="#i-pencil"></use></svg>형광펜</button>
        ${a.youtube_url ? '<button class="tgl" type="button" data-open="' + a.id + '"><svg class="glyph"><use href="#i-play"></use></svg>TV</button>' : ""}
      </div>
      ${a.badge ? '<div class="badge-line"><svg class="glyph" style="width:15px;height:15px"><use href="#i-star"></use></svg>' + esc(a.badge) + "</div>" : ""}
    </article>`;
  }
  function bindPortalEvents() {
    $$("#view-portal [data-open]").forEach(b => b.addEventListener("click", (e) => { e.stopPropagation(); openArticle(b.dataset.open); }));
    $$("#view-portal [data-sum]").forEach(b => b.addEventListener("click", (e) => {
      e.stopPropagation(); const id = Number(b.dataset.sum);
      if (S.cardSummary.has(id)) S.cardSummary.delete(id); else S.cardSummary.add(id); renderPortal();
    }));
    $$("#view-portal [data-mark]").forEach(b => b.addEventListener("click", (e) => {
      e.stopPropagation(); const id = Number(b.dataset.mark);
      if (S.cardMark.has(id)) S.cardMark.delete(id); else S.cardMark.add(id); renderPortal();
    }));
  }
  function tvEmbedSrc(url) {
    const m = String(url || "").match(/(?:v=|youtu\.be\/|embed\/)([\w-]{11})/);
    if (m) return "https://www.youtube.com/embed/" + m[1];
    const q = String(url || "").match(/[?&](?:search_query|q)=([^&]+)/);
    const query = q ? decodeURIComponent(q[1]) : "국토환경TV";
    return "https://www.youtube.com/embed?listType=search&list=" + encodeURIComponent(query);
  }
  function supportBoxHTML(a) {
    const st = supportStats(a.id);
    const amounts = [1000, 5000, 10000, 30000];
    const author = a.author || "국토환경뉴스";
    return `<div class="support-box" id="supportBox">
      <h4><svg class="glyph"><use href="#i-heart"></use></svg><span>이 기자 응원하기</span><small>오마이뉴스형 원고료 후원</small></h4>
      <p class="lead-line"><span class="who">${esc(author)}</span> 기자에게 응원의 한마디와 원고료를 보냅니다. 결제 수수료를 제외한 <b>85%</b>가 작성 기자에게 직접 정산됩니다.</p>
      <div class="sup-amounts" role="group" aria-label="응원 금액 선택">
        ${amounts.map(am => `<button class="sup-amt" type="button" data-amt="${am}" aria-pressed="${S.supAmount === am}">${won(am)}<small>기자 ${won(E.supportShare(am))}</small></button>`).join("")}
      </div>
      <label class="sr" for="supMsg">응원 메시지</label>
      <input class="sup-msg" id="supMsg" type="text" maxlength="120" placeholder="응원 메시지 (선택)" value="${esc(S.supMsg)}">
      <button class="sup-send" type="button" id="supSend"><svg class="glyph"><use href="#i-heart"></use></svg>${won(S.supAmount)} 응원 보내기</button>
      <div class="sup-stats">누적 <b>${st.count}</b>건 · 응원금 <b>${won(st.total)}</b><br><span class="settle">작성 기자 정산(85%) ${won(st.share)}</span> <span class="tiny">· 나머지 15%는 결제 수수료·플랫폼 운영</span>
        ${st.list.length ? `<ul class="sup-recent">${st.list.slice().reverse().slice(0, 3).map(s => `<li>“${esc(s.message || "응원합니다!")}” · ${won(s.amount)} · ${esc(String(s.created_at || "").slice(0, 10))}</li>`).join("")}</ul>` : ""}
      </div>
    </div>`;
  }
  function sendSupport(articleId) {
    const a = articleById(articleId); if (!a) return;
    const amount = Number(S.supAmount) || 0;
    if (!amount) { toast("응원 금액을 선택해 주세요."); return; }
    const msgEl = $("#supMsg"); const msg = (msgEl ? msgEl.value : S.supMsg || "").trim();
    const rec = { id: ++PERSIST.seq.support, article_id: articleId, amount, share: E.supportShare(amount), message: msg.slice(0, 120), created_at: E.nowIso() };
    PERSIST.supports.push(rec); savePersist(); rebuildData();
    S.supMsg = ""; S.supAmount = 5000;
    renderDetail(articleId);
    toast("💛 " + won(amount) + " 응원이 접수되었습니다 — 작성 기자 정산(85%) " + won(rec.share));
  }
  function renderDetail(id) {
    const a = articleById(id);
    if (!a) { S.openId = null; renderPortal(); return; }
    $("#portalIndex").hidden = true;
    const d = $("#articleDetail"); d.hidden = false;
    const dState = S.detail;
    const rel = (DATA.articles || []).filter(x => x.id !== a.id && x.section === a.section).slice(0, 3);
    const tvSrc = a.youtube_url ? tvEmbedSrc(a.youtube_url) : "";
    d.innerHTML = `
      <div class="detail-head">
        <button class="btn ghost sm back" type="button" id="backBtn"><svg class="glyph"><use href="#i-left"></use></svg>지면으로</button>
        <div class="kicker"><span class="tag">${esc(a.section)}</span><span>${esc(a.published_at)}</span><span>${esc(a.author)}</span>${feedTag(a)}${supportChipHTML(a.id)}</div>
        <h2>${esc(a.title)}</h2>
        <p class="dek">${esc(a.dek)}</p>
        <div class="byline"><span>${esc(a.author)}</span>${a.source_name && a.source_name !== a.author ? '<span>' + esc(a.source_name) + '</span>' : ''}
          ${a.source_url && a.source_url.startsWith("http") && a.source_type !== "cms" ? '<a href="' + esc(a.source_url) + '" target="_blank" rel="noopener">원문 보기</a>' : '<span>발행 주소(시연): ' + esc(a.source_url) + "</span>"}
        </div>
        <div class="tgl-row">
          <button class="tgl" type="button" data-dt="summary" aria-pressed="${dState.summary}"><svg class="glyph"><use href="#i-list"></use></svg>AI 3줄 핵심 요약</button>
          <button class="tgl mark" type="button" data-dt="marks" aria-pressed="${dState.marks}"><svg class="glyph"><use href="#i-pencil"></use></svg>AI 노란 형광펜</button>
          <button class="tgl" type="button" data-dt="tv" aria-pressed="${dState.tv}"><svg class="glyph"><use href="#i-play"></use></svg>국토환경TV</button>
          <button class="tgl" type="button" data-dt="badge" aria-pressed="${dState.badge}"><svg class="glyph"><use href="#i-star"></use></svg>활동 인증 배지</button>
        </div>
      </div>
      <div class="detail-grid">
        <div>
          ${dState.summary ? `<div class="ai-box" style="margin-bottom:18px"><div class="ai-label">AI DESK — 3줄 핵심 요약</div><ol>${(a.summary || []).map(s => "<li>" + esc(s) + "</li>").join("")}</ol></div>` : ""}
          <div class="article-body">${bodyHTML(a.body, dState.marks, a.highlights)}</div>
          ${rel.length ? `<div class="related"><h4>같은 면 기사</h4>${rel.map(r => `<button class="rel-item" type="button" data-open="${r.id}">${esc(r.title)}<small>${esc(r.section)} · ${esc(r.published_at)}</small></button>`).join("")}</div>` : ""}
        </div>
        <aside class="detail-side">
          ${supportBoxHTML(a)}
          ${dState.tv ? `<div class="side-box" id="tvBox">
            <h4><svg class="glyph"><use href="#i-play"></use></svg>국토환경TV 연계</h4>
            ${a.youtube_url ? `<iframe class="tv-embed" src="${esc(tvSrc)}" title="${esc(a.youtube_title || "국토환경TV 영상")}" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>
              <p style="margin-top:8px"><a href="${esc(a.youtube_url)}" target="_blank" rel="noopener"><b>유튜브에서 보기</b></a> — 설명란·고정댓글에 <b>이 기사 원문 링크</b>가 자동 삽입되어 기사↔영상이 서로 유입됩니다.</p>
              <p class="tiny">영상이 표시되지 않으면 위 유튜브 링크로 이동하세요.</p>` : `<p>이 기사와 연결된 국토환경TV 영상이 아직 없습니다. AI 뉴스룸에서 기사·영상 숏폼 대본을 함께 만들 수 있습니다.</p>`}
          </div>` : ""}
          ${dState.badge ? `<div class="side-box" id="badgeBox">
            <h4><svg class="glyph"><use href="#i-star"></use></svg>기사 기반 활동 인증 배지</h4>
            <p><b>${esc(a.badge || "기사 증빙 활동 인증")}</b></p>
            <p>기사 원문 링크를 공식 증빙(Evidence URL)으로 삼아 발급되는 디지털 배지입니다. 포트폴리오·기관 ESG 증빙에 쓸 수 있습니다.</p>
            <div class="evidence-url">${esc(a.source_url || "")}</div>
            <details class="jsonbox"><summary>Open Badges 3.0 JSON 미리보기</summary><pre class="json">${esc(JSON.stringify(ob3For(a), null, 2))}</pre></details>
          </div>` : ""}
          <div class="side-box">
            <h4>이 기사 한눈에</h4>
            <p><b>면</b> ${esc(a.section)}　<b>날짜</b> ${esc(a.published_at)}</p>
            <p><b>출처</b> ${esc(a.source_name)}</p>
            ${(a.tags || []).length ? '<p class="tiny">태그: ' + a.tags.map(esc).join(" · ") + "</p>" : ""}
            ${(a.highlights || []).length ? '<p class="tiny">형광펜 대상: ' + a.highlights.map(esc).join(" · ") + "</p>" : ""}
          </div>
        </aside>
      </div>`;
    $("#backBtn").addEventListener("click", () => { S.openId = null; renderPortal(); window.scrollTo({ top: 0, behavior: "auto" }); });
    $$("#articleDetail [data-dt]").forEach(b => b.addEventListener("click", () => {
      const k = b.dataset.dt; S.detail[k] = !S.detail[k]; renderDetail(id);
    }));
    $$("#articleDetail [data-open]").forEach(b => b.addEventListener("click", () => openArticle(b.dataset.open)));
    $$("#articleDetail .sup-amt").forEach(b => b.addEventListener("click", () => { S.supAmount = Number(b.dataset.amt); renderDetail(id); }));
    const msgEl = $("#supMsg"); if (msgEl) msgEl.addEventListener("input", () => { S.supMsg = msgEl.value; });
    const sendBtn = $("#supSend"); if (sendBtn) sendBtn.addEventListener("click", () => sendSupport(id));
  }

  /* ── ② AI 지식검색 ─────────────────────────────── */
  const SUGGESTED = ["아름다운학교대상 수상 결과는?", "기후위기·탄소중립 기사 요약", "청소년 기자단 모집 일정", "ESG경영대상 수상 기관은?", "서울 지하철 임단협 타결 내용은?"];
  function renderResearch() {
    const countEl = $("#researchCount");
    if (countEl) countEl.textContent = "자사 기사 " + DATA.articles.length + "건 · 내장 BM25 엔진";
    const chips = $("#qchips");
    if (!chips.dataset.bound) {
      chips.innerHTML = SUGGESTED.map(q => `<button class="chip" type="button" data-q="${esc(q)}">${esc(q)}</button>`).join("");
      chips.dataset.bound = "1";
      $$("#qchips .chip").forEach(c => c.addEventListener("click", () => { $("#qinput").value = c.dataset.q; runSearch(c.dataset.q); }));
      $("#qform").addEventListener("submit", (e) => { e.preventDefault(); const q = $("#qinput").value.trim(); if (q) runSearch(q); });
      $("#syncBtn").addEventListener("click", runSync);
    }
    if (S.research && S.research.query) drawResearch(S.research);
    else { const rb = $("#researchResult"); if (rb) rb.innerHTML = ""; }
  }
  function runSearch(q) {
    const box = $("#researchResult");
    box.innerHTML = '<div class="answer"><div class="ai-label">AI RESEARCH</div><p class="note">자사 기사 원문을 검색·종합하는 중…</p></div>';
    try {
      const res = E.answerFromArticles(DATA.articles, q);
      res.ok = true; res.query = q; res.scope = "국토환경뉴스 자사 기사 원문(내장 아카이브)"; res.article_count = DATA.articles.length;
      S.research = res; drawResearch(res);
    } catch (err) {
      box.innerHTML = '<div class="noanswer">검색 엔진 오류가 발생했습니다. (' + esc(err.message) + ")</div>";
    }
  }
  function drawResearch(d) {
    const box = $("#researchResult");
    if (!d || !d.ok) { box.innerHTML = '<div class="noanswer">질문을 처리하지 못했습니다.</div>'; return; }
    let html = "";
    if (!d.answered) {
      html += `<div class="noanswer"><b>근거 없음 — 답변을 만들지 않았습니다.</b><br>${esc(d.answer)}<br><span class="tiny">${esc(d.note || "")}</span></div>`;
    } else {
      const lines = String(d.answer || "").split("\n").filter(l => l.trim() && !l.startsWith("자사 기사 원문에서 추출한"));
      html += `<div class="answer"><div class="ai-label">AI RESEARCH — 자사 기사 원문 근거 답변 (환각 0%)</div>
        <p class="note">${esc(d.note || "")} · 질문: “${esc(d.query)}”</p>
        ${lines.map(l => '<p class="a-line">' + esc(l).replace(/\[(\d+)\]/g, '<sup class="cite">[$1]</sup>') + "</p>").join("")}
      </div>`;
      html += `<h3 style="font-family:var(--serif);font-size:19px;margin:14px 0 2px">출처 기사</h3>`;
      html += (d.sources || []).map((s, i) => `<button class="src-card" type="button" data-open="${s.id}">
          <div class="kicker"><span class="num">[${i + 1}]</span><span class="tag">${esc(s.section)}</span><span>${esc(s.published_at)}</span><span>일치도 ${s.coverage_pct}%</span></div>
          <h4>${esc(s.title)}</h4>
          <div class="snip">${esc(s.snippet || "")}</div>
        </button>`).join("") || '<div class="empty-note">출처 기사가 없습니다.</div>';
    }
    box.innerHTML = html;
    $$("#researchResult [data-open]").forEach(b => b.addEventListener("click", () => {
      S.mod = "portal"; S.openId = Number(b.dataset.open); S.detail = { summary: true, marks: false, tv: true, badge: true };
      $$(".modtab").forEach(x => x.setAttribute("aria-selected", x.dataset.mod === "portal" ? "true" : "false"));
      $$(".bottom-nav button").forEach(x => x.setAttribute("aria-selected", x.dataset.mod === "portal" ? "true" : "false"));
      $$(".view").forEach(v => v.classList.remove("on")); $("#view-portal").classList.add("on");
      renderPortal(); window.scrollTo({ top: 0, behavior: "auto" });
    }));
  }
  async function runSync() {
    const st = $("#syncStatus"); const btn = $("#syncBtn");
    if (S.syncBusy) return;
    S.syncBusy = true; st.textContent = "lenews.kr 확인 중…"; btn.setAttribute("disabled", "");
    try {
      const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 8000);
      const res = await fetch("https://api.allorigins.win/raw?url=" + encodeURIComponent("https://www.lenews.kr/"), { signal: ctrl.signal });
      clearTimeout(timer);
      if (!res.ok) throw new Error("HTTP " + res.status);
      const html = await res.text();
      const idxnos = []; let m; const re = /articleView\.html\?idxno=(\d+)/g;
      while ((m = re.exec(html))) { const n = Number(m[1]); if (!idxnos.includes(n)) idxnos.push(n); }
      const known = new Set(DATA.articles.map(a => a.idxno).filter(Boolean));
      const todo = idxnos.filter(n => !known.has(n)).slice(0, 2);
      if (!todo.length) { st.textContent = "최신 상태입니다 — 내장 아카이브 " + DATA.articles.length + "건 (lenews.kr 목록 확인)"; return; }
      const added = [];
      for (const n of todo) {
        try {
          const r2 = await fetch("https://api.allorigins.win/raw?url=" + encodeURIComponent("https://www.lenews.kr/news/articleView.html?idxno=" + n));
          if (!r2.ok) continue;
          const page = await r2.text();
          const doc = new DOMParser().parseFromString(page, "text/html");
          const ogt = (doc.querySelector('meta[property="og:title"]') || {}).content || (doc.querySelector('meta[name="title"]') || {}).content || "";
          const ogd = (doc.querySelector('meta[property="og:description"]') || {}).content || "";
          const pt = (doc.querySelector('meta[property="article:published_time"]') || {}).content || "";
          const content = doc.querySelector("#article-view-content-div");
          let body = "";
          if (content) {
            const ps = Array.from(content.querySelectorAll("p")).map(p => p.textContent.trim()).filter(t => t.length >= 25);
            body = (ps.length ? ps : content.textContent.trim().split(/\n+/).filter(t => t.length >= 25)).join("\n\n").slice(0, 6000);
          }
          if (!ogt || body.length < 40) continue;
          const title = ogt.trim(), dek = ogd.trim().slice(0, 200);
          const section = E.guessSection(title + " " + dek + " " + body.slice(0, 600));
          const a = {
            id: ++PERSIST.seq.article, slug: "sync-" + n, idxno: n, section, title, dek, body,
            author: "국토환경뉴스", published_at: (pt || E.today()).slice(0, 10),
            source_url: "https://www.lenews.kr/news/articleView.html?idxno=" + n, source_name: "국토환경뉴스", source_type: "lenews",
            youtube_url: "https://www.youtube.com/results?search_query=" + encodeURIComponent("국토환경TV " + title.slice(0, 40)),
            youtube_title: "국토환경TV 관련 영상", badge: "기사 기반 활동 인증",
            tags: E.keywords(title + " " + body, 5), summary: E.summarize(body), highlights: E.highlightSpans(body, 4)
          };
          PERSIST.published.push(a); added.push(a);
        } catch (e) { /* skip */ }
      }
      if (added.length) { savePersist(); rebuildData(); updateStats(); renderPortal(); }
      st.textContent = added.length ? "lenews.kr에서 새 기사 " + added.length + "건을 수집·반영했습니다." : "새로 반영할 기사가 없습니다 — 내장 아카이브 유지";
      if (added.length) toast("새 기사 " + added.length + "건 반영");
    } catch (e) {
      st.textContent = "동기화 실패 — 내장 아카이브 " + DATA.articles.length + "건 유지 (" + e.message + ")";
    } finally { S.syncBusy = false; btn.removeAttribute("disabled"); }
  }

  /* ── ③ AI 뉴스룸 ─────────────────────────────── */
  function renderNewsroom() {
    const lb = $("#levelBox");
    if (!lb.dataset.bound) {
      lb.innerHTML = LEVELS.map(l => `<button class="lvl" type="button" data-lvl="${l.n}" aria-pressed="${l.n === S.level}"><b>${esc(l.t.split(" · ")[0])} ${esc(l.t.split(" · ")[1])}</b><span>${esc(l.s)}</span></button>`).join("");
      lb.dataset.bound = "1";
      $$("#levelBox .lvl").forEach(b => b.addEventListener("click", () => { S.level = Number(b.dataset.lvl); saveStore("lenews.level", String(S.level)); renderNewsroom(); refreshPrompt(); }));
      const savedLvl = loadStore("lenews.level"); if (savedLvl && [1, 2, 3, 4].includes(Number(savedLvl))) S.level = Number(savedLvl);
      const memo = $("#memoInput");
      const saved = (() => { try { return sessionStorage.getItem("lenews.memo"); } catch (e) { return null; } })();
      memo.value = saved != null ? saved : SAMPLE_MEMO;
      memo.addEventListener("input", () => { try { sessionStorage.setItem("lenews.memo", memo.value); } catch (e) { /* */ } });
      $("#sampleBtn").addEventListener("click", () => { $("#memoInput").value = SAMPLE_MEMO; try { sessionStorage.setItem("lenews.memo", SAMPLE_MEMO); } catch (e) { /* */ } refreshPrompt(); });
      $("#genBtn").addEventListener("click", runGenerate);
      $("#promptRefresh").addEventListener("click", refreshPrompt);
      $("#promptCopy").addEventListener("click", () => { refreshPrompt(); copyText($("#aiStudioPrompt").textContent, "Google AI Studio 프롬프트를 복사했습니다."); });
      $("#geminiBtn").addEventListener("click", runGemini);
      const savedKey = loadStore("lenews-web.geminiKey"); if (savedKey) $("#aiKey").value = savedKey;
    }
    $$("#levelBox .lvl").forEach(b => b.setAttribute("aria-pressed", Number(b.dataset.lvl) === S.level ? "true" : "false"));
    const L = LEVELS.find(l => l.n === S.level);
    $("#levelFocus").innerHTML = "<b>" + esc(L.t) + "</b> — " + esc(L.f);
    refreshPrompt();
    if (S.generated) drawCmsResult();
  }
  function loadStore(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function saveStore(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* */ } }
  async function copyText(text, okMsg) {
    try { await navigator.clipboard.writeText(text); toast(okMsg || "복사했습니다."); return true; }
    catch (e) {
      try {
        const ta = document.createElement("textarea"); ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
        document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); toast(okMsg || "복사했습니다."); return true;
      } catch (e2) { toast("복사에 실패했습니다."); return false; }
    }
  }
  function refreshPrompt() {
    const el = $("#aiStudioPrompt"); if (!el) return;
    const memo = ($("#memoInput") && $("#memoInput").value.trim()) || "현장 메모를 입력하면 여기에 Google AI Studio용 프롬프트가 만들어집니다.";
    el.textContent = E.buildAiStudioPrompt(memo, S.level);
  }
  function runGenerate() {
    const memo = $("#memoInput").value.trim();
    if (memo.length < 20) { toast("현장 메모를 20자 이상 입력해 주세요."); return; }
    const st = $("#genStatus"); st.textContent = "AI 뉴스룸이 기사·영상·배지를 생성하는 중…";
    const d = E.generateDraft(memo, S.level, $("#ytInput").value.trim(), $("#authorInput").value.trim(), "", DATA.articles);
    if (!d.ok) { st.textContent = d.error || "생성 실패"; return; }
    S.generated = d; S.chosenTitle = 0; S.published = null;
    S.nbTab = "info"; S.nbTarget = "current";
    st.textContent = "생성 완료 — 입력하신 메모의 사실만 사용했습니다. (내장 AI 엔진)";
    drawCmsResult();
    const el = $("#cmsResult"); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  async function runGemini() {
    const key = ($("#aiKey").value || "").trim();
    const st = $("#geminiStatus"); const btn = $("#geminiBtn");
    if (!key) { st.textContent = "Gemini API 키를 입력하거나, 위 프롬프트를 복사해 Google AI Studio에 붙여넣어 주세요."; return; }
    const memo = $("#memoInput").value.trim();
    if (memo.length < 20) { st.textContent = "현장 메모를 20자 이상 입력한 뒤 실행해 주세요."; return; }
    if (!S.generated) runGenerate();
    saveStore("lenews-web.geminiKey", key);
    refreshPrompt();
    st.textContent = "Gemini가 제목·요약·본문을 다듬는 중…"; btn.setAttribute("disabled", "");
    try {
      const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" + encodeURIComponent(key), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ parts: [{ text: $("#aiStudioPrompt").textContent }] }], generationConfig: { responseMimeType: "application/json", temperature: 0.2 } })
      });
      const j = await r.json();
      if (!r.ok) throw new Error((j.error && j.error.message) || ("HTTP " + r.status));
      const txt = ((((j.candidates || [])[0] || {}).content || {}).parts || []).map(p => p.text || "").join("");
      const cleaned = txt.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim();
      const o = JSON.parse(cleaned);
      const d = S.generated;
      if (Array.isArray(o.titles) && o.titles.length) d.titles = o.titles.slice(0, 3);
      if (typeof o.body === "string" && o.body.length > 30) d.body = o.body;
      if (Array.isArray(o.summary) && o.summary.length) d.summary = o.summary.slice(0, 3);
      if (Array.isArray(o.highlights) && o.highlights.length) d.highlights = o.highlights.slice(0, 5);
      if (typeof o.english_summary === "string" && o.english_summary) d.english_summary = o.english_summary;
      if (Array.isArray(o.tags) && o.tags.length) d.tags = o.tags.slice(0, 6);
      if (Array.isArray(o.youtube_script) && o.youtube_script.length) d.youtube.scenes = o.youtube_script;
      if (typeof o.youtube_description === "string" && o.youtube_description) d.youtube.description = o.youtube_description.replace(/\{\{ARTICLE_URL\}\}/g, d.article_url_placeholder);
      d.gemini_refined = true; S.chosenTitle = 0;
      st.textContent = "Gemini 다듬기 완료 — 아래 AI 뉴스룸 결과에 반영했습니다.";
      drawCmsResult(); toast("Gemini로 제목·요약을 다듬었습니다.");
    } catch (e) { st.textContent = "Gemini 연동 실패 — 내장 엔진 결과를 그대로 사용합니다. (" + e.message + ")"; }
    finally { btn.removeAttribute("disabled"); }
  }
  function drawCmsResult() {
    const d = S.generated; if (!d) return;
    const box = $("#cmsResult");
    const ex = d.extras || {};
    const titles = d.titles || [];
    const chosen = titles[S.chosenTitle] || titles[0] || "";
    let html = `<div class="result-sheet">
      <div class="kicker"><span class="tag">AI 뉴스룸 생성 결과</span><span>${esc(d.level_info.name)}</span><span>추천 면: ${esc(d.section)}</span>${d.gemini_refined ? '<span class="tag feed">Gemini 다듬기 반영</span>' : ""}</div>
      <h3>${esc(chosen)}</h3>
      <p class="tip">${esc(d.note || "")}</p>

      <div class="block"><h4>① 추천 제목 3종 <span class="hint">하나를 골라 발행 제목으로 씁니다</span></h4>
        ${titles.map((t, i) => `<label class="title-opt"><input type="radio" name="ttl" value="${i}" ${i === S.chosenTitle ? "checked" : ""}><span><b>${esc(t)}</b><small>${["사실 중심", "핵심 수치 중심", "각도·인용 중심"][i] || "대안"}</small></span></label>`).join("")}
      </div>

      <div class="block"><h4>② 정제된 기사 본문 + AI 노란 형광펜 <span class="hint">형광펜 ${(d.highlights || []).length}곳</span></h4>
        <div class="tgl-row" style="margin-top:0;margin-bottom:10px">
          <button class="tgl mark" type="button" id="cmsMarkBtn" aria-pressed="false">형광펜 미리보기</button>
        </div>
        <div class="body-box" id="cmsBody">${bodyHTML(d.body, false, d.highlights)}</div>
      </div>

      <div class="block"><h4>③ AI 3줄 요약</h4><ol class="sum-list">${(d.summary || []).map(s => "<li>" + esc(s) + "</li>").join("")}</ol></div>

      <div class="block"><h4>④ 국토환경TV(Vids) 유튜브 영상 대본 · 설명란</h4>
        <p style="margin:0 0 6px"><b>영상 제목</b> ${esc(d.youtube.video_title)}</p>
        <table class="script-table"><thead><tr><th>구간</th><th>내레이션</th></tr></thead><tbody>
          ${(d.youtube.scenes || []).map(s => `<tr><td class="t">${esc(s.t)}</td><td>${esc(s.text)}</td></tr>`).join("")}
        </tbody></table>
        <details class="jsonbox" open><summary>유튜브 설명란 (기사 원문 링크 자동 삽입)</summary><div class="desc-box">${esc(d.youtube.description)}</div></details>
        <details class="jsonbox"><summary>고정댓글 추천</summary><div class="desc-box">${esc(d.youtube.pinned_comment)}</div></details>
      </div>

      <div class="block"><h4>⑤ 영문 요약본 <span class="hint">AI auto-draft · 해외 독자·포털 송출용</span></h4>
        <div class="desc-box">${esc(d.english_summary)}</div>
      </div>

      <div class="block"><h4>⑥ 디지털 배지 2종 <span class="hint">기사 작성 배지 + 기사 링크 증빙 활동 인증 배지 (Open Badges 3.0)</span></h4>
        <div class="badge-grid">
          ${(d.badges || []).map(b => `<div class="badge-card">
            <div class="b-top"><div><span class="b-kind">${esc(b.kind)}</span><h5>${esc(b.name)}</h5></div><div class="badge-seal">OB<br>3.0</div></div>
            <p>${esc(b.criteria)}</p>
            <div class="evidence-url">Evidence: ${esc(b.evidence)}</div>
            <details class="ob3-details"><summary>Open Badges 3.0 JSON 미리보기</summary><pre class="json">${esc(JSON.stringify(b.ob3, null, 2))}</pre></details>
          </div>`).join("")}
        </div>
        <p class="tip">※ 발행하면 Evidence URL에 실제 기사 주소가 자동으로 들어갑니다.</p>
      </div>`;

    if (S.level === 1 && ex.tags) html += `<div class="block"><h4>태그 자동 생성 (1단계)</h4><p>${ex.tags.map(t => '<span class="pill ok" style="margin-right:6px">#' + esc(t) + '</span>').join("")}</p></div>`;
    if (S.level >= 3) {
      html += `<div class="block"><h4>자사 아카이브 교차 검증 (3단계)</h4><table class="data-table"><thead><tr><th>관련 기사</th><th>면·날짜</th><th>일치도</th><th>요지</th></tr></thead><tbody>
        ${(ex.archive_check || []).map(a => `<tr><td>${esc(a.title)}</td><td>${esc(a.section)} · ${esc(a.published_at)}</td><td>${a.similarity_pct}%</td><td>${esc(a.point)}</td></tr>`).join("") || '<tr><td colspan="4">관련 아카이브 기사가 없습니다.</td></tr>'}
      </tbody></table>
      <h4 style="margin-top:14px">ESG 지표 구조화 (3단계)</h4>
      <table class="data-table"><thead><tr><th>구분</th><th>추출 지표</th></tr></thead><tbody>
        ${(ex.esg_table || []).map(r => `<tr><td><b>${esc(r.pillar)}</b></td><td>${r.covered ? "" : '<span class="pill wait">보완 필요</span> '}${esc(r.item)}</td></tr>`).join("")}
      </tbody></table>
      <p class="tip">※ 3단계 직무는 자사 아카이브·ESG 지표를 엮은 심층 기획 보도와 팩트체크를 담당합니다.</p></div>`;
    }
    if (S.level >= 4) {
      html += `<div class="block"><h4>환각·팩트 체크리스트 (4단계 데스크)</h4><ul class="check-list">
        ${(ex.fact_check || []).map(c => `<li><span class="box"></span><span><b>${esc(c.item)}</b> — <span class="pill wait">${esc(c.status)}</span><small>${esc(c.detail)}</small></span></li>`).join("")}
      </ul>
      <h4 style="margin-top:14px">기관 홍보 컨설팅 포인트</h4><ul class="sum-list" style="font-family:var(--sans);font-size:15px">${(ex.consulting || []).map(c => "<li>" + esc(c) + "</li>").join("")}</ul></div>`;
    }

    html += `<div class="block" id="notebookBlock"><h4><svg class="glyph"><use href="#i-book"></use></svg>⑦ NotebookLM 다중 제작 도우미 <span class="hint">현재 기사로 인포그래픽 · 엑셀(CSV) · PPT 목차 · 4~8컷 만화 콘티 원클릭 생성</span></h4>
      <label class="field" style="max-width:560px"><span>제작 대상 기사</span>
        <select id="nbTarget">
          <option value="current" ${S.nbTarget === "current" ? "selected" : ""}>지금 생성한 기사 (AI 뉴스룸 결과)</option>
          ${DATA.articles.map(a => `<option value="${a.id}" ${String(a.id) === String(S.nbTarget) ? "selected" : ""}>[${esc(a.section)}] ${esc(a.title)}</option>`).join("")}
        </select></label>
      <div class="subtabs" role="tablist" aria-label="NotebookLM 제작 도구">
        <button class="subtab" role="tab" type="button" data-nbtab="info" aria-selected="${S.nbTab === "info"}"><svg class="glyph"><use href="#i-chart"></use></svg>인포그래픽 구조</button>
        <button class="subtab" role="tab" type="button" data-nbtab="csv" aria-selected="${S.nbTab === "csv"}"><svg class="glyph"><use href="#i-grid"></use></svg>엑셀(CSV) 다운로드</button>
        <button class="subtab" role="tab" type="button" data-nbtab="ppt" aria-selected="${S.nbTab === "ppt"}"><svg class="glyph"><use href="#i-present"></use></svg>PPT 슬라이드 목차</button>
        <button class="subtab" role="tab" type="button" data-nbtab="comic" aria-selected="${S.nbTab === "comic"}"><svg class="glyph"><use href="#i-comic"></use></svg>4~8컷 만화 콘티</button>
      </div>
      <div id="nbPanel" class="tool-panel"></div>
    </div>`;

    html += `<div class="publish-bar">
        <label class="field grow" style="margin:0"><span>발행 면</span>
          <select id="pubSection">${(DATA.sections || []).filter(s => s !== "전체").map(s => `<option ${s === d.section ? "selected" : ""}>${esc(s)}</option>`).join("")}</select></label>
        <button class="btn accent" type="button" id="publishBtn"><svg class="glyph"><use href="#i-upload"></use></svg>시스템에 즉시 발행</button>
      </div>
      <div id="publishOut"></div>
    </div>`;
    box.innerHTML = html;

    $$('input[name="ttl"]', box).forEach(r => r.addEventListener("change", () => { S.chosenTitle = Number(r.value); drawCmsResult(); }));
    const mb = $("#cmsMarkBtn");
    let marksOn = false;
    mb.addEventListener("click", () => { marksOn = !marksOn; mb.setAttribute("aria-pressed", String(marksOn)); $("#cmsBody").innerHTML = bodyHTML(d.body, marksOn, d.highlights); });
    $("#publishBtn").addEventListener("click", publishGenerated);
    const nt = $("#nbTarget"); if (nt) nt.addEventListener("change", () => { S.nbTarget = nt.value; drawNotebook(); });
    $$("#notebookBlock .subtab").forEach(b => b.addEventListener("click", () => { S.nbTab = b.dataset.nbtab; $$("#notebookBlock .subtab").forEach(x => x.setAttribute("aria-selected", x === b ? "true" : "false")); drawNotebook(); }));
    drawNotebook();
    if (S.published) drawPublished();
  }

  /* ── NotebookLM 다중 제작 도우미 ── */
  function nbArticle() {
    if (String(S.nbTarget) !== "current") {
      const a = articleById(Number(S.nbTarget)); if (a) return a;
    }
    const d = S.generated; if (!d) return null;
    const title = (d.titles || [])[S.chosenTitle] || (d.titles || [])[0] || "AI 뉴스룸 기사";
    return {
      id: "current", slug: "ai-newsroom-draft", section: $("#pubSection") ? $("#pubSection").value : d.section,
      title, dek: (d.summary || [])[0] || "", body: d.body, summary: d.summary || [], highlights: d.highlights || [],
      published_at: E.today(), source_url: d.article_url_placeholder, source_name: "국토환경뉴스 AI 뉴스룸"
    };
  }
  function drawNotebook() {
    const panel = $("#nbPanel"); if (!panel) return;
    const a = nbArticle();
    if (!a) { panel.innerHTML = '<p class="tip">먼저 [AI 기사·영상 일괄 생성]을 실행해 주세요.</p>'; return; }
    if (S.nbTab === "info") {
      const inf = E.buildInfographic(a);
      panel.innerHTML = `<h4><svg class="glyph"><use href="#i-chart"></use></svg>인포그래픽 구조 <span class="static-badge">${esc(inf.kicker)}</span></h4>
        <p class="tip">기사 본문의 수치·날짜·기관을 뽑아 카드뉴스·인포그래픽 시트로 바로 옮길 수 있는 구조입니다.</p>
        <div class="info-card" style="margin-top:8px"><span class="no">HEADLINE</span><b>${esc(inf.headline)}</b><small>${esc(inf.lead)}</small></div>
        <div class="info-list">
          ${inf.stats.map(s => `<div class="info-card"><span class="no">STAT ${pad2(s.no)}</span><b>${esc(s.value)}</b><small>${esc(s.context)}</small></div>`).join("") || '<div class="info-card"><span class="no">STAT</span><b>수치 없음</b><small>본문에 강조할 숫자가 없습니다.</small></div>'}
        </div>
        ${inf.timeline.length ? `<h4 style="margin-top:14px">타임라인</h4><ul class="timeline">${inf.timeline.map(t => `<li><b>${esc(t.date)}</b>${esc(t.label)}</li>`).join("")}</ul>` : ""}
        ${inf.orgs.length ? `<h4 style="margin-top:12px">등장 기관·단체</h4><p>${inf.orgs.map(o => '<span class="pill ok" style="margin:0 6px 6px 0">' + esc(o) + "</span>").join("")}</p>` : ""}
        <p class="section-note">${esc(inf.footer)} · ${esc(inf.source_url)}</p>
        <div class="tool-actions"><button class="btn sm" type="button" data-nbact="copy-json"><svg class="glyph"><use href="#i-copy"></use></svg>인포그래픽 구조 JSON 복사</button><span class="static-badge">NotebookLM · Studio 인포그래픽용</span></div>`;
      S._nbData = { type: "json", text: JSON.stringify(inf, null, 2) };
    } else if (S.nbTab === "csv") {
      const rows = E.buildCsvRows(a); const csv = E.toCsv(rows);
      panel.innerHTML = `<h4><svg class="glyph"><use href="#i-grid"></use></svg>엑셀(CSV) 데이터 <span class="static-badge">${rows.length - 1}행 · UTF-8 BOM</span></h4>
        <p class="tip">기사 속 요약·핵심 수치·일정·기관을 구조화한 표입니다. CSV로 내려받아 엑셀·구글 시트에서 바로 열 수 있습니다.</p>
        <div style="overflow-x:auto;max-height:260px;overflow-y:auto;margin-top:8px"><table class="data-table"><thead><tr>${rows[0].map(h => "<th>" + esc(h) + "</th>").join("")}</tr></thead><tbody>${rows.slice(1, 14).map(r => "<tr>" + r.map(c => "<td>" + esc(c) + "</td>").join("") + "</tr>").join("")}</tbody></table></div>
        <div class="tool-actions"><button class="btn sm accent" type="button" data-nbact="csv"><svg class="glyph"><use href="#i-download"></use></svg>CSV(엑셀) 다운로드</button><button class="btn sm ghost" type="button" data-nbact="copy"><svg class="glyph"><use href="#i-copy"></use></svg>CSV 복사</button></div>`;
      S._nbData = { type: "csv", text: csv, filename: "국토환경뉴스_" + (a.slug || "data") + "_데이터.csv" };
    } else if (S.nbTab === "ppt") {
      const slides = E.buildPptOutline(a);
      const text = slides.map(s => `[슬라이드 ${s.no}] ${s.layout} — ${s.title}\n` + s.bullets.map(b => "  • " + b).join("\n") + (s.note ? "\n  ※ 발표자 노트: " + s.note : "")).join("\n\n");
      panel.innerHTML = `<h4><svg class="glyph"><use href="#i-present"></use></svg>PPT 슬라이드 목차 <span class="static-badge">${slides.length}장</span></h4>
        <p class="tip">기관 설명회·세미나·학교 강의용 슬라이드 덱 목차입니다. 슬라이드마다 제목·불릿·발표자 노트를 담았습니다.</p>
        <div class="info-list">
          ${slides.map(s => `<div class="info-card"><span class="no">SLIDE ${pad2(s.no)} · ${esc(s.layout)}</span><b>${esc(s.title)}</b><small>${s.bullets.map(b => "• " + esc(b)).join("<br>")}</small><small style="margin-top:5px;color:var(--ink-3)">발표자 노트: ${esc(s.note)}</small></div>`).join("")}
        </div>
        <div class="tool-actions"><button class="btn sm" type="button" data-nbact="copy"><svg class="glyph"><use href="#i-copy"></use></svg>PPT 목차 복사</button></div>`;
      S._nbData = { type: "text", text };
    } else {
      const c = E.buildComic(a);
      const text = c.title + "\n\n" + c.cuts.map(x => `[컷 ${x.no} · ${x.role}] ${x.scene}\n  내레이션: ${x.narration}\n  대사: ${x.dialogue}\n  이미지 프롬프트: ${x.prompt}`).join("\n\n");
      panel.innerHTML = `<h4><svg class="glyph"><use href="#i-comic"></use></svg>${esc(c.title)}</h4>
        <p class="tip">청소년·시민 독자가 어려운 환경·기후·ESG·교육 기사를 쉽게 읽도록 4~8컷 만화 콘티(장면·대사·이미지 생성 프롬프트)로 변환했습니다.</p>
        <div class="comic-grid">
          ${c.cuts.map(x => `<div class="comic-cut"><div class="cap"><span>컷 ${x.no} · ${esc(x.role)}</span><span>${esc(a.section)}</span></div><div class="art">${esc(x.scene)}</div><div class="txt"><b>${esc(x.narration)}</b><div class="dlg">${esc(x.dialogue)}</div><div class="prompt">IMG: ${esc(x.prompt)}</div></div></div>`).join("")}
        </div>
        <div class="tool-actions"><button class="btn sm" type="button" data-nbact="copy"><svg class="glyph"><use href="#i-copy"></use></svg>만화 콘티 복사</button></div>`;
      S._nbData = { type: "text", text };
    }
    $$("#nbPanel [data-nbact]").forEach(b => b.addEventListener("click", () => nbAction(b.dataset.nbact)));
  }
  function nbAction(act) {
    const d = S._nbData; if (!d) return;
    if (act === "copy") { copyText(d.text, "클립보드에 복사했습니다."); return; }
    if (act === "copy-json") { copyText(d.text, "인포그래픽 구조 JSON을 복사했습니다."); return; }
    if (act === "csv") {
      const blob = new Blob([d.text], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = d.filename || "lenews_data.csv";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      toast("CSV 파일을 내려받았습니다: " + (d.filename || "lenews_data.csv"));
    }
  }

  /* ── 발행 ── */
  function publishGenerated() {
    const d = S.generated; if (!d) return;
    const title = (d.titles || [])[S.chosenTitle] || (d.titles || [])[0] || "";
    const section = $("#pubSection") ? $("#pubSection").value : d.section;
    const draftKey = "draft-" + title + "-" + (d.titles || []).join("|").length;
    const existing = DATA.articles.find(a => a.draft_key && a.draft_key === draftKey);
    if (existing) {
      S.published = { ok: true, duplicate: true, article: existing, message: "이미 발행된 초안입니다.", article_url: existing.source_url };
      drawPublished(); toast("이미 발행된 초안입니다."); return;
    }
    const id = ++PERSIST.seq.article;
    const slug = E.slugify(title, "cms");
    const art = {
      id, slug, idxno: null, section, title, dek: (d.summary || [])[0] || "", body: d.body,
      author: (d.meta && d.meta.author) || ($("#authorInput") && $("#authorInput").value.trim()) || "국토환경뉴스 AI 뉴스룸",
      published_at: E.today(), source_url: "https://lenews.kr/ai-newsroom/" + slug, source_name: "국토환경뉴스",
      source_type: "cms", youtube_url: (d.meta && d.meta.youtube_url) || "", youtube_title: d.youtube.video_title,
      badge: d.badges[1].name + " (" + d.badges[0].name + ")", tags: d.tags || [], summary: d.summary || [],
      highlights: d.highlights || [], draft_key: draftKey, created_at: E.nowIso()
    };
    PERSIST.published.push(art); savePersist(); rebuildData(); updateStats();
    S.published = {
      ok: true, duplicate: false, article: art,
      message: "‘" + title + "’ 기사가 시스템에 즉시 발행되어 독자 포털과 AI 지식검색에 반영됐습니다.",
      article_url: art.source_url
    };
    drawPublished(); toast(S.published.message);
  }
  function drawPublished() {
    const res = S.published; if (!res) return;
    const out = $("#publishOut"); if (!out) return;
    const a = res.article;
    out.innerHTML = `<div class="stamp">발행 완료<small>${esc(a.section)} ・ ${esc(a.published_at)} ・ 제${a.id}호</small></div>
      <p style="font-size:14.5px"><b>${esc(a.title)}</b> — ${esc(res.message || "")}</p>
      <p class="tiny">발행 주소(시연): ${esc(res.article_url || a.source_url)} · 이제 독자 포털과 AI 지식검색에서 바로 검색됩니다.</p>
      <div class="actions"><button class="btn" type="button" id="goArticle">발행 기사 보기</button><button class="btn ghost" type="button" id="goPortal">독자 포털로</button></div>`;
    $("#goArticle").addEventListener("click", () => { S.mod = "portal"; S.section = "전체"; S.openId = a.id; S.detail = { summary: true, marks: false, tv: true, badge: true }; switchMod("portal"); });
    $("#goPortal").addEventListener("click", () => { S.mod = "portal"; S.section = "전체"; S.openId = null; switchMod("portal"); });
  }

  /* ── ④ 글로벌 자동 수집 ─────────────────────────────── */
  function renderIngest() {
    const sl = $("#sourceList");
    if (!sl.dataset.bound) {
      sl.dataset.bound = "1";
      const savedSrc = (() => { try { return JSON.parse(loadStore("lenews.ingest.sources") || "null"); } catch (e) { return null; } })();
      const srcs = DATA.sources || [];
      sl.innerHTML = srcs.map(s => `<label class="src-item"><input type="checkbox" value="${esc(s.key)}" ${(!savedSrc || savedSrc.includes(s.key)) ? "checked" : ""}>
          <span><b>${esc(s.name)}<span class="scope">${esc(s.scope)}</span></b><small>${esc(s.desc)}</small></span></label>`).join("");
      $$("#sourceList input").forEach(i => i.addEventListener("change", () => {
        saveStore("lenews.ingest.sources", JSON.stringify($$("#sourceList input:checked").map(x => x.value)));
      }));
      const savedMode = loadStore("lenews.ingest.mode") || "review";
      $$("#modeRow input").forEach(r => { r.checked = (r.value === savedMode); r.addEventListener("change", () => saveStore("lenews.ingest.mode", r.value)); });
      $("#ingestBtn").addEventListener("click", runIngest);
    }
    drawQueue(); drawRecent(); drawIngestRun();
  }
  function runIngest() {
    const keys = $$("#sourceList input:checked").map(x => x.value);
    if (!keys.length) { toast("수집할 소스를 하나 이상 골라 주세요."); return; }
    const mode = ($$("#modeRow input").find(r => r.checked) || {}).value || "review";
    const max = Number($("#maxSel").value || 3);
    const st = $("#ingestStatus"); st.textContent = "공개 피드 스냅샷을 분석하고 AI가 국토환경뉴스 관점으로 재구성하는 중…";
    const btn = $("#ingestBtn"); btn.setAttribute("disabled", "");
    setTimeout(() => { try { doIngest(keys, mode, max); } finally { btn.removeAttribute("disabled"); } }, 120);
  }
  function doIngest(keys, mode, max) {
    const pool = (DATA.feedSnapshot || []).filter(f => keys.includes(f.source_key));
    const perSource = {}; keys.forEach(k => { perSource[k] = 0; });
    pool.forEach(f => { perSource[f.source_key] = (perSource[f.source_key] || 0) + 1; });
    const norm = (s) => String(s || "").replace(/[^\w가-힣]+/g, "").toLowerCase();
    const knownUrls = new Set(DATA.articles.map(a => a.source_url).filter(Boolean));
    const knownTitles = new Set(DATA.articles.map(a => norm(a.title)));
    const qUrls = new Set(ALL_QUEUE.map(q => q.original_url).filter(Boolean));
    const qTitles = new Set(ALL_QUEUE.map(q => norm(q.original_title)));
    const scored = []; let filtered = 0;
    for (const f of pool) {
      const fs = E.fitScore(f.title, f.desc || "");
      const nt = norm(f.title);
      if (knownUrls.has(f.link) || qUrls.has(f.link) || knownTitles.has(nt) || qTitles.has(nt)) continue;
      if (fs.score < E.FIT_THRESHOLD || !fs.section) { filtered++; continue; }
      scored.push(Object.assign({}, f, { _score: fs.score, _section: fs.section }));
    }
    scored.sort((a, b) => b._score - a._score);
    const picked = scored.slice(0, max);
    const results = []; let pubCount = 0, qCount = 0;
    for (const it of picked) {
      const koTitle = it.title_ko || (it.lang === "en" ? E.fallbackTitleKo(it.title) : it.title);
      const koDesc = it.desc_ko || (it.lang === "en" ? "" : (it.desc || ""));
      const tr = E.transformCandidate(it, it._score, it._section, koTitle, koDesc);
      const rawId = E.sha1(it.link + it.title).slice(0, 16);
      if (ALL_QUEUE.some(q => q.raw_id === rawId)) continue;
      const qid = ++PERSIST.seq.queue;
      const item = Object.assign({ raw_id: rawId, id: qid, status: "pending", article_id: null }, tr);
      PERSIST.extraQueue.push(item); ALL_QUEUE.push(item);
      if (mode === "auto") {
        const art = publishQueueItem(item);
        item.status = "published"; item.article_id = art.id;
        PERSIST.queueOverride[qid] = { status: "published", article_id: art.id };
        tr.status = "published"; tr.article_id = art.id; pubCount++;
      } else {
        PERSIST.queueOverride[qid] = { status: "pending" };
        qCount++;
      }
      tr.id = qid; results.push(tr);
    }
    const msg = "피드 " + pool.length + "건 수집 → 적합도 통과 " + scored.length + "건 → " + (mode === "auto" ? "자동 업로드 " + pubCount + "건" : "데스크 검수 대기 " + qCount + "건") + (filtered ? " (제외 " + filtered + "건)" : "") + (!results.length ? " — 새로 처리할 항목이 없습니다(이미 수집됨)" : "");
    const run = { at: E.nowIso(), mode, fetched: pool.length, per_source: perSource, passed_fit: scored.length, filtered_out: filtered, processed: results.length, published: pubCount, queued: qCount, errors: [], message: msg };
    PERSIST.last_ingest = run; savePersist(); rebuildData(); updateStats();
    S.ingestRun = { ok: true, mode, fetched: pool.length, per_source: perSource, passed_fit: scored.length, filtered_out: filtered, threshold: E.FIT_THRESHOLD, published_count: pubCount, queued_count: qCount, items: results, errors: [], message: msg };
    $("#ingestStatus").textContent = msg;
    drawIngestRun(); drawQueue(); drawRecent(); toast(msg);
  }
  function publishQueueItem(it) {
    const tags = (it.tags && it.tags.length) ? it.tags : E.keywords((it.title_ko || "") + " " + (it.body_ko || ""), 5);
    const slug = E.slugify(it.title_ko || "feed", "feed");
    const art = {
      id: ++PERSIST.seq.article, slug, idxno: null, section: it.section, title: it.title_ko,
      dek: ((it.summary && it.summary[0]) || "").slice(0, 160), body: it.body_ko, author: it.source_name,
      published_at: it.published_at || E.today(), source_url: it.original_url, source_name: it.source_name,
      source_type: it.source_kind === "global" ? "global" : "gov", youtube_url: "",
      youtube_title: (it.shortform && it.shortform.video_title) || "",
      badge: "기사 기반 활동 인증 · 글로벌·국가기관 보도 인용", tags, summary: it.summary || [],
      highlights: it.highlights || [], created_at: E.nowIso()
    };
    PERSIST.published.push(art);
    return art;
  }
  function itemCardHTML(it) {
    const sf = it.shortform || {};
    const link = it.original_url || it.source_url || "";
    return `<div class="queue-item">
      <div class="q-top">
        <span class="kicker"><span class="tag">${esc(it.section)}</span><span>${esc(it.source_name || "")}</span><span>${esc(it.published_at || "")}</span></span>
        <span class="scorebar">적합도 ${Math.round(it.score || 0)} <i style="--v:${Math.round(it.score || 0)}"></i></span>
        ${it.status === "published" ? '<span class="pill ok">발행됨</span>' : '<span class="pill wait">검수 대기</span>'}
      </div>
      <h4>${esc(it.title_ko || it.title || "")}</h4>
      ${(it.original_title && it.original_title !== it.title_ko) ? `<p class="orig">원제: ${esc(it.original_title)} ${link ? '· <a href="' + esc(link) + '" target="_blank" rel="noopener">원문 보기</a>' : ""}</p>` : (link ? `<p class="orig"><a href="${esc(link)}" target="_blank" rel="noopener">원문 보기</a></p>` : "")}
      <ol class="q-sum">${(it.summary || []).map(s => "<li>" + esc(s) + "</li>").join("")}</ol>
      ${it.perspective ? `<div class="q-persp"><b>국토환경뉴스 시각</b> — ${esc(it.perspective)}</div>` : ""}
      ${(it.highlights || []).length ? `<p class="tip">형광펜: ${it.highlights.map(h => "<mark>" + esc(h) + "</mark>").join(" ")}</p>` : ""}
      ${(sf.scenes || []).length ? `<details class="jsonbox"><summary>국토환경TV 숏폼 대본 · 설명란 보기</summary>
          <table class="script-table" style="margin-top:6px"><thead><tr><th>구간</th><th>내레이션</th></tr></thead><tbody>
          ${sf.scenes.map(s => `<tr><td class="t">${esc(s.t)}</td><td>${esc(s.text)}</td></tr>`).join("")}</tbody></table>
          ${sf.description ? `<div class="desc-box">${esc(sf.description)}</div>` : ""}</details>` : ""}
      <p class="tip">${esc(it.translation_note || "")}</p>
    </div>`;
  }
  function drawIngestRun() {
    const box = $("#ingestResult"); const d = S.ingestRun;
    if (!d) { box.innerHTML = ""; return; }
    box.innerHTML = `<div class="run-box"><b>방금 실행 결과</b> — ${esc(d.message)}
        <div class="per">${Object.keys(d.per_source || {}).map(k => `<span>${esc(k)} ${d.per_source[k]}건</span>`).join("")}
          <span>수집 ${d.fetched}</span><span>적합 ${d.passed_fit}</span><span>제외 ${d.filtered_out}</span><span>자동발행 ${d.published_count}</span><span>검수대기 ${d.queued_count}</span></div>
        ${(d.errors || []).length ? '<p class="tip">오류: ' + d.errors.map(esc).join(" / ") + "</p>" : ""}
      </div>
      ${(d.items || []).map(it => itemCardHTML(it)).join("")}`;
  }
  function drawQueue() {
    const wrap = $("#queueWrap"); const q = DATA.queue || [];
    const last = DATA.last_ingest ? `<p class="tip">마지막 수집: ${esc(DATA.last_ingest.at || "")} · ${esc(DATA.last_ingest.message || "")}</p>` : "";
    wrap.innerHTML = `<div style="border-top:3px double var(--rule-strong);margin-top:22px;padding-top:12px">
        <h3 style="font-family:var(--serif);font-size:22px;margin:0 0 2px">데스크 검수 대기 <span class="pill wait">${q.length}건</span></h3>
        ${last}
        ${q.length ? q.map(it => `<div id="q-${it.id}">${itemCardHTML(it)}<div class="q-actions">
              <button class="btn sm accent" type="button" data-approve="${it.id}"><svg class="glyph"><use href="#i-check"></use></svg>발행 승인</button>
              <button class="btn sm ghost" type="button" data-reject="${it.id}">제외</button>
            </div></div>`).join("") : '<div class="empty-note">검수 대기 중인 기사가 없습니다. [지금 수집·AI 재구성 실행]을 눌러 보세요.</div>'}
      </div>`;
    $$("#queueWrap [data-approve]").forEach(b => b.addEventListener("click", () => {
      const id = Number(b.dataset.approve); const item = ALL_QUEUE.find(q => q.id === id); if (!item) return;
      if (item.status === "published") { toast("이미 발행된 항목입니다."); return; }
      b.setAttribute("disabled", "");
      const art = publishQueueItem(item);
      item.status = "published"; item.article_id = art.id;
      PERSIST.queueOverride[id] = { status: "published", article_id: art.id };
      savePersist(); rebuildData(); updateStats(); drawQueue(); drawRecent(); drawIngestRun();
      toast("검수 승인 — ‘" + art.title + "’ 기사가 포털과 AI 지식검색에 반영됐습니다.");
    }));
    $$("#queueWrap [data-reject]").forEach(b => b.addEventListener("click", () => {
      const id = Number(b.dataset.reject); const item = ALL_QUEUE.find(q => q.id === id); if (!item) return;
      item.status = "rejected"; PERSIST.queueOverride[id] = { status: "rejected" };
      savePersist(); rebuildData(); updateStats(); drawQueue(); drawRecent();
      toast("검수 대기열에서 제외했습니다.");
    }));
  }
  function drawRecent() {
    const wrap = $("#recentWrap"); const rec = DATA.recent_ingest || [];
    if (!rec.length) { wrap.innerHTML = ""; return; }
    wrap.innerHTML = `<div style="border-top:1px solid var(--rule-strong);margin-top:18px;padding-top:10px">
      <h3 style="font-family:var(--serif);font-size:19px;margin:0 0 6px">최근 자동 업로드·승인</h3>
      ${rec.map(r => `<button class="rel-item" type="button" data-article="${r.article_id}">${esc(r.title_ko)}
          <small>${esc(r.section)} · ${esc(r.source_name)} · 적합도 ${Math.round(r.score || 0)} · ${esc(r.status)}</small></button>`).join("")}
    </div>`;
    $$("#recentWrap [data-article]").forEach(b => b.addEventListener("click", () => {
      const id = Number(b.dataset.article); if (!articleById(id)) { toast("이 기사는 내장 아카이브에 없습니다."); return; }
      S.mod = "portal"; S.section = "전체"; S.openId = id; S.detail = { summary: true, marks: false, tv: true, badge: true };
      switchMod("portal");
    }));
  }

  /* ── ⑤ 기관·기자 허브 ─────────────────────────────── */
  function renderSupport() {
    const wrap = $("#svcList");
    if (!wrap.dataset.bound) {
      wrap.dataset.bound = "1";
      wrap.innerHTML = SERVICES.map(s => `<div class="svc-item"><div class="no">${s[0]}</div><div><h4>${esc(s[1])}</h4><p>${s[2]}</p></div></div>`).join("");
      const hub = $("#feeHub");
      if (hub) hub.innerHTML = feeHubHTML();
      $("#inqForm").addEventListener("submit", (e) => {
        e.preventDefault();
        const f = new FormData(e.target);
        const org = String(f.get("org") || "").trim(), contact = String(f.get("contact") || "").trim();
        const st = $("#inqStatus");
        if (!org || !contact) { st.textContent = "기관명과 연락처를 입력해 주세요."; return; }
        st.textContent = "접수 중…";
        const rec = { id: ++PERSIST.seq.inquiry, org: org.slice(0, 80), name: String(f.get("name") || "").trim().slice(0, 40), contact: contact.slice(0, 60), kind: String(f.get("kind") || "").slice(0, 60), message: String(f.get("message") || "").trim().slice(0, 600), created_at: E.nowIso() };
        PERSIST.inquiries.push(rec); savePersist(); rebuildData();
        st.textContent = "";
        $("#inqResult").innerHTML = `<div class="success"><b>접수 완료 (번호 ${rec.id})</b> — 참여·상담 신청이 접수되었습니다. 담당자가 확인 후 연락드립니다.<br><span class="tiny">정적 웹 배포에서는 이 브라우저에 저장되며, 서버리스 api/inquiry 연결 시 담당자 DB로 접수됩니다.</span></div>`;
        e.target.reset();
        toast("참여·상담 신청이 접수되었습니다 (번호 " + rec.id + ")");
      });
    }
  }

  /* ── 공통 새로고침 ─────────────────────────────── */
  function updateStats() {
    const el = $("#statArticles"); if (el) el.textContent = DATA.articles.length;
    const rc = $("#researchCount"); if (rc) rc.textContent = "자사 기사 " + DATA.articles.length + "건 · 내장 BM25 엔진";
  }
  function setMastDate() {
    const days = ["일", "월", "화", "수", "목", "금", "토"];
    const now = new Date();
    const el = $("#mastDate"); if (!el) return;
    el.textContent = now.getFullYear() + "년 " + (now.getMonth() + 1) + "월 " + now.getDate() + "일 " + days[now.getDay()] + "요일";
  }

  /* ── 시작 ── */
  setMastDate();
  rebuildData();
  updateStats();
  switchMod("portal");
  window.LenewsApp = { state: S, data: DATA, persist: PERSIST };
})();
