# 기존 도매 입점 페이지 ↔ 검증 업체 연결 / DAPANDA-MERCHANT-IMAGE-001-IDENTITY-LINK

## 적용 범위

- 기준 HEAD: `fd5ae036f2ec5abd6ac48707c997c550f2f91974`. 앞선 HOME-002 및 MERCHANT-IMAGE-001 격리 후보를 이 작업 트리에 합쳐 구현했다.
- 기존 도매 QR `/wholesale/?vendor=...`에는 기존 소비자·소매사업자 가격/주문 동선을 그대로 유지한다. 관리자가 실제 대응관계를 확인한 경우만 별도 검증 업체 판매 페이지 및 업체 Identity 로그인 경로를 제공한다. 기존 데모 판매자 ID `s-...` 또는 도매 카테고리 코드는 인증정보가 아니다.
- 신규 DB 마이그레이션은 `netlify/database/migrations/20261228100000_vendor_merchant_links.sql`이며 빈 연결 테이블만 생성한다. 운영 데이터·시드 자동 연결, 업체 이름 추측 연결, 기존 가격/재고/상품 상태 변경을 수행하지 않는다.
- 관리자 로그인 후 운영센터 → 업체 정보 → **기존 도매 입점 페이지 연결**에서 실제 기존 도매 코드+검증 업체 UUID를 직접 대조하고 확인 체크 후 저장한다. 앱 트랜잭션 및 기존 감사 체인을 이용한다. 한 코드당 한 업체, 한 업체당 한 코드이다. 연결 변경 시 이전 연결을 철회한다. 동일 연결 재요청은 추가 저장하지 않는다.
- 업체 정보 수정, 재검증, 소유자 변경으로 기존 검증 버전·소유자와 불일치하면 이전 도매 코드의 공개 resolver는 즉시 연결을 제공하지 않는다. 재연결은 관리자 명시 철회 후 확인된 새 매핑이 필요하며, 오래된 철회 요청은 새 연결에 영향을 주지 않는다.
- `GET /catalog-api/vendor/:code`는 현재 매핑의 공개용 업체 UUID만 반환한다. 업체명, 사업자번호, 주소, 계좌 및 Identity 사용자 ID를 반환하지 않으며 no-store 응답이다.
- `/operations.html?returnSellerId=<UUID>`는 기존 @netlify/identity SDK 로그인 페이지이다. 실제 서버에서 읽은 overview가 확인된 소유 업체와 일치하는 경우에만 고정된 같은 사이트 판매 페이지로 복귀한다. 타업체/관리자/미인증 계정은 복귀시키지 않는다. 일반 소비자 로그인과 혼동하지 않는다.
- 대표 사진 변경은 기존 격리 후보의 전용 POST 경로를 그대로 사용한다. 사진 저장 시 기존 승인·공개 상태와 재고/가격을 유지하고, 실제 PGlite의 대표 사진 바이트를 즉시 교체한다. 고객 공개 API와 이후 조회/새로고침은 새로운 이미지를 받는다. 열린 페이지 전체에 WebSocket 등의 실시간 새 이미지 push는 추가하지 않는다.

## 로컬 증거 및 제한

- 통합 브라우저: 실제 빌드 번들 SDK와 localhost 모의 Identity endpoint(가상 계정 3개), 실제 operationsHTTP 및 PGlite, 로컬 DB 마이그레이션 적용만 사용. 관리자 연결·철회, 본인 로그인 복귀, 타업체 차단, 게스트 읽기, JPEG 편집·저장 및 고객 재조회, 가격/재고/공개 상태 불변, 결제 예약 없음 검증 PASS. 실제 외부 Netlify Identity 사이트/계정 검증과 OAuth 제공자 외부 callback은 미실행.
- 전체 로컬 Node: operations 24/24, live 15/15, catalog/preops 33/33 = 72/72. build 성공. 정상 및 prepayment release gate PASS, paid release gate 의도대로 차단. 이미지 출처 학습 점검 및 전체 JS 문법검사 통과.
- 기존 브라우저 8개: background-music, capacity PASS. arirang, home, menswear, navigation, return-controls, showcase FAIL. 실패 원인은 시험 로그 참조. 이 과제의 변경은 QR/operations/seller-shop 경로에만 해당하고, 실패한 테스트 및 주된 루트·전시 로직 파일은 기준 HEAD의 blob과 동일하다. 선행 HOME-002 변경에도 표시 문구·alt·반복 배지 제거가 있으므로 기준 재실행 없이 실패 원인을 확정하지 않는다. 추가 범위는 별도 승인 과제로 남긴다. Asia logo 독립 데모 스펙은 @playwright/test 미설치로 미실행.
- 외부 사이트 정보/테스트 계정 실사용은 별도 확인 전 미검증. 실제 업체 ID 연결, 운영 DB 마이그레이션 및 검증, 원격 CI, 커밋·푸시·PR·main 병합·배포 미수행. PRODUCT_IMPLEMENT_HOLD 유지.
