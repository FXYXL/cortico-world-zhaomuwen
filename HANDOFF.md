# 朝暮温-夕拾温：开发交接指南

最后更新：2026-12-08（Asia/Shanghai）  
当前版本：`0.1.0`（npm 包名：`cortico-world-zhaomuwen`）

这份文档面向后续维护者与协作模型，说明本插件的架构边界、数据保护约定与标准验证流程。

## 1. 产品定位与 World 信息

本仓库是从开源项目 [YaYa-super/cortico-world-private-companion](https://github.com/YaYa-super/cortico-world-private-companion)（`0.10.1`）继续定制的独立版本：

- 包名：`cortico-world-zhaomuwen`
- GitHub 仓库：`https://github.com/FXYXL/cortico-world-zhaomuwen`
- World ID：`chaomuwen-xishuwen`（保持与已有实例配置键 `worlds.chaomuwen-xishuwen` 兼容）
- 展示名：`朝暮温-夕拾温`
- 配置组 ID：`world:chaomuwen-xishuwen`、`world:chaomuwen-xishuwen:memory`、`world:chaomuwen-xishuwen:experimental`
- 运行时依赖：`dependencies: {}`（零运行时第三方依赖）

已彻底移除 QQ 聊天接收、B 站观看/字幕/OCR 与本地视觉脚本，专注长期记忆、生活引擎、衣柜素材库与云端/本地 ComfyUI 生图工坊。

## 2. 数据目录与保护规则

插件运行时数据均保存在宿主分配的 `<宿主 dataDir>/private-companion/` 下，保持与原版兼容的记忆格式：

```text
<宿主 dataDir>/private-companion/
├── memory/
│   ├── records.json        # 结构化记忆正文
│   ├── events.jsonl        # 原始记忆事件
│   └── meta.json
├── life/                   # 日程计划、实录、三轨待办、天气归档、纪念卡片
├── studio/                 # 衣柜素材库、生图相册、自定义工作流、LoRA 词典与独立密钥文件
├── state.json              # 生活状态、日程与上下文防重推指纹
├── profiles.json           # 关系档案卡
├── journal.jsonl           # 生活手记
└── mind.jsonl              # 心理活动日志
```

重要约束：

- 不要为了前端展示而破坏 `memory/records.json` 现有结构；写入格式必须保持向后兼容。
- 密钥统一保存在 `<dataDir>/studio/imggen-secrets.json`，严禁写入 `config.json` 或提交到仓库。
- 多实例共存时，重启测试实例请使用对应端口的 `POST /api/run/restart`，切勿粗暴结束全部 `Coopanion.exe` 进程。

## 3. 核心模块结构

- **前端工作台（`src/webui/`）**：React + TypeScript + Vite，输出 `dist/webui.js` 与 `dist/webui.css`。左侧功能注册表位于 `src/webui/shell/registry.ts`。
- **记忆系统与体检（`src/memory-store.ts`、`src/memory-health.ts`）**：包含全部记忆、观察视角、时间轴、2D 力导向脉络图（`MemoryAtlas`）、搜索与撤销归并，以及只读健康体检（`MemoryHealth`）。
- **生活引擎（`src/life/`）**：动态日型权重、24h 连续分段日程、场景化时段切换（`companion.life.moment`）、自由时间轻唤、三轨待办、全景时光月历（含农历/节气/法定休班/天气/当日相册）与双向纪念卡片（支持相册封面）。
- **工坊模块（`src/studio/`）**：
  - `WardrobeView`：衣柜穿搭、人物人设卡、场景与道具参考库，支持按架构绑定 LoRA 与多触发词。
  - `ImggenView`：云端多协议 + 本地 ComfyUI 五大内置架构（`Illustrious / Anima / Krea2 / MOSS / Qwen-Image 2.1`）+ 自定义工作流导入、单卡 FIFO 队列、LoRA 激活词词典、相册多图参考选图与相册一键收录回素材库。

## 4. 标准验证与发布流程

每次改动源码后，按以下顺序验证：

```powershell
npm run typecheck:webui
npm run build:webui
node --check dist/webui.js
npm run describe
npm test
git -c core.whitespace=cr-at-eol diff --check
```

前端构建后务必校验 `dist/webui.js` 仅包含单份 React 运行时（`USESTATE_EXPORTS=1`）。
开发时可将 `<测试实例目录>\data\extensions\package.json` 中的依赖指向本地路径 `link:<插件源码目录>`，重启测试实例即可验证新构建产物。
