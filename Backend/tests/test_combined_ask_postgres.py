"""One question to several departments: real C06 store and lifecycle, synthetic SQLite tenants, no provider."""
from contextlib import contextmanager
from unittest.mock import Mock
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.conversation_store.authorization import ConversationResultStoreFactory
from app.conversation_store.conversations import ConversationService
from app.documents import provider_accounting as billing, router
from app.documents.models import (Base as TenantBase, Document, DocumentAudience, DocumentChunk, DocumentVersion)
from app.documents.source_provider import DocumentSourceAuthorizerProvider
from app.models import Department
from app.usage.processor import ProviderReceipt
from c06_store_fixtures import DEPARTMENT
from test_c06_conversations_postgres import context
from test_c06_lifecycle_postgres import count, debit
from test_c06_result_store_postgres import engines, store, pytestmark
from test_usage import usage

SECOND = "33333333-3333-4333-8333-333333333333"
ANSWER = "PRIVATE_COMBINED_ANSWER"
EVIDENCE = {DEPARTMENT: "synthetic evidence of the first department", SECOND: "synthetic evidence of the second one"}


def tenant(department, published):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    TenantBase.metadata.create_all(engine)
    with Session(engine) as s, s.begin():
        s.add(Document(id=1, filename="synthetic.pdf", file_path="unused", department_id=department,
                       version=1, status="approved"))
        s.add(DocumentVersion(id=1, document_id=1, version_number=1, status="approved"))
        s.add(DocumentChunk(id=1, document_id=1, version_number=1, content=EVIDENCE[department], page_number=1))
        if published:
            s.add(DocumentAudience(document_id=1, department_id=None, role_id=None, created_by="admin"))
    return engine


@pytest.fixture
def combined(context, monkeypatch):
    service, central, client, headers, runtime = context
    with Session(central) as s:
        s.add(Department(id=SECOND, name="Second Synthetic Department"))
        s.commit()
    tenants = {DEPARTMENT: tenant(DEPARTMENT, True), SECOND: tenant(SECOND, True)}
    opened = []

    @contextmanager
    def open_tenant(user_id, department_id, permission=None, permission_code=None):
        assert department_id in tenants
        opened.append(department_id)
        with Session(tenants[department_id]) as session:
            yield session

    def retrieve(db, query, department_id, **_):
        if db.scalar(select(DocumentAudience)) is None:
            return []
        return [{"document_id": 1, "document_name": "synthetic.pdf", "chunk_id": 1, "version_number": 1,
                 "page_number": 1, "content": EVIDENCE[department_id], "distance": 0.1}]

    monkeypatch.setattr(router, "_open_department_session", open_tenant)
    monkeypatch.setattr(router.rag_service, "retrieve_relevant_chunks", retrieve)
    monkeypatch.setattr(billing.Settings, "from_environment", classmethod(lambda cls: cls("fake", "v1", 1000, 1000)))
    generate = Mock(return_value=(ANSWER, ProviderReceipt("receipt-" + uuid4().hex, 1, 10, 5)))
    monkeypatch.setattr(billing, "generate", generate)
    provider = DocumentSourceAuthorizerProvider(central, open_tenant)
    factory = ConversationResultStoreFactory(lambda user: store(runtime, user=user), central, provider)
    client.app.state.document_result_store_factory = factory
    client.app.state.conversation_store_factory = factory.metadata_factory
    client.app.state.source_authorizer_provider = provider
    try:
        yield service, central, client, headers, tenants, generate, factory
    finally:
        for engine in tenants.values():
            engine.dispose()


def conversation(service, departments=(DEPARTMENT, SECOND), mode="orchestrator"):
    return service.create(mode, list(departments), "many-" + uuid4().hex)["conversation_id"]


def ask(client, headers, identity, key=None, **extra):
    return client.post("/api/documents/ask-many", headers=headers["employee"], json={
        "question": "ما مدة حفظ السجلات؟", "conversation_id": identity, "request_key": key or "q-" + uuid4().hex,
        **extra})


def history(factory, central, identity):
    return ConversationService(factory.metadata_for("employee"), central).messages(identity)["items"]


def test_sources_from_both_departments_one_call_one_charge(combined):
    service, central, client, headers, _, generate, factory = combined
    identity, key = conversation(service), "q-" + uuid4().hex
    response = ask(client, headers, identity, key)
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["status"] == "answered" and body["unanswered_departments"] == []
    assert {s["department_id"] for s in body["sources"]} == {DEPARTMENT, SECOND}
    assert ask(client, headers, identity, key).json() == body
    assert generate.call_count == 1 and debit(central) == -1
    assert all(text in generate.call_args.args[2] for text in EVIDENCE.values())
    assert history(factory, central, identity)[0]["content_status"] == "available"


def test_partial_names_only_the_department_with_nothing_readable(combined):
    service, central, client, headers, tenants, generate, factory = combined
    with Session(tenants[SECOND]) as s, s.begin():
        s.delete(s.scalar(select(DocumentAudience)))
    identity = conversation(service)
    body = ask(client, headers, identity).json()
    assert body["status"] == "partial" and body["unanswered_departments"] == [SECOND]
    assert body["handoff_available"] and {s["department_id"] for s in body["sources"]} == {DEPARTMENT}
    assert EVIDENCE[SECOND] not in generate.call_args.args[2]
    assert history(factory, central, identity)[0]["content_status"] == "available"


def test_nothing_readable_calls_no_model(combined):
    service, central, client, headers, tenants, generate, _ = combined
    for engine in tenants.values():
        with Session(engine) as s, s.begin():
            s.delete(s.scalar(select(DocumentAudience)))
    body = ask(client, headers, conversation(service)).json()
    assert body["status"] == "no_answer" and sorted(body["unanswered_departments"]) == sorted([DEPARTMENT, SECOND])
    assert generate.call_count == 0


def test_losing_one_source_masks_the_whole_stored_answer(combined):
    service, central, client, headers, tenants, _, factory = combined
    identity, key = conversation(service), "q-" + uuid4().hex
    assert ask(client, headers, identity, key).status_code == 200
    with Session(tenants[SECOND]) as s, s.begin():
        s.get(Document, 1).status = "archived"
    assert ask(client, headers, identity, key).status_code == 403
    item = history(factory, central, identity)[0]
    assert item["content_status"] == "access_revoked" and item["response"] is None


def test_losing_one_department_refuses_the_whole_question(combined):
    service, central, client, headers, _, generate, _ = combined
    identity = conversation(service)
    with Session(central) as s:
        s.get(Department, SECOND).status = "failed"
        s.commit()
    assert ask(client, headers, identity).status_code == 403
    assert generate.call_count == 0 and debit(central) == 0


def test_scope_comes_from_the_conversation_and_modes_do_not_mix(combined):
    service, central, client, headers, _, generate, _ = combined
    identity = conversation(service)
    assert ask(client, headers, identity, department_ids=[SECOND]).status_code == 422
    single = conversation(service, (DEPARTMENT,), "department")
    assert ask(client, headers, single).status_code == 403
    assert client.post("/api/documents/ask", headers=headers["employee"], json={
        "question": "سؤال", "department_id": DEPARTMENT, "conversation_id": identity,
        "request_key": "q-" + uuid4().hex}).status_code == 403
    assert generate.call_count == 0 and debit(central) == 0


def test_a_failing_department_refunds_and_leaks_nothing(combined, monkeypatch):
    service, central, client, headers, _, generate, _ = combined
    identity = conversation(service)

    def broken(*_, **__):
        raise RuntimeError("PRIVATE_TENANT_ERROR host=db.internal")
    monkeypatch.setattr(router.rag_service, "retrieve_relevant_chunks", broken)
    response = ask(client, headers, identity)
    assert response.status_code == 503 and "PRIVATE_TENANT_ERROR" not in response.text
    assert generate.call_count == 0 and debit(central) == 0
    assert count(service, "c06_turns", identity) == 0


def test_only_a_departmental_context_asks_for_headed_parts():
    from app.documents import guardrails

    rule = guardrails.BY_DEPARTMENT_RULE
    plain = guardrails.build_prompt("q", "[x]\ntext").messages[0]["content"]
    grouped = guardrails.build_prompt("q", guardrails.ByDepartment("[x]\ntext")).messages[0]["content"]
    assert rule not in plain and rule in grouped
