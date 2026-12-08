"""Documents' implementation of Core's SourceAuthorizerProvider (Gate 4.2 contract).

Scope comes from Core's immutable conversation metadata, never from a request. No cross-tenant
broker: a conversation spanning several departments verifies each one separately.
"""
from app.documents.source_authorization import CombinedSourceAuthorizer, DocumentSourceAuthorizer
from app.usage.service import UsageError


class DocumentSourceAuthorizerProvider:
    def __init__(self, central_engine, tenant_session):
        """tenant_session: authorized_department_session or an equivalent checked factory."""
        self.central_engine, self.tenant_session = central_engine, tenant_session

    def authorizer_for(self, user_id, conversation_id, department_ids):
        if not department_ids:
            raise UsageError(503, "source_authorizer_unavailable")
        if len(department_ids) > 1:
            return CombinedSourceAuthorizer(self.central_engine, self.tenant_session, user_id=user_id,
                                            department_ids=department_ids, conversation_id=conversation_id)
        return DocumentSourceAuthorizer(self.central_engine, self.tenant_session, user_id=user_id,
                                        department_id=department_ids[0], conversation_id=conversation_id)
