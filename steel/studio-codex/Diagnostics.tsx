import type { Assessment } from './assessment'

export function Diagnostics({ review }: { review: Assessment }) {
  const { result, errors, invalid, blockers, warnings, info, blocked } = review
  const groups = [
    { label:'שגיאות חוסמות', items:blockers, kind:'error' },
    { label:'אזהרות', items:warnings, kind:'warning' },
    { label:'מידע', items:info, kind:'info' }
  ]
  const collisions = blockers.filter(i => i.code === 'CLASH').length
  return <div className={'diagnostics '+review.status}>
    <div className="verdict" role={blocked ? 'alert' : 'status'}>
      <strong>{blocked ? 'ההחלה חסומה' : warnings.length ? 'נדרש אישור אזהרות' : 'לא דווחו שגיאות חוסמות'}</strong>
      {invalid && <span>{!result ? 'הבנייה נכשלה. לא התקבלה תוצאה' :
        errors.size ? 'יש לתקן את השדות המסומנים' : 'המנוע לא השלים את הבנייה'}</span>}
      {!!blockers.length && <span>שגיאות פירוט · {blockers.length}</span>}
      {!!collisions && <span>התנגשויות · {collisions}</span>}
      {!!warnings.length && <span>אזהרות · {warnings.length}</span>}
      <small>בדיקת חוזק — לא מאומת · מוכנות לייצור — לא נבדק</small>
    </div>
    {[...errors].map(([id,msg]) => <div className="fieldError" key={id}><bdi>{id}</bdi> · {msg}</div>)}
    {groups.map(g => g.items.length > 0 && <details className={'findings '+g.kind}
      key={g.kind} open={g.kind !== 'info'}>
      <summary>{g.label} ({g.items.length})</summary>
      <ol>{g.items.map((item,i) => <li key={i}>
        <strong>{item.code === 'CLASH' ? 'התנגשות' : item.code === 'CD_BOLT' ? 'ברגים' :
          item.severity === 'error' ? 'שגיאה' : item.severity === 'warning' ? 'אזהרה' :
          item.severity === 'info' ? 'מידע' : 'חומרה לא מוכרת'}</strong> · {item.message}
      </li>)}</ol>
    </details>)}
  </div>
}
