from alembic import context
from sqlalchemy import create_engine, pool, text

from bizdb.config import postgres_url
from bizdb.models import Base


def include_name(name, type_, parents):
    if type_ == "schema":
        return name == "bizpilot"
    if type_ == "index" and name == "ix_chunk_vector_cosine":
        return False
    return True


def include_object(obj, name, type_, reflected, compare_to):
    return name not in {"fk_profiles_supabase_user", "ix_chunk_vector_cosine"}


options = dict(
    target_metadata=Base.metadata,
    version_table_schema="bizpilot",
    include_schemas=True,
    include_name=include_name,
    include_object=include_object,
    compare_type=True,
    compare_server_default=True,
)
if context.is_offline_mode():
    context.configure(url="postgresql+psycopg://", literal_binds=True, **options)
    with context.begin_transaction():
        context.execute("CREATE SCHEMA IF NOT EXISTS bizpilot")
        context.run_migrations()
else:
    engine = create_engine(
        postgres_url("MIGRATION_DATABASE_URL"), poolclass=pool.NullPool, hide_parameters=True
    )
    with engine.begin() as connection:
        connection.execute(text("SET LOCAL lock_timeout='5s'"))
        connection.execute(text("SELECT pg_advisory_xact_lock(1429150061)"))
        connection.execute(text("CREATE SCHEMA IF NOT EXISTS bizpilot"))
        context.configure(connection=connection, **options)
        with context.begin_transaction():
            context.run_migrations()
