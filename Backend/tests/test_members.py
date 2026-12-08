"""A department head manages only their own department's members, and never sees question text."""
import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (DepartmentMembership, Permission, Role, RoleAssignment, RolePermission, User)
from app.services.authorization import has_permission
from app.users.models import UserAudit
from test_authentication import login_headers
from test_users import users  # noqa: F401  (fixture)

BASE = "/api/departments/hr/members"


@pytest.fixture
def head(users):  # noqa: F811
    client, engine, headers, deputy, password = users
    with Session(engine) as s:
        upload = Permission(id="upload", code="documents:upload")
        handle = Permission(id="handle", code="handoffs:handle")
        s.add_all([upload, handle, Role(id="delegate", name="Department Delegate", scope="department")])
        s.flush()
        s.add_all([RolePermission(role_id="delegate", permission_id=p) for p in ("read", "upload", "handle")])
        s.add(DepartmentMembership(user_id="outsider", department_id="hr"))
        s.add(RoleAssignment(user_id="outsider", role_id="manager-user", department_id="hr"))
        s.commit()
    return client, engine, login_headers(client, password, "outsider"), headers, password


def put(client, headers, user, kind, body, base=BASE):
    return client.put(f"{base}/{user}/{kind}", headers=headers, json=body)


def test_list_has_figures_and_no_question_text(head):
    client, _, headers, _, _ = head
    response = client.get(BASE, headers=headers)
    assert response.status_code == 200
    rows = {row["user_id"]: row for row in response.json()}
    assert rows["employee"]["can_delegate"] and rows["employee"]["can_stop"]
    assert not rows["outsider"]["can_stop"] and not rows["outsider"]["can_delegate"]
    assert set(rows["employee"]) == {"user_id", "name", "email", "membership_status", "account_status", "roles",
        "delegated", "can_delegate", "can_stop", "can_restore", "questions_month", "questions_today", "spent_micro_usd"}


def test_only_this_departments_head(head):
    client, _, headers, others, password = head
    for credential in (others["admin"], login_headers(client, password, "employee")):
        assert client.get(BASE, headers=credential).status_code == 403
        assert put(client, credential, "employee", "status", {"status": "inactive"}).status_code == 403
    assert client.get("/api/departments/finance/members", headers=headers).status_code == 403


def test_head_cannot_change_self_or_admin(head):
    client, engine, headers, _, _ = head
    with Session(engine) as s:
        s.add(DepartmentMembership(user_id="admin", department_id="hr"))
        s.commit()
    for user in ("outsider", "admin"):
        for kind, body in (("status", {"status": "inactive"}), ("delegation", {"delegated": True})):
            assert put(client, headers, user, kind, body).status_code == 403


def test_delegate_adds_documents_and_handles_but_cannot_approve(head):
    client, engine, headers, _, _ = head
    assert put(client, headers, "employee", "delegation", {"delegated": True}).json()["delegated"]
    with Session(engine) as s:
        assert has_permission(s, "employee", "documents:upload", "hr")
        assert has_permission(s, "employee", "handoffs:handle", "hr")
        assert not has_permission(s, "employee", "documents:update", "hr")
        assert not has_permission(s, "employee", "documents:upload", "finance")
    assert not put(client, headers, "employee", "delegation", {"delegated": False}).json()["delegated"]
    with Session(engine) as s:
        assert not has_permission(s, "employee", "documents:upload", "hr")


def test_stopping_the_last_membership_disables_the_account_and_can_be_undone(head):
    client, engine, headers, _, password = head
    mine = login_headers(client, password, "employee")
    put(client, headers, "employee", "delegation", {"delegated": True})
    mine = login_headers(client, password, "employee")
    row = put(client, headers, "employee", "status", {"status": "inactive"}).json()
    assert (row["membership_status"], row["account_status"], row["delegated"], row["can_restore"]) == (
        "inactive", "inactive", False, True)
    assert client.get("/auth/me", headers=mine).status_code == 401
    row = put(client, headers, "employee", "status", {"status": "active"}).json()
    assert (row["membership_status"], row["account_status"], row["delegated"]) == ("active", "active", False)
    with Session(engine) as s:
        actions = set(s.scalars(select(UserAudit.action).where(UserAudit.target_user_id == "employee")))
    assert {"member_stopped", "member_restored"} <= actions


def test_account_stays_active_while_another_department_remains(head):
    client, engine, headers, _, _ = head
    with Session(engine) as s:
        s.add(DepartmentMembership(user_id="employee", department_id="finance"))
        s.commit()
    row = put(client, headers, "employee", "status", {"status": "inactive"}).json()
    assert (row["membership_status"], row["account_status"]) == ("inactive", "active")


def test_head_cannot_undo_what_the_admin_did(head):
    client, engine, headers, others, _ = head
    put(client, headers, "employee", "status", {"status": "inactive"})
    assert client.patch("/admin/users/employee/status", headers=others["admin"], json={"status": "active"}).status_code == 200
    assert client.patch("/admin/users/employee/status", headers=others["admin"], json={"status": "inactive"}).status_code == 200
    response = put(client, headers, "employee", "status", {"status": "active"})
    assert (response.status_code, response.json()["detail"]) == (409, "restore_requires_admin")
    with Session(engine) as s:
        assert s.get(User, "employee").status == "inactive"


def test_head_adds_a_new_employee_who_must_choose_a_password(head):
    client, _, manager, others, _ = head
    body = {"name": "عضو جديد", "email": "joiner@example.invalid"}
    assert client.post(BASE, headers=others["employee"], json=body).status_code == 403
    added = client.post(BASE, headers=manager, json=body)
    assert added.status_code == 201
    assert added.json()["member"]["roles"] == ["Employee"]
    assert client.post(BASE, headers=manager, json=body).status_code == 409
    login = client.post("/auth/dev/login", json={"email": body["email"], "password": added.json()["temporary_password"]})
    mine = {"Authorization": "Bearer " + login.json()["access_token"]}
    assert client.get("/auth/me", headers=mine).json()["must_change_password"] is True
    assert client.get("/me/usage", headers=mine).json()["detail"] == "password_change_required"
