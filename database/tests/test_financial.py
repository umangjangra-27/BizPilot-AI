from decimal import Decimal as D
from uuid import uuid4

from test_api import api  # noqa: F401

from api.services import inference

TX = "/finance/transactions"
DASH = "/analytics/dashboard"
RUN = "/forecasting/runs"


def make(call, currency="INR"):
    return call("POST", "/finance/accounts", 201, {"currency": currency, "name": "Studio"})["id"]


def period(account):
    return {"currency": "INR", "account_id": account, "start": "2024-01-01", "end": "2024-06-30"}


def entry(account, amount, month=1, **kw):
    return {
        "account_id": account,
        "amount": str(amount),
        "occurred_at": f"2024-{month:02d}-14T12:00:00Z",
        **kw,
    }


def test_vercel_finance_routes(api):  # noqa: F811
    call, _, _, _, client = api
    account = make(call, "CAD")
    call("POST", TX, 201, entry(account, "12.50", description="Route & filter"))
    args = "?path=finance%2Ftransactions&limit=100&offset=0&start=2024-01-01&end=2024-01-31"
    assert "query.path" in call("GET", TX + args, 422)["error"]
    client.app.state.vercel_rewrite = True
    try:
        result = call("GET", TX + args + "&account_id=" + account)
        assert [row["description"] for row in result["items"]] == ["Route & filter"]
        assert not call("GET", TX + args + "&q=unmatched")["items"]
        csv = call("GET", "/finance/export?path=finance&path=export&q=Route+%26+filter")
        assert "Route & filter" in csv
        call("GET", TX + args + "&unknown=1", 422)
        call("GET", TX + args + "&currency=invalid", 422)
        call("GET", TX + args, 403, as_user="viewer")
        call("GET", TX + args, 403, as_user="outsider")
    finally:
        client.app.state.vercel_rewrite = False


def test_ledger(api, monkeypatch):  # noqa: F811
    call = api[0]
    acc = make(call)
    foreign = call("POST", "/workspaces", 201, {"name": "Elsewhere"})["id"]
    project = call("POST", "/projects", 201, {"title": "Launch"})["id"]
    call("POST", "/tasks", 201, {"title": "Ship", "status": "done", "project_id": project})
    scope = {**period(acc), "project_id": project}
    for role in ("member", "viewer", "outsider"):
        call("POST", DASH, 403, scope, as_user=role)
        call("GET", "/finance/export", 403, as_user=role)
        call("GET", "/finance/budgets", 403, as_user=role)
        call("POST", RUN, 403, {"period": scope, "metric": "sales"}, as_user=role)
    call("POST", DASH, 404, scope, wid=foreign)
    call("POST", DASH, 422, {**scope, "currency": "USD"})
    call("POST", DASH, 422, {**scope, "end": "2023-01-01"})
    call("POST", "/finance/accounts", 422, {"name": "Wrong", "currency": "XYZ"})
    call("POST", TX, 422, entry(acc, "0.00001"))
    call("POST", TX, 422, entry(acc, -1, product="Invalid"))
    call("POST", TX, 404, entry(acc, 20, project_id=str(uuid4())))
    first = call(
        "POST",
        TX,
        201,
        entry(
            acc,
            "100.0501",
            product="Notebook",
            external_ref="AB12",
            category="Retail",
            project_id=project,
            notes="one",
        ),
    )
    second = call("POST", TX, 201, entry(acc, "-20.0002", project_id=project, category="Rent"))
    res = call("POST", DASH, data=scope)
    assert D(res["current"]["net"]) == D("80.0499")
    assert D(res["current"]["sales"]) == D("100.0501")
    assert D(res["current"]["margin"]) == D("80.01")
    assert res["growth"]["net"] is None and len(res["monthly"]) == 1
    assert res["projects"][0]["completed"] == 1
    records = call("GET", TX + "?account_id=" + acc + "&limit=1")
    assert records["has_more"]
    assert call("GET", TX + "?q=AB12&account_id=" + acc)["items"][0]["id"] == first["id"]
    call("PATCH", TX + "/" + first["id"], 422, {"amount": "-1"})
    amended = call("PATCH", TX + "/" + first["id"], data={"amount": "120"})
    assert amended["external_ref"] == "AB12"
    assert D(call("POST", DASH, data=scope)["current"]["sales"]) == D(120)
    call("DELETE", TX + "/" + amended["id"], 204)
    assert call("POST", DASH, data=scope)["current"]["sale_count"] == 0
    assert call("POST", DASH, data=scope)["current"]["margin"] is None
    budget = {
        "account_id": acc,
        "category": "Rent",
        "starts_on": "2024-01-01",
        "ends_on": "2024-01-31",
        "amount": "30",
    }
    b = call("POST", "/finance/budgets", 201, budget)
    assert D(b["remaining"]) == D("9.9998")
    call("POST", "/finance/budgets", 409, budget)
    call("PATCH", "/finance/budgets/" + b["id"], data={**budget, "amount": "19"})
    question = {"question": "Which budgets need attention?", "period": period(acc)}
    assert "-1.0002" in call("POST", "/finance/insights", data=question)["answer"]
    monkeypatch.setenv("LOCAL_CHAT_MODEL", "test")

    def topic(system, content, **kw):
        assert "Rent" not in content and "20.0002" not in content
        return '{"topic":"categories"}'

    monkeypatch.setattr(inference, "generate", topic)
    assert "Rent" in call("POST", "/finance/insights", data=question)["answer"]
    report = call("POST", "/finance/reports", 201, period(acc))
    call("GET", "/finance/reports/" + report["id"], 404, wid=foreign)
    call("DELETE", "/finance/budgets/" + b["id"], 204)
    call("DELETE", TX + "/" + second["id"], 204)
    assert D(call("GET", "/finance/reports/" + report["id"])["summary"]["current"]["expenses"]) == D(
        "20.0002"
    )


def test_imports(api):  # noqa: F811
    call = api[0]
    acc = make(call)
    header = "date,amount,currency,category,description,reference,product\n"
    a = "2024-01-01,10.0001,INR,Shop,=SUM(A1),ref-1,Books\n"
    b = "2024-02-01,12.0001,INR,Shop,Books,ref-2,Books\n"

    def upload(rows, preview=False):
        return call(
            "POST",
            "/finance/import" + ("/preview" if preview else ""),
            data={"account_id": acc, "csv_text": header + rows},
        )

    assert len(upload(a + a + b.replace("INR", "USD"))["errors"]) == 2
    assert not call("GET", TX + "?account_id=" + acc)["items"]
    assert upload(a + b, True)["imported"] == 0
    assert upload(a + b)["imported"] == 2
    assert len(upload(a + b)["errors"]) == 2
    report = call("POST", DASH, data={**period(acc), "start": "2024-02-01", "end": "2024-02-29"})
    assert D(report["growth"]["revenue"]) == 20 and report["current"]["imported"] == 1
    exported = call("GET", "/finance/export?account_id=" + acc)
    assert "'=SUM" in exported and acc + ",import" in exported
    other = make(call, "USD")
    assert call("POST", "/finance/import/preview", data={"account_id": other, "csv_text": exported})[
        "errors"
    ]
    call("POST", TX, 201, entry(other, "999"))
    imported = call("POST", DASH, data={**period(acc), "account_id": None, "origin": "import"})
    assert D(imported["current"]["revenue"]) == D("22.0002")
    assert call("POST", DASH, data={**period(acc), "account_id": None})["current"]["entries"] == 2
    call("POST", TX, 201, entry(acc, 30, product="After the cutoff"))
    partial = call("POST", DASH, data={**period(acc), "start": "2024-02-01", "end": "2024-02-10"})
    assert partial["previous_end"] == "2024-01-10"
    assert D(partial["previous"]["sales"]) == D("10.0001")
    assert D(partial["previous"]["revenue"]) == D("10.0001")
    call("POST", DASH, 422, {"start": "2024-02-01", "end": "2024-02-10", "currency": "XYZ"})
    assert upload(a.replace("01-01", "02-30"))["errors"]


def test_forecasts_and_recurring(api):  # noqa: F811
    call = api[0]
    acc = make(call)
    scope = period(acc)

    def predict(metric, **kw):
        return call("POST", RUN, data={"period": scope, "metric": metric, "horizon": 2, **kw})

    assert not predict("revenue")["forecast"]
    call("POST", RUN, 422, {"period": scope, "metric": "cash_flow", "adjustment": 101})
    for i in range(1, 7):
        call("POST", TX, 201, entry(acc, i * 100, i, product="Subscription"))
        call("POST", TX, 201, entry(acc, -(i * 10 + (1 if i == 2 else 0)), i, category="Fees"))
    assert D(predict("revenue", adjustment=10)["forecast"][0]["projected"]) == 770
    short = call("POST", RUN, data={"period": {**scope, "end": "2024-06-28"}, "metric": "revenue"})
    assert len(short["history"]) == 5 and not short["forecast"]
    assert not call("POST", RUN, data={"period": {**scope, "category": "Fees"}, "metric": "revenue"})[
        "forecast"
    ]
    assert D(predict("sales")["forecast"][1]["projected"]) == 800
    cash = predict("cash_flow")
    assert len(cash["history"]) == 6 and cash["forecast"][0]["month"] == "2024-07"
    assert D(cash["forecast"][0]["low"]) < D(cash["forecast"][0]["high"])
    assert D(predict("budget", buffer=15)["forecast"][0]["projected"]) > D(
        predict("expenses")["forecast"][0]["projected"]
    )
    assert call("GET", RUN)["items"][0]["predictions"]["scenario"]["metric"] == "expenses"
    assert call("POST", DASH, data=scope)["current"]["entries"] == 12
    rule = {
        "account_id": acc,
        "description": "Hosting",
        "frequency": "monthly",
        "next_on": "2024-01-31",
        "category": "Hosting",
        "amount": "-10",
    }
    url = "/finance/recurring"
    r = call("POST", url, 201, rule)
    path = url + "/" + r["id"]
    call("POST", path + "/post", 201, rule)
    call("POST", path + "/post", 409, rule)
    assert call("GET", url)["items"][0]["next_on"] == "2024-02-29"
    call("DELETE", path, 204)
