<p align="center">
  <img src="https://raw.githubusercontent.com/TanHonN/dsh-easy-prompt/main/assets/icon.svg" alt="dsh-easy-prompt 项目标志" width="88" height="88">
</p>

<h1 align="center">dsh-easy-prompt</h1>

<p align="center">为 DeepSeek Harness（DSH）输入框增强提示词：把粗略草稿改写成清晰、可执行的指令。</p>

<p align="center"><strong>简体中文</strong> · <a href="README.en.md">English</a></p>

<p align="center">
  <a href="https://www.npmjs.com/package/dsh-easy-prompt"><img src="https://img.shields.io/npm/v/dsh-easy-prompt?label=npm" alt="npm 包版本"></a>
  <a href="https://github.com/TanHonN/dsh-easy-prompt/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/TanHonN/dsh-easy-prompt/ci.yml?branch=main&label=CI" alt="CI 状态"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/TanHonN/dsh-easy-prompt" alt="MIT 许可证"></a>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/dsh-easy-prompt">npm 包</a> · <a href="https://github.com/TanHonN/dsh-easy-prompt/releases">GitHub Releases</a> · <a href="https://github.com/TanHonN/dsh-easy-prompt/issues">问题反馈</a>
</p>

<table>
  <tr><th align="center">一键补全</th><th align="center">灵感</th><th align="center">多草稿</th></tr>
  <tr>
    <td><img src="https://raw.githubusercontent.com/TanHonN/dsh-easy-prompt/main/assets/screenshots/completion-flow.gif" alt="一键补全演示" width="300"></td>
    <td><img src="https://raw.githubusercontent.com/TanHonN/dsh-easy-prompt/main/assets/screenshots/inspiration-flow.gif" alt="输入框灵感演示" width="300"></td>
    <td><img src="https://raw.githubusercontent.com/TanHonN/dsh-easy-prompt/main/assets/screenshots/multi-draft-flow.gif" alt="多草稿切换演示" width="300"></td>
  </tr>
</table>

## 安装

需要 DSH `0.4.0-rc.1` 或更新的 0.4 版本；不支持 DSH 0.3 或 0.5（含 0.5 预发布版）。

在 DSH Desktop 中，打开 **插件 → 添加插件**，输入本地 `.tgz` 安装包的绝对路径。使用命令行管理的 DSH Web 时，可将同一个安装包添加到目标配置；把 `web` 换成实际的配置名：

```sh
dsh plugin --profile web add /absolute/path/to/dist/dsh-easy-prompt-0.1.1.tgz
```

在目标配置的插件页确认插件已启用，重启后输入框旁会出现主按钮。插件复用 DSH 中已有的模型配置，无须单独设置 API 密钥。卸载时，在插件页移除，或对命令行管理的配置运行 `dsh plugin --profile web remove dsh-easy-prompt`（同样替换配置名）。

## 使用

- **改写草稿**：输入内容后点击主按钮。再点一次可取消进行中的改写。当前文字与本会话上一次补全写入的结果完全一致时，再点同一个按钮可输入修改意见，例如「保留验收标准，把步骤压成三条」。确认后才开始调整，结果只更新草稿，不发送。失败后，只有正文和附件（含顺序）与原请求一致才能重试；要撤销已写入的改写，使用 DSH 编辑器的原生撤销。以 `/bugfix` 等斜杠命令开头时，只改写命令后的文字。
- **管理多个草稿**：默认关闭。在插件设置的「灵感与显示」中开启「启用多草稿」并保存。输入框中的内容就是当前草稿，不会在上方列表重复显示；列表显示其余草稿。输入框为空时它本身就是唯一空白位，不另加空白行；当前稿有内容且没有其他空白稿时，列表会出现一条可切换的空白位。点列表项目可切换并回到输入框，也可在输入框或草稿列表聚焦时按 `Ctrl + [` 循环切换（末尾回到第一条）；切换前自动保存当前稿。要丢弃草稿，点开后清空输入框；要发送，点开后使用 DSH 原生发送操作，失败时草稿保留。切换会保留 DSH 原生 `/` 命令、`@` 引用、对话引用块和当前页面内各稿自己的附件。不支持恢复原生引用块的宿主仍会保留引用文字。刷新页面或重启 DSH 后，未发送附件不会恢复，需要重新添加。关闭多草稿会隐藏列表，但保留已保存的草稿。
- **补全并发送**：点击右侧纸飞机，补全成功后由 DSH 提交。Agent 正在回复时，消息进入下一轮队列。补全期间，点击任一侧都能取消。空稿时纸飞机禁用；斜杠命令、行内引用和引用块请通过 DSH 的发送按钮提交。关闭并保存「启用补全并发送」后，输入区恢复为单个主按钮，补全结果可留在草稿中供手动发送。
- **选择档位**：鼠标/触控板可悬停主按钮并点击档位；触屏可按住并滑动切换当前会话档位。在 **插件 → 查看 dsh-easy-prompt** 中设置新会话默认档位。可选**标准**（默认）、**计划**和**论证**。当前会话的档位保存在本浏览器，不会改写默认值或影响其他会话。
- **回答追问**：只追问会实质影响任务、且需要用户决定或补充的信息。问题在 DSH 原生提问卡中显示，每轮最多两个，每次补全默认最多五个。可选择卡片给出的选项、自填或跳过。跳过、达到上限、模型不支持工具调用或无法弹卡时，仍会用已确认的信息补全，并保留影响后续行动的未决事项。关闭卡片则取消本次补全。失败后再次补全时，只有正文、修改意见、有序附件和提供给模型的近期会话上下文（含历史图片）都相同，且附件可读取，才会考虑复用答案。如果模型在提问前还用过会话检索，相关检索结果也必须能够核验且保持不变。
- **快捷键**：在插件设置的「快捷键」面板中录制或清除绑定，保存后生效。「补全」默认 `Ctrl + P`，「补全并发送」默认 `Ctrl + Shift + P`，「下一个草稿」默认 `Ctrl + [`。关闭「启用补全并发送」时，该快捷键停用，绑定保留。启用的绑定不能重复；关闭多草稿时，下一个草稿绑定不生效，也不参与冲突检查。快捷键仅在对应输入区、草稿列表或插件按钮聚焦时生效。自定义支持 Ctrl、Alt 或 Command 加字母、数字或 `[`，可再加 Shift。请选择未被 DSH 或系统占用的组合键。
- **切换会话**：只点「补全」时，结果留在原会话，不会发送。点了「补全并发送」后，可以切到其他会话；补全成功且仍符合发送条件时，结果会自动发到原会话，不会发到你切入的会话。若弹出原生提问卡，回答或跳过后，还需等原会话的输入框恢复且通过校验才会发送。检测到草稿或附件变动时，可选择应用或丢弃结果，不会自动发送。
- **补全期间切换草稿**：同一会话内切换到另一份草稿后，即使正文和附件完全相同，本次结果也不会自动覆盖或发送。可手动应用或丢弃结果。
- **在不同端打开同一会话**：桌面端、网页端和不同标签页可分别补全。结果只回填发起端，取消和失败后重试使用的答案也各端独立。DSH 原生提问卡仍可能在多个端显示并被回答或关闭。同一会话已有一张本插件的原生卡时，另一轮若也需要追问，会继续改写而不另弹卡。
- **查看侧栏状态**：在支持相应插槽的 DSH 中，进行中的改写会依次写出文本行并画出向下箭头；等待追问、后台成功待查看和失败分别以问号、勾和叉标记，后三种状态保持静止。如果宿主也能识别当前显示的会话，来源会话显示后会清除成功勾标；这不会替你应用待处理的结果。空白会话没有相应插槽；悬停、聚焦或打开菜单时，行操作可能暂时替换图标。
- **灵感**：输入框为空时，主按钮显示独立的线框灯泡；点击后，有可用回复时打开灵感列表，尚无回复时显示等待说明。面板打开期间图标变为 **×**，关闭后恢复灯泡。输入文字后，图标切回当前补全档位（标准、计划或论证）。每次生成最多两条灵感，选择后填入草稿。自动生成灵感默认关闭。开启后，主会话的 Agent 回复正常完成时会后台生成灵感，即使你不在该会话；这会额外调用模型。右侧纸飞机与侧栏状态图标不随输入框主图标切换。

改写可参考草稿附带的图片和部分文件内容。开启近期上下文时，通常会附带上一轮完整对话；较短或依赖上文的草稿可能带入更多近期对话和相关图片。会话检索是另一路径，可在插件设置中限制检索轮次。供应方返回 Token 用量时，状态栏会显示该数据。

## 设置

打开 **插件 → 查看 dsh-easy-prompt**。可设置补全档位、快捷键、追问上限、会话检索轮次和灵感。**启用多草稿**默认关闭；开启并保存后显示会话草稿列表，关闭后隐藏列表但保留草稿。**显示会话栏改写状态**默认开启；关闭并保存后立即隐藏侧栏状态图标，不影响改写、追问或待处理结果。重新开启会显示仍在进行的任务，但不会恢复已经清除的完成状态。改写模型有两种选择：

- **会话模型**：默认跟随会话的显式推理强度；没有可用值时使用模型默认值。也可指定 `low`、`medium`、`high`、`xhigh` 或 `max`。不受支持的固定值会在当次请求回退，不会改写保存的选择。状态栏显示实际用值或回退原因。
- **专用模型**：单独选择供应方、模型及推理强度，不受会话模型设置影响。

### 高级配置

可在目标配置的 `cordis.patch.yml` 覆盖整个插件配置。以下是部分字段及其默认值；修改现有条目时保留仍需使用的字段：

```yaml
- id: dsh-easy-prompt
  config:
    standardMaxRatio: 0    # 适用于三个档位，0 表示不设长度上限
    maxTokens: 32000
    timeoutMs: 180000
    contextTurns: 3        # 0 表示改写时不附带近期对话
    conversationReasoningEffort: follow
```

`contextTurns: 0` 不影响会话检索。灵感仍可参考最近一轮对话。走会话模型生成灵感时会沿用当前会话的思考强度；若宿主确认模型不支持所选档位，则由模型使用默认设置。

**自定义提示词**：共用提示词放在 `$DSH_HOME/dsh-easy-prompt/prompts/`；补全档位和原生追问提示词放在其 `new/` 子目录。未设置 `DSH_HOME` 时使用 `~/.dsh`。`new/` 中的空白覆盖会按空模板处理，不影响 `discipline.md` 等共用提示词。修改从下一次补全起生效，不会改变正在进行的补全。插件内置的档位与追问模板位于 [`prompts/new/`](prompts/new/)。

## 本地 API

以下路径均相对于 DSH Web 服务的 `/dsh-easy-prompt/api/`。`POST` 请求使用 JSON 请求体。即使 HTTP 状态为 `200`，业务失败也可能返回 `ok: false`；调用方应检查 `ok` 和错误 `code`。

| 请求 | 参数与结果 |
| --- | --- |
| `GET config` | 返回公开设置：`defaultMode`、`modes`、`maxRatio` 和 `smartContext`。档位标识为 `standard`、`plan`、`argument`。 |
| `POST improve` | 传入 `text`，可选 `sessionId`、`mode`、`attachments` 和非空 `feedback`（对 `text` 的修改意见）。完成时返回 `text`。用 `nativeQuestions: true` 请求在所属会话弹出原生卡，请求等待补全完成；需要可交互的所有者连接和存活的主智能体。取消补全时中止原请求。 |
| `POST inspiration` | 传入 `sessionId` 和 `request`：`get` 获取当前建议，`more` 生成更多建议。 |

需要同会话并发补全的 API 调用方，应为每个独立输入框生成不同的 `clientId`（32 个小写十六进制字符），并在该输入框的各次 `improve` 请求中复用。省略该字段的调用仍可补全，但同会话不能借此区分发起端。此字段不授予 DSH 权限，也不能定向原生提问卡。

补全和追问使用同一个 `improve` 请求；回答在 DSH 原生提问卡上提交，取消时中止请求。API 返回的 `defaultMode` 表示新会话默认档位。

## 从源码构建

使用 Node.js 22.18+（22.x）或 24.11+，以及 pnpm 11。构建不需要本机安装 DSH。

```sh
pnpm install --frozen-lockfile
pnpm run typecheck
pnpm run typecheck:client
pnpm run build
pnpm run build:client
pnpm test
mkdir -p dist
npm pack --ignore-scripts --pack-destination dist
```

`lib/` 中的宿主端、客户端产物和类型声明纳入版本控制；修改源码时一并更新相应产物。[CI](.github/workflows/ci.yml) 从空产物目录重建并与仓库内容比对，检查缺失、多余或不一致的文件。

## 发布

首次发布前，先在 npm 包 `dsh-easy-prompt` 的 **Settings → Publishing access → Add trusted publisher** 中添加 GitHub Actions publisher：Organization/user 填 `TanHonN`，Repository 填 `dsh-easy-prompt`，Workflow filename 填 `release.yml`，Environment name 留空（如填写环境，则需与发布 job 的 GitHub Environment 一致）。无需配置 npm token 或 GitHub secret。

发布新版本时，将 `package.json` 中的版本与标签保持一致，然后推送 `v<版本号>` 标签。独立的 Release workflow 会先调用 CI 验证，再打包并创建或更新 GitHub Release，最后使用同一份 `.tgz` 通过 npm Trusted Publishing 的 OIDC 发布到 npm。预发布版本会标记为 GitHub prerelease，并使用 npm `next` dist-tag，正式版本使用 `latest`。npm 发布 job 仅获得 `id-token: write`，并在发布前校验包版本；重跑时若 npm 上已有完全相同的 tarball 会跳过，若完整性不同则失败。

## 维护与许可

问题与建议请提交到 [本项目的 Issues](https://github.com/TanHonN/dsh-easy-prompt/issues)。来源仓库：[Arrosam/dsh-smart-prompt](https://github.com/Arrosam/dsh-smart-prompt)。本项目采用 [MIT 许可证](LICENSE)。
