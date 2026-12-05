"""Department insights for its head and deputy: aggregate numbers only, never who asked what.

The caller must handle the department's handoffs right now (read afresh from Central); the result store then
computes the summary in one SECURITY DEFINER function that refuses any department not in that staff context."""
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select, text

from app.auth.dependencies import get_central_session
from app.handoffs.access import staff_departments
from app.handoffs.routes import handoff_service
from app.models import DepartmentMembership, User
from app.usage.service import UsageError

router = APIRouter(prefix="/api/insights", tags=["department insights"])


@router.get("/departments/{department_id}")
def department_insights(department_id: str, days: int = Query(30, ge=1, le=365),
                        service=Depends(handoff_service), session=Depends(get_central_session)):
    staff = staff_departments(session, service.user_id)
    if department_id not in staff:
        raise HTTPException(403, "Permission denied")
    members = session.scalar(
        select(func.count()).select_from(DepartmentMembership)
        .join(User, User.id == DepartmentMembership.user_id)
        .where(DepartmentMembership.department_id == department_id,
               DepartmentMembership.status == "active", User.status == "active"))
    since = datetime.now(timezone.utc) - timedelta(days=days)
    try:
        with service.store.connection(staff_departments=staff) as c:
            summary = c.execute(text("SELECT public.c06_department_insights(:dept, :since)"),
                                {"dept": department_id, "since": since}).scalar_one()
    except UsageError as e:
        raise HTTPException(e.status, e.code) from None
    return {"department_id": department_id, "days": days, "members": members or 0, **summary}
