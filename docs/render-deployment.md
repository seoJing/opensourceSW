# Render 배포 가이드

기존 Docker Compose의 프론트엔드·백엔드·DB 세 서비스는 로컬 개발에 사용합니다. Render에서는 Web Service 한 개가 React 정적 파일과 Nginx를 실행하고, Nginx가 같은 출처의 `/api/v1/*`을 동일 컨테이너의 Spring Boot Java 21(`127.0.0.1:8080`)로 보냅니다. PostgreSQL은 별도 관리형 서비스로 연결합니다. Render 엣지가 HTTPS를 종료합니다.

## 1. PostgreSQL 만들기

Render Dashboard에서 **New → Postgres**를 선택합니다.

| 항목 | 입력값 |
| --- | --- |
| Name | `haenggung-cafe-db` |
| Database | `suwon_trip` |
| User | 자동 생성 값을 사용 |
| Region | `Singapore` |
| PostgreSQL Version | `18` |
| Compute | `Free` (기간이 제한된 시연) 또는 `0.1c-256mb` (유료 유지) |

생성 후 **Connect → Internal**에서 호스트·DB 이름·사용자 이름·비밀번호를 확인합니다. 같은 계정과 리전의 Web Service에서 내부 호스트를 사용합니다. 외부 연결을 쓸 계획이 없으면 DB의 **Networking → Access Control**에서 외부 접근 규칙을 제거합니다. DB 비밀번호는 Dashboard 환경변수에 직접 입력합니다. [Render Postgres 연결 문서](https://render.com/docs/postgresql-creating-connecting)

## 2. Web Service 만들기

**New → Web Service → Git Provider**에서 저장소를 선택합니다.

| 항목 | 입력값 |
| --- | --- |
| Name | `haenggung-cafe` (이미 사용 중이면 팀 접미사 추가) |
| Repository | `seoJing/opensourceSW` |
| Branch | `main` (#52 병합 후) |
| Language | `Docker` |
| Region | `Singapore` (PostgreSQL과 동일) |
| Root Directory | 비워 둠 (저장소 루트) |
| Dockerfile Path | `./deploy/render/Dockerfile` |
| Docker Build Context Directory | `.` |
| Docker Command | 비워 둠 (이미지의 ENTRYPOINT 사용) |
| Compute | `Free` (512 MB, 0.1 CPU) |
| Health Check Path | `/api/health` |
| Auto Deploy | `Off` (초기 배포는 Dashboard에서 수동 확인) |

두 프로젝트와 배포 파일을 모두 빌드 컨텍스트에서 읽으므로 저장소 루트를 사용합니다. HTTP 헬스 체크는 Nginx를 거쳐 Spring 준비 상태와 DB 연결을 확인합니다. [Render Docker](https://render.com/docs/docker) · [포트 바인딩](https://render.com/docs/web-services) · [헬스 체크](https://render.com/docs/health-checks)

## 3. 환경변수 입력

| 변수 | 값과 처리 |
| --- | --- |
| `SPRING_DATASOURCE_URL` | 필수. `jdbc:postgresql://<Internal Hostname>:5432/<Database>?sslmode=require`. Render의 `postgresql://...` URL 전체를 그대로 붙여넣지 않습니다. |
| `SPRING_DATASOURCE_USERNAME` | 필수. DB의 **User** |
| `SPRING_DATASOURCE_PASSWORD` | 필수. DB의 **Password** |
| `PORT` | Render 제공 기본값 `10000`. 내부 Java 포트 `8080`과 달라야 합니다. |
| `APP_QUESTIONNAIRE_ENABLED`, `APP_QUESTIONNAIRE_PATH` | 이미지 기본값 `true`, `/app/data/questionnaire.json` |
| `APP_CATALOG_ENABLED`, `APP_CATALOG_PATH` | 이미지 기본값 `true`, `/app/data/catalog.json` |
| `SESSION_COOKIE_SECURE` | 시작 스크립트가 `true`로 강제합니다. 기존 HttpOnly·SameSite=Lax·CSRF 처리를 사용합니다. |
| `JAVA_TOOL_OPTIONS` | 이미지 기본 힙 초기 32 MiB, 최대 192 MiB, 코드 캐시 40 MiB, Serial GC, 활성 프로세서 1개, C1 JIT. 무료 플랜의 메모리와 기동 시 CPU 경합을 고려한 값입니다. |
| `DEMO_USER_ID`, `DEMO_DISPLAY_NAME`, `DEMO_LOGIN_ID`, `DEMO_PASSWORD_HASH` | 미설정 권장. 팀이 공유 계정 사용을 결정한 경우 네 변수를 함께 입력합니다. 비밀번호 해시는 BCrypt입니다. 동일 시연 계정의 설문·즐겨찾기·조회 기록은 접속자 사이에 공유됩니다. |
| `AUTH_LOGIN_MAX_ATTEMPTS`, `AUTH_LOGIN_WINDOW`, `AUTH_LOGIN_MAX_TRACKED_CLIENTS` | 애플리케이션 기본값 사용. 회원가입과 로그인 카운터는 별도입니다. |

공개 요청이 넣은 전달 헤더를 신뢰하지 않습니다. Nginx는 TLS 프로토콜을 `https`로 고정하고, 접속한 프록시의 TCP 주소만 loopback의 Tomcat에 전달합니다. Render 엣지 하나를 공유하는 여러 사용자는 같은 요청 제한 버킷을 사용할 수 있습니다. 따라서 사용량이 많은 공개 서비스에서는 Render가 보증하는 클라이언트 IP 전달 규칙을 확인하고 팀과 제한 방식을 재검토합니다. Spring 세션과 요청 제한 카운터는 인스턴스 메모리에 있어 재시작 후 다시 로그인해야 합니다. 계정·선호도·개인 데이터는 PostgreSQL에 남습니다. [Render 엣지와 전달 헤더](https://render.com/articles/how-to-proxy-analytics-through-your-own-domain)

## 4. 첫 배포 확인

1. 환경변수 입력 후 Web Service를 생성합니다. 이후 버전은 **Manual Deploy**에서 선택합니다.
2. 로그에서 Flyway V1~V5 성공과 카탈로그 적재를 확인합니다. V3의 메뉴 사진 연결은 기존 계약을 사용하며 DB에 저장된 주소의 외부 가용성은 별도로 확인합니다.
3. `https://<service>.onrender.com/api/health`가 HTTP 200과 `UP`을 반환하는지 확인합니다.
4. 브라우저에서 신규 가입, 로그인, 설문 저장 및 복원, 사진이 있는 추천, 즐겨찾기와 최근 조회 기록을 확인합니다. 새 브라우저에서 같은 계정으로 로그인해 기록이 복원되는지 확인합니다.
5. HTTPS에서 `JSESSIONID`에 Secure·HttpOnly·SameSite=Lax가 있는지 확인합니다. 재배포 후 새로 로그인하여 DB 데이터가 유지되는지 확인합니다.

## 로컬 이미지 확인

저장소 루트에서 `docker build -f deploy/render/Dockerfile -t opensw-render .`을 실행합니다. 격리 PostgreSQL과 같은 Docker 네트워크에서 Web Service를 `--memory=512m --memory-swap=512m --cpus=0.1`로 실행합니다. 배포 이미지에서 Secure 쿠키를 쓰므로 브라우저 검증에는 앞단 HTTPS 프록시가 필요합니다. 기존 시연용 DB를 검증 이미지에 연결하지 않습니다.

로컬에서 빈 DB까지 포함한 첫 기동은 약 156초가 걸렸고, 기동과 HTTPS 기능 검증 중 Web Service 컨테이너의 메모리 고점은 약 167 MiB였습니다. Render의 기동 시간과 사용량은 Dashboard에서 별도로 확인합니다. 특히 시연 직전에 무료 인스턴스가 중지돼 있었다면 접속 후 `/api/health`가 `UP`이 될 때까지 기다립니다.

## 비용과 지속성

| 조합 | 월 기본 컴퓨팅 비용 |
| --- | --- |
| Free Web + Free Postgres | USD 0, 사용량 한도 내. DB 1 GB, 생성 후 30일 만료 |
| Free Web + 유료 PostgreSQL `0.1c-256mb` | USD 6부터. Web의 콜드 스타트는 계속 발생 |
| Web `0.5c-512mb` + 유료 PostgreSQL `0.1c-256mb` | USD 13부터. Web 메모리는 512 MB |
| Web `1c-2g` + 유료 PostgreSQL `0.1c-256mb` | USD 31부터. 512 MB에서 안정적인 응답을 달성하기 어려울 때 동일 구성을 2 GB에서 실행 |

무료 Web은 15분간 비활성 시 중지되고, 워크스페이스당 월 750 무료 인스턴스 시간을 공유합니다. 사용량 초과, 추가 스토리지 및 워크스페이스 요금은 실제 Dashboard에서 확인합니다. 무료 DB를 운영 데이터 장기 보관에 사용하지 않습니다. [Render 가격표](https://render.com/pricing) · [무료 플랜 제한](https://render.com/docs/free)
