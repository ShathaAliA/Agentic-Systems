# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack
delegated: user left the choice open. Recommended and recorded: React + TypeScript on Vite as a client-rendered SPA talking to the existing FastAPI backend. Reason: an authenticated internal tool needs no SEO or SSR, and Arabic RTL plus a role-based shell is simplest in a single SPA. Revisit if Microsoft Entra sign-in requires a different flow.

## Users
Company employees, using it internally. Three roles from the backend RBAC, each with a different job:
- Employee: asks about their own department's documents, and may ask any other active department too, receiving answers only from documents whose publication audience includes them. Reads past conversations.
- Department head: manages the members of their one owned department: adds a new person as an employee of it, delegates an employee to add documents and answer handed-off questions (approval and publication stay with the head), follows each member's question counts and cost without ever seeing question text, and stops a membership (the account is disabled when it was the person's only department). Approves or rejects pending documents; a rejection carries a reason that the uploader can read.
- Admin: manages users (creates them with a temporary password), departments (create, rename, disable and re-enable, change the head, archive), roles, the audit log and the company question budget.

## Product Purpose
An internal AI platform where each department has an isolated database and restricted access. An employee asks the AI about their own department or any other active department, within a defined question credit allowance. An answer uses only documents the asker is allowed to see: each document carries a publication audience chosen when it is approved, and a document with no matching audience is never retrieved, quoted or cited. Success: staff get answers quickly from material they are entitled to, nobody sees a document that was not published to them, and nobody overspends the budget.

## Positioning
Department-isolated data plus per-department RBAC, question credits and a full audit trail. A generic chat tool cannot truthfully promise that boundary.

## Operating Context
Used inside the company; sign-in is development password login today. Microsoft Entra is deferred. An account created in the platform gets a temporary password, shown once to its creator, that its owner must replace at first sign-in; the API's database role can issue and replace temporary passwords only, never overwrite one the owner chose. Backend is FastAPI with central PostgreSQL and one database and restricted role per department, created only by a separate provisioning worker. Documents include Arabic material (e.g. annual leave forms, a scanned copy and its OCR text). Interface language is Arabic only (RTL); there is no language switch.

## Capabilities and Constraints
Existing backend capabilities: authentication and sessions (`GET /auth/me`), departments (Admin-issued grants, one owned department per head, rename, reversible disabling, head change, archival without deletion), users and memberships with approved roles, question credits, usage and company budget, owner conversations with immutable history, audit read for handoff, an internal question adapter. Fresh migrations create no departments; HR and Finance exist only as development fixtures. Undecided: Microsoft Entra integration, final production auth, and exact API shapes the screens will consume (to be confirmed against the backend docs per screen).

## Deferred
Decided, not to be built now:
- Microsoft Entra sign-in.
- Turning an employee's handoff reply into knowledge the assistant can use.
- Email or Teams notifications: notifications inside the platform are enough.

Planned, not built: remembering the previous question in a conversation (`docs/conversation-memory-plan.md`).

## Brand Commitments
None confirmed. No existing name, logo or voice beyond "AI Platform / Agentic Systems".

## Evidence on Hand
Backend docs under `Backend/docs/`, `README.md`, `TENANT_CONTRACT.md`. Sample Arabic documents in the repo root. No real usage data, screenshots, testimonials or brand assets; do not fabricate them.

## Product Principles
- The department boundary is always visible: users should always know which department and which data they are working in.
- Asking is open, reading is not: any department can be asked, and the document's audience decides what may answer.
- A question typed on the landing page is checked against every department the asker may ask. If one department can answer, the asker is offered that department; if several can, the question goes to the general chat. "Can answer" means a readable passage is close enough (`ROUTE_MAX_DISTANCE`, `ROUTE_MARGIN`); these numbers are not yet tuned on the deployed embedding model.
- Inside the chat the asker picks a department from the dropdown. The general chat, which asks every available department at once and labels each part of the answer with its department, is entered from the account page.
- Remaining question credits are never a surprise: show them before the user asks, not after they are refused.
- Every consequential action is traceable, and the interface says so plainly.
- Arabic RTL is the primary experience, not a mirrored afterthought.
- Role decides the surface: employees, heads and admins see only what their role allows.

## Accessibility & Inclusion
No product-specific standard required; follow ordinary good practice (keyboard use, contrast, readable Arabic).
