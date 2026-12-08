"""Temporary passwords against real PostgreSQL with the restricted API role."""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from test_authentication import auth_test_app, login_headers
from test_authentication_postgres import isolated_postgres

pytestmark = pytest.mark.integration


def test_api_role_issues_and_replaces_only_temporary_passwords(isolated_postgres):
    admin, runtime, password = isolated_postgres
    with admin.connect() as c:
        before = c.scalar(text("SELECT password_hash FROM auth_development_credentials WHERE user_id='employee'"))
    # A password its owner chose cannot be overwritten by either function, nor the table written directly.
    with runtime.begin() as c:
        for function in ("auth_issue_password", "auth_choose_password"):
            assert c.scalar(text(f"SELECT {function}('employee','forged','v')")) is None
    with runtime.connect() as c, pytest.raises(DBAPIError):
        c.execute(text("UPDATE auth_development_credentials SET must_change=true"))
    with admin.connect() as c:
        assert c.scalar(text("SELECT password_hash FROM auth_development_credentials WHERE user_id='employee'")) == before

    from app.auth import temporary
    from sqlalchemy.orm import Session
    with admin.begin() as c:
        c.execute(text("INSERT INTO users(id,name,email,status,created_at) VALUES "
                       "('fresh','Fresh','fresh@example.invalid','active',CURRENT_TIMESTAMP)"))
    with Session(runtime) as session:
        issued = temporary.issue(session, "fresh")
        session.commit()
    with TestClient(auth_test_app(runtime)) as client:
        headers = login_headers(client, issued, "fresh")
        assert client.get("/auth/me", headers=headers).json()["must_change_password"] is True
        assert client.get("/me/usage", headers=headers).json()["detail"] == "password_change_required"
        assert client.post("/auth/password", headers=headers,
                           json={"new_password": issued}).json()["detail"] == "password_unchanged"
        assert client.post("/auth/password", headers=headers,
                           json={"new_password": "chosen-by-the-owner"}).status_code == 204
        assert client.get("/auth/me", headers=headers).status_code == 401  # the old session ended
        again = login_headers(client, "chosen-by-the-owner", "fresh")
        assert client.get("/auth/me", headers=again).json()["must_change_password"] is False
    with Session(runtime) as session:
        assert temporary.issue(session, "fresh") is None
