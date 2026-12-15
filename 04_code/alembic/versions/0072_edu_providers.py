"""Clever et ClassLink : district et tenant rattachés à l'organisation (phase M, M8)

Un compte d'un domaine de l'école n'entre par Clever (ou ClassLink) que depuis le district (ou le
tenant) que l'école a rattaché ; dans ce district, l'e-mail est garanti par l'école elle-même.

Revision ID: 0072_edu_providers
Revises: 0071_jit_staff_signal
Create Date: 2026-12-15
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0072_edu_providers"
down_revision: Union[str, None] = "0071_jit_staff_signal"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("organization_sign_in_policy") as batch:
        batch.add_column(sa.Column("clever_district_ids", sa.JSON(), nullable=True))
        batch.add_column(sa.Column("classlink_tenant_ids", sa.JSON(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("organization_sign_in_policy") as batch:
        batch.drop_column("classlink_tenant_ids")
        batch.drop_column("clever_district_ids")
