/**
 * קלטים נוספים של מחבר (`inputs`): תפקיד ⇒ אלמנט במפגש. הפעולות מפנות אליו כ-`member:@<role>`;
 * לפני הבנייה מחליפים את ההפניה במזהה האלמנט המקושר (`bindings`), כך שהמנוע רואה רק `member:<id>` רגיל.
 * טהור: לא נוגע במנוע ולא משנה את המסמך המקורי.
 */
import type { ConnectorDoc } from './contract'

export const roleOf = (on: string) => (on.startsWith('member:@') ? on.slice(8) : null)

/** התפקידים שהמסמך מפנה אליהם בפועל בפעולות */
export function usedRoles(doc: ConnectorDoc): string[] {
  const s = new Set<string>()
  for (const op of doc.ops) {
    const keys = ['ref' in op ? op.ref.on : '', op.k === 'weld' ? op.to ?? '' : '']
    for (const k of keys) { const r = roleOf(k); if (r) s.add(r) }
  }
  return [...s]
}

/** שגיאות קישור (מפתח `input:<role>`), ומסמך עם הפניות מוחלפות. בלי שגיאות ⇒ מוכן לבנייה */
export function bindInputs(doc: ConnectorDoc): { doc: ConnectorDoc; errors: Record<string, string> } {
  const errors: Record<string, string> = {}
  const inputs = doc.inputs ?? [], b = doc.bindings ?? {}
  const declared = new Set(inputs.map(i => i.role))
  for (const r of usedRoles(doc)) if (!declared.has(r)) errors['input:' + r] = `הפעולות מפנות לתפקיד לא מוצהר: ${r}`
  for (const i of inputs) if (i.required && !b[i.role]) errors['input:' + i.role] = `נדרש לבחור אלמנט: ${i.label}`
  const map = (on: string) => { const r = roleOf(on); return r && b[r] ? 'member:' + b[r] : on }
  const ops = doc.ops.map(op => {
    const o: any = { ...op }
    if ('ref' in op) o.ref = { ...op.ref, on: map(op.ref.on) }
    if (op.k === 'weld' && op.to) o.to = map(op.to)
    return o
  })
  return { doc: { ...doc, ops }, errors }
}
