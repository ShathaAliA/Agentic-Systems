import { ApiError } from '../api/client'

const CODES: Record<string, string> = {
  network: 'تعذّر الاتصال بالخدمة. تحقق من الاتصال وأعد المحاولة.',
  user_administration_denied: 'لا تملك صلاحية إدارة المستخدمين.',
  identity_or_assignment_conflict: 'يوجد مستخدم بهذا البريد الإلكتروني أو تعارض في البيانات.',
  email_already_registered: 'هذا البريد الإلكتروني مسجّل من قبل.',
  department_or_head_conflict: 'يوجد قسم بهذا الاسم أو تعارض في رئيس القسم.',
  department_not_active: 'القسم غير نشط بعد.',
  user_not_active: 'المستخدم معطّل.',
  self_membership_activation_denied: 'لا يمكنك تفعيل عضويتك بنفسك.',
  self_role_assignment_denied: 'لا يمكنك منح دور لنفسك.',
  self_role_policy_change_denied: 'لا يمكنك تعديل صلاحيات دور تحمله.',
  global_policy_immutable: 'صلاحيات الأدوار العامة ثابتة.',
  stale_role_policy: 'عدّل شخص آخر هذه الصلاحيات. أعد التحميل ثم حاول.',
  permission_mapping_denied: 'هذه الصلاحية غير مسموحة لهذا الدور.',
  admin_login_identity_required: 'يحتاج المستخدم إلى بيانات دخول قبل منحه دور الأدمن.',
  active_membership_required: 'فعّل عضوية المستخدم في القسم أولًا.',
  use_department_ownership_workflow: 'يُعيَّن رئيس القسم من شاشة الأقسام.',
  existing_head_requires_reconciliation: 'هذا المستخدم يرأس قسمًا آخر.',
  last_active_admin_required: 'لا يمكن إزالة آخر أدمن نشط.',
  document_version_conflict: 'تغيّر المستند. أعد التحميل ثم حاول.',
  handoff_not_claimable: 'لا يمكن استلام هذا الطلب الآن.',
  handoff_not_assignee: 'الطلب مستلَم من موظف آخر.',
  handoff_not_closable: 'استلم الطلب قبل إغلاقه.',
  handoff_not_transferable: 'لا يمكن تحويل هذا الطلب الآن.',
  handoff_transfer_target_invalid: 'الموظف المحدد لا يمكنه استلام هذا الطلب.',
  handoff_policy_version_conflict: 'تغيّرت السياسة. أعد التحميل ثم حاول.',
  handoff_closed: 'هذا الطلب مغلق.',
  password_already_chosen: 'اختار صاحب الحساب كلمة مرور بنفسه، فلا تُصدر له كلمة مؤقتة.',
  password_unchanged: 'اختر كلمة مرور غير المؤقتة.',
  password_has_outer_spaces: 'لا تبدأ كلمة المرور بمسافة ولا تنتهِ بها.',
  employee_role_not_installed: 'دور الموظف غير معرّف في هذه البيئة.',
  invalid_email: 'البريد الإلكتروني غير صالح.',
  department_name_exists: 'يوجد قسم بهذا الاسم.',
  department_name_reserved: 'هذا الاسم محجوز لقسم آخر.',
  department_not_ready: 'لا يمكن تغيير حالة قسم لم يكتمل تجهيزه.',
  department_archived: 'القسم محذوف.',
  head_already_reserved_or_owner: 'هذا المستخدم يرأس قسمًا آخر أو لديه تفويض إنشاء قسم.',
  head_must_be_active: 'اختر مستخدمًا نشطًا.',
  grant_not_found: 'لا يوجد تفويض لإنشاء قسم.',
  'Conversation store is not configured': 'مخزن المحادثات غير مفعّل في هذه البيئة.',
}

/** One plain-language message per failure; codes come from the backend's `detail` field. */
export function errorText(error: unknown): string {
  if (!(error instanceof ApiError)) return 'تعذّر تنفيذ العملية. أعد المحاولة.'
  if (CODES[error.code]) return CODES[error.code]
  if (/[؀-ۿ]/.test(error.code)) return error.code // the document API already answers in Arabic
  if (error.status === 403) return 'لا تملك صلاحية تنفيذ هذه العملية.'
  if (error.status === 404) return 'العنصر غير موجود.'
  if (error.status === 409) return 'تعذّر تنفيذ العملية بسبب تعارض مع الحالة الحالية. أعد التحميل.'
  if (error.status === 422) return 'البيانات المدخلة غير صالحة.'
  if (error.status === 429) return 'بلغت الحدّ المسموح. أعد المحاولة لاحقًا.'
  if (error.status === 503) return 'هذه الخدمة غير متاحة في البيئة الحالية.'
  return 'تعذّر تنفيذ العملية. أعد المحاولة.'
}
