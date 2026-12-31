# teepee → DearPet 고객 이관 (내부 전용)

teepee를 쓰던 매장이 DearPet으로 넘어올 때, teepee 계정의 고객/반려동물 데이터를
DearPet DB로 옮기는 **개발자용** 1회성 스크립트입니다.

## 왜 앱 기능이 아니라 스크립트인가

teepee의 비공개 API(`api.teepee.kr`)를 사용합니다. 이걸 제품 안에 "teepee에서
가져오기" 버튼으로 만들면 teepee 입장에서 자사 비공개 API를 경쟁 서비스가
이탈 유도 기능으로 쓴다고 문제 삼을 소지가 있습니다. 그래서:

- 매장 본인 계정으로, 매장의 동의를 받아 **개발자가 대신 실행**합니다.
- 로그인은 실제 teepee 로그인 화면을 그대로 통과시킵니다 (비밀번호 자체
  암호화 로직을 흉내내지 않음 — Playwright로 진짜 브라우저를 띄워 통과).
- 결과 스크립트/코드는 리포지토리에는 있지만 앱 어디에도 연결되어 있지
  않습니다.

## 사용법

```sh
# 1) DB에는 안 쓰고 몇 명/몇 마리인지만 미리 확인
node scripts/teepee-import/run.mjs --shop-id=<대상 매장 uuid> --email=<teepee 이메일> --password=<teepee 비번> --dry-run

# 2) 실제 이관 (고객/반려동물만)
node scripts/teepee-import/run.mjs --shop-id=<대상 매장 uuid> --email=<teepee 이메일> --password=<teepee 비번>

# 3) 고객/반려동물 + 완료·취소·노쇼 과거 예약 이력까지 함께 이관
node scripts/teepee-import/run.mjs --shop-id=<대상 매장 uuid> --email=<teepee 이메일> --password=<teepee 비번> --with-history
```

매출은 `--with-sales`, 오늘 이후 예정 예약은 `--with-upcoming`으로 함께 이관한다(둘 다 재실행해도
이미 옮긴 것은 건너뛴다). 예정 예약도 `imported = true`로 저장되어 캘린더에는 보이지만 자동 사전
안내 알림톡은 나가지 않는다. 직원이 도착·완료 등으로 상태를 바꾸면 일반 예약으로 바뀐다.

`--with-history`는 `--email`/`--password` 로그인 모드에서만 동작한다(고객별 예약 이력
API를 호출하려면 로그인 세션의 jwt가 필요해서 `--file` 모드로는 불가능하다). 이관된
예약은 `reservations.imported = true`로 저장되어 **예약 캘린더에는 노출되지 않고**,
고객 상세의 "최근 미용 이력"과 완료/취소/노쇼 통계 카운트에만 반영된다.

서비스 매칭은 teepee 서비스명(이모지 제거 후)과 DearPet `services.name`을 비교해
이름이 같으면 그대로 연결하고, 일치하는 게 없으면 새 서비스로 자동 생성한다.
담당자는 teepee의 "이름+이모지"(예: `실장님💛`)를 DearPet `profiles.name`+`emoji`와
비교해 매칭하고, 일치하는 직원이 없으면 담당자 없이(`staff_id = null`) 이관한다.

`--email`/`--password` 모드는 최초 1회 브라우저 바이너리 설치가 필요합니다:

```sh
npx playwright install chromium
```

이미 브라우저(Playwright MCP 등)로 로그인해서 고객 검색 응답 JSON을
`Network` 탭에서 저장해뒀다면 로그인 없이 파일로도 실행할 수 있습니다:

```sh
node scripts/teepee-import/run.mjs --shop-id=<대상 매장 uuid> --file=<저장한 JSON 경로> --breeds-file=<품종 목록 JSON 경로>
```

## 동작

- teepee `POST /api/v2/shop/{shopId}/customer/search` 응답을 그대로 받아
  탈퇴(`state !== "NORMAL"`) 고객·반려동물은 건너뜁니다.
- 이미 같은 전화번호로 등록된 고객은 건너뜁니다(중복 방지, 재실행해도 안전).
- 고객 검색 응답에는 품종 이름이 없고 번호(`shopBreedSeq`)만 옵니다. 이름은
  `GET /api/v1/shop/{shopId}/breeds` 목록에서 찾아 넣습니다.
- 이미 등록된 반려동물은 품종이 비어 있을 때만 전화번호+이름으로 찾아 채웁니다.
- 옮겨지지 않는 값: teepee의 `isNeutral`(중성화 여부)은 DearPet의
  `pets.marking`(마킹여부)과 다른 개념이라 매칭하지 않고 비워둡니다.
- 실행 후 신규 등록/중복 건너뜀/실패 건수를 요약 출력합니다.
