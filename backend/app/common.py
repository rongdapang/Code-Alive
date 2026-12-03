from typing import Annotated

from fastapi import HTTPException, Query
from sqlalchemy import select

from .models import ExecutionRecord, Project
from .serialize import page

Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0, le=100_000)]
Search = Annotated[str, Query(max_length=240)]


def collection(db, statement, limit, offset, serializer):
    rows, total = page(db, statement, limit, offset)
    return {"items": [serializer(row) for row in rows], "total": total}


def owned_project(db, user_id, project_id, include_deleted=False):
    statement = select(Project).where(Project.id == project_id, Project.user_id == user_id)
    if not include_deleted:
        statement = statement.where(Project.deleted_at.is_(None))
    project = db.scalar(statement)
    if project is None:
        raise HTTPException(404, "找不到该项目。")
    return project


def owned_record(db, user_id, record_id):
    record = db.scalar(select(ExecutionRecord).where(
        ExecutionRecord.id == record_id, ExecutionRecord.user_id == user_id,
    ))
    if record is None:
        raise HTTPException(404, "找不到该演示记录。")
    return record


def patch(model, values):
    for key, value in values.items():
        setattr(model, key, value)

