from alembic import context

from app.database import make_engine
from app.models import Base

config = context.config
engine = make_engine(config.attributes.get("database_path"))
if context.is_offline_mode():
    context.configure(url=engine.url, target_metadata=Base.metadata, literal_binds=True, render_as_batch=True)
    with context.begin_transaction():
        context.run_migrations()
else:
    with engine.connect() as connection:
        # Batch migrations replace tables. Suspend FK actions for this connection
        # and check integrity before committing, so dependent rows stay attached.
        connection.exec_driver_sql("PRAGMA foreign_keys = OFF")
        connection.commit()
        context.configure(
            connection=connection, target_metadata=Base.metadata,
            render_as_batch=True, transactional_ddl=True,
        )
        with context.begin_transaction():
            connection.exec_driver_sql("BEGIN IMMEDIATE")
            context.run_migrations()
            if connection.exec_driver_sql("PRAGMA foreign_key_check").first() is not None:
                raise RuntimeError("A migration left a broken foreign key reference.")
engine.dispose()

