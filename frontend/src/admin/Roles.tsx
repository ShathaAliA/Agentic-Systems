import { useEffect, useState } from 'react'
import { listRoles, roleEvents, rolePolicy, saveRolePolicy } from '../api/manage'
import { fmtNumber, fmtWhen } from '../chat/format'
import { useAction, useLoad } from '../ui/hooks'
import { Block, Panel, Result, Status, Table } from '../ui/kit'
import { PERMISSION_NAME, ROLE_NAME } from '../ui/labels'

const label = (code: string) => PERMISSION_NAME[code] ?? code

function Policy({ roleId }: { roleId: string }) {
  const page = useLoad(async () => {
    const [policy, events] = await Promise.all([rolePolicy(roleId), roleEvents(roleId)])
    return { policy, events }
  }, roleId)
  const save = useAction()
  const [chosen, setChosen] = useState<string[]>([])
  const policy = page.data?.policy

  useEffect(() => {
    if (policy) setChosen(policy.permissions.filter((c) => policy.allowed_permissions.includes(c)))
  }, [policy])

  if (!page.data || !policy) return <Status loading={page.loading} error={page.error} />
  const codes = policy.editable ? policy.allowed_permissions : policy.permissions

  return (
    <>
      <Block collapsible title="الصلاحيات">
        {!policy.editable && <p className="ad-note">صلاحيات هذا الدور ثابتة ولا تُعدَّل.</p>}
        {policy.unsupported_permissions.length > 0 && (
          <p className="ad-error">صلاحيات غير مدعومة ستُزال عند الحفظ: {policy.unsupported_permissions.map(label).join('، ')}</p>
        )}
        <div className="ad-grid">
          {codes.map((code) => (
            <label key={code} className="ad-check">
              <input type="checkbox" disabled={!policy.editable} checked={policy.editable ? chosen.includes(code) : true}
                onChange={(e) => setChosen((c) => (e.target.checked ? [...c, code] : c.filter((x) => x !== code)))} />
              {label(code)}
            </label>
          ))}
        </div>
        {policy.editable && (
          <div className="ad-row">
            <button type="button" className="ad-btn ad-btn--primary" disabled={save.busy}
              onClick={async () => { if (await save.run(() => saveRolePolicy(roleId, policy.version, chosen), 'حُفظت الصلاحيات.')) await page.reload() }}>
              حفظ
            </button>
            <span className="ad-note">الحفظ ينهي جلسات كل من يحمل الدور.</span>
          </div>
        )}
        <Result error={save.error} done={save.done} />
      </Block>
      <Block collapsible title="سجل التعديلات">
        <Status empty={page.data.events.length === 0 && 'لم تُعدَّل صلاحيات هذا الدور.'} />
        {page.data.events.length > 0 && (
          <Table head={['الإصدار', 'أُضيف', 'أُزيل', 'الوقت']}>
            {page.data.events.map((e) => (
              <tr key={e.id}>
                <td data-sort={e.version}>{fmtNumber(e.version)}</td>
                <td>{e.after.filter((c) => !e.before.includes(c)).map(label).join('، ') || '—'}</td>
                <td>{e.before.filter((c) => !e.after.includes(c)).map(label).join('، ') || '—'}</td>
                <td data-sort={e.created_at}>{fmtWhen(e.created_at)}</td>
              </tr>
            ))}
          </Table>
        )}
      </Block>
    </>
  )
}

export default function Roles() {
  const roles = useLoad(listRoles)
  const [selected, setSelected] = useState('')
  const roleId = selected || roles.data?.[0]?.id || ''

  return (
    <Panel title="الأدوار والصلاحيات">
      <Status loading={roles.loading} error={roles.error} empty={roles.data?.length === 0 && 'لا توجد أدوار.'} />
      <div className="ad-row">
        {roles.data?.map((r) => (
          <button key={r.id} type="button" aria-pressed={r.id === roleId}
            className={`ad-btn ${r.id === roleId ? 'ad-btn--primary' : 'ad-btn--ghost'}`} onClick={() => setSelected(r.id)}>
            {ROLE_NAME[r.name] ?? r.name}
          </button>
        ))}
      </div>
      {roleId && <Policy key={roleId} roleId={roleId} />}
    </Panel>
  )
}
