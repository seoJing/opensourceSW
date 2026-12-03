# 로그인과 설문 연동

팀 React 화면은 서버 세션으로 로그인한 뒤 설문 정의와 저장된 답변을 조회합니다. 현재 설문 v0.1.0은 6문항입니다. 답변을 저장하면 PostgreSQL에 적재된 카탈로그에서 추천 메뉴와 카페 정보를 받습니다.

- [OpenAPI 3.0 명세](preferences-openapi.yaml)에서 네 경로의 요청·응답·오류를 확인할 수 있습니다.
- [문항 JSON](examples/questionnaire-v0.1.0.json)은 아래 실행 설정에서 서버가 실제로 읽는 파일입니다. 화면 개발용 mock에도 같은 파일을 사용할 수 있습니다.

<a id="두-pr-병합-후-팀-pc에서-같은-추천-확인하기"></a>

## 팀 PC에서 React 시연하기

2026-12-02에 팀 저장소의 `main@8d41141`에서 검증했습니다. Docker와 Compose가 실행 중인 PC에서 다음 순서로 준비해 주세요. 설문과 카탈로그는 저장소에 포함됩니다. 빈 DB에서 기본 Compose만 실행하면 상태 검사는 통과하지만 메뉴는 0건이고, 시연 계정이 설정되지 않아 로그인은 503을 반환합니다.

```sh
git clone https://github.com/seoJing/opensourceSW.git opensw-review
cd opensw-review
docker compose -p opensw-review build backend
docker compose -p opensw-review run --rm --no-deps --entrypoint java backend "-Dloader.main=com.suwontrip.app.auth.support.PasswordHashTool" -cp /app/app.jar org.springframework.boot.loader.launch.PropertiesLauncher
```

마지막 명령에서 검토용 비밀번호를 정한 뒤, 출력된 해시를 같은 터미널에서 입력합니다. 새 검토용 DB의 볼륨 이름을 지정합니다.

Windows PowerShell

```powershell
$env:DEMO_PASSWORD_HASH = Read-Host '출력된 BCrypt 해시'
$env:SUWON_DB_VOLUME = 'opensw_review_db'
```

Bash

```bash
read -rs -p '출력된 BCrypt 해시: ' DEMO_PASSWORD_HASH
echo
export DEMO_PASSWORD_HASH
export SUWON_DB_VOLUME=opensw_review_db
```

```sh
docker compose -p opensw-review -f docker-compose.yml -f backend/compose.preferences.yml -f backend/compose.catalog.yml -f backend/compose.preview.yml up --build -d --wait
```

[팀 React 화면](http://localhost:3000/)에서 `fe-demo`와 앞에서 정한 비밀번호로 로그인합니다. 설문을 저장하고 첫 추천을 받은 뒤 다음 메뉴를 요청해 카드가 바뀌는지 확인합니다. 새로고침하면 저장한 답변으로 추천을 다시 받을 수 있습니다.

[API 검토 화면](http://localhost:18766/)에서는 같은 계정으로 로그인해 요청·응답 JSON과 두 카드의 `menu.id`를 비교할 수 있습니다. 기본 포트 3000·8080을 비워 주세요. 검토 포트 18766이 사용 중이면 실행 전에 `API_PREVIEW_PORT`에 빈 포트를 지정합니다.

DB에서 고정본 카페 320곳·메뉴 5,011건을 확인하는 명령입니다.

```sh
docker compose -p opensw-review exec -T db psql -U suwon_app -d suwon_trip -c "SELECT cafe_count, menu_count FROM catalog_dataset;"
```

종료할 때 다음 명령을 사용합니다. 이후 같은 볼륨으로 시작하면 저장한 답변을 다시 읽습니다.

```sh
docker compose -p opensw-review -f docker-compose.yml -f backend/compose.preferences.yml -f backend/compose.catalog.yml -f backend/compose.preview.yml down
```

기존 카탈로그나 설문 DB를 재사용하려면 `SUWON_DB_VOLUME`에 기존 볼륨 이름을 지정합니다. 그 볼륨을 사용하는 기존 DB 컨테이너를 먼저 종료하세요. 같은 버전·해시의 카탈로그는 중복 적재되지 않습니다.

## 브라우저 요청 순서

| 시점 | API | 화면에서 처리할 값 |
| --- | --- | --- |
| 최초 진입·새로고침 | GET /api/v1/auth/session | 인증 상태와 CSRF 토큰을 받습니다. 이미 로그인했다면 설문 정의와 저장값을 조회합니다. |
| 로그인 | POST /api/v1/auth/session | `{loginId, password}`와 현재 CSRF 토큰을 보냅니다. 성공 응답의 새 토큰을 사용합니다. |
| 설문 열기 | GET /api/v1/preference-questionnaire 및 GET /api/v1/me/preferences | 두 요청을 병렬로 보낼 수 있습니다. 저장값이 있고 버전이 일치하면 복원합니다. 구버전이면 새 설문을 안내합니다. |
| 완료·재설문 | PUT /api/v1/me/preferences | 현재 정의의 버전과 모든 문항의 선택지 ID 배열을 보냅니다. 200을 받은 뒤 화면을 이동합니다. |
| 로그아웃 | DELETE /api/v1/auth/session | 현재 CSRF 토큰을 보냅니다. 성공 후 메모리에 보관한 이전 사용자 답을 비웁니다. |

브라우저는 상대 경로 `/api/v1/...`와 같은 출처의 세션 쿠키를 사용합니다. 상태 변경 요청에는 `X-CSRF-TOKEN`, JSON 본문에는 `Content-Type: application/json`이 필요합니다. 비밀번호·쿠키·토큰을 소스나 공유 캡처에 넣지 않습니다.

**프록시 확인** — Vite는 `/api/v1` 요청을 `http://localhost:8080`으로 전달합니다. Compose의 Nginx는 `/api/v1/`을 `http://backend:8080`으로 전달하고 `/api/health`도 제공합니다. React 주소에서 `GET /api/v1/auth/session`을 열면 로그인 전에도 `authenticated: false`와 CSRF 토큰이 담긴 JSON을 받아야 해요. HTML이 돌아오면 접속한 포트와 프록시 경로를 확인하세요.

## 설문 화면에서 지킬 규칙

- 문항 수·문구·선택 시 허용 개수는 조회 응답에서 가져옵니다. 문항 ID와 선택지 ID를 한 쌍으로 취급합니다. Q1의 A와 Q4의 A는 다른 답입니다. 화면 장식용 심볼·설명은 응답에 없습니다.
- v0.1.0에서 Q1=A(음료)일 때만 Q4를 표시합니다. Q1이 바뀌어 Q4가 숨겨지면 이전 선택을 지우고 `{"questionId":"Q4","optionIds":[]}`로 제출합니다. 이 표시 조건은 현재 조회 응답에 별도 필드로 제공되지 않습니다.
- 전체 정의 순서로 모든 문항을 보냅니다. 미응답은 빈 배열, ‘상관없음’을 직접 골랐다면 해당 선택지 ID를 보냅니다. 저장 API에는 `userId`나 계산한 속성값을 보내지 않습니다.
- 401이면 로그인 상태를 확인합니다. 403이면 세션과 CSRF 값을 갱신합니다. 409이면 정의를 다시 받아 재설문을 안내합니다. 422이면 입력을 유지한 채 `errors[].questionId`로 오류를 표시합니다.
- 저장 성공 뒤 추천 API를 호출합니다. 카드 안의 카페 정보로 매장 화면을 열고, 빈 결과일 때는 제외 목록을 초기화할지 사용자가 선택합니다.

## 추천 카드와 매장 표시

같은 출처에서 로그인 세션과 현재 `X-CSRF-TOKEN`을 사용해
`POST /api/v1/menu-recommendations`에 `{"excludedMenuIds":[]}`를 보냅니다.
`200`이면 `menu`를 먼저 확인합니다. null이면 빈 상태를 표시합니다.
카드를 넘길 때 표시한 `menu.id`를 중복 없이 제외 목록에 추가합니다(최대 100개).
카드 선택 시 `menu.cafe`의 매장명·도로명 주소·좌표·길찾기 링크를 바로 사용합니다.
`menu.cafe.id`와 `menu.cafeId`는 같습니다. 좌표 또는 링크가 null이면 해당 기능을 숨기고
주소 복사를 제공합니다. `menu.imageUrl`이 있으면 브라우저에서 해당 HTTPS 주소를
이미지로 표시합니다. 주소가 null이거나 외부 이미지 로딩이 실패하면 기본 이미지를 사용합니다.

12월 3일 기준 고정 카탈로그 메뉴 5,011개 중 사진을 확인한 4,024개에 URL을 연결했습니다.
나머지 987개도 추천에 포함됩니다. 사진 URL은 Flyway가 DB에 추가하므로 기존 시연
볼륨을 유지한 채 위 Compose 명령으로 백엔드를 다시 빌드하고 시작하면 됩니다.

`401`은 로그인, `403`은 세션·CSRF 갱신, `409 PREFERENCES_REQUIRED`는 설문 재제출로 연결합니다.
`500/503`은 현재 카드를 보존하고 재시도를 안내합니다. 추천에는 활성 카탈로그가 필요합니다. 위의 통합 실행 명령으로 설문과 카탈로그를 함께 활성화하세요. MVP에서는 고정본의 메뉴 5,011건을 판매 가능으로 간주합니다. 첫 추천은 메뉴와 매장을 반환하고, 본 메뉴를 제외하면 다음 카드를 반환합니다. 후보가 비면 `{"menu":null}`입니다. 카드에 실시간 재고 확인 표시를 붙이지 마세요.
