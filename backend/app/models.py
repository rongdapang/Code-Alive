from datetime import datetime

from sqlalchemy import (
    JSON, Boolean, CheckConstraint, DateTime, Float, ForeignKey, Index,
    Integer, String, Text, UniqueConstraint,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from .database import now


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("role in ('user','admin')", name="ck_users_role"),
        CheckConstraint("status in ('active','disabled')", name="ck_users_status"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(32, collation="NOCASE"), unique=True)
    email: Mapped[str] = mapped_column(String(254, collation="NOCASE"), unique=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    nickname: Mapped[str] = mapped_column(String(40))
    avatar: Mapped[str | None] = mapped_column(Text)
    role: Mapped[str] = mapped_column(String(10), default="user")
    status: Mapped[str] = mapped_column(String(10), default="active")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=now, onupdate=now)


class SessionToken(Base):
    __tablename__ = "sessions"

    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime)


class Project(Base):
    __tablename__ = "projects"
    __table_args__ = (
        Index("ix_projects_owner_updated", "user_id", "deleted_at", "updated_at"),
        UniqueConstraint("id", "user_id", name="uq_project_owner"),
        CheckConstraint("language in ('python', 'c', 'cpp', 'java', 'javascript')", name="ck_projects_language"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    name: Mapped[str] = mapped_column(String(100))
    description: Mapped[str] = mapped_column(Text, default="")
    language: Mapped[str] = mapped_column(String(15), default="python")
    source_code: Mapped[str] = mapped_column(Text, default="")
    test_input: Mapped[str] = mapped_column(Text, default="")
    visualization_config: Mapped[dict] = mapped_column(JSON, default=dict)
    is_favorite: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=now, onupdate=now)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime)


class ExecutionRecord(Base):
    __tablename__ = "execution_records"
    __table_args__ = (
        Index("ix_history_owner_created", "user_id", "created_at"),
        Index("ix_history_project_created", "project_id", "created_at"),
        CheckConstraint("step_count >= 0", name="ck_records_steps"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    project_id: Mapped[int | None] = mapped_column(ForeignKey("projects.id", ondelete="SET NULL"))
    source_snapshot: Mapped[str] = mapped_column(Text)
    input_snapshot: Mapped[str] = mapped_column(Text, default="")
    stdout: Mapped[str] = mapped_column(Text, default="")
    trace_data: Mapped[dict | list] = mapped_column(JSON)
    trace_version: Mapped[str] = mapped_column(String(30))
    execution_status: Mapped[str] = mapped_column(String(20))
    error_type: Mapped[str | None] = mapped_column(String(80))
    error_message: Mapped[str | None] = mapped_column(Text)
    error_line: Mapped[int | None] = mapped_column(Integer)
    step_count: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)


class Category(Base):
    __tablename__ = "algorithm_categories"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(70), unique=True)
    description: Mapped[str] = mapped_column(Text, default="")
    sort_order: Mapped[int] = mapped_column(Integer, default=0)


class Algorithm(Base):
    __tablename__ = "algorithm_examples"
    __table_args__ = (
        Index("ix_algorithms_category_status", "category_id", "status", "difficulty"),
        CheckConstraint("status in ('published','hidden')", name="ck_algorithm_status"),
        CheckConstraint(
            "difficulty in ('beginner','intermediate','advanced')",
            name="ck_algorithm_difficulty",
        ),
        CheckConstraint("language = 'python'", name="ck_algorithms_language"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    category_id: Mapped[str] = mapped_column(ForeignKey("algorithm_categories.id"))
    name: Mapped[str] = mapped_column(String(100))
    description: Mapped[str] = mapped_column(Text)
    scenario: Mapped[str] = mapped_column(Text, default="")
    difficulty: Mapped[str] = mapped_column(String(15))
    language: Mapped[str] = mapped_column(String(15), default="python")
    source_code: Mapped[str] = mapped_column(Text)
    default_input: Mapped[str] = mapped_column(Text, default="")
    time_complexity: Mapped[str] = mapped_column(String(200))
    space_complexity: Mapped[str] = mapped_column(String(200))
    explanation: Mapped[str] = mapped_column(Text, default="")
    steps: Mapped[list[str]] = mapped_column(JSON, default=list)
    visualization_type: Mapped[str] = mapped_column(String(40), default="auto")
    status: Mapped[str] = mapped_column(String(15), default="published")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=now, onupdate=now)


class Favorite(Base):
    __tablename__ = "user_favorites"
    __table_args__ = (UniqueConstraint("user_id", "algorithm_id", name="uq_user_algorithm"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    algorithm_id: Mapped[str] = mapped_column(
        ForeignKey("algorithm_examples.id", ondelete="CASCADE"), index=True,
    )
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)


class Settings(Base):
    __tablename__ = "user_settings"
    __table_args__ = (
        CheckConstraint("theme in ('light','dark','system')", name="ck_settings_theme"),
        CheckConstraint("editor_font_size between 10 and 30", name="ck_settings_font"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True)
    theme: Mapped[str] = mapped_column(String(10), default="light")
    editor_font_size: Mapped[int] = mapped_column(Integer, default=14)
    playback_speed: Mapped[float] = mapped_column(Float, default=1)
    auto_save: Mapped[bool] = mapped_column(Boolean, default=True)
    auto_scroll: Mapped[bool] = mapped_column(Boolean, default=True)
    reduced_motion: Mapped[bool] = mapped_column(Boolean, default=False)
    show_explanation: Mapped[bool] = mapped_column(Boolean, default=True)
    settings_json: Mapped[dict] = mapped_column(JSON, default=dict)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=now, onupdate=now)

