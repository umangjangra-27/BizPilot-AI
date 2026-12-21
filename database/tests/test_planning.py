import json
from io import BytesIO
from uuid import uuid4

from docx import Document
from pypdf import PdfReader
from test_api import api  # noqa: F401

from api.planning import BLOCKS, QUADRANTS, TOPICS, Generation, Intake
from api.services import inference
from api.services.plan_ai import generate_preview

root = "/business-plans"


def test_plan_retries_only_invalid_fields(monkeypatch):
    from types import SimpleNamespace

    plan = SimpleNamespace(intake=Intake(idea="Deliver lunch boxes to offices"), sections=[])
    requested = []

    def model(system, content, schema, max_tokens):
        keys = schema["required"]
        requested.append(keys)
        result = {k: "Ask potential customers about delivery options." for k in keys}
        if len(requested) == 1:
            result[keys[1]] = "Revenue will grow 50%."
        return json.dumps(result)

    monkeypatch.setattr(inference, "generate", model)
    result = generate_preview(plan, Generation(kind="plan", revision=1, batch=0))
    assert requested == [list(TOPICS[:5]), [TOPICS[1]]]
    assert [s.title for s in result.sections] == list(TOPICS[:5])
    assert all("50%" not in s.body for s in result.sections)


def test_strategy(api, monkeypatch):  # noqa: F811
    call, wid, _, _, client = api
    assert client.get("/api/v1" + root + "/library").status_code == 401
    call("GET", root + "/catalog", 403, as_user="outsider")
    call("POST", root + "/start", 403, {}, as_user="viewer")
    plan = call("POST", root + "/start", 201, {"title": "Studio"})
    path = root + "/" + plan["id"]
    other = call("POST", "/workspaces", 201, {"name": "Other"})["id"]
    call("GET", path + "/strategy", 404, wid=other)
    call("POST", root + "/start", 404, {"business_id": plan["business_id"]}, wid=other)
    call("POST", path + "/generate", 422, {"kind": "plan", "revision": 1})

    def save(data, status=200, **kw):
        return call("PATCH", path + "/strategy", status, {"revision": plan["revision"], **data}, **kw)

    save({"title": "Private"}, 403, as_user="viewer")
    save({"title": "Private"}, 404, wid=other)
    plan = save({"intake": {"idea": "Deliver reusable crates", "stage": "Launch"}})
    plan = save({"intake": {"customers": "Grocers"}, "status": "active"})
    assert plan["intake"]["stage"] == "Launch" and plan["revision"] == 3
    save({"revision": 2, "title": "Stale"}, 409)

    def preview(kind, status=200, section=None):
        return call(
            "POST",
            path + "/generate",
            status,
            {"revision": plan["revision"], "kind": kind, "section": section},
        )

    preview("plan", 503)

    def generate(system, content, schema, max_tokens):
        assert "Grocers" in content
        return json.dumps(
            {
                k: (
                    {"finding": "Slow delivery", "reasoning": "Crates require collection"}
                    if k in QUADRANTS
                    else "Test " + k + " with grocers."
                )
                for k in schema["required"]
            }
        )

    monkeypatch.setattr(inference, "generate", generate)
    sections = preview("plan")["sections"]
    assert [s["title"] for s in sections] == list(TOPICS)
    plan = save({"sections": sections})
    example = preview("section", section=TOPICS[1])["sections"]
    assert len(example) == 1
    assert call("GET", path + "/strategy")["sections"] == sections
    example[0]["body"] = "Test a new alternative"
    plan = save({"sections": [sections[0], example[0], *sections[2:]]})
    assert plan["sections"][2:] == sections[2:]
    swot = preview("swot")["swot"]
    assert len(swot) == 4 and all(t["reasoning"] for t in swot)
    monkeypatch.setattr(
        inference, "generate", lambda *a, **kw: json.dumps({TOPICS[0]: "Sales grew 98%"})
    )
    preview("section", 502, TOPICS[0])
    canvas = [{"block": k, "body": "Idea for " + v} for k, v in BLOCKS.items()]
    plan = save(
        {
            "canvas": canvas,
            "swot": swot,
            "goals": [{"horizon": "short", "body": "Run a pilot"}],
            "milestones": [{"due": "2027-03-18", "body": "Review pilot"}],
        }
    )
    number = plan["revision"]
    save({"swot": [swot[0], swot[0]]}, 422)
    plan = save(
        {
            "canvas": list(reversed(plan["canvas"])),
            "swot": [{**swot[0], "body": "Revised"}],
            "goals": [],
        }
    )
    assert plan["canvas"][0]["block"] == "costs" and plan["swot"][0]["body"] == "Revised"
    assert len(call("GET", path + "/versions/" + str(number))["goals"]) == 1
    call("GET", path + "/versions", 404, wid=other)
    call("POST", path + "/versions/1/restore", 403, {"revision": plan["revision"]}, as_user="viewer")
    plan = call(
        "POST", path + "/versions/" + str(number) + "/restore", data={"revision": plan["revision"]}
    )
    assert len(plan["swot"]) == 4 and plan["revision"] > number
    plan = save({"status": "finalized"})
    assert call("GET", path + "/versions")["items"][0]["revision"] == plan["revision"]
    assert call("GET", path, as_user="viewer")["status"] == "finalized"
    call("GET", path + "/export?format=pdf", 404, wid=other)
    call("GET", path + "/export?format=html", 422)
    for fmt in ("pdf", "docx"):
        r = client.get(
            "/api/v1" + path + "/export?format=" + fmt,
            headers={"Authorization": "Bearer viewer", "X-Workspace-ID": wid},
        )
        assert r.status_code == 200 and r.headers["cache-control"] == "no-store"
        buf = BytesIO(r.content)
        content = (
            " ".join(p.extract_text() for p in PdfReader(buf).pages)
            if fmt == "pdf"
            else " ".join(p.text for p in Document(buf).paragraphs)
        )
        for item in (
            "Review pilot",
            "Grocers",
            "Test a new alternative",
            "Slow delivery",
            "Finalized",
            "Cost Structure",
        ):
            assert item in content
    call("DELETE", path + "?revision=1", 409)
    call("DELETE", path, 204)
    call("GET", path + "/export", 404)
    call("GET", path + "/versions", 404)


def test_entries_and_actions(api):  # noqa: F811
    call = api[0]
    row = call("POST", root + "/start", 201, {"title": "Second venture"})
    path = root + "/" + row["id"]
    alt = call("POST", "/workspaces", 201, {"name": "Foreign"})["id"]
    foreign = call("POST", "/projects", 201, {"title": "Elsewhere"}, wid=alt)
    body = {"title": "Check funding", "revision": 1}
    call("POST", path + "/tasks", 404, {**body, "project_id": foreign["id"]})
    call("POST", path + "/tasks", 403, body, as_user="viewer")
    task = call("POST", path + "/tasks", 201, body)
    assert task["title"] == "Check funding"
    for area, props in (
        ("swot", {"quadrant": "threats"}),
        ("canvas", {"block": "costs"}),
        ("goals", {"horizon": "risk"}),
        ("milestones", {"due": "2028-01-02"}),
    ):
        route = path + "/entries/" + area
        item = {"body": "Review", **props}
        data = {"revision": row["revision"], "item": item}
        call("POST", route, 403, data, as_user="viewer")
        row = call("POST", route, 201, data)
        sub = route + "/" + row[area][0]["id"]
        call("PATCH", sub, 409, data)
        row = call("PATCH", sub, data={"revision": row["revision"], "item": {**item, "body": "Retest"}})
        assert row[area][0]["body"] == "Retest"
        row = call("DELETE", sub + "?revision=" + str(row["revision"]))
        assert row[area] == []


def test_empty_intake_and_validation(api):  # noqa: F811
    call = api[0]
    row = call("POST", root + "/start", 201, {})
    path = root + "/" + row["id"] + "/strategy"
    for extra in (
        {"status": "invalid"},
        {"intake": {"stage": "invalid"}},
        {"canvas": [{"block": "users", "body": "Test"}]},
        {"milestones": [{"body": "Pilot", "due": "invalid"}]},
    ):
        call("PATCH", path, 422, {"revision": 1, **extra})
    assert call("GET", path)["revision"] == 1
    assert call("GET", root + "/library")["items"][0]["id"] == row["id"]
    call("GET", root + "/" + str(uuid4()) + "/strategy", 404)
