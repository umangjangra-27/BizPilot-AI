import logging
import os
import time
from contextlib import asynccontextmanager
from uuid import uuid4

import redis
import sqlalchemy as sa
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

from bizdb.access import runtime_engine

from .routers import (
    assistant,
    auth,
    business_planner,
    competitors,
    connected,
    documents,
    extensions,
    finance,
    marketing,
    projects,
    reports,
    research,
    workspaces,
)
from .schemas import Problem

log = logging.getLogger("uvicorn.error")


def error(request, status, message, headers=None):
    return JSONResponse(
        {"error": message, "request_id": request.state.request_id, "code": f"http_{status}"},
        status_code=status,
        headers=headers,
    )


def create_app(db=None, transport=None):
    @asynccontextmanager
    async def lifespan(app):
        if db is None and os.getenv("DATABASE_URL"):
            app.state.engine = runtime_engine()
        if os.getenv("REDIS_URL") and db is None:
            app.state.redis = redis.Redis.from_url(
                os.environ["REDIS_URL"], socket_timeout=2, socket_connect_timeout=2
            )
        try:
            yield
        finally:
            if db is None and app.state.engine is not None:
                app.state.engine.dispose()
            if app.state.redis is not None:
                app.state.redis.close()

    app = FastAPI(
        title="BizPilot API",
        version="1.0.0",
        lifespan=lifespan,
        description="Supply a Supabase access token as Bearer. Use X-Workspace-ID for module routes and a new Idempotency-Key UUID per write.",
        responses={s: {"model": Problem} for s in (401, 403, 404, 409, 413, 422, 429, 502, 503)},
    )
    app.state.engine = db
    app.state.vercel_rewrite = False
    app.state.transport = transport
    app.state.redis = None
    origin = os.getenv("FRONTEND_ORIGIN")
    if origin:
        if (
            not origin.startswith(("https://", "http://localhost:", "http://127.0.0.1:"))
            or "*" in origin
        ):
            raise ValueError("Configure one trusted frontend origin")
        app.add_middleware(
            CORSMiddleware,
            allow_origins=[origin],
            allow_methods=["GET", "POST", "PATCH", "DELETE"],
            allow_headers=["Content-Type", "Authorization", "X-Workspace-ID", "Idempotency-Key"],
            expose_headers=["X-Request-ID", "Retry-After"],
        )

    @app.middleware("http")
    async def boundary(request: Request, call_next):
        # Strip only Vercel's reserved rewrite key, before FastAPI validates
        # the query model. Keep repeated filters and their original encoding.
        if app.state.vercel_rewrite and request.url.path.startswith("/api/v1/"):
            query = request.scope["query_string"]
            request.scope["query_string"] = b"&".join(
                pair for pair in query.split(b"&") if pair.partition(b"=")[0] != b"path"
            )
        request.state.request_id = str(uuid4())
        start = time.monotonic()
        response = None
        if request.method in {"POST", "PATCH", "PUT"}:
            size = request.headers.get("content-length", "")
            limit = 5200000 if request.url.path == "/api/v1/documents/upload" else 2000000
            if not size.isdigit() or len(size) > 10 or "transfer-encoding" in request.headers:
                response = error(request, 411, "Content-Length is required")
            elif int(size) > limit:
                response = error(request, 413, "Request too large")
        if response is None:
            try:
                response = await call_next(request)
            except Exception as exc:
                log.error("Unhandled request %s %s", request.state.request_id, type(exc).__name__)
                response = error(request, 500, "Unexpected server error")
        response.headers["X-Request-ID"] = request.state.request_id
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        log.info(
            "%s %s %s %s %.0fms",
            request.state.request_id,
            request.method,
            getattr(request.scope.get("route"), "path", "unknown"),
            response.status_code,
            (time.monotonic() - start) * 1000,
        )
        return response

    @app.exception_handler(HTTPException)
    async def http_error(r, exc):
        return error(r, exc.status_code, exc.detail, exc.headers)

    @app.exception_handler(RequestValidationError)
    async def bad_request(r, exc):
        fields = ", ".join(".".join(map(str, e["loc"][:3])) for e in exc.errors()[:5])
        return error(r, 422, "Invalid request fields: " + fields)

    @app.exception_handler(PermissionError)
    async def denied(r, exc):
        return error(r, 403, "Insufficient workspace permissions")

    @app.exception_handler(sa.exc.IntegrityError)
    async def conflict(r, exc):
        return error(r, 409, "Duplicate or invalid record reference")

    @app.exception_handler(sa.exc.SQLAlchemyError)
    @app.exception_handler(redis.RedisError)
    async def unavailable(r, exc):
        log.error("Service failure %s %s", r.state.request_id, type(exc).__name__)
        return error(r, 503, "Data service unavailable")

    @app.get("/health", tags=["health"])
    def health():
        return {"status": "running", "database_configured": app.state.engine is not None}

    for group in (
        connected,
        auth,
        workspaces,
        assistant,
        research,
        competitors,
        business_planner,
        finance,
        projects,
        documents,
        marketing,
        reports,
        extensions,
    ):
        app.include_router(group.router, prefix="/api/v1")
    app.include_router(finance.analytics, prefix="/api/v1")
    return app


app = create_app()
