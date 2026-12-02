"""Seed sample content and check each persona's permissions through the real HTTP API. Prints no secrets."""
import io
import json
import urllib.error
import urllib.request
import uuid

from sandbox import API, read, say

DOCUMENTS = {
    "hr": ("سياسة الإجازات.docx", [
        "سياسة الإجازات في قسم الموارد البشرية.",
        "يستحق الموظف ثلاثين يوما من الإجازة السنوية بعد خمس سنوات خدمة متصلة.",
        "إجازة الزواج خمسة أيام مدفوعة الأجر وتقدم قبل أسبوعين من موعدها.",
        "الإجازة المرضية تحتاج تقريرا طبيا معتمدا يرفع خلال ثلاثة أيام.",
    ]),
    "finance": ("دليل مصروفات السفر.docx", [
        "دليل مصروفات السفر في قسم المالية.",
        "الحد الأعلى لمصروف السفر اليومي داخل المملكة أربعمئة وخمسون ريالا.",
        "تعويض المصروفات يصرف مع راتب الشهر التالي بعد اعتماد الفواتير.",
    ]),
}


class Client:
    def __init__(self):
        self.token = None

    def call(self, method, path, body=None, *, form=None):
        headers, data = {}, None
        if form is not None:
            boundary = uuid.uuid4().hex
            parts = []
            for name, value in form.items():
                if isinstance(value, tuple):
                    filename, content = value
                    head = (f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"; filename="{filename}"\r\n'
                            "Content-Type: application/octet-stream\r\n\r\n")
                    parts.append(head.encode() + content + b"\r\n")
                else:
                    parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'.encode())
            data = b"".join(parts) + f"--{boundary}--\r\n".encode()
            headers["Content-Type"] = f"multipart/form-data; boundary={boundary}"
        elif body is not None:
            data = json.dumps(body).encode()
            headers["Content-Type"] = "application/json"
        if self.token:
            headers["Authorization"] = f"Bearer {self.token}"
        request = urllib.request.Request(API + path, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                status, raw = response.status, response.read()
        except urllib.error.HTTPError as error:
            status, raw = error.code, error.read()
        except urllib.error.URLError:
            raise SystemExit("The API is not running. Start it with: python sandbox/sandbox.py serve") from None
        try:
            return status, json.loads(raw) if raw else None
        except ValueError:
            return status, None


def login(persona):
    account = read("accounts.json")[persona]
    client = Client()
    status, body = client.call("POST", "/auth/dev/login", {"email": account["email"], "password": account["password"]})
    if status == 200:
        client.token = body["access_token"]
    return client, status


def expect(condition, message):
    if not condition:
        raise SystemExit(f"Seeding failed: {message}")


def seed():
    from docx import Document

    departments = read("ids.json")["departments"]
    admin, status = login("admin")
    expect(status == 200, f"admin sign-in returned {status}")
    status, policy = admin.call("GET", "/admin/usage/policy")
    if policy is None:
        status, body = admin.call("PUT", "/admin/usage/policy", {
            "enabled": True, "timezone": "Asia/Riyadh", "monthly_questions": 300, "daily_questions": 50,
            "rate_count": 30, "rate_seconds": 60, "monthly_budget_micro_usd": 50_000_000, "expected_version": 0})
        expect(status == 200, f"usage policy returned {status} {body}")
    say("usage policy ready")
    manager, status = login("hr_manager")
    expect(status == 200, f"manager sign-in returned {status}")
    for key, (filename, paragraphs) in DOCUMENTS.items():
        # The HR head publishes HR content; the administrator publishes Finance's, which has no head here.
        who, department = (manager if key == "hr" else admin), departments[key]
        status, listing = who.call("GET", f"/api/documents/?department_id={department}")
        expect(status == 200, f"{key} listing returned {status} {listing}")
        if any(d["filename"] == filename and d["status"] == "approved" for d in listing["documents"]):
            say(f"{key}: already published")
            continue
        document = Document()
        for paragraph in paragraphs:
            document.add_paragraph(paragraph)
        content = io.BytesIO()
        document.save(content)
        status, uploaded = who.call("POST", "/api/documents/upload",
                                    form={"department_id": department, "file": (filename, content.getvalue())})
        expect(status == 200, f"{key} upload returned {status} {uploaded}")
        status, body = who.call("POST", f"/api/documents/{uploaded['document_id']}/approve?department_id={department}", {
            "expected_version": uploaded["doc_version"], "audiences": [{"department_id": department, "role_id": None}]})
        expect(status == 200, f"{key} approval returned {status} {body}")
        say(f"{key}: published")
    for client in (admin, manager):
        client.call("POST", "/auth/logout")


def check():
    departments = read("ids.json")["departments"]
    hr, finance = departments["hr"], departments["finance"]
    results = []

    def verify(persona, what, condition, detail=""):
        results.append(condition)
        say(f"{'PASS' if condition else 'FAIL'}  [{persona}] {what}{'' if condition else f'  -> {detail}'}")

    _, status = login("disabled")
    verify("disabled", "cannot sign in", status == 401, status)

    clients = {}
    for persona in ("admin", "hr_manager", "hr_employee", "finance_employee"):
        clients[persona], status = login(persona)
        verify(persona, "signs in", status == 200, status)
        if status != 200:
            raise SystemExit("Cannot continue without sign-in")
    admin, manager, employee, other = (clients[k] for k in ("admin", "hr_manager", "hr_employee", "finance_employee"))

    for path in ("/admin/users", "/admin/departments", "/admin/roles", "/admin/usage/summary", "/api/admin/handoffs"):
        status, body = admin.call("GET", path)
        verify("admin", f"reads {path}", status == 200, (status, body))
        status, _ = employee.call("GET", path)
        verify("hr_employee", f"is refused {path}", status == 403, status)

    def ask(client, department, question):
        status, conversation = client.call("POST", "/api/conversations", {
            "request_key": str(uuid.uuid4()), "mode": "department", "department_ids": [department]})
        if status not in (200, 201):
            return status, conversation, None
        status, answer = client.call("POST", "/api/documents/ask", {
            "question": question, "department_id": department,
            "conversation_id": conversation["conversation_id"], "request_key": str(uuid.uuid4())})
        return status, answer, conversation["conversation_id"]

    status, answer, _ = ask(employee, hr, "كم إجازة الزواج؟")
    verify("hr_employee", "gets an answer with its source",
           status == 200 and answer["status"] == "answered" and bool(answer["sources"]), (status, answer))
    status, unanswered, conversation = ask(employee, hr, "ما لون سيارات المصنع؟")
    verify("hr_employee", "gets 'no answer' with a handoff offer",
           status == 200 and unanswered["status"] == "no_answer" and unanswered["handoff_available"], (status, unanswered))

    status, history = employee.call("GET", f"/api/conversations/{conversation}/messages?limit=100")
    turn = next((t for t in history["items"] if t["response"]
                 and t["response"]["question_request_id"] == unanswered["question_request_id"]), None) if status == 200 else None
    verify("hr_employee", "finds the turn to hand over", turn is not None, (status, history))
    status, handoff = employee.call("POST", "/api/handoffs", {
        "request_key": f"check-{uuid.uuid4()}", "conversation_id": conversation,
        "turn_sequence": turn["sequence"] if turn else 1, "department_id": hr, "summary": "ما لون سيارات المصنع؟"})
    verify("hr_employee", "hands the question to a person", status == 201, (status, handoff))
    if status != 201:
        raise SystemExit("Cannot continue without a handoff")
    handoff_id = handoff["handoff_id"]

    status, inbox = manager.call("GET", "/api/handoffs/inbox")
    verify("hr_manager", "sees the request in the inbox",
           status == 200 and any(h["handoff_id"] == handoff_id for h in inbox["items"]), (status, inbox))
    status, body = manager.call("POST", f"/api/handoffs/{handoff_id}/messages", {"body": "سيارات المصنع بيضاء."})
    verify("hr_manager", "replies", status == 201, (status, body))
    status, count = employee.call("GET", "/api/notifications/count")
    verify("hr_employee", "is notified of the reply", status == 200 and count["unread_handoffs"] >= 1, (status, count))
    status, messages = employee.call("GET", f"/api/handoffs/{handoff_id}/messages")
    verify("hr_employee", "reads the reply",
           status == 200 and any("بيضاء" in m["body"] for m in messages["items"]), (status, messages))

    status, _ = other.call("GET", f"/api/handoffs/{handoff_id}")
    verify("finance_employee", "cannot see the HR request", status == 404, status)
    status, _ = other.call("GET", f"/api/documents/?department_id={hr}")
    verify("finance_employee", "cannot list HR documents", status == 403, status)
    status, _ = other.call("GET", f"/api/conversations/{conversation}/messages")
    verify("finance_employee", "cannot read the HR employee's conversation", status in (403, 404), status)
    status, body, _ = ask(other, hr, "كم إجازة الزواج؟")
    verify("finance_employee", "cannot ask inside HR", status in (403, 404), (status, body))
    status, answer, _ = ask(other, finance, "ما الحد الأعلى لمصروف السفر اليومي؟")
    verify("finance_employee", "gets an answer from Finance documents",
           status == 200 and answer["status"] == "answered"
           and all(s["department_id"] == finance for s in answer["sources"]), (status, answer))
    status, _ = employee.call("POST", "/api/documents/upload", form={"department_id": hr, "file": ("x.docx", b"x")})
    verify("hr_employee", "cannot upload documents", status == 403, status)
    status, usage = employee.call("GET", "/me/usage")
    verify("hr_employee", "sees a reduced balance", status == 200 and usage["daily_remaining"] < 50, (status, usage))

    for client in clients.values():
        client.call("POST", "/auth/logout")
    say(f"\n{sum(results)} passed, {len(results) - sum(results)} failed")
    if not all(results):
        raise SystemExit(1)
