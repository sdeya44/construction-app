import type { BuildDTO, ConnectorDoc, StudioApi } from '../studio-core/contract'

export function assess(build: StudioApi['build'], joint: string, doc: ConnectorDoc) {
  let result: BuildDTO | null = null
  try { result = build(joint,doc) } catch { /* No geometry or permission to apply without a result. */ }
  const errors = new Map(Object.entries(result?.errors ?? {}))
  for (const p of doc.params ?? []) {
    const v = result?.values[p.name]
    if (p.kind === 'number' && v !== undefined &&
        (v < (p.min ?? -Infinity) || v > (p.max ?? Infinity)))
      errors.set(p.name,p.label+' מחוץ לטווח המותר')
  }
  for (const v of doc.vars) if (!v.expr.trim()) errors.set(v.name,'נדרש ערך או ביטוי')
  const invalid = !result?.ok || errors.size > 0
  const issues = result?.issues ?? []
  const warnings = issues.filter(i => i.severity === 'warning')
  const info = issues.filter(i => i.severity === 'info')
  // Unknown severities must not silently allow application.
  const blockers = issues.filter(i => i.severity !== 'warning' && i.severity !== 'info')
  const blocked = invalid || blockers.length > 0
  const status = blocked ? 'error' : warnings.length ? 'warning' : 'has'
  return { result, errors, invalid, blockers, warnings, info, blocked, status } as const
}

export type Assessment = ReturnType<typeof assess>
