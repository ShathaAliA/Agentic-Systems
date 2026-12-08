import type { AdminDepartment } from './admin'
import { api, download } from './client'
import type { Handoff } from './handoffs'
import type { Grant, LedgerEntry, UsageRequestRow } from './manage'

export interface Doc { id: number; filename: string; file_type: string; status: string; version: number; upload_date: string; rejection_reason?: string | null }
export interface Review { document_id: number; version: number; status: string; extracted_text: string; content_warnings: unknown; rejection_reason: string | null }
export interface Audience { id: number; department_id: string | null; role_id: string | null; created_at: string }
export interface StaffHandoff extends Handoff {
  role: 'requester' | 'staff'; requester_id: string; assignee_id: string | null
  created_at: string; last_sequence: number; unread: number
}

const body = (method: string, value: unknown): RequestInit => ({ method, body: JSON.stringify(value) })
const q = (departmentId: string) => `department_id=${encodeURIComponent(departmentId)}`

export const listDocuments = (dept: string) => api<{ documents: Doc[] }>(`/api/documents/?${q(dept)}`)
export const pendingDocuments = (dept: string) => api<{ documents: Doc[] }>(`/api/documents/pending?${q(dept)}`)

export interface Member {
  user_id: string; name: string; email: string; membership_status: string; account_status: string
  roles: string[]; delegated: boolean; can_delegate: boolean; can_stop: boolean; can_restore: boolean
  questions_month: number | null; questions_today: number | null; spent_micro_usd: number | null
}
const members = (dept: string) => `/api/departments/${encodeURIComponent(dept)}/members`
export const listMembers = (dept: string) => api<Member[]>(members(dept))
export const addMember = (dept: string, name: string, email: string) =>
  api<{ member: Member; temporary_password: string }>(members(dept), body('POST', { name, email }))
export const setDelegation = (dept: string, user: string, delegated: boolean) =>
  api<Member>(`${members(dept)}/${encodeURIComponent(user)}/delegation`, body('PUT', { delegated }))
export const setMemberStatus = (dept: string, user: string, status: 'active' | 'inactive') =>
  api<Member>(`${members(dept)}/${encodeURIComponent(user)}/status`, body('PUT', { status }))
export const rejectedDocuments = (dept: string) => api<{ documents: Doc[] }>(`/api/documents/rejected?${q(dept)}`)
export const rejectDocument = (dept: string, id: number, version: number, reason: string) =>
  api<unknown>(`/api/documents/${id}/reject?${q(dept)}`, body('POST', { expected_version: version, reason }))
export const getDocument = (dept: string, id: number) => api<Doc>(`/api/documents/${id}?${q(dept)}`)
export function uploadDocument(dept: string, file: File) {
  const form = new FormData()
  form.append('file', file)
  form.append('department_id', dept)
  return api<{ document_id: number }>('/api/documents/upload', { method: 'POST', body: form })
}
export function replaceDocument(dept: string, id: number, version: number, file: File) {
  const form = new FormData()
  form.append('file', file)
  form.append('department_id', dept)
  form.append('expected_version', String(version))
  return api<unknown>(`/api/documents/${id}/version`, { method: 'POST', body: form })
}
export const reviewDocument = (dept: string, id: number) => api<Review>(`/api/documents/${id}/review?${q(dept)}`)
/** Who may receive answers from a published document: a department (null = any) and a role (null = any). */
export type AudienceKey = 'company_admin' | 'department_head' | 'department_employees' | 'all_department_heads' | 'everyone'
export interface AudienceOption { key: AudienceKey; department_id: string | null; role_id: string | null }
export const audienceOptions = (dept: string) =>
  api<{ options: AudienceOption[] }>(`/api/documents/audience-options?${q(dept)}`)
export const approveDocument = (dept: string, id: number, version: number, audiences: AudienceOption[]) =>
  api<unknown>(`/api/documents/${id}/approve?${q(dept)}`, body('POST', {
    expected_version: version,
    audiences: audiences.map(({ department_id, role_id }) => ({ department_id, role_id })),
  }))
export const reviseDocument = (dept: string, id: number, version: number, text: string) =>
  api<unknown>(`/api/documents/${id}/revise?${q(dept)}`, body('POST', { expected_version: version, text }))
export const renameDocument = (dept: string, id: number, version: number, filename: string) =>
  api<unknown>(`/api/documents/${id}?${q(dept)}`, body('PATCH', { expected_version: version, filename }))
export const archiveDocument = (dept: string, id: number, version: number) =>
  api<unknown>(`/api/documents/${id}/archive?${q(dept)}`, body('POST', { expected_version: version }))
export const downloadDocument = (dept: string, id: number, name: string) =>
  download(`/api/documents/download/${id}?${q(dept)}`, name)
export const listAudiences = (dept: string, id: number) =>
  api<{ audiences: Audience[] }>(`/api/documents/${id}/permissions?${q(dept)}`)
export const addAudience = (dept: string, id: number, version: number, departmentId: string | null) =>
  api<unknown>(`/api/documents/${id}/permissions?${q(dept)}`,
    body('POST', { expected_version: version, department_id: departmentId, role_id: null }))
export const removeAudience = (dept: string, id: number, version: number, audienceId: number) =>
  api<unknown>(`/api/documents/${id}/permissions/${audienceId}?${q(dept)}`, body('DELETE', { expected_version: version }))

export const staffInbox = (status: string) =>
  api<{ items: StaffHandoff[] }>(`/api/handoffs/inbox?limit=100${status ? `&status=${status}` : ''}`)
export const myHandoffs = () => api<{ items: StaffHandoff[] }>('/api/handoffs?limit=100')
export const staffHandoff = (id: string) => api<StaffHandoff>(`/api/handoffs/${id}`)
export const handoffAction = (id: string, action: 'claim' | 'close' | 'reopen') =>
  api<StaffHandoff>(`/api/handoffs/${id}/${action}`, { method: 'POST' })
export const transferHandoff = (id: string, toUserId: string) =>
  api<StaffHandoff>(`/api/handoffs/${id}/transfer`, body('POST', { to_user_id: toUserId }))

export const myGrant = () => api<Grant>('/me/department-creation-grant')
export const createFromGrant = () => api<AdminDepartment>('/departments/from-grant', body('POST', {}))
export const myRequests = () => api<UsageRequestRow[]>('/me/usage/requests?limit=100')
export const myLedger = () => api<LedgerEntry[]>('/me/usage/ledger?limit=100')

export interface Insights {
  department_id: string; days: number; members: number
  questions: number; answered: number; unanswered: number; askers: number
  daily: { day: string; count: number }[]
  top_documents: { document_id: string; name: string; uses: number }[]
  recent_unanswered: { question: string; asked_at: string }[]
}
export const departmentInsights = (dept: string, days: number) =>
  api<Insights>(`/api/insights/departments/${encodeURIComponent(dept)}?days=${days}`)
