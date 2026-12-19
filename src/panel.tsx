import {
  atom,
  read,
  set,
  plugin,
  Badge,
  Button,
  Card,
  Heading,
  Row,
  Select,
  Stack,
  Text,
  Textarea,
  Switch,
  type PanelContext,
} from 'orca'
import { initial, type State, type Chat } from './protocol'
const model = atom<State>(initial),
  chats = atom<Chat[]>([]),
  note = atom(''),
  input = atom(''),
  auto = atom(false),
  loading = atom(false)
function sync(s: State) {
  const before = read(model)
  if (before.live && (!s.live || !s.auto)) set(auto, false)
  if (s.draft !== before.draft || s.id !== before.id) set(input, s.draft)
  set(model, s)
}
async function refresh() {
  set(loading, true)
  set(note, '')
  try {
    const data = await plugin.request('live.list')
    set(chats, data)
    if (!data.length) set(note, '没有可用的本机聊天')
  } catch {
    set(note, '无法读取本机聊天，请检查 Orca CLI')
  } finally {
    set(loading, false)
  }
}
async function run(op: string, value = '') {
  const { id, bound } = read(model)
  set(note, '')
  try {
    const r = await plugin.request('live.do', {
      op,
      value,
      id,
      binding: bound || 'manual',
      ...(['bind', 'follow'].includes(op) ? { draft: read(input) } : {}),
    })
    sync(r)
    if (op === 'send' && r.busy) set(input, '')
    if ((op === 'state' || op === 'follow') && r.id && !read(chats).some((c) => c.value === r.id))
      void refresh()
    if (op === 'stop' || op === 'bind') set(auto, false)
  } catch {
    set(note, '操作未完成，请检查会话、版本或权限后重试')
  }
}
export function setup(ctx: PanelContext) {
  ctx.subscriptions.push(
    plugin.on('live.state', sync),
    plugin.on('live.ping', (p) => {
      void plugin
        .request('live.do', { op: read(ctx.visible) ? 'pulse' : 'hidden', value: p.id })
        .catch(() => set(note, '面板连接中断，请重新打开右栏'))
    }),
  )
  void run('state')
  void refresh()
}
export default function Panel() {
  const s = read(model),
    options = read(chats)
  const lock = s.busy || s.live,
    val = read(input)
  return (
    <Stack gap="md">
      <Row justify="between">
        <Heading>自由对话</Heading>
        <Badge tone={s.live ? 'success' : 'neutral'}>{s.live ? '麦克风开启' : '麦克风关闭'}</Badge>
      </Row>
      <Row justify="between">
        <Text muted size="xs">
          {s.bound === 'auto' ? '自动绑定' : s.id ? '手动绑定' : '本机聊天'}
        </Text>
        <Button
          size="sm"
          variant="outline"
          disabled={lock || read(loading)}
          onPress={async () => {
            await refresh()
            await run('follow')
          }}
        >
          跟随当前
        </Button>
        <Button size="sm" variant="ghost" disabled={lock || read(loading)} onPress={refresh}>
          {read(loading) ? '读取中…' : '刷新'}
        </Button>
      </Row>
      {options.length > 0 ? (
        <Select
          label="目标聊天"
          labelHidden
          value={s.id}
          options={[{ label: '选择项目与聊天…', value: 'none', disabled: true }, ...options]}
          disabled={lock}
          placeholder="选择项目与聊天…"
          onChange={(v) => run('bind', v)}
        />
      ) : null}
      {read(note) ? <Text tone="warning">{read(note)}</Text> : null}
      <Card title="Free Talk">
        <Stack gap="sm">
          <Text>{s.say || '想聊什么？开麦说话，或在下方输入。'}</Text>
          <Text size="xs" tone="accent">
            {s.status}
          </Text>
          <Row gap="xs" wrap>
            <Button variant="outline" disabled={s.busy} onPress={() => run('test')}>
              测试声音
            </Button>
            {s.say ? (
              <Button variant="outline" disabled={s.busy} onPress={() => run('replay')}>
                重播
              </Button>
            ) : null}
            <Button variant="ghost" onPress={() => run('mute')}>
              停播
            </Button>
          </Row>
          {s.live ? (
            <Row wrap>
              <Button tone="danger" onPress={() => run('stop')}>
                关闭麦克风
              </Button>
              <Badge>{s.auto ? '连续' : '确认后发送'}</Badge>
            </Row>
          ) : (
            <Stack gap="xs">
              <Switch
                label="连续对话 · 自动发送"
                checked={read(auto)}
                disabled={!s.id || lock}
                onChange={(v) => set(auto, v)}
              />
              <Button
                disabled={!s.id || lock || !!val}
                onPress={() => run('live', read(auto) ? 'auto' : 'manual')}
              >
                开启麦克风
              </Button>
              {val ? (
                <Text size="xs" tone="warning">
                  可带草稿切换聊天。核对目标后发送，或清空后重新开麦。
                </Text>
              ) : null}
            </Stack>
          )}
          <Text muted size="xs">
            本机转写，发送后由所选 Agent 处理，可能执行命令。自动发送前请戴耳机并核对聊天。
          </Text>
          <Textarea
            label="你的问题"
            rows={3}
            maxLength={3500}
            disabled={!s.id || s.busy || (s.live && s.auto)}
            placeholder="说话或输入问题…"
            value={val}
            onChange={(v) => set(input, v)}
          />
          <Row wrap gap="xs">
            {s.busy ? (
              <Button variant="outline" onPress={() => run('cancel')}>
                忽略本轮答复
              </Button>
            ) : (
              <Button disabled={!s.id || !val.trim()} onPress={() => run('send', val)}>
                发送
              </Button>
            )}
            <Button
              variant="ghost"
              disabled={!val}
              onPress={() => {
                set(input, '')
                return run('clear')
              }}
            >
              清空
            </Button>
          </Row>
        </Stack>
      </Card>
      {s.heard ? (
        <Text muted size="xs">
          上一轮 · {s.heard}
        </Text>
      ) : null}
      {s.source ? (
        <Text muted size="xs">
          纠词前 · {s.source}
        </Text>
      ) : null}
      {s.elapsed ? (
        <Text muted size="xs">
          {s.elapsed}
        </Text>
      ) : null}
      {s.terms?.length ? (
        <Text muted size="xs">
          纠错词典 · {s.terms.join('、')}
        </Text>
      ) : null}
    </Stack>
  )
}
