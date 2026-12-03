from pathlib import Path
from urllib.parse import parse_qs, urlsplit
import hashlib
import hmac
import os
import time

from fastapi import HTTPException, Request
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, RedirectResponse
from starlette.middleware.trustedhost import TrustedHostMiddleware
from starlette.staticfiles import StaticFiles

from .config import BACKEND, COOKIE_SECURE, ORIGINS, database_path
from .main import create_app
from .security import AttemptLimiter

site_origin = os.environ["CODE_ALIVE_PUBLIC_ORIGIN"].rstrip("/")
site_url = urlsplit(site_origin)
host = site_url.hostname
if not host or site_origin != f"https://{host}" + (f":{site_url.port}" if site_url.port else ""):
    raise RuntimeError("CODE_ALIVE_PUBLIC_ORIGIN must be a single HTTPS hostname")
private_database = (BACKEND / "data" / "code-alive.sqlite3").resolve()
if not COOKIE_SECURE or ORIGINS != {site_origin} or database_path() == private_database or not os.getenv("CODE_ALIVE_DB"):
    raise RuntimeError("Public hosting requires secure cookies, its exact origin and a separate database")
access_code = os.environ["CODE_ALIVE_TEST_ACCESS_CODE"]
if len(access_code) < 16 or not access_code.isascii():
    raise RuntimeError("A random test access code of at least 16 ASCII characters is required")
access_cookie = "__Host-code_alive_test"
access_seconds = 24 * 60 * 60
gate_attempts = AttemptLimiter(max_attempts=12)
dist = Path(os.environ["CODE_ALIVE_PUBLIC_DIST"]).resolve()
for required in ("index.html", "runner.html", "pyodide"):
    if not (dist / required).exists():
        raise RuntimeError("Incomplete public frontend build")

app = create_app(expose_docs=False)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=[host, "127.0.0.1"])

runtime_sources = f"{site_origin}/assets/ {site_origin}/pyodide/"
application_policy = (
    "default-src 'self'; script-src 'self'; worker-src 'self' blob:; frame-src 'self'; "
    "style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; "
    "connect-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'"
)
runner_policy = (
    f"default-src 'none'; script-src {runtime_sources} blob: 'wasm-unsafe-eval'; "
    f"connect-src {runtime_sources}; worker-src blob:; frame-ancestors {site_origin}; "
    "sandbox allow-scripts; base-uri 'none'; form-action 'none'; object-src 'none'"
)


def sign_access(expiration):
    return hmac.new(access_code.encode(), str(expiration).encode(), hashlib.sha256).hexdigest()


def has_test_access(request):
    token = request.cookies.get(access_cookie, "")
    expiration, _, signature = token.partition(".")
    return (
        len(expiration) == 10 and expiration.isascii() and expiration.isdigit()
        and int(expiration) > time.time() and signature.isascii()
        and hmac.compare_digest(signature, sign_access(expiration))
    )


def gate_page(message="", status=200):
    return HTMLResponse(
        """<!doctype html><html lang="zh-CN"><meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Code Alive · 同伴测试</title>
        <style>
        body{font-family:system-ui,sans-serif;background:#f4f6fa;color:#172033;display:grid;place-items:center;min-height:100vh;margin:0}
        main{width:min(340px,calc(100% - 74px));background:white;border:1px solid #e0e5ee;border-radius:18px;padding:28px}
        h1{font-size:1.4rem;margin:0 0 10px}p{color:#536178}
        label,input,button{display:block;width:100%;box-sizing:border-box}input,button{padding:11px;border-radius:9px;font:inherit;margin-top:8px}
        input{border:1px solid #a6b1c4}button{border:0;background:#096fc8;color:white;cursor:pointer}
        </style>
        <main><h1>Code Alive · 同伴测试</h1><p>输入组织者提供的测试码，即可进入演示站。</p>"""
        + (f'<p role="alert">{message}</p>' if message else "")
        + """<form action="/test-access" method="post">
        <label>测试码<input name="code" type="password" required maxlength="128"></label>
        <button type="submit">进入测试站</button>
        </form></main></html>""",
        status_code=status,
    )


@app.middleware("http")
async def public_headers(request: Request, call_next):
    path = request.url.path
    public_asset = path == "/runner.html" or path.startswith(("/assets/", "/pyodide/"))
    if public_asset or path == "/test-access" or has_test_access(request):
        response = await call_next(request)
    elif path == "/api" or path.startswith("/api/"):
        response = JSONResponse({"detail": "请先输入同伴测试码。"}, status_code=401, headers={"Cache-Control": "no-store"})
    else:
        response = RedirectResponse("/test-access", status_code=303)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "same-origin" if path == "/test-access" else "no-referrer"
    if path == "/runner.html":
        response.headers["Content-Security-Policy"] = runner_policy
        response.headers["Cache-Control"] = "no-cache"
    elif path.startswith(("/assets/", "/pyodide/")):
        response.headers["Access-Control-Allow-Origin"] = "*"
        response.headers["Cache-Control"] = "public, max-age=300"
    elif not path.startswith("/api/"):
        response.headers["Content-Security-Policy"] = application_policy
        response.headers["Cache-Control"] = "no-cache"
    return response


app.mount("/assets", StaticFiles(directory=dist / "assets"))
app.mount("/pyodide", StaticFiles(directory=dist / "pyodide"))


@app.get("/runner.html")
def runner():
    return FileResponse(dist / "runner.html")


@app.get("/test-access")
def test_access():
    return gate_page()


@app.post("/test-access")
async def unlock_test_access(request: Request):
    if request.headers.get("origin") != site_origin:
        return gate_page("请从测试站入口重新提交。", 403)
    length = request.headers.get("content-length", "")
    if not length.isascii() or not length.isdigit() or int(length) > 1024:
        return gate_page("测试码格式无效。", 400)
    client = request.client.host if request.client else "unknown"
    try:
        gate_attempts.check(client)
    except HTTPException as error:
        response = gate_page(error.detail, error.status_code)
        response.headers.update(error.headers or {})
        return response
    try:
        code = parse_qs((await request.body()).decode("ascii"), max_num_fields=2).get("code", [""])[0]
    except (UnicodeDecodeError, ValueError):
        return gate_page("测试码格式无效。", 400)
    if not code.isascii() or not hmac.compare_digest(code, access_code):
        return gate_page("测试码有误。", 403)
    expiration = int(time.time()) + access_seconds
    response = RedirectResponse("/", status_code=303)
    response.set_cookie(access_cookie, f"{expiration}.{sign_access(expiration)}", max_age=access_seconds,
                        secure=True, httponly=True, samesite="strict")
    return response


@app.get("/{path:path}")
def frontend(path: str):
    if path.split("/", 1)[0] in {"api", "docs", "redoc", "openapi.json"}:
        raise HTTPException(404)
    if path == "mark.svg":
        return FileResponse(dist / "mark.svg")
    return FileResponse(dist / "index.html")
