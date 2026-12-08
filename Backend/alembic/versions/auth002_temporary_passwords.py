"""Temporary passwords issued from the platform. The API role still cannot write the credentials table.

It may only EXECUTE two functions: issue a temporary password (never over one the owner chose) and replace a
temporary password with the owner's own. The operator grants EXECUTE; see docs/authentication.md."""
from alembic import op
import sqlalchemy as sa

revision = "auth002"
down_revision = "delegate001"
branch_labels = None
depends_on = None

FUNCTIONS = ("auth_issue_password(varchar,varchar,varchar)", "auth_choose_password(varchar,varchar,varchar)")


def upgrade():
    op.add_column("auth_development_credentials",
                  sa.Column("must_change", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.execute("""CREATE FUNCTION public.auth_issue_password(p_user varchar, p_hash varchar, p_version varchar)
        RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
        INSERT INTO public.auth_development_credentials AS c (user_id, password_hash, version, updated_at, must_change)
        VALUES (p_user, p_hash, p_version, now(), true)
        ON CONFLICT (user_id) DO UPDATE SET password_hash = p_hash, version = p_version, updated_at = now()
            WHERE c.must_change
        RETURNING true $$""")
    op.execute("""CREATE FUNCTION public.auth_choose_password(p_user varchar, p_hash varchar, p_version varchar)
        RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
        UPDATE public.auth_development_credentials
        SET password_hash = p_hash, version = p_version, updated_at = now(), must_change = false
        WHERE user_id = p_user AND must_change
        RETURNING true $$""")
    for function in FUNCTIONS:
        op.execute(f"REVOKE ALL ON FUNCTION public.{function} FROM PUBLIC")


def downgrade():
    for function in FUNCTIONS:
        op.execute(f"DROP FUNCTION public.{function}")
    op.drop_column("auth_development_credentials", "must_change")
