"""Plain-language verdict for the four-question home page and its shareable result card.

The verdict is computed here (not in the browser) so the web page, social link previews
and the downloadable image all show the same numbers.
"""
from __future__ import annotations

import io
import os
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from . import engine
from .config import Config, occupations

DAILY = {0.5: "30분", 1.0: "1시간", 2.0: "2시간", 4.0: "4시간 이상"}
LEVEL = {10: "완전 뉴비", 30: "기초는 뗌", 50: "밥값은 함", 65: "고수 바이브"}
SPEED = {0.1: "거북이", 0.25: "보통", 0.6: "빠르게", 1.2: "로켓"}
SKILLS = ["전공 지식", "논리·문제 해결", "실무 경험", "판단력", "도구 활용"]
KIND = {
    "study": ("기상 ㄱㄱ", (111, 168, 220)),
    "sleep": ("숙면 허가", (179, 146, 217)),
    "partial": ("반수면 모드", (199, 179, 90)),
}


# ---------- formatting ----------
def _trim(text: str) -> str:
    return text.rstrip("0").rstrip(".") if "." in text else text


def won(x: float) -> str:
    if abs(x) >= 1e8:
        return _trim(f"{x / 1e8:.2f}") + "억 원"
    if abs(x) >= 1e4:
        return _trim(f"{x / 1e4:,.1f}") + "만 원"
    return f"{x:,.0f}원"


def years(months: float) -> str:
    months = int(round(months))
    if months < 12:
        return f"{months}개월"
    if months % 12 == 0:
        return f"{months // 12}년"
    return _trim(f"{months / 12:.1f}") + "년"


def topic(word: str) -> str:
    """Attach 은/는 according to the final consonant."""
    code = ord(word[-1]) - 0xAC00
    return word + ("은" if 0 <= code <= 11171 and code % 28 else "는")


def pct(x: float) -> str:
    if x > 0.995:
        return "거의 모든 경우"
    if x < 0.005:
        return "거의 없는 경우"
    return f"{x * 100:.0f}%"


# ---------- answers ----------
def parse(job: str | None, daily: float | None, level: float | None, ai: float | None) -> tuple | None:
    """Return a hashable answer tuple, or None when any answer is not one of the offered choices."""
    jobs = [o["name"] for o in occupations()]
    if job not in jobs or daily not in DAILY or level not in LEVEL or ai not in SPEED:
        return None
    return job, float(daily), int(level), float(ai)


def default_answers() -> tuple:
    return occupations()[0]["name"], 2.0, 10, 0.25


def config_for(answers: tuple) -> dict:
    job, daily, level, ai = answers
    weights = next(o["weights"] for o in occupations() if o["name"] == job)
    return Config(occupation=job, weights=weights, hours=min(744, daily * 30), initial=[level] * 5, rate=ai).model_dump()


def labels(answers: tuple) -> list[str]:
    job, daily, level, ai = answers
    return [job, f"하루 {DAILY[daily]}", LEVEL[level], f"AI {SPEED[ai]}"]


@lru_cache(maxsize=1024)
def verdict(answers: tuple) -> dict:
    c = config_for(answers)
    sim, sens, mc = engine.simulate(c), engine.sensitivity(c), engine.monte_carlo(c)
    by = {s["id"]: s for s in sim["strategies"]}
    final = {k: s["points"][-1]["utility"] for k, s in by.items()}
    a, b, cc = by["A"], by["B"], by["C"]
    u_a, u_b, u_c = final["A"], final["B"], final["C"]
    horizon, wait = c["years"], c["wait"]
    best = max(sens["waits"], key=lambda w: w["utility"])  # first maximum = shortest wait on ties
    gain = best["utility"] - u_a
    b_win = next(s["win"] for s in mc["strategies"] if s["id"] == "B")
    runs = f"{mc['runs']:,}"
    delegate = [SKILLS[i] for i in sim["delegate"]]

    if best["wait"] > 0 and gain > 0:
        never = best["wait"] >= horizon * 12
        if never:
            return dict(kind="sleep", badge=KIND["sleep"][0], title="이불 밖은 위험해",
                        sub="지금은 공부값이 늘어날 연봉보다 비쌈",
                        reasons=["공부에 드는 시간이랑 돈이, 공부해서 더 벌 돈보다 큼.",
                                 f"{horizon}년 내내 이불 속에 있는 쪽이 {won(gain)} 더 남음. (계산상으론 ㄹㅇ)",
                                 "배우는 재미, 자격증, 이직은 계산에 없음. 그게 목표면 일어나도 ㅇㅋ."],
                        labels=labels(answers))
        saved = c["hours"] * best["wait"]
        return dict(kind="sleep", badge=KIND["sleep"][0], title=f"{years(best['wait'])} 더 자도 됨",
                    sub="AI가 과외쌤 될 때쯤 일어나면 됨",
                    reasons=[f"{years(best['wait'])} 자고 시작해도 {horizon}년 뒤 {won(gain)} 더 남음. 그때쯤 AI가 공부 캐리해 주거든.",
                             f"자는 동안 아끼는 시간 약 {saved:,.0f}시간. 영화 {saved / 2:,.0f}편 정주행 가능.",
                             f"미래 {runs}가지 돌려 보니 자는 쪽이 이긴 건 {pct(b_win)}. 꿈일 수도 있으니 참고만."],
                    labels=labels(answers))

    if u_c > u_a and delegate:
        names = ", ".join(delegate)
        focus = ", ".join([SKILLS[i] for i in sim["priority"] if SKILLS[i] not in delegate][:2])
        faster = (f"전문가 레벨 {years(a['expert'] - cc['expert'])} 먼저 찍고, "
                  if a["expert"] is not None and cc["expert"] is not None and cc["expert"] < a["expert"] else "")
        return dict(kind="partial", badge=KIND["partial"][0], title="한쪽 눈만 감아",
                    sub=f"{topic(names)} AI한테 맡기고, 나머지는 지금 깨서 하자",
                    reasons=[f"{topic(names)} AI가 제일 잘 대신해 줌. {wait}개월쯤 미뤄도 ㄱㅊ.",
                             f"아낀 시간을 {focus}에 쓰면 {faster}{horizon}년 뒤 {won(u_c - u_a)} 더 남음.",
                             f"근데 두 눈 다 감으면 곤란. {wait}개월 푹 자면 {won(u_a - u_b)} 손해임."],
                    labels=labels(answers))

    rec = by[sim["recommended"]] if sim["recommended"] != "B" else a
    lead = rec if rec["expert"] is not None or a["expert"] is None else a
    u_lead = max(u_a, final[rec["id"]])
    reasons = [f"지금 시작하면 약 {years(lead['expert'])} 뒤 '전문가' 레벨 찍음." if lead["expert"] is not None
               else f"지금 속도면 {horizon}년 안에 전문가 레벨은 빡셈. 하루 시간 조금만 늘려 보자."]
    if u_lead > u_b:
        later = (f"{years(b['expert'] - lead['expert'])} 지각에 "
                 if b["expert"] is not None and lead["expert"] is not None else "")
        reasons.append(f"{wait}개월 자고 일어나면 {later}{won(u_lead - u_b)} 손해임.")
    reasons.append(f"미래 {runs}가지 돌려 봤는데, {pct(1 - b_win)}에서 일찍 일어난 쪽이 이김.")
    return dict(kind="study", badge=KIND["study"][0], title="알람 끄지 마", sub="지금 공부하는 게 개이득",
                reasons=reasons[:3], labels=labels(answers))


def share_text(v: dict) -> str:
    return f"AI 기다리면서 자도 됨? 내 수면 처방전 나옴\n「{v['title']}」 {v['sub']}\n너도 받아 봐 #shouldIsleep"


# ---------- image card ----------
FONT_DIRS = [Path(os.getenv("SLEEP_CARD_FONT_DIR", "/nonexistent")), Path("/usr/share/fonts/truetype/nanum"),
             Path.home() / ".local/share/fonts", Path("C:/Windows/Fonts"), Path("/System/Library/Fonts/Supplemental")]
FONT_NAMES = {"regular": ["NanumGothic.ttf", "malgun.ttf", "AppleSDGothicNeo.ttc", "NotoSansCJK-Regular.ttc"],
              "bold": ["NanumGothicExtraBold.ttf", "NanumGothicBold.ttf", "malgunbd.ttf", "NotoSansCJK-Bold.ttc"]}


@lru_cache(maxsize=64)
def font(weight: str, size: int) -> ImageFont.FreeTypeFont:
    for folder in FONT_DIRS:
        for name in FONT_NAMES[weight] + FONT_NAMES["regular"]:
            path = folder / name
            if path.is_file():
                return ImageFont.truetype(str(path), size)
    raise RuntimeError("한국어 글꼴을 찾지 못했습니다. SLEEP_CARD_FONT_DIR로 글꼴 폴더를 지정하세요.")


def _wrap(draw: ImageDraw.ImageDraw, text: str, face, width: int) -> list[str]:
    lines, line = [], ""
    for word in text.split(" "):
        trial = (line + " " + word).strip()
        if draw.textlength(trial, font=face) <= width:
            line = trial
            continue
        if line:
            lines.append(line)
        line = word
        while draw.textlength(line, font=face) > width:  # very long token: break by character
            cut = len(line)
            while cut > 1 and draw.textlength(line[:cut], font=face) > width:
                cut -= 1
            lines.append(line[:cut])
            line = line[cut:]
    if line:
        lines.append(line)
    return lines


def _logo(draw: ImageDraw.ImageDraw, x: int, y: int, scale: float, accent):
    """The three-wave mark from the web logo, as cubic Bézier segments in its 44×36 viewBox."""
    waves = [[((2, 28), (10, 28), (11, 7), (21, 7)), ((21, 7), (31, 7), (32, 28), (42, 28))],
             [((2, 28), (12, 28), (13, 15), (21, 15)), ((21, 15), (29, 15), (31, 28), (42, 28))],
             [((2, 28), (13, 28), (16, 22), (22, 22)), ((22, 22), (28, 22), (32, 28), (42, 28))]]
    colors = [accent, (184, 184, 184), (232, 232, 232)]
    for segments, color in zip(waves, colors):
        pts = []
        for p0, p1, p2, p3 in segments:
            for i in range(25):
                t = i / 24
                u = 1 - t
                px = u**3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t**3 * p3[0]
                py = u**3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t**3 * p3[1]
                pts.append((x + px * scale, y + py * scale))
        draw.line(pts, fill=color, width=max(2, int(2.6 * scale)), joint="curve")


@lru_cache(maxsize=512)
def card_png(answers: tuple, tall: bool = False) -> bytes:
    v = verdict(answers)
    badge, accent = KIND[v["kind"]]
    w, h = (1080, 1350) if tall else (1200, 630)
    img = Image.new("RGB", (w, h), (18, 18, 18))
    glow = Image.new("RGB", (w, h), (18, 18, 18))
    gd = ImageDraw.Draw(glow)
    for r in range(60, 0, -1):  # soft accent glow in the top-right corner
        k = r / 60
        color = tuple(int(18 + (c - 18) * 0.22 * (1 - k)) for c in accent)
        gd.ellipse([w - 40 - r * 14, -280 - r * 6, w + 300 + r * 6, 60 + r * 8], fill=color)
    img.paste(glow)
    d = ImageDraw.Draw(img)
    pad = 72 if tall else 64
    inner = w - pad * 2

    _logo(d, pad, pad - 6, 1.25, accent)
    brand = font("bold", 34)
    d.text((pad + 66, pad - 2), "should", font=brand, fill=(232, 232, 232))
    x = pad + 66 + d.textlength("should", font=brand)
    d.text((x, pad - 2), "I", font=brand, fill=accent)
    d.text((x + d.textlength("I", font=brand), pad - 2), "sleep", font=brand, fill=(232, 232, 232))

    y = pad + (120 if tall else 82)
    question = font("regular", 34 if tall else 28)
    d.text((pad, y), "AI 기다리면서 자도 됨? · 수면 처방전", font=question, fill=(170, 170, 170))
    y += 62 if tall else 50
    bf = font("bold", 26 if tall else 22)
    bw = d.textlength(badge, font=bf) + 36
    d.rounded_rectangle([pad, y, pad + bw, y + (48 if tall else 42)], radius=24, fill=accent)
    d.text((pad + 18, y + (9 if tall else 8)), badge, font=bf, fill=(16, 16, 16))
    y += 74 if tall else 62
    title = font("bold", 112 if tall else 92)
    d.text((pad, y), v["title"], font=title, fill=(245, 245, 245))
    y += 140 if tall else 112
    sub = font("regular", 40 if tall else 32)
    for line in _wrap(d, v["sub"], sub, inner)[:2]:
        d.text((pad, y), line, font=sub, fill=(214, 214, 214))
        y += 56 if tall else 44

    if tall:
        y += 40
        d.line([pad, y, w - pad, y], fill=(52, 52, 52), width=2)
        y += 44
        rf = font("regular", 31)
        for i, reason in enumerate(v["reasons"][:3], 1):
            d.text((pad, y), f"{i}", font=font("bold", 31), fill=accent)
            for line in _wrap(d, reason, rf, inner - 48)[:3]:
                d.text((pad + 48, y), line, font=rf, fill=(222, 222, 222))
                y += 46
            y += 22

    chip = font("regular", 24 if tall else 21)
    cy = h - pad - (122 if tall else 96)
    cx = pad
    for text in v["labels"]:
        tw = d.textlength(text, font=chip) + 30
        if cx + tw > w - pad:
            break
        d.rounded_rectangle([cx, cy, cx + tw, cy + 42], radius=21, outline=(70, 70, 70), width=2)
        d.text((cx + 15, cy + 8), text, font=chip, fill=(190, 190, 190))
        cx += tw + 10
    foot = font("regular", 22 if tall else 19)
    d.text((pad, h - pad - 28), "나도 처방받기 → shouldIsleep · 재미로 봐도 계산은 찐", font=foot, fill=(120, 120, 120))

    out = io.BytesIO()
    img.save(out, "PNG", optimize=True)
    return out.getvalue()
