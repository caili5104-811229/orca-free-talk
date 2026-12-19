import { assert, test, mountWorker, mockHost } from 'orca/testing'
import { parse, prompt } from './core'
import { correct, pauseFor, dictionary } from './voice-rules'
import { focusedId } from './focus'
import { attach, deactivate } from './worker'
test('voice execution is available without treating discussion as consent', () => {
  {
    const p = prompt('请按方案修改并跑测试', 'id')
    assert.equal(p.includes('仅讨论'), false)
    assert.equal(p.includes('修改文件并验证'), true)
    assert.equal(p.includes('提问或讨论时直接回答'), true)
    assert.equal(p.includes('遵守原有安全与审批要求'), true)
    assert.equal(p.includes('请按方案修改并跑测试'), true)
  }
})
test('all twelve approved terms work in a fresh session', () => {
  const words = dictionary
  assert.equal(words.length, 12)
  assert.equal(
    correct(
      'CODX、CROW CO、CH G P、LIFE 模式、ORCA、agent、skill、M C P、git hub、py thon、deep seek、sense voice',
      words,
    ),
    'Codex、Claude Code、ChatGPT、Live 模式、Orca、Agent、Skill、MCP、GitHub、Python、DeepSeek、SenseVoice',
  )
  assert.equal(correct('life is good，口袋里有手机', words), 'life is good，口袋里有手机')
})
test('switching chats blocks send but follow carries edited text without resending', async () => {
  let focused = 'a',
    sent = 0
  const agents = ['a', 'b'].map((orcaSessionId) => ({
    orcaSessionId,
    kind: 'chat',
    hostId: 'local',
    agent: 'codex',
  }))
  const request = async (op: string) => {
    if (op === 'send') sent++
    return { agents }
  }
  const w = await mountWorker(
    {
      default: (api: any) =>
        attach(
          api,
          request,
          1,
          () => () => {},
          async () => focused,
        ),
      deactivate,
    },
    { host: mockHost() },
  )
  const a = await w.request('live.do', { op: 'follow' })
  assert.equal(a.id, 'a')
  focused = 'b'
  await w.request('live.do', { op: 'send', id: 'a', value: '现在可以开启了吗' })
  await new Promise((r) => setTimeout(r, 20))
  const pending = await w.request('live.do', { op: 'state' })
  assert.equal(pending.draft, '现在可以开启了吗')
  assert.equal(pending.live, false)
  const b = await w.request('live.do', { op: 'follow', draft: '现在可以开启自由对话了吗' })
  assert.equal(b.id, 'b')
  assert.equal(b.draft, '现在可以开启自由对话了吗')

  assert.equal(sent, 0)
  const back = await w.request('live.do', { op: 'bind', value: 'a', draft: b.draft })
  assert.equal(back.draft, b.draft)
  assert.equal(sent, 0)
  await w.deactivate()
})

test('correction is transcript scoped and respects ordinary words', () => {
  const terms = dictionary
  assert.equal(correct('CODX 还是 CROW CO', terms), 'Codex 还是 Claude Code')
  assert.equal(correct('由口袋开始转成回答', terms), '由Codex开始转成回答')
  assert.equal(correct('把手机放进口袋里看代码', terms), '把手机放进口袋里看代码')
  assert.equal(correct('CODX 还是 CROW CO', []), 'CODX 还是 CROW CO')
  assert.equal(correct('口袋', terms), '口袋')
})
test('complete answers are fast while unfinished phrases get time', () => {
  for (const t of ['我觉得你可以根据我的那个', '我可以随时这样子和', '我把是不是有', '比如说'])
    assert.equal(pauseFor(t) > 2000, true)
  assert.equal(pauseFor('嗯'), 0)
  assert.equal(pauseFor('可以') < 200, true)
})
test('only the active split and verified local chat bind', () => {
  const parts: any = {
    activeWorktreeId: 'w',
    activeGroupIdByWorktree: 'g',
    activeTabTypeByWorktree: 'agent-session',
    tabGroups: [{ id: 'g', worktreeId: 'w', activeTabId: 't' }],
    unifiedTabs: [
      {
        id: 't',
        worktreeId: 'w',
        groupId: 'g',
        executionHostId: 'local',
        contentType: 'agent-session',
        entityId: 'a',
      },
    ],
  }
  const get = (k: string) => parts[k]
  const agent = { hostId: 'local', worktreeId: 'w', kind: 'chat', orcaSessionId: 'a' }
  assert.equal(focusedId(get, [agent]), 'a')
  for (const patch of [
    { kind: 'terminal' },
    { worktreeId: 'other' },
    { hostId: 'remote' },
    { orcaSessionId: 'b' },
  ])
    assert.equal(focusedId(get, [{ ...agent, ...patch }]), '')
  parts.activeGroupIdByWorktree = 'editor'
  assert.equal(focusedId(get, [agent]), '')
})
for (const agent of ['codex', 'claude', 'opencode', 'antigravity']) {
  test(agent + ' simulated free conversation, one audio reply', async () => {
    const id = 'mock-' + agent,
      spoken: string[] = []
    let token = ''
    const request = async (op: string, target?: string, input?: string) => {
      if (op === 'list')
        return { agents: [{ agent, hostId: 'local', kind: 'chat', orcaSessionId: id }] }
      assert.equal(target, id)
      if (op === 'send') {
        token = JSON.parse(input!.split('格式为 ')[1].split('\n')[0]).turn
        return {}
      }
      return {
        orcaSessionId: id,
        entries: [
          {
            kind: 'message',
            role: 'assistant',
            text: JSON.stringify({ turn: token, say: '你好' }),
          },
        ],
      }
    }
    const w = await mountWorker(
      {
        default: (api: any) =>
          attach(api, request, 1, (t) => {
            spoken.push(t)
            return () => {}
          }),
        deactivate,
      },
      { host: mockHost() },
    )
    const bound = await w.request('live.do', { op: 'bind', value: id })

    await w.request('live.do', { op: 'send', id, value: '你好' })
    for (let i = 0; i < 50 && !spoken.length; i++) await new Promise((r) => setTimeout(r, 5))
    const s = await w.request('live.do', { op: 'state' })
    assert.deepEqual(spoken, ['你好'])
    assert.equal(s.busy, false)
    await w.deactivate()
  })
}

test('ignore unrelated replies, malformed payloads and echoed user messages', () => {
  const entry = (turn: string, say: string, role = 'assistant') => ({
    kind: 'message',
    role,
    text: JSON.stringify({ turn, say }),
  })
  const reply = parse(
    [
      entry('one', '正确'),
      entry('one', '回声', 'user'),
      entry('two', '迟到'),
      entry('one', ' '),
      entry('one', 'x'.repeat(501)),
      { kind: 'message', role: 'assistant', text: '...' },
    ],
    'one',
  )
  assert.deepEqual(reply, { say: '正确' })
})
test('do not start a microphone when focus changed', async () => {
  let focus = 'a'
  const agents = ['a', 'b'].map((orcaSessionId) => ({
    orcaSessionId,
    kind: 'chat',
    hostId: 'local',
  }))
  const w = await mountWorker(
    {
      default: (api: any) =>
        attach(
          api,
          async () => ({ agents }),
          1,
          () => () => {},
          async () => focus,
        ),
      deactivate,
    },
    { host: mockHost() },
  )
  await w.request('live.do', { op: 'follow' })
  focus = 'b'
  const s = await w.request('live.do', { op: 'live', id: 'a', value: 'auto' })
  assert.equal(s.live, false)
  assert.equal(s.auto, false)
  assert.equal(s.id, 'a')
  await w.deactivate()
})
test('send failure keeps draft and never retries', async () => {
  let sent = 0
  const request = async (op: string) => {
    if (op === 'send') {
      sent++
      throw Error('uncertain')
    }
    return { agents: [{ orcaSessionId: 'a', kind: 'chat', hostId: 'local' }] }
  }
  const w = await mountWorker(
    { default: (api: any) => attach(api, request), deactivate },
    { host: mockHost() },
  )
  await w.request('live.do', { op: 'bind', value: 'a' })
  await w.request('live.do', { op: 'send', id: 'a', value: '你好' })
  await new Promise((r) => setTimeout(r, 30))
  const s = await w.request('live.do', { op: 'state' })
  assert.equal(s.draft, '你好')
  assert.equal(s.busy, false)
  assert.equal(sent, 1)
  await w.deactivate()
})
test('manual binding excludes remote agents and terminals', async () => {
  const agents = [
    { orcaSessionId: 'a', kind: 'chat', hostId: 'local' },
    { orcaSessionId: 'b', kind: 'chat', hostId: 'remote' },
    { orcaSessionId: 'c', kind: 'terminal', hostId: 'local' },
  ]
  const w = await mountWorker(
    { default: (api: any) => attach(api, async () => ({ agents })), deactivate },
    { host: mockHost() },
  )
  const list = await w.request('live.list')
  assert.deepEqual(
    list.map((x) => x.value),
    ['a'],
  )
  await w.deactivate()
})
