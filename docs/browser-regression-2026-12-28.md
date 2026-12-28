# DAPANDA 브라우저 회귀 보완 — 격리 후보 전용

- 기준: V1 merchant identity-link 후보 / 기반 커밋 `fd5ae036f2ec5abd6ac48707c997c550f2f91974`. V1 ZIP과 작업 트리를 변경하지 않았다.
- 2026-12-28 승인: 실제 Netlify Identity 사이트 로그인은 제외하고 로컬 회귀시험·독립 감사만 진행한다. 운영 사이트 또는 외부 서비스 설정·로그인·배포·데이터 변경 금지. PRODUCT_IMPLEMENT_HOLD 유지.
- 브라우저는 로컬 Chromium 131.0.6778.0 및 Playwright로 실행했고, 기존 8개 스크립트와 신규 merchant 통합 브라우저는 loopback/data/blob 외 요청 차단 가드와 함께 구동했다. 실제 A마트 API는 127.0.0.1에만 바인딩된 별도 PGlite 메모리 DB이다. 테스트에서 발생한 주문 접수는 로컬의 가상 주문만이며 결제·외부 알림은 실행하지 않았다.

## 원인 및 최소 보완

| 시험 | 원인 | 보완·증거 |
|---|---|---|
| arirang-browser | 구형 식품 분류 URL의 비동기 canonical 처리보다 먼저 이전 DOM을 검사 | 정확한 `#/arirang?middle=fruit&minor=apples`와 사과 1건을 확인. 상품 수량과 가격·재고 제한·결제 직전 주문 접수는 유지 |
| home-browser | 초기 중복 렌더에서 상품 DOM 교체, 오프스크린 lazy image decode 경합 | 최초 경로 코드를 한 번 렌더하도록 정리하고 시험에서만 대상 이미지를 eager로 로드, 실제 decode·연결·자연 크기 검증(12 분류 이미지와 23 상품 카드 유지) |
| menswear-browser | 이전 남성복 상세 화면의 h1 존재로 구형 경로 canonical을 너무 일찍 검사 | 정확한 canonical URL 및 새 패딩 상세 DOM 검사, 잘못된 업체 상품 경로는 거절되는지 확인 |
| navigation-browser | 초기/전환 중 23개 링크를 단일 대상에 대해 strict 선택 | 분류·검색·p-cap 1건과 URL 필터/복귀 상태를 먼저 동기화. 현재 명시적 가상 카탈로그 고지 확인 |
| return-controls-browser | 정적 서버에 A마트 API 부재, 지역 미선택 및 고정 legacy 상품 ID | 실제 로컬 HTTP/PGlite API + 서울 강동구 선택 + 우유 상품의 동적 UUID 사용, 장바구니 출발점/이전/홈/누락 상품 대체 화면 검사 |
| showcase-browser | 현재 문구와 과거 문구 단언 불일치; 남성복 빈 전시의 깨진 2개 링크 및 A마트 비동기 렌더 전 소분류 focus 호출 | 실제 카탈로그 분리 고지 확인; 2개 링크 템플릿 보간·실제 클릭과 목적지 검사; A마트 렌더 완료한 동일 경로에서 소분류 패널 focus/scroll; 경로 이탈 시 늦은 A마트 UI 적용 방지 |
| asia-logo.spec.mjs (추가) | 현재 전면 모달이 열린 뒤 숨겨진 뒤쪽 #intro 제어를 재클릭하는 구형 시험 | 실제 전면 #entryScreen 표시, #skipEntry 클릭, 모달 숨김, #intro aria-pressed=false 순서 검증. 프로토타입 HTML/CSS/JS 그대로 |

- arirang 1차 재시험에서 320/390 통과 후 768에서 이전 가상 주문들의 재고 예약이 누적되어 수량 증가 버튼이 비활성화되었다. 각 viewport마다 새 PGlite/seed를 생성한 뒤 해당 시험만 재실행하여 4개 viewport 모두 통과했다. 재고 제한은 우회하지 않았으며 첫 실패 로그도 남겼다.
- Asia 독립 스펙은 기존 `@playwright/test` 설치 부재 때문에 외부 임시 사본에서 import만 설치된 동일 Playwright 테스트 러너 `playwright/test`로 치환했다. 실제 Chromium 실행에 loopback webserver 및 호스트 해석 제한을 적용했다. 처음 6/7 PASS 중 위 모달 제어 1건만 실패했고, 승인 범위에서 시험 파일의 해당 흐름만 보완한 뒤 실패 단일 사례만 재실행 PASS. 저장소의 기존 import와 제품 소스는 보존했다. 두 실행 합산 7/7 결과이며 단일 전체 실행으로 표현하지 않는다.

## 결과

| 범위 | 최종 결과 |
|---|---|
| 미해결 6개 브라우저 스크립트 | 6/6 PASS, 합계 25 viewport 검증 (home 5, 나머지 각 4) |
| 기존 전체 브라우저 스크립트 | 8/8 PASS |
| merchant 통합 브라우저 | 7 검증 그룹 PASS (가상 Identity 계정 3개, 실제 SDK 번들 + 동일출처 local fake endpoint, 실제 로그인이 아님) |
| Asia logo 독립 스펙 | 총 7/7 PASS (원본 6 PASS + 수정된 실패 단일 사례 1 PASS) |
| Node 테스트 | operations 24/24, live 15/15, catalog/preops 33/33, 72/72 PASS |
| 빌드·문법 | PASS (JS/CJS/MJS 111개 파일, 최종 수정 스펙 구문 재확인) |
| release safety | production, prepayment PASS; paid release 의도대로 exit 1 |
| 학습/이미지 출처 | PASS |

증거: `merchant-regression-evidence/`의 개별 로그(첫 실패 보존), 상태 파일, mock merchant 브라우저 그림 변경 캡처. 실제 Netlify Identity 계정, 운영 사이트 인증 연결, 외부 OAuth 및 운영 DB 미검증. 커밋·push·PR·CI·main 병합·Netlify 배포 없음. 결제 연결 및 실거래 HOLD 유지.
