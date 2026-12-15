"""organization_domain — plusieurs domaines d'e-mail par organisation, prouvés par DNS

Phase M, M1 (décision du 2026-12-15, `docs/refonte/25-sso-ecoles.md`). Un groupe scolaire peut avoir
plusieurs domaines ; un domaine n'a d'effet qu'une fois prouvé. Les domaines déjà saisis dans
`organization.domain` (par le super admin ou à l'embarquement Google) sont repris, considérés prouvés.

Revision ID: 0066_organization_domain
Revises: 0065_connector_results
Create Date: 2026-12-15
"""
import secrets
import uuid
from datetime import datetime, timezone
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0066_organization_domain"
down_revision: Union[str, None] = "0065_connector_results"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    table = op.create_table(
        "organization_domain",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organization.id", ondelete="CASCADE"), nullable=False),
        sa.Column("domain", sa.String(253), nullable=False),
        sa.Column("verification_token", sa.String(64), nullable=False),
        sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("method", sa.String(16), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_by", sa.Uuid(), sa.ForeignKey("app_user.id", ondelete="SET NULL"), nullable=True),
        sa.UniqueConstraint("domain", name="uq_organization_domain_domain"),
    )
    op.create_index("ix_organization_domain_organization_id", "organization_domain", ["organization_id"])
    # Reprise : chaque organisation.domain existant devient un domaine prouvé (méthode « legacy »).
    bind = op.get_bind()
    org = sa.table("organization", sa.column("id", sa.Uuid()), sa.column("domain", sa.String()))
    now = datetime.now(timezone.utc)
    rows = [{"id": uuid.uuid4(), "organization_id": r.id, "domain": r.domain.strip().lower(),
             "verification_token": secrets.token_hex(16), "verified_at": now, "method": "legacy",
             "created_at": now, "created_by": None}
            for r in bind.execute(sa.select(org.c.id, org.c.domain).where(org.c.domain.isnot(None)))
            if r.domain and r.domain.strip()]
    if rows:
        op.bulk_insert(table, rows)


def downgrade() -> None:
    op.drop_index("ix_organization_domain_organization_id", table_name="organization_domain")
    op.drop_table("organization_domain")
