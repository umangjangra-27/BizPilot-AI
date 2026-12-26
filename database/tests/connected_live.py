"""Opt-in Chrome, local Ollama and Crossref test. No production credentials."""

import os
import socket
import subprocess
import threading
import time
from pathlib import Path
from uuid import uuid4

import httpx
import psycopg
import uvicorn
from alembic import command
from alembic.config import Config

from api.main import create_app
from bizdb.access import runtime_engine


def test_connected(cluster, monkeypatch):
    root = Path(__file__).resolve().parents[1]
    url = cluster + "bizpilot_test"
    monkeypatch.setenv("MIGRATION_DATABASE_URL", url)
    monkeypatch.setenv("DATABASE_URL", url.replace("postgres:", "test_api:"))
    command.upgrade(Config(str(root / "alembic.ini")), "head")
    with psycopg.connect(url) as c:
        c.execute("GRANT bizpilot_app TO test_api")
    uid = str(uuid4())
    token = str(uuid4())
    storage = {}

    def provider(req):
        if req.headers["authorization"] != "Bearer " + token:
            return httpx.Response(401)
        if req.url.path == "/auth/v1/user":
            return httpx.Response(200, json={"id": uid})
        if req.url.path == "/auth/v1/logout":
            return httpx.Response(204)
        if req.url.path.startswith("/storage/v1/object/"):
            key = req.url.path.split("bizpilot-documents/")[1]
            if req.method == "POST":
                storage[key] = req.content
            return httpx.Response(200, content=storage[key])
        return httpx.Response(404)

    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        ui_port = probe.getsockname()[1]
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        origin = f"http://127.0.0.1:{sock.getsockname()[1]}"
        web = f"http://127.0.0.1:{ui_port}"
        for key, value in {
            "SUPABASE_URL": "https://auth.example.invalid",
            "SUPABASE_PUBLISHABLE_KEY": "sb_publishable_isolatedtest",
            "FASTAPI_ORIGIN": origin,
            "RESEARCH_PROVIDER": "crossref",
            "SEARXNG_URL": origin,
            "LOCAL_CHAT_MODEL": "embedded:qwen3" if os.getenv("EMBEDDED_QA") == "1" else "qwen2.5:3b",
            "FRONTEND_ORIGIN": web,
        }.items():
            monkeypatch.setenv(key, value)
        engine = runtime_engine()
        app = create_app(engine, httpx.MockTransport(provider))
        app.state.vercel_rewrite = True

        # Reproduce the hosted /api/v1/:path* rewrite in the browser tests.
        @app.middleware("http")
        async def simulate_vercel(request, call_next):
            path = request.scope["path"]
            if path.startswith("/api/v1/"):
                suffix = path.removeprefix("/api/v1/").encode("utf-8")
                query = request.scope["query_string"]
                request.scope["query_string"] = b"path=" + suffix + (b"&" + query if query else b"")
            return await call_next(request)

        # Exercise a controlled web search response alongside the real public DOI check.
        @app.get("/search")
        async def search_fixture(q: str, format: str):
            assert "Studio" in q and format == "json"
            return {
                "results": [
                    {
                        "title": "North Studio plans",
                        "url": "https://north.example/pricing",
                        "content": "North Studio offers search and calendar features for $25 per month.",
                        "publishedDate": "2025-03-18",
                    }
                ]
            }

        server = uvicorn.Server(uvicorn.Config(app, log_level="warning", access_log=False))
        thread = threading.Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
        thread.start()
        try:
            for _ in range(100):
                if server.started:
                    break
                time.sleep(0.1)
            assert server.started
            headers = {
                "Origin": web,
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "authorization,x-workspace-id",
            }
            with httpx.Client(base_url=origin, trust_env=False) as client:
                r = client.options("/api/v1/projects", headers=headers)
                assert r.headers["access-control-allow-origin"] == web
                r = client.options(
                    "/api/v1/projects", headers={**headers, "Origin": "https://denied.invalid"}
                )
                assert "access-control-allow-origin" not in r.headers
                assert (
                    client.get(
                        "/api/v1/auth/me", headers={"Authorization": "Bearer invalid.jwt.token"}
                    ).status_code
                    == 401
                )
            env = {
                k: v
                for k, v in os.environ.items()
                if k
                not in {
                    "DATABASE_URL",
                    "MIGRATION_DATABASE_URL",
                    "MONGODB_URI",
                    "SUPABASE_SECRET_KEY",
                    "SMTP_URL",
                    "GEMINI_API_KEY",
                    "STRIPE_SECRET_KEY",
                }
            }
            env.update(TEST_TOKEN=token, TEST_USER=uid, TEST_PORT=str(ui_port))
            subprocess.run(
                ["node", "connected-test.mjs"], env=env, cwd=root.parent, timeout=950, check=True
            )
            with psycopg.connect(url) as c:
                if os.getenv("EMBEDDED_QA") == "1":
                    assert c.execute("SELECT count(*) FROM bizpilot.messages").fetchone()[0] == 8
                    return
                if os.getenv("FINANCE_QA") == "1":
                    assert (
                        c.execute(
                            "SELECT count(*) FROM bizpilot.financial_transactions WHERE voided_at IS NULL"
                        ).fetchone()[0]
                        == 12
                    )
                    assert (
                        c.execute("SELECT count(*) FROM bizpilot.forecast_assumptions").fetchone()[0]
                        == 2
                    )
                    assert c.execute("SELECT count(*) FROM bizpilot.sales_records").fetchone()[0] == 6
                    assert (
                        c.execute("SELECT count(*) FROM bizpilot.recurring_transactions").fetchone()[0]
                        == 1
                    )
                    return
                assert (
                    c.execute(
                        "SELECT count(*) FROM bizpilot.business_plans WHERE status='finalized'"
                    ).fetchone()[0]
                    == 1
                )
                assert (
                    c.execute(
                        "SELECT count(*) FROM bizpilot.tasks WHERE title='Interview office managers'"
                    ).fetchone()[0]
                    == 1
                )
                assert c.execute("SELECT count(*) FROM bizpilot.plan_milestones").fetchone()[0] == 1
                if os.getenv("PLAN_QA") == "editor":
                    return
                if os.getenv("PLAN_QA") == "1":
                    assert (
                        c.execute("SELECT count(*) FROM bizpilot.business_plan_sections").fetchone()[0]
                        == 15
                    )
                    assert c.execute("SELECT count(*) FROM bizpilot.swot_entries").fetchone()[0] == 5
                    return
                for table in (
                    "messages",
                    "tasks",
                    "financial_transactions",
                    "business_plans",
                    "document_analysis_jobs",
                    "research_sources",
                ):
                    print(table, c.execute("SELECT count(*) FROM bizpilot." + table).fetchone()[0])
                assert c.execute("SELECT count(*) FROM bizpilot.messages").fetchone()[0] == 4
                assert (
                    c.execute(
                        "SELECT count(*) FROM bizpilot.documents WHERE archived_at IS NOT NULL"
                    ).fetchone()[0]
                    == 1
                )
                assert (
                    c.execute(
                        "SELECT count(*) FROM bizpilot.financial_transactions WHERE voided_at IS NULL"
                    ).fetchone()[0]
                    == 0
                )
                assert c.execute("SELECT count(*) FROM bizpilot.comparison_entries").fetchone()[0] == 2
                assert (
                    c.execute(
                        "SELECT count(*) FROM bizpilot.research_reports WHERE analysis IS NOT NULL AND notes IS NOT NULL"
                    ).fetchone()[0]
                    == 1
                )
                assert (
                    c.execute(
                        "SELECT count(*) FROM bizpilot.competitor_snapshots WHERE findings->'analysis'->'summary' IS NOT NULL"
                    ).fetchone()[0]
                    == 1
                )
                for (doi,) in c.execute(
                    "SELECT url FROM bizpilot.research_sources WHERE provider='crossref'"
                ):
                    assert doi.startswith("https://doi.org/10.")
                    r = httpx.get(
                        "https://api.crossref.org/works/" + doi.split("doi.org/")[1], timeout=20
                    )
                    assert (
                        r.status_code == 200
                        and r.json()["message"]["DOI"].lower() == doi.split("doi.org/")[1].lower()
                    )
                    print("Verified", doi)
                c.execute("ANALYZE bizpilot.tasks")
                print(
                    c.execute(
                        "EXPLAIN ANALYZE SELECT id FROM bizpilot.tasks WHERE workspace_id=(SELECT id FROM bizpilot.workspaces LIMIT 1) ORDER BY created_at DESC LIMIT 25"
                    ).fetchall()[-1]
                )
        finally:
            server.should_exit = True
            thread.join(8)
            engine.dispose()
