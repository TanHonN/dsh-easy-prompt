# dsh-smarter-prompt

[简体中文](README.md) · [Report an issue](https://github.com/TanHonN/dsh-smarter-prompt/issues)

A DeepSeek Harness (DSH) plugin that turns a rough composer draft into a clearer, actionable prompt. Click **✦** next to the composer to rewrite the draft. You still review and send it yourself.

## Install

In DSH Desktop, open **Plugins → Add plugin** and enter the absolute path to a locally built `.tgz`. For a CLI-managed DSH Web installation, add the same archive to the target profile, replacing `web` with its name:

```sh
dsh plugin --profile web add /absolute/path/to/dsh-smarter-prompt-1.4.1.tgz
```

Check that the plugin is enabled in the target profile. After a restart, **✦** appears next to the composer. The plugin uses models already configured in DSH and does not need a separate API key. To uninstall it, use the Plugins page or run `dsh plugin --profile web remove dsh-smarter-prompt` for a CLI-managed profile, replacing the profile name as above.

## Use the plugin

- **Rewrite a draft:** Click **✦** with text in the composer. Click again to cancel an active rewrite. After a rewrite, you can revert to the previous version, retry from the same input, or iterate on the current result. For a slash command such as `/bugfix`, only the text after the command is rewritten.
- **Choose a method:** Hold **✦** and slide, or open **Plugins → View dsh-smarter-prompt**. **Standard** (the default) organizes the goal, deliverable, and constraints. **Detailed** spells out more steps and acceptance criteria. **Light** mainly removes filler and ambiguity without changing the draft's structure.
- **Answer follow-up questions:** Standard and Detailed ask one question at a time and list any assumptions under **Guessed details** after you skip or reach the limit. Light asks all questions together and leaves gaps marked for review when you skip. **Stardea** can propose answers; web search is off by default and requires a search provider in DSH when enabled.
- **Use a shortcut:** Press the left and right Shift keys together while the composer or star is focused. Record and save another binding to replace it, clear and save to disable it, or restore and save the default. Custom bindings support Ctrl, Alt, or Command plus a letter or digit, with optional Shift. Choose a combination not already used by DSH or the operating system.
- **Switch sessions:** The result stays in the session where you started the rewrite. It is applied automatically only if the original draft and attachments are unchanged; otherwise, choose whether to apply or discard it. Applying a result does not send it.
- **Read the sidebar status:** On hosts with the relevant slot, a rotating four-point star shows a rewrite in progress and a static yellow four-point star shows that it is waiting for an answer. If the host can also detect which conversation is visible, a successful rewrite while its session is hidden leaves a static green star. The star clears when that conversation is displayed; this does not apply a pending result. Blank session rows have no slot. Row actions may temporarily replace the icon on hover, focus, or while the row menu is open.
- **Get next-step suggestions:** After an agent reply, click **✦** with an empty composer to open suggestions. Each generation produces up to two; picking one fills the draft. Automatic suggestions are off by default. Enabling them adds a model call when an agent reply completes successfully in a top-level session, even if you are viewing another session.

A rewrite can use images and some file contents attached to the draft. When recent context is enabled, the rewrite normally includes the latest complete exchange; short drafts or drafts that refer to earlier discussion may include more recent exchanges and their images. Session lookup is separate and has its own limit in plugin settings. The status bar shows token usage when the provider reports it.

## Settings

Open **Plugins → View dsh-smarter-prompt** to configure the method, shortcut, question limit, session lookup, Stardea, and automatic suggestions. **Show rewrite status in sidebar** is on by default. Turn it off and save to hide all three sidebar indicators immediately without affecting rewrites, follow-up questions, or pending results. Turning it back on shows active rewrites but does not restore old green stars. Choose one of two model sources for rewrites:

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
    contextTurns: 3        # 0 omits recent exchanges from rewrites
    knowledgeChars: 4000   # 0 disables reading workspace notes
    conversationReasoningEffort: follow
```

`contextTurns: 0` does not affect session lookup or workspace notes. Next-step suggestions can still use the latest exchange. The legacy `reasoningEffort` field still applies to next-step suggestions that use the conversation model.

**Custom prompts:** Put a same-named Markdown file in `$DSH_HOME/dsh-smarter-prompt/prompts/` (the home directory defaults to `~/.dsh` when `DSH_HOME` is unset). If the override is empty or unreadable, the plugin uses the [bundled prompt](prompts/).

**Workspace notes:** The plugin looks for `SMARTER-PROMPT.md` in the working directory recorded when the session was created, regardless of later `cd` commands. Rewrites and next-step suggestions can pass up to `knowledgeChars` Unicode code points from the notes to the model. Both features work without the file; the plugin does not create, update, migrate, or delete it.

## Local API

The paths below are relative to `/dsh-smarter-prompt/api/` on the DSH web server. Send JSON bodies with `POST` requests. HTTP `200` can still contain `ok: false`; check `ok` and the error `code`.

| Request | Parameters and result |
| --- | --- |
| `GET config` | Returns only public settings: `defaultMode`, `modes`, `maxRatio`, and `smartContext`. |
| `POST improve` | Send `text`, with optional `sessionId`, `mode`, `attachments`, and `interactive`. Returns `text` on completion. An `ask: {runId, questions: [{id, question}]}` reply is possible only with `interactive: true` and a non-empty `sessionId`. |
| `POST stardea` | Send `{runId, questionId}`. Use the `questions[].id` from the current `ask` as `questionId`. |
| `POST answer` | Send `{runId, answers: [{id, selected, custom}]}`. The `id` identifies the question, `selected` is an array of selected answer texts, and `custom` is a free-text answer. Send `answers: []` to skip. If the reply contains another `ask`, use its new `runId` for subsequent requests until the rewrite returns `text`. |
| `POST cancel` | Send `{runId}` to cancel a rewrite waiting for an answer. |
| `POST suggest` | Send `sessionId` and a `request` of `get` to retrieve current suggestions or `more` to generate additional ones. |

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
pnpm run typecheck
pnpm run typecheck:client
pnpm run build
pnpm run build:client
pnpm test
npm pack --ignore-scripts
```

The host and client build output and type declarations in `lib/` are tracked. Update the relevant artifacts when changing their source. [CI](.github/workflows/ci.yml) rebuilds from an empty output directory and checks for missing, extra, or differing files.

## Maintenance and license

Use this project's [issue tracker](https://github.com/TanHonN/dsh-smarter-prompt/issues) for bugs and suggestions. Source repository: [Arrosam/dsh-smart-prompt](https://github.com/Arrosam/dsh-smart-prompt). Licensed under [MIT](LICENSE).
