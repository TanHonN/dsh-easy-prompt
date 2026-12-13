# dsh-easy-prompt

[English](README.en.md) · [问题反馈](https://github.com/TanHonN/dsh-easy-prompt/issues)

用于 DeepSeek Harness（DSH）的提示词增强插件。输入框旁的 **✦** 将草稿改写为更清晰、可执行的提示词，右侧纸飞机可以补全并发送。

## 安装

在 DSH Desktop 中，打开 **插件 → 添加插件**，输入本地 `.tgz` 安装包的绝对路径。使用命令行管理的 DSH Web 时，可将同一个安装包添加到目标配置；把 `web` 换成实际的配置名：

```sh
dsh plugin --profile web add /absolute/path/to/dsh-easy-prompt-0.1.0.tgz
```

在目标配置的插件页确认插件已启用，重启后输入框旁会出现 **✦**。插件复用 DSH 中已有的模型配置，无须单独设置 API 密钥。卸载时，在插件页移除，或对命令行管理的配置运行 `dsh plugin --profile web remove dsh-easy-prompt`（同样替换配置名）。

## 使用

- **改写草稿**：输入内容后点击 **✦**。再点一次可取消进行中的改写。完成后可撤回上一版、从同一起点重试，或继续优化当前版本。以 `/bugfix` 等斜杠命令开头时，只改写命令后的文字。
- **管理多个草稿**：默认关闭。在插件设置的「灵感与显示」中开启「启用多草稿」，保存后输入框上方会显示待发送草稿预览，并至少保留两个草稿位。选中「载入」后，当前输入会自动保存到原草稿，后续编辑也自动保存；「插入」会在当前光标处追加内容而不切换正在编辑的草稿。每行还可直接发送或删除；发送成功才会移除对应草稿。关闭开关会隐藏列表但保留草稿。载入和发送会保留 DSH 原生 `/` 命令与 `@` 引用；当前输入框含上传文件或图片时，不能载入其他草稿或从列表发送。
- **补全并发送**：点击右侧纸飞机，补全成功后由 DSH 提交。Agent 正在回复时，消息进入下一轮队列。补全期间，点击任一侧都能取消。空稿时纸飞机禁用；斜杠命令、行内引用和引用块请通过 DSH 的发送按钮提交。关闭并保存「启用补全并发送」后，输入区恢复为单颗星，补全结果可留在草稿中供手动发送。
- **选择方式**：按住 **✦** 滑动，或在 **插件 → 查看 dsh-easy-prompt** 中切换。**标准**（默认）整理目标、交付物和约束；**详细**进一步明确步骤与验收细节；**轻量**保留原结构，主要清理冗余和歧义。
- **回答追问**：标准和详细方式逐条追问；达到上限或主动跳过后，未解决的缺口会列入「猜测补充」，请在发送前核对。轻量方式集中提问，跳过时保留待确认项。追问旁的 **补全** 按钮可生成候选答案；默认不搜索网页，启用网页搜索还需要 DSH 已配置搜索服务。
- **快捷键**：在插件设置的「快捷键」面板中录制或清除绑定，保存后生效。「补全」默认 `Ctrl + P`，「补全并发送」默认 `Ctrl + Shift + P`。「撤回」「重试」「迭代」默认未设置，绑定后仅在对应结果按钮显示时生效。关闭「启用补全并发送」时，该快捷键停用，绑定保留。五项绑定不能重复。快捷键仅在输入框或插件按钮聚焦时生效。自定义支持 Ctrl、Alt 或 Command 加字母或数字，可再加 Shift。请选择未被 DSH 或系统占用的组合键。
- **切换会话**：结果留在发起改写的会话。只有原草稿和附件都未改动时，结果才会自动回填；否则可选择应用或丢弃。切换会话或在补全期间改动草稿与附件后，需要手动发送。
- **查看侧栏状态**：在支持相应插槽的 DSH 中，改写时显示旋转四角星，等待回答时显示静止的黄色四角星。如果宿主也能识别当前显示的会话，改写在来源会话不可见时成功完成，侧栏会留下静态绿星。来源会话真正显示时，绿星清除；这不会替你应用待处理的结果。空白会话没有相应插槽；悬停、聚焦或打开菜单时，行操作可能暂时替换图标。
- **灵感**：Agent 回复完成后，输入框为空时点击 **✦** 可打开灵感列表；每次生成最多两条，选择后填入草稿。自动生成灵感默认关闭。开启后，主会话的 Agent 回复正常完成时会后台生成灵感，即使你不在该会话；这会额外调用模型。

改写可参考草稿附带的图片和部分文件内容。开启近期上下文时，通常会附带上一轮完整对话；较短或依赖上文的草稿可能带入更多近期对话和相关图片。会话检索是另一路径，可在插件设置中限制检索轮次。供应方返回 Token 用量时，状态栏会显示该数据。

## 设置

打开 **插件 → 查看 dsh-easy-prompt**。可设置改写方式、快捷键、追问上限、会话检索轮次、补全候选答案和灵感。**启用多草稿**默认关闭；开启并保存后显示会话草稿列表，关闭后隐藏列表但保留草稿。**显示会话栏改写状态**默认开启；关闭并保存后立即隐藏三种侧栏图标，不影响改写、追问或待处理结果。重新开启会显示仍在进行的任务，但不会恢复旧绿星。改写模型有两种选择：

- **会话模型**：默认跟随会话的显式推理强度；没有可用值时使用模型默认值。也可指定 `low`、`medium`、`high`、`xhigh` 或 `max`。不受支持的固定值会在当次请求回退，不会改写保存的选择。状态栏显示实际用值或回退原因。
- **专用模型**：单独选择供应方、模型及推理强度，不受会话模型设置影响。

### 高级配置

可在目标配置的 `cordis.patch.yml` 覆盖整个插件配置。以下是部分字段及其默认值；修改现有条目时保留仍需使用的字段：

```yaml
- id: dsh-easy-prompt
  config:
    lightMaxRatio: 2
    standardMaxRatio: 0    # 0 表示不设长度上限
    maxTokens: 32000
    timeoutMs: 180000
    contextTurns: 3        # 0 表示改写时不附带近期对话
    conversationReasoningEffort: follow
```

`contextTurns: 0` 不影响会话检索。灵感仍可参考最近一轮对话。旧字段 `reasoningEffort` 仍用于走会话模型的灵感生成。

**自定义提示词**：将同名 Markdown 文件放在 `$DSH_HOME/dsh-easy-prompt/prompts/`（未设置 `DSH_HOME` 时使用 `~/.dsh`）。覆盖文件为空或无法读取时，使用[内置提示词](prompts/)。

## 本地 API

以下路径均相对于 DSH Web 服务的 `/dsh-easy-prompt/api/`。`POST` 请求使用 JSON 请求体。即使 HTTP 状态为 `200`，业务失败也可能返回 `ok: false`；调用方应检查 `ok` 和错误 `code`。

| 请求 | 参数与结果 |
| --- | --- |
| `GET config` | 只返回公开设置：`defaultMode`、`modes`、`maxRatio` 和 `smartContext`。 |
| `POST improve` | 传入 `text`，可选 `sessionId`、`mode`、`attachments`、`interactive`。完成时返回 `text`。只有同时传入 `interactive: true` 和非空 `sessionId` 才可能返回 `ask: {runId, questions: [{id, question}]}`。 |
| `POST completion` | 传入 `{runId, questionId}`。`questionId` 取自当前追问的 `questions[].id`。 |
| `POST answer` | 传入 `{runId, answers: [{id, selected, custom}]}`，其中 `id` 是问题 ID，`selected` 是选中的候选答案文本数组，`custom` 是自填文本。用 `answers: []` 跳过。若返回新的 `ask`，后续请求使用新一轮的 `runId`，直至返回 `text`。 |
| `POST cancel` | 传入 `{runId}`，取消等待回答的改写。 |
| `POST inspiration` | 传入 `sessionId` 和 `request`：`get` 获取当前建议，`more` 生成更多建议。 |

## 从旧包名迁移

`dsh-smarter-prompt`、上游 `dsh-smart-prompt` 与 `dsh-easy-prompt` 使用各自的包名和配置条目。希望保留旧设置时，可以按以下步骤迁移：

1. 备份目标配置的 `cordis.patch.yml`，保留旧插件，先安装 `dsh-easy-prompt`。
2. 把想继承的 `config` 字段复制到 `id: dsh-easy-prompt` 的覆盖条目，保留新包的 `name`。未指定的字段使用新版默认值。已经停用的工作区笔记功能可移除 `knowledgeChars`。
3. 如有自定义提示词，按需把旧包 `prompts/` 中的自定义文件复制到上面的新目录。API 调用方切换到 `/dsh-easy-prompt/api/`。
4. 在插件页停用旧包，再打开新版设置页核对配置，并检查输入框按钮。每个配置建议只启用一个包，避免重复控件与快捷键。

## 从源码构建

使用 Node.js 22.18+（22.x）或 24.11+，以及 pnpm 11。构建不需要本机安装 DSH。

```sh
pnpm install --frozen-lockfile
pnpm run typecheck
pnpm run typecheck:client
pnpm run build
pnpm run build:client
pnpm test
npm pack --ignore-scripts
```

`lib/` 中的宿主端、客户端产物和类型声明纳入版本控制；修改源码时一并更新相应产物。[CI](.github/workflows/ci.yml) 从空产物目录重建并与仓库内容比对，检查缺失、多余或不一致的文件。

## 维护与许可

问题与建议请提交到 [本项目的 Issues](https://github.com/TanHonN/dsh-easy-prompt/issues)。来源仓库：[Arrosam/dsh-smart-prompt](https://github.com/Arrosam/dsh-smart-prompt)。本项目采用 [MIT 许可证](LICENSE)。
