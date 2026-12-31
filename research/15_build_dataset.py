"""Generate the versioned research tables. Run from any working directory."""
import argparse
import csv
import json
import math
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
INPUT = ROOT / "input"
SKILLS = ("K", "L", "E", "J", "T")
VERSION = "2026-12-30.1"


def read_rows(path, delimiter=","):
    with path.open(encoding="utf-8", newline="") as stream:
        return list(csv.DictReader(stream, delimiter=delimiter))


def table(filename, fields, rows):
    with (ROOT / filename).open("w", encoding="utf-8", newline="") as stream:
        writer = csv.writer(stream, lineterminator="\n")
        writer.writerow(fields.split())
        writer.writerows(rows)


def write_json(name, value):
    (ROOT / name).write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def families():
    """Read the user-provided priors directly and reject missing or duplicated fields."""
    ids = "software ai_data iot medicine law mathematics business design aquaculture".split()
    names = ["소프트웨어", "AI 데이터과학", "IoT 임베디드", "의학", "법률", "수학", "경영", "디자인", "양식업"]
    labels = {"AI 데이터과학": "AI·데이터과학", "IoT 임베디드": "IoT·임베디드"}
    plan = (ROOT.parent / "plan.md").read_text(encoding="utf-8")
    result = []
    for field_id, name in zip(ids, names):
        matches = re.findall("^" + name + r"\s+([0-9. \t]+)$", plan, re.M)
        if len(matches) != 1:
            raise ValueError(f"{name} 가중치 행을 확인하세요.")
        weights = matches[0].split()
        if len(weights) != 5 or min(map(float, weights)) < 0 or not math.isclose(sum(map(float, weights)), 1):
            raise ValueError(f"{name} 가중치 합계나 범위 오류")
        result.append([field_id, labels.get(name, name), *weights, "D", "PLAN"])
    return result


def taxonomy(pilots):
    snapshot = json.loads((INPUT / "oews_2025.json").read_text())
    output = []
    parents = {}
    by_code = {}
    for level, code, name in snapshot:
        parents[level] = code
        if level != 8:
            continue
        if parents[2][:2] != code[:2] or parents[4][:4] != code[:4] or parents[6][:5] != code[:5]:
            raise ValueError(f"OEWS hierarchy mismatch at {code}")
        by_code[code] = [parents[2], parents[4], parents[6]]
        output.append([f"oews_{code}", name, "en", "US_OEWS", *by_code[code], code, None, None,
                       "reporting_aggregate" if code.endswith("0") else "published_detail", "A", "BLS"])
    for pilot in pilots:
        for code in pilot["oews_codes"].split("|"):
            output.append([pilot["occupation_id"], pilot["name_ko"], "ko", "local_profile",
                           *by_code[code], code, pilot["ksco8_minor"], pilot["field_id"],
                           "candidate_by_task", "C", "BLS|KSCO|KR_GROUPS"])
    assert len(by_code) >= 100
    table("02_occupation_taxonomy.csv", "occupation_id name language scheme major_code minor_code broad_code oews_code ksco8_minor field_id mapping grade source_id", output)
    return len(by_code)


def gap(required, current, transfer):
    return None if transfer is None else max(0, required - current * transfer)


def build():
    pilots = read_rows(INPUT / "pilot.csv")
    assert len({p["occupation_id"] for p in pilots}) == 10
    count = taxonomy(pilots)
    priors = families()
    field_ids = {row[0] for row in priors}
    assert all(p["field_id"] in field_ids for p in pilots)
    table("04_occupation_weights.csv", "field_id name_ko K L E J T grade source_id", priors)

    skill_rows = [
        ("K", "전공 지식", "사실·원리·제약 설명", "사례의 오류를 근거와 함께 교정"),
        ("L", "논리·문제 해결", "문제 분해와 대안 검증", "새 조건에서 반례 또는 검증 절차 제시"),
        ("E", "실무 경험", "상황을 바꿔도 반복 재현하는 독립 수행", "블라인드 과제의 완성도와 재작업률"),
        ("J", "판단·의사결정", "불확실성과 책임을 포함한 선택", "모호한 사례의 대안·중단 판단 근거"),
        ("T", "도구·구현", "주어진 도구로 산출물 구현", "도구 사용 조건을 고정한 기능 검사"),
    ]
    table("03_competency_definition.csv", "skill name_ko construct assessment scale_min scale_max grade source_id",
          [(*row, 0, 100, "D", "PLAN") for row in skill_rows])
    stages = [
        ("entry", "예시를 따라 작업을 분할한다", "직접 지도", "개별 단계"),
        ("junior", "일상 사례를 체크리스트로 수행한다", "작업마다 검토", "정해진 과제"),
        ("intermediate", "새 입력에서도 과제를 완수한다", "예외 시 검토", "전체 산출물"),
        ("proficient", "실패 원인을 진단하고 복구한다", "복잡한 사례 자문", "복구 품질"),
        ("expert", "불확실한 사례의 판단 기준을 설명한다", "독립 수행 및 동료 검토", "팀 품질"),
        ("master", "독립 평가 도구를 설계하고 개선한다", "조직 간 검토", "평가 체계"),
    ]
    stages_output = []
    for p in pilots:
        for stage, action, support, scope in stages:
            stages_output.append([p["occupation_id"], stage, p["task"], action, support, scope,
                                  "AI 허용·금지 점수를 각각 수집", None, None, "D", "DESIGN"])
    table("05_career_stage_weights.csv", "occupation_id stage task stage_anchor review responsibility ai_condition observed_weights observed_floor rubric_grade source_id", stages_output)
    impacts = [
        ("QJE", "customer_support", "field_rollout", "resolved_per_hour", 15, "percent_change", "업무 생산성 보완"),
        ("METR", "experienced_developer", "randomized_trial", "completion_time", 19, "percent_change", "작업시간 증가"),
        ("MIT", "professional_writing", "randomized_trial", "completion_time", -40, "percent_change", "작업시간 감소"),
        ("MATH", "student_math", "randomized_trial", "unaided_performance", None, None, "도구 설계에 따른 독립 수행 차이"),
        ("ILO", "multiple", "exposure_index", "potential_exposure", None, None, "기술적 노출 추정"),
        ("CLAUDE", "multiple", "usage_logs", "platform_activity", None, None, "도구 사용 유형"),
        ("MS", "multiple", "usage_logs", "platform_activity", None, None, "업무 활동 적용 가능성"),
        ("WEF", "multiple", "employer_survey", "expectation", None, None, "고용주 예상"),
    ]
    table("06_ai_impact.csv", "source_id population design outcome estimate unit interpretation mapped_alpha mapped_beta mapped_gamma",
          [(*impact, None, None, None) for impact in impacts])
    curves = [
        ("linear", "a+b*h", "짧은 학습 구간", "포화 없이 범위 초과", "DESIGN"),
        ("logarithmic", "a+b*log(1+h/c)", "초기 빠른 증가", "상한 부재", "DESIGN"),
        ("exponential", "a+(m-a)*(1-exp(-h/H))", "점근 상한", "정체 구간 및 전제 지식 생략", "CURVE"),
        ("power_error", "m-c*(h+h0)^(-p)", "완만한 후기 개선", "개인별 절편·집단 평균의 혼동", "CURVE"),
        ("logistic", "m/(1+exp(-k*(h-h0)))", "도입 지연과 중간 가속", "초기값에 민감", "DESIGN"),
        ("gompertz", "m*exp(-exp(-k*(h-h0)))", "비대칭 S자 성장", "후기 자료 부족 시 불안정", "DESIGN"),
    ]
    table("07_learning_curve.csv", "curve equation use limitation source_id fitted_params",
          [(*r, None) for r in curves])
    table("08_task_analysis.csv", "occupation_id task assessment human_review time_share frequency failure_cost grade source_id",
          [(p["occupation_id"], p["task"], p["assessment"], p["supervision"], None, None, None,
            "D", "NCS_SW" if p["occupation_id"] == "backend" else "DESIGN") for p in pilots])

    defaults = {"difficulty": [800,700,1100,900,250], "beta": [.4,.35,.05,.15,0], "alpha": [0,0,0,0,.6],
                "forget": [0]*5, "gamma": [0]*5, "rate": .25, "hours": 60, "years": 20, "target": 75, "floor": 60,
                "initial": [20]*5}
    defaults.update(occupation="소프트웨어", model="improved", weights=[.2,.25,.2,.15,.2], substeps=1,
                    wait=24, custom=[12,15,12,9,12], starts=[0]*5, annual=[], income=40_000_000,
                    goal=80_000_000, cost=3000, opportunity=10_000, discount=.03, ai_cost=30_000,
                    alternative=0, seed=42, runs=1000)
    write_json("09_model_parameters.json", {"version": VERSION, "order": SKILLS, "grade": "D",
               "sources": ["PLAN","DESIGN"], "defaults": defaults,
               "uncertainty": {"distribution":"triangular", "minimum":.75, "mode":1, "maximum":1.25,
                               "multipliers":["rate","efficiency","alpha","difficulty_K","difficulty_L",
                                              "difficulty_E","difficulty_J","difficulty_T"]}})
    units = {"difficulty":"h", "beta":"1", "alpha":"1", "forget":"1/year", "gamma":"1", "rate":"1/year",
             "hours":"h/month", "years":"year", "target":"points","floor":"points","initial":"points",
             "occupation":"label","model":"enum","weights":"1","substeps":"steps/month","wait":"month",
             "custom":"h/month","starts":"month","annual":"h/month per year", "income":"KRW/year",
             "goal":"KRW/year","cost":"KRW/h","opportunity":"KRW/h","alternative":"KRW/h",
             "discount":"1/year","ai_cost":"KRW/month","seed":"integer","runs":"count"}
    ranges = {"rate":[0, 1], "hours":[0, 120], "difficulty":[125, 2200], "alpha":[0, 1], "beta":[0, 1],
              "forget":[0, 0.1], "gamma":[0, 1], "years":[1, 30], "target":[0, 100], "floor":[0,100],
              "initial":[0,100], "substeps":[1,4], "wait":[0,240], "income":[0,100_000_000],
              "goal":[0,200_000_000], "cost":[0,30_000], "opportunity":[0,50_000], "alternative":[0,50_000],
              "ai_cost":[0,300_000], "discount":[0,.2], "runs":[1,5000], "weights":[0,1]}
    write_json("13_assumptions.json", {"version": VERSION,"scope": "탐색용 범위. 관측 신뢰구간과 API 허용 범위는 별도.",
               "parameters": {k:{"default":v,"unit":units[k],"exploration_range":ranges.get(k),"estimate":None,"grade":"D",
                                   "source_id":"PLAN" if k in ("initial","difficulty","alpha","beta","rate","hours","years","target","floor","weights") else "DESIGN"} for k,v in defaults.items()}})

    evidence = read_rows(INPUT / "source_registry.tsv", "\t")
    assert len({e["source_id"] for e in evidence}) == len(evidence)
    keys = list(evidence[0])
    table("10_sources.csv", " ".join(keys + ["reviewed"]), [(*[row[k] for k in keys],"2026-12-30") for row in evidence])

    transfer = []
    for p in pilots[1:4]:
        for i in SKILLS:
            transfer.append(("backend", p["occupation_id"], i, None, None, None, "U", p["assessment"]))
    table("16_competency_transfer.csv", "from_id to_id skill transfer measured_before measured_after grade validation_task", transfer)
    assert gap(60, 20, 0) == 60 and gap(60,20,1) == 40 and gap(60,20,None) is None
    assert gap(20,80,1) == 0
    importance = {"K":94, "L":72, "E":None, "J":66, "T":75}
    normalized = {k:v/100 if v is not None else None for k,v in importance.items()}
    assert math.isclose(sum(v for v in normalized.values() if v is not None), 3.07)
    write_json("input/onet_example.json", {"occupation_code":"15-1252.00", "source_id":"ONET",
               "importance_standardized":importance, "normalized":normalized, "weights":None, "mapping_grade":"C"})
    return count


def verify_engine():
    sys.path.insert(0, str(ROOT.parent))
    from backend.config import Config
    from backend.engine import MULTIPLIERS, simulate

    release = json.loads((ROOT / "09_model_parameters.json").read_text())
    defaults = release["defaults"]
    if Config().model_dump() != defaults:
        raise ValueError("서비스 기본값이 바뀌었습니다. 버전과 연구 입력을 함께 검토하세요.")
    assert list(MULTIPLIERS) == [release["uncertainty"][k] for k in ("minimum","mode","maximum")]
    profiles = read_rows(INPUT / "pilot.csv")
    weights = {row["field_id"]:[float(row[k]) for k in SKILLS] for row in read_rows(ROOT / "04_occupation_weights.csv")}
    current = [65,70,60,55,70]
    output = []
    for profile in profiles[1:4]:
        no_transfer_hours = None
        for transfer in (0, .5, 1):
            params = {**defaults, "occupation": profile["name_ko"], "weights":weights[profile["field_id"]],
                      "initial":[x * transfer for x in current]}
            cfg = Config.model_validate(params).model_dump()
            result = next(s for s in simulate(cfg)["strategies"] if s["id"]=="D")
            month = result["expert"]
            used = result["points"][month]["hours"] if month is not None else None
            nominal = None if used is None else sum(
                sum(pt["allocation"]) * (cfg["cost"] + max(cfg["alternative"],cfg["opportunity"]))
                + (cfg["ai_cost"] if sum(pt["allocation"]) > 0 else 0) for pt in result["points"][1:month+1])
            if transfer == 0:
                no_transfer_hours = used
            saved = None if used is None or no_transfer_hours is None else no_transfer_hours-used
            output.append([profile["occupation_id"],transfer,month,None if used is None else round(used,4),
                           None if saved is None else round(saved,4),None if nominal is None else round(nominal), "D"])
    table("transfer_scenarios.csv", "to_id assumed_q expert_month hours_to_expert saved_hours_vs_q0 nominal_cost_krw grade", output)
    print("실제 엔진과 기본값, 분포, 전직 3경로 × 전이율 가정 3개 검증 완료")


def build_pdf():
    from xml.sax.saxutils import escape
    from reportlab.lib import colors
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.lib.units import mm
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.cidfonts import UnicodeCIDFont
    from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer

    font = "HYSMyeongJo-Medium"
    pdfmetrics.registerFont(UnicodeCIDFont(font))
    report = SimpleDocTemplate(str(ROOT / "01_research_report.pdf"), title="학습 투자 모형 근거 검토",
                               author="Sleep or Learn", leftMargin=22*mm, rightMargin=22*mm,
                               topMargin=19*mm, bottomMargin=20*mm, invariant=True)
    body = ParagraphStyle("body", fontName=font, fontSize=11, leading=18, wordWrap="CJK", textColor=colors.HexColor("#262626"), spaceAfter=8)
    heading = ParagraphStyle("heading", parent=body, fontSize=16, leading=23, spaceBefore=12, keepWithNext=True)
    els = [Paragraph("학습 투자 모형 근거 검토", heading), Paragraph(VERSION, body), Spacer(1,5*mm)]
    for line in (INPUT / "report.md").read_text().splitlines():
        if not line.strip():
            continue
        els.append(Paragraph(escape(line.lstrip("# ")), heading if line.startswith("#") else body))
    els.append(Paragraph("원문 자료",heading))
    for src in read_rows(ROOT / "10_sources.csv"):
        url = src["url"]
        label = escape(src["source_id"] + " · " + src["title"] + " (" + src["edition"] + ")")
        if url.startswith("https://"):
            label = f'<link href="{escape(url)}">{label}</link>'
        els.append(Paragraph(label, body))
    report.build(els)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--pdf", action="store_true", help="ReportLab로 한국어 보고서도 재생성")
    parser.add_argument("--verify-engine", action="store_true", help="서비스 기본값 검사 및 전직 사례 재계산")
    opts = parser.parse_args()
    count = build()
    if opts.verify_engine:
        verify_engine()
    if opts.pdf:
        build_pdf()
    print(f"{count}개 OEWS 보고 코드, 시범 직업 10개, 분야별 가정 9개 검증 완료")
