import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { handoffAction, staffHandoff, staffInbox, transferHandoff } from '../api/department'
import { listHandoffMessages, markHandoffRead, postHandoffMessage } from '../api/handoffs'
import { fmtNumber, fmtWhen } from '../chat/format'
import { useAction, useLoad } from '../ui/hooks'
import { Badge, Block, Panel, Result, Status, Table } from '../ui/kit'
import { HANDOFF_STATUS, shortId } from '../ui/labels'
import Select from '../ui/Select'

export function RequestList() {
  const [status, setStatus] = useState('')
  const page = useLoad(() => staffInbox(status), status)
  const items = page.data?.items ?? []

  return (
    <Panel title="طلبات الموظفين" actions={
      <>
        <Select aria-label="تصفية بالحالة" value={status} onChange={setStatus}>
          <option value="">كل الحالات</option>
          {Object.entries(HANDOFF_STATUS).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </Select>
        <button type="button" className="ad-btn ad-btn--ghost" onClick={() => void page.reload()}>تحديث</button>
      </>
    }>
      <Status loading={page.loading} error={page.error} empty={page.data && items.length === 0 && 'لا توجد طلبات.'} />
      {items.length > 0 && (
        <Table head={['الطلب', 'الحالة', 'غير مقروء', 'وصل في', '']}>
          {items.map((h) => (
            <tr key={h.handoff_id}>
              <td className="ad-ellipsis">{h.summary}</td>
              <td><Badge>{HANDOFF_STATUS[h.status] ?? h.status}</Badge></td>
              <td>{h.unread > 0 ? fmtNumber(h.unread) : '—'}</td>
              <td data-sort={h.created_at}>{fmtWhen(h.created_at)}</td>
              <td><Link className="ad-btn ad-btn--ghost" to={`/department/requests/${h.handoff_id}`}>فتح</Link></td>
            </tr>
          ))}
        </Table>
      )}
    </Panel>
  )
}

export function RequestDetail({ myId }: { myId: string }) {
  const id = useParams().handoffId ?? ''
  const page = useLoad(async () => {
    const [handoff, messages] = await Promise.all([staffHandoff(id), listHandoffMessages(id)])
    const last = messages.items.length ? messages.items[messages.items.length - 1].sequence : null
    await markHandoffRead(id, last).catch(() => undefined)
    return { handoff, messages: messages.items }
  }, id)
  const action = useAction()
  const [reply, setReply] = useState('')
  const [target, setTarget] = useState('')
  const data = page.data

  if (!data) return <Panel title="الطلب"><Status loading={page.loading} error={page.error} /></Panel>
  const { handoff, messages } = data
  const mine = handoff.assignee_id === myId

  async function change(operation: () => Promise<unknown>, success: string) {
    const ok = await action.run(operation, success)
    if (ok) await page.reload()
    return ok
  }

  async function send(e: FormEvent) {
    e.preventDefault()
    if (reply.trim() && await change(() => postHandoffMessage(id, reply.trim()), 'أُرسل الرد.')) setReply('')
  }

  return (
    <Panel title="الطلب" actions={<Link className="ad-btn ad-btn--ghost" to="/department/requests">كل الطلبات</Link>}>
      <p className="ad-lead"><Badge>{HANDOFF_STATUS[handoff.status] ?? handoff.status}</Badge> {handoff.status !== 'closed' && ` · ${handoff.assignee_id ? (mine ? 'مستلَم منك' : `مستلَم من ${shortId(handoff.assignee_id)}`) : 'لم يستلمه أحد'}`}</p>
      <p className="ad-card">{handoff.summary}</p>
      <div className="ad-row">
        {handoff.status === 'new' && <button type="button" className="ad-btn ad-btn--primary" disabled={action.busy} onClick={() => void change(() => handoffAction(id, 'claim'), 'استلمتَ الطلب.')}>استلام</button>}
        {handoff.status === 'claimed' && <button type="button" className="ad-btn ad-btn--ghost" disabled={action.busy} onClick={() => void change(() => handoffAction(id, 'close'), 'أُغلق الطلب.')}>إغلاق الطلب</button>}
        {handoff.status === 'closed' && <button type="button" className="ad-btn ad-btn--ghost" disabled={action.busy} onClick={() => void change(() => handoffAction(id, 'reopen'), 'أُعيد فتح الطلب.')}>إعادة فتح</button>}
      </div>
      <Result error={action.error} done={action.done} />

      <Block title="المحادثة">
        <Status empty={messages.length === 0 && 'لا توجد رسائل بعد.'} />
        <ul className="ad-msgs">
          {messages.map((m) => (
            <li key={m.sequence} className={m.mine ? 'mine' : ''}>
              <small>{m.mine ? 'أنت' : m.author_role === 'requester' ? 'الموظف' : 'زميل'}</small>{m.body}
            </li>
          ))}
        </ul>
        {handoff.status !== 'closed' && (
          <form className="ad-form" onSubmit={send}>
            <textarea className="ad-text" style={{ minHeight: 96 }} aria-label="ردّك" placeholder="اكتب ردّك للموظف…" maxLength={8000} value={reply} onChange={(e) => setReply(e.target.value)} />
            <div className="ad-actions"><button type="submit" className="ad-btn ad-btn--primary" disabled={action.busy || !reply.trim()}>إرسال الرد</button></div>
          </form>
        )}
      </Block>

      {handoff.status === 'claimed' && (
        <Block title="تحويل إلى زميل">
          <form className="ad-row" onSubmit={(e) => { e.preventDefault(); if (target.trim()) void change(() => transferHandoff(id, target.trim()), 'حُوّل الطلب.') }}>
            <label className="ad-field">معرّف الزميل في المنصة
              <input className="ad-input" dir="ltr" maxLength={36} value={target} onChange={(e) => setTarget(e.target.value)} />
            </label>
            <button type="submit" className="ad-btn ad-btn--ghost" disabled={action.busy || !target.trim()}>تحويل</button>
          </form>
          <p className="ad-note">لا يتيح الخادم قائمة بأعضاء القسم لغير الأدمن، فيلزم معرّف الزميل.</p>
        </Block>
      )}
    </Panel>
  )
}
