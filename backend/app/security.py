import hashlib
import secrets
from collections import defaultdict, deque
from datetime import timedelta
from threading import Lock
from time import monotonic
from typing import Annotated

from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from fastapi import Depends, HTTPException, Request, Response
from sqlalchemy import delete, or_, select
from sqlalchemy.orm import Session

from .config import COOKIE_NAME, COOKIE_SECURE, REMEMBER_SECONDS, SESSION_SECONDS
from .database import get_db, now
from .models import SessionToken, User

hasher = PasswordHasher(time_cost=3, memory_cost=65_536, parallelism=2)
DUMMY_HASH = hasher.hash(secrets.token_urlsafe(32))

Db = Annotated[Session, Depends(get_db)]


class AttemptLimiter:
    def __init__(self, max_attempts=20, interval=300):
        self.max_attempts = max_attempts
        self.interval = interval
        self.attempts: dict[str, deque] = defaultdict(deque)
        self._lock = Lock()
        self._last_cleanup = monotonic()

    def check(self, client: str):
        timestamp = monotonic()
        expiry = timestamp - self.interval
        with self._lock:
            if self._last_cleanup < expiry:
                for key, values in list(self.attempts.items()):
                    if values[-1] <= expiry:
                        del self.attempts[key]
                self._last_cleanup = timestamp

            attempts = self.attempts[client]
            while attempts and attempts[0] <= expiry:
                attempts.popleft()
            if len(attempts) >= self.max_attempts:
                wait = max(1, int(attempts[0] + self.interval - timestamp) + 1)
                raise HTTPException(429, "尝试次数过多，请稍后重试。", headers={"Retry-After": str(wait)})
            attempts.append(timestamp)


def hash_password(password: str) -> str:
    return hasher.hash(password)


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        return hasher.verify(stored_hash, password)
    except VerificationError:
        return False


def digest(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def get_session(request: Request, db: Session) -> SessionToken | None:
    token = request.cookies.get(COOKIE_NAME)
    if not token or len(token) > 128:
        return None
    return db.scalar(
        select(SessionToken).where(
            SessionToken.token_hash == digest(token),
            SessionToken.revoked_at.is_(None),
            SessionToken.expires_at > now(),
        )
    )


def optional_user(request: Request, db: Db) -> User | None:
    session = get_session(request, db)
    user = db.get(User, session.user_id) if session else None
    return user if user and user.status == "active" else None


def require_user(user: Annotated[User | None, Depends(optional_user)]) -> User:
    if user is None:
        raise HTTPException(401, "登录会话已失效，请登录后继续。")
    return user


def require_admin(user: Annotated[User, Depends(require_user)]) -> User:
    if user.role != "admin":
        raise HTTPException(403, "此操作需要管理员权限。")
    return user


def issue_session(db: Session, request: Request, response: Response, user: User, *, remember: bool):
    timestamp = now()
    db.execute(delete(SessionToken).where(or_(
        SessionToken.expires_at <= timestamp,
        SessionToken.revoked_at.is_not(None),
    )))
    existing = get_session(request, db)
    if existing:
        existing.revoked_at = timestamp

    token = secrets.token_urlsafe(32)
    ttl = REMEMBER_SECONDS if remember else SESSION_SECONDS
    db.add(SessionToken(token_hash=digest(token), user_id=user.id, expires_at=timestamp + timedelta(seconds=ttl)))
    db.commit()
    response.set_cookie(
        COOKIE_NAME, token, httponly=True, secure=COOKIE_SECURE, samesite="lax",
        max_age=ttl if remember else None, path="/api",
    )


def clear_cookie(response: Response):
    response.delete_cookie(COOKIE_NAME, path="/api", secure=COOKIE_SECURE, httponly=True, samesite="lax")


CurrentUser = Annotated[User, Depends(require_user)]
Admin = Annotated[User, Depends(require_admin)]
OptionalUser = Annotated[User | None, Depends(optional_user)]

