"""Rejecting a pending document on a real tenant database and its restricted runtime role."""
import pymupdf
import pytest

from test_joint_ask_pgvector_postgres import DEPT, real  # noqa: F401  (fixture)
from document_test_infrastructure import fresh_db  # noqa: F401
from joint_real_infrastructure import c06_store_database  # noqa: F401
from test_authentication_postgres import isolated_postgres  # noqa: F401
from test_usage import usage  # noqa: F401

pytestmark = pytest.mark.integration


def upload(real):
    pdf = pymupdf.open()
    pdf.new_page().insert_text((50, 70), "SYNTHETIC POLICY: Annual leave is 30 days.")
    data = pdf.tobytes()
    pdf.close()
    reply = real["client"].post("/api/documents/upload", headers=real["headers"]["admin"], data={"department_id": DEPT},
                                files={"file": ("synthetic.pdf", data, "application/pdf")})
    assert reply.status_code == 200, reply.text
    return reply.json()["document_id"]


def test_rejection_keeps_the_reason_and_blocks_approval_until_corrected(real):
    client, admin = real["client"], real["headers"]["admin"]
    identity = upload(real)
    url = f"/api/documents/{identity}"
    query = f"?department_id={DEPT}"
    body = {"expected_version": 1, "reason": "النسخة قديمة"}

    assert client.post(url + "/reject" + query, headers=real["headers"]["employee"], json=body).status_code == 403
    assert client.get("/api/documents/rejected" + query, headers=real["headers"]["employee"]).status_code == 403
    assert client.post(url + "/reject" + query, headers=admin, json={**body, "reason": "   "}).status_code == 422
    assert client.post(url + "/reject" + query, headers=admin, json=body).status_code == 200

    listed = client.get("/api/documents/rejected" + query, headers=admin).json()["documents"]
    assert [(d["id"], d["rejection_reason"]) for d in listed] == [(identity, "النسخة قديمة")]
    assert client.get(url + "/review" + query, headers=admin).json()["rejection_reason"] == "النسخة قديمة"
    assert client.get("/api/documents/pending" + query, headers=admin).json()["documents"] == []
    approve = {"expected_version": 1, "audiences": [{"department_id": None, "role_id": None}]}
    assert client.post(url + "/approve" + query, headers=admin, json=approve).status_code == 409
    assert client.post(url + "/reject" + query, headers=admin, json=body).status_code == 409

    revised = client.post(url + "/revise" + query, headers=admin, json={"expected_version": 1, "text": "نص مصحح"})
    assert revised.status_code == 200, revised.text
    assert client.get("/api/documents/rejected" + query, headers=admin).json()["documents"] == []
    assert client.get(url + "/review" + query, headers=admin).json()["rejection_reason"] is None
    assert client.post(url + "/approve" + query, headers=admin, json={**approve, "expected_version": 2}).status_code == 200
