import psycopg
from alembic import command

from bizdb.models import Base


def test_migrations(db):
    url, storage, cfg = db
    with psycopg.connect(url) as c:
        assert c.execute("select version_num from bizpilot.alembic_version").fetchone() == (
            "0004_intelligence",
        )
        tables = c.execute(
            """SELECT relname,relrowsecurity FROM pg_class WHERE relnamespace='bizpilot'::regnamespace AND relkind='r' AND relname<>'alembic_version'"""
        ).fetchall()
        assert {name for name, rls in tables if rls} == {t.name for t in Base.metadata.tables.values()}
        assert len(tables) == 49
        assert c.execute(
            "select count(*) from pg_constraint where connamespace='bizpilot'::regnamespace and contype='f'"
        ).fetchone()[0] == 96 + int(storage)
        print(
            "Vector index:",
            c.execute("select to_regclass('bizpilot.ix_chunk_vector_cosine')").fetchone(),
        )
    command.check(cfg)
