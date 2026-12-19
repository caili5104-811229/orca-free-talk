import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'
test('a stale challenge cannot open a device and stop cancels pending start', async () => {
  const w = await mountWorker(
    {
      default: (api: any) =>
        main.attach(api, async () => ({
          agents: [{ orcaSessionId: 'a', hostId: 'local', kind: 'chat' }],
        })),
    },
    { host: mockHost() },
  )
  await w.request('live.do', { op: 'bind', value: 'a' })
  const s = await w.request('live.do', { op: 'live', id: 'a', value: 'auto' })
  assert.equal(s.live, true)
  assert.equal(
    (await w.request('live.do', { op: 'pulse', value: 'stale' })).status,
    '正在确认面板连接…',
  )
  assert.equal((await w.request('live.do', { op: 'stop' })).live, false)
  await w.deactivate()
})
test('starts with mic off and no binding when no target is identified', async () => {
  const worker = await mountWorker(
    {
      default: (api: any) => main.attach(api, async () => ({ agents: [] })),
      deactivate: main.deactivate,
    },
    { host: mockHost() },
  )
  const s = await worker.request('live.do', { op: 'state' })
  assert.equal(s.live, false)
  assert.equal(s.id, '')
  await worker.deactivate()
})

import { PassThrough } from 'node:stream'
import { EventEmitter } from 'node:events'
test('two hands-free turns, interruption, uncertain draft and voice stop without recording', async () => {
  const stdout = new PassThrough()
  let killed = false,
    interrupted = 0,
    sent = 0,
    token = ''
  const audio: string[] = []
  const fakeMic: any = () =>
    Object.assign(new EventEmitter(), {
      stdout,
      stdin: new PassThrough(),
      stderr: new PassThrough(),
      kill() {
        killed = true
        stdout.end()
      },
    })
  const request = async (op: string, id: string, input: string) => {
    if (op === 'list') return { agents: [{ orcaSessionId: 'a', hostId: 'local', kind: 'chat' }] }
    if (op === 'send') {
      sent++
      token = JSON.parse(input.split('格式为 ')[1].split('\n')[0]).turn
      return {}
    }
    return {
      orcaSessionId: id,
      entries: [
        {
          kind: 'message',
          role: 'assistant',
          text: JSON.stringify({ turn: token, say: '回答' + sent }),
        },
      ],
    }
  }
  const w = await mountWorker(
    {
      default: (api: any) =>
        main.attach(
          api,
          async (...a) => request(a[0], a[1], a[2]),
          1,
          (text) => {
            audio.push(text)
            return () => {
              interrupted++
            }
          },
          undefined,
          fakeMic,
        ),
      deactivate: main.deactivate,
    },
    { host: mockHost() },
  )
  const emit = (tag: string, text = '') =>
    stdout.write(tag + ':' + Buffer.from(text).toString('base64') + '\n')
  try {
    await w.request('live.do', { op: 'bind', value: 'a' })
    await w.request('live.do', { op: 'live', id: 'a', value: 'auto' })
    const ping = w.posts.find((p) => p.event === 'live.ping')!.payload as { id: string }
    await w.request('live.do', { op: 'pulse', value: ping.id })
    emit('ready')
    for (const n of [1, 2]) {
      emit('cut')
      if (n === 2) assert.equal(interrupted, 1)
      emit('text', '收到第' + n + '句了吗？')
      for (let i = 0; i < 100 && audio.length < n; i++) await new Promise((r) => setTimeout(r, 10))
      assert.equal(audio.length, n)
    }
    assert.deepEqual(audio, ['回答1', '回答2'])
    emit('draft', '不确定的词')
    const draft = await w.request('live.do', { op: 'state' })
    assert.equal(draft.auto, false)
    assert.equal(draft.draft, '不确定的词')
    emit('text', '关闭麦克风。')
    assert.equal(killed, true)
    assert.equal(sent, 2)
  } finally {
    await w.deactivate()
  }
})
