import type { AdminDepartment } from './admin'
import { api, download } from './client'
import type { Handoff } from './handoffs'
import type { Grant, LedgerEntry, UsageRequestRow } from './manage'

export interface Doc { id: number; filename: string; file_type: string; status: string; version: number; upload_date: string }
export interface Review { document_id: number; version: number; status: string; extracted_text: string; content_warnings: unknown }
export interface Audience { id: number; department_id: string | null; role_id: string | null; created_at: string }
export interface StaffHandoff extends Handoff {
  role: 'requester' | 'staff'; requester_id: string; assignee_id: string | null
  created_at: string; last_sequence: number; unread: number
}

const body = (method: string, value: unknown): RequestInit => ({ method, body: JSON.stringify(value) })
const q = (departmentId: string) => `department_id=${encodeURIComponent(departmentId)}`

export const listDocuments = (dept: string) => api<{ documents: Doc[] }>(`/api/documents/?${q(dept)}`)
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
/** `ownOnly` publishes to this department; otherwise to everyone (both audience fields empty). */
export const approveDocument = (dept: string, id: number, version: number, ownOnly: boolean) =>
  api<unknown>(`/api/documents/${id}/approve?${q(dept)}`,
    body('POST', { expected_version: version, audiences: [{ department_id: ownOnly ? dept : null, role_id: null }] }))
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
