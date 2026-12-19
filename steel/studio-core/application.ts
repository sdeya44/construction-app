import type { ApplicationDTO, ConnectorDoc, IssueDTO } from './contract'

export function decide(joint:string, doc:ConnectorDoc, values:Record<string,number>,
  errors:Record<string,string>, issues:IssueDTO[], fits:boolean): ApplicationDTO {
  const fieldErrors = { ...errors }
  if (!fits) fieldErrors[doc.id] = 'המחבר אינו מתאים למפגש'
  for (const v of doc.vars) {
    if (!String(v.expr).trim()) fieldErrors[v.name] = 'נדרש ערך או ביטוי'
  }
  for (const p of doc.params ?? []) {
    const v = values[p.name]
    if (!Number.isFinite(v) || v < (p.min ?? -Infinity) || v > (p.max ?? Infinity) ||
        (p.kind === 'select' && p.options?.length && !p.options.some(o => o.value === v)) ||
        (p.kind === 'toggle' && v !== 0 && v !== 1))
      fieldErrors[p.name] = p.label+' מחוץ לטווח המותר'
  }
  const blocked = Object.keys(fieldErrors).length > 0 ||
    issues.some(i => i.severity !== 'warning' && i.severity !== 'info')
  const state = blocked ? 'blocked' : issues.some(i => i.severity === 'warning') ? 'confirm' : 'ready'
  return { state,fieldErrors,strength:'unverified',production:'unchecked',
    ...(state === 'confirm' ? { warningKey:JSON.stringify([joint,doc,values,issues]) } : {}) }
}
