import json

from fastapi import APIRouter, HTTPException
from sqlalchemy import func, or_, select
from sqlalchemy.orm import defer

from .common import Limit, Offset, Search, collection, owned_project, owned_record
from .config import MAX_HISTORY_RECORDS, MAX_TRACE_BYTES
from .models import ExecutionRecord
from .projects import create
from .schemas import ExecutionStatus, HistoryPayload
from .security import CurrentUser, Db
from .serialize import history_data

router = APIRouter(prefix="/history")


@router.get("")
def history(user: CurrentUser, db: Db, q: Search = "", project_id: int | None = None,
            status: ExecutionStatus | None = None, limit: Limit = 20, offset: Offset = 0):
    statement = select(ExecutionRecord).where(ExecutionRecord.user_id == user.id).options(defer(ExecutionRecord.trace_data))
    if project_id is not None:
        statement = statement.where(ExecutionRecord.project_id == project_id)
    if status:
        statement = statement.where(ExecutionRecord.execution_status == status)
    if q:
        statement = statement.where(or_(*[
            field.icontains(q, autoescape=True) for field in (
                ExecutionRecord.source_snapshot, ExecutionRecord.input_snapshot,
                ExecutionRecord.error_message, ExecutionRecord.error_type,
            )
        ]))
    statement = statement.order_by(ExecutionRecord.created_at.desc(), ExecutionRecord.id.desc())
    return collection(db, statement, limit, offset, lambda row: history_data(row, include_trace=False))


@router.post("", status_code=201)
def record(data: HistoryPayload, user: CurrentUser, db: Db):
    if data.project_id is not None:
        owned_project(db, user.id, data.project_id)
    trace = data.trace_data
    if not isinstance(trace, dict) or trace.get("version") != 1 or not isinstance(trace.get("events"), list):
        raise HTTPException(422, "轨迹缺少版本 1 事件列表。")
    if data.step_count != len(trace["events"]) or str(data.trace_version) != str(trace["version"]):
        raise HTTPException(422, "轨迹事件数或版本与运行记录不一致。")
    try:
        size = len(json.dumps(trace, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode("utf-8"))
    except (ValueError, RecursionError, UnicodeError):
        raise HTTPException(422, "轨迹含无法存储的值。")
    if size > MAX_TRACE_BYTES:
        raise HTTPException(413, "单条轨迹不能超过 10 MB。")
    count = db.scalar(select(func.count(ExecutionRecord.id)).where(ExecutionRecord.user_id == user.id))
    if count >= MAX_HISTORY_RECORDS:
        raise HTTPException(409, "记录已达 50 条。请导出或删除旧记录后重试。")
    row = ExecutionRecord(user_id=user.id, **data.model_dump())
    db.add(row)
    db.commit()
    return history_data(row, include_trace=False)


@router.get("/{record_id}")
def detail(record_id: int, user: CurrentUser, db: Db):
    return history_data(owned_record(db, user.id, record_id))


@router.get("/{record_id}/export")
def export(record_id: int, user: CurrentUser, db: Db):
    return detail(record_id, user, db)


@router.delete("/{record_id}", status_code=204)
def delete_record(record_id: int, user: CurrentUser, db: Db):
    db.delete(owned_record(db, user.id, record_id))
    db.commit()


@router.post("/{record_id}/restore", status_code=201)
def restore(record_id: int, user: CurrentUser, db: Db):
    row = owned_record(db, user.id, record_id)
    return create(db, user.id, {
        "name": f"演示记录 #{row.id}", "source_code": row.source_snapshot, "test_input": row.input_snapshot,
    })

