import { join } from 'node:path'
import { readdirSync, existsSync } from 'node:fs'

// Orca 1.4 stores current split layout in document parts. Legacy snapshots can be stale.
export function focusedId(get: (...k: string[]) => any, agents: any[]) {
  const w = get('activeWorktreeId')
  if (!w || get('activeTabTypeByWorktree', w) !== 'agent-session') return ''
  const g = get('activeGroupIdByWorktree', w)
  const groups = get('tabGroups', w) || []
  const tabs = get('unifiedTabs', w) || []
  const group = groups.find((x: any) => x.id === g && x.worktreeId === w)
  if (!group) return ''
  const t = tabs.find((x: any) => x.groupId === g && x.id === group.activeTabId)
  if (
    !t ||
    t.contentType !== 'agent-session' ||
    t.executionHostId !== 'local' ||
    t.worktreeId !== w
  )
    return ''
  const matches = agents.filter(
    (a) =>
      a.hostId === 'local' &&
      a.kind === 'chat' &&
      a.worktreeId === w &&
      a.orcaSessionId === t.entityId &&
      (!t.agentSessionAgent || a.agent === t.agentSessionAgent),
  )
  return matches.length === 1 ? t.entityId : ''
}
export async function currentChat(agents: any[]) {
  let db: any
  try {
    const dir = join(
      process.env.ORCA_USER_DATA_PATH || join(process.env.APPDATA || '', 'orca'),
      'profiles',
    )
    const paths = readdirSync(dir)
      .map((n) => join(dir, n, 'profile-state.db'))
      .filter((p) => existsSync(p))
    if (paths.length !== 1) return ''
    const { DatabaseSync } = await import('node:sqlite')
    db = new DatabaseSync(paths[0], { readOnly: true })
    db.exec('PRAGMA query_only=ON; BEGIN')
    const read = db.prepare(
      "SELECT payload FROM profile_state_document_parts WHERE domain='workspaceSession' AND part_key=?",
    )
    return focusedId(
      (...k) => JSON.parse((read.get(JSON.stringify(k))?.payload as string) || 'null'),
      agents,
    )
  } catch {
    return ''
  } finally {
    db?.close()
  }
}
