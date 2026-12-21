"""Fit a line only to a consecutive series of completed calendar months."""

from datetime import timedelta
from decimal import ROUND_HALF_UP, Decimal, localcontext

from bizdb.models.finance import FinancialReport, ForecastAssumption, ForecastRun

from ..financial import Point, Projection
from ..repository import create
from .ledger import shift
from .performance import analyse


def rounded(d):
    return d.quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)


def forecast(c, s):
    report = analyse(c, s.period)
    start = s.period.start
    end = s.period.end
    cutoff = end.replace(day=1)
    if (end + timedelta(days=1)).day != 1:
        cutoff = shift(cutoff, -1)
    key = {"cash_flow": "net", "budget": "expenses"}.get(s.metric, s.metric)
    observations = {
        b.label: getattr(b, key)
        for b in report.monthly
        if (b.sale_count if key == "sales" else b.entries)
    }
    history = []
    for back in range(12):
        at = shift(cutoff, -back)
        label = at.strftime("%Y-%m")
        if at < start or label not in observations:
            break
        history.insert(0, Point(month=label, actual=observations[label]))
    result = Projection(
        scenario=s,
        history=history,
        forecast=[],
        model="Monthly linear trend",
        explanation="Insufficient data. Select at least six consecutive complete months ending at the last full month in the range, each with recorded activity for this series.",
    )
    n = len(history)
    if n < 6 or (key != "net" and not any(p.actual for p in history)):
        return result
    with localcontext() as ctx:
        ctx.prec = 48
        mean = sum(p.actual for p in history) / n
        middle = Decimal(n - 1) / 2
        ss = sum((i - middle) ** 2 for i in range(n))
        slope = sum((i - middle) * (p.actual - mean) for i, p in enumerate(history)) / ss

        def fit(x):
            return mean + slope * (x - middle)

        sigma = (sum((p.actual - fit(i)) ** 2 for i, p in enumerate(history)) / (n - 2)).sqrt()
        # Two-sided Student t critical values for residual degrees of freedom 4 through 10.
        t = Decimal(("2.776", "2.571", "2.447", "2.365", "2.306", "2.262", "2.228")[n - 6])

        def adjusted(v):
            if key != "net":
                v = max(Decimal(0), v)
            value = (v + abs(v) * s.adjustment / 100) * (1 + s.buffer / 100)
            return rounded(value if key == "net" else max(Decimal(0), value))

        for x in range(n, n + s.horizon):
            estimate = fit(x)
            width = t * sigma * (1 + Decimal(1) / n + (x - middle) ** 2 / ss).sqrt()
            result.forecast.append(
                Point(
                    month=shift(cutoff, x - n + 1).strftime("%Y-%m"),
                    projected=adjusted(estimate),
                    low=adjusted(estimate - width) if width else None,
                    high=adjusted(estimate + width) if width else None,
                )
            )
    result.explanation = (
        f"Least-squares trend over {n} completed months. Adjustment adds {s.adjustment}% of the absolute baseline to each prediction. "
        + (f"Budget uses expenses plus a {s.buffer}% buffer. " if s.metric == "budget" else "")
        + (
            "Approximate 95% prediction intervals assume independent, normally distributed errors with stable variance. "
            if sigma
            else "No range shown because fitted residuals are zero. "
        )
        + "No seasonality, missing-record correction or guarantees. Scenario changes are applied to the baseline and interval endpoints."
    )
    saved = create(
        c, FinancialReport, starts_on=start, ends_on=end, summary=report.model_dump(mode="json")
    )
    row = create(
        c,
        ForecastRun,
        report_id=saved.id,
        horizon_months=s.horizon,
        model=result.model,
        predictions=result.model_dump(mode="json", exclude={"run_id"}),
    )
    create(
        c,
        ForecastAssumption,
        run_id=row.id,
        metric=s.metric,
        adjustment_pct=s.adjustment,
        buffer_pct=s.buffer,
    )
    result.run_id = row.id
    return result
