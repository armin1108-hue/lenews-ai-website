# 국토환경뉴스 · 국토환경TV — AI 신문방송 웹/앱

국토환경뉴스(lenews.kr) · 국토환경TV의 **AI 신문방송 시스템**을 실제 접속 가능한 반응형 웹/앱으로 구축한 저장소입니다.
서버·외부 LLM 키 없이 **브라우저에 내장된 AI 엔진**으로 검색·작성·수집·제작 도우미가 100% 동작하며, GitHub Pages 정적 호스팅과 Vercel 서버리스(`api/`) 어느 쪽에도 그대로 올라갑니다.

- **공개 사이트(GitHub Pages):** https://armin1108-hue.github.io/lenews-ai-website/
- **모바일 미리보기(390×844 폰 프레임):** https://armin1108-hue.github.io/lenews-ai-website/preview-mobile.html
- **저장소:** https://github.com/armin1108-hue/lenews-ai-website

## 화면 구성 (5개 모듈)

| 번호 | 모듈 | 핵심 기능 |
|---|---|---|
| 01 | **독자 포털** | 7개 면(전체·아름다운학교·국토·ESG·환경·지역뉴스·국토환경TV), lenews.kr 공개 기사 **23건** 시드(오늘 수집분 포함), AI 3줄 요약 토글, 노란 형광펜 토글, 국토환경TV 유튜브 임베드·상호 연계, **오마이뉴스형 「이 기자 응원하기(원고료 후원)」**(1,000/5,000/10,000/30,000원 · 기자 85% 정산 누적), 활동 인증 디지털 배지(Open Badges 3.0 JSON) |
| 02 | **AI 지식검색** | 자사 기사 원문만 검색·종합 — 한국어 토크나이징 + BM25 + 핵심 문장 추출(RAG), 인용번호 `[1]`·출처 기사 카드·일치도, 근거가 없으면 답하지 않음(환각 0%). `lenews.kr 동기화`는 공개 목록에서 새 기사를 찾아 반영 시도 |
| 03 | **AI 뉴스룸 CMS + Google AI Studio** | 4단계 AI 직무 선택(입문·현장 / 활용·멀티 / 심층·데이터 / 데스크·총괄), 메모 → 제목 3종·정제 본문·형광펜·3줄 요약·국토환경TV(Vids) 숏폼 대본·유튜브 설명란(기사 링크 포함)·영문 요약·디지털 배지 2종(OB 3.0) 생성 → **즉시 발행**(브라우저 localStorage에 저장되어 포털·AI 검색에 바로 반영). Google AI Studio(Gemini) 프롬프트 복사 + 선택적 Gemini API 다듬기. **NotebookLM 다중 제작 도우미**: 현재 기사로 ① 인포그래픽 구조 ② 엑셀(CSV 다운로드) ③ PPT 슬라이드 목차 ④ 4~8컷 만화 콘티 원클릭 생성 |
| 04 | **글로벌·국가기관 자동 수집** | 대한민국 정책브리핑 · UN News 기후/교육 · UNEP · UNESCO 공개 피드의 **2026-12-21 실제 수집 스냅샷(38건)** 내장. 적합도 30점 필터 → 한국어 번역(빌드 시 공개 번역 API) + 「국토환경뉴스 시각」 재구성 + 3줄 요약·형광펜·숏폼 대본 → 데스크 검수 대기/자동 업로드 → 검수 승인/제외 → 포털·AI 검색 반영 |
| 05 | **기관 지원 & 기자 수익공유 허브** | 6대 프로그램 · **A트랙(기관 파견 홍보기자: 수습 6개월 32만 / 정식 연 56만)** vs **B트랙(수익공유 독립·청년기자: 후원 85% 정산 · 광고 R/S 20~30% · 2단계 협동조합 로드맵)** · 시장가 광고 단가표(배너/기사형/TV/연간 패키지) · 참여·상담 신청 |

디자인: 신문 지면(활판) 스타일 — 신문용지 크림, 잉크 검정, 교정 붉은 펜, ESG 초록, AI 형광펜 노랑. **PC/태블릿**은 마스트헤드 + 상단 모듈 탭 + 브로드시트 다단 지면, **모바일**은 하단 5탭 앱 내비게이션(56px 터치 타깃·safe-area 대응)과 단일 열 카드 지면으로 자동 전환됩니다(다크 모드 대응).

## 폴더 구조

```
index.html              단일 페이지 앱 (5개 모듈 뷰 · 아이콘 스프라이트)
preview-mobile.html     390×844 폰 프레임으로 같은 페이지를 보여주는 미리보기
manifest.webmanifest    PWA 설치 메타
assets/
  styles.css            신문 지면 스타일 + 웹/앱 확장 스타일
  engine.js             내장 AI 엔진 (UMD: 브라우저 window.LenewsEngine / Node module.exports)
  app.js                UI 상태·렌더링 (localStorage 영속화)
  icon.svg
data/
  lenews-data.js        시드 데이터 (기사 23건 · 검수 대기열 7건 · 피드 스냅샷 38건 · 소스 5개)
api/                    Vercel 서버리스 확장 (같은 engine.js·lenews-data.js 재사용)
  health.js load.js search.js generate.js publish.js support.js ingest.js inquiry.js _lib.js
vercel.json
```

## 배포

### GitHub Pages (현재 운영)
`main` 브랜치 루트를 그대로 게시합니다. `.nojekyll` 포함. 빌드 단계 없음.

### Vercel / Next.js 서버리스 확장
저장소를 Vercel에 연결하면 `api/*.js`가 자동으로 서버리스 함수가 됩니다.

| 엔드포인트 | 메서드 | 설명 |
|---|---|---|
| `/api/health` | GET | 상태·기사 수 |
| `/api/load` | GET | 기사·대기열·소스·통계 |
| `/api/search` | POST `{query}` | 자사 기사 RAG 답변(환각 0%) |
| `/api/generate` | POST `{memo, level, youtube_url, author}` | 제목 3종·본문·요약·대본·영문·배지 |
| `/api/publish` | POST `{article, author, org}` | 발행 준비 응답 (영구 저장은 KV/Supabase 연결) |
| `/api/support` | POST `{article_id, amount, message}` | 응원 후원 85% 정산 계산 |
| `/api/ingest` | POST `{sources, mode, max_items}` | 피드 스냅샷 적합도 필터·재구성 |
| `/api/inquiry` | POST `{org, contact, ...}` | 참여·상담 접수 |

정적 배포(GitHub Pages)에서는 같은 기능이 모두 브라우저에서 동작하며, 발행 기사·응원 후원·검수 상태·상담 접수는 그 방문자의 브라우저 `localStorage`(`lenews-web.v1`)에 저장됩니다. 여러 사람이 공유하는 운영 DB가 필요하면 `api/`에 KV/Supabase를 연결하세요.

## 데이터 갱신

`data/lenews-data.js`의 `LENEWS_SEED` 객체를 갱신하면 됩니다.
- `articles`: `{id, slug, idxno, section, title, dek, body, author, published_at, source_url, source_name, source_type, youtube_url, youtube_title, badge, tags[], summary[], highlights[]}`
- `queue`: 검수 대기/발행 완료 수집 항목
- `feedSnapshot`: 수집 소스 원본 스냅샷(`title_ko`, `desc_ko` 포함)
- `sources`: 수집 소스 5종 설명

## 참고

- 기사 원문: 국토환경뉴스 https://www.lenews.kr (공개 기사 발췌·요약). 각 기사 상세의 "원문 보기"로 원문을 확인할 수 있습니다.
- 글로벌 피드: UN News, UNEP, UNESCO, 대한민국 정책브리핑 공개 보도.
- 배지: Open Badges 3.0(`VerifiableCredential` + `OpenBadgeCredential`) JSON 미리보기 제공. 발급기관 `국토환경뉴스 × 아름다운학교운동본부`.
