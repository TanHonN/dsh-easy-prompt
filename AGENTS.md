# 项目说明

### 项目文件组织

组织项目目录、文件和资源时，遵循 `filetree-structure` skill。创建或移动文件前，先查看适用的目录约定。

当前工作区也是 Git 仓库根目录。插件源码、包元数据、测试、提示词以及受版本控制的构建产物应保留在现有项目路径中。正式入口请查看[工作区索引](.memory/index/workspace.md)。

项目协作文档默认使用中文；`README.en.md` 是面向英文用户的文档例外。运行时提示词模板属于产品内容，按已确定的提示词设计语言维护。

### 项目记忆

从 [.memory/MEMORY.md](.memory/MEMORY.md) 开始。使用 `filetree-memory` skill 读取和维护项目记忆。待执行的本地计划和协作规则放在 `.memory/collaboration/` 中。

### 项目临时区

测试归档、验证材料以及其他临时文件使用 `.tmp/`。建立或清理临时区时，遵循 `filetree-temp` skill。根目录已有的工作区笔记属于本地资料；处理无关工作时不要暂存或删除它们。
