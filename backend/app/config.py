import os
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
DEFAULT_ORIGINS = ",".join(
    f"http://{host}:{port}"
    for host in ("127.0.0.1", "localhost")
    for port in (5173, 4173, 8000)
)
ORIGINS = frozenset(
    origin.strip().rstrip("/")
    for origin in os.getenv("CODE_ALIVE_ORIGINS", DEFAULT_ORIGINS).split(",")
    if origin.strip()
)
COOKIE_NAME = "code_alive_session"
COOKIE_SECURE = os.getenv("CODE_ALIVE_COOKIE_SECURE", "0") == "1"
SESSION_SECONDS = 12 * 60 * 60
REMEMBER_SECONDS = 30 * 24 * 60 * 60
MAX_BODY_BYTES = 11 * 1024 * 1024
MAX_TRACE_BYTES = 10 * 1024 * 1024
MAX_HISTORY_RECORDS = 50

def database_path() -> Path:
    value = os.getenv("CODE_ALIVE_DB")
    return Path(value).expanduser().resolve() if value else BACKEND / "data" / "code-alive.sqlite3"

