import { assert, mount, mockHost, test } from 'orca/testing'
import * as panel from './panel'
import { initial } from './protocol'
test('follow remains clickable with an unsent transcript', async () => {
  const draft = '现在可以开启自由对话了吗'
  let carried = ''
  const host = mockHost({
    requests: {
      'live.list': () => [
        { label: 'A', value: 'a' },
        { label: 'B', value: 'b' },
      ],
      'live.do': (a) => {
        if (a.op === 'follow') carried = a.draft || ''
        return { ...initial, id: a.op === 'follow' ? 'b' : 'a', draft }
      },
    },
  })
  const view = await mount(panel, { host })
  await view.press({ text: '跟随当前' })
  assert.equal(carried, draft)
  assert.deepEqual(view.errors, [])
  await view.unmount()
})
test('acknowledge the worker challenge even if it differs from the UI instance id', async () => {
  const calls: string[] = []
  const host = mockHost({
    requests: {
      'live.list': () => [],
      'live.do': ({ op, value }) => {
        calls.push(op + ' ' + value)
        return initial
      },
    },
  })
  const view = await mount(panel, { host })
  await view.post('live.ping', { id: 'worker-generated-nonce' })
  assert.equal(calls.includes('pulse worker-generated-nonce'), true)
  await view.unmount()
})
