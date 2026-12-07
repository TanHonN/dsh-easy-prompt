# Upstream 1.0.1 test fixture

The JavaScript modules and prompt templates are copied byte-for-byte from Git commit `b5c18dd7e11bf4cea62e0e9a737b18f402e8d4f6` (upstream tag `v1.0.1`). The JavaScript subset contains the transitive local dependencies of `orchestrate`, `config`, `prompts`, and `answer-memory`. The [MIT notice](LICENSE) comes from the same commit. See the [project README](../../../README.en.md) for the upstream repository.

The [standard-round tests](../../standard-rounds.test.mjs) compare the current build against these files. Keep the fixture pinned so the tests exercise both versions in a shallow checkout.
