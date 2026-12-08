import type { AdminDepartment, AdminUser } from './admin'
import { api } from './client'

const json = (method: string, body?: unknown): RequestInit => ({ method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })

export interface Role { id: string; name: string; scope: 'global' | 'department' | string }
export interface Membership { id: string; user_id: string; department_id: string; status: string }
export interface Assignment { id: string; user_id: string; role_id: string; department_id: string | null }
export interface UserEvent { id: string; actor_user_id: string; action: string; created_at: string }
export interface PersonalUsage {
  user_id: string; configured: boolean; enabled: boolean; month: string | null; day: string | null
  monthly_used_or_held: number | null; monthly_remaining: number | null
  daily_used_or_held: number | null; daily_remaining: number | null
  spent_micro_usd: number | null; company_budget_blocked: boolean | null
}

export const getUser = (id: string) => api<AdminUser>(`/admin/users/${id}`)
export const listRoles = () => api<Role[]>('/admin/roles')
export const listMemberships = (id: string) => api<Membership[]>(`/admin/users/${id}/memberships?limit=100`)
export const setMembership = (id: string, departmentId: string, status: 'active' | 'inactive') =>
  api<Membership>(`/admin/users/${id}/memberships/${departmentId}`, json('PUT', { status }))
export const listAssignments = (id: string) => api<Assignment[]>(`/admin/users/${id}/roles?limit=100`)
export const assignRole = (id: string, roleId: string, departmentId: string | null) =>
  api<Assignment>(`/admin/users/${id}/roles`, json('POST', { role_id: roleId, department_id: departmentId }))
export const revokeRole = (id: string, assignmentId: string) =>
  api<void>(`/admin/users/${id}/roles/${assignmentId}`, json('DELETE'))
export const userEvents = (id: string) => api<UserEvent[]>(`/admin/users/${id}/audit?limit=100`)
export const userUsage = (id: string) => api<PersonalUsage>(`/admin/usage/users/${id}`)
export const allUsers = () => api<AdminUser[]>('/admin/users?limit=100')
export const allDepartments = () => api<AdminDepartment[]>('/admin/departments?limit=100')

export interface Grant { id: string; name: string; head_user_id: string | null; state: string; department_id: string | null; created_at: string }
export const listGrants = () => api<Grant[]>('/admin/department-creation-grants?limit=100')
export const issueGrant = (headUserId: string, name: string) =>
  api<Grant>('/admin/department-creation-grants', json('POST', { head_user_id: headUserId, name }))
export const revokeGrant = (id: string) => api<Grant>(`/admin/department-creation-grants/${id}/revoke`, json('POST'))
export const bindHead = (departmentId: string, headUserId: string) =>
  api<AdminDepartment>(`/admin/departments/${departmentId}/head`, json('PUT', { head_user_id: headUserId }))
export const renameDepartment = (id: string, name: string) => api<AdminDepartment>(`/admin/departments/${id}`, json('PATCH', { name }))
export const setDepartmentEnabled = (id: string, enabled: boolean) =>
  api<AdminDepartment>(`/admin/departments/${id}/enabled`, json('PUT', { enabled }))

export interface RolePolicy {
  role_id: string; version: number; editable: boolean; permissions: string[]
  allowed_permissions: string[]; unsupported_permissions: string[]
}
export interface RoleEvent { id: string; actor_user_id: string; version: number; before: string[]; after: string[]; created_at: string }
export const rolePolicy = (id: string) => api<RolePolicy>(`/admin/roles/${id}/permissions`)
export const saveRolePolicy = (id: string, version: number, permissions: string[]) =>
  api<RolePolicy>(`/admin/roles/${id}/permissions`, json('PUT', { expected_version: version, permissions }))
export const roleEvents = (id: string) => api<RoleEvent[]>(`/admin/roles/${id}/permissions/audit?limit=100`)

export interface UsagePolicy {
  enabled: boolean; timezone: string; monthly_questions: number; daily_questions: number
  rate_count: number; rate_seconds: number; monthly_budget_micro_usd: number; version: number
}
export interface PolicyEvent { id: string; actor_user_id: string; created_at: string }
export interface LedgerEntry {
  id: string; request_id: string; user_id: string; event: string; question_day: string
  question_delta: number; cost_micro_usd: number; created_at: string
}
export interface UsageRequestRow { id: string; user_id: string; state: string; outcome: string | null; question_day: string; held_micro_usd: number; created_at: string }
export const usagePolicy = () => api<UsagePolicy | null>('/admin/usage/policy')
export const saveUsagePolicy = (policy: Omit<UsagePolicy, 'version'>, expectedVersion: number) =>
  api<UsagePolicy>('/admin/usage/policy', json('PUT', { ...policy, expected_version: expectedVersion }))
export const usagePolicyHistory = () => api<PolicyEvent[]>('/admin/usage/policy/history?limit=100')
export const ledger = (userId: string) =>
  api<LedgerEntry[]>(`/admin/usage/ledger?limit=100${userId ? `&user_id=${userId}` : ''}`)
export const ledgerPage = (offset: number) => api<LedgerEntry[]>(`/admin/usage/ledger?limit=100&offset=${offset}`)
export const unresolved = () => api<UsageRequestRow[]>('/admin/usage/unresolved?limit=100')

export interface HandoffPolicy { open_cap: number; version: number; default: boolean }
export interface AuditedHandoff {
  handoff_id: string; department_id: string; requester_id: string; status: string; assignee_id: string | null
  summary: string; created_at: string; message_count: number
  events?: { seq: number; kind: string; actor_id: string; assignee_id: string | null; created_at: string }[]
}
export interface AuditedMessage { sequence: number; author_id: string; author_role: string; body: string; created_at: string }
export interface AccessEntry { actor_id: string; action: string; handoff_id: string | null; department_id: string | null; created_at: string }
export const handoffPolicy = () => api<HandoffPolicy>('/api/admin/handoffs/policy')
export const saveHandoffPolicy = (openCap: number, version: number) =>
  api<HandoffPolicy>('/api/admin/handoffs/policy', json('PUT', { open_cap: openCap, expected_version: version }))
export const auditHandoffs = (status: string) =>
  api<{ items: AuditedHandoff[] }>(`/api/admin/handoffs?limit=100${status ? `&status=${status}` : ''}`)
export const auditHandoff = (id: string) => api<AuditedHandoff>(`/api/admin/handoffs/${id}`)
export const auditMessages = (id: string) => api<{ items: AuditedMessage[] }>(`/api/admin/handoffs/${id}/messages?limit=100`)
export const accessLog = () => api<{ items: AccessEntry[] }>('/api/admin/handoffs/access-log?limit=100')
