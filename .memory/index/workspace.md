# 工作区索引

工作区根目录是 `dsh-easy-prompt` 的 Git 检出目录。

| 路径 | 用途 |
| --- | --- |
| [README.md](../../README.md)、[README.en.md](../../README.en.md) | 插件使用、配置和开发命令。 |
| [.github/workflows/ci.yml](../../.github/workflows/ci.yml)、[.github/workflows/release.yml](../../.github/workflows/release.yml) | 常规与可复用 CI 验证；版本标签触发的打包、GitHub Release 和 npm OIDC 发布。 |
| [screenshots.json](../../screenshots.json)、[assets/screenshots/](../../assets/screenshots/) | dshmarket 使用的输入框灵感、补全和多草稿 GIF 素材。 |
| [package.json](../../package.json)、[cordis.patch.yml](../../cordis.patch.yml) | 包入口和 DSH bundle 注册。 |
| [src/](../../src/)、[src/client/](../../src/client/)、[prompts/](../../prompts/)、[prompts/new/](../../prompts/new/) | Host 与 Client 代码、共享提示词，以及 Standard、Plan、Argument 和原生追问问题的模板。 |
| [test/](../../test/)、[lib/](../../lib/) | 回归测试套件，以及安装和测试使用的受版本控制构建产物。 |
| [.tmp/](../../.tmp/) | 仅供本地使用的资料。`test-packages/` 保存可复用的本地测试包，`verification/` 保存过去的检查和实验材料。 |

根目录原有的 `SMART-PROMPT.md` 和改名后的 `SMARTER-PROMPT.md` 属于本地工作区笔记，不是仓库源码或项目记忆；如果它们存在于当前检出目录中，也应排除在项目资料之外。
