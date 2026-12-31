"""API contracts exercise validation and transport without a TCP port."""
import asyncio
import io
import math
import re

import httpx
import pytest

from backend.main import app


def request(method: str, path: str, **kwargs) -> httpx.Response:
    async def send():
        # Some isolated hosts only wake the worker event loop on a timed poll.
        async def tick():
            while True:
                await asyncio.sleep(0.005)
        timer = asyncio.create_task(tick())
        try:
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),
                                         base_url="http://local.test") as client:
                return await client.request(method, path, **kwargs)
        finally:
            timer.cancel()
    return asyncio.run(send())


def test_defaults_are_valid():
    defaults = request("GET", "/api/defaults").json()
    assert len(defaults["occupations"]) >= 9
    assert all(math.isclose(sum(o["weights"]), 1) for o in defaults["occupations"])
    assert defaults["config"]["substeps"] == 1
    assert defaults["config"]["runs"] == 1000
    assert defaults["config"]["weights"] == defaults["occupations"][0]["weights"]


@pytest.mark.parametrize("field,value", [
    ("weights", [0]*5), ("initial", [101]*5), ("difficulty", [0]*5),
    ("custom", [61, 0, 0, 0, 0]), ("annual", [[20]*5]),
    ("starts", [0, 0]), ("rate", -1), ("discount", -0.1), ("hours", 800),
    ("years", 0), ("runs", 5001), ("substeps", 0), ("unknown", 3),
])
def test_invalid_config_is_rejected(field, value):
    response = request("POST", "/api/simulate", json={field: value})
    assert response.status_code == 422
    assert response.json()["detail"]


def test_nonfinite_input_has_valid_json_error():
    response = request("POST", "/api/simulate", content='{"rate":NaN}',
                       headers={"Content-Type": "application/json"})
    assert response.status_code == 422
    assert response.json()["detail"]


def test_short_projection_has_monthly_points():
    config = {"years": 1, "hours": 0, "runs": 3}
    simulation = request("POST", "/api/simulate", json=config)
    assert simulation.status_code == 200
    strategies = simulation.json()["strategies"]
    assert {s["id"] for s in strategies} == set("ABCDEF")
    for strategy in strategies:
        assert [p["month"] for p in strategy["points"]] == list(range(13))
        assert strategy["points"][-1]["hours"] == 0


def test_analyses_accept_zero_budget():
    config = {"years": 1, "hours": 0, "runs": 3}
    sensitivity = request("POST", "/api/sensitivity", json=config)
    assert sensitivity.status_code == 200
    assert len(sensitivity.json()["marginal"]) == 5
    mc = request("POST", "/api/monte-carlo", json=config)
    assert mc.status_code == 200
    assert mc.json()["runs"] == 3
    assert math.isclose(sum(s["win"] for s in mc.json()["strategies"]), 1, abs_tol=1e-6)


def test_built_web_ui_is_served():
    page = request("GET", "/")
    assert page.status_code == 200 and '<div id="app">' in page.text
    for asset in ("/app.js", "/style.css", "/math/katex.css"):
        assert request("GET", asset).status_code == 200, asset


def test_homepage_standards():
    page = request("GET", "/")
    for marker in ('<html lang="ko">', 'name="description"', 'property="og:image"', 'rel="manifest"',
                   'application/ld+json', 'class="skip-link"', "shouldIsleep"):
        assert marker in page.text, marker
    assert page.headers["x-content-type-options"] == "nosniff"
    assert "referrer-policy" in page.headers
    for asset in ("/favicon.svg", "/manifest.webmanifest", "/og.png", "/icon-512.png", "/robots.txt"):
        assert request("GET", asset).status_code == 200, asset
    missing = request("GET", "/no-such-page")
    assert missing.status_code == 404 and "shouldIsleep" in missing.text
    assert request("GET", "/sitemap.xml").status_code == 404  # needs SITE_URL for absolute URLs


def test_site_url_makes_share_links_absolute(monkeypatch):
    from backend import main
    monkeypatch.setattr(main, "SITE_URL", "https://example.test")
    page = request("GET", "/")
    assert 'content="https://example.test/og.png"' in page.text
    assert 'rel="canonical" href="https://example.test/"' in page.text
    assert "https://example.test/" in request("GET", "/sitemap.xml").text
    assert "Sitemap: https://example.test/sitemap.xml" in request("GET", "/robots.txt").text


SHARE = {"job": "소프트웨어", "daily": 2, "level": 10, "ai": 0.25}


def test_verdict_is_plain_and_shareable():
    body = request("GET", "/api/verdict", params=SHARE).json()
    assert body["kind"] in {"study", "sleep", "partial"}
    assert body["title"] and body["sub"] and 1 <= len(body["reasons"]) <= 3
    assert "#shouldIsleep" in body["share_text"] and len(body["share_text"]) < 200
    assert request("GET", "/api/verdict", params={**SHARE, "daily": 3}).status_code == 422


@pytest.mark.parametrize("answers", [SHARE, {"job": "법률", "daily": 4, "level": 65, "ai": 0.1},
                                     {"job": "소프트웨어", "daily": 0.5, "level": 10, "ai": 1.2}])
def test_all_three_verdicts_are_reachable(answers, seen=set()):
    body = request("GET", "/api/verdict", params=answers).json()
    seen.add(body["kind"])
    assert body["badge"] in {"기상 ㄱㄱ", "숙면 허가", "반수면 모드"}


def test_result_card_images():
    from PIL import Image
    for fmt, size in (("wide", (1200, 630)), ("tall", (1080, 1350))):
        res = request("GET", "/card.png", params={**SHARE, "format": fmt})
        assert res.status_code == 200 and res.headers["content-type"] == "image/png"
        assert Image.open(io.BytesIO(res.content)).size == size


def test_shared_link_preview_shows_that_result():
    page = request("GET", "/", params=SHARE).text
    verdict = request("GET", "/api/verdict", params=SHARE).json()
    assert f'content="{verdict["title"]}' in page
    assert 'content="/card.png?job=' in page and 'noindex' in page


def test_each_verdict_kind_appears():
    kinds = {request("GET", "/api/verdict", params=a).json()["kind"] for a in (
        SHARE, {"job": "법률", "daily": 4, "level": 65, "ai": 0.1}, {"job": "소프트웨어", "daily": 0.5, "level": 10, "ai": 1.2})}
    assert kinds == {"study", "sleep", "partial"}
