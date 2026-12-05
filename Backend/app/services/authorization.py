from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    User,
    Department,
    DepartmentMembership,
    Role,
    Permission,
    RolePermission,
    RoleAssignment,
)


def has_permission(
    session: Session,
    user_id: str,
    permission_code: str,
    department_id: str,
) -> bool:
    """
    Check whether a user has a permission
    within a specified department.

    Global Admin roles can apply across departments.
    Department roles require active membership.
    """

    # 1. Verify user is active
    user = session.get(User, user_id)

    if user is None or user.status != "active":
        return False

    # 2. Verify department is active
    department = session.get(Department, department_id)

    if department is None or department.archived_at is not None or department.status != "active":
        return False

    # 3. Check global permissions
    global_permission = session.scalar(
        select(Permission.id)
        .join(
            RolePermission,
            RolePermission.permission_id == Permission.id,
        )
        .join(
            Role,
            Role.id == RolePermission.role_id,
        )
        .join(
            RoleAssignment,
            RoleAssignment.role_id == Role.id,
        )
        .where(
            RoleAssignment.user_id == user_id,
            Role.scope == "global",
            RoleAssignment.department_id.is_(None),
            Permission.code == permission_code,
        )
        .limit(1)
    )

    if global_permission is not None:
        return True

    # 4. Verify membership in the target department
    membership = session.scalar(
        select(DepartmentMembership.id)
        .where(
            DepartmentMembership.user_id == user_id,
            DepartmentMembership.department_id == department_id,
            DepartmentMembership.status == "active",
        )
        .limit(1)
    )

    if membership is None:
        return False

    # 5. Check department-scoped permission
    department_permission = session.scalar(
        select(Permission.id)
        .join(
            RolePermission,
            RolePermission.permission_id == Permission.id,
        )
        .join(
            Role,
            Role.id == RolePermission.role_id,
        )
        .join(
            RoleAssignment,
            RoleAssignment.role_id == Role.id,
        )
        .where(
            RoleAssignment.user_id == user_id,
            RoleAssignment.department_id == department_id,
            Role.scope == "department",
            Permission.code == permission_code,
        )
        .limit(1)
    )

    return department_permission is not None


# Not a stored permission code: "may this person put a question to this department?" Asking is open to anyone
# who reads documents somewhere in the company; what they get back is decided per document by its publication
# audience (audience_service), so a department's text reaches only the people it was published to.
ASK = "documents:ask"


def home_departments(session: Session, user_id: str) -> list[str]:
    """Active departments where the user is an active member and may read documents."""
    member_of = session.scalars(select(DepartmentMembership.department_id).where(
        DepartmentMembership.user_id == user_id, DepartmentMembership.status == "active")).all()
    return [d for d in member_of if has_permission(session, user_id, "documents:read", d)]


def may_ask(session: Session, user_id: str, department_id: str) -> bool:
    """True when the user may ask the department: a reader there, or a reader in a department of their own while
    the target department is active. Fresh Central reads on every call; nothing is cached."""
    if has_permission(session, user_id, "documents:read", department_id):
        return True
    department = session.get(Department, department_id)
    if department is None or department.archived_at is not None or department.status != "active":
        return False
    return bool(home_departments(session, user_id))


def allowed(session: Session, user_id: str, permission_code: str, department_id: str) -> bool:
    """has_permission, with ASK answered by may_ask."""
    if permission_code == ASK:
        return may_ask(session, user_id, department_id)
    return has_permission(session, user_id, permission_code, department_id)
