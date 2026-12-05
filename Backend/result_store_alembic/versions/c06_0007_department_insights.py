"""Department insights for a department head: aggregate counts only, never who asked.

Rows stay owner-scoped. One SECURITY DEFINER function reads across owners and returns a single JSON summary for one
department, and only when trusted code has set that department in the staff context after a fresh Central permission
check (the same gate as handoffs). It returns counts, the most-cited documents, and the text of recent unanswered
questions without any owner, conversation or request identifier.

The cross-owner read is a SELECT policy for the schema owner role alone (the function's owner). That role already owns
these tables; the runtime role is never a member of it (checked on every connection)."""
from alembic import op

revision = "c06_0007"
down_revision = "c06_0006"
branch_labels = None
depends_on = None

TABLES = ("c06_conversations", "c06_turns", "c06_results", "c06_result_sources")


def upgrade():
    c = op.get_bind()
    unsafe = c.exec_driver_sql("""SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_roles r
        WHERE pg_has_role(current_user,r.oid,'MEMBER') AND
        (r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication
         OR r.rolbypassrls OR left(r.rolname,3)='pg_'))""").scalar_one()
    owned = c.exec_driver_sql("""SELECT count(*)=4 FROM pg_catalog.pg_class c
        JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='public' AND c.relname IN ('c06_conversations','c06_turns','c06_results','c06_result_sources')
          AND c.relowner=(SELECT oid FROM pg_catalog.pg_roles WHERE rolname=current_user)""").scalar_one()
    if unsafe or not owned:
        raise RuntimeError("C06 insights migration requires the limited existing schema owner")

    for table in TABLES:
        op.execute(f"CREATE POLICY insights_owner_read ON public.{table} FOR SELECT TO CURRENT_USER USING (true)")

    op.execute("""CREATE FUNCTION public.c06_department_insights(dept text, since timestamptz) RETURNS jsonb
        LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog SET row_security=on AS $$
        DECLARE result jsonb;
        BEGIN
            IF NOT public.c06_is_staff(dept) THEN
                RAISE EXCEPTION 'C06 insights need department staff context' USING ERRCODE='42501';
            END IF;
            WITH asked AS (
                SELECT t.owner_id, t.question, t.created_at, r.outcome, t.request_id
                FROM public.c06_turns t
                JOIN public.c06_conversations v ON v.id = t.conversation_id
                JOIN public.c06_results r ON r.request_id = t.request_id
                WHERE v.departments @> jsonb_build_array(dept) AND t.created_at >= since
            ), cited AS (
                SELECT (s.source->>'document_id') AS document_id, max(s.source->>'name') AS name,
                       count(DISTINCT s.request_id) AS uses
                FROM public.c06_result_sources s JOIN asked a ON a.request_id = s.request_id
                WHERE s.source->>'department_id' = dept
                GROUP BY 1 ORDER BY uses DESC, name LIMIT 5
            ), daily AS (
                SELECT (created_at AT TIME ZONE 'UTC')::date AS day, count(*) AS n FROM asked GROUP BY 1
            ), missed AS (
                SELECT question, created_at FROM asked WHERE outcome = 'no_answer'
                ORDER BY created_at DESC LIMIT 20
            )
            SELECT jsonb_build_object(
                'questions', (SELECT count(*) FROM asked),
                'answered', (SELECT count(*) FROM asked WHERE outcome = 'answered'),
                'unanswered', (SELECT count(*) FROM asked WHERE outcome = 'no_answer'),
                'askers', (SELECT count(DISTINCT owner_id) FROM asked),
                'daily', COALESCE((SELECT jsonb_agg(jsonb_build_object('day', day, 'count', n) ORDER BY day) FROM daily), '[]'),
                'top_documents', COALESCE((SELECT jsonb_agg(jsonb_build_object('document_id', document_id, 'name', name,
                    'uses', uses) ORDER BY uses DESC, name) FROM cited), '[]'),
                'recent_unanswered', COALESCE((SELECT jsonb_agg(jsonb_build_object('question', question,
                    'asked_at', created_at) ORDER BY created_at DESC) FROM missed), '[]')
            ) INTO result;
            RETURN result;
        END $$""")
    op.execute("REVOKE ALL ON FUNCTION public.c06_department_insights(text, timestamptz) FROM PUBLIC")


def downgrade():
    op.execute("DROP FUNCTION public.c06_department_insights(text, timestamptz)")
    for table in TABLES:
        op.execute(f"DROP POLICY insights_owner_read ON public.{table}")
