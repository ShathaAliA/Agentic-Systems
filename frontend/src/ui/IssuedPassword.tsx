import { useState } from 'react'

/** A temporary password, shown once to whoever created the account. Only its hash is stored. */
export default function IssuedPassword({ email, password, onDone }: { email: string; password: string; onDone: () => void }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="ad-form">
      <p className="ad-note">سلّم هذه البيانات لصاحب الحساب. لن تُعرض كلمة المرور مرة أخرى، وسيُطلب منه تغييرها عند أول دخول.</p>
      <p className="ad-secret" dir="ltr">{email}<br /><strong>{password}</strong></p>
      <div className="ad-actions">
        <button type="button" className="ad-btn ad-btn--ghost"
          onClick={() => void navigator.clipboard.writeText(password).then(() => setCopied(true), () => setCopied(false))}>
          {copied ? 'نُسخت' : 'نسخ كلمة المرور'}
        </button>
        <button type="button" className="ad-btn ad-btn--primary" onClick={onDone}>تم</button>
      </div>
    </div>
  )
}
