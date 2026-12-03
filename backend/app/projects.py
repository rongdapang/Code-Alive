from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import ValidationError
from sqlalchemy import or_, select

from .common import Limit, Offset, Search, collection, owned_project, patch
from .database import now
from .models import Project
from .schemas import ProjectPayload
from .security import CurrentUser, Db
from .serialize import PROJECT_FIELDS, fields, project_data

router = APIRouter(prefix="/projects")


def create(db, user_id, values):
    row = Project(user_id=user_id, **values)
    db.add(row)
    db.commit()
    return project_data(row)


@router.get("")
def projects(user: CurrentUser, db: Db, q: Search = "", sort: Literal["name", "created_at", "updated_at"] = "updated_at",
             deleted: bool = False, favorite: bool = False, limit: Limit = 24, offset: Offset = 0):
    statement = select(Project).where(Project.user_id == user.id)
    statement = statement.where(Project.deleted_at.is_not(None) if deleted else Project.deleted_at.is_(None))
    if favorite:
        statement = statement.where(Project.is_favorite.is_(True))
    if q:
        statement = statement.where(or_(Project.name.icontains(q, autoescape=True), Project.description.icontains(q, autoescape=True)))
    by = Project.name.asc() if sort == "name" else getattr(Project, sort).desc()
    return collection(db, statement.order_by(by, Project.id.desc()), limit, offset, project_data)


@router.post("", status_code=201)
def save_new(data: ProjectPayload, user: CurrentUser, db: Db):
    return create(db, user.id, data.model_dump())


@router.post("/import", status_code=201)
def import_project(data: dict, user: CurrentUser, db: Db):
    if "project" in data:
        if data.get("version") != 1:
            raise HTTPException(422, "该项目文件的版本无法导入。")
        data = data["project"]
    if not isinstance(data, dict) or not {"name", "source_code"}.issubset(data):
        raise HTTPException(422, "请选择包含项目名及源码的 Code Alive JSON 项目文件。")
    try:
        payload = ProjectPayload.model_validate(data)
    except ValidationError:
        raise HTTPException(422, "项目文件的字段格式无效。")
    return create(db, user.id, payload.model_dump())


@router.get("/{project_id}")
def detail(project_id: int, user: CurrentUser, db: Db):
    return project_data(owned_project(db, user.id, project_id))


@router.put("/{project_id}")
def modify(project_id: int, data: ProjectPayload, user: CurrentUser, db: Db):
    row = owned_project(db, user.id, project_id)
    patch(row, data.model_dump(exclude_unset=True))
    db.commit()
    return project_data(row)


@router.delete("/{project_id}", status_code=204)
def remove(project_id: int, user: CurrentUser, db: Db):
    row = owned_project(db, user.id, project_id)
    row.deleted_at = now()
    db.commit()


@router.post("/{project_id}/restore")
def restore(project_id: int, user: CurrentUser, db: Db):
    row = owned_project(db, user.id, project_id, include_deleted=True)
    row.deleted_at = None
    db.commit()
    return project_data(row)


@router.post("/{project_id}/duplicate", status_code=201)
def duplicate(project_id: int, user: CurrentUser, db: Db):
    row = owned_project(db, user.id, project_id)
    return create(db, user.id, {**fields(row, PROJECT_FIELDS), "name": row.name[:97] + " 副本", "is_favorite": False})


@router.get("/{project_id}/export")
def export(project_id: int, user: CurrentUser, db: Db):
    row = owned_project(db, user.id, project_id)
    return {"version": 1, "project": fields(row, PROJECT_FIELDS)}

