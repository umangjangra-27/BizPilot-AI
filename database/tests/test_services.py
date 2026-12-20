import json
from uuid import uuid4

import httpx
import pytest

from bizdb.access import runtime_engine, verify_user
from bizdb.config import postgres_url
from bizdb.provision_storage import BUCKET, provision


def test_auth_verification(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://example.invalid")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "test-only")
    user_id = uuid4()

    def handle(request):
        assert request.url.path == "/auth/v1/user"
        assert request.headers["apikey"] == "test-only"
        if request.headers["Authorization"] == "Bearer valid":
            return httpx.Response(200, json={"id": str(user_id)})
        return httpx.Response(401)

    transport = httpx.MockTransport(handle)
    assert verify_user("valid", transport=transport).id == user_id
    with pytest.raises(PermissionError):
        verify_user("invalid", transport=transport)


def test_private_bucket(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://example.invalid")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "sb_secret_mock")
    bucket = {}

    def handle(request):
        if request.method == "POST":
            assert not bucket
            bucket.update(json.loads(request.content))
            return httpx.Response(200)
        assert request.url.path == "/storage/v1/bucket/" + BUCKET
        return httpx.Response(200, json=bucket) if bucket else httpx.Response(404)

    transport = httpx.MockTransport(handle)
    provision(transport)
    provision(transport)
    assert bucket["public"] is False
    bucket["public"] = True
    with pytest.raises(RuntimeError):
        provision(transport)


def test_reject_unverified_tls(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "postgresql://example.invalid/app?sslmode=require")
    with pytest.raises(ValueError):
        postgres_url("DATABASE_URL")


def test_reject_privileged_engine(db, monkeypatch):
    monkeypatch.setenv("DATABASE_URL", db[0])
    with pytest.raises(PermissionError):
        runtime_engine()
