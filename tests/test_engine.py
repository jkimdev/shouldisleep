import json
import math

import numpy as np
import pytest

from backend.config import Config
from backend.engine import monte_carlo, sensitivity, simulate


def config(**changes):
    return Config(years=changes.pop("years", 3), **changes).model_dump()


def by_id(result):
    return {row["id"]: row for row in result["strategies"]}


def test_constant_rate_analytic_solution_and_accounting():
    cfg = config(rate=0, wait=5, hours=50, custom=[0, 10, 10, 10, 10],
                 starts=[0, 2, 0, 0, 0], annual=[[0, 9, 9, 9, 9]])
    strategies = by_id(simulate(cfg))
    for row in strategies.values():
        for p in row["points"]:
            assert p["hours"] + p["unused"] == pytest.approx(50 * p["month"])
            assert sum(p["allocation"]) <= 50 + 1e-8
            assert p["ai"] == 0
            assert all(0 <= x <= 100 for x in p["skills"])
    p = strategies["A"]["points"][-1]
    expected = 100 - 80 * np.exp(-36 * np.array(cfg["weights"]) * 50 / cfg["difficulty"])
    assert p["skills"] == pytest.approx(expected)
    assert strategies["B"]["points"][5]["hours"] == 0
    custom = strategies["E"]["points"]
    assert custom[2]["allocation"] == [0, 0, 9, 9, 9]
    assert custom[3]["allocation"] == [0, 9, 9, 9, 9]
    assert custom[13]["allocation"] == [0, 10, 10, 10, 10]


@pytest.mark.parametrize("model", ["original", "improved"])
def test_zero_time_and_early_success(model):
    cfg = config(hours=0, initial=[80] * 5, model=model, alpha=[1] * 5)
    for row in simulate(cfg)["strategies"]:
        assert row["expert"] == 0
        assert row["roi"] is None
        assert row["breakeven"] is None
        expected = 80 * math.exp(-cfg["rate"] * cfg["years"]) if model == "original" else 80
        assert row["points"][-1]["score"] == pytest.approx(expected)
        assert row["points"][-1]["utility"] == pytest.approx(0, abs=1e-4)


def test_hypothesis_can_reverse_economically():
    free = config(wait=36, cost=0, opportunity=0, ai_cost=0)
    results = by_id(simulate(free))
    assert results["A"]["points"][-1]["utility"] > results["B"]["points"][-1]["utility"]
    assert results["B"]["expert"] is None
    expensive = dict(free, goal=free["income"], cost=5000)
    results = by_id(simulate(expensive))
    assert results["B"]["points"][-1]["utility"] > results["A"]["points"][-1]["utility"]
    assert results["A"]["roi"] == pytest.approx(-1)
    alt = dict(expensive, opportunity=1000)
    same = dict(alt, alternative=999)
    assert by_id(simulate(alt))["A"]["points"] == by_id(simulate(same))["A"]["points"]


def test_optimizer_and_refinement():
    result = simulate(config(years=12))
    strategies = by_id(result)
    assert strategies["D"]["expert"] == min(x["expert"] for x in strategies.values() if x["expert"] is not None)
    assert strategies["F"]["points"][-1]["score"] == max(x["points"][-1]["score"] for x in strategies.values())
    assert result["diagnostics"]["max_score_difference"] < .01
    assert result["diagnostics"]["candidates"] > 6
    baseline = np.array([p["skills"] for p in strategies["A"]["points"]])
    delayed = np.array([p["skills"] for p in strategies["B"]["points"]])
    assert (baseline >= delayed - 1e-10).all()


def test_sensitivity_and_reproducibility():
    cfg = config(runs=32, target=50, floor=30)
    analysis = sensitivity(cfg)
    baseline = simulate(cfg)
    selected = max(x["points"][-1]["utility"] for x in baseline["strategies"])
    cell = next(c for c in analysis["grid"] if (c["rate"], c["hours"]) == (cfg["rate"], cfg["hours"]))
    assert cell["utility"] == pytest.approx(selected)
    assert len(analysis["marginal"]) == 5
    assert [x["wait"] for x in analysis["waits"]][-1] == 36
    first = monte_carlo(cfg)
    assert first == monte_carlo(cfg)
    assert sum(x["win"] for x in first["strategies"]) == pytest.approx(1)
    for s in first["strategies"]:
        assert 0 <= s["success"] <= 1
        if s["success"]:
            assert s["p05"] <= s["median"] <= s["p95"]


def test_extreme_inputs_and_tied_policies():
    cfg = config(difficulty=[1e-6, 1e8, 1, 500, 20], alpha=[100] * 5, beta=[100] * 5,
                 initial=[100, 20, 0, 100, 100], weights=[0, 0, 1, 0, 0], rate=100,
                 floor=100, target=100, hours=744, substeps=4, model="original")
    result = simulate(cfg)
    json.dumps(result, allow_nan=False)
    assert all(max(p["skills"]) <= 100 for row in result["strategies"] for p in row["points"])
    cfg = config(hours=0, runs=16)
    for row in monte_carlo(cfg)["strategies"]:
        assert row["win"] == pytest.approx(1 / 6)
        assert row["median"] is None
    json.dumps(simulate(config(hours=1e-18)), allow_nan=False)
