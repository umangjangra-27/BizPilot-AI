import os
from pathlib import Path

from sqlalchemy import make_url


def postgres_url(key):
    url = make_url(os.environ[key])
    if url.get_backend_name() != "postgresql" or not url.host or not url.database:
        raise ValueError(f"{key} requires a PostgreSQL host and database")
    if url.host not in {"127.0.0.1", "localhost", "::1"} and url.query.get("sslmode") != "verify-full":
        raise ValueError("Remote PostgreSQL requires sslmode=verify-full and a trusted CA")
    if url.query.get("sslrootcert") == "database/bizdb/supabase-root-2021.ca":
        url = url.update_query_dict(
            {"sslrootcert": str(Path(__file__).with_name("supabase-root-2021.ca").resolve())}
        )
    return url.set(drivername="postgresql+psycopg")
