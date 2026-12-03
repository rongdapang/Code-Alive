from fastapi import APIRouter, HTTPException, Request, Response
from sqlalchemy import func, or_, select, update
from sqlalchemy.exc import IntegrityError

from .common import patch
from .database import now
from .models import ExecutionRecord, Project, SessionToken, Settings, User
from .schemas import Login, PasswordChange, ProfileUpdate, Register, SettingsPayload
from .security import (
    CurrentUser, Db, DUMMY_HASH, clear_cookie, get_session, hash_password,
    issue_session, verify_password,
)
from .serialize import PROJECT_FIELDS, SETTINGS_FIELDS, fields, settings_data, user_data

router = APIRouter()


def client_key(request):
    return request.client.host if request.client else "local"


@router.post("/auth/register", status_code=201)
def register(data: Register, request: Request, response: Response, db: Db):
    request.app.state.registration_limiter.check(client_key(request))
    user = User(
        username=data.username, email=str(data.email).lower(), nickname=data.username,
        password_hash=hash_password(data.password),
    )
    db.add(user)
    try:
        db.flush()
        db.add(Settings(user_id=user.id))
        issue_session(db, request, response, user, remember=False)
    except IntegrityError:
        db.rollback()
        if db.scalar(select(User.id).where(User.username == data.username)):
            raise HTTPException(409, "该用户名已被使用。")
        raise HTTPException(409, "该邮箱已注册。")
    return user_data(user)


@router.post("/auth/login")
def login(data: Login, request: Request, response: Response, db: Db):
    request.app.state.login_limiter.check(client_key(request))
    user = db.scalar(select(User).where(or_(User.username == data.identifier, User.email == data.identifier)))
    valid = verify_password(data.password, user.password_hash if user else DUMMY_HASH)
    if not user or not valid or user.status != "active":
        raise HTTPException(401, "用户名、邮箱或密码错误，或账户当前无法登录。")
    issue_session(db, request, response, user, remember=data.remember)
    return user_data(user)


@router.post("/auth/logout", status_code=204)
def logout(request: Request, response: Response, db: Db):
    session = get_session(request, db)
    if session:
        session.revoked_at = now()
        db.commit()
    clear_cookie(response)


@router.get("/auth/me")
def me(user: CurrentUser):
    return user_data(user)


@router.put("/auth/password", status_code=204)
def change_password(data: PasswordChange, request: Request, response: Response, user: CurrentUser, db: Db):
    if not verify_password(data.current_password, user.password_hash):
        raise HTTPException(400, "当前密码错误。")
    session = get_session(request, db)
    user.password_hash = hash_password(data.new_password)
    statement = update(SessionToken).where(SessionToken.user_id == user.id, SessionToken.revoked_at.is_(None))
    if session:
        statement = statement.where(SessionToken.token_hash != session.token_hash)
    db.execute(statement.values(revoked_at=now()))
    db.commit()


def profile_info(user, db):
    project_count = db.scalar(select(func.count(Project.id)).where(Project.user_id == user.id, Project.deleted_at.is_(None)))
    history_count = db.scalar(select(func.count(ExecutionRecord.id)).where(ExecutionRecord.user_id == user.id))
    return {**user_data(user), "project_count": project_count, "history_count": history_count}


@router.get("/profile")
def profile(user: CurrentUser, db: Db):
    return profile_info(user, db)


@router.put("/profile")
def update_profile(data: ProfileUpdate, user: CurrentUser, db: Db):
    patch(user, data.model_dump())
    db.commit()
    return profile_info(user, db)


@router.get("/profile/export")
def profile_export(user: CurrentUser, db: Db):
    rows = db.scalars(select(Project).where(Project.user_id == user.id, Project.deleted_at.is_(None))).all()
    return {"version": 1, "projects": [fields(row, PROJECT_FIELDS) for row in rows]}


@router.get("/settings")
def settings(user: CurrentUser, db: Db):
    row = db.scalar(select(Settings).where(Settings.user_id == user.id))
    return settings_data(row) if row else SettingsPayload().model_dump()


@router.put("/settings")
def update_settings(data: SettingsPayload, user: CurrentUser, db: Db):
    row = db.scalar(select(Settings).where(Settings.user_id == user.id))
    if row is None:
        row = Settings(user_id=user.id)
        db.add(row)
    parts = data.model_dump(exclude_unset=True)
    patch(row, {key: value for key, value in parts.items() if key in SETTINGS_FIELDS})
    row.settings_json = {**(row.settings_json or {}), **{key: parts[key] for key in ("default_view", "show_tips") if key in parts}}
    db.commit()
    return settings_data(row)

