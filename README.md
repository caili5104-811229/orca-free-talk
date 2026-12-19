# Free Talk · 自由对话

![Free Talk Windows 中文语音](assets/cover.png)

Talk to a local Orca agent chat in Mandarin on Windows. Dictate and review by default, or opt into hands-free turns with spoken replies. The interface is in Simplified Chinese. A trusted worker runs with your user permissions. Transcripts go to the selected chat and may trigger tools. Use headphones and check the destination before enabling automatic sending.

## 第一次使用

需要 Windows、Orca 1.4.314 或更高版本、本机 Orca CLI、已配置的本机 Agent 聊天、麦克风和耳机。请在 Windows 语言设置中安装简体中文语音识别和语音合成功能，并允许桌面应用使用麦克风。默认使用 Windows PowerShell 5.1 和 System.Speech，无需另配模型密钥。

1. 在 Orca 插件市场搜索 Free Talk，核对发布者 caili5104-811229。也可以运行 `orca plugin install caili5104-811229/orca-free-talk@v1.0.0`，或将发布包解压到单独目录，运行 `orca plugin install <解压目录>`。核对来源和完整访问权限后按提示操作。只安装一份，避免重复的侧栏入口。
2. 打开本机聊天，在右栏选择声波图标。核对目标聊天名称和尾号，点「测试声音」检查输出。
3. 点击「开启麦克风」，等待显示「正在听」，试说「用一句话解释什么是游戏引擎」。默认先检查转写，再点「发送」。也可以直接打字。
4. 需要连续聊天时，关麦并清空草稿，开启「连续对话 · 自动发送」，再开麦。停顿后会自动提交，插话可打断播报。若出现「确认后发送」，请核对文字并手动发送，关麦后可重新选择连续模式。
5. 点击「关闭麦克风」或单独说「关闭麦克风」。请确认状态已经变为关闭。隐藏面板后会在下次可见性检查关麦，连接中断时由心跳超时关麦。

## 发送前须知

- 「跟随当前」在开麦和发送前检查活动聊天。切换聊天时请重新核对目标。手选下拉框会固定目标，即使左侧切换，仍发到手选的聊天。
- 自动发送可能提交背景人声、误识别或扬声器回声。请使用耳机，涉及敏感信息和重要操作时保持手动确认。明确的语音开发指令可让 Agent 执行命令或改动文件，原聊天权限及审批仍适用。关闭麦克风、停止朗读和忽略答复都不能撤销已提交的指令。
- 插件要求简短中文 JSON 回复，按本轮随机标识匹配朗读内容。若 Agent 不遵循格式、未响应或正在排队，请回到原聊天核对。发送失败或等待超时不会自动重试。

## 权限和数据

这是完整访问权限的 trusted-worker 插件。它使用 Orca CLI 枚举本机聊天、发送转写及回复格式说明、轮询目标聊天最近 10 条记录。为识别当前分屏，插件只读查询本机 Orca 配置数据库的工作区布局。多配置或布局不兼容时请手选聊天。插件不会向终端或配对的远程聊天提交消息。

录音和合成在本机处理。插件不保存音频文件，不写入访谈计划，无遥测。草稿和回答由运行中的插件暂存。已发送的文字会进入 Orca 聊天，可能经 Agent 转发给模型服务商并产生费用。CLI 参数可能被本机进程监控记录，请勿口述密码或令牌。卸载插件不会清除聊天记录。

## 语音排查

- 不出声时检查默认输出设备和简体中文合成语音。无法听写时检查输入设备、桌面应用麦克风权限、简体中文语音识别及 Windows PowerShell 可用性。
- 可选 SenseVoice 支持沿用本机已有的独立环境。插件仅在下列三个文件都存在时优先调用该 Python 环境，请只使用可信来源。未配齐时使用 Windows 听写，插件不会下载或安装任何依赖。

```text
%LOCALAPPDATA%/LiveInterviewSpeech/
  env/Scripts/python.exe
  sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09/model.int8.onnx
  sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09/tokens.txt
```

已测试 Python 3.12、sherpa-onnx 2.0.4、numpy 2.5.5、sounddevice 0.5.6、webrtcvad-wheels 2.0.14.post1。第三方模型及依赖不随包发布，使用前请查看其各自许可。

## 开发验证

在 Windows 上使用 Orca CLI 和 Node.js 运行以下命令。测试使用模拟聊天和音频流，不打开真实麦克风，不向真实 Agent 发消息。

```text
orca plugin validate .
orca plugin test .
orca plugin check .
```

可选执行 `orca plugin types .` 生成本机编辑器类型。插件不需要编译或安装 npm 运行依赖。

## License

[MIT](LICENSE) · Copyright © 2026 caili5104-811229
