import type { OrcaWorkerApi } from 'orca/worker'
import { execFile, spawn } from 'node:child_process'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { createInterface } from 'node:readline'
import { initial, type State, type Action } from './protocol'
import { prompt, parse } from './core'
import { speech, playback } from './speech'
import { existsSync } from 'node:fs'
import { asr } from './local-asr'
import { currentChat } from './focus'
import { correct, pauseFor, dictionary } from './voice-rules'

const cli =
  process.env.ORCA_CLI_COMMAND ||
  join(process.env.LOCALAPPDATA || '', 'Programs', 'orca', 'resources', 'bin', 'orca.exe')
function call(...args: string[]): Promise<any> {
  return new Promise((resolve, reject) =>
    execFile(
      cli,
      ['agent', ...args, '--environment', 'local', '--json'],
      { windowsHide: true, timeout: 12000, maxBuffer: 8000000 },
      (err, out) => {
        try {
          const x = JSON.parse(out)
          if (!err && x.ok) return resolve(x.result)
        } catch {}
        reject(Error('Orca 会话请求未成功，请检查原聊天。'))
      },
    ),
  )
}
let close = () => {}
export function deactivate() {
  close()
}
export default function activate(orca: OrcaWorkerApi) {
  attach(orca, call)
}
function prepare() {
  const p = spawn(
    join(process.env.SystemRoot || 'C:/Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe'),
    [
      '-NoProfile',
      '-NonInteractive',
      '-EncodedCommand',
      Buffer.from(playback, 'utf16le').toString('base64'),
    ],
    { windowsHide: true },
  )
  p.stderr.resume()
  p.on('error', () => {})
  p.stdin.on('error', () => {})
  return p
}
export function play(
  text: string,
  finish: (ok: boolean) => void,
  started?: () => void,
  warm?: ReturnType<typeof prepare>,
) {
  const p = warm && warm.exitCode === null && !warm.killed && warm.stdin.writable ? warm : prepare()
  let began = false
  p.stdout.once('data', () => {
    began = true
    started?.()
  })
  p.once('close', (code) => finish(code === 0 && began))
  p.stdin.end(Buffer.from(text, 'utf8').toString('base64') + '\n')
  return () => {
    p.kill()
  }
}
export function attach(
  orca: OrcaWorkerApi,
  request: typeof call,
  delay = 220,
  speak = play,
  focus = currentChat,
  micSpawn = spawn,
) {
  async function list() {
    const data = await request('list')
    return data.agents
      .filter((a: any) => a.kind === 'chat' && a.hostId === 'local')
      .map((a: any) => ({
        value: a.orcaSessionId,
        label: [a.orcaSessionId.slice(-5), a.agent, a.workspace, a.title]
          .filter(Boolean)
          .join(' · '),
      }))
  }
  let s: State = { ...initial },
    voice: any,
    beat: any,
    timer: any,
    lease = 0,
    owner = '',
    epoch = 0
  let chain = Promise.resolve()
  let warm: ReturnType<typeof prepare> | undefined,
    endpoint = 0,
    talking = false
  function discardWarm() {
    warm?.kill()
    warm = undefined
  }
  let nonce = '',
    pending = false
  function serial<T>(f: () => Promise<T>) {
    const result = chain.then(f)
    chain = result.then(
      () => {},
      () => {},
    )
    return result
  }
  function post(status?: string) {
    if (status) s = { ...s, status }
    orca.panels.post('live.state', { ...s })
  }
  function stop() {
    talking = false
    endpoint = 0
    clearInterval(beat)
    clearTimeout(timer)
    owner = ''
    pending = false
    nonce = ''
    const prev = voice
    voice = null
    prev?.kill()
    s = { ...s, live: false, auto: false }
  }
  let cancel: (() => void) | undefined,
    seq = 0
  function silence() {
    seq++
    cancel?.()
    cancel = undefined
  }
  function readAloud(text: string, from = 0) {
    silence()
    if (speak === play && process.platform !== 'win32') {
      post('语音仅支持 Windows')
      return
    }
    const key = seq
    orca.log('audio: start')
    post('正在朗读…')
    const reserved = from ? warm : undefined
    if (reserved) warm = undefined
    cancel = speak(
      text,
      (ok) => {
        if (key !== seq) return
        cancel = undefined
        orca.log(ok ? 'audio: completed' : 'audio: failed')
        post(
          ok
            ? s.live
              ? '正在听 · 可随时插话'
              : '朗读结束 · 麦克风关闭'
            : '播报失败，请检查默认输出和中文语音包',
        )
      },
      () => {
        if (from && key === seq) {
          const ms = Date.now() - from
          s = { ...s, elapsed: '到启动朗读 ' + (ms / 1000).toFixed(2) + ' 秒' }
          orca.log('speech dispatch ms=' + ms)
          post()
        }
      },
      reserved,
    )
  }
  close = () => {
    stop()
    silence()
    discardWarm()
    epoch++
  }
  function launch(text: string, spoken = false) {
    if (!s.id || !text.trim() || s.busy || text.length > 3500) {
      if (spoken) stop()
      post('请检查会话和输入长度（最多 3500 字）')
      return
    }
    const token = randomUUID(),
      id = s.id,
      input = prompt(text, token),
      ticket = ++epoch,
      session = nonce
    const from = spoken && endpoint ? endpoint : Date.now()
    endpoint = 0
    silence()
    discardWarm()
    if (speak === play && process.platform === 'win32') warm = prepare()
    s = {
      ...s,
      busy: true,
      heard: text,
      draft: '',
      say: '',
      elapsed: '',
      source: spoken ? s.source : '',
    }
    post('等待当前 Agent 回答…')
    async function work() {
      const data = await request('list')
      if (
        !data.agents.some(
          (c: any) => c.orcaSessionId === id && c.hostId === 'local' && c.kind === 'chat',
        )
      )
        throw Error('原会话已关闭，请重新选择')
      if (s.bound === 'auto') {
        let active = await focus(data.agents)
        if (!active) {
          await new Promise((r) => setTimeout(r, 300))
          active = await focus((await request('list')).agents)
        }
        if (active !== id)
          throw Error(
            active
              ? '聊天已切换，未发送。点「跟随当前」保留草稿，核对后发送。'
              : '暂时无法确认当前聊天，未发送。请从下拉框固定目标后再发送。',
          )
      }
      if (ticket !== epoch) return
      if (spoken && (!s.live || !s.auto || Date.now() - lease > 8500 || nonce !== session))
        throw Error('已暂停，未发送')
      await request('send', id, input)
      const deadline = Date.now() + 1800000
      for (let i = 0; Date.now() < deadline && ticket === epoch; i++) {
        await new Promise((r) =>
          setTimeout(r, i < 12 ? delay : i < 35 ? 550 : i < 90 ? 1300 : 5000),
        )
        if (ticket !== epoch) return
        const r = await request('read', id, '--limit', '10')
        if (r.orcaSessionId !== id) throw Error('会话不匹配')
        let answer
        try {
          answer = parse(r.entries, token)
        } catch {
          continue
        }
        const reply = answer
        await serial(async () => {
          if (ticket !== epoch) return
          s = { ...s, busy: false, say: reply.say }
          if (talking || s.draft) {
            discardWarm()
            post('上轮已回复，正在听补充')
            if (!talking && s.auto) schedule()
            return
          }
          readAloud(reply.say, from)
        })
        return
      }
      throw Error('等待超时或回复格式不符。请先检查聊天，避免重复提交。')
    }
    void work().catch((e) => {
      if (ticket === epoch) {
        discardWarm()
        stop()
        s = { ...s, busy: false, draft: [text, s.draft].filter(Boolean).join('；') }
        post((e.message || '未保存') + '。重试前请检查原聊天，避免重复执行。')
      }
    })
  }
  function schedule() {
    clearTimeout(timer)
    const ms = pauseFor(s.draft)
    if (!ms) {
      post('等你继续说…')
      return
    }
    if (ms > 1000) post('等你补充…')
    timer = setTimeout(() => {
      if (s.auto && !talking && !s.busy && s.draft && voice) launch(s.draft, true)
    }, ms)
  }
  function start(panel: string, auto: boolean) {
    stop()
    owner = panel
    lease = Date.now()
    nonce = randomUUID()
    pending = true
    s = { ...s, live: true, auto }
    post('正在确认面板连接…')
    beat = setInterval(() => {
      if (Date.now() - lease > 8500) {
        orca.log('microphone: heartbeat timeout')
        stop()
        post('面板连接超时，已关麦。请核对或清空转写。')
        return
      }
      orca.panels.post('live.ping', { id: nonce })
    }, 2000)
    orca.panels.post('live.ping', { id: nonce })
  }
  function openInput() {
    pending = false
    const root = join(process.env.LOCALAPPDATA || '', 'LiveInterviewSpeech')
    const py = join(root, 'env/Scripts/python.exe')
    const dir = join(root, 'sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09')
    const local =
      existsSync(py) &&
      existsSync(join(dir, 'model.int8.onnx')) &&
      existsSync(join(dir, 'tokens.txt'))
    const engine = local ? 'SenseVoice' : 'Windows'
    const proc = local
      ? micSpawn(py, ['-I', '-c', asr, dir], { windowsHide: true })
      : micSpawn(
          join(
            process.env.SystemRoot || 'C:/Windows',
            'System32/WindowsPowerShell/v1.0/powershell.exe',
          ),
          [
            '-NoProfile',
            '-NonInteractive',
            '-EncodedCommand',
            Buffer.from(speech, 'utf16le').toString('base64'),
          ],
          { windowsHide: true },
        )
    voice = proc
    post('正在启动 ' + engine + '，请稍候…')
    function fail() {
      if (proc === voice) {
        stop()
        post(engine + ' 已停止。检查麦克风权限、简体中文语音包和默认设备，详见 README。')
      }
    }
    proc.on('error', fail)
    proc.on('exit', fail)
    proc.stdin.on('error', fail)
    proc.stderr.resume()
    createInterface({ input: proc.stdout }).on('line', (line) => {
      if (voice !== proc) return
      const [tag, b] = line.split(':'),
        text = Buffer.from(b || '', 'base64')
          .toString('utf8')
          .trim()
      if (tag === 'end') return fail()
      if (tag === 'ready') {
        orca.log(engine + ' ready')
        post(s.busy ? '等待回复' : engine + ' 正在听 · 可随时插话')
      }
      if (tag === 'endpoint') endpoint = Number(text) || 0
      if (tag === 'overflow' || tag === 'reject' || tag === 'draft' || tag === 'text')
        talking = false
      if (tag === 'overflow') {
        clearTimeout(timer)
        s = { ...s, auto: false }
        post('音频中断，已暂停自动发送，请核对转写')
      }
      if (tag === 'cut') {
        talking = true
        silence()
        clearTimeout(timer)
        post('正在听…')
      }
      if (tag === 'reject' || ((tag === 'text' || tag === 'draft') && !text)) {
        post('没听清，请再说一次')
        if (s.draft && s.auto) schedule()
      }
      if ((tag === 'draft' || tag === 'text') && text) {
        if (
          /^(暂停录音|停止录音|关闭麦克风|结束对话)$/.test(text.replace(/[，。！？、\s,.!?]/g, ''))
        ) {
          stop()
          post('麦克风已关闭')
          return
        }
        const fixed = correct(text, s.terms || [])
        s = {
          ...s,
          draft: [s.draft, fixed].filter(Boolean).join(' '),
          source: fixed === text ? '' : text,
          auto: s.auto && tag === 'text',
        }
        post(s.auto ? '已转写 · 稍后提交' : '请核对文字后发送')
        if (s.auto) schedule()
      }
    })
  }
  async function action(a: Action, panel: string) {
    const v = a.value || ''
    if (
      (a.op === 'follow' || (a.op === 'state' && request === call && !s.draft)) &&
      !s.live &&
      !s.busy
    ) {
      const draft = a.draft ?? s.draft
      for (let attempt = 0; attempt < 3; attempt++) {
        if (attempt) await new Promise((r) => setTimeout(r, 450))
        try {
          const agents = (await request('list')).agents
          const id = await focus(agents)
          if (id) return await action({ op: 'bind', value: id, id: 'auto', draft }, panel)
        } catch {}
      }
      silence()
      s = { ...initial, draft }
      post('无法确认当前聊天。请在下拉框选择，草稿已保留。')
      return s
    }
    if (a.op === 'state') return s
    if (a.op === 'pulse' || a.op === 'hidden') {
      if (!nonce || v !== nonce) return s
      if (s.live && panel === owner) {
        if (a.op === 'hidden') {
          stop()
          post('面板已隐藏，已关麦')
        }
        if (a.op === 'pulse') {
          lease = Date.now()
          if (pending) openInput()
        }
      }
      return s
    }
    if (a.op === 'stop') {
      stop()
      post('麦克风已关闭')
      return s
    }
    if (a.op === 'mute') {
      silence()
      post('已停播')
      return s
    }
    const recover = !s.id && !!a.id && a.op !== 'bind'
    if ((a.op === 'bind' || recover) && !s.busy && !s.live) {
      const id = recover ? a.id! : v
      const agent = (await request('list')).agents.find(
        (c: any) => c.orcaSessionId === id && c.kind === 'chat' && c.hostId === 'local',
      )
      if (!agent) throw Error('找不到聊天')
      const autoBind = recover ? a.binding === 'auto' : a.id === 'auto'
      silence()
      const draft = a.draft ?? s.draft
      s = {
        ...initial,
        id,
        draft,
        bound: autoBind ? 'auto' : 'manual',
        terms: dictionary,
        status:
          (autoBind ? '自动连接 ' : '手动连接 ') +
          (agent.agent || '') +
          ' · ' +
          id.slice(-5) +
          (draft ? ' · 草稿未发送，请核对' : ''),
      }
      if (!recover) {
        post()
        return s
      }
      orca.log('restored session after idle')
    }
    if (a.op === 'test' && !s.busy) {
      readAloud('你好，这是插件的声音测试。现在能听到我说话吗？')
      return s
    }
    if (!s.id || s.id !== a.id) throw Error('会话变化，请刷新')
    if (a.op === 'replay' && !s.busy) {
      readAloud(s.say || '你好，这是声音测试。你能听到我的声音吗？')
      return s
    }
    if (a.op === 'cancel') {
      epoch++
      discardWarm()
      stop()
      s = { ...s, busy: false }
      post('已停止等待，原聊天可能仍在执行。请勿重复提交。')
      return s
    }
    if (a.op === 'clear') {
      clearTimeout(timer)
      s = { ...s, draft: '', source: '' }
      post(s.live ? '正在听…' : '已清空，可以重新开麦')
      return s
    }
    if (s.busy) throw Error('请先等待当前轮完成')
    if (a.op === 'live' && !s.live) {
      if (micSpawn === spawn && process.platform !== 'win32') {
        post('语音仅支持 Windows')
        return s
      }
      if (s.bound === 'auto') {
        const latest = await focus((await request('list')).agents)
        if (!latest) {
          post('暂时无法定位聊天，请手选聊天再开麦')
          return s
        }
        if (latest !== s.id) {
          post('聊天已切换，点「跟随当前」核对后再开麦')
          return s
        }
      }
      start(panel, v === 'auto')
    }
    if (a.op === 'send' && !pending) {
      clearTimeout(timer)
      launch(v)
    }
    return s
  }
  orca.panels.handle('live.list', list)
  orca.panels.handle('live.do', (a, ctx) => serial(() => action(a, ctx.panel.id)))
}
