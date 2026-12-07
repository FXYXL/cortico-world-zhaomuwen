# 朝暮温-夕拾温

这是从 Coopanion 版「我会永远陪着你」继续开发的独立定制版，聚焦桌宠的日常、关系、主动联系和长期记忆，并整合本地补丁；鱼鱼每日生活安排的后续定制会在这里继续做。

插件使用 World ID `chaomuwen-xishuwen`，记忆与状态目录沿用宿主提供的 `dataDir/private-companion/`。更换 World ID 不改变该目录与既有记忆格式。开发和验证不会复制、转换或改写记忆记录。

## 当前保留

- 角色状态、日程、关系卡、日记、主动联系和胡思乱想。
- 闲下来时可以自主选择写一条生活手记，或安静休息。
- 补丁中的情绪记录、`howIFelt` 感受字段、用户模型、记忆去重与版本历史、约定维护和夜间整理规则。
- 六类结构化记忆、原始事件层、导入导出和 v1 到 v2 迁移能力。
- 生活与记忆面板直接呈现完整记忆正文、胡思乱想、双方情绪、感受和未完成约定，并支持分类筛选与分页浏览。
- 生活面板、设置面板、联网问答和桌面截屏能力。

QQ 与 B 站通道已从运行时代码、工具定义、面板、配置和依赖中删除。现有记忆库的文件格式和存储目录保持兼容；不会为了删减通道而改写记忆记录。

## 记忆位置

运行时使用：

```text
<宿主 dataDir>/private-companion/
├── memory/
│   ├── records.json
│   ├── events.jsonl
│   └── meta.json
├── state.json
├── profiles.json
└── journal.jsonl
```

实际实例中的文件由 Coopanion 管理。本仓库的测试只在临时目录中创建测试数据。

## 开发与验证

需要 Node.js 22 或更新版本。

```powershell
npm install
npm run typecheck:webui
npm run build:webui
npm run describe
npm test
```

前端采用 React + TypeScript + Vite 构建（源码位于 `src/webui/`），通过 `npm run build:webui` 生成 `dist/webui.js` 与 `dist/webui.css`（对应 `cortico.webUiClient` / `cortico.webUiStyle`），运行时零外部依赖。本地开发可使用 `npm run dev:webui` 代理猫猫实例（`127.0.0.1:17789`）热更新预览。`describe.json` 由 `npm run describe` 生成。

## 后续工作

下一阶段再把鱼鱼每日生活安排相关的逻辑合入。当前阶段不做记忆格式重构，不迁移实例数据，也不安装到 `D:\Coopanion`。

## 来源

本仓库基于 [YaYa-super/cortico-world-private-companion](https://github.com/YaYa-super/cortico-world-private-companion) 的 0.10.1 版本继续定制。上游原作者及项目许可信息见 [LICENSE](LICENSE) 和 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
