<p align="center">
  <img src="assets/icon.png" alt="朝暮温-夕拾温 图标" width="160" />
</p>

<h1 align="center">朝暮温-夕拾温（cortico-world-private-companion-custom）</h1>

<p align="center">
  面向 <b>Coopanion / Cortico</b> 桌宠的独立定制陪伴插件：集长期记忆与健康体检、生活引擎与时光手账、衣柜素材库、云端与本地 ComfyUI 生图工坊于一体。
</p>

---

## 功能一览

本插件使用独立的 World ID：`chaomuwen-xishuwen`（界面展示名：**朝暮温-夕拾温**），运行时零第三方依赖（`dependencies: {}`），采用温润手账风的 React + TypeScript 工作台面板：

* **记忆系统与健康体检**
  * 完整兼容六类结构化记忆（`episode / fact / thread / person / self / rule`）、原始事件层、情绪回声、`howIFelt` 当时感受、用户画像模型、导入导出与版本历史。
  * 内置 **全部记忆 / 观察视角 / 时间轴 / 2D 力导向记忆脉络图 / 搜索与归并 / 健康体检** 六大子视图；支持一键检出疑似重复记忆、逾期或久挂未结约定、正在淡忘的高价值回忆与休眠碎片，全部整理动作均温和可逆。
  * 陪伴上下文拆分稳定指纹与一次性提示指纹并落盘持久化，重启零重推。
* **生活引擎与时光手账**
  * **动态日型与 24h 分段日程**：支持多日型动态权重预览、计划/实录对照、场景化时段切换提醒（`companion.life.moment`）、自由时间轻唤与通用能力槽位（`wardrobe / imggen / places / dining / outing / room`）。
  * **全景时光月历 & 双向纪念墙**：集成农历、二十四节气、节日与国务院法定「休/班」、每日天气归档、双向共写纪念卡片（支持挑选相册照片作封面）以及当日生图相册联动。
  * **三轨待办 & 生活手记**：共同约定直连记忆库 `thread` 双向同步；生活手记支持手动邀请、定时提醒，并自动挂载同日相册配图条。
* **内置衣柜与共享素材库**（按需开启）
  * 管理角色人设卡、服饰穿搭、场景与道具参考图；支持为角色与服饰按架构绑定本地 LoRA 文件与多触发词（支持通用架构纯触发词）。
* **内置生图工坊（云端多协议 + 本地 ComfyUI）**（按需开启）
  * **云端多协议**：支持火山方舟 Seedream、OpenAI / 中转站、Chat 多模态、Gemini、百炼、硅基流动、异步任务与自定义模板，支持内存轻压大参考图与独立本地密钥文件（`imggen-secrets.json`）。
  * **本地 ComfyUI**：内置五大架构管线（`Illustrious / Anima / Krea2 / MOSS / Qwen-Image 2.1`）及自定义 API/UI 工作流 JSON 导入；内置单卡 FIFO 后台队列、跨架构温和释放显存、自动扫描 `.safetensors` / `.civitai.info` LoRA 激活词词典、全架构 `ImageScale` 对齐重绘与 Qwen 2.1 多图参考快速重绘。
  * **创作闭环**：试画工坊支持从历史相册额外勾选多张参考图；历史相册照片支持一键重绘、转发 QQ（可选）或一键收录回衣柜/场景/道具素材库。

> 注：本定制版已彻底移除 QQ 聊天接收、B 站观看/字幕/OCR 与本地视觉辅助脚本，专注纯粹的桌面陪伴与创作体验。

---

## 快速安装与使用

### 环境要求
* **Coopanion**（支持 Cortico World API v6）
* **Node.js >= 22**（仅开发或自行构建前端时需要）

### 方式一：作为本地插件链接进 Coopanion（推荐）

1. 将本仓库克隆到本地目录，例如 `D:\AI\cortico-world-private-companion-custom`：
   ```powershell
   git clone https://github.com/FXYXL/cortico-world-private-companion-custom.git
   cd cortico-world-private-companion-custom
   ```
   （仓库已附带预构建好的 `dist/webui.js`、`dist/webui.css` 与 `describe.json`；如果你修改了源码，再执行 `npm install && npm run build:webui && npm run describe`。）

2. 在你的 Coopanion 实例的扩展目录 `<Coopanion实例>\data\extensions\package.json` 的 `dependencies` 中加入本地链接：
   ```json
   "cortico-world-private-companion-custom": "link:D:/AI/cortico-world-private-companion-custom"
   ```
   然后在 `<Coopanion实例>\data\extensions` 目录下使用该实例自带的 pnpm 安装链接（或创建目录符号链接至 `node_modules\cortico-world-private-companion-custom`）。

3. 重启 Coopanion，在扩展列表启用 **「朝暮温-夕拾温」**（World ID：`chaomuwen-xishuwen`）。

---

### 基础配置指南

打开 Coopanion 控制台中的 **「配置」** 面板（按生活场景分组）：

1. **陪伴与记忆基础项**
   * 填写所在城市（用于自动获取天气与归档）、作息时间、主动开口免打扰窗口与记忆开关。
   * 「角色称呼」留空时会自动跟随桌宠当前显示名。
2. **启用内置衣柜与生图工坊（可选）**
   * 在「配置 → 内置能力」或「日程 → 能力槽位」中，将 `wardrobe`（衣柜与素材）与 `imggen`（生图工坊）切为 **内置（`builtin`）**，侧边栏即会显示 **衣柜与素材** 与 **生图工坊** 两个工坊模块。
   * 其余槽位（`places / dining / outing / room`）可继续保持关闭或对接外部插件，互不冲突。
3. **配置云端生图**
   * 进入 **生图工坊 → 模型档案**，选择火山方舟 / OpenAI 中转站等档案，填写 Endpoint、模型名并保存 API Key（密钥独立存于 `<dataDir>/studio/imggen-secrets.json`，不会写入 `config.json`）。
4. **配置本地 ComfyUI 生图（可选）**
   * 启动本地 ComfyUI（默认 `http://127.0.0.1:8188`），在 **生图工坊 → 模型档案** 中新建或编辑 `comfyui` 档案，点 **「探测本地 ComfyUI」** 自动拉取模型、CLIP、VAE 与 LoRA 列表。
   * 在 **衣柜与素材** 中为角色卡和服饰绑定对应的本地 LoRA 与触发词；在 **生图工坊 → 填词词表** 底部可查看/编辑自动扫描到的画风 LoRA 激活词词典。
   * 8 GB 显存显卡建议在「出图与 QQ」中开启 **「跨架构切换前温和释放显存（/free）」** 与 **「猫猫调工具默认后台入队」**。

---

## 数据存储目录

插件所有运行时数据均存放在宿主分配的 `<宿主 dataDir>/private-companion/` 下，不改动原有 `private-companion` 记忆结构：

```text
<宿主 dataDir>/private-companion/
├── memory/
│   ├── records.json        # 结构化记忆正文（兼容原版格式）
│   ├── events.jsonl        # 原始事件记录
│   └── meta.json
├── life/                   # 日程、实录、三轨待办、天气归档、纪念卡片
├── studio/
│   ├── library/            # 衣柜服饰 / 人物人设 / 场景 / 道具素材库
│   ├── gallery/            # 生图历史相册（可在设置中自定义保存目录）
│   ├── workflows/          # 导入的自定义 ComfyUI 工作流 JSON
│   ├── lora-meta.json      # 本地 LoRA 激活词与默认权重词典
│   ├── imggen-settings.json
│   └── imggen-secrets.json # 本地独立密钥文件（切勿上传到公开仓库）
├── state.json              # 生活状态、心情精力与上下文防重推指纹
├── profiles.json           # 关系档案卡
├── journal.jsonl           # 生活手记
└── mind.jsonl              # 心理活动日志
```

---

## 开发与验证

需要 Node.js 22 或更新版本：

```powershell
npm install
npm run typecheck:webui   # 前端 TypeScript 类型检查
npm run build:webui       # 构建 dist/webui.js 与 dist/webui.css
npm run describe          # 生成 describe.json（工具与事件声明）
npm test                  # 运行全量单元测试
```

本地前端热更新开发可使用 `npm run dev:webui`（默认代理本地测试实例）。每次构建前端后，请确认 `dist/webui.js` 语法无误且仅打包单份 React 运行时。

---

## 致谢与开源许可

* **特别致谢**：本项目的核心记忆系统、情感与陪伴框架参考并基于开源插件 **「我会永远陪着你」**（[YaYa-super/cortico-world-private-companion](https://github.com/YaYa-super/cortico-world-private-companion) `0.10.1`）继续定制开发，衷心感谢原作者 **YaYa-super** 的出色工作与开源分享！
* 本项目延续原项目的 **MIT License**，详见 [LICENSE](LICENSE) 与 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
