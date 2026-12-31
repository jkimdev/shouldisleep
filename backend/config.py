"""Public configuration schema. All skill vectors follow K, L, E, J, T."""
import csv
import math
from pathlib import Path
from typing import Annotated, Literal, Self

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, model_validator

ROOT = Path(__file__).resolve().parents[1]
Number = Annotated[float, Field(ge=0, le=1e12, allow_inf_nan=False)]
Score = Annotated[float, Field(ge=0, le=100, allow_inf_nan=False)]
Fraction = Annotated[float, Field(ge=0, le=1, allow_inf_nan=False)]
Difficulty = Annotated[float, Field(ge=1e-6, le=1e8, allow_inf_nan=False)]
Coefficient = Annotated[float, Field(ge=0, le=100, allow_inf_nan=False)]
Hours = Annotated[float, Field(ge=0, le=744, allow_inf_nan=False)]
Months = Annotated[int, Field(ge=0, le=1200)]
Five = Field(min_length=5, max_length=5)
Label = Annotated[str, Field(min_length=1, max_length=100)]


def check_weights(values: list[float]) -> list[float]:
    if not math.isclose(sum(values), 1.0, abs_tol=1e-7, rel_tol=0):
        raise ValueError("가중치의 합은 1이어야 합니다.")
    return values


Weights = Annotated[list[Fraction], Five, AfterValidator(check_weights)]
Allocation = Annotated[list[Hours], Five]


def occupations() -> list[dict]:
    with (ROOT / "research/04_occupation_weights.csv").open(encoding="utf-8-sig", newline="") as file:
        return [
            {"name": row["name_ko"], "weights": check_weights([float(row[key]) for key in "KLEJT"])}
            for row in csv.DictReader(file)
        ]


class Config(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, validate_default=True)
    occupation: Label = "소프트웨어"
    weights: Weights = [0.2, 0.25, 0.2, 0.15, 0.2]
    model: Literal["original", "improved"] = "improved"
    initial: Annotated[list[Score], Five] = [20] * 5
    difficulty: Annotated[list[Difficulty], Five] = [800, 700, 1100, 900, 250]
    beta: Annotated[list[Coefficient], Five] = [0.4, 0.35, 0.05, 0.15, 0]
    alpha: Annotated[list[Coefficient], Five] = [0, 0, 0, 0, 0.6]
    forget: Annotated[list[Coefficient], Five] = [0] * 5
    gamma: Annotated[list[Coefficient], Five] = [0] * 5
    rate: Coefficient = 0.25
    hours: Hours = 60
    years: Annotated[int, Field(ge=1, le=50)] = 20
    substeps: Annotated[int, Field(ge=1, le=4)] = 1
    wait: Months = 24
    target: Score = 75
    floor: Score = 60
    custom: Allocation = [12, 15, 12, 9, 12]
    starts: Annotated[list[Months], Five] = [0] * 5
    annual: Annotated[list[Allocation], Field(max_length=100)] = []
    income: Number = 40_000_000
    goal: Number = 80_000_000
    cost: Number = 3_000
    opportunity: Number = 10_000
    discount: Coefficient = 0.03
    ai_cost: Number = 30_000
    alternative: Number = 0
    seed: Annotated[int, Field(ge=0, le=2**32 - 1)] = 42
    runs: Annotated[int, Field(ge=1, le=5000)] = 1000

    @model_validator(mode="after")
    def check_budgets(self) -> Self:
        if "custom" not in self.model_fields_set:
            self.custom = [self.hours * w for w in self.weights]
        if any(sum(row) > self.hours + 1e-7 for row in [self.custom, *self.annual]):
            raise ValueError("역량별 월간 학습 시간 합계가 월 예산을 초과했습니다.")
        return self

