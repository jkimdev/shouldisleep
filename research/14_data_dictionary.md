# 데이터 사전

모든 CSV는 UTF-8이다. 빈 셀과 JSON null은 해당 관측 또는 추정이 없음을 나타낸다. 실제 측정값 0은 0으로 저장한다. 날짜는 ISO 달력, 금액은 서비스 설정에서 원, 역량 점수는 0~100이다. 원자료의 중요도 점수는 개인의 수행 점수와 다른 척도다.

|파일|키, 단위, 해석|
|---|---|
|02|공개 직업 행의 occupation_id는 oews_ 접두사를 붙인 코드다. local_profile의 키는 occupation_id와 oews_code의 조합이다. ksco8_minor는 한국 3자리 소분류 후보를 파이프로 이은 값이다. 소스에 없는 대응은 빈 셀이다. major_code, minor_code, broad_code는 OEWS의 실제 부모 행 코드다.|
|03|skill은 K,L,E,J,T, assessment는 제안한 독립 수행 평가다.|
|04|field_id는 서비스 분야의 안정 식별자다. K,L,E,J,T는 비음수 상대 가중치로 합이 1이다.|
|05|occupation_id와 stage가 키다. observed_floor와 observed_weights는 직업·단계 관측을 위한 빈 열이다.|
|06|source_id와 outcome은 관측 연구와 결과 단위다. percent_change는 대조 조건 대비 변화율이다. 소요시간 증가와 해결 건수 증가는 방향이 다르다.|
|07|h는 누적시간, a는 초기 상태 또는 절편, m은 상한, H는 시간상수다. b,c,k,h0,p는 곡선별 계수다. fitted_params는 적합 자료가 없으면 빈 셀이다.|
|08|time_share는 해당 업무 점유율, frequency는 작업 발생 빈도, failure_cost는 오류의 금전 손실이다. 검증되지 않은 칸은 비어 있다.|
|09·13|version은 데이터 릴리스다. default는 시나리오 입력이고 estimate는 실측 추정치다. unit은 단위를, exploration_range는 연구자가 제안한 탐색 구간을 나타낸다. 입력 유효성 범위와 별개다.|
|10|source_id, version에 해당하는 edition, region, sample_method, limit, reuse, reviewed를 통해 자료의 성격을 확인한다. 출판본과 초록 요약만 참조한 항목에는 원문 재배포가 포함되지 않는다.|
|16|from_id와 to_id는 방향이 있는 시범 직업 식별자, skill은 전이할 역량이다. transfer는 [0,1]의 전이율이며 실측 없이는 빈 셀이다.|
|input|oews_2025.json의 각 행은 계층 깊이(2·4·6·8), 코드, 영문 명칭 순서다. pilot.csv에 국내 시범 사례를 보관한다.|
 
A는 공개 관측 또는 공식 코드, B는 검증된 실증 추정, C는 간접 지표·후보 대응, D는 시나리오와 평가 설계, U는 추정 불가다. 한 연구의 관측 결과가 A여도 그 결과를 다른 직무의 모델 계수에 곧바로 쓸 수 없다.
