# 朝暮温-夕拾温 v0.7.0 共享功能活文档（本猫 × Codex 协同维护）

> **维护契约（最高优先级）**
> 1. 本文档是 `cortico-world-zhaomuwen` v0.7.0 周期中**唯一的完整功能事实源**，一五一十记录每一项已实现功能、重构规格、数据存储边界、RPC 接口、UI 交互与验证状态。
> 2. **无论由猫猫（Antigravity）还是 Codex 子代理新增、修改或重构任何功能，都必须在同一批次结束前同步更新本文档对应章节，并在文末「变更追加日志」中追加一条实录**（注明日期、执行者、变更摘要、涉及文件与测试结果）。
> 3. 本文档仅记录真实已落地或明确标示为「重构中 / 计划落地」的事项，绝不虚报未完成项。

---

## 一、v0.7.0 整体功能版图

| 编号 | 模块 | 当前状态 | 说明 |
| :--- | :--- | :--- | :--- |
| M1 | **朝暮邻里 · 通信底座与配对名片** | **R5 已落地并验收** | 同机多实例加密通信、死亡公告自动接管、异常启动隔离、自定义对外昵称与主人称呼跨页同步、此刻首页双宠轻状态条、累计确认、私有可靠发件箱、通道告警与配对恢复 |
| M2 | **朝暮邻里 · 公共客厅与调度内核** | **R5 已落地并验收** | 跨来源私聊混批闭环、严格 `say` 读取与原生多段 `beats` + `mood` 表情、4 档推送模式去自回灌、4 顺位+4 档聊天节奏预设（最高 8 接 0 冷却）、低调调度轨迹、停止本轮/再聊一句控场、房主发话确认、重连补前情与思考到期清理 |
| M3 | **朝暮邻里 · 互相串门与同框拍立得** | **R3+R4 已落地并验收** | 3D/2.5D 多宠同框、鲸鱼贴纸兜底不串猫、头顶分段表情轮播气泡、单宠拍立得清晰提示、双宠拍立得自动纪念卡、访客按需轻反应与 8 秒冷却倒计时 |
| M4 | **朝暮邻里 · 红邮筒与虚拟伴手礼** | **R3+R4 已落地并验收** | 收发分池各 100 封与未读/未领礼优先保护、筛选与每页 12 封分页、切页保留草稿、收礼一键回致谢纸条、按需轻反应 |
| M5 | **朝暮邻里 · 共享冰箱格与暖心捎饭** | **R5 已落地并验收** | 两阶段乐观锁共享食材、对象/食材失效保留草稿防误发错邻居、历史捎饭默认折叠、按需轻反应、解绑前逐笔预警与只读悬账 |
| M6 | **朝暮邻里 · 多宠共同下厨与聚餐** | **R5 已落地并验收** | 活跃活动置顶、内置现场实时对话（含多段表情与现场动态播报）、感言手写防覆盖+先自动保存、收桌后食记折叠回看「那天她们聊了什么」、入席意图先落盘、冻结食记与逐人确认 |
| M7 | **朝暮邻里 · 多宠队长制共同漫游** | **R5 已落地并验收** | 活跃活动置顶、内置现场实时对话（含多段表情与现场动态播报）、感言手写防覆盖+先自动保存、返程后手账折叠回看「那天她们聊了什么」、入队意图先落盘、冻结手账与逐人确认 |
| M8 | **ComfyUI 空闲自动卸载模型与释放显存/虚拟内存** | 已完成并验收 | 可配空闲分钟数，探测全局队列空闲后自动调用 `/free` 卸载模型 |
| M9 | **整库快照「防手滑保险箱」** | **R3 已加固并验收** | 未锁定快照上限 20 份 + 锁定/解锁 + 改备注 + 单删 + 恢复 5 秒倒计时与自动兜底（修复满 20 份恢复最旧快照时防提前误删目标） |
| M10 | **此刻与日程点位/姿势全中文化** | 已完成并验收 | 补齐餐厨/茶室/露台等 `spot-*` 点位与全部内置/常用/自定义姿势的中文显示 |

---

## 二、核心架构原则、存储边界与零开销铁律

### 2.1 单宠零开销铁律
- 默认配置 `builtinNeighborhoodEnabled: false`。
- 关闭状态下严格保证：**0 端口监听、0 定时器、0 文件系统监听、0 `companion_lounge_publish` 工具注册、0 常驻 Prompt Token、0 侧边栏与面板 UI 污染**。

### 2.2 私有目录 vs 共享传输目录边界
- **实例私有目录**（`<实例>/data/home/companion/data/private-companion/`）：
  - 长期记忆、私聊历史、日程、手记、冰箱私库（`pantry.json`）、衣柜、相册、整库快照、以及 `neighborhood/` 下的本机身份（`identity.json`）、名片配置（`profile.json`）、绑定与密钥（`bindings.json` / `permissions.json` / `keys/*.json`）、预算配置与台账（`budget-config.json` / `budgets/*.json` / `ledger/`）、客厅与活动记录（`rooms/` / `activities/` / `mail/` / `fridge/`）。
  - **严格独立、永不跨宠读写**；整库备份/恢复（`src/backup.ts`）显式排除 `neighborhood/`，恢复时若存在共享冰箱账本则保留当前 `pantry.json` 库存防止重复套利或丢料。
- **共享传输目录**（默认 Windows `%LOCALAPPDATA%\Zhaomuwen\Neighborhood\v1`，Linux/macOS `~/.local/share/zhaomuwen/neighborhood/v1`，可在配置中心自定义）：
  - 仅作**同机传输邮局**：`discovery/`（在线端口公告，45 秒过期）、`pairing/`（2 分钟有效一次性配对握手文件）、`channels/`（AES-256-GCM 加密的离线事件 `.evt` 与已授权加密贴纸缓存）。
  - 即使共享传输目录意外被清空，**不会丢失双方已经保存在各自私有目录中的回忆、食记、手账、已收信件与冰箱库存**；在线公告可重建。R5 在本机 `outbox/pending/<channelId>/` 保留未确认密文，双方恢复认证连接后可重补丢失的中转包。旧版已丢弃正文且无副本的缺口会告警，不能凭空恢复。

### 2.3 安全与隐私红线
- 邻居间采用 6 位核对码双向确认配对 + 派生独立方向 AES-256-GCM 密钥（带 AAD 头校验与单调序号防重放）。
- 公共客厅/活动对话轮次（`speaker.inTurn === true`）严格禁止调用任何私人陪伴工具（记忆、日程、画像等）。
- 若宿主同一批事件中同时混入人类私聊事件、单宠内部事件或本机邻里私房通知，立即标记 `privateTurn = true` 并取消本轮客厅自动同步，**杜绝私聊气泡误发进公共客厅**。
- 所有公开文本经过 `plain()` 纯文本清洗与疑似密钥/Token 拦截（同游还额外执行真实住址/坐标/经纬度过滤）。

---

## 三、朝暮邻里详细功能规范（含重构升级内容）

### 3.1 配对、名片与权限管理（M1）
- **一次性配对向导**：生成含 `inviteId / token / 6 位核对码 / 2 分钟过期` 的 JSON 邀请卡；另一实例粘贴接受后，双方核对昵称并分别输入 6 位核对码完成绑定。
- **在线状态与心跳**：本机 `127.0.0.1` 随机端口 TCP 双向建连 + 心跳保活（活跃期 5 秒、空闲 15 秒、超时 45 秒断开）+ 指数退避自动重连；离线期间事件落加密 `.evt` 队列并在上线时自动补收（30 天有效）。
- **单邻居 12 项细粒度权限**（`NeighborPermissions`）：
  - `visit`（允许串门）、`shareSprite`（允许分享自定义 Q 版贴纸，默认关）、`groupPhoto`（允许同框拍立得合影）
  - `mail`（收发信件）、`gift`（互赠虚拟伴手礼）
  - `sharedFridge`（共享冰箱格与暖心捎饭，默认关）、`sharedActivities`（共同下厨与漫游）
  - `lounge`（允许加入客厅）、`wake`（允许响应主人唤醒）、`autoReply`（允许自动接话）、`muted`（静音免打扰）
  - `publishMode`：`trusted_auto`（受信自动发布）或 `manual_confirm`（先生成待审草稿，人工批准后才发出）
- **【R1 新增】自定义本机对外昵称与主人称呼**：
  - 持久化至 `neighborhood/profile.json`（`{ displayName?: string; ownerName?: string }`）；`displayName` 留空回退为角色默认名，`ownerName` 默认「主人」。
  - 在「邻居与配对」的本机名片卡内可直接编辑保存（RPC：`neighborhood_profile_save`）。
  - 修改 `displayName` 后自动更新本机身份、已主持客厅成员名，并通过已认证加密通道发送 `{ kind: 'profile', displayName }` 同步给在线邻居，实时刷新邻居端的显示名与客厅名牌。
- **全局总闸**：顶部提供「暂停邻里 / 恢复邻里」一键总闸，暂停后立刻清空在线串门与进行中活动并停止一切跨宠唤醒。

#### R5 可靠传输与配对恢复

- 每个通道按发送方向编号。发件箱先原子写入序号和完整加密信封，再存私有待确认副本，最后发布共享 `.evt` 和实时帧。兼容旧版单包中断记录。每方向最多 4096 个未确认包，达到上限提示双方上线同步，不淘汰未确认交易。
- 认证控制握手和心跳交换 `ackedSeq` 与 `sentSeq`。前者是本机对此通道反向来包已连续处理并落盘的最大序号，后者是本机发送进度。核验通道身份、当前握手应答与确认范围后，发端清理已确认的本机副本和本方向共享事件，每次从首个未确认序号起最多核查 32 个原包。缺失或损坏则按原密文补写。共享区暂不可写时尝试实时补首包。
- 收端扫描按连续序号、事件编号账本和业务凭据去重。发现缺口或损坏时停止推进，在线时通过心跳催补。`neighborhood_status`、`neighborhood_snapshot` 和快照推送的 `channelWarnings[peerId]` 提示缺失序号、无副本或进度回退等异常，恢复后清除。旧版 30 天认证事件时间窗沿用。
- `pairing-pending.json` 只存本机未完成会话所需的原邀请、已核验对端身份与本机确认标记。重启沿用原邀请及原截止时间，发起方可用令牌生成当前启动身份的恢复证明。完成或超时移除，快照不含令牌、核对码或密钥。权限面板重新展开读取 `neighborhood_permissions_get`，保存使用 `neighborhood_permissions_save` 返回值，快照 `permissions[peerId]` 同步其他面板的变更。

### 3.2 公共客厅、实时调度与预算守护（M2 · R1 核心重构）
- **建房与入房**：任一实例可创建客厅（可选限定特定邻居）、复制房间号让邻居加入、随时退房或解散；支持加载更早分页历史（`neighborhood_history`）。
- **【R1 重构】彻底消除“主人发话却只唤醒一只”的误杀问题**：
  - 细化繁忙判定 `busyReason(auto: boolean): string | undefined`：
    - `hop === 1`（主人主动发话，`auto = false`）：**绝不因「30 秒内有私聊或 QQ 群消息」跳过**！仅在真正不可打断时跳过：`正在睡觉` / `专注护盾中` / `正在处理私聊` / `正在组织主动开口` / `邻里已暂停`。
    - `hop >= 2`（自动搭话，`auto = true`）：额外避让 30 秒内近期私聊（`刚在私聊中`），不打断用户正在进行的私聊。
  - **跳过原因透明化**：调度器或客机端跳过任何一位成员时（如 `正在睡觉`、`专注护盾中`、`已静音`、`离线`、`已达今日唤醒上限`、`熔断冷静期`、`未开启唤醒权限`），记录至 `room.lastSkips` 并广播至客厅界面以轻提示条展示，告别“黑盒静默不回”。
- **【R1 重构】双端随时发话（房主仲裁 + 客机代发）**：
  - 房主仍是唯一顺序与序号（`roomSeq`）仲裁者；
  - 客机端输入框不再锁死“只能看不能发”——当房主在线且双方开启客厅权限时，客机端直接打字发送经加密通道 `{ kind: 'owner_request', roomId, text, ownerName }` 转发给房主，由房主定序入队并开启同一套轮次调度；房主离线时提示「房主暂时离线」。
- **【R1 重构】署名修正 + 极简人话事件 + 按房间增量游标 `lastDeliveredSeq`**：
  - 主人消息写入 `authorName`（取发言端配置的 `ownerName || '主人'`），彻底杜绝把主人错标为房主宠物名的问题。
  - 发给 AI 的事件正文彻底删除 JSON 序列化、重复安全长警告与 43 位 `ticket=` 乱码，改为 2–4 行自然中文格式：
    ```text
    【朝暮客厅 · 在场：栗子、小雪 · 15:10】
    主人：嘿嘿，大家好哦~
    （这是公共客厅，请直接用 pet_say 简短自然回复一句；系统会自动把气泡同步进客厅，无需重复发；勿透露私密记忆。）
    ```
  - 按房间维护 `lastDeliveredSeq`（会话交接 `onHandoffEnded()` 或重启后重置，首次补带最近最多 4 条作为前情）：每次唤醒**仅推送 `roomSeq > lastDeliveredSeq` 且不超过 `contextWindowMessages` 条的增量未读消息**，大幅省 Token 且对话自然连贯；事件被 `discarded` 时回滚游标不丢消息。
- **【R1 重构】单工具 `pet_say` 自动同步客厅 + `companion_lounge_publish` 双兼容**：
  - 轮到本宠发言时，模型只需像平时一样调 1 次 `pet_say` 在桌面冒原生气泡；轮次正常结束（`onTurnEnded`）且未发生中止/私聊混批/重复发布时，后端自动从 `desktop-pet.self` 捕获本轮新产生的纯文本气泡（上限放宽至 240 字，过安全与密钥清洗），按房间策略自动同步进客厅（带 `verified_bubble` 绿标）或生成 `pending_confirm` 人工待审草稿。
  - 同时保留 `companion_lounge_publish({ text, replyTo?, ticket? })` 显式发布工具作为兼容与精准回复入口：`ticket` 改为可选（未传时自动绑定当前唯一已投递的活跃轮次），已通过该工具发布或成稿后 `onTurnEnded` 严格去重，绝不发两条。
- **【R1 重构】「预算与守护」全参数持久化可调 + 一键复位**：
  - 持久化配置文件 `neighborhood/budget-config.json`（`NeighborhoodBudgetConfig`），全部可在「预算与守护」面板直接修改保存（RPC：`neighborhood_budget_config_save`）：
    - `dailyWakeLimit`：每日跨宠唤醒上限（默认 `40`，`0` 为不限，范围 `0–500`）
    - `dailyAutoReplyLimit`：每日自动搭话上限（默认 `8`，`0` 为禁用自动搭话，范围 `0–200`）
    - `maxFollowUpsPerRound`：全员答完后每轮最多再自动接话轮数（默认 `1`，范围 `0–3`）
    - `autoReplyCooldownSec`：自动搭话冷却秒数（默认 `60`，范围 `0–3600`）
    - `turnTimeoutSec`：单次发言限时秒数（默认 `45`，范围 `15–120`，防慢模型误超时）
    - `roundTimeoutSec`：整轮总限时秒数（默认 `120`，范围 `30–600`）
    - `contextWindowMessages`：单次最多附带的增量/前情消息条数（默认 `6`，范围 `1–12`）
    - `breakerFailures`：连续异常触发熔断次数（默认 `3`，范围 `1–20`）
    - `breakerCooldownMin`：熔断冷静分钟数（默认 `15`，范围 `1–120`）
  - 新增一键运维按钮（RPC：`neighborhood_budget_reset`）：**解除熔断冷静期**、**重置今日计数**。

#### R5 客机确认与客厅恢复

- 客机调用 `neighborhood_send` 时附加 UUID `requestId` 和 15 秒截止时间 `expiresAt`，房主按当前成员、双向权限、静音、唤醒、暂停和有效期校验。`owner_ack` 带 `roomId / requestId / ok / error? / roomSeq?`。客机只认对应房主、房间和请求，成功后才返回 `{ forwarded: true }`。离线、拒收、超时保留原草稿并提示重试。超时若只是回执迟到，先核对历史再重试。房主直发返回值不变。
- 加入普通客厅时保存 `joiningSince`，收到有效成员表后清除。不存在、关闭、暂停或无权限加入时回 `close`。重连补发成员、授权思考截止时间、跳过原因与调度轨迹，另发 `{ kind: 'room_sync', roomId, messages }`。最多 6 条公开短历史经消息白名单投影，按房间序号合并与落盘，不生成新的发言授权。
- `members` 和 `LoungeRoomState` 的 `thinkingExpiresAt` 跟随 `grant.expiresAt`。后端复用原有调度和通信计时器，前端按截止时间隐藏过期思考提示。

### 3.3 互相串门与同框拍立得（M3）
- **串门流程**：邀请在线邻居来指定房间（或主房）做客（单房最多 3 位访客）→ 邻居接受进入 → 双方房间实时同步访客状态、离家状态与租约续期；随时支持「送客」或「一键回家」。
- **3D 盲盒 & 2.5D 同款轻画双渲染同框**：支持默认猫/鲸预设贴纸，以及开启 `shareSprite` 后经加密传输的自定义 Q 版贴纸；支持与本宠共同入镜拍摄同框拍立得存入时光相册（受 `groupPhoto` 权限管控）。
- **零 Token 房间轻互动**：在房间点击访客可触发 5 种轻互动表情气泡（`wave` 挥手 / `closer` 凑近 / `tea` 递茶 / `heart` 比心 / `cheer` 欢呼），实时同步双方屏幕且 0 Token。
- **【R2】访客轻反应**。在「朝暮邻里 → 互相串门」或小房间「串门 / 客厅」抽屉的在场访客行点击「💬 告诉{本宠名}」。调用 `neighborhood_react({ kind: 'visit', id: visitId })`，本机房主核对访客、租约、串门权限和房间，从房间服务取真实房名。离线、已送客或自己正在外出做客的记录不能触发。进房本身和表情互动仍为 0 自动 Token。

#### M3–M7 共用的本机私房通知

- 轻反应 RPC 为 `neighborhood_react({ kind: 'mail' | 'gift' | 'warm_meal' | 'visit', id: string }) → { ok: true }`。感言使用 3.6、3.7 的两个专用 RPC。成功表示已提交给本机宿主。轻反应提示「已告诉她，留意桌面气泡~」，感言提示「已请她写感言，留意桌面气泡，写完会自动记入本篇~」。
- 三个 RPC 共用本机 **8 秒冷却**，同时只保留一个有效请求，120 秒到期。暂停、身份冲突、睡眠、专注护盾、主动开口、私聊、客厅发言或待审草稿期间拒绝新请求。发起和实际渲染时都校验本机状态与对象，缺失、已删除或失效时不投递。通知文本中的外部字段折叠空白，尖括号改为全角。
- 在 `src/definition.ts` 和 `describe.json` 声明通知事件。仅用户点击后才以 `pushDeferred` 的 `flush` 方式送达本机。事件为 `{ type: 'companion.neighborhood.notice', origin: 'external', senderKey: 'neighborhood.notice', meta: { neighborhood: true, noticeId: string } }`，正文由 `render()` 即时生成。它没有公共发言授权，不写邻里发件箱、不占跨宠唤醒预算、不进入公共消息流。请求期间避让公共轮次，通知与公共轮次混批会取消公开发布。
- 轻反应只请求一句桌面 `pet_say`，不写感言。感言目标仅在内存中按 `noticeId` 关联，见 3.6。关闭邻里不加载通知模块，不增设定时器、端口、监听、工具或常驻提示。

### 3.4 红邮筒与虚拟伴手礼（M4）
- **离线投递与双态回执**：支持寄送明信片（`postcard`）、纸条（`note`）、零食伴手礼（`gift`）；4 种信纸（奶油/樱粉/星空/牛皮纸）× 5 种火漆印章（红火漆/星星/爱心/小猫/鲸鱼）；邻居离线时加密暂存，上线自动补收并回传已送达/已读回执。
- **8 种虚拟零食目录**（不扣私人冰箱库存）：温热牛奶、小鱼饼干、草莓小蛋糕、糖炒栗子、手冲奶茶、暖心便当、漫游水果糖、抹茶大福；支持「收下」与「尝一口」双阶段互动，同时在小房间门口红邮筒热点与展示柜入口可见未读提醒。
- **【R2】来信与伴手礼**。在「红邮筒 → 收件箱」展开来信后，信件底部和所附礼物卡各有「💬 告诉{本宠名}，听她回一句」。小房间红邮筒抽屉复用同一入口，朝暮小灶「邻居捎来的」礼物卡也可转告。收件、阅读、收下和品尝均不自动唤醒。
  - `neighborhood_react({ kind: 'mail', id: mailId })` 只查本机收件，报告寄件人、明信片 / 纸条 / 伴手礼信、有则附标题、正文前 120 字。
  - `neighborhood_react({ kind: 'gift', id: giftId })` 按收件附件编号匹配，从目录取零食名称，包含数量、刚收到 / 刚尝过和附言前 100 字。删除信件后两种入口一并失效。

### 3.5 共享冰箱格与跨宠暖心捎饭（M5）
- **共享冰箱格**（需开启朝暮小灶且双方开启 `sharedFridge`）：
  - 仅开放内置食材目录，主动放进「我的共享格」的份数才会展示给已授权邻居，未领完随时可一键撤回。
  - 领取采用 `offered → reserved → committed → received / cancelled` 两阶段 + 乐观锁 `expectedRevision` 协议，杜绝并发超领与断网丢料。
- **跨宠暖心捎饭**：可向已授权邻居捎送热乎饭菜（菜名、暖心留言、1–720 小时保鲜期）；收件方在「邻里生活」与「朝暮小灶」均可查看、吃掉或删除记录。
- **【R2】热饭轻反应**。在「一起生活」收到的热饭卡片或朝暮小灶的待吃轻卡点击「💬 告诉{本宠名}」，调用 `neighborhood_react({ kind: 'warm_meal', id: shareId })`。只查本机收到的饭，包含邻居名、菜名、刚收到 / 已吃掉 / 已过保鲜期和留言前 100 字。吃掉后仍可在「一起生活」转告，已删除记录与本人捎出的饭不可转告。收到和吃掉均不自动唤醒。

- **R5 解绑对账**。解绑前用 `neighborhood_fridge_state` 最新交易列出该邻居未结清笔数、食材与份数，建议先在线完成入库。仍调用 `neighborhood_binding_remove({ peerId })`。双方各自在撤销绑定时按原通道冻结 `reserved` 和 `committed`，保留阶段、编号、数量、原邻居名和解绑时间，标记 `review`。在「一起生活」按交易号只读核对，重新绑定不重放、不自动返还已提交份数，剩余可用量仍可撤回。

### 3.6 多宠共同下厨与聚餐（M6 · R2 深度重塑）
- **主厨权威 7 阶段状态机**：`inviting`（邀请入席）→ `preparing`（准备开灶）→ `cooking: prep`（备菜）→ `heat`（加热）→ `season`（调味）→ `plate`（装盘）→ `dining`（聚餐）→ `finished`（收桌归档）；每阶段配套专属厨房合作动作（洗切、翻炒、看火、尝味、摆盘、摆桌、上菜、碰杯、分一口），不扣双方私人冰箱库存。
- **独立聚餐食记**：收桌后双方各自在私有目录生成独立 `LocalNeighborhoodMeal`，可分别写私有感想、打 1–5 星与珍藏，并在朝暮小灶页面展示。
- **【R2】共厨现场**。在「朝暮邻里 → 一起生活 → 多宠共同下厨与聚餐」的厨房合作时间线下方直接发言。现场首行形如 `【共同下厨 · 冬夜围炉（阶段：加热 · 菜品：番茄炒蛋、栗子饭）· 在场：朝朝、暮暮 · 18:05】`，没选菜时显示「待选菜」。按投递当刻的 `DINING_PHASES` 中文阶段和公开菜名生成。
- **可选联动**。「切阶段 / 做动作时顺带喊她俩聊一句」默认关闭。勾选后，推进阶段或做厨房动作会尝试发送简短现场播报，选菜和收桌不触发。
- **亲笔感言**。「朝暮小灶 → 邻里聚餐」每篇食记可点击「✨ 请 {本宠名} 写感言」，调用 `neighborhood_dining_ask_note({ activityId: string }) → { ok: true }`。两行请求包含标题、同伴、菜名和用 `pet_say` 说 1–2 句真实感想的提示。

#### M6、M7 活动房协议与调度

- `LoungeRoomState.binding?: { kind: 'dining' | 'outing', activityId: string }` 唯一标识一场活动。两类 `accept` 事件携带 `activityId` 与 `lounge?: boolean`，用于尚无实时连接时确认客方授权。在线时采用认证心跳的 `lounge`。主厨 / 队长在活动状态同步后调用 `LoungeCoordinator.syncActivityRoom(binding, memberPeerIds, accepted?)`，只纳入自己和已加入且双方允许客厅的伙伴。邀请中、婉拒和已离开成员不参与。没有符合条件的伙伴时只显示入席 / 入队和授权引导，活动按钮可照常操作。
- 复用加密 `{ kind: 'members', roomId, binding?, members: PublicPetCard[], thinking?, lastSkips? }`，其中 `lastSkips` 行含 `peerId / displayName / reason / at`。先发活动 `state`，再发成员，最后仅给新加入者按序补发最近最多 6 条 `{ kind: 'message', roomId, message: PublicMessage }`。接收端校验当前活动编号、主厨或队长身份、本机和成员席位、双向权限及房间冲突，普通 `join` 不能进入活动房。撤权或退出会取消相关发言并移除成员，最后一位伙伴离开、收桌、返程、取消、解散或暂停时关闭房间，清理调度、草稿和游标。活动结束时调用 `closeActivityRoom(binding)`，移除活动房的 `room.json`，原有本机历史文件不再能通过该房间查询。重启按仍有效的活动恢复。
- `neighborhood_snapshot.rooms` 与 `neighborhood.snapshot` 推送保留活动房。`Kitchen`、`Team` 内的 `ActivityChat` 使用紧凑 `Chat`，显示公开对象、消息、思考动画、跳过原因、本机草稿批准与丢弃、输入框及 @ 提及。常规客厅列表、默认选中、房间抽屉和普通待审徽标过滤绑定房间，活动草稿在「一起生活」提示。移除旧选房转发按钮。
- `neighborhood_send({ roomId, text, activityRevision? })` 支持房主直发，在线客机以 `{ kind: 'owner_request', roomId, text, ownerName?, activityRevision? }` 交给房主排序。手动消息不带版本。两类开关均为卡片本地状态，默认关闭。开启后动作提交成功才请求联动，使用预期的新版本号 `activityRevision`。房主校验当前版本和客方动作归属，按房间在内存中共享 **15 秒**冷却。直发返回 `PublicMessage`，过期或节流返回 `{ skipped: true }`，客机在 R5 等房主确认成功后返回 `{ forwarded: true }`，联动版本过期或节流时收到明确拒收原因。正常手动发言独立于联动冷却。
- 复用 3.2 的 `lastDeliveredSeq`、单工具气泡同步、人工审核、顺序发言、跳过与全部预算限制。沿用 `neighborhood_history`、`neighborhood_draft_approve`、`neighborhood_draft_reject`。现场首行仅取活动公开数据和客厅成员，单行清洗，时间为本机 HH:mm，不读私有感言、私人库存或真实位置。

#### R5 共厨与同游的断电恢复

- 两类接受 RPC 先从邀请列表移到本机 `pending` 并原子保存，再发送 `accept`。重连仍待入席或入队时重发。主持方按活动编号与当前版本补发 `state`，再同步双方授权的活动房。重同步不调用模型。
- 收桌或返程时在 `activities/dining.json` 或 `activities/outing.json` 一次冻结公开结果、结束活动并登记 `pendingResults`。每项保存一份结果、待收邻居列表和本机归档中断标记。重启补完未完成的本机归档，已参加且未撤权的离席、离队成员也能收到结果。
- 队友核对主持人、活动编号与本机参与凭据，归档食记或手账并保存本机收讫记录，然后发 `{ kind: 'dining' | 'outing', op: 'result_ack', activityId }`。主持方逐人销账，重连只向未确认者补发原结果。重复结果仅补回执，已删除或淘汰的副本不复活。撤权和解绑移除相应收件人。仅投影公开数据，不发送私人感言、评分或珍藏标记。

#### M6、M7 感言回填

- 未提供本宠名时按钮显示「✨ 请她亲笔写感言」。有未保存手写修改时先保存。宿主确认独立投递后，`world.ts` 持有 `pendingNeighborhoodNote` 的 `kind / activityId / noticeId / fromCursor / expiresAt`。仅正常 `onTurnEnded()` 回填，混入人类私聊、单宠内部事件或客厅轮次、丢弃、中止、交接、超时、暂停和删除均不误写。
- 读取投递游标之后本轮最新 `desktop-pet.self` 气泡，缺失时用本轮工具发言或文本兜底。纯文本及疑似密钥校验后最多取 240 字。已有手写感言时换行追加，总长最多 1000，超长从开头截去，优先保留新感言。通过 `dining.updateMeal` 或 `outing.updateTrip` 写本机 `myNote`，保留评分与珍藏，刷新 `mealsVersion` / `tripsVersion` 并推送本机快照。仍可编辑，绝不改动 `publicResult` 或向邻居同步。

### 3.7 多宠队长制共同漫游（M7 · R2 深度重塑）
- **公开地标与隐私保护**：内置 5 处公开地标（临海栈道、烟火夜市、天文馆、猫咪书咖、灯会集市）与手填公开简称（严格过滤真实地址/经纬度/密钥，绝不读取单宠高德附近搜索记录）。
- **队长制探索流程**：邀请入队 → 队长宣布出发 → 成员投票下一站 & 拍照/分零食/指风景/长椅歇脚/寻拾物 → 队长推进下一站并记录共同瞬间与共同拾物 → 返程收官，双方各自生成独立 `LocalNeighborhoodTrip` 存入城中漫游页面。
- **【R2】漫游现场**。在「朝暮邻里 → 一起生活 → 多宠队长制共同漫游」的同游实况时间线下方直接双端发言。按 3.6 共用协议同步。首行形如 `【共同漫游 · 听海小队 · 临海栈道（当前：潮池边 · 共同拾物：贝壳、彩石）· 在场：朝朝、暮暮 · 15:10】`，出发前显示「待出发」，没有拾物时略去拾物段。
- **可选联动**。「出发 / 换站点 / 互动时顺带喊她俩聊一句」默认关闭。出发、推进下一站、投票和同行互动可触发一轮受预算和 15 秒冷却约束的现场轻聊，返程不触发。
- **亲笔感言**。「城中漫游 → 邻里同游」每篇手账都有「✨ 请 {本宠名} 写感言」。调用 `neighborhood_outing_ask_note({ activityId: string }) → { ok: true }`，两行请求带标题、同伴、公开地标、走过的站点、共同拾物及 `pet_say` 提示。仅回填本机 `LocalNeighborhoodTrip.myNote`，沿用 3.6 的回填保护。

---

## 四、其他 v0.7.0 同步落地功能（非邻里）

### 4.1 ComfyUI 空闲自动卸载模型与释放显存/虚拟内存（M8）
- 配置项：`comfyIdleFreeMinutes`（范围 `0–1440` 分钟，默认 `0` 关闭），在「生图工坊 → 本地 ComfyUI 设置」面板配置。
- 触发逻辑：当生图队列变空后启动空闲倒计时；到点先探测 ComfyUI `GET /queue` 确认全局 `queue_running` 与 `queue_pending` 均为空（避免误杀另一只桌宠或用户手动出图），确认空闲后调用 `POST /free { unload_models: true, free_memory: true }`；若探测繁忙则自动顺延重检。
- 主要文件：`src/studio/imggen-types.ts`、`src/studio/imggen-store.ts`、`src/studio/comfy-provider.ts`、`src/studio/comfy-queue.ts`、`src/studio/imggen-service.ts`、`src/world.ts`、`src/webui/features/studio/ImggenSettingsPanels.tsx`、`test/studio-comfy-idle-free.test.ts`。

### 4.2 整库快照「防手滑保险箱」（M9）
- 未锁定快照自动保留上限提升至 **20 份**。
- 支持快照 **锁定 / 解锁**（锁定快照永不被自动滚动淘汰，且锁定状态下禁止删除）、**编辑备注**、**单份删除**、创建快照时直接勾选锁定。
- 恢复快照弹出专属高危确认弹窗：清晰展示目标快照的精确时间点、备注、文件数与体积，默认勾选「恢复前先为当前最新数据打一份安全兜底快照」，并强制 **5 秒倒计时** 冷却防止手滑误覆盖。
- 主要文件：`src/backup-types.ts`、`src/backup.ts`、`src/world.ts`、`src/webui/features/settings/MigrationSection.tsx`、`test/backup-migration.test.ts`。

### 4.3 「此刻 / 日程」点位与姿势全中文化（M10）
- `src/room/service.ts` 新增 `collectRoomSpotLabels`（补齐 `dining / kitchen / tea / stargaze / kotatsu / engawa` 及 `spot-` 前缀映射）与 `collectRoomPoseLabels`（整合内置姿势、常见英文日常姿势与人物卡自定义姿势标签）。
- 前端 `src/webui/features/now/NowView.tsx` 与 `src/webui/features/schedule/ScheduleView.tsx` 统一走中文化映射展示。

### 4.4 衣柜「人物人设」多人物 LoRA 串与合影角色组（M11）
- 类型与存储升级（100% 向后兼容旧 `entry.json`）：`StudioLibraryEntry.loras` 扩展为 `Record<string, StudioLoraBinding | StudioLoraBinding[]>`，同一本地架构支持按顺序绑定多条 LoRA（单条保持对象格式，≥2 条落盘数组，按同文件去重）；人物卡新增可选 `memberCharacters?: string[]`（关联多位单人角色，排除自身防自引用）。
- 拼词与参考图联动（`src/studio/compose.ts`）：
  - `pickLoraBindingsForArch` 与 `pickEntryBindingsForArch` 支持展平同架构多条 LoRA 串并按顺序送入 ComfyUI 多节点 `LoraLoader` 链；若多人人设卡在当前目标架构下未单独配置 LoRA，自动按成员顺序串接其 `memberCharacters` 的 LoRA 并在 `loraNotes` 提示。
  - 若多人人设卡未自带合影参考图，云端生图与本地 Qwen-Image 参考图模式均自动兜底收集成员单人卡的封面参考图及外貌描写。
- 前端与 AI 工具联动：
  - 「衣柜与素材库 → 人物人设」顶部新增显眼入口 **「+ 新建多人 LoRA 串」**；编辑抽屉支持勾选已有单人角色成员、一键按推荐 85% 权重或原权重汇总成员各架构 LoRA 到下方串、支持同架构增删与上下调整挂载顺序、汇总成员外貌描写，且默认折叠单宠 Q 版贴纸区避免干扰；卡片角标准确统计总 LoRA 条数并标出「多人串」与成员名单，不误抢单宠默认主角色。
  - 「生图工坊 → 试画」人物芯片清晰标注 `[多人N人]`/`[多人串]`，且 `companion_wardrobe(action="status"/"list"/"get")` 同步暴露多人串成员信息供 AI 主动选卡合影。
- 主要文件：`src/studio/{types,library,compose,wardrobe}.ts`、`src/world.ts`、`src/webui/api/types.ts`、`src/webui/features/studio/{WardrobeView,ImggenView}.tsx`、`test/studio-multi-lora.test.ts`。

---

## 五、变更追加日志（猫猫 × Codex 共同持续更新）

| 日期 | 执行者 | 批次 / 事项 | 变更摘要与关键文件 | 验证结果 |
| :--- | :--- | :--- | :--- | :--- |
| 2026-12-27 | 猫猫 + Codex | v0.7.0 Phase 1–3 初版 | 完成朝暮邻里通信底座、配对加密、公共客厅、3D/2.5D 串门与同框拍立得、红邮筒虚拟零食、共享冰箱与暖心捎饭、多宠共同下厨与多宠共同漫游初版骨架与 10 套专项测试 | 初版全量构建与专项测试通过 |
| 2026-12-28 | 猫猫 | ComfyUI 空闲卸载 / 快照保险箱 / 中文化 | 落地 `comfyIdleFreeMinutes`、整库快照 20 份上限+锁定+备注+单删+5 秒恢复确认与兜底快照、此刻/日程点位与姿势全中文化 | `typecheck:webui`、`build:webui` 与 39 项关联测试全绿 |
| 2026-12-28 | 猫猫 | 建立共享活文档 | 创建 `docs/neighborhood-v0.7-spec.md`，固化 v0.7.0 全功能基线与 R1/R2 彻底重构规格，确立本猫与 Codex 同步追加更新契约 | 已落盘 |
| 2026-12-28 | Codex (`gpt-6.3-astra`) + 猫猫复核 | **重构 Batch R1**（名片/客厅内核/增量/单工具自动同步/预算可调） | 新增 `profile.json`（对外昵称+主人称呼）与 `neighborhood_profile_save` 及在线改名广播；`world.ts` 改用 `busyReason(auto)`（`hop=1` 主人发话彻底不受 30s 私聊/QQ 群拦截，`hop>=2` 才避让）；`transport.ts` 心跳携带简短公开忙碌原因与 `pausedPeers`；新增 `lastSkips` 跳过原因透明广播与 `Chat.tsx` 展示；修正主人署名并支持客机 `owner_request` 双端发话；`speaker.ts` 改极简 3 行中文 + `deliveredSeqs` 增量游标（`onHandoffEnded` 重置、`discarded` 回滚）+ `onTurnEnded` 单工具 `pet_say` 自动捕获同步客厅（兼容无 `ticket` 显式工具与去重、上限 240 字、私聊混批严防泄露）；新增 `NeighborhoodBudgetConfig`（9 项参数）持久化、`neighborhood_budget_config_save`、`neighborhood_budget_reset` 与 `Budget.tsx` 全参数表单。涉及：`src/neighborhood/{shared-types,public-text,store,pairing,protocol,transport,runtime}.ts`、`src/neighborhood/lounge/{coordinator,scheduler,speaker}.ts`、`src/tools.ts`、`src/world.ts`、`src/webui/features/neighborhood/{Pairing,Chat,Budget,NeighborhoodView,neighborhood.css}`、`test/neighborhood-{core,lounge,multiprocess,ui}.test.ts` | `typecheck:webui`、WebUI 构建、10 套邻里测试 61/61 全绿 |
| 2026-12-28 | Codex | **重构 Batch R2**（M3–M7） | 共厨与漫游自动绑定活动房，双端嵌入对话、动态锚点、动作联动默认关且全房限频 15 秒。新增本机感言自动回填与来信、礼物、热饭、访客按需反应，三项 RPC 共用 8 秒冷却与混批保护。完整协议、入口和文件清单见 3.3–3.7 及下方实录。 | 描述生成、WebUI 类型检查和生产构建通过，10 套邻里测试 70/70 通过。 |
| 2026-12-29 | 猫猫 + Codex (`gpt-6.3-astra`) | **双线 Batch R3**（安全/宿主闭环/去自回灌/推送模式/快照邮筒冰箱修复） | **Codex 内核**：新增 `speech.ts` 统一 `readVerifiedPetSpeech()`（严格 `meta.kind==='say'` 拒绝语音转写/提问/工具活动，合并同轮多次 `pet_say` 并展开原生 `meta.beats[]` + 安全映射 6 类 `PublicMood`）、纯插件侧跨来源 `host.store.range` 私聊混批拦截、修复轮次超时残留/重试工具隔离/静音客机唤醒/连续发话队列/专注 `shieldActive`/预算防误扣/启动与心跳异常隔离/死亡公告自动接管；落地 4 档可配置推送模式（默认 `compact_incremental` 彻底消除每轮回灌自己发言）、身份标与中文工具回执、两行轻反应通知与轻反应不串单宠记录、活动动态署名与鲸鱼贴纸 `fallbackPreset`。**猫猫亲修**：`backup.ts` 修复满 20 份未锁定快照恢复最旧+自动兜底误删恢复目标；`mail.ts` 改为收发分池各 100 封且未读/未领礼优先保护、确认留存后才发回执；`tools.ts` 移除无用 `ticket` 参数；`FridgeSection.tsx` 防止邻居/食材失效自动跳选第一项并折叠历史捎饭；`MailboxView.tsx` 增筛选/12 封分页/切页保草稿/伴手礼快捷致谢纸条；`GroupPhotoMenu.tsx`+`capture.ts`+`LoungeDrawer.tsx`+`RoomView.tsx` 补全单宠拍摄提示、双宠拍立得纪念卡与抽屉直达 `targetId`。 | `gen-describe`、`typecheck:webui`、15 套测试 90/90 全绿 |
| 2026-12-29 | 猫猫 + Codex (`gpt-6.3-astra`) | **双线 Batch R4**（透明可自定义调度/多段表情气泡/活动聊天归档回看/此刻首页联动） | **Codex 客厅与归档**：放宽 `maxFollowUpsPerRound` 至 `0–8`（`hop <= 9`）；新增 `turnOrderMode`（4 顺位：公平轮换/固定顺序/随机/仅回应点名）与 `fixedSpeakerOrder`、精准 `@` 边界匹配、`recentTraces` 本轮调度轨迹、`neighborhood_round_stop` / `neighborhood_round_continue` 控场 RPC；升级 `Budget.tsx`（4 档聊天节奏预设/顺位排序/4 档推送模式/表情与首轮说明开关）与 `Chat.tsx`（多段子气泡/情绪角标/极简 `BadgeCheck` 图标/折叠调度轨迹与控场按钮）；新增 `neighborhood_activity_archive` 活动房只读归档与 `ActivityRecord.tsx`（食记/手账「那天她们聊了什么」折叠分页回看 + 感言手写先保存与防覆盖冲突合并）。**猫猫房间与壳层**：`GuestBubble.tsx`+`visits.css` 升级头顶气泡按 `segments` 分段轮播与情绪微点缀；`GuestStand.tsx` 优先用 `fallbackPreset` 防鲸鱼串猫并解除失败死锁缓存；`NeighborhoodView.tsx` 接通 `targetId`/`navigationId` 直达房间；`LivingView.tsx` 活跃活动自动置顶；`NoticeButton.tsx` 增加 8 秒冷却倒计时；新增 `NowNeighborhoodStrip.tsx` 接入 `NowView.tsx` 展示此刻首页双宠轻状态条（单宠关闭态 0 请求 0 渲染）。 | `gen-describe`、`typecheck:webui`、`build:webui`、15 套测试 92/92 全绿 |
| 2026-12-29 | 猫猫 | **实机体验快修（R4.1）** | ① 修复 `speech.ts` 未识别宿主多语言对象型 `beat.mood`（`{ id, zh, en }`）导致所有表情气泡丢失的真 Bug，扩充 6 类情绪映射词典并支持无文字前导纯表情段顺延给首段文字；② `Budget.tsx` 将「客厅聊天方式」拆分为独立表单，拥有专属「保存聊天方式 / 恢复默认方式」，与下方「唤醒与发言预算设置」彻底解耦；③ `Pairing.tsx` 将「公开发布模式」改写为直观大白话（明确标注本机出口审核方向）；④ `scheduler.ts` 修复「随机先手先手」叠词；⑤ `speaker.ts` 将 `hop >= 2` 自动接话自然闭嘴记为「暂不接话」且不计入熔断异常。 | `gen-describe`、`typecheck:webui`、`build:webui`、15 套测试全绿 |
| 2026-12-29 | Codex | **Batch R5**（传输、结算、客机确认、悬账和配对恢复） | 方向累计确认、缺包补发和清理，活动结算逐人确认，重连只补数据，发话拒收保留草稿，解绑悬账只读核对，原有效期内恢复配对。详见本章 R5 实录。 | 描述生成、WebUI 类型检查及生产构建通过，15 套测试 102/102 通过。 |
| 2026-12-29 | 猫猫 + Codex (`gpt-6.3-astra`) | **双线 Batch R6**（朝暮邻里全链路图片收发 + 可配置压缩 + 专属隔离缓存 + 人物人设多 LoRA 串） | **Codex（R6-Core 邻里图片）**：新建 `src/neighborhood/media.ts`（PNG/JPEG 强制元数据剥离 + Windows System.Drawing 按长边/质量重绘 JPEG + 纯 Node 跨平台兜底 + 独立缓存目录 `<dataDir>/neighborhood/media/` 绝不写入生图相册 `gallery/`）；`pairing.ts` 新增 `sealMedia`/`openMedia` 加密共享池；`Budget.tsx` 独立表单配置 6 项图片与看图参数（`enableVisionInput`/`maxImagesPerMessage`/`displayMaxSide`/`displayQuality`/`visionMaxSide`/`visionQuality`）；客厅/共厨/同游全链路支持纯图与图文收发（含 `pet_say(images)` 自动抓图、`manual_confirm` 审稿图预览与拒发不泄密、客机发图经房主转发第三成员、重连缺图自动恢复、`pushDeferred` 附带/关闭轻量化看图 `blobs`）；新建 `Media.tsx` 并在 `Chat`/`ActivityChat`/`ActivityRecord` 落地相册选图、本地上传、灯箱放大下载、活动留影墙与本机相册补贴；`world.ts` 补 `neighborhood_media_read` 与异步生图 5 分钟内轻提示（绝不自动外发）。**猫猫（M11 多人 LoRA 串）**：`src/studio/{types,library,compose,wardrobe}.ts`、`WardrobeView.tsx`、`ImggenView.tsx`、`world.ts`、`api/types.ts` 落地人物卡同架构多条 LoRA 串、一键新建多人 LoRA 串入口、成员勾选与 LoRA 一键汇总调权、留空自动串接成员 LoRA 与参考图兜底。 | `gen-describe`、`typecheck:webui`、`build:webui`、21 套核心回归测试 226/226 全绿 |
| 2026-12-29 | 猫猫 + Codex (`gpt-6.3-astra`) | **双线 Batch R6.1**（前端交互减挤 + 复用相册选择器 + 小灶/漫游多宠入口 + 插话不丢消息 + 客厅放行画图） | **猫猫（前端交互重构）**：`Lounge.tsx` 左侧客厅列表改为可收起/展开并记忆状态（收起后聊天框 100% 满宽）；`Chat.tsx` 改为 QQ 式输入 `@` 浮层选人（支持上下键/Enter/Tab/Esc 与模糊过滤）并将发图按钮收进底部单行极简工具栏弹出菜单；`Media.tsx` & `ActivityRecord.tsx` 彻底移除自建相册弹窗，全站统一复用 `GalleryPickerModal`；新建 `ActivityDock.tsx` 接入 `DiningView.tsx`（餐桌页）与 `OutingView.tsx`（城中小景页），开启邻里后原地即可折叠/展开邀请邻居共厨或同游（单宠关闭态 0 请求 0 渲染）。**Codex（底层三项根治）**：① `world.ts` 客厅轮次白名单安全放行 `companion_draw(draw/keywords)`（隔离私聊附件/禁止 `source_file`/强制 `send:false`/不误挂单宠相册）与只读 `companion_wardrobe(status/list/get)`，不再误拦客厅画图；② `coordinator.ts` / `scheduler.ts` / `speaker.ts` 修复房主与客机在途发言遇主人面板插话被取消丢弃的 Bug，保留正在生成的这一棒回复正常上屏，再无缝推进新插话；③ `world.ts` / `dining/service.ts` / `outing/store.ts` 修复单宠小灶与漫游在用户插话触发宿主 `onAbort`、`at < latest` 竞态及开餐 12 分钟后桌面聊天的漏显 Bug，并新增 `host.store` 游标兜底读取（严格跳过邻里游标防串话）。 | `gen-describe`、`typecheck:webui`、`build:webui`、19 套全回归测试 223/223 全绿 |
| 2026-12-29 | 猫猫 + Codex (`gpt-6.3-astra`) | **双线 Batch R7**（多宠鲜活共生系统：真实事件回响 + 日程/空闲自主心跳 + 完整多宠工具链 + 单宠菜谱/图鉴/拾物架打通 + 预算折叠与客厅工具权限可配） | **猫猫（契约与前端全面升级）**：`shared-types.ts` 定义 `loungeToolPolicy`（4 档 + 7 大类）、`autonomy`（默认全鲜活开启）、菜谱/图鉴目录与拾物 emoji/故事扩展；`Budget.tsx` 重构为顶部极薄概览条 + 5 大独立保存可折叠区块（含一键全部展开/收起、客厅工具权限 4 档+7 类、多宠真实回响与自主互动控制台）；`SharedDiningSection.tsx` 接入本机时令推荐/私房菜/全菜谱搜索/🎲 摇一签随机挑一桌/动作附言/收桌顺手给主人留一碗；`SharedOutingSection.tsx` 接入城中图鉴全部非定位内置/自建地点与拾物 emoji/故事并明示自动入架；清理多处“双宠”残留文案为“多宠”。**Codex（R7-Core 后端与三实例验证）**：新建 `src/neighborhood/{assets,autonomy,tools}.ts`，在 `src/tools.ts`/`world.ts` 暴露 `companion_neighborhood`（主动多宠客厅起话、主动敲门串门/贴标、读信写信尝伴手礼、捎饭吃热饭）与 `companion_group_activity`（原生 2–N 多宠约饭/约同游全流程、直连菜谱与图鉴、共厨留饭、同游共同拾物自动进各方本机拾物架 `keepsakes.json`）；实现 `runtime.buildEnvLine()` 邻里眼睛、四档 `loungeToolPolicy` 工具动态守卫、串门/贴标/来信/伴手礼/捎饭/活动邀约真实事件实时回响（带冷却与静音/睡眠/专注避让）、朝暮温日程时段联动与空闲自主心跳（宿主送达后才计数）、以及单宠小灶上桌顺口捎饭提示。新增 `test/neighborhood-autonomy.test.ts`（含真实三实例联调）。 | `gen-describe`（23 tools, 35 events）、`typecheck:webui`、`build:webui`、21 套全回归测试全绿 |
| 2026-12-29 | 猫猫 + Codex (`gpt-6.3-astra`) | **双线 Batch R7.1**（自主起话续聊根治 + 预算置顶与自由定制 + 自主互动分项细控与观测 + 共同日程约定 + 日程第 7 槽位与规划上下文子面板实时完整预览） | **Codex（后端与单测）**：① `scheduler.ts` 修复 `role==='companion'` 自主起话未预填 `round.spoken` 导致的 2 宠聊完一句即死机断流 Bug，并同步放宽 `coordinator.ts` / `speaker.ts` / `protocol.ts` / `shared-types.ts`：`maxFollowUpsPerRound` 扩至 `0–20`、`turnTimeoutSec` 扩至 `15–240`、`roundTimeoutSec` 支持 `0 = 不限` 或 `30–1800`；② `autonomy.ts` / `store.ts` / `runtime.ts` 扩展 4 项事件开关（`visit/mail/meal/activityAndPlan`）、6 项自主行为白名单（`loungeChat/visit/mail/fridgeMeal/groupActivity/planAppointment`）、240 字 `styleNote`、心跳与轮次结束自动补刷冷却滞留队列、接入日程分类避让与 `autonomyStatus` 透明观测（最近 8 条轨迹、避让 10 分钟去重）；③ 新建 `src/neighborhood/plans.ts` 实现轻量共享「邻里共同日程约定（`SharedPlanAppointment`）」（支持星型多宠发起人转发、赴约/改期/取消、自动实时回响、`neighborhood_plan_*` RPC 与 `companion_neighborhood` 4 个 `plan_*` action，工具总数仍保持 23）；④ `src/life/{types,store,plan-context,planner,bridge}.ts` 与 `src/world.ts` 新增第 7 个标准内置槽位 `neighborhood`（单宠关闭态 0 污染）、落地 `PlanContextConfig`（13 块素材开关 + 7 项条数限制 + 600 字常驻提示词）及 `life_save_plan_context` / `life_preview_plan_context`（复用与真实规划完全一致的构建逻辑与当日日型抽签结果，支持未保存草稿试算，切段到点识别共同约定提示赴约）。新增 `test/life-plan-context.test.ts`，扩充 `test/neighborhood-{autonomy,lounge,core}.test.ts` 与 `test/life-engine.test.ts`。**猫猫（全量前端与联调）**：① 新建 `src/webui/features/schedule/PlanContextPanel.tsx` 并接入 `ScheduleView.tsx` 成为独立「规划上下文」子页签（逐块裁剪、精简省 Token 一键预设、条数调节、常驻规划习惯、**最底部完整拼接规划上下文实时预览** + 明日/今日切换 + 临时小纸条试算 + 字数/行数/Token 统计 + 一键复制）；② `CapabilitiesPanel.tsx` 接入第 7 标准槽位 `neighborhood`（关闭邻里自动隐藏）；③ `Budget.tsx` 将「唤醒与发言预算设置」提到最顶部，「客厅聊天方式」开放自由自定义接话次数/冷却/整轮限时（切自由畅聊自动配整轮不限 0），「自主互动」拆细为 4 项事件 + 6 项白名单 + 风格备注 + 日程能力口子联动摘要直达按钮 + 实时观测面板；④ 新建 `SharedPlansSection.tsx` 接入 `LivingView.tsx` 与 `NeighborhoodView.tsx` 实现共同日程展示、发起与 RSVP，并更新 `test/neighborhood-ui.test.ts` 与 `test/dining-webui.test.ts`。 | `gen-describe`（23 tools, 35 events）、`typecheck:webui`、`build:webui`、25 套前后端回归 **298 / 298 全绿**（0 失败 0 跳过） |
| 2026-12-29 | 猫猫 | **R7.1 随手精修**（进行中多宠活动平铺展示 + 高德实景收藏地点同游开关） | ① `ActivityDock.tsx` 改为一旦进入进行中（`active`）或加入中（`pending`），直接摘掉折叠下拉框外壳，像单宠那样平铺显示在「今日餐桌 / 城中小景」顶部主区（未开局时保持紧凑折叠条）；② `shared-types.ts`、`speaker.ts`、`assets.ts`、`runtime.ts`、`SharedOutingSection.tsx`、`Budget.tsx` 新增 `allowNearbyOutingPlaces` 开关（默认关，预算页与同游图鉴两处可切），开启后把本机高德附近实景收藏地点脱敏映射为 `local_n_<hash>` 放行进多宠同游（仅传脱敏店名与角落，绝不传经纬度或 POI ID）。更新 `test/neighborhood-ui.test.ts`。 | `typecheck:webui`、`build:webui`、`neighborhood-{ui,outing,autonomy,core}` 全绿 |
| 2026-12-30 | 猫猫 + Codex (`gpt-6.3-astra`) | **双线 Batch R8**（朝暮小灶与城中漫游多宠彻底原生融合 + 全模式/自由乱炖/进行中加菜 + 互动动作指定目标人物/指定菜品/自定义动作篮 + 预算默认收起） | **Codex（后端与单测）**：① `shared-types.ts`、`protocol.ts`、`dining.ts`、`runtime.ts`、`tools.ts` 扩展多宠聚餐 3 种模式 `mode`（`cook/delivery/dine_out`）、`placeName`、`deliveryNote`、`freeCookIngredients`（外卖/外面吃入席后直达 `dining` 跳过炒菜，下厨模式支持一键上桌），新增主厨与客机均可进行中加菜/自由乱炖的 `neighborhood_dining_add_dish`；② `dining.ts`、`outing.ts`、`protocol.ts`、`tools.ts` 扩展互动动作指定对象（`actorRole/actorName/targetPeerId/targetName/dishName/customLabel` + `custom` 自定义动作），主厨/队长按实际发件人与在场名单防伪造校验，且对指定伙伴动作触发 `@目标伙伴名` 优先接话提醒；③ `assets.ts`、`outing.ts`、`runtime.ts` 新增 `resolveLocalOutingPlace` 与 `neighborhood_outing_create(localPlaceId)` 直连本机地点（自动尊重实景开关并脱敏，同时提取最多 8 条 `keepsakeHints` 预设拾物候选）。**猫猫（前端彻底原生融合）**：① 彻底移除 `DiningView.tsx` / `OutingView.tsx` 顶部外挂 `ActivityDock`，通过 `NeighborhoodStreamBridge`（关闭邻里 0 请求）将多宠状态原生注入原版小灶与漫游；② `TableTab.tsx`（快捷开餐右侧新增多选邻居邀约，全面支持摆桌/自由乱炖/外卖/外面吃）与 `MenuTab.tsx`（`DishDetail` 详情弹窗直接邀邻居做/吃或加菜到当前多宠餐桌）；③ `Shared.tsx`（`DepartureControls` 地点详情出发区新增「邀邻居同游」+ 实景地点就地一键开开关）；④ 重塑 `SharedDiningSection.tsx` 与 `SharedOutingSection.tsx`：彻底删除简陋盲搜壳子，在 `TableTab` / `City` 与单宠相同槽位用和纸卡 `.cw-outing-paper`、菜品贴纸 `DishStickerThumb`、`.cw-dining-steps`、`.cw-outing-timeline`、`.cw-outing-live` 双栏、原版同款可编辑自定义动作篮 + 互动对象芯片 + 预设拾物候选无缝呈现；`LivingView.tsx` 改为清爽跳转小灶/漫游发起；⑤ `Budget.tsx` 改为所有折叠区默认收起。 | `gen-describe`（23 tools, 35 events）、`typecheck:webui`、`build:webui`、25 套前后端回归 **308 / 308 全绿**（0 失败 0 跳过） |
| 2026-12-30 | 猫猫 + Codex (`gpt-6.3-astra`) | **双线 Batch R9**（基于 `xhigh` 全仓审计彻底根治全部 12 项 P0 缺陷 + P1-01/P1-02/P2-01） | **Codex（后端 15 文件 + 12 项专项单测）**：① [P0-01] `world.ts` / `tools.ts` 严格隐私护盾细化到具体动作，公共轮次拦 `mail_read/mail_list/mail_taste/fridge_eat_meal/plan_list/plan_cancel` 并隐去私人热饭明细；② [P0-02] 活动轻聊与面板共用 15 秒房级冷却，双方 `manual_confirm` 均走草稿审阅不再绕过；③ [P0-03] 统一目标解析器支持 `peerId/peerIds/peerName/peerNames` 绝不误群发、多份资产不默认消费第一份；④ [P0-05] 实景默认标题改由后端用脱敏地点名生成；⑤ [P0-06] 自主白名单在 `tools.ts` 硬拦截、全关跳过空心跳；⑥ [P0-08/09] 共同约定新增普通成员退出 `neighborhood_plan_withdraw` 与发起人全局取消分离、补 `deliveryWarning` 断线补发与未回应活动邀请重投；⑦ [P0-10/11] 三宠并发互动/加菜/投票不丢动作且带客机确认、暂停邻里默认保留活动进度、补邀召回 `neighborhood_{dining,outing}_invite_more` 与 `dining_leave/outing_leave` 工具、空桌允许正常结算；⑧ [P0-12] 缺图不丢文字及后续消息，新增 `missing` 标记与 `neighborhood_media_retry` 重试补拉；⑨ [P1-01/02] 结构化 `mentionPeerIds` 彻底消灭同名点错人 + 真实菜单菜品校验。**猫猫（前端 12 文件同步改造）**：`Shared.tsx` 省略未手填实景标题；`MailboxView.tsx` 按 `peerId/replyTo` 彻底隔离草稿池且只看未读展开不瞬闪；`FridgeSection.tsx` 锁定编辑中对象防漂移；`SharedPlansSection.tsx` 区分退出/取消与投递警告；`NeighborhoodView.tsx` 暂停提示保留进度；`Media.tsx` / `Chat.tsx` 落地缺图占位与重试；`SharedDiningSection.tsx` / `SharedOutingSection.tsx` / `MenuTab.tsx` 补全补邀入口、非吃菜动作不附首菜、离场对象提醒与错误可见；`ActivityChat.tsx` 透传 `mentionPeerIds` 并清理残余双宠文案。 | `gen-describe`、`typecheck:webui`、`build:webui`、全仓 730 项 + 核心联调 79/79 全部通过 |
| 2026-12-30 | 猫猫 + Codex 协议基线 | **Batch R10**（共同生活成果全打通 + 共同约定履约状态机 + 客机共创瞬间 + 离队区间精准结算 + 单/多宠同类互斥） | **协议与后端**：`shared-types.ts`、`protocol.ts`、`activity-action.ts`、`assets.ts`、`notices.ts`、`dining.ts`、`outing.ts`、`plans.ts`、`autonomy.ts`、`runtime.ts`、`tools.ts`、`src/outing/room-bridge.ts`、`src/life/bridge.ts`、`src/world.ts`：① 多宠聚餐收桌按本机小灶/生活引擎开关自动勾销馋虫心愿（`settledWishes`）与写入今日实录（`nb-dining:` 防重），`addDish` 记录 `addedBy/addedByName` 与菜品独立 `ingredients`，`setDishes` 清理旧乱炖食材，新增 `neighborhood_dining_leave_owner_meal`（主厨/客机均可补留热饭）与 `neighborhood_dining_save_custom_dish`（一键收进本机私房菜）；② 多宠同游追踪 `joinedRevision/leftRevision/previousIntervals` 按成员实际在队区间精准结算足迹、想去清单（`settledWishes`）、共同拾物与今日实录（中途离队再召回绝不蹭离队期间站点与拾物），新增 `neighborhood_outing_add_moment`（全员/客机为任意已抵达站点补写署名瞬间）与 `neighborhood_outing_promote_milestone`（幂等升格纪念墙），`getKeepsakeMemoryDetail` 兼容回读 `nb-trip-*` 共同手账；③ `notices.ts` 感言请求注入真实聚餐模式/店名/外卖备注/添菜与食材/站点笔记/拾物故事与席间/同行片段；④ `plans.ts` 补齐 `proposedDate/StartHm/EndHm` 改期提案、`neighborhood_plan_reschedule`（改期重置成员为 `invited`）、`evaluateDue` 到点唯一提醒（`dueNotifiedAt`）与超时标 `missed`、`neighborhood_plan_start` 仅邀已答应伙伴并绑定 `linkedActivityId`、收桌/返程自动标 `completed`；⑤ 单/多宠同类活动互斥，`getActiveDining/Outing` 感知多宠并使 `bridge.ts` 自然切段静默避让。**前端**：同步落地 `NeighborhoodMeals.tsx`、`NeighborhoodTrips.tsx`、`SharedOutingSection.tsx`、`SharedDiningSection.tsx`、`SharedPlansSection.tsx`、`MenuTab.tsx`、`TableTab.tsx`。新增 `test/neighborhood-r10-outcomes.test.ts`。 | `npm run describe`（23 tools, 35 events）、`typecheck:webui`、`build:webui`、邻里 151/151 + 小灶/漫游/生活 239/239 = **390/390 全绿** |
| 2026-12-30 | 猫猫 | **Batch R11**（N≥3 社交深度闭环 + 精准 AI 回执 + 体验大统一） | **后端**：`shared-types.ts`、`lounge/coordinator.ts`、`runtime.ts`、`tools.ts`、`src/room/capture.ts`：① 新增公共客厅直邀（`autoInvite: true`）与事后补邀 `neighborhood_room_invite`，客机收到 `room_invite` 自动回发 `join` 确认入座（房主绝不抢跑硬塞静音或未确认邻居）；② `companion_neighborhood` 新增 `fridge_list` 与 `fridge_take` 共享食材查询与按份领取（工具总数仍守 23）；③ `companion_group_activity(status)` 全面升级，精准输出主持在线态、在场成员及 `peerId`、已离场名单、真实菜单/添菜人/食材、当前站点/票数/共同拾物；④ `sendEach` 全目标失败抛出真实错误透出 `failed: true`；⑤ `capture.ts` 将「双宠同框拍立得」统一为「邻里同框拍立得」。**前端**：`Lounge.tsx`（一键直邀+房主顶栏补邀面板）、`VisitPanel.tsx`（客座容量计入待接受邀请 `N/3` + 修正过时提醒文案）、`LoungeDrawer.tsx` & `RoomView.tsx`（拍立得 `quote` 严格同源授权过滤 + 拍完一键分享给同框伙伴）、`MailboxView.tsx`（多选收件人群寄 + 逐人回执与失败重试）、`FridgeSection.tsx`（任意合法数量领取 + 多对象捎饭）、`NowNeighborhoodStrip.tsx`（改用 `useNeighborhoodStream` 实时订阅 + 按 mode 展示聚餐 + 邀约/约定/待审精准路由 + 30 分钟内刚结束活动成果卡）、`GalleryPickerModal.tsx` & `Media.tsx`（新增 `allowedCategories` 与 `excludedIds` 杜绝误选非 `photo` 与补贴重算）、`NeighborhoodMeals.tsx` & `NeighborhoodTrips.tsx`（真实数据驱动的多人贡献速览徽章）、`SettingsView.tsx`（清理双宠文案并保留搜索别名）。新增 `test/neighborhood-r11-social.test.ts`。 | `npm run describe`（23 tools, 35 events）、`typecheck:webui`、`build:webui`、邻里 155/155 + 小灶/漫游/生活/房间 306/306 = **461/461 全绿** |
| 2026-12-30 | 猫猫 | **Batch R12**（邻里图片占用统计与安全回收 + AI 地点目录统一 + 单开邻里无死链兜底） | **后端**：`store.ts`（安全 `stat()`）、`media.ts`（`stats()` 与 `collectDetailed()` 统计本机缓存与共享中转密文体积，按引用保护与保留期安全回收）、`shared-types.ts` & `runtime.ts`（新增 `neighborhood_media_stats` / `neighborhood_media_cleanup`）、`assets.ts` & `tools.ts`（本机编辑预设地标同步覆盖公开目录，AI 同名地点提示用 `placeId`，缺省选点优先避开最近刚去过的地方）。**前端**：`Budget.tsx`（图片收发与压缩区新增缓存/中转占用统计与一键安全清理）、`NeighborhoodView.tsx` & `LivingView.tsx`（按 `dashboard.builtins` 隐藏未启用模块跳转并在单开邻里时内嵌食记/手账归档折叠区，彻底零死链）。扩充 `test/neighborhood-r11-social.test.ts`。 | `npm run describe`、`typecheck:webui`、`build:webui` 与全量回归全绿 |
| 2026-12-30 | 猫猫 + Codex (`gpt-6.3-astra`) | **双线 Batch R12.1**（`xhigh` 复审全部 10 项 P1 + 12 项 P2 彻底根治） | **Codex（后端 + `test/neighborhood-r12-1-fixes.test.ts` 15 项专项测试）**：统一客厅邀请握手删除 `openPublic` 抢跑、自动入房严格校验 `autoInvited/inviteExpiresAt/muted`、合影受众保护（`audiencePeerIds`）、实景拾物故事脱敏、共享中转清理止血（默认仅清本机、共享密文最低保留 30 天）、历史无分类照片兼容、共同约定 `scheduleRevision/scheduleUpdatedAt` 防旧 RSVP 误确认、客机超时不覆写发起人终态、`startPlan` 客厅直邀与串门逐人邀请、已开局禁改期与取消清理、同游撤权清 `visited[].notes` 署名、归档恢复幂等补完 `onFinished`、`setDishes` 护署名与超 12 食材拦截、暂停邻里不绕过单/多宠互斥、私房菜资产保护（禁红薯兜底与禁覆盖既有菜谱）、`room-bridge.ts` 读 `.bin` 并受邻里开关隔离、AI 冰箱 `quantity` 放宽与 `offerId` 归属双向校验。**猫猫（前端 13 文件同步加固）**：`Budget`、`MailboxView`、`FridgeSection`、`VisitPanel`、`SharedPlansSection`、`GalleryPickerModal`、`NowView`、`NowNeighborhoodStrip`、`NeighborhoodTrips`、`NeighborhoodMeals`、`LivingView`、`LoungeDrawer`、`RoomView` 全部与新后端契约对齐。 | `npm run describe`（23 tools, 35 events）、`typecheck:webui`、`build:webui`、**478 / 478 全绿** |
| 2026-12-30 | 猫猫（严格按 Codex `xhigh` 评审契约实现） | **Batch R13**（玩法 A：「朝暮邻里 · 同屋相见」多客同屋互见 + 客客单跳零 Token 轻互动 + 一键进公共客厅） | **后端**：新增 `src/neighborhood/visit-roster.ts`（房主端权威同屋名单、临时随机 `guestRef` 映射、版本号递增、心跳补全、严格 9 步中继校验与幂等去重、清场）；扩展 `shared-types.ts`（`NeighborPermissions.coVisit` 默认关闭、`CoGuestCard`/`CoVisitRoster`/`CoVisitEmote`/`VisitOpenLoungeResult`）、`pairing.ts`、`protocol.ts`（`coVisitFrame` 严格白名单投影与 `NeighborhoodCapabilities`）、`transport.ts`（复用 `seq=0` 认证控制帧与能力协商，不写磁盘不占业务序号）、`visits.ts`（完整生命周期清场 + 房主重启 `hostBootId` 即刻失效 + `recordGroupPhoto` 记录本机私有合影参与者索引）、`runtime.ts`（`neighborhood_visit_co_emote` 与 `neighborhood_visit_open_lounge` 逐人校验/幂等/不建空房）、`world.ts`（`room_capture_gallery` 在开启邻里时落盘稳定 `peerId` 合影索引）。**前端**：`Pairing.tsx`（独立 `coVisit` 开关与隐私说明 + 邀进客厅改用 `autoInvite`）、`VisitPanel.tsx`（同屋伙伴 5 种轻互动 + 一键进客厅逐人回执与直达）、`LoungeDrawer.tsx`（统一互动对象选择器与同屋徽章）、`NeighborhoodView.tsx`、`Lounge.tsx`（展示待确认的「邀请中」成员）。新增 `test/neighborhood-r13-covisit.test.ts`（覆盖 A-01 至 A-18 + 单宠关闭态零污染）。 | `npm run describe`（23 tools, 35 events）、`typecheck:webui`、`build:webui`、**481 / 481 全绿** |
| 2026-12-30 | 猫猫（严格按 Codex `xhigh` 评审契约实现） | **Batch R14**（玩法 B：红邮筒手抄私房菜谱卡片互赠 + 小灶菜谱原生寄出 + 接收端无覆盖安全学做/改名另存/馋虫心愿） | **后端**：扩展 `shared-types.ts`（`PublicRecipeCard`/`NeighborhoodRecipePreview`/`NeighborhoodRecipeApplyResult`/`NeighborMail.recipe` & 本机私有 `recipeApplied`）、`protocol.ts`（`publicRecipeCard` 严格白名单：菜名≤24、风味≤4×12、内置食材 1–12 拒自定义、步骤 1–6×80，不携带 `dishId`/贴纸/私人笔记）、`transport.ts`（能力协商 `recipeMail: 1` 与持久化缓存防向旧版丢包）、`assets.ts`（`previewRecipeCard` 禁止导出隐藏彩蛋菜谱、过滤自定义食材并产出清晰 `warnings`；`applyReceivedRecipeCard` 继承 P1-10 同名/别名冲突保护与另存/心愿写入）、`mail.ts`（`applyRecipe` 严格只从本机收件箱重读并复验，幂等防重且绝不向寄件人同步学习结果）、`runtime.ts`（新增 `neighborhood_recipe_preview` 与 `neighborhood_mail_recipe_apply` 且受 `diningEnabled` 开关保护）。**前端**：`MenuTab.tsx`（`DishDetail` 新增「寄给邻居学做」公开预览+多选群寄）、`MailboxView.tsx` & `mailbox.css`（收件箱新增「含手抄菜谱」筛选、手抄卡片渲染、「学做收进私房菜（冲突内联改名另存）」与「加入馋虫心愿」、写信页可选附带并预览菜谱卡）。新增 `test/neighborhood-r14-recipe-mail.test.ts`。 | `npm run describe`（23 tools, 35 events）、`typecheck:webui`、`build:webui`、全回归全绿 |
| 2026-12-30 | 猫猫（严格按 Codex `xhigh` 评审契约实现） | **Batch R15**（玩法 C：纯本机只读多宠邻里共同回忆档案原生融入「羁绊分析」与「时光年鉴」） | **后端**：新增纯本机只读聚合模块 `src/neighborhood/memories.ts`（零写入、零新协议；按稳定 `peerId/activityId/transferId/galleryId` 去重聚合：多宠食记共同参与、多宠同游调用 `participantVisitedInInterval` 精准计算共同到访角落交集、红邮筒收发去重且绝不泄露私信正文、共同约定仅计 `completed` 且与关联聚餐/同游防双倍叠加、共享冰箱仅计无复核挂起的 `received` 终态、可验证合影仅读带稳定 `peerIds` 的本机索引并对早期未归属合影如实单列绝不按昵称猜测；全量如实标明 `partial` 留存范围）；扩展 `shared-types.ts` 与 `runtime.ts` 新增 POST 只读 RPC `neighborhood_memories({ from?, to?, peerId? })`。**前端**：新建 `src/webui/features/bond/NeighborMemoriesSection.tsx` & `bond.css` 样式，原生融入 `BondView.tsx`（复用 30 天/90 天/1 年/全部范围、自然可解释摘要、每日真实活动热力格、折叠高光与数据范围说明，绝不虚构百分制亲密分）与 `YearBookPanel.tsx` / `CalendarView.tsx`（默认折叠同期本机只读预览，明确与导出 HTML/Markdown 和 AI 提示词完全隔离；单宠关闭态 0 请求 0 渲染）。新增 `test/neighborhood-r15-memories.test.ts`。 | `npm run describe`（23 tools, 35 events）、`typecheck:webui`、`build:webui`、**491 / 491 全绿** |
| 2026-12-30 | 猫猫 + Codex (`gpt-6.3-astra`) | **双线 Batch R15.1**（`xhigh` 终审 R13–R15 全部 5 项 P1 + 14 项 P2 彻底根治 + 关闭态历史邻里数据全链路隔离） | **合影/串门/开厅安全（P1-1~2、P2-1~4）**：`protocol.ts`/`transport.ts`/`visits.ts` 将缺失 `groupPhoto` 严守为 `false`、`seq=0` 控制帧带实时 `visitPhoto` 并在 `accept()` 即刻刷心跳同步撤权；`visit-roster.ts` 维护单调 `rosterFloor` 与轻互动 `emote_ack` 准确态；`lounge/coordinator.ts` 追踪逐人 `inviteStates` 并在 `tick()` 标超时、`join` 严格验 `invited` 与 `expiresAt` 拒迟到入座；`runtime.ts` 绑定 `requestId -> (hostRoomId, visitIds)` 冲突拒跑且关房不静默重建；`VisitPanel.tsx`/`Lounge.tsx` 使用稳定 `loungeOpId` 并实时清理离线勾选。**手抄菜谱加固（P1-3、P2-5~9）**：`assets.ts`/`mail.ts` 彻底禁传裸 `recipe` 对象、强制走服务端 `recipeDishId + previewHash + clientRequestId` 重算与双端幂等、清洗菜名/风味/步骤中泄露的自定义食材名、先落盘意图再写菜谱、按 `dishId` 圆梦心愿与 `already_applied` 防重、修 `gift.quantity === undefined` 严拒 `null`、`recipeAccepted -> recipeDeliveredAt` 投递回执；`MenuTab.tsx`/`MailboxView.tsx` 切菜立清旧预览并保留群寄逐人已成功状态。**单宠关闭态彻底隔离（P1-4~5）**：`life/store.ts` 提取共享 `filterVisibleActual`，`life/{calendar,bridge,year-book}.ts` 与 `world.ts` 在 `builtinNeighborhoodEnabled=false` 时统一从展示/日历/规划上下文/`life_request_plan`/`life_year_book_invite`/年鉴 HTML & Markdown 导出中过滤历史 `nb-dining:/nb-outing:` 实录、`nb-trip-` 拾物与历史邻里合影（不删磁盘原文件），开启态默认预选 18 张也不自动混入邻里合影。**共同回忆稳健性（P2-10~14）**：`memories.ts`/`visits.ts`/`NeighborMemoriesSection.tsx` 复用 `readGalleryRecords` 区分有效/已删/淘汰/未归属合影、按实例时区算 `range`、完成约定核实际归档参与成员、16 MiB 限额与单来源降级 `missingSources`、解绑标注 `unbound` 与无名兜底 `邻里伙伴 #xxxxxx`、首次展开才拉取且按 `queryKey` 防残影。 | `npm run describe`（23 tools, 35 events）、`typecheck:webui`、`build:webui`、邻里 187/187 全绿 |
| 2026-12-30 | 猫猫 | **Batch R16**（原生闭环：「从共同回忆『再约一次』」纯只读草稿提取 + 稳定 ID 权限交集核验 + 幂等发约） | **后端**：`shared-types.ts` 新增 `SharedPlanRebookCandidate`、`SharedPlanRebookDraft`、`neighborhood_plan_rebook_draft` POST RPC 并扩展 `neighborhood_plan_propose` 接受可选 `clientRequestId`；`plans.ts` 实现 7 天滚动 `plan-propose-intents.json` 幂等账本（同键同参复用原 `planId` 且仅补投未送达收件人，换参报冲突，并严格复查 `sharedActivities` 与容量）；`runtime.ts` 实现纯只读 `rebookPlanDraft({ kind, activityId })`（仅用稳定 `peerId` 核验共同参与证据与当前绑定/未静音/双方 `sharedActivities` 交集，绝不按同名追认新绑定，绝不复制私人备注/私信/合影，零写入零发包零唤醒 AI，自动避开过去时刻生成次日默认窗口）。**前端**：新建 `src/webui/features/neighborhood/RebookPlanModal.tsx`（只读拉草稿、分列可勾选伙伴与不可邀原因、编辑日期/时段/标题/附言、稳定 `clientRequestId` 复用 `neighborhood_plan_propose`），原生接入 `NeighborMemoriesSection.tsx`（仅羁绊页 `mode==='bond'` 的聚餐/同游高光行，年鉴只读预览不渲染）、`NeighborhoodMeals.tsx`（食记卡片）与 `NeighborhoodTrips.tsx`（同游手账卡片）。新增 `test/neighborhood-r16-rebook.test.ts`（覆盖双宠/四宠、同名不串人、改名保身份、离队重入验证、排除婉拒、解绑同名不追认、删除归档拒开、断盘重试补投幂等与换参冲突、SSR 与单宠关闭态零入口）。 | `npm run describe`（23 tools, 35 events, 832 chars）、`typecheck:webui`、`build:webui`、19 套邻里 113/113 + 核心单宠 315/315 = **428 / 428 全绿** |
| 2026-12-30 | 猫猫 | **Batch R16.1**（独立红队深度审计清零：全部 R16 P0/P1/P2 + R15.1 5 处漏网 + 小房间共同拾物回看手账死链根治） | **R16 安全与幂等加固**：① [P0-1] `plans.ts`/`runtime.ts` 注入双向 `canActivity` 回调并在 `rebookPlanDraft`/`propose`/`receive` 三端彻底收口（对端单向关 `sharedActivities` 拦截、对端静音或关闭对应模块权限拒收不落盘）；② [P0-2/P1-2] `plans.ts`/`protocol.ts` 导出 `planWindow` 标准化 `fingerprint`、拦含自身 `peerId`、先 `assertUnique()` 再落盘、命中已取消/已完成/已错过约定严禁补投复活、仅对明确存在挂起失败记录且仍具权限的收件人按 `latest()` 补投、淘汰 intent 明确报错不重建；③ [P1-1/P2-1] `assets.ts` 新增 `participantsOverlapInActivity` 与同游站点交集联检防错峰离队误入候选、`rebookPlanDraft` 剥重复再约前缀并过 `publicName` 兜底；④ [P1-3] `RebookPlanModal.tsx` 切换回忆完整清空旧状态、提交中禁 Esc/蒙层/关闭、同名伙伴 `#peerId6` 消歧、前端校验 `startHm < endHm`、展示 `deliveryWarning`、支持 `onOpenPlans` 直达共同约定与调用处全加 `key`。**R15.1 5 处漏网根治**：① `life/bridge.ts` 月度回忆册导出关闭态过滤历史 `邻里同框拍立得`；② `visits.ts`/`shared-types.ts`/`VisitPanel.tsx` 客机完整消费 `emote_ack` 并在快照/UI 回显房主转发或拒收原因，独立串门面板支持多房切换；③ `Lounge.tsx`/`runtime.ts` 对 Scoped 客厅隐藏无效「复制客厅邀请」并给 `openLoungeCache` 加 64 条/30 分钟上限；④ `mail.ts`/`MenuTab.tsx`/`runtime.ts` 带 `clientRequestId` 发信成功后再写发件箱防幽灵信、按码点安全截断、统一 `diningEnabled?.() !== true`；⑤ `Shared.tsx`/`Trips.tsx`/`NeighborhoodTrips.tsx`/`MealsTab.tsx`/`NeighborhoodMeals.tsx` 彻底修复小房间共同拾物跳 `nb-trip-*` 误报「这趟手账已不在册」的死链 Bug，实现 `nb-trip-*`/`nb-meal-*` 跨分页自动翻页并高亮定位。补齐全部红队回归断言（含显式断言 23 工具与邻里增量为 3）。 | `npm run describe`（23 tools, 35 events, 832 chars）、`typecheck:webui`、`build:webui`、19 套邻里 113/113 + 小灶/漫游/生活/庆典 244/244 全绿 |
| 2026-12-30 | 猫猫 | **Batch R16.2**（基于实机日志根治「共厨 & 同游光速速通、0 现场对话、系统刷屏、客机撞阶段懵圈与入席自回声」） | **共厨 + 同游双端对称重塑**：① **AI 防速通自然节拍护栏**：`shared-types.ts`、`Budget.tsx` 新增 `autonomy.activityStepPaceSec`（`0–300` 秒，默认 `25` 秒），`runtime.ts`（`checkAiActivityPace`/`markAiActivityStep`）与 `tools.ts` 对 AI 主厨/队长的 `dining_step`/`dining_finish`/`outing_depart`/`outing_advance`/`outing_finish` 实施最小节奏间隔拦截并明确引导 `end_turn` 等伙伴与主人聊两句（**绝不限制主人 WebUI 手动按钮操作**），活动结束自动清理；② **现场活人发言直通 + 告别刷屏**：`companion_group_activity` 新增可选 `say`（≤240 字）与 `runtime.sayInActivity`（严格复用权限与人工审核机制），同步升级 `lounge_chat` 支持直发当前活动房；带 `say` 时不再多发冗余系统播报，同时精简 `activityUpdate` 文案（动作仅播动作本身、加菜播「XXX 加了一道菜」、阶段仅播精简阶段名，不再每步重复贴菜名 13 遍）；③ **实时错位指引**：`dining.ts`/`outing.ts` 阶段或投票错位报错直接告知当前阶段及此刻可做动作/可投站点列表；④ **去自回声与修双标点**：`autonomy.ts` 修复客机刚接邀拿到首帧 `inviting` 状态被误判「伙伴入席啦/入队啦」白烧一轮的回声 Bug，并修净 `邀请入席。，由主厨推进` 双标点。在 `test/neighborhood-autonomy.test.ts` 新增 R16.2 端到端双宠共厨+同游全链路回归测试。 | `npm run describe`（23 tools, 35 events, 832 chars）、`typecheck:webui`、`build:webui`、全部邻里与活动套件全绿 |
| 2026-12-30 | 猫猫 + Codex (`gpt-6.3-astra`) | **双线 Batch R16.3**（Codex `xhigh` 复审全部 2 P0 + 8 P1 + 8 P2 清零 + 11:50 串门实机 4 项优化 + 单宠感官引擎无缝接入多宠共厨/同游 + 进行中生图私有挂钩） | **Codex（15 文件 + 8 测试文件）**：[P0-01] `lounge_chat` 活动房路由与草稿审阅受众精确匹配；[P0-02/P1-01/P2-03] 公开发言先于状态变更校验、私聊混批拦截、污染轮次/人工审核转真实草稿、主客对称静音拦截；[P1-02/03/04] 共同约定全链路双向权限复查、取消重连不补发 `propose` + 14 天墓碑防复活、先落固定 `planId` 与标准化指纹且 7 天不静默淘汰；[P1-05] 共厨离席重入保留 `previousIntervals` 防再约误拉人；[P1-08/P2-04/05] 红邮筒指纹哈希与删除脱敏、缺失发件补记、`recipePreviewHash` 与 `clientRequestId` 强验；[P2-01/02/06/08] 精准加菜归因、客机带 `say` 抑制冗余动态、`emote_ack` 绑定本次访问并离场清场、`openLoungeCache` 30 分钟 TTL 检查；**11:50 串门实机优化**：`visit_invite`/`visit_emote` 支持 ≤80 字公开附言 `note`、通知带真实房间名、单次串门超 2 次贴标后停止引导互回防乒乓。**猫猫（感官引擎桥接 + P1-06/P1-07 关闭态资产隔离 + 前端 P2-06/07）**：新建 `src/neighborhood/sensory.ts` 直接复用单宠 `src/dining/{dishes,enrichment,ingredients,kitchen}.ts` 与 `src/outing/{presets,service}.ts`，在 `tools.ts`（`dining_step/action`、`outing_depart/advance/action`）与 `autonomy.ts`（`progress`）输出真实分步做法、香气、口感、装盘、一口画面、余味、厨房小奇遇、实时辰/雨景风物与旅拍取景建议（零读私密偏好/隐藏彩蛋/自定义食材/经纬度）；`dining.ts`/`outing.ts`/`runtime.ts`/`world.ts` 接通进行中 `companion_draw` 常规照片自动私有挂钩 `localGalleryIds`（绝不发给邻居）；`life/month-book.ts`、`dining/{market,store,service,panel}.ts`、`outing/room-bridge.ts`、`room/service.ts`、`world.ts` 彻底隔离关闭邻里时的历史 `nb-meal-*` 留饭、`nb-trip-*` 拾物/房间摆件与月度回忆册食记配图/纪念卡封面历史合影（零删磁盘）；修复 `VisitPanel.tsx` 同屋 ack 持久化与 `Lounge.tsx` 切房清草稿。 | `npm run describe`（23 tools, 35 events, 832 chars）、`typecheck:webui`、`build:webui`、邻里 206/206 + 专项验证全绿 |
| 2026-12-30 | 猫猫 | **Batch R17**（时光日历 × 朝暮邻里原生融合 & 2–N 重名消歧 & 羁绊原记录直达） | **后端**：`src/life/{types,calendar,bridge}.ts`、`src/neighborhood/runtime.ts`（`calendarData(from, to, tz)`）与 `src/world.ts`（`LifeServiceHost.getNeighborhoodCalendarData`）：仅在开启邻里时按实例时区将本机参与的共同约定、共厨食记与同游手账（站点按 `participantVisitedInInterval` 精确裁剪）聚合进 `calendar_month`、`calendar_day` 与 `life_overview`（今日/明日共同约定防撞车），稳定 `peerId` 刷新最新伙伴名，绝不透出 `myNote` 或私信；关闭邻里时 0 磁盘读、0 `neighborhood*` 返回字段。**前端**：`CalendarView.tsx` 新增月历 `NeighborhoodDayMark` 徽标与 `DayNeighborhoodSection` 日详情折叠节（就地答应/婉拒待回应约定、2–N 重名 `#peerId6` 消歧、深链直达 `nb-meal-*`/`nb-trip-*` 完整食记/手账、复用 `RebookPlanModal` 再约一次）；`ScheduleView.tsx` 24h 时间轴上方新增「今日/明日邻里共同约定」防撞车提醒条；`NeighborMemoriesSection.tsx` 羁绊页高光新增「查看原记录」直达原食记/手账（年鉴只读模式保持隐藏）。新增 `test/neighborhood-r17-calendar-deeplink.test.ts`。 | `npm run describe`（23 tools）、`typecheck:webui`、`build:webui`、R17 4/4 + 全量回归全绿 |
| 2026-12-30 | 猫猫 | **Batch R18**（串门完整体验三件套：消除影分身 + 串门时长/续杯/温和二段送客提醒/睡前自动回家 + 访客告别便签 + Carbon High 终审 3 P1 / 5 P2 清零） | **消除影分身**：`src/room/{types,service}.ts`、`src/world.ts`、`src/webui/features/room/{RoomView,LoungeDrawer}.tsx`：本宠串门中（`visiting`）自动接入小房间原生 `isAway`（不盖过单宠漫游），3D/2.5D/此刻迷你橱窗及 `companion_room(look)` 工具同步隐藏本宠立绘贴纸并在桌上显示「🏠 串门留言纸条」与「叫她回家」快捷按钮，离场后自动实时现身。**串门时长、续杯与自动回家**：`shared-types.ts`、`protocol.ts`、`visits.ts`、`autonomy.ts`、`runtime.ts`、`VisitPanel.tsx`、`Budget.tsx`：新增可配置 `autonomy.visitDurationMin`（`0–240` 分钟，默认 `30` 分钟，`0` 不限时）；双方入座初始化 `untilAt`，新增 `neighborhood_visit_extend` 与 `extend` 协议支持一键「☕ 续杯 +30m」双向同步延长（双端 `240m` 封顶、不限时态不被降级、拒恶意过期时间）；到点先向双方各发 1 次温和告辞/送客提醒（不粗暴踢人），超时缓冲（客 10 分钟 / 主 12 分钟）无续杯或入睡/新跨免打扰（且近 15 分钟无续杯）自动礼貌回家并留字条。**访客告别便签 & 关闭态防删盘终审清零**：`protocol.ts`、`visits.ts`、`tools.ts`、`room/{types,store,service}.ts`、`dining/panel.ts`、`world.ts`：`visit_leave` 支持可选 ≤80 字公开告别附言 `note`（污染轮次严格剥离），来客离开落盘房主小房间便签（标注 `🏠 访客 · 昵称`）；彻底修清 Carbon High 终审发现的 3 P1 + 5 P2（关闭态 `room_save_state`/`room_space_update`/`interactWithRoomCharacter` 写盘合并保留隐藏访客便签与 `nb-trip-*`/合影摆件严禁删盘、房间相框/贴纸/相册/`companion_room(look/frame)` 隔离 `邻里同框拍立得`、小灶全部写 RPC 过滤 `nb-meal-*` 且禁删盘、同游空站点不误回退、`close/revoke/pause` 清理孤儿留影挂钩）。新增 `test/neighborhood-r18-visit-experience.test.ts` 并补齐全部负向回归断言。 | `npm run describe`（23 tools, 35 events, 832 chars）、`typecheck:webui`、`build:webui`、邻里 213/213 + 单宠核心 258/258 = **471 / 471 全绿**；Carbon High 红队终审复验 **`PASS`（0 P0 / 0 P1 / 0 P2）** |

### 2026-12-28 · Codex · Batch R2 实录

- **通信和宿主**。新增 `neighborhood_dining_ask_note`、`neighborhood_outing_ask_note`、`neighborhood_react`，在 `accept` 投影 `lounge`、在 `members` 投影 `binding`、在 `neighborhood_send` 与 `owner_request` 支持可选 `activityRevision`。本地事件 `companion.neighborhood.notice` 与公共 `companion.neighborhood.turn` 分开结算。
- **后端文件**。`src/{definition,world}.ts`、`src/neighborhood/{shared-types,protocol,transport,runtime,dining,outing,fridge,visits}.ts`、新增 `src/neighborhood/notices.ts`、`src/neighborhood/lounge/{coordinator,scheduler,speaker}.ts`。信件和礼物查阅复用现有 `mail.ts` 收件快照。
- **邻里与房间 UI**。新增 `src/webui/features/neighborhood/{ActivityChat,NoticeButton}.tsx`，移除 `src/webui/features/neighborhood/ActivityLoungeButton.tsx`。更新同目录 `{Chat,Lounge,NeighborhoodView,SharedDiningSection,SharedOutingSection,MailboxView,FridgeSection,VisitPanel}.tsx`、`neighborhood.css` 及 `src/webui/features/room/LoungeDrawer.tsx`。
- **小灶与漫游 UI**。`src/webui/features/dining/{MealsTab,NeighborhoodMeals,PantryTab}.tsx`、`src/webui/features/outing/{Trips,NeighborhoodTrips}.tsx`。生成产物为 `describe.json`、`dist/webui.js` 和 `dist/webui.css`。
- **测试文件**。更新 `test/neighborhood-{dining,outing,mail,fridge,visit,lounge,ui,multiprocess}.test.ts`，同时回归 `test/neighborhood-{core,photo}.test.ts`。新增 9 项，覆盖绑定房生命周期、六条前情、双端独立进程实况与授权恢复、联动版本和节流、私房通知冷却、感言回填和混批保护、四类轻反应及活动与普通客厅界面隔离。
- **验证**。`node tools/gen-describe.mjs` 生成 21 个工具、33 个事件、832 字符常驻提示。`npm run typecheck:webui`、`npm run build:webui` 通过。对上述 10 个测试文件一次执行 `node --test`，70 项通过，失败、取消、跳过均为 0。使用临时数据、真实双进程通信、宿主事件与气泡模拟、四主题服务端渲染，未访问实际桌宠实例。

### 2026-12-29 · Codex · Batch R5 实录

- **P0-08 可靠传输**。私有 `outbox/pending/<channelId>/<12 位序号>.json` 保存未确认密文，兼容原 `outbox/<channelId>.json` 中的单包写入意图。认证心跳与控制握手交换 `ackedSeq / sentSeq`。按通道、方向、连续序号清理本机和共享区的已确认包，缺包补原密文，游标不越过缺口。旧包无副本时双方可据告警核对交易。容量、恢复窗口和存储边界见 2.2、3.1。
- **P0-10 活动结算**。接受邀请先保存 `pending`。主持方原子冻结 `SharedMealResult` 或 `SharedTripResult` 与 `pendingResults`，本机归档中断由重启补完。客机以活动编号和参与凭据归档，保存按通道区分的收讫凭据后发送 `result_ack`。重复投递补回执，主持方逐人移除。认证建连钩子 `onPeerOnline(peer)` 补接受、待确认结果、活跃活动当前版本和授权房间，不重启调度。详见 3.6。
- **P1-04 / P1-05 发话和重连**。`owner_request` 新增可选 `requestId / expiresAt`，`owner_ack` 回送成功序号或拒收原因。客机等待最多 15 秒，失败保留草稿。加入时记录 `joiningSince`，失效房间回复 `close`。重连定向发送 `members` 与 `room_sync`，包括最新成员、思考状态、跳过原因、近期轨迹和最多 6 条公开消息。前后端依据 `thinkingExpiresAt` 结束过期提示。详见 3.2。
- **P1-10 / P1-18 悬账与配对**。解绑前列出未结清食材，解绑后按原通道保留只读 `review` 凭据，不给已提交交易退款。配对恢复仅使用本机 `pairing-pending.json`，沿用原 2 分钟有效期，完成及超时清理。权限展开、保存、快照变化时同步最新值。详见 3.1、3.5。
- **RPC 与快照**。本批次没有新增 RPC 方法。沿用 `neighborhood_send`，客机成功值仍为 `{ forwarded: true }`，只在确认成功后返回。沿用 `neighborhood_{dining,outing}_{accept,finish}`、`neighborhood_invite_create`、`neighborhood_invite_accept`、`neighborhood_binding_confirm`、`neighborhood_binding_remove`、`neighborhood_permissions_get` 和 `neighborhood_permissions_save`。`neighborhood_status`、`neighborhood_snapshot`、`neighborhood.snapshot` 补充 `channelWarnings` 与 `permissions`。冰箱快照及 `neighborhood_fridge_state` 的交易行增加 `ingredientName` 与可选 `review`。
- **后端文件**。`src/neighborhood/{transport,store,protocol,pairing,fridge,dining,outing,runtime,shared-types}.ts`、`src/neighborhood/lounge/coordinator.ts`，新增 `src/neighborhood/activity-results.ts`。
- **前端及生成产物**。`src/webui/features/neighborhood/{Chat,Pairing,FridgeSection,NeighborhoodView}.tsx`。重新生成 `describe.json`、`dist/webui.js`、`dist/webui.css`。未增加单宠关闭态的监听、计时器、工具或提示。
- **专项与回归**。`test/neighborhood-{core,lounge,multiprocess,dining,outing,fridge,ui}.test.ts` 新增 9 项。覆盖缺包、坏包、无副本、配对重启与过期、接受后中断、结果首投和回执丢失、主厨归档中断、重复结算与删除防复活、静音与超时、真实双进程重连、过期思考、逐字保留草稿和强制解绑后重新配对。首次全量运行中，旧串门断言将正常的累计清理判为文件变化。`test/neighborhood-photo.test.ts` 改为等待旧包清理后同时验证轻互动期间中转文件和双向发件序号不变。
- **最终验收**。`node tools/gen-describe.mjs` 生成 21 个工具、33 个事件、832 字符常驻提示。`npm run typecheck:webui` 与 `npm run build:webui` 通过。一次 `node --test` 运行上述 8 套、`test/neighborhood-{visit,mail}.test.ts` 和 `test/{backup-migration,proactive-console,studio-comfy-idle-free,dining,outing}.test.ts`，共 15 套，**102/102 通过，失败、取消、跳过均为 0**。测试使用临时实例、故障模拟和真实本机双进程，未接触实际桌宠实例。
