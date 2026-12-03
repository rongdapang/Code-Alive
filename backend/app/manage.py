import argparse
from getpass import getpass
import json
import os
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import or_, select
from sqlalchemy.dialects.sqlite import insert

from .config import BACKEND
from .database import make_engine, make_sessions, now
from .models import Algorithm, Category, Settings, User
from .schemas import AlgorithmPayload, CategoryPayload, Register
from .security import hash_password

SEED_PATH = BACKEND.parent / "examples" / "algorithms.json"


def initialize(path: Path | None = None, seed=True):
    config = Config(str(BACKEND / "alembic.ini"))
    config.attributes["database_path"] = path
    command.upgrade(config, "head")
    if not seed:
        return
    catalog = json.loads(SEED_PATH.read_text(encoding="utf-8"))
    engine = make_engine(path)
    try:
        with make_sessions(engine).begin() as db:
            for row in catalog["categories"]:
                data = CategoryPayload.model_validate(row).model_dump()
                db.execute(insert(Category).values(**data).on_conflict_do_nothing())
            for row in catalog["algorithms"]:
                data = AlgorithmPayload.model_validate({k: v for k, v in row.items() if k != "expected_stdout"}).model_dump()
                db.execute(insert(Algorithm).values(**data).on_conflict_do_nothing(index_elements=["id"]))
    finally:
        engine.dispose()


def create_admin():
    username = os.getenv("CODE_ALIVE_ADMIN_NAME") or input("管理员用户名: ")
    email = os.getenv("CODE_ALIVE_ADMIN_EMAIL") or input("管理员邮箱: ")
    encoded = os.getenv("CODE_ALIVE_ADMIN_PASSWORD")
    password = encoded or getpass("管理员密码 (至少 8 个字符): ")
    confirm = encoded or getpass("确认管理员密码: ")
    data = Register(username=username, email=email, password=password, confirm_password=confirm, accept_terms=True)
    initialize()
    engine = make_engine()
    try:
        with make_sessions(engine).begin() as db:
            if db.scalar(select(User.id).where(or_(User.username == data.username, User.email == str(data.email)))):
                raise SystemExit("用户名或邮箱已存在。请选择独立的管理员账号。")
            user = User(
                username=data.username, email=str(data.email).lower(), nickname=data.username,
                password_hash=hash_password(data.password), role="admin",
            )
            db.add(user)
            db.flush()
            db.add(Settings(user_id=user.id))
    finally:
        engine.dispose()


def main():
    parser = argparse.ArgumentParser(description="Code Alive SQLite data management")
    parser.add_argument("action", choices=("init", "admin"))
    args = parser.parse_args()
    if args.action == "init":
        initialize()
        print("SQLite database and algorithm catalog are ready.")
    else:
        create_admin()
        print("Administrator created.")


if __name__ == "__main__":
    main()

