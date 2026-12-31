"""HTTP entry point for analysis, shareable verdicts and the web UI."""
import html as html_lib
import os
from pathlib import Path

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import HTMLResponse, JSONResponse, PlainTextResponse, Response
from fastapi.staticfiles import StaticFiles

from . import engine, share
from .config import Config, ROOT, occupations

app = FastAPI(title="shouldIsleep", version="1.0.0", description="학습 투자 전략 시뮬레이션 API")
SITE_URL = os.getenv("SITE_URL", "").rstrip("/")
SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Frame-Options": "SAMEORIGIN",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), interest-cohort=()",
}


@app.middleware("http")
async def security_headers(request, call_next):
    response = await call_next(request)
    for key, value in SECURITY_HEADERS.items():
        response.headers.setdefault(key, value)
    if SITE_URL.startswith("https://"):
        response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    return response


@app.exception_handler(RequestValidationError)
async def validation_error(request, exc):
    errors = [{"loc": err["loc"], "msg": err["msg"], "type": err["type"]} for err in exc.errors()]
    return JSONResponse(status_code=422, content={"detail": errors})


@app.get("/api/defaults")
def defaults():
    """기본 시나리오 및 연구 데이터의 분야별 가중치를 읽습니다."""
    return {"config": Config().model_dump(), "occupations": occupations()}


@app.post("/api/simulate")
def simulate(config: Config):
    """두 최적화 목적을 포함한 6개 전략의 월별 결과를 반환합니다."""
    return engine.simulate(config.model_dump())


@app.post("/api/sensitivity")
def sensitivity(config: Config):
    """변수별 민감도, 전략 우세 영역과 자는 기간별 효용을 계산합니다."""
    return engine.sensitivity(config.model_dump())


@app.post("/api/monte-carlo")
def monte_carlo(config: Config):
    """고정 시드와 입력한 표본 수로 불확실성 실험을 실행합니다."""
    return engine.monte_carlo(config.model_dump())


def _answers(job, daily, level, ai):
    answers = share.parse(job, daily, level, ai)
    if answers is None:
        raise HTTPException(422, "job·daily·level·ai는 화면에 제시된 선택지 중 하나여야 합니다.")
    return answers


@app.get("/api/verdict")
def verdict(job: str = Query(...), daily: float = Query(...), level: float = Query(...), ai: float = Query(...)):
    """네 가지 답(분야, 하루 시간, 현재 실력, AI 발전 속도)으로 공부·대기·일부 대기 결론과 쉬운 이유를 반환합니다."""
    answers = _answers(job, daily, level, ai)
    result = share.verdict(answers)
    return {**result, "share_text": share.share_text(result)}


@app.get("/card.png", include_in_schema=False)
def card(job: str, daily: float, level: float, ai: float, format: str = "wide"):
    """결과 공유 이미지. wide=1200×630(링크 미리보기), tall=1080×1350(게시용)."""
    png = share.card_png(_answers(job, daily, level, ai), tall=format == "tall")
    return Response(png, media_type="image/png", headers={"Cache-Control": "public, max-age=86400"})


static_dir = Path(os.getenv("SLEEP_WEB_DIR", ROOT / "frontend/dist"))


def home_page(query: dict | None = None) -> str:
    """Serve the entry page. A shared result link gets that result's title and image in its preview tags;
    with SITE_URL set, share and canonical links become absolute."""
    html = (static_dir / "index.html").read_text(encoding="utf-8")
    answers = None
    if query:
        try:
            answers = share.parse(query.get("job"), float(query["daily"]), float(query["level"]), float(query["ai"]))
        except (KeyError, TypeError, ValueError):
            answers = None
    if answers:
        v = share.verdict(answers)
        title = html_lib.escape(f"{v['title']} — {v['sub']} | shouldIsleep", quote=True)
        desc = html_lib.escape(" · ".join(v["labels"]) + " — " + v["reasons"][0], quote=True)
        from urllib.parse import urlencode
        image = "/card.png?" + html_lib.escape(urlencode(dict(zip(("job", "daily", "level", "ai"), answers))), quote=True)
        for old in ('<meta property="og:title" content="shouldIsleep — AI 기다리면서 자도 됨?">',
                    '<meta name="twitter:title" content="shouldIsleep — AI 기다리면서 자도 됨?">'):
            html = html.replace(old, old.split('content="')[0] + f'content="{title}">')
        for old in ('<meta property="og:description" content="탭 4번이면 끝. 지금 공부할지, AI 기다리면서 잘지 처방전 뽑아 줌">',
                    '<meta name="twitter:description" content="탭 4번이면 끝. 지금 공부할지, AI 기다리면서 잘지 처방전 뽑아 줌">'):
            html = html.replace(old, old.split('content="')[0] + f'content="{desc}">')
        html = html.replace('content="/og.png"', f'content="{image}"').replace('<meta name="robots" content="index,follow">', '<meta name="robots" content="noindex,follow">')
    if SITE_URL:
        site = html_lib.escape(SITE_URL, quote=True)
        html = html.replace('content="/og.png"', f'content="{site}/og.png"').replace('content="/card.png?', f'content="{site}/card.png?').replace(
            "<link rel=\"manifest\"",
            f'<link rel="canonical" href="{site}/">\n<meta property="og:url" content="{site}/">\n<link rel="manifest"', 1)
    return html


if (static_dir / "index.html").is_file():
    @app.get("/", include_in_schema=False)
    @app.get("/index.html", include_in_schema=False)
    def index(request: Request):
        return HTMLResponse(home_page(dict(request.query_params)), headers={"Cache-Control": "no-cache"})

    @app.get("/robots.txt", include_in_schema=False)
    def robots():
        text = (static_dir / "robots.txt").read_text(encoding="utf-8")
        return PlainTextResponse(text + (f"Sitemap: {SITE_URL}/sitemap.xml\n" if SITE_URL else ""))

    @app.get("/sitemap.xml", include_in_schema=False)
    def sitemap():
        if not SITE_URL:
            return Response(status_code=404)
        base = html_lib.escape(SITE_URL)
        xml = ('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
               f"<url><loc>{base}/</loc><changefreq>monthly</changefreq><priority>1.0</priority></url></urlset>\n")
        return Response(xml, media_type="application/xml")

if static_dir.is_dir():
    app.mount("/", StaticFiles(directory=static_dir, html=True), name="web")
