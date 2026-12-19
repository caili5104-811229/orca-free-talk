export const dictionary = [
  'Codex',
  'Claude Code',
  'ChatGPT',
  'Live',
  'Orca',
  'Agent',
  'Skill',
  'MCP',
  'GitHub',
  'Python',
  'DeepSeek',
  'SenseVoice',
]
export function correct(raw: string, terms: string[]) {
  let t = raw
  if (terms.includes('Codex')) {
    t = t.replace(/\b(?:codx|code\s*x|codex)\b/gi, 'Codex')
    if (
      /(?:调用|模型|助手|智能体|编程|生成|回答|插件|代码|切换|Claude|Orca|Agent)/i.test(raw) &&
      !/(?:衣服|裤|装进|放进|掏|口袋里|书包|钱包|手机|口袋妖怪)/.test(raw)
    )
      t = t.replace(
        /口袋(?=开始|生成|模型|回答|来写|助手|进行|转成)|(?<=调用|切换到)口袋/g,
        'Codex',
      )
  }
  if (terms.includes('Claude Code'))
    t = t.replace(/\b(?:crow\s*co|cloud\s*code|claude\s*code)\b/gi, 'Claude Code')
  if (terms.includes('Orca')) t = t.replace(/\borca\b/gi, 'Orca')
  if (terms.includes('SenseVoice')) t = t.replace(/\bsense\s*voice\b/gi, 'SenseVoice')
  if (terms.includes('ChatGPT'))
    t = t.replace(/\b(?:chat\s*g\s*p\s*t|ch\s+g\s+p(?:\s+t)?)\b/gi, 'ChatGPT')
  if (terms.includes('Live')) {
    t = t.replace(/\blive\b/gi, 'Live')
    if (/ChatGPT|语音|对话|插件|实时/i.test(t))
      t = t.replace(/\blife\b(?=\s*(?:模式|访谈|语音))/gi, 'Live')
  }
  if (terms.includes('Agent')) t = t.replace(/\bagent\b/gi, 'Agent')
  if (terms.includes('Skill')) t = t.replace(/\bskill\b/gi, 'Skill')
  if (terms.includes('MCP')) t = t.replace(/\bm\s*c\s*p\b/gi, 'MCP')
  if (terms.includes('GitHub')) t = t.replace(/\bgit\s*hub\b/gi, 'GitHub')
  if (terms.includes('Python')) t = t.replace(/\bpy\s*thon\b/gi, 'Python')
  if (terms.includes('DeepSeek')) t = t.replace(/\bdeep\s*seek\b/gi, 'DeepSeek')
  return t
}
export function pauseFor(text: string) {
  const t = text.trim().replace(/[，。！？、\s,.!?]+$/g, '')
  if (/^(嗯+|呃+|啊+|那个|就是|然后|让我想想)$/.test(t)) return 0
  if (
    /(?:那个|这个|我觉得|我想|根据|因为|然后|比如说?|还有|可以随时和|这样子和|是不是有|我的|但是|如果|以及|或者|就是|呃|嗯|的话我|我想问一下|比如说我|需要把|我希望|把它|跟|和|把|由)$/.test(
      t,
    )
  )
    return 2600
  return /[吗呢吧么？?]$/.test(text.trim()) || /^(好|好的|可以|听到了|没问题|通过|对|是的)$/.test(t)
    ? 160
    : 360
}
