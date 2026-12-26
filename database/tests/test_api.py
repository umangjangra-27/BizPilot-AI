from uuid import uuid4

import httpx
import psycopg
import pytest
from fastapi.testclient import TestClient

from api.main import create_app
from bizdb.access import runtime_engine

BASE = "/api/v1"


@pytest.fixture(scope="module")
def api(db):
    identities = {
        name: str(uuid4()) for name in ("owner", "viewer", "outsider", "member", "admin", "coach")
    }
    if db[1]:
        with psycopg.connect(db[0]) as conn:
            for uid in identities.values():
                conn.execute("insert into auth.users values (%s)", (uid,))
    objects = {}

    def mock(req):
        token = req.headers["authorization"].split()[-1]
        path = req.url.path
        if path == "/auth/v1/user":
            if token == "down":
                raise httpx.ConnectError("private details")
            if token not in identities:
                return httpx.Response(401)
            return httpx.Response(200, json={"id": identities[token]})
        if path == "/auth/v1/logout":
            return httpx.Response(204)
        if path.startswith("/storage/v1/object/"):
            if objects.get("down"):
                raise httpx.ReadTimeout("private details")
            key = path.split("bizpilot-documents/")[1]
            if req.method == "POST":
                objects[key] = req.content
            return httpx.Response(200, content=objects[key])
        raise AssertionError(path)

    with pytest.MonkeyPatch.context() as mp:
        mp.setenv("SUPABASE_URL", "https://test.invalid")
        mp.setenv("SUPABASE_PUBLISHABLE_KEY", "mock")
        mp.delenv("LOCAL_CHAT_MODEL", raising=False)
        engine = runtime_engine()
        with TestClient(create_app(engine, httpx.MockTransport(mock))) as client:

            def request(method, path, status=200, data=None, as_user="owner", wid=None, **kwargs):
                headers = {"Authorization": "Bearer " + as_user, **kwargs.pop("headers", {})}
                if wid:
                    headers["X-Workspace-ID"] = str(wid)
                r = client.request(method, BASE + path, json=data, headers=headers, **kwargs)
                assert r.status_code == status, (method, path, r.status_code, r.text[:300])
                if status >= 400:
                    assert r.json()["request_id"] == r.headers["x-request-id"]
                    assert "private details" not in r.text
                return (
                    r.json()
                    if r.headers.get("content-type", "").startswith("application/json")
                    else r.text
                )

            for name, uid in identities.items():
                assert (
                    request("POST", "/auth/profile", data={"display_name": name}, as_user=name)["id"]
                    == uid
                )
            wid = request("POST", "/workspaces", 201, {"name": "Alpha"})["id"]
            for role in ("admin", "member", "viewer"):
                request(
                    "POST",
                    f"/workspaces/{wid}/members",
                    201,
                    {"role": role, "profile_id": identities[role]},
                )

            def call(*args, **kw):
                kw.setdefault("wid", wid)
                return request(*args, **kw)

            yield call, wid, identities, objects, client
        engine.dispose()


def test_auth(api):
    call, w, users, _, client = api
    assert client.get(BASE + "/auth/me").status_code == 401
    call("GET", "/auth/me", 401, as_user="wrong")
    call("GET", "/auth/me", 503, as_user="down")
    assert call("GET", "/auth/me")["id"] == users["owner"]
    call("POST", "/auth/profile", 422, {"display_name": "fake", "id": users["outsider"]})
    assert call("GET", "/workspaces", as_user="member")["items"][0]["role"] == "member"
    assert call("GET", "/workspaces", as_user="outsider")["items"] == []
    assert call("GET", "/workspaces/" + w)["id"] == w
    call("GET", "/workspaces/" + w, 403, as_user="outsider")
    call("PATCH", "/workspaces/" + w, 403, {"name": "deny"}, as_user="admin")
    assert call("PATCH", "/workspaces/" + w, 200, {"name": "Updated"})["name"] == "Updated"
    call("POST", "/workspaces/" + w + "/members", 422, {"role": "owner", "profile_id": users["viewer"]})
    call("POST", "/auth/logout", 204)
    call("GET", "/projects", 422, wid=None)
    call("GET", "/projects", 403, wid=uuid4())
    call("GET", "/projects", 403, as_user="outsider")
    call("POST", "/projects", 403, {"title": "deny"}, as_user="viewer")
    call("GET", "/finance/transactions", 403, as_user="member")


def test_projects(api):
    call, w, users, _, _ = api
    h = {"Idempotency-Key": str(uuid4())}
    project = call("POST", "/projects", 201, {"title": "Pilot"}, headers=h)["id"]
    call("POST", "/projects", 409, {"title": "Pilot"}, headers=h)
    assert call("GET", "/projects?limit=1")["items"][0]["title"] == "Pilot"
    call("GET", "/projects?limit=0", 422)
    call("PATCH", "/projects/" + project, 200, {"title": "Second"})
    task = {"project_id": project, "title": "Design"}
    call("POST", "/tasks", 422, {**task, "priority": 8})
    call("POST", "/tasks", 409, {**task, "assignee_id": users["outsider"]})
    tid = call("POST", "/tasks", 201, task, as_user="member")["id"]
    assert call("GET", "/tasks")["items"][0]["id"] == tid
    assert call("GET", "/decision-advisor/priorities")["items"][0]["id"] == tid
    call("PATCH", "/tasks/" + tid, 200, {"status": "done"})
    assert call("GET", "/analytics/projects")["completed"] == 1
    other = call("POST", "/workspaces", 201, {"name": "Second"})["id"]
    call("PATCH", "/tasks/" + tid, 404, {"title": "cross"}, wid=other)
    assert not call("GET", "/projects", wid=other)["items"]
    call("DELETE", "/tasks/" + tid, 204)
    call("DELETE", "/projects/" + project, 204)
    assert call("GET", "/projects")["items"] == []


def test_finance(api):
    call = api[0]
    account = call("POST", "/finance/accounts", 201, {"name": "Cash", "currency": "INR"})["id"]
    assert call("GET", "/finance/accounts")["items"]
    data = {
        "account_id": account,
        "amount": "102.50",
        "occurred_at": "2026-01-01T00:00:00Z",
        "external_ref": "sale",
    }
    url = "/finance/transactions"
    tid = call("POST", url, 201, data)["id"]
    call("POST", url, 409, data)
    assert len(call("GET", url)["items"]) == 1
    assert float(call("GET", "/analytics/revenue")["items"][0]["amount"]) == 102.5
    assert float(call("GET", "/finance/summary")[0]["net"]) == 102.5
    correction = call("PATCH", url + "/" + tid, 200, {"amount": "-50"})["id"]
    assert float(call("GET", "/analytics/expenses")["items"][0]["amount"]) == 50
    assert float(call("GET", "/analytics/overview")["balances"][0]["net"]) == -50
    call("DELETE", url + "/" + correction, 204)
    assert not call("GET", url)["items"]


def test_content(api):
    call = api[0]
    bid = call("POST", "/business-profiles", 201, {"name": "Studio"})["id"]
    assert call("GET", "/business-profiles")["items"]
    url = "/business-plans"
    data = {"title": "Launch", "business_id": bid, "sections": [{"title": "Strategy", "body": "Test"}]}
    pid = call("POST", url, 201, data)["id"]
    assert call("GET", url)["items"][0]["sections"] == data["sections"]
    assert call("GET", url + "/" + pid)["status"] == "draft"
    assert call("PATCH", url + "/" + pid, 200, {"status": "active", "sections": []})["sections"] == []
    call("DELETE", url + "/" + pid, 204)
    call("GET", url + "/" + pid, 404)
    campaign = call("POST", "/marketing/campaigns", 201, {"name": "Fall", "objective": "Launch"})["id"]
    assert call("GET", "/marketing/campaigns")["items"]
    url = "/marketing/content"
    cid = call("POST", url, 201, {"title": "Launch", "body": "Content", "campaign_id": campaign})["id"]
    call("PATCH", url + "/" + cid, 200, {"body": "Edited"})
    assert call("GET", url)["items"][0]["body"] == "Edited"
    for path, method, data in [
        (
            "/research",
            "POST",
            {
                "query": "Demand",
                "sources": [
                    {"url": "https://example.org", "title": "Survey", "excerpt": "Local evidence"}
                ],
            },
        ),
        ("/reports", "GET", {"title": "Demand", "body": "Local evidence"}),
    ]:
        rid = call("POST", path, 201, data)["id"]
        assert call("GET", path)["items"]
        assert call("GET", path + "/" + rid)["title"] == "Demand"
        assert "Local evidence" in call(method, path + "/" + rid + "/export")


def test_embedded_stream(api, monkeypatch):
    import json

    from api.services import embedded

    call = api[0]
    monkeypatch.setenv("LOCAL_CHAT_MODEL", embedded.NAME)
    root = "/assistant/conversations"
    cid = call("POST", root, 201, {"title": "A new shop"}, as_user="member")["id"]
    prompt = {"message": "I plan to open a small shop.", "conversation_id": cid}
    calls = []

    def generate(messages):
        calls.append(messages)
        yield "Who are "
        yield "your customers?"

    monkeypatch.setattr(embedded, "stream", generate)
    assert call("GET", "/integrations")["assistant"] == "Qwen3 0.6B"
    call("POST", "/assistant/stream", 404, prompt, as_user="owner")
    call("POST", "/assistant/stream", 403, prompt, as_user="viewer")
    assert not calls
    for message in (prompt["message"], "Students. How can I reach them?"):
        text = call("POST", "/assistant/stream", 200, {**prompt, "message": message}, as_user="member")
        assert [json.loads(line) for line in text.splitlines()] == [
            {"delta": "Who are "},
            {"delta": "your customers?"},
            {"done": True},
        ]
    assert [turn["role"] for turn in calls[1]] == ["system", "user", "assistant", "user"]
    assert calls[1][1]["content"] == prompt["message"]
    assert calls[1][2]["content"] == "Who are your customers?"

    def interrupted(messages):
        yield "incomplete"
        raise RuntimeError("private details")

    monkeypatch.setattr(embedded, "stream", interrupted)
    failed = call("POST", "/assistant/stream", 200, prompt, as_user="member")
    assert "error" in failed and "private details" not in failed
    history = call("GET", root + "/" + cid, as_user="member")["messages"]["items"]
    assert [m["role"] for m in history] == ["user", "assistant", "user", "assistant"]
    call("DELETE", root + "/" + cid, 204, as_user="member")


def test_chat(api):
    call = api[0]
    root = "/assistant/conversations"
    cid = call("POST", root, 201, {"title": "Question"})["id"]
    assert call("GET", root)["items"]
    call("GET", root + "/" + cid, 404, as_user="admin")
    assert (
        "tasks"
        in call("POST", "/assistant/chat", 201, {"message": "tasks", "conversation_id": cid})["body"]
    )
    assert len(call("GET", root + "/" + cid)["messages"]["items"]) == 2
    call("DELETE", root + "/" + cid, 204)
    call("GET", root + "/" + cid, 404)
    for route in ("integrations", "competitors", "forecasting/runs", "automation/workflows", "billing"):
        call("GET", "/" + route)
    call("GET", "/billing", 403, as_user="admin")


def test_documents(api):
    call, w, users, objects, _ = api

    def upload(name, body, mime, status=201):
        return call("POST", "/documents/upload", status, files={"file": (name, body, mime)})

    upload("virus.exe", b"abc", "text/plain", 415)
    upload("data.txt", b"a\0b", "text/plain", 422)
    upload("data.txt", b"x" * 5000001, "text/plain", 413)
    upload("bad.csv", b"a,b\nx", "text/csv", 422)
    objects["down"] = True
    upload("failure.txt", b"test", "text/plain", 504)
    objects["down"] = False
    assert call("GET", "/documents")["items"][0]["upload_status"] == "failed"
    doc = upload("../../notes.txt", b"some text", "text/plain")
    assert doc["file_name"] == "notes.txt" and doc["upload_status"] == "ready"
    url = "/documents/" + doc["id"]
    assert call("GET", url)["size_bytes"] == 9
    call("DELETE", url, 403, as_user="member")
    assert call("POST", url + "/analyse")["result"]["words"] == 2
    call("DELETE", url, 204)
    call("GET", url, 404)
    csv_doc = upload("sheet.csv", b"name,number\na,1", "text/csv")
    path = "/documents/" + csv_doc["id"]
    queued = call("POST", path + "/analyse?background=true", 202, as_user="member")
    assert queued["status"] == "pending"
    latest = call("GET", path + "/analysis")
    assert latest["status"] == "completed" and latest["result"]["lines"] == 2
    assert call("POST", path + "/analyse")["id"] == queued["id"]


def test_rate_limit(api):
    call = api[0]
    # Isolate this window from the member used to request document analysis.
    for i in range(12):
        call(
            "POST",
            "/assistant/chat",
            404,
            {"conversation_id": str(uuid4()), "message": "test"},
            as_user="admin",
        )
    call(
        "POST",
        "/assistant/chat",
        429,
        {"conversation_id": str(uuid4()), "message": "test"},
        as_user="admin",
    )


def test_db_failure(api, monkeypatch):
    import sqlalchemy as sa

    def fail(*args, **kw):
        raise sa.exc.OperationalError("private details", {}, Exception())

    monkeypatch.setattr(api[4].app.state.engine, "connect", fail)
    api[0]("GET", "/auth/me", 503)


def test_assistant_focus(api, monkeypatch):
    import json

    from api.services import embedded

    request = api[0]
    # The rate-limit test deliberately consumes the admin's full window.
    space = request("POST", "/workspaces", 201, {"name": "Coaching"}, as_user="coach")["id"]

    def call(*args, **kwargs):
        kwargs.setdefault("wid", space)
        return request(*args, as_user="coach", **kwargs)

    monkeypatch.setenv("LOCAL_CHAT_MODEL", embedded.NAME)
    calls = []

    def generate(messages):
        calls.append(messages)
        yield "Review the packaging."

    monkeypatch.setattr(embedded, "stream", generate)
    other = call("POST", "/workspaces", 201, {"name": "Elsewhere"})["id"]
    outside = call("POST", "/projects", 201, {"title": "Private"}, wid=other)["id"]
    pid = call("POST", "/projects", 201, {"title": "Bread delivery"})["id"]
    task_id = call("POST", "/tasks", 201, {"project_id": pid, "title": "Check bags", "priority": 5})[
        "id"
    ]
    call("POST", "/tasks", 201, {"project_id": pid, "title": "Done item", "status": "done"})
    for i in range(6):
        call("POST", "/tasks", 201, {"project_id": pid, "title": f"Other {i}"})
    assert call("GET", "/decision-advisor/priorities")["items"][0]["id"] == task_id
    root = "/assistant/conversations"
    cid = call("POST", root, 201, {"title": "Priorities"})["id"]
    prompt = {"message": "What should I do next?", "conversation_id": cid}

    def send(route, status, **focus):
        return call("POST", "/assistant/" + route, status, {**prompt, "focus": focus})

    send("chat", 404, kind="project", id=outside)
    send("stream", 404, kind="project", id=outside)
    send("stream", 422, kind="task", id=task_id, title="Spoof")
    assert not calls
    send("chat", 201, kind="task", id=task_id)
    assert "Check bags" not in calls[0][0]["content"]
    data = json.loads(calls[0][-1]["content"])
    assert data["records"] == {
        "project": "Bread delivery",
        "selected_task": [{"title": "Check bags", "priority": 5, "status": "todo", "due": None}],
    }
    assert len(calls[0]) == 2
    send("stream", 200, kind="project", id=pid)
    data = json.loads(calls[1][-1]["content"])
    tasks = data["records"]["top_open_tasks"]
    assert len(tasks) == 5 and tasks[0]["title"] == "Check bags"
    assert all(t["status"] != "done" for t in tasks)
    assert calls[1][1]["content"] == prompt["message"]
    call("DELETE", "/projects/" + pid, 204)
    send("stream", 404, kind="task", id=task_id)
    assert len(calls) == 2
    assert len(call("GET", root + "/" + cid)["messages"]["items"]) == 4
