from pathlib import Path

import psycopg
import pytest
from alembic import command
from alembic.config import Config


def test_foreign_schema_is_preserved(cluster, monkeypatch):
    with psycopg.connect(cluster + "postgres", autocommit=True) as conn:
        conn.execute("CREATE DATABASE bizpilot_test_existing")
    dsn = cluster + "bizpilot_test_existing"
    with psycopg.connect(dsn) as conn:
        conn.execute(
            "CREATE SCHEMA bizpilot; CREATE TABLE bizpilot.existing(value text); INSERT INTO bizpilot.existing VALUES ('preserve')"
        )
    monkeypatch.setenv("MIGRATION_DATABASE_URL", dsn)
    cfg = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    with pytest.raises(Exception, match="Expected a fresh bizpilot schema"):
        command.upgrade(cfg, "head")
    with psycopg.connect(dsn) as conn:
        assert conn.execute("SELECT * FROM bizpilot.existing").fetchall() == [("preserve",)]
        assert conn.execute("SELECT to_regclass('bizpilot.alembic_version')").fetchone()[0] is None


def test_forward_only(db):
    url, _, cfg = db
    with pytest.raises(RuntimeError, match="Forward-only"):
        command.downgrade(cfg, "0001_core")
    with psycopg.connect(url) as conn:
        assert (
            conn.execute("SELECT version_num FROM bizpilot.alembic_version").fetchone()[0]
            == "0005_strategy"
        )
