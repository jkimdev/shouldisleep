# shouldIsleep

한국어 학습 투자 시뮬레이터다. 직업과 학습 예산을 입력해 지금 공부하는 경우, 기다리는 경우, 일부 기술을 미루는 경우의 **전문가 도달 시점**과 **누적 경제적 가치**를 각각 비교한다. 데이터와 결과는 로컬에서 계산한다.

## 실행

저장소 루트에서 다음 명령을 실행하고 브라우저에서 [시뮬레이터 열기](http://127.0.0.1:8000)를 선택한다. 이 작업 공간에는 Python 3.12 가상환경과 의존성이 준비되어 있다.

```bash
.venv/bin/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

새 환경에서는 먼저 다음과 같이 설치한다. 배포용 화면이 `frontend/dist`에 포함되어 있어 기본 실행에 Node.js 빌드가 필요하지 않다.

```bash
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Docker에서는 다음 명령을 사용한다. 처음 이미지를 만들 때 패키지 저장소 연결이 필요하다. 서버는 데이터를 저장하지 않는다.

```bash
docker compose up --build
```

### 공개 배포

실제 도메인에 배포할 때는 `SITE_URL=https://도메인`을 지정한다. 공유 이미지(og:image)와 canonical 주소가 절대 경로로 바뀌고 `/sitemap.xml`과 robots.txt의 Sitemap 항목이 활성화된다. HTTPS 주소이면 HSTS 헤더를 추가한다. 모든 응답에는 `nosniff`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy` 보안 헤더가 붙는다.

홈페이지는 한국어 `lang`, 설명·Open Graph·Twitter 카드 메타, JSON-LD(WebApplication), SVG 파비콘과 PWA 아이콘·매니페스트, 본문 바로가기 링크, 바닥글 고지, 404 페이지를 갖춘다. 원본 파일은 `frontend/public/`에 있고 `npm run build:static`이 `frontend/dist/`로 복사한다.

## 사용

기본 화면은 X·Threads 공유용 한 장짜리 결과 카드입니다.

1. 네 가지를 고릅니다: 분야, 하루 공부 시간, 지금 실력, AI 발전 속도 예상.
2. 서버가 결론을 냅니다: **잠들지 마세요**(지금 공부) / **주무셔도 돼요**(N개월 뒤 시작) / **반만 주무세요**(AI가 대신할 기술만 미루기). 쉬운 이유 3가지를 함께 보여 줍니다.
3. **X에 공유 · Threads에 공유 · 이미지 저장(1080×1350) · 링크 복사**로 공유합니다. 공유한 링크(`/?job=…&daily=…&level=…&ai=…`)의 미리보기에는 그 결과 제목과 결과 이미지(`/card.png`, 1200×630)가 표시됩니다. X·Threads 미리보기 이미지가 뜨려면 공개 도메인과 `SITE_URL` 설정이 필요합니다.

"어떻게 계산하나요?"는 애니메이션 소개 화면을 엽니다. 바닥글의 "자세한 계산 보기"(`#dashboard`)는 기존 전문가용 분석 화면(만약에?, 운이 다르면?, 공부 계획표, 계산 원리)으로 이어집니다. 결론 API는 `GET /api/verdict?job=&daily=&level=&ai=`입니다.

공유 이미지는 시스템에 설치된 나눔고딕·맑은 고딕 등으로 그린다. Docker 이미지에는 나눔고딕이 포함된다.

## 구조

| 위치 | 담당 기능 |
|---|---|
| frontend/ | 한국어 다크 테마 대시보드(src/app.ts), 쇼릴, ECharts·KaTeX 시각화. 빌드 결과는 frontend/dist |
| backend/engine.py | 역량 성장 적분, 전략 탐색, 민감도, 불확실성 시뮬레이션 |
| backend/config.py | 입력 범위와 예산 검증, 분야별 가중치 연결 |
| backend/main.py | FastAPI 라우팅, 결과 공유 링크 미리보기, 정적 UI 제공 |
| backend/share.py | 4문항 결론, 공유 문구, 공유 이미지 |
| research/ | 직업 자료, 시나리오 가정, 출처와 재현 코드 |
| tests/ | 계산 경계값, HTTP 계약, 공유 화면 검증 |

각 직업의 기본 가중치와 성장 계수는 시나리오 가정이다. 학습 시간·소득 효과와 AI 발전 경로가 결과에 영향을 준다. 모델상의 전문가 기준은 실제 자격 취득이나 채용 결과와 별도로 해석한다. 수치 가정, 전략 간 구조적 차이와 연구 근거는 [모델·아키텍처](DESIGN.md), 경로 및 DB 설계는 [API 명세](docs/api.md)에 정리했다.

## 검증

```bash
.venv/bin/python -m pip install -r requirements-dev.txt
.venv/bin/python -m pytest -q
```

이미 개발 의존성이 준비된 경우 마지막 명령만 실행한다. API 테스트는 ASGI 앱에 요청을 전달하고 임시 SQLite 파일을 사용한다.

## 화면 개발 및 빌드

로컬 배포용 정적 화면과 Next.js 화면은 같은 TypeScript 시뮬레이터를 사용한다. Node.js와 npm으로 프론트엔드 의존성을 설치한 뒤 정적 배포본을 재생성한다.

```bash
cd frontend
npm install
npm run build:static
```

Next.js 개발 서버를 사용하려면 FastAPI를 별도 터미널에서 8000번 포트에 실행하고 `frontend`에서 `npm run dev`를 실행한다. [개발 서버 열기](http://localhost:3000)에서 확인한다. Next.js가 같은 출처의 `/api/*`를 FastAPI로 전달하며 백엔드 주소는 `SLEEP_API_URL`로 바꿀 수 있다. Next.js 배포 빌드는 `npm run build` 후 `npm start`로 실행한다.

직업 기본값의 근거 등급, 분류 대응 및 검증 범위는 [직업 가중치](research/04_occupation_weights.csv), [출처 목록](research/10_sources.csv), [연구 방법](research/11_methodology.md), [검증 보고서](research/12_validation_report.md)에서 확인할 수 있다.
