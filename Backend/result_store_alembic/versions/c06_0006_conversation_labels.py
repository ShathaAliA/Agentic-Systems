"""Conversation titles and hiding, as insert-only label rows: the conversation and its turns stay immutable.

Each row states a conversation's whole label at that moment (title, hidden); the newest row wins. Hiding removes a
conversation from its owner's list only: its turns, results and handoffs are kept for audit, never deleted."""
from alembic import op

revision = "c06_0006"
down_revision = "c06_0005"
branch_labels = None
depends_on = None


def upgrade():
    c = op.get_bind()
    owned = c.exec_driver_sql("""SELECT count(*)=1 FROM pg_catalog.pg_class c
        JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='public' AND c.relname='c06_conversations'
          AND c.relowner=(SELECT oid FROM pg_catalog.pg_roles WHERE rolname=current_user)""").scalar_one()
    if not owned:
        raise RuntimeError("C06 label migration requires the limited existing schema owner")

    op.execute("""CREATE TABLE public.c06_conversation_labels(
        id uuid PRIMARY KEY, conversation_id uuid NOT NULL, owner_id varchar(36) NOT NULL,
        title text CHECK(title IS NULL OR (title=btrim(title) AND length(title) BETWEEN 1 AND 120)),
        hidden boolean NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        FOREIGN KEY(conversation_id,owner_id) REFERENCES public.c06_conversations(id,owner_id))""")
    op.execute("""CREATE INDEX c06_conversation_labels_latest
        ON public.c06_conversation_labels(conversation_id,created_at DESC,id DESC)""")
    op.execute("ALTER TABLE public.c06_conversation_labels ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE public.c06_conversation_labels FORCE ROW LEVEL SECURITY")
    op.execute("""CREATE POLICY owner_scope ON public.c06_conversation_labels USING
        (owner_id=current_setting('app.c06_user_id',true)) WITH CHECK
        (owner_id=current_setting('app.c06_user_id',true))""")
    op.execute("""CREATE TRIGGER refuse_mutation BEFORE UPDATE OR DELETE OR TRUNCATE
        ON public.c06_conversation_labels FOR EACH STATEMENT EXECUTE FUNCTION c06_refuse_mutation()""")
    op.execute("REVOKE ALL ON public.c06_conversation_labels FROM PUBLIC")


def downgrade():
    raise RuntimeError("Immutable conversation history requires an explicit recovery plan")
