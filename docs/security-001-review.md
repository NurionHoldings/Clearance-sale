# DAPANDA-SECURITY-001 — 격리 의존성 보완 기록 (Terra)

- 기준: 최종 감사 완료 V2 `00b1f842164a81c0e4b6c043ba1af7902227cbc6`, 2026-12-28.
- 범위: 승인된 두 npm advisory 에 대한 간접 의존성 보완만. `package.json`과 직접 의존성 버전, 앱/테스트/인증/권한/거래/Netlify 설정/워크플로는 원본과 동일하다.
- 변경: `npm update parse5 ws --package-lock-only --ignore-scripts --no-audit --no-fund`를 별도 작업트리에서 실행. lockfile 119개 엔트리 중 정확히 3개만 변경하고 다른 엔트리는 모두 불변이다. 강제 업데이트나 override 없이 기존 상위 패키지의 호환 범위 안에서 해결했다.

## 보완 내역

| 패키지 | 기존 | 변경 | 근거 / 실제 설치 경로 |
| --- | --- | --- | --- |
| `parse5` (개발) | 8.0.1 | 8.1.1 | GHSA-wp8c-jm64-5g84 / CVE-2026-133245의 수정 버전. jsdom@30.1.3의 `^8.0.1`에 부합. |
| `ws` (운영 간접) | 8.22.1 | 8.23.4 | GHSA-37g9-w4hg-h9qr / CVE-2026-140009의 8.23.0 이상 수정 범위 중 기존 `^8.18.0`과 호환하는 8.23 계열 최신 패치. @netlify/database@2.0.1 및 openai@7.47.0의 선택적 peer에서 dedupe. |
| `entities` (개발 하위) | 8.1.0 | 9.0.0 | parse5@8.1.1 공식 metadata가 요구하는 `^9.0.0`에 따른 필수 하위 변경. 직접 의존성 major 변경이 아님. |

- 공식 권고: https://github.com/advisories/GHSA-wp8c-jm64-5g84 및 https://github.com/advisories/GHSA-37g9-w4hg-h9qr.
- 공식 npm registry version/resolved/integrity와 lockfile 및 실제 `node_modules`의 version 3/3 일치. `npm ci --ignore-scripts --no-audit --no-fund` 성공(93개 설치). audit은 별도 정상 실행했고 취약점 생략/무시를 적용하지 않았다. `npm ls parse5 ws entities --all` 정상 종료.
- 기준 V2 CI 감사 npm audit high 2건 → 이번 설치본 `npm audit --json` 및 `npm audit --omit=dev --json` 모두 정상 종료 0 및 등록 취약점 0 (high 0, critical 0). 이 결과는 현재 registry의 알려진 npm 취약점에 관한 결과로 전체 시스템 취약점 부재/실제 공격 가능성 부재를 보증하지 않는다.

## 회귀 검증 결과

Node v24.24.0 / npm 11.21.3, Chromium 131.0.6778.0 및 선행 Playwright runner 사용. CI의 Node22와 런타임이 다르므로 이번 결과는 로컬 Node24 결과이며 **원격 CI/Node22 재실행을 하지 않았다**. 상위 패키지 및 engine 범위에 변화 없음. 추가 smoke는 정상적인 parse5/entities parse 및 serialize, ws 127.0.0.1 synthetic peer의 정상 연결/메시지/종료이며 exploit 재현은 아니다.

| 검증 | 실측 |
| --- | --- |
| 계약·정산·권한 | 24/24, 실패·skip 0 |
| 라이브 기능 | 15/15, 실패·skip 0 |
| catalog & preops | 33/33, 실패·skip 0 |
| 전체 Node | 72/72, 실패·skip 0 |
| build 및 문법 | PASS, 추적 JavaScript/CJS/MJS 112/112 |
| ARKAON learning | PASS, 3 lessons 및 16 photo sources |
| production gate / prepayment gate | PASS / PASS |
| paid release 강제 시도(로컬 검증용 flag) | 의도대로 차단 exit 1; PG webhook 검증 전 결제완료 운영 금지 |
| 8종 브라우저 회귀 | 8/8 PASS, 보완 6종 25/25 viewport 검사; capacity/music도 각 4폭 |
| vendor-link browser | 7/7 검증 그룹 PASS. 기존 SDK 사용, localhost synthetic Identity only; 실제 provider 로그인 미실행 |
| Asia logo | 7/7 PASS 한 번의 실행, 원본 spec 유지, 별도 임시 runner 사본 import 이름만 `playwright/test`로 변환 |
| 정상 런타임 smoke | parse5/entities 및 ws loopback 2/2 PASS |

브라우저는 기존 localhost 가드와 Chromium host-resolver로 원격 요청을 차단하여 검증했다. 가상 인물·상품·재고·PGlite·mock Identity만 사용했다. 실제 업체 등급/본인확인, 실제 결제대행사, 운영 DB 및 API에 접속하지 않았다. 이 테스트로 실제 vendor 계약·사업자 인증 완료를 선언하지 않는다. 모든 단계 처음 한 번 실행하여 완료했고 재시도 없음.

## 근거 / 이관

증거 폴더: `dapanda-security-001-evidence/` (작업트리 외부). 선행 audit 기준: `merchant-regression-evidence/final-ci-npm-audit.json`.

- `npm-update.log`, `npm-ci.log`, `install-status.txt`, `npm-ls-targets.log`, 공식 registry metadata 3종(`parse5-registry.json`, `ws-registry-selected.json`, `entities-registry.json`), `installed-security-versions.json`.
- `npm-audit-full.json`, `npm-audit-production.json`, `audit-status.txt`, `security-runtime-smoke.log`.
- `build.log`, `node-status.txt`, `operations.log`, `live.log`, `catalog.log`, `syntax.log`, `production-gate.log`, `production-prepay-gate.log`, `paid-hold-gate.log`, `learning.log`.
- `browser-status.txt`, `*-browser.log`, `asia-logo-spec.log`.

Terra 격리 후보 검증 완료. Sol의 변경분 범위 검토 및 에테르니언 최종 독립 감사 판단은 해당 담당자에게 인계. 작업물은 기준 HEAD를 그대로 유지하는 미커밋 격리 후보이며, 원격 push/PR/CI, 운영 배포 및 변경, DB 마이그레이션, 실거래 금지. `PRODUCT_IMPLEMENT_HOLD` 유지.
