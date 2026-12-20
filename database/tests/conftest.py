"""No external DB URLs accepted. Only a new loopback cluster created by this run."""

import os
import secrets
import socket
import subprocess
import tempfile
from pathlib import Path

import psycopg
import pytest
from alembic import command
from alembic.config import Config
from psycopg import sql

ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture(scope="session")
def cluster():
    with tempfile.TemporaryDirectory(prefix="bizpilot_test_") as directory:
        yield from isolated_server(Path(directory))


def isolated_server(tmp):
    default = ROOT / ".local/node_modules/@embedded-postgres/windows-x64/native/bin"
    binary = Path(os.environ.get("PG_TEST_BIN", default))

    pgdata = tmp / "data"
    password = secrets.token_hex(24)
    pwfile = tmp / "pass"
    pwfile.write_text(password + "\n")
    env = {k: v for k, v in os.environ.items() if not k.startswith("PG")}

    def run(tool, *args):
        path = binary / (tool + (".exe" if os.name == "nt" else ""))
        subprocess.run([path, "-D", pgdata, *args], env=env, check=True, timeout=45)

    try:
        run(
            "initdb",
            "--no-sync",
            "--locale=C",
            "-E",
            "UTF8",
            "-U",
            "postgres",
            "-A",
            "scram-sha-256",
            "--pwfile=" + str(pwfile),
        )
    finally:
        pwfile.unlink()
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    log = tmp / "postgres.log"
    try:
        run("pg_ctl", "-l", log, "-o", f"-p {port} -h 127.0.0.1", "-w", "start")
    except Exception:
        if log.exists():
            print(log.read_text(errors="replace")[-1000:])
        raise
    try:
        url = f"postgresql://postgres:{password}@127.0.0.1:{port}/"
        with psycopg.connect(url + "postgres", autocommit=True) as conn:
            print(conn.execute("select version()").fetchone()[0])
            conn.execute("CREATE ROLE authenticated NOLOGIN")
            conn.execute("CREATE ROLE anon NOLOGIN")
            conn.execute(
                sql.SQL("CREATE ROLE test_api LOGIN NOINHERIT PASSWORD {}").format(
                    sql.Literal(password)
                )
            )
            for db in ("bizpilot_test", "bizpilot_test_storage"):
                conn.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(db)))
        yield url
    finally:
        run("pg_ctl", "-m", "fast", "-w", "stop")


@pytest.fixture(scope="session", params=["bizpilot_test", "bizpilot_test_storage"])
def db(cluster, request):
    url = cluster + request.param
    storage = request.param.endswith("storage")
    if storage:
        with psycopg.connect(url) as c:
            c.execute("""CREATE SCHEMA auth;
                CREATE TABLE auth.users (id uuid PRIMARY KEY);
                CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
                SELECT (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid $$;
                CREATE SCHEMA storage;
                CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean);
                CREATE TABLE storage.objects(bucket_id text,name text);
                ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
                GRANT USAGE ON SCHEMA storage TO authenticated,anon;
                GRANT ALL ON storage.objects TO authenticated,anon;
                CREATE POLICY unrelated ON storage.objects FOR ALL USING(true) WITH CHECK(true)""")
    with pytest.MonkeyPatch.context() as mp:
        mp.setenv("MIGRATION_DATABASE_URL", url)
        mp.setenv("DATABASE_URL", url.replace("postgres:", "test_api:"))
        cfg = Config(str(ROOT / "alembic.ini"))
        command.upgrade(cfg, "0001_core")
        command.upgrade(cfg, "head")
        command.upgrade(cfg, "head")
        with psycopg.connect(url) as c:
            c.execute("GRANT bizpilot_app TO test_api")
        yield url, storage, cfg
