# Workspace index

The workspace root is the Git checkout for `dsh-easy-prompt`.

| Path | Purpose |
| --- | --- |
| [README.md](../../README.md), [README.en.md](../../README.en.md) | Plugin usage, configuration, and development commands. |
| [package.json](../../package.json), [cordis.patch.yml](../../cordis.patch.yml) | Package entry points and DSH bundle registration. |
| [src/](../../src/), [src/client/](../../src/client/), [prompts/](../../prompts/), [prompts/new/](../../prompts/new/) | Host and client code, shared prompts, and templates for Standard, Plan, Argument and native follow-up questions. |
| [test/](../../test/), [lib/](../../lib/) | Regression suite and tracked build output used by installs and tests. |
| [.tmp/](../../.tmp/) | Local-only materials. `test-packages/` holds reusable local test archives and `verification/` holds past checks and experiments. |

The original `SMART-PROMPT.md` and renamed `SMARTER-PROMPT.md` at the root are local workspace notes, not repository source or project memory. They are excluded in this checkout, if present.
