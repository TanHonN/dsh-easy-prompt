# dsh-easy-prompt

[简体中文](README.md) · [Report an issue](https://github.com/TanHonN/dsh-easy-prompt/issues)

A DeepSeek Harness (DSH) plugin that turns a rough composer draft into a clearer, actionable prompt. Use the main button next to the composer to rewrite the draft; its icon follows the selected mode or Inspiration state. The paper plane improves and sends it.

## Install

In DSH Desktop, open **Plugins → Add plugin** and enter the absolute path to a locally built `.tgz`. For a CLI-managed DSH Web installation, add the same archive to the target profile, replacing `web` with its name:

```sh
dsh plugin --profile web add /absolute/path/to/dsh-easy-prompt-0.1.0.tgz
```

Check that the plugin is enabled in the target profile. After a restart, the main button appears next to the composer. The plugin uses models already configured in DSH and does not need a separate API key. To uninstall it, use the Plugins page or run `dsh plugin --profile web remove dsh-easy-prompt` for a CLI-managed profile, replacing the profile name as above.

## Use the plugin

- **Rewrite a draft:** Click the main button with text in the composer. Click again to cancel an active rewrite. After a rewrite, you can revert to the previous version, retry from the same input, or iterate on the current result. For a slash command such as `/bugfix`, only the text after the command is rewritten.
- **Manage multiple drafts:** Off by default. Turn on **Enable multiple drafts** under **Inspiration and display** in the plugin settings and save. Draft previews appear above the composer with one blank slot: the current draft counts if it is blank, and a new blank slot appears once it has content. Click a preview to save the current draft, switch, and return focus to the composer. You can also press `Ctrl + [` while the composer or draft list is focused to cycle through drafts, wrapping from the last to the first. To discard a draft, open it and clear the composer. To send it, open it and use DSH's native send controls; a failed send keeps the draft. Switching preserves native slash commands and `@` references. Send or remove any uploaded files or images before switching. Turning the setting off hides the list but keeps saved drafts.
- **Improve and send:** Click the paper plane to improve the draft and submit the result through DSH. If the agent is replying, DSH queues it for the next turn. Either half cancels an improvement in progress. The plane is disabled for an empty draft. Use the DSH send button for slash commands, inline references, and quote blocks. Turn off **Enable improve and send** and save to show only the main button and send improved drafts manually.
- **Choose a mode:** With a mouse or trackpad, hover over the main button and click a mode; on touch, hold and slide to change the current session's mode. Use **Plugins → View dsh-easy-prompt** to set the default for new sessions. Choose **Standard** (the default), **Plan**, or **Argument**. The current session's mode is stored in this browser and does not change the default or other sessions.
- **Answer follow-up questions:** The plugin asks through DSH's native question card only when the user's input would materially change the task. Each round can ask up to two questions; each rewrite allows five by default. Use the offered choices, type an answer, or skip. Skipping, reaching the cap, or using a host or model that cannot ask still yields a rewrite based on what is confirmed, with material open points preserved. Closing the card cancels the rewrite.
- **Use a shortcut:** Record or clear bindings in the plugin’s **Keyboard shortcuts** panel, then save to apply changes. **Improve** defaults to `Ctrl + P`, **Improve and send** to `Ctrl + Shift + P`, and **Next draft** to `Ctrl + [`. **Revert**, **Retry**, and **Iterate** are unbound by default and work only while their corresponding result buttons are visible. Turning off **Enable improve and send** disables its shortcut and keeps its binding. Enabled bindings must be distinct; when multiple drafts are off, **Next draft** is inactive and excluded from conflict checks. Shortcuts work in their corresponding composer, draft list, or focused plugin button. Custom bindings support Ctrl, Alt, or Command plus a letter, digit, or `[`, with optional Shift. Choose a combination that DSH and the operating system do not already use.
- **Switch sessions:** If you chose **Improve**, the result stays in the original session without being sent. If you chose **Improve and send**, you can switch sessions while it runs: a successful result that still meets the send checks is sent automatically to the original session, never to the session you switched to. If a native question card opens, sending waits until you answer or skip and the original composer is ready and passes the checks. If the plugin detects changes to the draft or attachments, you can apply or discard the result; it is not sent automatically.
- **Open the same session on different clients:** Desktop, Web, and separate browser tabs can improve drafts independently. Results, cancellation, and answers saved for retry stay with the originating client. DSH's native card can still appear and be answered or closed on multiple clients. If one Easy Prompt native card is already open for the session, a second refinement that needs to ask continues without opening another card.
- **Read the sidebar status:** On hosts with the relevant slot, a rotating four-point star shows a rewrite in progress and a static yellow four-point star shows that it is waiting for an answer. If the host can also detect which conversation is visible, a successful rewrite while its session is hidden leaves a static green star. The star clears when that conversation is displayed; this does not apply a pending result. Blank session rows have no slot. Row actions may temporarily replace the icon on hover, focus, or while the row menu is open.
- **Inspiration:** With an empty composer, the main button shows a standalone outlined bulb. Click it to open the inspiration list when a reply is available, or a waiting explanation when it is not. While either panel is open, the icon becomes **×**; closing it restores the bulb. When you type a draft, the icon returns to the selected refinement mode: Standard, Plan, or Argument. Each generation can provide up to two prompts; choosing one fills the draft. Automatic inspiration is off by default. Enabling it generates inspiration prompts in the background when an agent reply completes successfully in a top-level session, even if you are viewing another session; this adds a model call. The paper-plane button and sidebar status icons do not change with the main composer icon.

A rewrite can use images and some file contents attached to the draft. When recent context is enabled, the rewrite normally includes the latest complete exchange; short drafts or drafts that refer to earlier discussion may include more recent exchanges and their images. Session lookup is separate and has its own limit in plugin settings. The status bar shows token usage when the provider reports it.

## Settings

Open **Plugins → View dsh-easy-prompt** to configure the mode, shortcuts, question limit, session lookup, automatic inspiration, and multiple drafts. **Enable multiple drafts** is off by default; save it on to show the session draft list, or off to hide the list while keeping saved drafts. **Show rewrite status in sidebar** is on by default. Turn it off and save to hide all three sidebar indicators immediately without affecting rewrites, follow-up questions, or pending results. Turning it back on shows active rewrites but does not restore old green stars. Choose one of two model sources for rewrites:

- **Conversation model:** By default, use the session's explicitly selected reasoning effort if supported, otherwise the model default. To override it, choose `low`, `medium`, `high`, `xhigh`, or `max`. An unsupported choice falls back for that request without changing the saved preference. The status bar shows the effort used or why it fell back.
- **Dedicated model:** Select a separate provider, model, and reasoning effort. Conversation model settings do not affect it.

### Advanced configuration

A profile override in `cordis.patch.yml` replaces the entire plugin config. The example shows some defaults; preserve any other fields you want to keep when editing an existing override:

```yaml
- id: dsh-easy-prompt
  config:
    standardMaxRatio: 0    # Applies to all three modes; 0 means no length limit
    maxTokens: 32000
    timeoutMs: 180000
    contextTurns: 3        # 0 omits recent exchanges from rewrites
    conversationReasoningEffort: follow
```

`contextTurns: 0` does not affect session lookup. Inspiration can still use the latest exchange. Inspiration using the conversation model still reads the legacy `reasoningEffort` field; if the host reports that the model does not support that effort, inspiration uses the model default.

**Custom prompts:** Shared prompts go in `$DSH_HOME/dsh-easy-prompt/prompts/`; mode and native follow-up prompts go in its `new/` subdirectory. The home directory defaults to `~/.dsh` when `DSH_HOME` is unset. A blank override in `new/` remains blank without disabling shared prompts such as `discipline.md`. See the [bundled mode and follow-up templates](prompts/new/).

## Local API

The paths below are relative to `/dsh-easy-prompt/api/` on the DSH web server. Send JSON bodies with `POST` requests. HTTP `200` can still contain `ok: false`; check `ok` and the error `code`.

| Request | Parameters and result |
| --- | --- |
| `GET config` | Returns public settings: `defaultMode`, `modes`, `maxRatio`, and `smartContext`. Mode identifiers are `standard`, `plan`, and `argument`. |
| `POST improve` | Send `text`, with optional `sessionId`, `mode`, and `attachments`. Returns `text` on completion. Set `nativeQuestions: true` to request native cards in the originating session. The request stays open until refinement completes. This requires an interactive owner connection and a live root agent. Abort the original request to cancel. |
| `POST inspiration` | Send `sessionId` and a `request` of `get` to retrieve current prompts or `more` to generate additional ones. |

For concurrent refinements in the same session, API callers should generate a distinct `clientId` (32 lowercase hexadecimal characters) per independent composer and reuse it on that composer's `improve` requests. Callers can omit it but cannot distinguish originating clients within the same session. The field grants no DSH permissions and cannot route native question cards.

Existing selections saved as `newMode` still apply. The legacy prompt switch, `defaultMode` configuration field, templates, and plugin-owned question panel have been removed. The `completion`, `answer`, and `cancel` endpoints now return `404`. Use one `improve` request, answer on DSH's native card, and abort the request to cancel. The API still returns the current mode as `defaultMode`.

## Migrate from a previous package name

`dsh-smarter-prompt`, the upstream `dsh-smart-prompt`, and `dsh-easy-prompt` each use their own package name and configuration entry. Follow these steps to keep your settings.

1. Back up your profile's `cordis.patch.yml`, keep the previous package installed, and add `dsh-easy-prompt`.
2. Copy the `config` fields you want to retain to the override for `id: dsh-easy-prompt`, keeping the new package's `name`. Omitted settings use the new defaults. You can drop `knowledgeChars`, which belonged to the retired workspace notes feature.
3. For custom prompts that apply to the current refinement flow, put shared files in the prompts root and mode and native follow-up files in `new/`. Update API clients to use `/dsh-easy-prompt/api/`.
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

## Release

To release a version, make the tag match the version in `package.json`, then push a `v<version>` tag. After CI passes, the workflow packs the plugin as a `.tgz` and creates a GitHub Release. Prerelease versions are marked as prereleases, and GitHub generates the release notes from the commit history. This workflow does not publish to npm.

## Maintenance and license

Use this project's [issue tracker](https://github.com/TanHonN/dsh-easy-prompt/issues) for bugs and prompts. Source repository: [Arrosam/dsh-smart-prompt](https://github.com/Arrosam/dsh-smart-prompt). Licensed under [MIT](LICENSE).
