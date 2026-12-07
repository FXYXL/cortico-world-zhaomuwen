# 朝暮温-夕拾温：开发交接

最后更新：2026-12-08（Asia/Shanghai）  
源码目录：`D:\AI\cortico-world-private-companion-custom`  
当前版本：`0.10.1-custom.32`

这份文档给下一位模型或开发者使用。先读完“先读的文档”和“当前状态”，再改代码或操作实例。

## 1. 先读哪些文档

按下面顺序阅读：

1. `D:\AI\coopanion-plugin-dev-guide.md`
   - Coopanion 的目录结构、内置 pnpm、插件安装、重启和本地链接规则。
   - 特别注意：手动跑 pnpm 时必须设置对应实例的 `PNPM_HOME`；不要直接改安装目录里的普通 node_modules 文件。
2. `D:\AI\记忆相关\陪伴插件补丁\README.md`
   - 原始补丁的用途、补丁清单、两个 Coo 实例的操作注意事项。
3. `D:\AI\记忆相关\陪伴插件补丁\补丁说明.md`
   - 每个记忆、感受、用户模型、话头、上下文节流补丁的详细动机和行为。
4. `D:\AI\记忆相关\陪伴插件补丁\观察页开发说明.md`
   - 原来的“她的胡思乱想”观察页如何注入数据、数据字段限制和 HTML 修改规则。
5. `D:\AI\coopanion-plugin-dev-guide.md` 中的“写插件”和“pnpm patch 与本地插件”章节。
6. 本仓库的 `README.md`、`CHANGELOG.md`，以及需要修改前端时的 `src/webui/`（React + TypeScript + Vite，微模块注册表位于 `src/webui/shell/registry.ts`）。

补丁目录中的 `musing.template.html`、`预览-她的胡思乱想.html` 和 `D:\AI\记忆相关\日记规矩-v2.md` 是设计参考。当前定制版已经把展示能力整合进插件的 `life` 面板，后续改版应优先改本仓库，不要重新把旧 HTML 挂成外部页面。

## 2. 当前产品目标

目标是把原来的“我会永远陪着你”插件拿来做自己的定制版：保留兼容的记忆格式和生活/关系/主动联系能力，删除不需要的 QQ 与 B 站能力，再逐步融合本地补丁和之后的鱼鱼日程逻辑。

当前最小目标已经完成：

- 迁移到独立源码副本，后续由本仓库开发。
- QQ、B 站及相关 OneBot、媒体、OCR、一起看等源码、工具、面板、测试和依赖已从本 fork 删除，而不是只隐藏入口。
- 保留原有 `private-companion` 记忆目录结构，不把猫猫和大肥鱼的记忆混在一起。
- 将补丁中与记忆、感受、用户模型、话头维护、心理活动和生活面板相关的行为合入源码。
- 把“她的胡思乱想”背后的目标改成插件自己的“生活与记忆”面板：此刻、记忆、心理、关系都在同一面板中显示。
- 下一阶段再考虑把鱼鱼每日生活安排相关逻辑合进来。

## 3. 两个实例和安装位置

| 用途 | 路径 |
|---|---|
| 大肥鱼实例（不要改动） | `D:\Coopanion` |
| 猫猫实例（开发测试） | `D:\Coopanion-Gemini` |
| 定制插件源码 | `D:\AI\cortico-world-private-companion-custom` |
| 猫猫扩展依赖声明 | `D:\Coopanion-Gemini\data\extensions\package.json` |
| 猫猫插件链接 | `D:\Coopanion-Gemini\data\extensions\node_modules\cortico-world-private-companion-custom` |
| 猫猫配置 | `D:\Coopanion-Gemini\data\home\companion\config.json` |
| 猫猫记忆目录 | `D:\Coopanion-Gemini\data\home\companion\data\private-companion\` |
| 猫猫备份配置 | `D:\Coopanion-Gemini\data\home\companion\config.json.bak-world-id-2026-12-03T14-51-05-285Z` |

猫猫插件目录是指向源码的 SymbolicLink，目标为 `D:\AI\cortico-world-private-companion-custom`。所以修改源码会反映到安装链接，但必须重启 Coopanion 才会加载新的 ESM/前端 bundle。

当前猫猫 `data\extensions\package.json` 中的依赖是：

```json
"cortico-world-private-companion-custom": "link:D:/AI/cortico-world-private-companion-custom"
```

当前 World 信息：

- World ID：`chaomuwen-xishuwen`
- 配置组 ID：`world:chaomuwen-xishuwen`、`world:chaomuwen-xishuwen:memory`、`world:chaomuwen-xishuwen:experimental`
- 用户可见扩展名：`朝暮温-夕拾温`
- 猫猫配置中的角色称呼仍是 `猫猫`，这是角色名，不等于扩展名。
- 猫猫配置只保留 `worlds.chaomuwen-xishuwen`，原 `worlds.companion` 已迁移并删除；该段仍启用。
- 最近验收时，猫猫自己的目录中有 3 条结构化记忆、154 条原始事件、4 条心理活动记录；日记、日程和关系备注当时为空。这些数字会随猫猫运行变化，不是测试夹具，也不应手工补齐。

迁移配置时只复制了原配置段的字段值，没有复制大肥鱼实例数据。以后再次迁移配置前必须先备份 `config.json`，并确认目标新键不存在，避免覆盖用户设置。

## 4. 数据保护规则

插件实际使用的路径是宿主传入的 `dataDir` 下的 `private-companion`，代码中见 `src/world.ts` 构造函数：

```text
<dataDir>/private-companion/
├── memory/records.json       # 结构化记忆正文
├── memory/events.jsonl       # 原始记忆事件
├── memory/meta.json
├── state.json                # 生活状态、日程、主动联系状态
├── profiles.json             # 关系卡
├── journal.jsonl             # 生活手记
└── mind.jsonl                # 心理活动日志
```

重要约束：

- 不要改动 `D:\Coopanion-Gemini\data\home\companion\data\private-companion\` 的结构来配合前端。
- 不要从 `D:\Coopanion` 复制记忆到猫猫实例；猫猫目前已经有自己的整理数据。
- 不要为了删除 QQ/B 站而重写、清理或合并记忆记录。
- 记忆读取接口可以增加展示字段，但写入格式必须保持兼容。
- 任何清空、导入、迁移、prune 操作都要先明确备份和范围。
- 不要用 `taskkill /IM Coopanion.exe`：这会同时影响两个 Coo。只操作猫猫时使用猫猫的重启接口或明确的猫猫进程。

## 5. 已完成的源码改动

### 5.1 World、配置和名称

- `src/definition.ts`：World ID 改为 `chaomuwen-xishuwen`，label 改为 `朝暮温-夕拾温`。
- `src/config.ts`：配置路径统一为 `worlds.chaomuwen-xishuwen.*`，配置组 owner/id 同步改名。
- `src/world.ts`：World 实例 ID、面板标题、环境提示词 key、设置提示和 dashboard 字段同步更新。
- `tools/gen-describe.mjs`、`describe.json`：环境提示词 key 改为 `worlds.chaomuwen-xishuwen.envPrompt`。
- `package.json` / `package-lock.json`：包名仍保持 `cortico-world-private-companion-custom`，当前版本为 `0.10.1-custom.32`；npm 包名不要随意改，否则会破坏猫猫的本地链接。

### 5.2 QQ/B 站减负

QQ、B 站、OneBot、媒体视觉、一起看等文件已经删除。删除范围包括运行时代码、工具定义、面板、测试、辅助脚本和依赖相关文件。后续如果在上游同步代码，必须检查不要把这些通道重新带回来。

### 5.3 前端完全重构（React + TypeScript + Vite 工作台）

已彻底移除旧版原生 DOM 单文件（`life.js` / `settings.js` / `client.base.js` / `client.js` / `tools/build-webui.mjs`），重构为温润杂志/手账阅读风的现代工作台，并输出单文件 `dist/webui.js` + 独立样式 `dist/webui.css`（`cortico.webUiStyle`），运行时 `dependencies` 仍保持为空：

- **自由扩展位架构**：左侧可折叠导航栏由 `src/webui/shell/registry.ts` 驱动，支持 `daily / memory / studio / extensions` 分组与 `reading / wide / canvas` 三种布局模式；后续新增日程、日历、待办、日记、生图工坊等功能只需新建 `src/webui/features/<name>/` 并追加注册项即可。
- **此刻与生活手记**：`NowView` 展示实时状态、精力/心情双环、主动联系效用分解、今日日程与快捷入口；`JournalView` 独立成按日分组、支持分类和搜索的手账阅读流。
- **记忆库与 2D 力导向脉络图**：`MemoryView` 整合全部记忆（分页/筛选/完整正文/感受/情绪/约定）、观察视角（胡思乱想/她的感受/挂着的约定含过期排序与情绪分布）、按月按日折叠时间轴、**2D 力导向记忆脉络图**（`MemoryAtlas`，`d3-force` 同步收敛即静止，零空转 GPU，6 种连线独立开关、缩放拖拽、焦点高亮与邻居跳转），以及全库搜索与撤销合并。
- **心理轨迹与关系画像**：`MindView` 支持最多 500 条日志的日期分组、关键词搜索、类型筛选与关联记忆原文展开/收起；`BondView` 展示关系档案、用户模型依据原文（支持一键折叠/展开）以及 `person / self / rule` 人物与信念维度表。
- **配置中心**：`SettingsView` 采用同一套浅/深色手账视觉体系，支持场景分组、搜索、校验、自动/手动保存、离开拦截与路径选择，清理历史遗留文案。
- **生活引擎与日程 / 日历 / 待办**：
  - 后端独立模块位于 `src/life/`（`types.ts / day-types.ts / schedule.ts / store.ts / planner.ts / calendar.ts / milestones.ts / chinese-calendar.ts / statutory-holidays.ts / weather-archive.ts / bridge.ts`），数据存放在 `<dataDir>/private-companion/life/`，完全不动 `memory/records.json` 结构。
  - **动态日型权重**：7 项预设（日常陪伴 / 灵感折腾 / 窝家犯懒 / 出门撒欢 / 陪你忙正事默认开启；上班日 / 居家办公日默认关闭），按近 7 天历史冷却、连庄抑制、久违补偿、记忆情绪/精力、天气与星期亲和动态调权并可在前端透明预览。
  - **通用能力槽位与工具口子**：6 个标准槽位（`wardrobe / places / dining / outing / imggen / room`）采用单槽位唯一生效源（`off / external / builtin`），其中 `wardrobe` 与 `imggen` 已支持 `builtin` 内置实现，其余槽位可自由对接外部插件。
  - **记忆融合闭环**：每晚规划事件聚合近 48h 真实经历与感受、近期实录、挂着的共同约定/待办、习惯与天气节日；实录支持一键沉淀为 `episode` 记忆；三轨待办中的「共同约定」与 `memoryStore` 的 `thread` 双向实时同步；时段切换支持 `companion.life.moment` 场景化提醒，日历支持纪念卡片共写。
- **内置衣柜与素材库 & 生图工坊（`src/studio/`，`0.10.1-custom.29 ~ 32`）**：
  - `WardrobeView`：管理穿搭服饰、人物人设卡、场景与道具参考库，支持角色/服饰绑定本地 LoRA 文件与多触发词（含 `all` 架构纯触发词）。
  - `ImggenView`：同时支持云端多协议生图与本地 ComfyUI 五大内置架构（`Illustrious / Anima / Krea2 / MOSS / Qwen-Image 2.1`）+ 自定义工作流导入；内置单卡 FIFO 队列、显存探测/释放、LoRA 激活词自动识别词典（`<dataDir>/studio/lora-meta.json`）、分架构写词指引、全架构重绘 `ImageScale` 对齐缩放与 Qwen 2.1 多图 Turbo 快速重绘。
- **前端开发与构建校验**：`npm run typecheck:webui` 做类型检查，`npm run build:webui` 构建 `dist/webui.js` 与 `dist/webui.css`（每次构建后须校验 `node --check dist/webui.js` 与单份 React `USESTATE_EXPORTS=1`），`npm run dev:webui` 可代理 `127.0.0.1:17789` 热更新调试。

### 5.4 正文不截断修复

上一版问题不是单纯的 CSS 高度问题：

- `companion_remember` 写心理日志时曾把记忆正文截到 40 字。
- `MindLog` 曾把 summary 上限设为 200 字。
- 关系页只显示模型摘要和 evidence ID，没有把引用记录展开。

当前修复：

- `src/world.ts` 的记忆心理日志保留正文；`src/mind.ts` 的摘要上限提高到 800。
- `mindEventForPanel()` 根据 `refs.memoryId` 回读当前完整记忆，兼容旧日志。
- dashboard 的模型条目增加 `evidenceRecords`，前端显示“依据原文”。
- 对应测试在 `test/mind.test.ts`、`test/panel.test.ts`。

## 6. 当前验证状态

最近验证结果（`0.10.1-custom.32`）：

```text
npm run typecheck:webui  0 errors
npm run build:webui      成功，生成 dist/webui.js & dist/webui.css
node --check dist/webui.js 成功，单份 React USESTATE_EXPORTS=1
npm run describe         19 tools, 11 events, 2532 chars prompt
npm test                 173 tests，172 passed，1 skipped（夜间条件测试）
猫猫 World               active（http://127.0.0.1:17789）
本机 ComfyUI             0.45.3（http://127.0.0.1:8188）
```

常用验证命令：

```powershell
cd D:\AI\cortico-world-private-companion-custom
npm run typecheck:webui
npm run build:webui
node --check dist/webui.js
npm run describe
npm test
git -c core.whitespace=cr-at-eol diff --check
```

猫猫运行后可检查：

```powershell
# 猫猫 Web/API
Invoke-RestMethod http://127.0.0.1:17789/api/webui/manifest

# World 面板接口（冒号要 URL 编码）
Invoke-RestMethod http://127.0.0.1:17789/api/webui/providers/world%3Achaomuwen-xishuwen/panels/life/dashboard

# 心理记录
Invoke-RestMethod `
  -Uri http://127.0.0.1:17789/api/webui/providers/world%3Achaomuwen-xishuwen/panels/life/mind `
  -Method Post -ContentType 'application/json' -Body '{"args":[500]}'
```

猫猫控制台端口是 `17789`；大肥鱼端口是 `17788`。验证时确认请求发给正确端口。

重启猫猫：

```powershell
Invoke-WebRequest http://127.0.0.1:17789/api/run/restart -Method Post
```

如果重启接口返回本地关机完成但启动器没有拉起猫猫，可直接运行：

```powershell
Start-Process -FilePath D:\Coopanion-Gemini\Coopanion.exe -WorkingDirectory D:\Coopanion-Gemini
```

## 7. GPU/显存观察结论

用户看到的截图是整张 RTX 4070 Laptop GPU 的总显存占用，不等于某一个 Coo 进程。

最近一次观测：

- 猫猫核心 GPU 进程约 49 MB 专用显存。
- 猫猫桌宠窗口的 `--pet-window` GPU 进程曾约 3.36 GB，45 秒后约 2.97 GB。
- 该进程在短时静置观测中没有持续单调上涨，当前不能据此认定显存泄漏。
- WDDM 下 `nvidia-smi` 不方便给出可靠的每进程显存值；Windows `GPU Process Memory` 计数器更适合本机观察。

如果继续排查：记录猫猫启动后 0/1/5/15/30/60 分钟的 `Dedicated Usage`，同时记录桌宠 GPU 进程 PID、是否打开面板、是否开动画/视频/语音。只有在同一进程持续增长且关闭/重开窗口能稳定释放时，才进一步定位 GPU 资源泄漏。不要为了测试显存随意杀掉两个实例。

## 8. 后续任务

按优先级：

1. 观察猫猫面板在真实长正文、长心理日志、多个关系证据下的视觉效果；如果还有“内容截断”，先确认是数据源截短还是 CSS/宿主容器裁切。
2. 继续观察猫猫桌宠 GPU 进程，区分桌宠渲染、视频/动画、语音/屏幕能力的显存来源。
3. 对 `life.js` 做更细的视觉整理：关系证据可以折叠，但默认不得丢正文；心理记录可以增加日期分组和搜索，但不能恢复成短摘要-only。
4. 规划鱼鱼每日生活安排的融合：先阅读 `D:\AI\cortico-world-fish-sing` 和 `D:\Coopanion\data\extensions\node_modules\cortico-world-feast`，确认数据结构后再设计迁移；不要直接复制大肥鱼运行数据。
5. 如果需要同步上游，先建立备份分支，检查 QQ/B 站文件是否被带回，并跑完整测试。

## 9. 修改后的标准流程

1. 先读本交接文档和相关补丁文档。
2. 只在 `D:\AI\cortico-world-private-companion-custom` 改源码。
3. 前端改动跑 `npm run build:webui`；工具/事件声明改动跑 `npm run describe`。
4. 跑 `npm test` 和语法检查。
5. 检查 `git diff --check`，确认没有误触碰 `D:\Coopanion` 数据。
6. 如果要装猫猫，先备份 `D:\Coopanion-Gemini\data\home\companion\config.json`，确认插件仍是本地链接。
7. 重启猫猫，检查 `17789` 的 manifest、dashboard、mind 接口和前端资源版本。
8. 不要把生成的临时备份、真实实例数据或 `.env` 提交到仓库。

