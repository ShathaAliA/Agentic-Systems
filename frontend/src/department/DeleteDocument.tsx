import { useEffect, useState } from 'react'
import Modal from '../admin/Modal'
import { archiveDocument } from '../api/department'
import { useAction } from '../ui/hooks'
import { Result } from '../ui/kit'

interface Props {
  open: boolean; departmentId: string; id: number; version: number; filename: string
  onClose: () => void; onDeleted: () => void
}

/**
 * Deleting a document, in two steps: a confirmation, then the same check mark as "approve and publish" before
 * `onDeleted` runs. The server keeps the document archived, so it is no longer listed or used in answers.
 */
export default function DeleteDocument({ open, departmentId, id, version, filename, onClose, onDeleted }: Props) {
  const action = useAction()
  const [deleted, setDeleted] = useState(false)

  useEffect(() => {
    if (!deleted) return
    const timer = window.setTimeout(onDeleted, 2200)
    return () => window.clearTimeout(timer)
  }, [deleted, onDeleted])

  if (deleted) {
    return (
      <Modal open={open} title="تمت العملية" onClose={onDeleted}>
        <div className="ad-success" role="status">
          <svg className="ad-success__check" viewBox="0 0 52 52" aria-hidden="true">
            <circle cx="26" cy="26" r="24" />
            <path d="M15 27l7 7 15-16" />
          </svg>
          <p>حُذف المستند ولن يُستخدم في الإجابة.</p>
          <button type="button" className="ad-btn ad-btn--primary" onClick={onDeleted}>العودة إلى المستندات</button>
        </div>
      </Modal>
    )
  }

  return (
    <Modal open={open} title="حذف المستند" onClose={onClose}>
      <p className="ad-note">سيُحذف «{filename}» من مستندات القسم ولن يُستخدم في الإجابة بعد الآن.</p>
      <Result error={action.error} />
      <div className="ad-actions">
        <button type="button" className="ad-btn ad-btn--ghost" onClick={onClose}>إلغاء</button>
        <button type="button" className="ad-btn ad-btn--danger" disabled={action.busy}
          onClick={async () => { if (await action.run(() => archiveDocument(departmentId, id, version))) setDeleted(true) }}>
          {action.busy ? 'جارٍ الحذف…' : 'حذف'}
        </button>
      </div>
    </Modal>
  )
}
