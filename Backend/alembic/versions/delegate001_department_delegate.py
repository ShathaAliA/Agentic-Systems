"""Department delegate: a member the head lets add documents and answer handoffs. Additive."""
import uuid

from alembic import op
import sqlalchemy as sa

revision = "delegate001"
down_revision = "handoff001_policy"
branch_labels = None
depends_on = None

NAME = "Department Delegate"
CODES = ("documents:read", "documents:upload", "handoffs:request", "handoffs:handle")


def upgrade():
    bind = op.get_bind()
    role = bind.execute(sa.text("SELECT id, scope FROM roles WHERE name=:name"), {"name": NAME}).first()
    if role is not None:
        raise RuntimeError("Delegate role name already in use; reconcile explicitly")
    role_id = str(uuid.uuid4())
    bind.execute(sa.text("INSERT INTO roles(id,name,scope,description) VALUES (:id,:name,'department',:description)"),
                 {"id": role_id, "name": NAME, "description": "Adds documents and answers employee requests"})
    for code in CODES:
        permission = bind.execute(sa.text("SELECT id FROM permissions WHERE code=:code"), {"code": code}).scalar()
        if permission is None:
            permission = str(uuid.uuid4())
            bind.execute(sa.text("INSERT INTO permissions(id,code) VALUES (:id,:code)"), {"id": permission, "code": code})
        bind.execute(sa.text("INSERT INTO role_permissions(id,role_id,permission_id) VALUES (:id,:role,:permission)"),
                     {"id": str(uuid.uuid4()), "role": role_id, "permission": permission})


def downgrade():
    bind = op.get_bind()
    role_id = bind.execute(sa.text("SELECT id FROM roles WHERE name=:name"), {"name": NAME}).scalar()
    if role_id is None:
        return
    if bind.execute(sa.text("SELECT 1 FROM role_assignments WHERE role_id=:id LIMIT 1"), {"id": role_id}).first():
        raise RuntimeError("Delegate role is still assigned")
    bind.execute(sa.text("DELETE FROM role_permissions WHERE role_id=:id"), {"id": role_id})
    bind.execute(sa.text("DELETE FROM roles WHERE id=:id"), {"id": role_id})
