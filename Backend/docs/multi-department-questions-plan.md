# Plan: one question to several departments ("all my departments")

Status: built (`POST /api/documents/ask-many` and the chat picker). Where the text below differs, this is what was built:

- There is no such choice in the picker: the chat opens as a general chat over every department the person may
  ask (up to twenty), and picking one narrows it; «محادثة جديدة» returns to the general chat. Answers use only
  documents published to them; the reply is one message, department by department.
- One question is charged once. Losing any department in the scope refuses the whole question.
- `partial` names only departments with nothing readable. Retrieval has no relevance threshold.

## What the person sees

- The department picker in the chat gets one more choice, «كل أقسامي», shown only to someone with
  `documents:read` in two or more departments. Company departments without permission stay greyed out.
- Choosing it starts a new conversation of mode `orchestrator` over exactly those departments.
- An answer cites sources from any of them; each source chip names its department.
- If some departments had nothing to say, the answer is `partial` and names them ("لم نجد معلومات في: …").
- The human handoff is offered per department: the person picks which department to send the question to.

## What exists today, and what blocks it

| Piece | Today | Blocks multi-department because |
|---|---|---|
| Conversation store | `mode` accepts `orchestrator` with up to 20 departments; scope is checked on create, on every read and on every link | nothing: ready |
| Stored answer (`Answer`) | sources carry `department_id`; `partial` with `unanswered_departments` already validated | nothing: ready |
| `QuestionLifecycleService._intent` | refuses any conversation that is not `department` with one id (`question_mode_unsupported`) | the guard must accept `orchestrator` |
| `POST /api/documents/ask` | one `department_id`; one tenant session; `authorize_content` requires `(department_id,)` | needs a multi-department path |
| `document_result_store_factory` and its source authorizer | bound to one department | must bind to the conversation's scope and re-check every source's department |
| Usage / accounting | one quote per question | decide: one question charge, one generation call (below) |

## Proposed design

1. **New route** `POST /api/documents/ask-many` with `{question, conversation_id, request_key}`. The departments are
   read from the stored conversation, never from the request, so a client cannot widen its scope.
2. **Permission, every time.** Before retrieval, re-check `documents:read` for *every* department in the scope
   (as `scope_allowed` already does). If any one is revoked, refuse the whole question (`403`), the same rule the
   conversation history already applies. No silent narrowing.
3. **Retrieval per department, isolation kept.** For each department open its own tenant session with
   `_open_department_session` (one at a time, never a shared connection), run the same
   `retrieve_relevant_chunks` + `user_can_access_document` filter, and build sources with `source_for_chunk`.
   No query ever touches two tenant databases at once.
4. **Merge.** Keep the best chunks across departments within a fixed budget (for example 8 in total, at most 4 from
   one department), labelled with their department name in the prompt context. Departments with no permitted
   chunk go to `unanswered_departments`.
5. **One generation call** over the merged context, through the existing `provider_accounting.generate`, the same
   guardrails (`prompt_size`, `is_blocked`) and the same `ctx.perform` accounting. One question is charged once.
6. **Status**: `answered` if every department contributed, `partial` if some did not, `no_answer` if none did.
   `conflict` is left to a later step (it needs a way to detect disagreement).
7. **Result store binding.** A factory variant bound to the conversation's sorted scope. Its source authorizer
   re-checks each source against its own department (version, audience, permission), exactly as today but per
   source department.
8. **Lifecycle guard.** Allow `orchestrator` in `_intent` only through this route; `authorize_content` compares
   the command's departments with the stored, sorted scope.
9. **Handoff.** The `no_answer`/`partial` answer carries `handoff_available`; the client asks which department.
   `POST /api/handoffs` already takes one department, which must be inside the conversation's scope (add that check).

## Tests to write before shipping

- A person with two departments gets sources from both; with one revoked, the whole question is refused.
- A client cannot add a department by sending it: the scope comes from the stored conversation.
- Sources from department A are never shown when A is revoked after the answer (history read).
- No tenant session is shared or left open; one tenant failing does not leak another's text in the error.
- One question is charged once; a technical failure refunds once.
- `partial` names exactly the departments without permitted sources.
- Handoff to a department outside the scope is refused.
- The existing single-department tests all still pass.

## Open decisions for the owner

1. Is the per-question price the same for several departments, or a multiple?
2. Should a revoked department refuse the whole question (proposed) or be dropped with a notice?
3. Maximum departments per question (proposed: all one may read, capped at 20 as the store already is).

## Estimate

Backend: about 2 to 3 days with tests (route, factory variant, lifecycle guard, merge, handoff scope check).
Frontend: about half a day (picker choice, department name on source chips, handoff department choice).
