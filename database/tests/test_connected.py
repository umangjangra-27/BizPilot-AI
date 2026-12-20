import httpx
import pytest
from fastapi import HTTPException

from api.routers.connected import generate, search
from api.schemas import Title


def test_model_disabled(monkeypatch):
    monkeypatch.delenv("LOCAL_CHAT_MODEL", raising=False)
    with pytest.raises(HTTPException) as failed:
        generate("system", "question")
    assert failed.value.status_code == 503


def test_local_timeout(monkeypatch):
    monkeypatch.setenv("LOCAL_CHAT_MODEL", "test")

    def timeout(*a, **kw):
        raise httpx.ReadTimeout("sensitive info")

    monkeypatch.setattr(httpx, "post", timeout)
    with pytest.raises(HTTPException) as failed:
        generate("system", "question")
    assert failed.value.status_code == 502 and "sensitive" not in failed.value.detail


def test_search_failure(monkeypatch):
    def offline(*a, **kw):
        raise httpx.ConnectError("sensitive info")

    monkeypatch.setattr(httpx, "get", offline)
    with pytest.raises(HTTPException) as failed:
        search(None, Title(title="Market"))
    assert failed.value.status_code == 502 and "sensitive" not in failed.value.detail


def test_public_config_constraints():
    from api.main import create_app

    with pytest.MonkeyPatch.context() as mp:
        mp.setenv("FRONTEND_ORIGIN", "*")
        with pytest.raises(ValueError):
            create_app()
