import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from starlette.exceptions import HTTPException

from . import accounts, admin, catalog, history, projects
from .config import MAX_BODY_BYTES, ORIGINS
from .database import make_engine, make_sessions
from .security import AttemptLimiter, Db

LOG = logging.getLogger(__name__)


def problem(status, detail, code=None, headers=None):
    return JSONResponse({"detail": detail, "code": code or str(status)}, status_code=status, headers=headers)


def create_app(db_path: Path | None = None, *, expose_docs=True):
    @asynccontextmanager
    async def lifecycle(app):
        engine = make_engine(db_path)
        app.state.sessions = make_sessions(engine)
        app.state.login_limiter = AttemptLimiter()
        app.state.registration_limiter = AttemptLimiter(max_attempts=15)
        try:
            yield
        finally:
            engine.dispose()

    app = FastAPI(title="Code Alive API", version="1", lifespan=lifecycle,
                  docs_url="/docs" if expose_docs else None, redoc_url="/redoc" if expose_docs else None,
                  openapi_url="/openapi.json" if expose_docs else None)
    app.add_middleware(
        CORSMiddleware, allow_origins=sorted(ORIGINS), allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "DELETE"], allow_headers=["Content-Type", "X-Code-Alive"],
    )

    @app.middleware("http")
    async def api_guards(request: Request, call_next):
        if not request.url.path.startswith("/api"):
            return await call_next(request)
        if request.method not in {"GET", "HEAD", "OPTIONS"}:
            origin = request.headers.get("origin")
            if (origin and origin not in ORIGINS) or request.headers.get("X-Code-Alive") != "1":
                return problem(403, "该请求来源不受信任。请从 Code Alive 页面重试。", "csrf")
            size = request.headers.get("content-length")
            if size is None:
                return problem(411, "请求需要注明内容长度。", "length_required")
            if not size.isascii() or not size.isdigit():
                return problem(400, "请求长度无效。", "invalid_length")
            if int(size) > MAX_BODY_BYTES:
                return problem(413, "单次请求不能超过 11 MB。", "body_too_large")
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    @app.exception_handler(HTTPException)
    async def http_error(_request, error):
        return problem(error.status_code, error.detail, headers=error.headers)

    @app.exception_handler(RequestValidationError)
    async def validation_error(_request, error):
        entry = error.errors()[0]
        field = str(entry["loc"][-1]) if entry["loc"] else ""
        labels = {"email": "邮箱", "username": "用户名", "password": "密码", "accept_terms": "用户条款", "name": "名称"}
        message = entry["msg"].removeprefix("Value error, ")
        if any(ord(char) > 127 for char in message):
            return problem(422, message, "validation_error")
        if field == "email":
            return problem(422, "请输入有效邮箱地址。", "validation_error")
        return problem(422, f"请检查输入格式（{labels.get(field, field or '表单')}）。", "validation_error")

    @app.exception_handler(IntegrityError)
    async def conflict(_request, _error):
        return problem(409, "数据与已有记录冲突，请刷新后重试。", "integrity_error")

    @app.exception_handler(SQLAlchemyError)
    async def db_error(_request, error):
        LOG.warning("Database request failed: %s", type(error).__name__)
        return problem(503, "数据库暂时无法处理请求。请稍后重试。", "database_unavailable")

    @app.exception_handler(Exception)
    async def unexpected(_request, error):
        LOG.error("Unexpected request failure: %s", type(error).__name__)
        return problem(500, "服务暂时无法处理请求，请重试。", "unexpected_error")

    @app.get("/api/health")
    def health(db: Db):
        db.execute(text("SELECT 1 FROM users LIMIT 1"))
        return {"status": "ok", "database": "sqlite"}

    for router in (accounts.router, projects.router, history.router, catalog.router, admin.router):
        app.include_router(router, prefix="/api")
    return app


app = create_app()

