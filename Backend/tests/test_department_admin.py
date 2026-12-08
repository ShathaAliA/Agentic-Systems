"""Rename, disable and re-head a department."""
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Department, Role, RoleAssignment
from app.services.authorization import may_ask
from test_users import users  # noqa: F401


def test_rename_disable_and_change_head(users):  # noqa: F811
    client, engine, headers, _, _ = users
    admin = headers["admin"]
    made = client.post("/admin/departments", headers=admin, json={"name": "قسم تجريبي", "head_user_id": "outsider"})
    assert made.status_code == 202
    dept = made.json()["id"]
    base = f"/admin/departments/{dept}"

    assert client.patch(base, headers=admin, json={"name": "اسم جديد"}).json()["name"] == "اسم جديد"
    assert client.patch(base, headers=admin, json={"name": "HR"}).status_code == 409
    assert client.patch(base, headers=headers["employee"], json={"name": "x"}).status_code == 403
    assert client.put(base + "/enabled", headers=admin, json={"enabled": False}).status_code == 409  # not ready yet
    with Session(engine) as s:
        s.get(Department, dept).status = "active"
        s.commit()
    assert client.put(base + "/enabled", headers=admin, json={"enabled": False}).json()["status"] == "disabled"
    with Session(engine) as s:
        assert not may_ask(s, "outsider", dept)
    assert client.put(base + "/enabled", headers=admin, json={"enabled": True}).json()["status"] == "active"

    assert client.put(base + "/head", headers=admin, json={"head_user_id": "employee"}).status_code == 200
    assert client.get("/auth/me", headers=headers["employee"]).status_code == 401  # signed out to pick up the role
    with Session(engine) as s:
        held = s.execute(select(RoleAssignment.user_id, Role.name).join(Role, Role.id == RoleAssignment.role_id)
                         .where(RoleAssignment.department_id == dept)).all()
    assert sorted(map(tuple, held)) == [("employee", "Department Manager"), ("outsider", "Employee")]
