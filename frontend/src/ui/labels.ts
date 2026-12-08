import type { Me } from '../api/chat'

export const isAdmin = (me: Me) => me.roles.some((r) => r.name === 'Admin' && r.scope === 'global')

const REVIEWERS = ['Department Manager', 'Deputy Department Manager']
const STAFF = [...REVIEWERS, 'Department Delegate']
export const staffDepartment = (me: Me) =>
  me.roles.find((r) => r.scope === 'department' && STAFF.includes(r.name) && r.department_id)?.department_id ?? null
/** Approves, corrects and archives documents. A delegate only adds them and answers requests. */
export const reviewsDocuments = (me: Me, departmentId: string) =>
  me.roles.some((r) => r.department_id === departmentId && REVIEWERS.includes(r.name))
export const isHeadOf = (me: Me, departmentId: string) =>
  me.roles.some((r) => r.department_id === departmentId && r.name === 'Department Manager')
export const memberDepartment = (me: Me) =>
  me.roles.find((r) => r.scope === 'department' && r.department_id)?.department_id ?? null

export const ROLE_NAME: Record<string, string> = {
  Admin: 'أدمن',
  'Department Manager': 'رئيس قسم',
  'Deputy Department Manager': 'نائب رئيس قسم',
  'Department Delegate': 'مفوَّض القسم',
  Employee: 'موظف',
}
export const PERMISSION_NAME: Record<string, string> = {
  'departments:manage': 'إدارة الأقسام',
  'users:manage': 'إدارة المستخدمين',
  'documents:read': 'قراءة المستندات',
  'documents:upload': 'رفع المستندات',
  'documents:update': 'مراجعة المستندات وتعديلها',
  'documents:archive': 'أرشفة المستندات',
  'documents:delete': 'حذف المستندات',
  'documents:manage_permissions': 'تحديد من يرى المستند',
  'audit:read': 'قراءة سجل التدقيق',
  'handoffs:request': 'تحويل سؤال إلى موظف',
  'handoffs:handle': 'استلام الطلبات والرد عليها',
  'handoffs:audit': 'تدقيق طلبات التحويل',
}
export const HANDOFF_STATUS: Record<string, string> = { new: 'جديد', claimed: 'مستلَم', closed: 'مغلق' }
export const EVENT_NAME: Record<string, string> = {
  created: 'إنشاء', claimed: 'استلام', transferred: 'تحويل', closed: 'إغلاق', reopened: 'إعادة فتح',
  user_created: 'إنشاء المستخدم', user_status_changed: 'تغيير الحالة', membership_changed: 'تغيير العضوية',
  role_assigned: 'منح دور', role_revoked: 'سحب دور', member_stopped: 'إيقاف العضوية', member_restored: 'إعادة العضوية', list: 'عرض القائمة', read: 'قراءة طلب',
}
export const DOC_STATUS: Record<string, string> = { pending_review: 'بانتظار المراجعة', approved: 'معتمد', archived: 'مؤرشف', rejected: 'مرفوض' }
export const GRANT_STATE: Record<string, string> = { pending: 'بانتظار التنفيذ', consumed: 'نُفِّذ', revoked: 'ملغى' }
export const shortId = (id: string) => id.slice(0, 8)
export const money = (micro: number | null | undefined) =>
  micro === null || micro === undefined
    ? '—'
    : `${new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 4 }).format(micro / 1_000_000)} دولار`

const USAGE: Record<string, string> = {
  completed: 'مكتمل', answered: 'أُجيب', no_answer: 'بلا إجابة', partial: 'إجابة جزئية', conflict: 'مصادر متعارضة',
  reserved: 'محجوز', running: 'قيد المعالجة', uncertain: 'غير محسوم', refunded: 'أُعيد الرصيد', failed: 'فشل',
  question_reserved: 'حجز سؤال', execution_started: 'بدء المعالجة', attempt_authorized: 'تفويض محاولة',
  attempt_settled: 'تسوية التكلفة', request_completed: 'اكتمال الطلب', question_refunded: 'إعادة السؤال إلى الرصيد',
  reconciliation_required: 'بانتظار تسوية التكلفة',
}
/** A code the list does not know is shown as it came, never hidden. */
export const usageName = (code: string | null) => (code ? USAGE[code] ?? code : '—')
