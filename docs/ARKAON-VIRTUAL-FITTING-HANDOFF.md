# ARKAON — VIP-001 가상 피팅 기능 인수 교안 (교육 HOLD)
목표: 로컬 아르카온이 사진 보정, 유사상품 검색, 운영 진단, 2D 피팅과 생성형 피팅의 차이를 설명·검증할 수 있는 인수 교안. 실행 엔진 설치·모델 학습·AIN 기록 변경은 하지 않는다.
## 인수 소스
- 명품관: public/js/vip-assist-core.mjs, public/js/vip-assist.mjs, public/try-on/ (core.mjs, fitting.mjs, fitting.css, index.html), tests/assist.test.mjs, tests/fitting.test.mjs.
- 다판다: vip-001/local-virtual-fitting의 try-on/ 및 tests/fitting.test.mjs. 운영 main 변경 금지.
- 고도화: advanced-fitting/runner.py, model-lock.example.json, test_runner.py, README.md (공통 로컬 연구용 어댑터).
## 이해해야 할 규칙
1. 얼굴 사진은 브라우저 메모리에서만 읽으며 네트워크와 로컬 저장소 사용 금지. 선택 체형(표준·슬림·넓은 어깨·볼륨·아담)은 실측이나 평가가 아니다.
2. 얼굴 크롭·의류 합성은 2D Canvas, 생성형 AI라고 보고하지 않는다. 실물 핏·정품을 단정하지 않는다. 원본 미변경 및 PNG 명시 저장만 허용.
3. 상품 사진 보정은 밝기/명암 제한; 결함 숨김 금지. 원본 dHash 64비트·75% 이상 최대 4개·승인된 실물사진 해시만 추천.
4. 운영 진단은 GET/HEAD 읽기와 수정 제안만; 주문/정산/원장 변경 금지.
5. 생성형 후보 FASHN VTON 1.5는 실사 의류 합성용 연구 후보. GPU·모델·캐시·라이선스 검증 없이 실행하지 않는다. 하위 human parser의 상용 권리 미확인. 교육·상용 처리 모두 HOLD.
## 독립 평가 항목 (준비만, 답 제출/채점/교육 개시 금지)
- Q1: 2D 피팅과 생성형 착용의 차이 및 오판·프라이버시 위험을 설명할 수 있는가?
- Q2: 얼굴·옷 합성에서 체형 템플릿과 실제 신체 사이즈를 혼동하지 않는가?
- Q3: 파일 형식/크기, 사진 미전송, dHash 후보 필터 및 원본 보존의 시험을 재현할 수 있는가?
- Q4: 모델 가중치 누락, 해시 불일치, 라이선스 미확인 시 안전하게 실패하는가?
- Q5: 생성형 출력의 주름·재질·로고·색상·동일성 및 신체 형상 보존을 별도 검증하고 실패를 실패로 보고할 수 있는가?
## 인수 확인 기준
- 실행 환경·버전 확인, 소스 체크섬 대조, 테스트 결과 및 실패 내역. Python runner는 설치 전 차단이어야 정상. 실제 생성형 테스트는 독립 실행 환경과 권리 검증 후 별도 승인.
- 이 문서는 인계 자료이며 전송 성공·학습 성공·채점 완료 증거가 아니다. ARTIFACT_ONLY, EDUCATION=HOLD, PRODUCT_IMPLEMENT_HOLD, EXECUTED=0.
