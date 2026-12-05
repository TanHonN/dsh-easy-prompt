# Workspace index

The workspace root is the Git checkout for `dsh-smarter-prompt`.

| Path | Purpose |
| --- | --- |
| [README.md](../../README.md), [README.en.md](../../README.en.md) | Plugin usage, configuration, and development commands. |
| [package.json](../../package.json), [cordis.patch.yml](../../cordis.patch.yml) | Package entry points and DSH bundle registration. |
| [src/](../../src/), [src/client/](../../src/client/), [prompts/](../../prompts/) | Host code, client code, and bundled prompts. |
| [test/](../../test/), [lib/](../../lib/) | Regression suite and tracked build output used by installs and tests. |
| [.tmp/](../../.tmp/) | Local-only materials. `test-packages/` holds reusable local test archives and `verification/` holds past checks and experiments. |
| [.local-backups/](../../.local-backups/) | Local-only recovery checkpoints; exclude from routine temporary cleanup. |

The original `SMART-PROMPT.md` and renamed `SMARTER-PROMPT.md` at the root are local workspace notes, not repository source or project memory. They are excluded in this checkout, if present.
