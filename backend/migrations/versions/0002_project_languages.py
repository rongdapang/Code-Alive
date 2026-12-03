"""Allow projects to store source in multiple languages."""

from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None

CONSTRAINT = "ck_projects_language"


def upgrade() -> None:
    with op.batch_alter_table("projects") as batch:
        batch.drop_constraint(CONSTRAINT, type_="check")
        batch.create_check_constraint(CONSTRAINT, "language in ('python', 'c', 'cpp', 'java', 'javascript')")


def downgrade() -> None:
    with op.batch_alter_table("projects") as batch:
        batch.drop_constraint(CONSTRAINT, type_="check")
        batch.create_check_constraint(CONSTRAINT, "language = 'python'")
