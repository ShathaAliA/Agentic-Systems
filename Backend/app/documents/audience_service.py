"""Document audience filtering — applied BEFORE retrieval, re-checked AFTER."""
from sqlalchemy.orm import Session
from sqlalchemy import select, or_

from app.documents.models import Document, DocumentAudience


def user_can_access_document(
    db: Session,
    document_id: int,
    user_department_ids: list[str],
    user_role_ids: list[str],
) -> bool:
    """
    Audience rules (department AND role):
      - No rows → denied; publication must select an explicit audience.
      - (dept_id, role_id): both must match.
      - (dept_id, NULL): user in dept, any role.
      - (NULL, role_id): any dept, user has role.
      - (NULL, NULL): visible to everyone who may ask the department (members and other departments).
    """
    if not user_department_ids:
        return False

    audiences = db.execute(
        select(DocumentAudience).where(DocumentAudience.document_id == document_id)
    ).scalars().all()

    if not audiences:
        return False  # Missing publication policy never grants access.

    for a in audiences:
        if a.department_id is None and a.role_id is None:
            return True
        dept_match = (a.department_id is None) or (a.department_id in user_department_ids)
        role_match = (a.role_id is None) or (a.role_id in user_role_ids)
        if dept_match and role_match:
            return True
    return False


def filter_visible_documents(
    db: Session,
    documents: list[Document],
    user_department_ids: list[str],
    user_role_ids: list[str],
) -> list[Document]:
    return [
        d for d in documents
        if user_can_access_document(db, d.id, user_department_ids, user_role_ids)
    ]


def get_user_context(db_central, user_id: str, department_id: str | None = None) -> tuple[list[str], list[str]]:
    """Return (department_ids, role_ids) for the user from the CENTRAL database."""
    from app.models import DepartmentMembership, RoleAssignment, Role
    from sqlalchemy import or_, and_
    from app.services.authorization import has_permission

    if department_id is not None:
        if not has_permission(db_central, user_id, "documents:read", department_id):
            # Asking another department: the person is judged by who they are in their own departments, so only
            # documents published company-wide or to their role there (or to their own department) can match.
            from app.services.authorization import home_departments, may_ask
            if not may_ask(db_central, user_id, department_id):
                return [], []
            homes = home_departments(db_central, user_id)
            roles = db_central.scalars(select(RoleAssignment.role_id).join(Role).where(
                RoleAssignment.user_id == user_id,
                or_(and_(Role.scope == "global", RoleAssignment.department_id.is_(None)),
                    and_(Role.scope == "department", RoleAssignment.department_id.in_(homes))))).all()
            return list(homes), list(dict.fromkeys(roles))
        roles = db_central.scalars(select(RoleAssignment.role_id).join(Role).where(
            RoleAssignment.user_id == user_id,
            or_(and_(Role.scope == "global", RoleAssignment.department_id.is_(None)),
                and_(Role.scope == "department", RoleAssignment.department_id == department_id,
                    select(DepartmentMembership.id).where(
                        DepartmentMembership.user_id == user_id,
                        DepartmentMembership.department_id == department_id,
                        DepartmentMembership.status == "active").exists())))).all()
        return [department_id], list(roles)

    depts = db_central.execute(
        select(DepartmentMembership.department_id).where(
            DepartmentMembership.user_id == user_id,
            DepartmentMembership.status == "active",
        )
    ).scalars().all()

    roles = db_central.execute(
        select(RoleAssignment.role_id).where(
            RoleAssignment.user_id == user_id
        )
    ).scalars().all()

    return list(depts), list(roles)


def audience_predicate(department_ids, role_ids):
    """Correlated EXISTS applied in SQL before vector ordering/LIMIT.

    Inputs must come from fresh Central authorization, never request role headers.
    The owning tenant gate remains mandatory; this is not cross-tenant routing.
    """
    return select(DocumentAudience.id).where(
        DocumentAudience.document_id == Document.id,
        or_(DocumentAudience.department_id.is_(None),
            DocumentAudience.department_id.in_(department_ids)),
        or_(DocumentAudience.role_id.is_(None),
            DocumentAudience.role_id.in_(role_ids)),
    ).exists() if department_ids else False
