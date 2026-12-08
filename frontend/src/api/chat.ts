import { api } from './client'

export interface RoleProfile { name: string; scope: string; department_id: string | null }
export interface Me { id: string; name: string; email: string; status: string; roles: RoleProfile[] }

export interface Usage {
  configured: boolean
  enabled: boolean
  monthly_used_or_held: number | null
  monthly_remaining: number | null
  daily_used_or_held: number | null
  daily_remaining: number | null
  company_budget_blocked: boolean | null
}

export interface Conversation {
  conversation_id: string
  mode: 'department' | 'orchestrator'
  department_ids: string[]
  created_at: string
  /** The owner's own name for it; null until renamed. */
  title?: string | null
  hidden?: boolean
}

export type SourceLocation =
  | { kind: 'pdf_page'; page_number: number }
  | { kind: 'slide'; slide_number: number }
  | { kind: 'sheet_range'; sheet_name: string; cell_range: string }
  | { kind: 'image'; image_number: number }
  | { kind: 'markdown_section' | 'reviewed_text'; section: string }

export interface Source {
  department_id: string
  document_id: number
  version_number: number
  name: string
  quote: string
  location: SourceLocation
}

export interface Answer {
  question_request_id: string
  conversation_id: string
  status: 'answered' | 'no_answer' | 'partial' | 'conflict'
  answer: string
  answer_kind: 'generated' | 'verbatim_excerpt' | 'system_notice'
  llm_called: boolean
  sources: Source[]
  unanswered_departments: string[]
  handoff_available: boolean
}

export interface StoredTurn {
  turn_id: string
  sequence: number
  created_at: string
  question: string | null
  response: Answer | null
  content_status: 'available' | 'access_revoked' | 'verification_unavailable'
}

export const getMe = () => api<Me>('/auth/me')
export const getUsage = () => api<Usage>('/me/usage')
/** The names of the departments one may work in; empty if the server cannot say. */
export const getMyDepartments = () =>
  api<{ id: string; name: string }[]>('/me/departments').catch(() => [] as { id: string; name: string }[])

/** Every department this person may ask; `home` marks their own. Empty if the server cannot say. */
export const getAskableDepartments = () =>
  api<{ id: string; name: string; home: boolean }[]>('/me/askable-departments')
    .catch(() => [] as { id: string; name: string; home: boolean }[])

/** The department the assistant picks for a question: where the closest passage this person may read lives
 * (`sources`), else their own department (`home`). Null if the server cannot say. */
export interface Routed { department_id: string; name: string; routed_by: 'sources' | 'home'; matches: string[] }
export const routeQuestion = (question: string) =>
  api<Routed>('/api/documents/route', { method: 'POST', body: JSON.stringify({ question }) }).catch(() => null)

export const getMyDepartmentName = () =>
  api<{ id: string; name: string }>('/me/department').catch(() => null)

export const listConversations = () =>
  api<{ items: Conversation[]; next_cursor: string | null }>('/api/conversations?limit=100')

/** One department makes a department conversation; several make a combined one. The scope never changes later. */
export const createConversation = (departmentIds: string[], requestKey: string) =>
  api<Conversation>('/api/conversations', {
    method: 'POST',
    body: JSON.stringify({
      request_key: requestKey,
      mode: departmentIds.length > 1 ? 'orchestrator' : 'department',
      department_ids: departmentIds,
    }),
  })

/** Rename (title=null clears it) or hide a conversation. Hiding takes it off the list; its history is kept. */
export const labelConversation = (id: string, change: { title?: string | null; hidden?: boolean }) =>
  api<Conversation>(`/api/conversations/${id}`, { method: 'PATCH', body: JSON.stringify(change) })

export const listTurns = (conversationId: string) =>
  api<{ items: StoredTurn[] }>(`/api/conversations/${conversationId}/messages?limit=100`)

/** A conversation's first question, used as its title in the list (null when it has none or it can't be shown). */
export const firstQuestion = (conversationId: string) =>
  api<{ items: StoredTurn[] }>(`/api/conversations/${conversationId}/messages?limit=1`)
    .then(({ items }) => (items[0]?.content_status === 'available' ? items[0].question : null))

/** The stored sequence of the turn that answered this request, reading the conversation page by page. */
export async function findTurnSequence(conversationId: string, questionRequestId: string): Promise<number | null> {
  let after = 0
  for (;;) {
    const { items } = await api<{ items: StoredTurn[] }>(`/api/conversations/${conversationId}/messages?limit=100&after=${after}`)
    // turn_id is the turn's own identifier; the request it answered is only named inside its response.
    const turn = items.find((t) => t.response?.question_request_id === questionRequestId)
    if (turn) return turn.sequence
    if (items.length < 100) return null
    after = items[items.length - 1].sequence
  }
}

/** One answer from every department of a combined conversation; the departments come from the conversation. */
export const askMany = (p: { question: string; conversationId: string; requestKey: string }) =>
  api<Answer>('/api/documents/ask-many', {
    method: 'POST',
    body: JSON.stringify({ question: p.question, conversation_id: p.conversationId, request_key: p.requestKey }),
  })

export const ask = (p: { question: string; departmentId: string; conversationId: string; requestKey: string }) =>
  api<Answer>('/api/documents/ask', {
    method: 'POST',
    body: JSON.stringify({
      question: p.question,
      department_id: p.departmentId,
      conversation_id: p.conversationId,
      request_key: p.requestKey,
    }),
  })
