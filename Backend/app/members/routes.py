from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth.dependencies import get_central_session, get_current_user
from app.members import service
from app.models import User
from app.users.routes import StrictBody, write

router = APIRouter(prefix="/api/departments/{department_id}/members", tags=["department members"])


class MemberView(BaseModel):
    user_id: str
    name: str
    email: str
    membership_status: str
    account_status: str
    roles: list[str]
    delegated: bool
    can_delegate: bool
    can_stop: bool
    can_restore: bool
    questions_month: int | None
    questions_today: int | None
    spent_micro_usd: int | None


class DelegationBody(StrictBody):
    delegated: bool


class StateBody(StrictBody):
    status: Literal["active", "inactive"]


@router.get("", response_model=list[MemberView])
def members(department_id: str, actor: User = Depends(get_current_user), session: Session = Depends(get_central_session)):
    return write(session, lambda: service.members(session, actor.id, department_id))


class NewMember(StrictBody):
    name: str = Field(min_length=1, max_length=150)
    email: str = Field(min_length=3, max_length=255)


class AddedMember(BaseModel):
    member: MemberView
    temporary_password: str


@router.post("", response_model=AddedMember, status_code=201)
def add(department_id: str, body: NewMember, actor: User = Depends(get_current_user),
        session: Session = Depends(get_central_session)):
    return write(session, lambda: service.add_member(session, actor.id, department_id, body.name, body.email))


@router.put("/{user_id}/delegation", response_model=MemberView)
def delegation(department_id: str, user_id: str, body: DelegationBody, actor: User = Depends(get_current_user),
               session: Session = Depends(get_central_session)):
    return write(session, lambda: service.set_delegation(session, actor.id, user_id, department_id, body.delegated))


@router.put("/{user_id}/status", response_model=MemberView)
def status(department_id: str, user_id: str, body: StateBody, actor: User = Depends(get_current_user),
           session: Session = Depends(get_central_session)):
    change = service.restore if body.status == "active" else service.stop
    return write(session, lambda: change(session, actor.id, user_id, department_id))
