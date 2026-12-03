from alembic import command
from alembic.config import Config
from sqlalchemy import select

from app.config import BACKEND
from app.database import make_engine, make_sessions
from app.manage import initialize
from app.models import ExecutionRecord, Project, User
from app.schemas import ProjectPayload


def test_migration_preserves_existing_project_and_history(tmp_path):
    path = tmp_path / "legacy.sqlite3"
    config = Config(str(BACKEND / "alembic.ini"))
    config.attributes["database_path"] = path
    command.upgrade(config, "0001")
    engine = make_engine(path)
    sessions = make_sessions(engine)
    with sessions.begin() as db:
        user = User(username="legacy", email="legacy@example.com", nickname="legacy", password_hash="fixture")
        db.add(user)
        db.flush()
        project = Project(user_id=user.id, name="旧实验", source_code="print(1)")
        db.add(project)
        db.flush()
        project_id = project.id
        db.add(ExecutionRecord(
            user_id=user.id, project_id=project_id, source_snapshot="print(1)",
            trace_data={"version": 1, "events": []}, trace_version="1",
            execution_status="success", step_count=0,
        ))
    initialize(path, seed=False)

    with sessions.begin() as db:
        project = db.get(Project, project_id)
        assert project.language == "python"
        assert project.source_code == "print(1)"
        record = db.scalar(select(ExecutionRecord))
        assert record.project_id == project_id
        assert record.source_snapshot == "print(1)"
        for language in ("c", "cpp", "java", "javascript"):
            values = ProjectPayload(name=language, language=language).model_dump()
            db.add(Project(user_id=project.user_id, **values))
    with sessions() as db:
        assert set(db.scalars(select(Project.language))) == {"python", "c", "cpp", "java", "javascript"}
    engine.dispose()
