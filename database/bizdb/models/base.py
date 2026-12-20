from datetime import datetime
from decimal import Decimal
from typing import Annotated
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    metadata = sa.MetaData(
        schema="bizpilot",
        naming_convention={
            "ix": "ix_%(table_name)s_%(column_0_N_name)s",
            "uq": "uq_%(table_name)s_%(column_0_N_name)s",
            "fk": "fk_%(table_name)s_%(column_0_N_name)s",
            "pk": "pk_%(table_name)s",
            "ck": "ck_%(table_name)s_%(constraint_name)s",
        },
    )
    type_annotation_map = {datetime: sa.DateTime(timezone=True), dict: JSONB}


class Entity(Base):
    __abstract__ = True
    id: Mapped[UUID] = mapped_column(primary_key=True, server_default=sa.text("gen_random_uuid()"))
    created_at: Mapped[datetime] = mapped_column(server_default=sa.func.now())
    updated_at: Mapped[datetime] = mapped_column(
        server_default=sa.func.now(), server_onupdate=sa.FetchedValue()
    )


class Scoped(Entity):
    __abstract__ = True
    workspace_id: Mapped[UUID] = mapped_column(
        sa.ForeignKey("bizpilot.workspaces.id", ondelete="RESTRICT")
    )


Name = Annotated[str, mapped_column(sa.String(200))]
Money = Annotated[Decimal, mapped_column(sa.Numeric(20, 4))]
Currency = Annotated[str, mapped_column(sa.String(3))]
Position = Annotated[int, mapped_column(sa.Integer)]


def profile():
    return mapped_column(sa.ForeignKey("bizpilot.profiles.id", ondelete="RESTRICT"))


def ref(field, target, key="id"):
    return sa.ForeignKeyConstraint(
        ["workspace_id", field],
        [f"bizpilot.{target}.workspace_id", f"bizpilot.{target}.{key}"],
        ondelete="RESTRICT",
    )


def check(name, sql):
    return sa.CheckConstraint(sql, name=name)


def choices(column, *options):
    return check(column + "_allowed", f"{column} IN {options}")


def finalize():
    """Index join paths and enforce shared domain invariants."""
    tables = Base.metadata.sorted_tables
    for table in tables:
        for fk in table.foreign_key_constraints:
            cols = [c.column for c in fk.elements]
            if len(cols) == 2 and cols[1].name == "id":
                parent = cols[0].table
                if not any(
                    list(c.columns) == cols
                    for c in parent.constraints
                    if isinstance(c, sa.UniqueConstraint)
                ):
                    parent.append_constraint(sa.UniqueConstraint(*cols))
    for table in tables:
        if "workspace_id" in table.c:
            sa.Index(None, table.c.workspace_id, table.c.created_at)
        for col in table.c:
            if col.name in {"name", "title", "display_name", "body", "file_name"}:
                table.append_constraint(check(col.name + "_present", f"length(btrim({col.name})) > 0"))
            if col.name == "currency":
                table.append_constraint(check("currency_format", "currency ~ '^[A-Z]{3}$'"))
            if col.name == "position":
                table.append_constraint(check("position_positive", "position >= 0"))
        for fk in sorted(table.foreign_key_constraints, key=lambda f: f.name):
            cols = list(fk.columns)
            if not any(
                list(obj.columns)[: len(cols)] == cols
                for obj in [
                    *table.indexes,
                    *[c for c in table.constraints if isinstance(c, sa.UniqueConstraint)],
                ]
            ):
                sa.Index(None, *cols)
