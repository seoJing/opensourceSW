# 카페 지도 — 행궁동 카페 추천

수원 행궁동에서 먹고 싶은 메뉴를 먼저 고르고, 그 메뉴가 등록된 카페의 위치와 길찾기를 확인하는 웹 서비스입니다. 5인 팀이 GitHub Issue와 PR로 협업하고, Docker Compose로 공통 개발 환경을 구성했습니다.

## 주요 기능

| 기능 | 설명 |
| --- | --- |
| 회원가입과 로그인 | 계정을 만들고 로그인하면 이전에 저장한 취향과 내 카페 기록을 불러옵니다. |
| 취향 설문 | 메뉴 종류, 가격대, 단맛, 커피 기반 여부, 제공 온도, 시그니처 여부를 선택합니다. 커피 관련 문항은 음료를 선택했을 때 표시됩니다. 설문은 다시 작성할 수 있습니다. |
| 메뉴 추천 | 저장한 취향과 메뉴 속성이 일치할 때마다 1점을 더합니다. 점수가 높은 메뉴부터 추천하고, 동점이면 카탈로그 등록 순서를 따릅니다. 카드를 넘겨 다른 메뉴를 볼 수 있습니다. |
| 지도와 길찾기 | 추천 메뉴가 등록된 카페를 지도에서 확인하고, 상세 화면에서 주소와 외부 지도 길찾기 링크를 열 수 있습니다. |
| 내 카페 | 즐겨찾기와 최근 본 메뉴·카페를 확인하고, 기록 저장 여부와 기본 정렬을 설정할 수 있습니다. |

## 팀원

| 이름 | 역할 |
| --- | --- |
| 서진규 | 팀장 |
| 강연우 | BE |
| 남경영 | FE |
| 박용민 | BE |
| 심유정 | BE |

## 로컬에서 실행하기

Git과 Docker Desktop 또는 Compose 플러그인이 설치된 Docker Engine이 필요합니다. Node.js, Java, Maven, PostgreSQL은 컨테이너에서 실행합니다.

### 1. 저장소 복제 및 시연 계정 해시 생성

마지막 명령에서 시연용 비밀번호를 입력하면 BCrypt 해시가 출력됩니다.

```sh
git clone https://github.com/seoJing/opensourceSW.git
cd opensourceSW
docker compose -p opensourcesw build backend
docker compose -p opensourcesw run --rm --no-deps --entrypoint java backend "-Dloader.main=com.suwontrip.app.auth.support.PasswordHashTool" -cp /app/app.jar org.springframework.boot.loader.launch.PropertiesLauncher
```

### 2. 현재 터미널에 해시 설정

설문용 Compose 파일은 `DEMO_PASSWORD_HASH`를 요구합니다. 직전에 출력된 해시를 입력 프롬프트에 붙여 넣습니다.

**Windows PowerShell**

```powershell
$env:DEMO_PASSWORD_HASH = Read-Host '출력된 BCrypt 해시'
```

**macOS/Linux**

```sh
printf '출력된 BCrypt 해시: '
IFS= read -r DEMO_PASSWORD_HASH
export DEMO_PASSWORD_HASH
```

### 3. 설문과 추천을 포함해 시작

같은 터미널에서 실행합니다. 설문 정의와 카탈로그 JSON은 저장소에 포함되어 있습니다.

```sh
docker compose -p opensourcesw -f docker-compose.yml -f backend/compose.preferences.yml -f backend/compose.catalog.yml config --quiet
docker compose -p opensourcesw -f docker-compose.yml -f backend/compose.preferences.yml -f backend/compose.catalog.yml up --build -d --wait
docker compose -p opensourcesw ps
```

[카페 지도](http://localhost:3000/)를 열고 `fe-demo`와 1단계에서 입력한 비밀번호로 로그인합니다. 로그인 화면에서 **회원가입**을 선택해 개인 계정을 만들 수도 있습니다. 로그인 후 설문을 작성하면 추천 메뉴와 카페가 표시됩니다.

| 확인 항목 | 주소 |
| --- | --- |
| 카페 지도 | <http://localhost:3000/> |
| 서비스 상태 화면 | <http://localhost:3000/status> |
| Nginx를 통한 백엔드·DB 상태 | <http://localhost:3000/api/health> |
| Spring Boot Actuator | <http://localhost:8080/actuator/health> |

기본 `start` 스크립트는 서비스 연결 확인에 사용할 수 있습니다. 첫 실행에서 설문과 추천까지 사용하려면 위의 확장 Compose 명령을 실행하세요. 시작에 실패하면 아래 명령으로 백엔드 설정과 카탈로그 적재 로그를 확인할 수 있습니다.

```sh
docker compose -p opensourcesw logs --tail=100 backend
```

## 기술 구성

| 영역 | 기술 및 구성 |
| --- | --- |
| 프론트엔드 | React, TypeScript, Vite, SEED Design, Leaflet, Nginx |
| 백엔드 | Java 21, Spring Boot, Spring Security, Maven |
| 데이터베이스 | PostgreSQL, Flyway, Docker named volume |
| 개발과 협업 | Docker Compose, GitHub Issue·PR, GitHub Actions |

Nginx는 `/api/v1/` 요청을 Spring Boot에 전달하고, Spring Boot는 Compose 내부 네트워크의 `db:5432`로 PostgreSQL에 연결합니다. 설문 정의와 카탈로그 JSON은 백엔드 컨테이너에 읽기 전용으로 마운트됩니다.

지도는 OpenStreetMap 원자료로 만든 SVG 위에 Leaflet으로 카페 좌표를 표시합니다. [지도 출처와 범위](frontend/public/maps/README.md)

