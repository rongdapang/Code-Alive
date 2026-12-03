from fastapi import APIRouter, HTTPException
from sqlalchemy import func, or_, select, update
from sqlalchemy.exc import IntegrityError

from .common import Limit, Offset, Search, collection, patch
from .database import now
from .models import Algorithm, Category, ExecutionRecord, Project, SessionToken, User
from .schemas import AlgorithmPayload, CategoryPayload, StatusChange
from .security import Admin, Db
from .serialize import algorithm_data, category_data, user_data

router = APIRouter(prefix="/admin")


def require_row(db, model, identifier):
    row = db.get(model, identifier)
    if row is None:
        raise HTTPException(404, "未找到该资源。")
    return row


def commit(db):
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "该标识、名称或关联数据与已有记录冲突。")


@router.get("/users")
def users(admin: Admin, db: Db, q: Search = "", limit: Limit = 30, offset: Offset = 0):
    statement = select(User)
    if q:
        statement = statement.where(or_(User.username.icontains(q, autoescape=True), User.email.icontains(q, autoescape=True)))
    return collection(db, statement.order_by(User.id.desc()), limit, offset, user_data)


@router.put("/users/{user_id}/status")
def user_status(user_id: int, data: StatusChange, admin: Admin, db: Db):
    user = require_row(db, User, user_id)
    if user.id == admin.id or user.role == "admin":
        raise HTTPException(409, "管理员账户状态不能在此处修改。")
    user.status = data.status
    if user.status == "disabled":
        db.execute(update(SessionToken).where(SessionToken.user_id == user.id).values(revoked_at=now()))
    db.commit()
    return user_data(user)


@router.get("/algorithms")
def algorithms(admin: Admin, db: Db, limit: Limit = 100, offset: Offset = 0):
    statement = select(Algorithm).order_by(Algorithm.created_at.desc(), Algorithm.id)
    return collection(db, statement, limit, offset, algorithm_data)


@router.post("/algorithms", status_code=201)
def add_algorithm(data: AlgorithmPayload, admin: Admin, db: Db):
    require_row(db, Category, data.category_id)
    row = Algorithm(**data.model_dump())
    db.add(row)
    commit(db)
    return algorithm_data(row)


@router.put("/algorithms/{algorithm_id}")
def edit_algorithm(algorithm_id: str, data: AlgorithmPayload, admin: Admin, db: Db):
    if algorithm_id != data.id:
        raise HTTPException(422, "案例标识与路径不一致。")
    row = require_row(db, Algorithm, algorithm_id)
    require_row(db, Category, data.category_id)
    patch(row, data.model_dump(exclude={"id"}))
    commit(db)
    return algorithm_data(row)


@router.delete("/algorithms/{algorithm_id}", status_code=204)
def hide_algorithm(algorithm_id: str, admin: Admin, db: Db):
    row = require_row(db, Algorithm, algorithm_id)
    row.status = "hidden"
    db.commit()


@router.get("/categories")
def categories(admin: Admin, db: Db, limit: Limit = 100, offset: Offset = 0):
    return collection(db, select(Category).order_by(Category.sort_order, Category.id), limit, offset, category_data)


@router.post("/categories", status_code=201)
def add_category(data: CategoryPayload, admin: Admin, db: Db):
    row = Category(**data.model_dump())
    db.add(row)
    commit(db)
    return category_data(row)


@router.put("/categories/{category_id}")
def edit_category(category_id: str, data: CategoryPayload, admin: Admin, db: Db):
    if category_id != data.id:
        raise HTTPException(422, "分类标识与路径不一致。")
    row = require_row(db, Category, category_id)
    patch(row, data.model_dump(exclude={"id"}))
    commit(db)
    return category_data(row)


@router.delete("/categories/{category_id}", status_code=204)
def delete_category(category_id: str, admin: Admin, db: Db):
    db.delete(require_row(db, Category, category_id))
    commit(db)


@router.get("/statistics")
def statistics(admin: Admin, db: Db):
    def count(model, *conditions):
        return db.scalar(select(func.count()).select_from(model).where(*conditions))
    errors = db.execute(
        select(ExecutionRecord.execution_status, ExecutionRecord.error_type, func.count())
        .where(ExecutionRecord.execution_status != "success")
        .group_by(ExecutionRecord.execution_status, ExecutionRecord.error_type)
        .order_by(func.count().desc()).limit(25)
    )
    return {
        "user_count": count(User), "active_user_count": count(User, User.status == "active"),
        "project_count": count(Project, Project.deleted_at.is_(None)),
        "record_count": count(ExecutionRecord),
        "algorithm_count": count(Algorithm, Algorithm.status == "published"),
        "errors": [{"execution_status": status, "error_type": error_type, "count": n} for status, error_type, n in errors],
    }

