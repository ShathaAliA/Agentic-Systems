from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.security import OAuth2PasswordRequestForm
from pydantic import BaseModel, ConfigDict, Field, SecretStr
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.dependencies import get_auth_context, get_central_session, require_development_auth
from app.auth import temporary
from app.auth.models import DevelopmentCredential
from app.auth.passwords import verify_password
from app.auth.service import login
from app.models import Department, DepartmentMembership, Role, RoleAssignment, User

router = APIRouter(prefix="/auth", tags=["authentication"])


class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: str = Field(min_length=3, max_length=255)
    password: SecretStr = Field(min_length=1, max_length=128)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    authentication_provider: str = "development_password"
    production_ready: bool = False


class RoleProfile(BaseModel):
    name: str
    scope: str
    department_id: str | None


class UserProfile(BaseModel):
    id: str
    name: str
    email: str
    status: str
    roles: list[RoleProfile]
    must_change_password: bool = False
    authentication_provider: str = "development_password"
    production_ready: bool = False


@router.post("/dev/login", response_model=TokenResponse)
def development_login(body: LoginRequest, request: Request,
                      settings=Depends(require_development_auth),
                      session: Session = Depends(get_central_session)):
    token = login(session, settings, body.email, body.password.get_secret_value(),
                  request.client.host if request.client else "unknown")
    return TokenResponse(access_token=token, expires_in=settings.session_seconds)


@router.post("/dev/token", response_model=TokenResponse,
             summary="Development-only Swagger sign-in")
def development_swagger_token(
    request: Request,
    form: OAuth2PasswordRequestForm = Depends(),
    settings=Depends(require_development_auth),
    session: Session = Depends(get_central_session),
):
    """Form adapter only: shares JSON login's limiter, identity and session logic."""
    if not 3 <= len(form.username) <= 255 or not 1 <= len(form.password) <= 128:
        raise HTTPException(422, "Invalid request data")
    body = LoginRequest(email=form.username, password=form.password)
    return development_login(body, request, settings, session)


@router.get("/me", response_model=UserProfile)
def me(context=Depends(get_auth_context), session: Session = Depends(get_central_session)):
    user = context.user
    rows = session.execute(
        select(Role.name, Role.scope, RoleAssignment.department_id)
        .join(RoleAssignment, RoleAssignment.role_id == Role.id)
        .where(RoleAssignment.user_id == user.id)
    ).all()
    active_departments = set(session.scalars(
        select(DepartmentMembership.department_id)
        .join(Department, Department.id == DepartmentMembership.department_id)
        .where(DepartmentMembership.user_id == user.id, DepartmentMembership.status == "active",
               Department.status == "active", Department.archived_at.is_(None))
    ))
    roles = [RoleProfile(name=name, scope=scope, department_id=department_id)
             for name, scope, department_id in rows
             if (scope == "global" and department_id is None)
             or (scope == "department" and department_id in active_departments)]
    return UserProfile(id=user.id, name=user.name, email=user.email, status=user.status, roles=roles,
                       must_change_password=context.must_change_password)


class NewPassword(BaseModel):
    model_config = ConfigDict(extra="forbid")
    new_password: SecretStr = Field(min_length=12, max_length=128)


@router.post("/password", status_code=204)
def choose_password(body: NewPassword, context=Depends(get_auth_context),
                    session: Session = Depends(get_central_session)):
    """Replace a temporary password. Every session ends, including this one: sign in with the new password."""
    password = body.new_password.get_secret_value()
    if password != password.strip():
        raise HTTPException(422, "password_has_outer_spaces")  # the sign-in page trims what is typed
    credential = session.get(DevelopmentCredential, context.user.id)
    if verify_password(credential.password_hash, password):
        raise HTTPException(409, "password_unchanged")
    if not temporary.choose(session, context.user.id, password):
        raise HTTPException(409, "no_temporary_password")
    session.commit()
    return Response(status_code=204)


@router.post("/logout", status_code=204)
def logout(context=Depends(get_auth_context), session: Session = Depends(get_central_session)):
    context.session_record.revoked_at = datetime.now(timezone.utc)
    session.commit()
    return Response(status_code=204)
