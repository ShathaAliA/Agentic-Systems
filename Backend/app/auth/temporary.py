"""Temporary passwords. On PostgreSQL the writes go through the two functions of migration auth002, which is all
the API role may do to credentials; SQLite (tests) applies the same two rules directly."""
import secrets
import uuid

from sqlalchemy import select, text

from app.auth.models import DevelopmentCredential
from app.auth.passwords import hash_password


def _call(session, function, user_id, password):
    return bool(session.scalar(text(f"SELECT public.{function}(:user, :hash, :version)"),
        {"user": user_id, "hash": hash_password(password), "version": str(uuid.uuid4())}))


def _row(session, user_id):
    return session.scalar(select(DevelopmentCredential).where(DevelopmentCredential.user_id == user_id)
                          .execution_options(populate_existing=True))


def issue(session, user_id):
    """A new temporary password, or None when the owner has already chosen their own."""
    password = secrets.token_urlsafe(12)
    if session.get_bind().dialect.name == "postgresql":
        return password if _call(session, "auth_issue_password", user_id, password) else None
    row = _row(session, user_id)
    if row is not None and not row.must_change:
        return None
    if row is None:
        row = DevelopmentCredential(user_id=user_id)
        session.add(row)
    row.password_hash, row.version, row.must_change = hash_password(password), str(uuid.uuid4()), True
    session.flush()
    return password


def choose(session, user_id, password):
    """Replace a temporary password with the owner's own; False when there is no temporary one."""
    if session.get_bind().dialect.name == "postgresql":
        return _call(session, "auth_choose_password", user_id, password)
    row = _row(session, user_id)
    if row is None or not row.must_change:
        return False
    row.password_hash, row.version, row.must_change = hash_password(password), str(uuid.uuid4()), False
    session.flush()
    return True
