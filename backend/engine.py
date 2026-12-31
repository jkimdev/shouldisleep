"""Monthly learning policies, discounted incremental returns and scenario analysis."""
from __future__ import annotations

import numpy as np
from scipy.optimize import brentq

IDS = "ABCDEF"
TOL = 1e-10
MULTIPLIERS = (0.75, 1.0, 1.25)


def _coeff(config, rate, difficulty, alpha, efficiency, time):
    ai = -np.expm1(-rate * time)
    decay = alpha * rate if config["model"] == "original" else np.asarray(config["forget"])
    learning = 12 * efficiency * (1 + np.asarray(config["beta"]) * ai) / difficulty
    return learning, decay


def _advance(skills, learning, decay, years):
    total = learning + decay
    gained = -np.expm1(-total * years)
    equilibrium = np.divide(100 * learning, total, out=np.zeros_like(total), where=total > 0)
    return np.clip(skills + gained * (equilibrium - skills), 0, 100)


def _scenarios(config, size=1, rng=None):
    factors = np.ones((size, 8)) if rng is None else rng.triangular(*MULTIPLIERS, size=(size, 8))
    return (config["rate"] * factors[:, 0, None], factors[:, 1, None],
            np.asarray(config["alpha"]) * factors[:, 2, None],
            np.asarray(config["difficulty"]) * factors[:, 3:])


def _evaluate(config, plans, scenarios=None, history=False):
    """Vectorize over scenarios and candidate policies, retaining only requested history."""
    rate, efficiency, alpha, difficulty = scenarios if scenarios is not None else _scenarios(config)
    n, policies = len(rate), plans.shape[1]
    shape = (n, policies)
    weights = np.array(config["weights"])
    skills = np.broadcast_to(config["initial"], (*shape, 5)).astype(float, copy=True)
    score = skills @ weights
    margin = np.minimum(score - config["target"], skills[..., :4].min(-1) - config["floor"])
    expert = np.where(margin >= -TOL, 0, -1)
    paid = np.zeros(shape)
    utility = np.zeros(shape)
    used = np.zeros(policies)
    breakeven = np.full(shape, -1)
    gamma = np.asarray(config["gamma"])
    decay = alpha * rate if config["model"] == "original" else np.array(config["forget"])
    income_gap = (config["goal"] - config["income"]) / 1200
    hourly = config["cost"] + max(config["opportunity"], config["alternative"])
    substeps = config.get("substeps", 1)
    years_per_step = 1 / (12 * substeps)
    points = [[] for _ in range(policies)]

    def record(month, allocation, ai):
        for idx, series in enumerate(points):
            series.append(dict(month=month, score=float(score[0, idx]), skills=skills[0, idx].tolist(),
                               ai=float(ai), hours=float(used[idx]),
                               unused=float(max(0, month * config["hours"] - used[idx])),
                               utility=float(utility[0, idx]), allocation=allocation[idx].tolist()))

    if history:
        record(0, np.zeros((policies, 5)), 0)

    for month, allocation in enumerate(plans, start=1):
        for sub in range(substeps):
            middle = (month - 1 + (sub + 0.5) / substeps) / 12
            learning, _ = _coeff(config, rate, difficulty, alpha, efficiency, middle)
            skills = _advance(skills, learning[:, None, :] * allocation, decay[..., None, :], years_per_step)
        time = month / 12
        score = skills @ weights
        margin = np.minimum(score - config["target"], skills[..., :4].min(-1) - config["floor"])
        expert = np.where((expert < 0) & (margin >= -TOL), month, expert)
        ai = -np.expm1(-rate * time)
        market = weights * (1 + gamma * ai)
        if config["model"] == "improved":
            market *= np.exp(-alpha * rate * time)
        baseline = np.array(config["initial"]) * np.exp(-decay * time)
        extra = ((skills - baseline[..., None, :]) * market[:, None, :]).sum(-1)
        hours = allocation.sum(-1)
        used += hours
        extra[:, used == 0] = 0
        cost = hourly * hours + config["ai_cost"] * (hours > 0)
        discount = np.exp(-config["discount"] * time)
        paid += cost * discount
        utility += (income_gap * extra - cost) * discount
        breakeven = np.where((breakeven < 0) & (paid > 0) & (utility >= 0), month, breakeven)
        if history:
            record(month, allocation, ai[0, 0])
    return dict(score=score, expert=expert, margin=margin, utility=utility, cost=paid,
                breakeven=breakeven, points=points)


def _allocation(config, skills, year, lookahead, enforce_floor):
    """Solve a frozen-rate separable concave surrogate with one scalar shadow price."""
    budget = config["hours"]
    rate = config["rate"]
    difficulty = np.array(config["difficulty"])
    learning, decay = _coeff(config, rate, difficulty, np.array(config["alpha"]), 1, year + lookahead / 2)
    base = skills * np.exp(-decay * lookahead)
    slope = learning * lookahead
    lower = np.zeros(5)
    if enforce_floor:
        target = min(config["floor"], 100 - 1e-9)
        ratio = np.maximum(100 - base[:4], 100 - target) / (100 - target)
        lower[:4] = np.log(ratio) / np.maximum(slope[:4], 1e-15)
    if lower.sum() >= budget:
        return lower * (budget / lower.sum()) if lower.sum() else lower
    gradient = np.asarray(config["weights"]) * (100 - base) * slope
    positive = gradient > 0
    if not positive.any():
        return lower
    log_grad = np.log(gradient[positive])

    def at_price(log_price):
        allocation = lower.copy()
        allocation[positive] = np.maximum(lower[positive], (log_grad - log_price) / slope[positive])
        return allocation

    hi = log_grad.max()
    lo = (log_grad - slope[positive] * budget).min() - 1
    price = brentq(lambda p: at_price(p).sum() - budget, lo, hi, xtol=1e-10)
    result = at_price(price)
    if result.sum() == 0:
        result[gradient.argmax()] = budget
        return result
    return result * (budget / result.sum())


def _candidate(config, horizon, floor):
    skills = np.array(config["initial"], dtype=float)
    rows = []
    for year in range(config["years"]):
        remaining = config["years"] - year
        lookahead = min(remaining, horizon)
        allocation = _allocation(config, skills, year, lookahead, floor)
        rows.extend([allocation] * 12)
        learning, decay = _coeff(config, config["rate"], np.array(config["difficulty"]),
                                 np.array(config["alpha"]), 1, year + 0.5)
        skills = _advance(skills, allocation * learning, decay, 1)
    return np.array(rows)


def _plans(config):
    months = 12 * config["years"]
    w = np.asarray(config["weights"])
    a = np.tile(config["hours"] * w, (months, 1))
    b = a.copy()
    b[:config["wait"]] = 0
    c = a.copy()
    alpha = np.asarray(config["alpha"])
    if alpha.max() > 0:
        keep = alpha < alpha.max()
        share = w * keep
        if keep.any() and share.sum() == 0:
            share = keep.astype(float)
        c[:config["wait"]] = config["hours"] * share / (share.sum() or 1)
    e = np.tile(np.asarray(config["custom"], dtype=float), (months, 1))
    for yr, row in enumerate(config["annual"][:config["years"]]):
        e[yr * 12:yr * 12 + 12] = row
    e[np.arange(months)[:, None] < np.array(config["starts"])] = 0
    candidates = [a, b, c, e]
    for horizon in sorted({1, 3, 6, config["years"]}):
        if horizon <= config["years"]:
            for floor in (False, True):
                candidates.append(_candidate(config, horizon, floor))
    options = np.stack(candidates, axis=1)
    outcome = _evaluate(config, options)
    def expert_order(idx):
        month = outcome["expert"][0, idx]
        return (month if month >= 0 else np.inf, -outcome["margin"][0, idx], idx)
    d = min(range(len(candidates)), key=expert_order)
    f = int(outcome["score"][0].argmax())
    return options[:, [0, 1, 2, d, 3, f]], len(candidates)


def simulate(config):
    plans, count = _plans(config)
    result = _evaluate(config, plans, history=True)
    refined = _evaluate(dict(config, substeps=2 * config.get("substeps", 1)), plans)
    winner = int(result["utility"][0].argmax())
    priority = np.argsort(-plans[0, 3], kind="stable")
    alpha = np.asarray(config["alpha"])
    strategies = []
    for idx, key in enumerate(IDS):
        expert, breakeven = int(result["expert"][0, idx]), int(result["breakeven"][0, idx])
        cost = result["cost"][0, idx]
        strategies.append(dict(id=key, expert=expert if expert >= 0 else None,
                               breakeven=breakeven if breakeven >= 0 else None,
                               roi=float(result["utility"][0, idx] / cost) if cost > 0 else None,
                               points=result["points"][idx]))
    return dict(strategies=strategies, recommended=IDS[winner],
                priority=[int(i) for i in priority if plans[0, 3, i] > 0],
                delegate=np.flatnonzero((alpha > 0) & (alpha == alpha.max())).tolist(),
                diagnostics=dict(step_months=1 / config.get("substeps", 1),
                                 max_score_difference=float(np.abs(refined["score"] - result["score"]).max()),
                                 candidates=count,
                                 method="연도별 1·3·6년 및 잔여 기간의 포화 근사, 필수 하한 적용·미적용 후보를 기본 전략과 비교. 배분 방정식 허용오차 1e-10, 모든 후보 평가 후 종료."))


def monte_carlo(config):
    plans, _ = _plans(config)
    rng = np.random.default_rng(config["seed"])
    experts, wins = [], np.zeros(6)
    for start in range(0, config["runs"], 256):
        size = min(256, config["runs"] - start)
        sample = _evaluate(config, plans, _scenarios(config, size, rng))
        experts.append(sample["expert"])
        utilities = sample["utility"]
        tied = np.isclose(utilities, utilities.max(1, keepdims=True), rtol=1e-12, atol=1e-8)
        wins += (tied / tied.sum(1, keepdims=True)).sum(0)
    achieved = np.concatenate(experts)
    strategies = []
    for idx, key in enumerate(IDS):
        reached = achieved[:, idx][achieved[:, idx] >= 0]
        quantiles = np.quantile(reached, [0.05, 0.5, 0.95]).tolist() if len(reached) else [None] * 3
        strategies.append(dict(id=key, p05=quantiles[0], median=quantiles[1], p95=quantiles[2],
                               success=len(reached) / config["runs"], win=float(wins[idx] / config["runs"])))
    return dict(strategies=strategies, runs=config["runs"], seed=config["seed"])


def sensitivity(config):
    plans, _ = _plans(config)
    base = _evaluate(config, plans)["utility"][0]
    def values(cfg, schedule=plans):
        return _evaluate(cfg, schedule)["utility"][0]

    def scaled(hours):
        if config["hours"] > 0:
            return plans * (hours / config["hours"])
        cfg = dict(config, hours=hours)
        return _plans(cfg)[0]

    grid = []
    for hours in sorted({min(744, round(max(config["hours"], 10) * m, 5)) for m in (0, .5, 1, 1.5, 2)} | {config["hours"]}):
        schedule = scaled(hours)
        for rate in sorted({min(100, round(max(config["rate"], .1) * m, 5)) for m in (0, .5, 1, 1.5, 2)} | {config["rate"]}):
            utility = values(dict(config, hours=hours, rate=rate), schedule)
            winner = int(utility.argmax())
            grid.append(dict(hours=hours, rate=rate, winner=IDS[winner], utility=float(utility[winner])))
    months = 12 * config["years"]
    delays = range(months + 1)
    delayed = np.repeat(plans[:, :1], len(delays), axis=1)
    delayed[np.arange(months)[:, None] < np.array(delays)] = 0
    waits = [dict(wait=w, utility=float(v)) for w, v in zip(delays, values(config, delayed))]
    replacement = []
    for factor in (0, .5, 1, 1.5, 2):
        utility = values(dict(config, alpha=np.asarray(config["alpha"]) * factor))
        replacement.append(dict(factor=factor, strategies=[dict(id=k, utility=float(v)) for k,v in zip(IDS, utility)]))
    marginal = values(dict(config, hours=config["hours"] + 1), plans[:, :1] + np.eye(5)[None, :, :]) - base[0]
    impacts = []
    for key, floor in (("rate", .1), ("hours", 10), ("difficulty", 1), ("alpha", .1),
                       ("opportunity", 1000), ("discount", .01), ("goal", 1000000)):
        old = np.asarray(config[key])
        new = old + .1 * np.maximum(old, floor)
        schedule = scaled(float(new))[:, :1] if key == "hours" else plans[:, :1]
        delta = values(dict(config, **{key: new}), schedule)[0] - base[0]
        impacts.append(dict(key=key, change=float(delta)))
    return dict(grid=grid, waits=waits, replacement=replacement, marginal=marginal.tolist(),
                impacts=sorted(impacts, key=lambda x: -abs(x["change"])))
