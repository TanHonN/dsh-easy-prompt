# dsh-easy-prompt

[简体中文](README.md) · [Report an issue](https://github.com/TanHonN/dsh-easy-prompt/issues)

A DeepSeek Harness (DSH) plugin that turns a rough composer draft into a clearer, actionable prompt. Click **✦** next to the composer to rewrite the draft, or use the paper plane to improve and send it.

## Install

In DSH Desktop, open **Plugins → Add plugin** and enter the absolute path to a locally built `.tgz`. For a CLI-managed DSH Web installation, add the same archive to the target profile, replacing `web` with its name:

```sh
dsh plugin --profile web add /absolute/path/to/dsh-easy-prompt-0.1.0.tgz
```

Check that the plugin is enabled in the target profile. After a restart, **✦** appears next to the composer. The plugin uses models already configured in DSH and does not need a separate API key. To uninstall it, use the Plugins page or run `dsh plugin --profile web remove dsh-easy-prompt` for a CLI-managed profile, replacing the profile name as above.

## Use the plugin

- **Rewrite a draft:** Click **✦** with text in the composer. Click again to cancel an active rewrite. After a rewrite, you can revert to the previous version, retry from the same input, or iterate on the current result. For a slash command such as `/bugfix`, only the text after the command is rewritten.
- **Manage multiple drafts:** Off by default. In **Plugins → View dsh-easy-prompt**, enable **Enable multiple drafts** in **Inspiration and display** and save to show previews above the composer, with at least two draft slots. **Load** saves the current input and switches drafts; edits continue to autosave. **Insert** adds a draft at the current caret without switching the active draft. Each row can also send or delete its draft; only accepted sends remove the item. Turning the setting off hides the list but keeps saved drafts. Loading and sending preserve DSH-native slash commands and `@` references; when the current composer has an uploaded file or image, loading another draft and sending from the list are disabled.
- **Improve and send.** Click the paper plane to improve the draft and submit the result through DSH. If the agent is replying, DSH queues it for the next turn. Either half cancels an improvement in progress. The plane is disabled for an empty draft. Use the DSH send button for slash commands, inline references, and quote blocks. Turn off **Enable improve and send** and save to show only the star and send improved drafts manually.
- **Choose a method:** Hold **✦** and slide, or open **Plugins → View dsh-easy-prompt**. **Standard** (the default) organizes the goal, deliverable, and constraints. **Detailed** spells out more steps and acceptance criteria. **Light** mainly removes filler and ambiguity without changing the draft's structure.
- **Answer follow-up questions:** Standard and Detailed ask one question at a time and list any assumptions under **Guessed details** after you skip or reach the limit. Light asks all questions together and leaves gaps marked for review when you skip. The **Complete** button by a question can suggest candidate answers; web search is off by default and requires a search provider in DSH when enabled.
- **Use a shortcut:** Record or clear bindings in the plugin’s **Keyboard shortcuts** panel, then save to apply changes. **Improve** defaults to `Ctrl + P` and **Improve and send** defaults to `Ctrl + Shift + P`. **Revert**, **Retry**, and **Iterate** are unbound by default and work only while their corresponding result buttons are visible. Turning off **Enable improve and send** disables its shortcut and keeps its binding. Each of the five bindings must be distinct. Shortcuts work when the composer or a plugin button is focused. Custom bindings support Ctrl, Alt, or Command plus a letter or digit, with optional Shift. Choose a combination that DSH and the operating system do not already use.
- **Switch sessions:** The result stays in the session where you started the rewrite. It is applied automatically only if the original draft and attachments are unchanged; otherwise, choose whether to apply or discard it. Switching sessions or changing the draft or attachments during a rewrite requires you to send the result manually.
- **Read the sidebar status:** On hosts with the relevant slot, a rotating four-point star shows a rewrite in progress and a static yellow four-point star shows that it is waiting for an answer. If the host can also detect which conversation is visible, a successful rewrite while its session is hidden leaves a static green star. The star clears when that conversation is displayed; this does not apply a pending result. Blank session rows have no slot. Row actions may temporarily replace the icon on hover, focus, or while the row menu is open.
- **Inspiration:** After an agent reply, click **✦** with an empty composer to open the inspiration list. Each generation produces up to two prompts; choosing one fills the draft. Automatic inspiration is off by default. Enabling it generates inspiration prompts in the background when an agent reply completes successfully in a top-level session, even if you are viewing another session; this adds a model call.

A rewrite can use images and some file contents attached to the draft. When recent context is enabled, the rewrite normally includes the latest complete exchange; short drafts or drafts that refer to earlier discussion may include more recent exchanges and their images. Session lookup is separate and has its own limit in plugin settings. The status bar shows token usage when the provider reports it.

## Settings

Open **Plugins → View dsh-easy-prompt** to configure the method, shortcut, question limit, session lookup, Completion settings, automatic inspiration, and multiple drafts. **Enable multiple drafts** is off by default; save it on to show the session draft list, or off to hide the list while keeping saved drafts. **Show rewrite status in sidebar** is on by default. Turn it off and save to hide all three sidebar indicators immediately without affecting rewrites, follow-up questions, or pending results. Turning it back on shows active rewrites but does not restore old green stars. Choose one of two model sources for rewrites:

- **Conversation model:** By default, use the session's explicitly selected reasoning effort if supported, otherwise the model default. To override it, choose `low`, `medium`, `high`, `xhigh`, or `max`. An unsupported choice falls back for that request without changing the saved preference. The status bar shows the effort used or why it fell back.
- **Dedicated model:** Select a separate provider, model, and reasoning effort. Conversation model settings do not affect it.

### Advanced configuration

A profile override in `cordis.patch.yml` replaces the entire plugin config. The example shows some defaults; preserve any other fields you want to keep when editing an existing override:

```yaml
- id: dsh-easy-prompt
  config:
    lightMaxRatio: 2
    standardMaxRatio: 0    # 0 means no length limit
    maxTokens: 32000
    timeoutMs: 180000
    contextTurns: 3        # 0 omits recent exchanges from rewrites
    conversationReasoningEffort: follow
```

`contextTurns: 0` does not affect session lookup. Inspiration can still use the latest exchange. The legacy `reasoningEffort` field still applies to inspiration generation that uses the conversation model.

**Custom prompts:** Put a same-named Markdown file in `$DSH_HOME/dsh-easy-prompt/prompts/` (the home directory defaults to `~/.dsh` when `DSH_HOME` is unset). If the override is empty or unreadable, the plugin uses the [bundled prompt](prompts/).

## Local API

The paths below are relative to `/dsh-easy-prompt/api/` on the DSH web server. Send JSON bodies with `POST` requests. HTTP `200` can still contain `ok: false`; check `ok` and the error `code`.

| Request | Parameters and result |
| --- | --- |
| `GET config` | Returns only public settings: `defaultMode`, `modes`, `maxRatio`, and `smartContext`. |
| `POST improve` | Send `text`, with optional `sessionId`, `mode`, `attachments`, and `interactive`. Returns `text` on completion. An `ask: {runId, questions: [{id, question}]}` reply is possible only with `interactive: true` and a non-empty `sessionId`. |
| `POST completion` | Send `{runId, questionId}`. Use the `questions[].id` from the current `ask` as `questionId`. |
| `POST answer` | Send `{runId, answers: [{id, selected, custom}]}`. The `id` identifies the question, `selected` is an array of selected answer texts, and `custom` is a free-text answer. Send `answers: []` to skip. If the reply contains another `ask`, use its new `runId` for subsequent requests until the rewrite returns `text`. |
| `POST cancel` | Send `{runId}` to cancel a rewrite waiting for an answer. |
| `POST inspiration` | Send `sessionId` and a `request` of `get` to retrieve current prompts or `more` to generate additional ones. |

## Migrate from a previous package name

`dsh-smarter-prompt`, the upstream `dsh-smart-prompt`, and `dsh-easy-prompt` each use their own package name and configuration entry. Follow these steps to keep your settings.

1. Back up your profile's `cordis.patch.yml`, keep the previous package installed, and add `dsh-easy-prompt`.
2. Copy the `config` fields you want to retain to the override for `id: dsh-easy-prompt`, keeping the new package's `name`. Omitted settings use the new defaults. You can drop `knowledgeChars`, which belonged to the retired workspace notes feature.
3. If you use custom prompts, copy the files you want from the previous package's `prompts/` directory to the new location above. Update any API clients to use `/dsh-easy-prompt/api/`.
4. Disable the previous package on the Plugins page, then open the new settings page to check your preferences and look for the composer button. To avoid duplicate controls and shortcut actions, enable one package per profile.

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

Use this project's [issue tracker](https://github.com/TanHonN/dsh-easy-prompt/issues) for bugs and prompts. Source repository: [Arrosam/dsh-smart-prompt](https://github.com/Arrosam/dsh-smart-prompt). Licensed under [MIT](LICENSE).
