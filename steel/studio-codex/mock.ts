import type { StudioApi, ConnectorDoc, ConnectorSummary, JointDTO } from '../studio-core/contract'
import snapshot from '../studio-core/fixtures/api-snapshot.json'

export type CatalogApi = Pick<StudioApi, 'listJoints' | 'listConnectors' | 'getConnector' |
  'getApplied' | 'apply' | 'clear' | 'duplicate' | 'saveConnector'>

type State = {
  applied: Record<string, ConnectorDoc>
  users: Record<string, { doc: ConnectorDoc; original: string }>
}

const key = 'studio-codex.mock.v1'
const docs = snapshot.docs as unknown as Record<string, ConnectorDoc>
const catalog = snapshot.connectors as Record<string, ConnectorSummary[]>

export function createMock(engine: Pick<StudioApi,'listJoints'|'assertApplicable'|'build'>): CatalogApi {
  const angles = new Map(engine.listJoints().map(j=>[j.id,j.angleDeg]))
  const read = (): State => JSON.parse(localStorage.getItem(key) ?? '{"applied":{},"users":{}}')
  const write = (state: State) => localStorage.setItem(key, JSON.stringify(state))
  return {
    listJoints() {
      const { applied } = read()
      return snapshot.joints.map((joint): JointDTO => {
        const doc = applied[joint.id]
        let status:JointDTO['status']='none'
        if (doc) {
          try {
            const state=engine.build(joint.id,doc).application.state
            status=state==='blocked'?'error':state==='confirm'?'warning':'has'
          } catch { status='error' }
        }
        return { ...structuredClone(joint), angleDeg:angles.get(joint.id) ?? joint.angleDeg, status, connectorId: doc?.id }
      })
    },
    listConnectors(id) {
      const base = catalog[id]
      return [...Object.values(read().users).reverse().map(({ doc, original }): ConnectorSummary => ({
        ...base.find(item => item.id === original)!, id: doc.id, name: doc.name,
        note: doc.note, source: 'user'
      })), ...structuredClone(base)]
    },
    getConnector: id => structuredClone(docs[id] ?? read().users[id]?.doc ?? null),
    getApplied: id => read().applied[id] ?? null,
    apply(id, doc, key) {
      if (!this.listConnectors(id).some(c => c.id === doc.id && c.fits)) throw Error('מחבר לא מתאים')
      engine.assertApplicable(id,doc,key)
      const state = read()
      state.applied[id] = doc
      write(state)
    },
    clear(id) {
      const state = read()
      delete state.applied[id]
      write(state)
    },
    duplicate(id, name) {
      const state = read()
      const source = this.getConnector(id)
      if (!source || !name.trim() || this.listConnectors('J1').some(c => c.name === name.trim()))
        throw Error('נדרש שם חדש')
      const next = 'user-' + crypto.randomUUID()
      state.users[next] = { original: state.users[id]?.original ?? id,
        doc: { ...source, id: next, name: name.trim() } }
      write(state)
      return next
    },
    saveConnector(doc) {
      const state = read()
      if (!state.users[doc.id]) throw Error('מחבר מוגן')
      state.users[doc.id].doc = doc
      write(state)
    }
  }
}
