"""What a department head may do with the members of their own department.

Every write re-reads Central under the user-administration lock. A head never reads question text here:
the figures are counts and cost only."""
from sqlalchemy import select, text

from app.departments.service import DepartmentError
from app.models import DepartmentMembership, Role, RoleAssignment, User
from app.usage.service import personal_summary
from app.users.models import UserAudit
from app.users.service import audit, department, join_as_employee, register_account, revoke_sessions, target

HEAD = "Department Manager"
DEPUTY = "Deputy Department Manager"
DELEGATE = "Department Delegate"


def _department_roles(session, user_id, department_id):
    return set(session.scalars(select(Role.name).join(RoleAssignment, RoleAssignment.role_id == Role.id).where(
        RoleAssignment.user_id == user_id, RoleAssignment.department_id == department_id,
        Role.scope == "department")))


def _has_global_role(session, user_id):
    return session.scalar(select(RoleAssignment.id).where(
        RoleAssignment.user_id == user_id, RoleAssignment.department_id.is_(None)).limit(1)) is not None


def _membership(session, user_id, department_id):
    return session.scalar(select(DepartmentMembership).where(
        DepartmentMembership.user_id == user_id, DepartmentMembership.department_id == department_id)
        .execution_options(populate_existing=True))


def require_head(session, actor, department_id):
    user = session.scalar(select(User).where(User.id == actor).execution_options(populate_existing=True))
    membership = _membership(session, actor, department_id)
    if (user is None or user.status != "active" or membership is None or membership.status != "active"
            or HEAD not in _department_roles(session, actor, department_id)):
        raise DepartmentError(403, "member_administration_denied")
    department(session, department_id)


def _manageable(session, actor, user_id, department_id):
    """Lock, check the head, and return the member the head may change."""
    if session.get_bind().dialect.name == "postgresql":
        session.execute(text("SELECT pg_advisory_xact_lock(hashtextextended('user-administration',0))"))
    require_head(session, actor, department_id)
    membership = _membership(session, user_id, department_id)
    if membership is None:
        raise DepartmentError(404, "membership_not_found")
    if actor == user_id or _has_global_role(session, user_id) or HEAD in _department_roles(session, user_id, department_id):
        raise DepartmentError(403, "member_protected")
    return target(session, user_id), membership


def _stopped_by_head(session, user_id, department_id):
    """The head's own stop record, only while nobody has changed the person since; else None."""
    events = session.scalars(select(UserAudit).where(UserAudit.target_user_id == user_id, UserAudit.action.in_(
        ("member_stopped", "member_restored", "membership_changed", "user_status_changed")))
        .order_by(UserAudit.created_at.desc(), UserAudit.id.desc()))
    for event in events:
        if event.action == "user_status_changed":
            return None
        if (event.after or {}).get("department_id") == department_id:
            return event if event.action == "member_stopped" else None
    return None


def view(session, department_id, user, membership, actor):
    roles = _department_roles(session, user.id, department_id)
    protected = actor == user.id or _has_global_role(session, user.id) or HEAD in roles
    usage = personal_summary(session, user.id)
    return {
        "user_id": user.id, "name": user.name, "email": user.email,
        "membership_status": membership.status, "account_status": user.status,
        "roles": sorted(roles), "delegated": DELEGATE in roles,
        "can_delegate": not protected and DEPUTY not in roles and membership.status == "active" and user.status == "active",
        "can_stop": not protected and membership.status == "active",
        "can_restore": not protected and membership.status != "active"
                       and _stopped_by_head(session, user.id, department_id) is not None,
        "questions_month": usage.get("monthly_used_or_held"), "questions_today": usage.get("daily_used_or_held"),
        "spent_micro_usd": usage.get("spent_micro_usd"),
    }


def members(session, actor, department_id):
    require_head(session, actor, department_id)
    rows = session.execute(select(User, DepartmentMembership)
        .join(DepartmentMembership, DepartmentMembership.user_id == User.id)
        .where(DepartmentMembership.department_id == department_id)
        .order_by(User.name, User.id)).all()
    return [view(session, department_id, user, membership, actor) for user, membership in rows]


def add_member(session, actor, department_id, name, email):
    """A brand-new account as an employee of the head's own department. An email that already has an account is
    refused: only an administrator may bring an existing person into a department."""
    if session.get_bind().dialect.name == "postgresql":
        session.execute(text("SELECT pg_advisory_xact_lock(hashtextextended('user-administration',0))"))
    require_head(session, actor, department_id)
    user, password = register_account(session, actor, name, email)
    join_as_employee(session, actor, user.id, department_id)
    session.flush()
    return {"member": view(session, department_id, user, _membership(session, user.id, department_id), actor),
            "temporary_password": password}


def set_delegation(session, actor, user_id, department_id, delegated):
    user, membership = _manageable(session, actor, user_id, department_id)
    role = session.scalar(select(Role).where(Role.name == DELEGATE, Role.scope == "department"))
    if role is None:
        raise DepartmentError(409, "delegate_role_not_installed")
    row = session.scalar(select(RoleAssignment).where(RoleAssignment.user_id == user_id,
        RoleAssignment.role_id == role.id, RoleAssignment.department_id == department_id))
    if delegated and row is None:
        if membership.status != "active" or user.status != "active":
            raise DepartmentError(409, "active_membership_required")
        if DEPUTY in _department_roles(session, user_id, department_id):
            raise DepartmentError(409, "deputy_already_has_access")
        session.add(RoleAssignment(user_id=user_id, role_id=role.id, department_id=department_id))
        revoke_sessions(session, user_id)
        audit(session, actor, user_id, "role_assigned", after={"role_id": role.id, "department_id": department_id})
    elif not delegated and row is not None:
        session.delete(row)
        revoke_sessions(session, user_id)
        audit(session, actor, user_id, "role_revoked", before={"role_id": role.id, "department_id": department_id})
    session.flush()
    return view(session, department_id, user, membership, actor)


def stop(session, actor, user_id, department_id):
    user, membership = _manageable(session, actor, user_id, department_id)
    if membership.status != "active":
        return view(session, department_id, user, membership, actor)
    for row in session.scalars(select(RoleAssignment).join(Role, Role.id == RoleAssignment.role_id).where(
            RoleAssignment.user_id == user_id, RoleAssignment.department_id == department_id, Role.name == DELEGATE)).all():
        session.delete(row)  # a returning member is delegated again only on purpose
    membership.status = "inactive"
    session.flush()
    # The account is shared by every department: disable it only when this was the person's last one.
    disable = user.status == "active" and session.scalar(
        select(DepartmentMembership.id).where(DepartmentMembership.user_id == user_id,
                                              DepartmentMembership.status == "active").limit(1)) is None
    if disable:
        user.status = "inactive"
    revoke_sessions(session, user_id)
    audit(session, actor, user_id, "member_stopped", {"status": "active"},
          {"department_id": department_id, "status": "inactive", "account_disabled": disable})
    return view(session, department_id, user, membership, actor)


def restore(session, actor, user_id, department_id):
    user, membership = _manageable(session, actor, user_id, department_id)
    if membership.status == "active":
        return view(session, department_id, user, membership, actor)
    stopped = _stopped_by_head(session, user_id, department_id)
    if stopped is None:
        raise DepartmentError(409, "restore_requires_admin")
    if user.status != "active":
        if not stopped.after.get("account_disabled"):
            raise DepartmentError(409, "restore_requires_admin")
        user.status = "active"
    membership.status = "active"
    revoke_sessions(session, user_id)
    audit(session, actor, user_id, "member_restored", {"status": "inactive"},
          {"department_id": department_id, "status": "active"})
    return view(session, department_id, user, membership, actor)
