# dsh-smarter-prompt

[English](README.en.md) · [问题反馈](https://github.com/TanHonN/dsh-smarter-prompt/issues)

用于 DeepSeek Harness（DSH）的提示词增强插件。点击输入框旁的 **✦**，将草稿改写为更清晰、可执行的提示词。改写结果仍是草稿，由你检查并发送。

## 安装

使用本地打包的 `.tgz`：打开 DSH 的 **插件 → 添加插件**，输入安装包的绝对路径。也可通过命令行安装到指定配置；将 `web` 换成目标配置名：

```sh
dsh plugin --profile web add /absolute/path/to/dsh-smarter-prompt-1.4.1.tgz
```

重启目标配置后，输入框旁会出现 **✦**。插件使用 DSH 中已有的模型配置，无须单独设置 API 密钥。卸载时，可在插件页移除，或运行 `dsh plugin --profile web remove dsh-smarter-prompt`。

## 使用

- **改写草稿**：输入内容后点击 **✦**。再点一次可取消进行中的改写。完成后可撤回上一版、从同一起点重试，或继续优化当前版本。以 `/bugfix` 等斜杠命令开头时，只改写命令后的文字。
- **选择方式**：按住 **✦** 滑动，或在 **插件 → 查看 dsh-smarter-prompt** 中切换。**标准**（默认）整理目标、交付物和约束；**详细**进一步明确步骤与验收细节；**轻量**保留原结构，主要清理冗余和歧义。
- **回答追问**：标准和详细方式逐条追问；达到上限或主动跳过后，未解决的缺口会列入「猜测补充」，请在发送前核对。轻量方式集中提问，跳过时保留待确认项。**星念（Stardea）**可提供候选答案；默认不搜索网页，启用网页搜索还需要 DSH 已配置搜索服务。
- **快捷键**：默认同时按左、右 Shift，相当于点击 **✦**，仅在输入框或星标获得焦点时生效。可在插件设置中录制新组合并保存；清空后保存可关闭，恢复默认后保存可重新启用。自定义支持 Ctrl、Alt 或 Command 加字母或数字，可再加 Shift。
- **切换会话**：结果留在启动改写的会话。返回时，只有草稿与附件都未改动才自动回填；否则可选择应用结果或丢弃，不会自动发送。在支持相应插槽的 DSH 中，来源会话的侧栏显示运转图标或静态的等待回答图标，改写结束后消失。空白会话无此插槽；悬停、聚焦或打开菜单时，行操作可能暂时替换图标。
- **下一步建议**：Agent 完成回复后，若输入框为空，**✦**会打开两条建议；选择后填入草稿。自动建议默认关闭，开启后每次回复会额外调用一次模型。

改写时可使用随草稿发送的图片和部分附件内容。遇到依赖上文或很短的请求时，也可能向改写模型提供近期会话消息、图片、检索到的旧消息和工作区知识。在插件设置中可限制会话检索轮次。状态栏在供应方提供数据时显示 Token 用量。

## 设置

打开 **插件 → 查看 dsh-smarter-prompt**。可设置改写方式、快捷键、追问上限、会话检索轮次、星念和自动建议。改写模型有两种选择：

- **会话模型**：默认跟随会话的显式推理强度；没有可用值时使用模型默认值。也可指定 `low`、`medium`、`high`、`xhigh` 或 `max`。不受支持的固定值会在当次请求回退，不会改写保存的选择。状态栏显示实际用值或回退原因。
- **专用模型**：单独选择供应方、模型及推理强度，不受会话模型设置影响。

### 高级配置

可在目标配置的 `cordis.patch.yml` 覆盖整个插件配置。以下是部分字段及其默认值；修改现有条目时保留仍需使用的字段：

```yaml
- id: dsh-smarter-prompt
  config:
    lightMaxRatio: 2
    standardMaxRatio: 0    # 0 表示不设长度上限
    maxTokens: 32000
    timeoutMs: 180000
    contextTurns: 3        # 0 表示不附带近期上下文
    knowledgeChars: 4000   # 0 表示不读取工作区知识
    conversationReasoningEffort: follow
```

`reasoningEffort` 旧字段仍用于走会话模型的下一步建议。自定义指令可将同名 Markdown 文件放在 `$DSH_HOME/dsh-smarter-prompt/prompts/`（见 [内置指令](prompts/)）。

如果工作区根目录已有 `SMARTER-PROMPT.md`，插件可在改写和生成下一步建议时将其中的笔记作为模型上下文，最多读取 `knowledgeChars` 个字符。插件不会创建、更新、迁移或删除该文件；没有该文件也能正常使用。

### 本地 API

DSH 的 Web 服务承载 `/dsh-smarter-prompt/api/` 路由。`GET config` 查询配置；`POST improve` 用 `text` 发起改写，可传 `sessionId`、`mode`、`attachments` 和 `interactive`。交互式改写返回 `ask` 时，用 `POST stardea` 生成候选答案，`POST answer` 提交答案（空列表跳过），或 `POST cancel` 取消；这些请求使用同一次改写的 `runId`。`POST suggest` 用 `sessionId` 和 `request` 获取（`get`）或追加（`more`）下一步建议。

## 从 dsh-smart-prompt 迁移

新旧插件是不同的软件包和配置条目。安装新版不会接管、删除或自动复制旧设置。

1. 备份目标配置的 `cordis.patch.yml`，保留旧插件，先安装 `dsh-smarter-prompt`。
2. 只把想继承的 `config` 字段复制到 `id: dsh-smarter-prompt` 的覆盖条目；不要复制旧包的 `name` 或另行插入已存在的条目。原版没有新版的会话推理强度与快捷键设置，未指定的字段使用新版默认值。
3. 按需复制自定义指令到新目录。工作区笔记无需迁移；新版不会读取或改动旧版的 `SMART-PROMPT.md`。调用方也需切换到新的 API 前缀。
4. 在插件页停用旧插件，再验证新版的设置和按钮。同一配置可以安装两者；若同时启用，会出现两组输入框控件，默认快捷键也可能同时触发。建议同一配置只启用其中一个，或分别在不同配置中试用。

## 从源码构建

使用 Node.js 22.18+（22.x）或 24.11+，以及 pnpm 11。构建不需要本机安装 DSH。

```sh
pnpm install --frozen-lockfile
pnpm run build
pnpm run typecheck:client
pnpm run build:client
pnpm test
npm pack --ignore-scripts
```

## 维护与许可

问题与建议请提交到 [本项目的 Issues](https://github.com/TanHonN/dsh-smarter-prompt/issues)。来源仓库：[Arrosam/dsh-smart-prompt](https://github.com/Arrosam/dsh-smart-prompt)。本项目采用 [MIT 许可证](LICENSE)。
