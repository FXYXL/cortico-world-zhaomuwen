/**
 * 朝暮温-夕拾温 · 内置生图工坊核心类型定义。
 * 支持多档案（云端多协议 + 预留本地 ComfyUI）、独立密钥存储、关键词词表、本地相册与可选 QQ 发送通道。
 */

export type StudioBackendKind = 'cloud' | 'comfyui';

export type CloudRequestStyle = 'auto' | 'openai' | 'chat' | 'gemini' | 'siliconflow' | 'task' | 'template';

export type CloudRefMode = 'auto' | 'edits' | 'json' | 'none';

export type QqSendMode = 'off' | 'mirror' | 'onebot';

export type ComfyArchKind = 'illustrious' | 'anima' | 'krea2' | 'moss' | 'qwen' | 'custom';

export type ComfyPromptMode = 'direct' | 'append_desc';

/** 本地正向提示词起手顺序：prefix_first=档案前缀优先（默认）；trigger_first=激活词优先。 */
export type ComfyPromptOrder = 'prefix_first' | 'trigger_first';

/** 本地 LoRA 分层挂载来源：profile=档案常驻默认；style=画风快捷包；library=素材库（人物/服饰/场景/道具）；extra=单次额外叠加。 */
export type ComfyLoraLayer = 'profile' | 'style' | 'library' | 'extra';

export interface ComfyLoraItem {
  file: string;
  strength?: number;
  trigger?: string;
}

/** 本地档案专属常驻 LoRA 权重快捷包：只覆盖该档案 comfyDefaultLoras 的权重（设为 0 时本包跳过挂载与触发词）。 */
export interface ComfyLoraWeightPreset {
  id: string;
  name: string;
  /** 一句话适用场景说明（供面板预览与角色切换时参考）。 */
  note?: string;
  /** 按常驻 LoRA 文件名（规范化键）映射的权重覆盖；未包含的新增常驻 LoRA 自动沿用基础默认权重。 */
  weights: Record<string, number>;
}

/** 画风 LoRA 快捷包：按架构自动匹配画风 LoRA 与激活词，可选覆盖角色 LoRA 权重防厚涂拔河，云端可降级走风格短语。 */
export interface StudioStylePreset {
  id: string;
  name: string;
  /** 一句话氛围说明（供面板预览与角色选画风时参考）。 */
  note?: string;
  /** 按本地 ComfyUI 架构绑定的画风 LoRA（如 krea2 / moss / anima / illustrious / all）。 */
  loras: Record<string, ComfyLoraItem>;
  /** 可选：启用该画风时自动把人物 LoRA 权重微调到此值（0.1–2.0）。 */
  charLoraStrengthOverride?: number;
  /** 可选：附带画风短语（云端模式或本地该架构未绑 LoRA 时并入提示词）。 */
  promptHint?: string;
}

export interface StudioComfyWorkflowSummary {
  nodeCount: number;
  loras: string[];
  hasPositive: boolean;
  hasNegative: boolean;
  hasImageInput: boolean;
  imageSlotCount: number;
  placeholders: string[];
}

export interface StudioComfyWorkflowItem {
  id: string;
  name: string;
  arch: ComfyArchKind;
  updatedAt: number;
  summary: StudioComfyWorkflowSummary;
  graph: Record<string, unknown>;
}

export interface ComfyProbeResult {
  online: boolean;
  url: string;
  comfyVersion?: string;
  gpuName?: string;
  vramTotal?: number;
  vramFree?: number;
  queueRunning?: number;
  queuePending?: number;
  checkpoints: string[];
  unets: string[];
  ggufUnets: string[];
  clips: string[];
  clipTypes: string[];
  vaes: string[];
  loras: string[];
  samplers: string[];
  schedulers: string[];
  hasQwenImage21?: boolean;
  error?: string;
}

export interface ComfyQueueJobView {
  id: string;
  status: 'queued' | 'running' | 'done' | 'error' | 'cancelled';
  profileId: string;
  profileName: string;
  arch: string;
  prompt: string;
  source: 'tool' | 'panel';
  isRedraw?: boolean;
  createdAt: number;
  startedAt?: number;
  finishedAt?: number;
  progressText?: string;
  error?: string;
  recordIds?: string[];
  filenames?: string[];
}

export interface ComfyQueueSnapshot {
  running: ComfyQueueJobView | null;
  queued: ComfyQueueJobView[];
  recent: ComfyQueueJobView[];
}

export interface StudioProfile {
  id: string;
  name: string;
  backend: StudioBackendKind;
  /** 云端接口地址（支持短名如 ark/openai/dashscope/siliconflow 或完整 URL）。 */
  endpoint: string;
  model: string;
  requestStyle: CloudRequestStyle;
  refMode: CloudRefMode;
  size: string;
  maxRefs: number;
  timeoutSec: number;
  /** 额外 JSON 请求体参数（template 模式下作为完整请求体模板）。 */
  extraBody: string;
  /** 额外自定义请求头 JSON（如 {"X-Custom-Header":"value"}）。 */
  extraHeaders: string;
  /** 可选：该档案未单独保存密钥时回退读取的环境变量名（如 ARK_API_KEY / OPENAI_API_KEY）。 */
  apiKeyEnv?: string;
  /** 是否保留服务商水印（默认 false 尽量关闭水印）。 */
  watermark: boolean;
  /** 本地 ComfyUI 服务地址（默认 http://127.0.0.1:8188）。 */
  comfyUrl?: string;
  /** 本地 ComfyUI 架构（illustrious / anima / krea2 / moss / qwen / custom）。 */
  comfyArch?: string;
  /** 可选：绑定已导入的自定义工作流 ID 或本地 JSON 文件路径（留空则走内置架构管线）。 */
  comfyWorkflow?: string;
  /** 主模型文件名（Checkpoint 或 UNET/Diffusion Model）。 */
  comfyDefaultModel?: string;
  /** 文本编码器 CLIP 文件名（Anima / Krea2 / MOSS / Qwen 必填）。 */
  comfyClip?: string;
  /** 可选 CLIP 类型覆盖（如 cosmos / krea2 / moss_image / qwen_image；留空按架构自动匹配）。 */
  comfyClipType?: string;
  /** VAE 文件名（留空时 Illustrious 沿用 Checkpoint 自带 VAE）。 */
  comfyVae?: string;
  comfySteps?: number;
  comfyCfg?: number;
  comfySampler?: string;
  comfyScheduler?: string;
  /** 可选：AuraFlow/SD3 偏移参数 shift（高级采样微调）。 */
  comfyShift?: number;
  /** 可选：档案默认正面质量/画风词前缀。 */
  comfyPositivePrefix?: string;
  /** 可选：档案默认正面收尾质量/风格后缀。 */
  comfyPositiveSuffix?: string;
  /** 可选：正向拼词起手顺序（默认 prefix_first：档案前缀在激活词前）。 */
  comfyPromptOrder?: ComfyPromptOrder;
  /** 可选：LoRA 四层挂载先后顺序（默认 profile -> style -> library -> extra）。 */
  comfyLoraOrder?: ComfyLoraLayer[];
  /** 可选：档案默认负面提示词。 */
  comfyNegative?: string;
  /** 是否允许向本地工作流传入素材库/附加参考图（Qwen-Image 2.1 或带 LoadImage 槽位的自定义工作流有效）。 */
  comfyUseRefs?: boolean;
  /** 是否允许该本地档案作为图生图重绘引擎（五大内置架构默认支持，用户可按需勾选或关闭）。 */
  comfyAllowRedraw?: boolean;
  /** 本地提示词组装方式：direct=仅自动补 LoRA 激活词与前缀、正文全由角色/用户自由直写；append_desc=自动附带素材库人物/服饰外观描述。 */
  comfyPromptMode?: ComfyPromptMode;
  /** 可选：给对话角色看的当前档案写词风格指引（留空按架构自动提供默认指引）。 */
  comfyPromptGuide?: string;
  /** 可选：该档案常驻叠加的画风/辅助 LoRA 列表（人物与服饰 LoRA 由素材库自动按架构联动）。 */
  comfyDefaultLoras?: ComfyLoraItem[];
  /** 可选：本档案常驻 LoRA 权重快捷包列表（只管常驻 LoRA 权重配比，免去为不同权重多开重复档案）。 */
  comfyLoraWeightPresets?: ComfyLoraWeightPreset[];
  /** 可选：本档案当前默认生效的常驻权重包 ID（留空则沿用 comfyDefaultLoras 基础权重）。 */
  comfyActiveLoraWeightPresetId?: string;
}

export interface StudioQqConfig {
  mode: QqSendMode;
  onebotUrl: string;
  autoDiscoverSnowluma: boolean;
  snowlumaConfigDir: string;
  defaultTarget: string;
  autoSend: boolean;
  qqImageDir: string;
}

export interface StudioImggenSettings {
  activeProfileId: string;
  profiles: StudioProfile[];
  qq: StudioQqConfig;
  /** 工具回执是否把成图直接返给模型审看（默认开启）。 */
  returnBlobToSession: boolean;
  /** 返回给角色审看前是否先压缩为轻巧 JPEG 预览图（同时通过 archive-only 注册无损原图句柄给 pet_say 发给主人看高清图，默认开启）。 */
  compressSessionBlob: boolean;
  /** 返回给角色审看的预览图长边上限像素（默认 960，仅作用于进模型上下文的审看副本）。 */
  sessionBlobMaxEdge: number;
  /** 云端参考图是否附加防照搬姿势/构图的纪律说明（默认开启）。 */
  redrawDiscipline: boolean;
  /** 未显式指定服饰时，是否优先沿用内置衣柜「此刻正在穿的服饰」（默认开启）。 */
  autoWearFromWardrobe: boolean;
  /** 云端发图前是否在内存中轻压大参考图（本地原图不动，防上传慢与 Cloudflare 524 超时，默认开启）。 */
  compressRefs: boolean;
  /** 云端参考图轻压长边上限像素（768–2048，默认 1280）。 */
  compressRefMaxEdge: number;
  /** 自定义相册图片保存文件夹（留空则默认存 <dataDir>/studio/gallery）。 */
  galleryDir: string;
  /** 猫猫调用工具走本地 ComfyUI 时是否默认后台入队（画完再事件通知，不卡聊天，默认开启）。 */
  comfyAsyncTool: boolean;
  /** 猫猫调用工具走云端生图时是否默认后台异步执行（不阻塞对话；成图或失败后自动事件回推通知角色，默认开启）。 */
  cloudAsyncTool: boolean;
  /** 本地跨架构切换前是否自动调用 ComfyUI POST /free 温和释放显存（默认开启）。 */
  comfyFreeBeforeArchSwitch: boolean;
  /** 本地生图队列清空后空闲多少分钟自动调用 POST /free 卸载模型并释放显存/内存（0 表示关闭，范围 0–1440）。 */
  comfyIdleFreeMinutes: number;
  /** 跨架构切换时是否使用配置的启动命令重启 ComfyUI（默认关闭；留空启动命令时不生效）。 */
  comfyRestartOnArchSwitch: boolean;
  /** 本机拒绝连接时，是否按已保存的命令自动启动服务。 */
  comfyAutoStart: boolean;
  /** 可选：ComfyUI 启动命令（手动启动、自动启动和跨架构重启共用，例如 "D:\\ComfyUI\\venv\\Scripts\\python.exe" "D:\\ComfyUI\\main.py" --port 8188）。 */
  comfyLaunchCommand: string;
  /** 可选：用户自定义的画风快捷包列表（一键叠加对应架构画风 LoRA + 推荐角色权重）。 */
  stylePresets: StudioStylePreset[];
  /** 伴侣调用 companion_draw(action="refs_list") 时最多返回多少条（默认 20）。 */
  refListLimit: number;
  /** 伴侣查自定义参考图列表时是否附带用途与标签（默认开启）。 */
  refListIncludeTags: boolean;
  /** 伴侣查自定义参考图列表时是否附带描述预览（默认关闭，省上下文 token）。 */
  refListIncludeDesc: boolean;
}

/** 独立密钥文件结构（仅存本地 studio/imggen-secrets.json，绝不写入 config.json）。 */
export interface StudioImggenSecrets {
  profileKeys: Record<string, string>;
  onebotToken: string;
}

export const PRESET_GROUPS = ['situations', 'expressions', 'poses', 'shots', 'lights'] as const;
export type PresetGroup = (typeof PRESET_GROUPS)[number];

export const PRESET_GROUP_LABELS: Record<PresetGroup, string> = {
  situations: '情境',
  expressions: '神态',
  poses: '动作',
  shots: '镜头',
  lights: '光线',
};

export interface StudioPresetItem {
  id: string;
  name: string;
  /** 展开后的具体描写（神态/动作/镜头/光线使用）。 */
  text?: string;
  /** 情境专用：默认场景正名。 */
  scene?: string;
  /** 情境专用：默认服饰正名。 */
  outfit?: string;
  /** 情境专用：默认光线词名。 */
  light?: string;
  /** 情境专用：整体氛围描写。 */
  desc?: string;
  aliases?: string[];
}

export type StudioPresets = Record<PresetGroup, StudioPresetItem[]>;

/** 相册图片用途分类：photo=工坊出图/常规照片（老记录缺省值），chibi=Q版人物现画，room_object=物件摆件现画，room_bg=房间底图现画。 */
export const STUDIO_GALLERY_CATEGORIES = ['photo', 'chibi', 'room_object', 'room_bg', 'neighborhood'] as const;
export type StudioGalleryCategory = (typeof STUDIO_GALLERY_CATEGORIES)[number];

/** 自定义参考图与单次附加参考图的用途类型（决定拼词映射与动态纪律词）。 */
export const STUDIO_REF_PURPOSES = ['pose', 'outfit', 'composition', 'style', 'scene', 'general'] as const;
export type StudioRefPurpose = (typeof STUDIO_REF_PURPOSES)[number];

export const STUDIO_REF_PURPOSE_LABELS: Record<StudioRefPurpose, string> = {
  pose: '姿势动作',
  outfit: '服装穿搭',
  composition: '构图视角',
  style: '画风光影',
  scene: '场景环境',
  general: '通用参考',
};

/** 独立存放于 <dataDir>/studio/refs/ 的自定义参考图条目（不混入衣柜）。 */
export interface StudioRefItem {
  id: string;
  title: string;
  purpose: StudioRefPurpose;
  desc: string;
  tags: string[];
  filename: string;
  ext: string;
  bytes: number;
  width?: number;
  height?: number;
  createdAt: number;
  updatedAt: number;
  source: 'owner' | 'companion' | 'gallery';
}

/** 统一的单次附加参考图输入（试画工坊与伴侣工具共用：支持图库、相册、本地上传、聊天句柄、工作区路径）。 */
export interface StudioExtraRefInput {
  /** 自定义参考图 ID 或标题 */
  refId?: string;
  /** 历史相册记录 ID 或文件名 */
  galleryId?: string;
  /** 前端临时上传的图片 dataUrl */
  dataUrl?: string;
  /** 伴侣工具通用来源：参考图 ID/标题、相册文件名、聊天句柄 log:...、或本地/工作区图片路径 */
  source?: string;
  /** 参考用途（省略时：图库条默认沿用条目自带 purpose，其余默认 general） */
  purpose?: StudioRefPurpose;
  /** 本次参考补充说明（如“参考单手托腮坐姿”，省略时图库条沿用 desc） */
  note?: string;
  /** 展示名（可选） */
  label?: string;
}

export interface StudioGalleryRecord {
  neighborhoodMediaId?: string;
  sourcePeerName?: string;
  original?: boolean;
  ownerNote?: string;
  ownerNoteAt?: number;
  companionNote?: string;
  companionNoteAt?: number;
  companionMood?: string;
  id: string;
  createdAt: number;
  date: string;
  filename: string;
  /** 相对保存根目录的 POSIX 路径（如 2026-12-07/img-xxx.png）。 */
  relPath: string;
  /** 该图落盘时的根目录（自定义目录时记录，切目录后旧图仍可读取）。 */
  dir?: string;
  bytes: number;
  ext: string;
  width?: number;
  height?: number;
  profileId: string;
  profileName: string;
  backend: StudioBackendKind | 'local';
  model: string;
  prompt: string;
  composedPrompt: string;
  characters: string[];
  outfits: string[];
  scene: string;
  props: string[];
  keywords: Record<string, string>;
  refCount: number;
  qqNote?: string;
  starred?: boolean;
  aspectRatio?: string;
  stylePresetId?: string;
  loraWeightPresetId?: string;
  extraLoras?: string[];
  seed?: number;
  arch?: string;
  loras?: string[];
  denoise?: number;
  source: 'tool' | 'panel';
  /** 本次生成使用的画风快捷包名称（可选）。 */
  stylePreset?: string;
  /** 本次生成使用的档案常驻权重包名称（可选）。 */
  loraWeightPreset?: string;
  /** 用途分类（缺省视为 'photo' 常规出图，兼容历史数据）。 */
  category?: StudioGalleryCategory;
}
