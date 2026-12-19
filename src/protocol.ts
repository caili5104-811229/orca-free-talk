export type State = {
  id: string
  live: boolean
  busy: boolean
  status: string
  say: string
  heard: string
  draft: string
  auto: boolean
  elapsed?: string
  source?: string
  terms?: string[]
  bound?: string
}
export const initial: State = {
  id: '',
  live: false,
  busy: false,
  status: '请选择本机聊天',
  say: '',
  heard: '',
  draft: '',
  auto: false,
}
export type Chat = { label: string; value: string }
export type Action = { op: string; value?: string; id?: string; binding?: string; draft?: string }
declare module 'orca' {
  interface PluginRequests {
    'live.do': { input: Action; output: State }
    'live.list': { output: Chat[] }
  }
  interface PluginPanelEvents {
    'live.state': State
    'live.ping': { id: string }
  }
}
