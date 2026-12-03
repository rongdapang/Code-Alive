from collections.abc import Iterable

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .database import iso_utc
from .models import Algorithm, Category, ExecutionRecord, Project, Settings, User

PROJECT_FIELDS = (
    "name", "description", "language", "source_code", "test_input", "visualization_config", "is_favorite",
)
USER_FIELDS = ("id", "username", "email", "nickname", "avatar", "role", "status")
ALGORITHM_FIELDS = (
    "id", "category_id", "name", "description", "scenario", "difficulty", "language", "source_code",
    "default_input", "time_complexity", "space_complexity", "explanation", "steps", "visualization_type", "status",
)
HISTORY_FIELDS = (
    "id", "user_id", "project_id", "stdout", "trace_version", "execution_status",
    "error_type", "error_message", "error_line", "step_count",
)
SETTINGS_FIELDS = (
    "theme", "editor_font_size", "playback_speed", "auto_save", "auto_scroll", "reduced_motion", "show_explanation",
)


def fields(row, keys: Iterable[str]) -> dict:
    return {key: getattr(row, key) for key in keys}


def user_data(row: User) -> dict:
    return {**fields(row, USER_FIELDS), "created_at": iso_utc(row.created_at), "updated_at": iso_utc(row.updated_at)}


def project_data(row: Project) -> dict:
    return {
        **fields(row, PROJECT_FIELDS),
        "id": row.id,
        "user_id": row.user_id,
        "created_at": iso_utc(row.created_at),
        "updated_at": iso_utc(row.updated_at),
        "deleted_at": iso_utc(row.deleted_at),
    }


def category_data(row: Category) -> dict:
    return fields(row, ("id", "name", "description", "sort_order"))


def algorithm_data(row: Algorithm, *, favorite: bool = False) -> dict:
    return {
        **fields(row, ALGORITHM_FIELDS),
        "created_at": iso_utc(row.created_at),
        "updated_at": iso_utc(row.updated_at),
        "is_favorite": favorite,
    }


def history_data(row: ExecutionRecord, *, include_trace: bool = True) -> dict:
    data = {**fields(row, HISTORY_FIELDS), "created_at": iso_utc(row.created_at)}
    if include_trace:
        data.update(fields(row, ("source_snapshot", "input_snapshot", "trace_data")))
    return data


def settings_data(row: Settings) -> dict:
    return {
        **fields(row, SETTINGS_FIELDS),
        "default_view": row.settings_json.get("default_view", "auto"),
        "show_tips": row.settings_json.get("show_tips", True),
    }


def page(db: Session, query, limit: int, offset: int) -> tuple[list, int]:
    count = db.scalar(select(func.count()).select_from(query.order_by(None).subquery())) or 0
    rows = list(db.scalars(query.limit(limit).offset(offset)))
    return rows, count

