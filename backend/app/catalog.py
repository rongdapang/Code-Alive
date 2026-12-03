from fastapi import APIRouter, HTTPException
from sqlalchemy import exists, or_, select
from sqlalchemy.dialects.sqlite import insert

from .common import Limit, Offset, Search, collection
from .models import Algorithm, Category, Favorite
from .schemas import Difficulty
from .security import CurrentUser, Db, OptionalUser
from .serialize import algorithm_data, category_data

router = APIRouter()


def available(db, algorithm_id):
    item = db.scalar(select(Algorithm).where(Algorithm.id == algorithm_id, Algorithm.status == "published"))
    if item is None:
        raise HTTPException(404, "找不到公开的算法案例。")
    return item


def favorites_of(db, user):
    if user is None:
        return set()
    return set(db.scalars(select(Favorite.algorithm_id).where(Favorite.user_id == user.id)))


@router.get("/categories")
def categories(db: Db, limit: Limit = 100, offset: Offset = 0):
    statement = select(Category).order_by(Category.sort_order, Category.name)
    return collection(db, statement, limit, offset, category_data)


@router.get("/algorithms")
def algorithms(user: OptionalUser, db: Db, q: Search = "", category_id: str | None = None,
               difficulty: Difficulty | None = None, favorite: bool = False, limit: Limit = 40, offset: Offset = 0):
    ids = favorites_of(db, user)
    statement = select(Algorithm).join(Category).where(Algorithm.status == "published")
    if category_id:
        statement = statement.where(Algorithm.category_id == category_id)
    if difficulty:
        statement = statement.where(Algorithm.difficulty == difficulty)
    if q:
        statement = statement.where(or_(*[
            field.icontains(q, autoescape=True) for field in (Algorithm.name, Algorithm.id, Algorithm.description)
        ]))
    if favorite:
        statement = statement.where(Algorithm.id.in_(ids))
    statement = statement.order_by(Category.sort_order, Algorithm.created_at, Algorithm.id)
    return collection(db, statement, limit, offset, lambda row: algorithm_data(row, favorite=row.id in ids))


@router.get("/algorithms/{algorithm_id}")
def detail(algorithm_id: str, user: OptionalUser, db: Db):
    return algorithm_data(available(db, algorithm_id), favorite=algorithm_id in favorites_of(db, user))


@router.post("/algorithms/{algorithm_id}/favorite", status_code=204)
def add_favorite(algorithm_id: str, user: CurrentUser, db: Db):
    available(db, algorithm_id)
    statement = insert(Favorite).values(user_id=user.id, algorithm_id=algorithm_id)
    db.execute(statement.on_conflict_do_nothing(index_elements=["user_id", "algorithm_id"]))
    db.commit()


@router.delete("/algorithms/{algorithm_id}/favorite", status_code=204)
def remove_favorite(algorithm_id: str, user: CurrentUser, db: Db):
    row = db.scalar(select(Favorite).where(Favorite.user_id == user.id, Favorite.algorithm_id == algorithm_id))
    if row:
        db.delete(row)
        db.commit()


@router.get("/favorites")
def get_favorites(user: CurrentUser, db: Db, limit: Limit = 40, offset: Offset = 0):
    return algorithms(user, db, favorite=True, limit=limit, offset=offset)

