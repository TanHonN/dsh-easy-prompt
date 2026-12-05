# Project instructions

### Project file organization

Follow the `filetree-structure` skill when organizing project directories, files, and resources. Check the applicable directory conventions before creating or moving files.

This workspace is also the Git repository root. Keep the plugin source, package metadata, tests, prompts, and tracked build output at their existing project paths. See the [workspace index](.memory/index/workspace.md) for the official entry points.

### Project memory

Start at [.memory/MEMORY.md](.memory/MEMORY.md). Read and maintain project memory using the `filetree-memory` skill. Keep local pending plans and collaboration rules under `.memory/collaboration/`.

### Project temporary area

Use `.tmp/` for test archives, verification materials, and other temporary files. Follow the `filetree-temp` skill when setting up or clearing this area. `.local-backups/` is reserved for recovery checkpoints, not routine cleanup. Existing workspace notes at the root are local data; do not stage or remove them as part of unrelated work.
