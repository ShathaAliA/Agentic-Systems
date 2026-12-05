# Human handoff — contract (H0)

Status: complete through H5 and H7 (H6 deferred); design, approved decisions; data model implemented in `c06_0005` (H1); service implemented in
`app/handoffs` (H2); routes, permission codes and the Admin cap in H3; notification feed in H4; Admin audit read in H5. Legal remains `failed`; no real data; no front end in this scope.

## What it is

When the agent cannot answer, the employee can hand the question to the department's head or deputy. The employee
reviews and edits a **summary** (never the whole agent conversation), a **human conversation** opens with the
department, replies arrive later, and everything is kept for audit. A separate notification feed drives the in-app
inbox (the mailbox and bell are front-end work; this contract defines what the API gives them).

## Decisions (approved)

| # | Decision |
| --- | --- |
| 1 | Data lives in the **C06 store** (same isolated database, immutable, no content in Central) |
| 2 | The summary is written by the employee; an optional suggestion hook exists but is **off** by default |
| 3 | Notifications: an inbox **feed** and an **unread counter** (polling) first; SSE later on top of the same data |
| 4 | Open handoffs per employee are capped; default **5**, adjustable by Admin |
| 5 | Converting a human answer into approved knowledge is **later** (needs Documents) |
| 6 | Admin has **read-only audit** access, every read logged; Admin never replies or closes |

## Roles and permissions

Identity and department scope always come from Central, re-checked on every request (revoking a head's role stops
access immediately). New permission codes (to be added to the role-policy catalog in H3): `handoffs:request`
(employee), `handoffs:handle` (department head and deputy, department-scoped), `handoffs:audit` (Admin).

| Actor | Can | Cannot |
| --- | --- | --- |
| Employee (requester) | create a handoff from their own conversation turn, read their handoffs, send messages while it is not closed, mark read | see other people's handoffs, close, claim |
| Head / deputy | list the department inbox, claim, transfer to the other, reply (only as assignee), close, reopen, mark read | see the employee's agent conversation, see other departments |
| Admin | audited read of any handoff | reply, claim, close, edit anything |

## Data model (C06 store, migration `c06_0005`)

All tables are insert-only (no UPDATE/DELETE/TRUNCATE, enforced by trigger), with row-level security.

| Table | Content |
| --- | --- |
| `c06_handoffs` | requester, department, source conversation and turn, `request_key` (idempotency), the original summary |
| `c06_handoff_events` | `created`, `claimed`, `transferred`, `closed`, `reopened` with actor and assignee; the current state is derived from the latest event |
| `c06_handoff_messages` | the human conversation, per-handoff sequence, author role `requester` or `staff` |
| `c06_handoff_reads` | read receipts (`up_to_sequence`); unread counts are derived, never stored |
| `c06_handoff_access_log` | one row per Admin audit read or list |

Integrity enforced by the database:

- A handoff references a turn of **the requester's own** conversation (composite foreign keys); one handoff per
  turn and department; `(requester, request_key)` is unique.
- Creating a handoff writes its `created` event atomically (trigger), so every handoff has a state.
- State machine: `new` (created or reopened) → `claimed` → `transferred`* → `closed` → `reopened`; anything else is
  refused. Event and message sequences are assigned by trigger under a per-handoff advisory lock, so concurrent
  claims produce exactly one winner.
- Messages are refused once closed; a staff message is accepted only from the current assignee.
- Read receipts cannot point past the last message.

## Row-level security and trust

Trusted application code sets, per transaction after checking Central: `app.c06_user_id` (the actor),
`app.c06_staff_departments` (comma-separated departments the actor may handle) and `app.c06_audit` (`on` for an
Admin audit read). A row is visible to its requester, to staff of its department, or in audit mode. Inserts must be
made by the author, with the role the policy requires. As with the rest of C06, RLS is defence in depth: a
compromised application can set these values, so the application check against Central stays authoritative.

## Rules the service enforces (H2)

- The handoff targets a department that the source turn left unanswered; the summary is for that department only.
- Open-handoff cap per employee (default 5). After the monthly credit is exhausted the employee may still hand
  over the last unanswered question, as already approved; further human requests wait.
- Human messages never consume question credit. No message is edited or deleted by anyone.
- Replying requires being the assignee; replying to an unclaimed handoff claims it first, in the same transaction.

### How H2 applies them (`app/handoffs/service.py`, `access.py`)

- One service instance is bound to one authenticated user (through its result store). Every call re-reads Central:
  the user must be active; `handoffs:request` is checked on the department when creating or sending as the
  requester; handler scope is the set of departments where the user holds a **department-scoped** role with
  `handoffs:handle`, an active membership and an active department. A global role never makes anyone a handler.
- Unknown, invisible and foreign handoffs all answer `404 handoff_not_found`. Staff views omit the conversation id
  and turn; only the requester sees where the question came from.
- Creating needs: an owned conversation that includes the department, a turn whose stored outcome is `no_answer`,
  no other handoff for that turn and department, and fewer open handoffs than the cap. With the monthly credit
  used up, only the **latest turn** of the conversation may still be handed over (`429 handoff_credit_exhausted`).
  A retry with the same `request_key` replays; the same key with other content is `409`.
- The assignee transfers (to another current handler, never to the requester or themself) and closes. If the assignee
  has lost the handler role, any current handler may do both. A requester cannot claim, close or reopen.
- Messages carry no idempotency key: a client retry after a lost response can post twice. Replying to an unclaimed
  handoff claims it first in the same transaction; replying as a non-assignee is `409 handoff_not_assignee`.
- Inbox lists oldest first by creation (stable cursor); activity ordering belongs to the notification feed (H4).
- The open cap is a callable (`open_cap`, default 5); H3 wires the Admin setting.

### API and permissions (H3)

`/api/handoffs`: `POST` create (201), `GET` mine, `GET /inbox?status=new|claimed|closed&department_id=`, `GET /{id}`,
`GET|POST /{id}/messages`, `POST /{id}/read|claim|transfer|close|reopen`. Admin: `GET|PUT /api/admin/handoffs/policy`
(`open_cap` 1–50, optimistic `expected_version`, append-only history in `handoff_policy_audit`, Central migration
`handoff001_policy`; no row means the default 5, read afresh on every creation). Errors are the service codes.

Permission codes `handoffs:request` (Employee) and `handoffs:handle` (Department Manager / Deputy) are in the role-policy
catalog and `seed.py`; `handoffs:audit` is seeded for Admin and used from H5. Existing deployments need the permission
rows added by seed or an admin step before roles can be mapped, as with every other code. Responses under
`/api/handoffs` and `/api/admin` carry `Cache-Control: no-store`.

### Names and transfer targets

`GET /api/handoffs/{id}/handlers` returns `{items: [{user_id, name}]}`: the people this handoff can be transferred to,
that is the current handlers of its department (same conditions as for handling: active user, active membership, active
department, department-scoped `handoffs:handle`), without the caller and the requester. Handlers only.

Wherever a handoff response carries `requester_id`, `assignee_id`, `author_id` or `actor_id` (employee, handler and
Admin audit routes) it also carries `requester_name`, `assignee_name`, `author_name`, `actor_name`, read from Central
with one query per response. **Only the display name** is exposed, never email, roles or status; someone who has since
left keeps their name in history, and an unknown id gives `null`. Names are not stored in the C06 store.

## Notification feed (H4) — `app/handoffs/notifications.py`

`GET /api/notifications?limit=&after=` returns `{unread_handoffs, items, next_cursor}`; `GET /api/notifications/count`
returns only `{unread_handoffs}` for the bell (poll it; SSE can sit on the same data later). Each item is one handoff
with something new: `kind` (`reply`, `new_request`, `claimed`, `transferred`, `closed`, `reopened`), `activity_at`,
`unread_messages`, `role` and `department_id`. There is **no message text**. Newest activity first; the cursor is
`<timestamp>|<handoff id>` and must be passed back as given.

Nothing extra is stored. A handoff is new for you when someone else wrote a message after your read position, or
someone else's event happened after your last read receipt or your own last action on it (acting on a handoff counts
as having seen it). `POST /api/handoffs/{id}/read` inserts the receipt and clears it. Requesters are notified about
all their own handoffs; handlers only about what they can act on: unclaimed requests of their departments and
handoffs assigned to them. Email and Teams are out of scope.

## Admin audit read (H5) — `app/handoffs/audit.py`

`GET /api/admin/handoffs` (filters `department_id`, `status`, keyset `after`), `GET /api/admin/handoffs/{id}` (summary,
status, last assignee and the full event history), `GET /api/admin/handoffs/{id}/messages` and
`GET /api/admin/handoffs/access-log` (who read what, newest first). Two checks, both per request: the Admin role
(`core_admin`) and the **global** `handoffs:audit` permission in Central; revoking it stops audit immediately. The C06
connection runs in audit mode (`app.c06_audit`), where row-level security shows every handoff but allows inserting only
access-log rows. Every list and every detail or message read writes a log row **in the same transaction before any data is
returned**, so a read cannot happen unlogged. Admin is not a party: the content-writing service refuses it (`404`), and the
audit view omits the employee's conversation id. Refused attempts (no permission, inactive user) read and log nothing.

## Out of scope here

Front end, conversion of answers into knowledge, retention and deletion policy, automatic redaction of personal
data in summaries (the employee and the handler are responsible), Microsoft Entra.

## Operations

The runtime login role needs `SELECT, INSERT` on the five new tables and nothing else. The store refuses to run
below revision `c06_0005`. Take a backup before migrating, as with every C06 migration.

## Verification (2026-11-22, Docker runner, PostgreSQL 17.10)

| Suite | Result |
| --- | --- |
| Handoff schema (H1) | 26 passed |
| Handoff service, notifications, Admin audit and names (H2, H4, H5) | 18 passed |
| Handoff API: employee, handler, bell, Admin audit, Admin cap, names (H3–H5) | 6 passed |
| result_store / conversations / sealing | 16 / 13 / 7 passed (1 native-only skip) |
| authorization / lifecycle / security | 24 / 11 / 20 passed |
| recovery + restore drill (covers the five handoff tables) | 7 + 5 passed |
| authentication / role_policies / core_access / usage | 2 / 5 / 6 / 10 passed |
| joint /ask (SQLite tenant) | 8 passed |
| Unit suite (no PostgreSQL) | 570 passed, 44 skipped |

The service and API rows and the unit suite were re-run on 2026-12-01 with the names change (unit: 571 passed, 43 skipped,
one of them re-run with a writable checkout); the other rows are from 2026-11-22.

Hosted CI ran the handoff groups natively on Windows PostgreSQL and the unit and container jobs on Linux for H2–H4.

Behaviour worth knowing: BEFORE ROW triggers run before RLS checks, and the event guard reads events through RLS.
An actor who cannot see a handoff is therefore refused by the guard (a check violation) rather than by the policy,
with the same error as for a handoff that does not exist, so existence is not revealed.

Not covered: PostgreSQL 18.x, load or soak testing, SSE, email/Teams, H6 (answer to knowledge), a front end, and
retention/encryption decisions. Deployment steps and operations are in [handoff-runbook.md](handoff-runbook.md).
