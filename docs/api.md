# HTTP API

기본 주소는 `http://127.0.0.1:8000`이다. FastAPI가 생성하는 `/docs`에 필드별 타입과 허용 범위가 있으며 `/openapi.json`으로 명세를 내려받을 수 있다.

| 메서드 | 경로 | 요청 | 응답 |
|---|---|---|---|
| GET | `/api/defaults` | 없음 | 기본 `config`와 직업 목록 `occupations` |
| POST | `/api/simulate` | 설정 | 전략별 월간 경로, 전문가 도달 월, 회수 월, ROI, 추천과 수치 진단 |
| POST | `/api/sensitivity` | 설정 | AI 발전율 × 시간별 승자·효용, 유예 곡선, 대체율 시나리오, 한계효용과 변수 영향도 |
| POST | `/api/monte-carlo` | 설정 | 전략별 도달자 조건부 5·50·95 분위 월, 전체 도달률과 우세 비율 |
| GET | `/api/verdict` | `job`, `daily`, `level`, `ai` 쿼리 | 공부·대기·일부 대기 결론, 쉬운 이유, 공유 문구 |

```bash
curl -sS -X POST http://127.0.0.1:8000/api/simulate \
  -H 'Content-Type: application/json' \
  -d '{"years":5,"hours":40,"wait":12}'
```

설정은 생략한 필드에 기본값을 적용한다. 직접 준 가중치나 시간 배분의 합을 검증한다. 한 역량의 학습 시작 월을 늦추면 그 역량에 배분해 둔 시간은 미사용 시간으로 집계한다. 입력 오류는 HTTP 422와 `detail` 배열에 담긴 필드 위치·메시지·종류로 반환한다.

| 필드 | 단위·범위 | 용도 |
|---|---|---|
| occupation, weights | 이름 1~100자, 5개 비율의 합 1 | 연구 분야 또는 직접 입력한 직업 |
| model | original, improved | 개인 점수 쇠퇴와 시장가치 하락의 적용 방법 |
| initial, target, floor | 0~100점 | 5개 초기 역량, 종합 목표와 K·L·E·J 공통 하한 |
| difficulty | 5개, 시간, 0.000001~100,000,000 | 역량별 성장 시간 상수 |
| beta, alpha, gamma | 5개, 0~100 | AI 학습 가속, 대체, 생산성 보완 계수 |
| forget | 5개, 0~100/년 | 개선식의 개인 망각률 |
| rate, discount | 0~100/년 | AI 발전율과 연속 할인율 |
| years, substeps | 1~50년, 월내 1~4회 | 분석 기간과 적분 분할 |
| hours | 0~744시간/월 | 공통 예산 |
| wait, starts | 0~1,200개월 | 공통 유예, 사용자 정의 역량별 시작 월 |
| custom, annual | 5개 시간/월, 또는 연도별 5개 시간/월 | 각 행의 합 ≤ hours. custom 생략 시 hours × weights, annual이 없는 연도는 custom 적용 |
| income, goal | 원/년 | 현재·목표 소득 |
| cost, opportunity, alternative | 원/시간 | 직접 학습비, 기회비용, 미사용 시간의 대체 가치 |
| ai_cost | 원/월 | 학습한 달에 발생하는 고정 AI 비용 |
| runs, seed | 1~5,000회, 0~4,294,967,295 | 몬테카를로 반복 수와 NumPy 난수 시드 |

5개 역량 벡터의 순서는 지식(K)·논리(L)·경험(E)·판단(J)·도구(T)다. 금액 변수는 0~1조 원 범위다. 모델 입력과 출력의 정확한 단위와 전략 정의는 [설계 문서](../DESIGN.md)에 있다.

### 계산 응답

월별 경로는 0개월 초기 상태부터 종료 월까지 `points`에 담긴다. `allocation`은 해당 월의 실제 학습 시간, `hours`·`unused`는 누적 시간, `utility`는 누적 할인 순효용(원)이다. `expert`·`breakeven`은 첫 달성 월이다. 미도달 및 분모가 0인 ROI는 JSON null로 반환한다. ROI 0.2는 20%다. `diagnostics.max_score_difference`는 동일 정책으로 월내 적분 간격을 절반으로 줄였을 때 전략별 종점 점수 차이의 최댓값(점)이다.

추천은 현재 입력에서 누적 순효용이 가장 큰 전략이다. D는 전문가 도달, F는 마지막 역량 점수를 목표로 후보를 비교한다. 민감도와 몬테카를로가 적용하는 정책·동률 처리와 학습 모형의 한계는 [모델 설계](../DESIGN.md)를 따른다.

