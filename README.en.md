# dsh-smarter-prompt

[简体中文](README.md) · [Report an issue](https://github.com/TanHonN/dsh-smarter-prompt/issues)

A DeepSeek Harness (DSH) plugin that turns a rough composer draft into a clearer, actionable prompt. Click **✦** next to the composer to rewrite the draft. You still review and send it yourself.

## Install

In DSH, open **Plugins → Add plugin** and enter the absolute path to a locally built `.tgz`. Or use the CLI, replacing `web` with the profile you want to use:

```sh
dsh plugin --profile web add /absolute/path/to/dsh-smarter-prompt-1.4.1.tgz
```

Restart the target profile. The **✦** appears next to the composer. The plugin uses models already configured in DSH and does not need a separate API key. To uninstall it, use the Plugins page or run `dsh plugin --profile web remove dsh-smarter-prompt`.

## Use the plugin

- **Rewrite a draft:** Click **✦** with text in the composer. Click again to cancel an active rewrite. After a rewrite, you can revert to the previous version, retry from the same input, or iterate on the current result. For a slash command such as `/bugfix`, only the text after the command is rewritten.
- **Choose a method:** Hold **✦** and slide, or open **Plugins → View dsh-smarter-prompt**. **Standard** (the default) organizes the goal, deliverable, and constraints. **Detailed** spells out more steps and acceptance criteria. **Light** mainly removes filler and ambiguity without changing the draft's structure.
- **Answer follow-up questions:** Standard and Detailed ask one question at a time and list any assumptions under **Guessed details** after you skip or reach the limit. Light asks all questions together and leaves gaps marked for review when you skip. **Stardea** can propose answers; web search is off by default and requires a search provider in DSH when enabled.
- **Use a shortcut:** Press the left and right Shift keys together while the composer or star is focused. Record and save another binding in plugin settings, save an empty binding to disable it, or restore the default. Custom bindings support Ctrl, Alt, or Command plus a letter or digit, with optional Shift.
- **Switch sessions:** The result stays with the session where you started the rewrite. When you return, the result is applied automatically only if the draft and attachments are unchanged. Otherwise, apply or discard it explicitly. On DSH versions with the relevant slot, the source session's sidebar row shows a spinner during the rewrite or a speech bubble while waiting for an answer. The icon disappears when the rewrite ends. Blank rows have no slot; row actions may temporarily replace the icon on hover, focus, or while the row menu is open.
- **Get next-step suggestions:** With an empty composer after the agent replies, **✦** opens two suggestions. Picking one fills the draft. Automatic suggestions are off by default and, when enabled, make an extra model call after each reply.

A rewrite can use images and some file contents attached to the draft. When a request is short or refers to earlier discussion, the rewrite model may also receive recent conversation messages and images, older messages retrieved by session lookup, and workspace knowledge. The settings limit session lookup rounds. The status bar shows token usage when the provider reports it.

## Settings

Open **Plugins → View dsh-smarter-prompt** to configure the method, shortcut, question limit, session lookup, Stardea, and automatic suggestions. Choose one of two model sources for rewrites:

- **Conversation model:** By default, use the session's explicitly selected reasoning effort if supported, otherwise the model default. To override it, choose `low`, `medium`, `high`, `xhigh`, or `max`. An unsupported choice falls back for that request without changing the saved preference. The status bar shows the effort used or why it fell back.
- **Dedicated model:** Select a separate provider, model, and reasoning effort. Conversation model settings do not affect it.

### Advanced configuration

A profile override in `cordis.patch.yml` replaces the entire plugin config. The example shows some defaults; preserve any other fields you want to keep when editing an existing override:

```yaml
- id: dsh-smarter-prompt
  config:
    lightMaxRatio: 2
    standardMaxRatio: 0    # 0 means no length limit
    maxTokens: 32000
    timeoutMs: 180000
    contextTurns: 3        # 0 omits recent context
    knowledgeChars: 4000   # 0 disables reading workspace knowledge
    conversationReasoningEffort: follow
```

The legacy `reasoningEffort` field still applies to next-step suggestions that use the conversation model. To customize the instructions, put a same-named Markdown file in `$DSH_HOME/dsh-smarter-prompt/prompts/` (see the [bundled prompts](prompts/)).

If `SMARTER-PROMPT.md` already exists at the workspace root, the plugin can pass up to `knowledgeChars` characters from it to the model as context for rewrites and next-step suggestions. The plugin does not create, update, migrate, or delete this file. Both features work without it.

### Local API

DSH's web server serves the `/dsh-smarter-prompt/api/` routes. `GET config` reads settings. `POST improve` starts a rewrite with `text` and optional `sessionId`, `mode`, `attachments`, and `interactive`. If an interactive rewrite returns `ask`, use `POST stardea` for candidate answers, `POST answer` to answer (an empty list skips), or `POST cancel` to stop. Use the same `runId` for those requests. `POST suggest` takes `sessionId` and a `request` of `get` or `more`.

## Migrate from dsh-smart-prompt

The packages use separate plugin IDs and settings. Installing this plugin does not take over, delete, or automatically copy the original plugin's settings.

1. Back up your profile's `cordis.patch.yml`, keep the original plugin installed, and add `dsh-smarter-prompt`.
2. Copy only the `config` fields you want to retain to the override for `id: dsh-smarter-prompt`. Do not copy the original `name` or insert a duplicate entry. The original release did not have the new conversation reasoning or shortcut preferences; omitted settings use the new defaults.
3. Copy custom prompts to the new directory only if you want to reuse them. No workspace note migration is required; this plugin does not read or modify the original plugin's `SMART-PROMPT.md`. Update any API clients to use the new prefix.
4. Disable the original on the Plugins page and verify the new settings and button. Both packages can be installed in one profile, but enabling both shows two sets of composer controls and the default shortcut can trigger both. Use one at a time in the same profile, or try them in separate profiles.

## Build from source

Use Node.js 22.18+ (22.x) or 24.11+, and pnpm 11. Building does not require a local DSH installation.

```sh
pnpm install --frozen-lockfile
pnpm run build
pnpm run typecheck:client
pnpm run build:client
pnpm test
npm pack --ignore-scripts
```

## Maintenance and license

Use this project's [issue tracker](https://github.com/TanHonN/dsh-smarter-prompt/issues) for bugs and suggestions. Source repository: [Arrosam/dsh-smart-prompt](https://github.com/Arrosam/dsh-smart-prompt). Licensed under [MIT](LICENSE).
