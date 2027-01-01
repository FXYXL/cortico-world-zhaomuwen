import { isNeighborhoodPhoto, neighborhoodGalleryIds } from '../studio/imggen-store.ts';
/**
 * 内置 2D 小房间业务引擎：
 * - 实时融合本地时间、天气、24h 日程/roomPose、衣柜穿搭、手记、相册与待办，输出 RoomSnapshot 与 RoomNowPreview；
 * - 提供角色主动工具 companion_room（查看房间、切换角落、留纸条、开关灯、换墙上挂画）与环境简报。
 */
export { setMainRoomSpace } from './store.ts';
import { createHash } from 'node:crypto';
import type { LifePlanItem } from '../life/types.ts';
import { roomLetterSummary } from '../life/letters.ts';
import { focusNow, readFocusState } from '../life/focus.ts';
import { readMilestones } from '../life/milestones.ts';
import { availableLeftovers } from '../dining/market.ts';
import { readActiveDiningSession, readPantry } from '../dining/store.ts';
import { readOutingKeepsakes, readOutingState } from '../outing/store.ts';
import type { JournalEntry } from '../store.ts';
import {
  findGalleryRecord,
  readGalleryImageDataUrl,
  readGalleryRecords,
} from '../studio/imggen-store.ts';
import { readGalleryThumbSyncIfCached } from '../studio/thumbs.ts';
import type { StudioGalleryRecord } from '../studio/imggen-types.ts';
import {
  readStudioChibiDataUrl,
  scanStudioLibrary,
} from '../studio/library.ts';
import {
  STUDIO_CHIBI_POSES,
  STUDIO_CHIBI_POSE_LABELS,
  type StudioChibiPose,
  type StudioCustomChibiPose,
  type StudioLibraryEntry,
  type WardrobeState,
} from '../studio/types.ts';
import { readWardrobeState } from '../studio/wardrobe.ts';
import { localDate, localParts } from '../time.ts';
import { weatherText, type WeatherSnapshot } from '../weather.ts';
import {
  MAIN_ROOM_ID,
  addRoomNote,
  applySpacePatch,
  countUnreadCompanionNotes,
  defaultRoomSpots,
  getRoomSpace,
  listRoomSpaces,
  readBuiltinPresetSpriteDataUrl,
  readRoomAssetDataUrl,
  readRoomState,
  updateRoomState,
  writeRoomState,
} from './store.ts';
import type {
  RoomFrameMode,
  RoomLiveSync,
  RoomNowPreview,
  RoomSnapshot,
  RoomSpace,
  RoomSpot,
  RoomSpotConfig,
  RoomState,
  RoomTimePhase,
  RoomWeatherKind,
} from './types.ts';

const MANUAL_SPOT_TTL_MS = 4 * 3_600_000;

export const ROOM_SPOT_LABELS: Record<string, string> = {
  desk: '书桌前',
  bed: '软床上',
  sofa: '懒人沙发上',
  window: '落地窗边',
  away: '出门在外',
  dining: '餐桌旁',
  kitchen: '小灶台旁',
  tea: '茶桌旁',
  stargaze: '观星望远镜',
  kotatsu: '暖被炉边',
  engawa: '缘侧廊下',
};

const COMMON_SCHEDULE_POSE_LABELS: Record<string, string> = {
  ...STUDIO_CHIBI_POSE_LABELS,
  eating: '用餐',
  reading: '看书',
  cooking: '下厨',
  gaming: '玩游戏',
  working: '专注忙碌',
  resting: '小憩',
  walking: '散步',
  listening: '听歌',
  drawing: '画画',
  chatting: '聊天',
};

/** 汇总所有房间（含主房与副房）的点位 ID 到中文名称映射，供此刻与日程界面友好展示。 */
export function collectRoomSpotLabels(state: RoomState): Record<string, string> {
  const map: Record<string, string> = { ...ROOM_SPOT_LABELS };
  for (const [k, v] of Object.entries(ROOM_SPOT_LABELS)) {
    map[`spot-${k}`] = v;
  }
  const put = (spots?: RoomSpotConfig[]) => {
    if (!Array.isArray(spots)) return;
    for (const spot of spots) {
      const id = spot?.id?.trim();
      const label = spot?.label?.trim();
      if (!id || !label) continue;
      const lower = id.toLowerCase();
      map[id] = label;
      map[lower] = label;
      if (lower.startsWith('spot-') && lower.length > 5) {
        const bare = lower.slice(5);
        if (!map[bare] || ROOM_SPOT_LABELS[bare]) map[bare] = label;
      } else {
        map[`spot-${lower}`] = label;
      }
    }
  };
  for (const space of state.extraRooms ?? []) put(space.spots);
  put(state.spots);
  const active = state.extraRooms?.find(space => space.id === state.character.manualRoomId);
  if (active) put(active.spots);
  return map;
}

/** 汇总内置及人物卡自定义的 Q 版姿势 ID 到中文名称映射，供日程卡片友好展示。 */
export function collectRoomPoseLabels(dataDir: string): Record<string, string> {
  const map: Record<string, string> = { ...COMMON_SCHEDULE_POSE_LABELS };
  try {
    const lib = scanStudioLibrary(dataDir);
    for (const char of lib.byCategory.characters) {
      for (const pose of char.customChibiPoses ?? []) {
        const id = pose?.id?.trim();
        const label = pose?.label?.trim();
        if (!id || !label) continue;
        map[id] = label;
        map[id.toLowerCase()] = label;
      }
    }
  } catch {
    // 素材库不可读时保留内置姿势中文映射。
  }
  return map;
}

function resolveSpotsList(state: RoomState): RoomSpotConfig[] {
  return Array.isArray(state.spots) && state.spots.length > 0 ? state.spots : defaultRoomSpots();
}

function findSpotConfig(spots: RoomSpotConfig[], id: string): RoomSpotConfig {
  return spots.find((s) => s.id === id)
    ?? spots.find((s) => s.id === 'sofa')
    ?? spots.find(s => !s.isAway)
    ?? spots[0]
    ?? defaultRoomSpots()[0];
}

function matchKeywords(haystack: string, keywords?: string[]): boolean {
  if (!keywords || keywords.length === 0) return false;
  for (const kw of keywords) {
    const k = kw.trim().toLowerCase();
    if (k && haystack.includes(k)) return true;
  }
  return false;
}

function pickCustomPoseForHint(
  poseHint: string,
  customPoses?: StudioCustomChibiPose[],
  availablePoseIds?: Set<string>,
): StudioChibiPose | undefined {
  if (!customPoses || customPoses.length === 0) return undefined;
  for (const p of customPoses) {
    if (!p.keywords || p.keywords.length === 0) continue;
    if (availablePoseIds && !availablePoseIds.has(p.id)) continue;
    if (matchKeywords(poseHint, p.keywords)) return p.id;
  }
  return undefined;
}

export function resolveTimePhase(hour: number): RoomTimePhase {
  if (hour >= 6 && hour < 10) return 'morning';
  if (hour >= 10 && hour < 17) return 'day';
  if (hour >= 17 && hour < 20) return 'dusk';
  return 'night';
}

export function resolveWeatherKind(weather: WeatherSnapshot | null | undefined): {
  kind: RoomWeatherKind;
  text: string;
  temp?: number;
  city?: string;
} {
  if (!weather) return { kind: 'clear', text: '晴朗微风' };
  const rawCode = (weather as { weatherCode?: unknown; code?: unknown }).weatherCode
    ?? (weather as { code?: unknown }).code;
  const code = Number(rawCode);
  if (!Number.isFinite(code)) {
    return { kind: 'clear', text: '晴朗微风', city: weather.city || undefined };
  }
  const text = weatherText(code) || '晴';
  let kind: RoomWeatherKind = 'clear';
  if (code >= 71 && code <= 86) kind = 'snow';
  else if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) kind = 'rain';
  else if (code >= 2 && code <= 48) kind = 'cloudy';
  const rawTemp = (weather as { temperature?: unknown; temp?: unknown }).temperature
    ?? (weather as { temp?: unknown }).temp;
  const numTemp = Number(rawTemp);
  return {
    kind,
    text,
    temp: Number.isFinite(numTemp) ? Math.round(numTemp) : undefined,
    city: weather.city || undefined,
  };
}

/** 确定性短哈希转非负整数，用于相框「每日一换 / 推门一换」稳定抽选。 */
function stableHashInt(seed: string): number {
  const buf = createHash('sha256').update(seed).digest();
  return buf.readUInt32BE(0);
}

/** 按房间配置的相框轮播模式选出展示照片（仅从常规照片与纪念卡片封面中挑选，严格隔离贴纸/摆件/底图）。 */
function resolveFrameRecordForSpace(
  dataDir: string,
  space: RoomSpace,
  dateStr: string,
  shuffleSeed?: string,
  includeNeighborhood = false,
): { mode: RoomFrameMode; record: StudioGalleryRecord | null } {
  const mode: RoomFrameMode = space.frameMode ?? (space.frameGalleryId ? 'pinned' : 'latest');
  const gallery = readGalleryRecords(dataDir).filter(
    (r) => includeNeighborhood || !isNeighborhoodPhoto(r),
  );
  const regularPhotos = gallery.filter((r) => !r.category || r.category === 'photo');
  if (mode === 'starred_shuffle') {
    const starred = regularPhotos.filter((r) => r.starred === true);
    if (!starred.length) return { mode, record: regularPhotos[0] ?? null };
    const seed = shuffleSeed || `${dateStr}:${Date.now()}:${Math.random()}`;
    return { mode, record: starred[stableHashInt(`${seed}:${space.id}`) % starred.length] };
  }
  const milestoneCoverIds = new Set<string>();
  for (const card of readMilestones(dataDir)) {
    if (card.coverGalleryId) milestoneCoverIds.add(card.coverGalleryId);
  }
  // 候选池：所有常规照片 + 被纪念卡片设为封面的照片（去重）
  const pool: StudioGalleryRecord[] = [];
  const seen = new Set<string>();
  for (const r of regularPhotos) {
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    pool.push(r);
  }
  for (const cid of milestoneCoverIds) {
    if (seen.has(cid)) continue;
    const hit = gallery.find((r) => r.id === cid);
    if (hit) {
      seen.add(hit.id);
      pool.push(hit);
    }
  }
  const latestPhoto = pool[0] ?? gallery[0] ?? null;

  if (mode === 'pinned') {
    const rawPinned = space.frameGalleryId ? findGalleryRecord(dataDir, space.frameGalleryId) : null;
    const pinned = rawPinned && (includeNeighborhood || !isNeighborhoodPhoto(rawPinned)) ? rawPinned : null;
    return { mode, record: pinned ?? latestPhoto };
  }
  if (mode === 'latest' || pool.length <= 1) {
    return { mode, record: latestPhoto };
  }
  if (mode === 'daily_shuffle') {
    const idx = stableHashInt(`${dateStr}:${space.id}`) % pool.length;
    return { mode, record: pool[idx] ?? latestPhoto };
  }
  // visit_shuffle：每次推门或点击换一幅按 shuffleSeed 轮换
  const seed = shuffleSeed || `${dateStr}:${Date.now()}:${Math.random()}`;
  const idx = stableHashInt(`${seed}:${space.id}`) % pool.length;
  return { mode, record: pool[idx] ?? latestPhoto };
}

/** 将日程项 / roomPose / 活动名称跨全部房间映射为目标房间与角落（含自定义房间、自定义点位与自定义姿态）。 */
function sleepHint(hint: string) {
  return /sleeping|\bsleep\b|睡眠|就寝|睡觉|午睡|小睡|入睡|补觉|午休|打盹|赖床|入梦|睡大觉|睡一会儿|回笼觉|熟睡|安睡/i.test(hint);
}

export function inferRoomPresence(input: {
  state: RoomState;
  sleeping: boolean;
  activity: string;
  location: string;
  currentSegment?: LifePlanItem | null;
  nowMs?: number;
  customPoses?: StudioCustomChibiPose[];
  availablePoseIds?: Set<string>;
  activeVisit?: {
    visitId: string;
    peerId: string;
    displayName: string;
    roomName: string;
    enteredAt: number;
  } | null;
}): RoomSnapshot['presence'] {
  const nowMs = input.nowMs ?? Date.now();
  const ch = input.state.character;
  const spaces = listRoomSpaces(input.state);
  const mainSpace = spaces[0];
  const mainSpots = mainSpace.spots.length > 0 ? mainSpace.spots : defaultRoomSpots();
  const seg = input.currentSegment ?? null;
  const activity = seg?.activity || input.activity || '发呆';
  const location = seg?.location || input.location || '房间里';

  const makePresence = (
    space: RoomSpace,
    spotCfg: RoomSpotConfig,
    pose: StudioChibiPose,
    statusText: string,
    source: 'manual' | 'schedule' | 'state',
    awayNote?: string,
  ): RoomSnapshot['presence'] => ({
    roomId: spotCfg.isAway ? MAIN_ROOM_ID : space.id,
    roomName: spotCfg.isAway ? mainSpace.name : space.name,
    spot: spotCfg.id,
    spotLabel: spotCfg.label,
    isAway: Boolean(spotCfg.isAway),
    ...(spotCfg.pos3d && { pos3d: spotCfg.pos3d }),
    x: spotCfg.x,
    y: spotCfg.y,
    scale: spotCfg.scale,
    pose,
    statusText,
    activity,
    location,
    ...(awayNote ? { awayNote } : {}),
    source,
  });

  // 0. 正在邻居家串门做客时，隐藏本家室内贴纸并放上串门留言纸条，避免两头影分身。
  if (input.activeVisit && !ch.outing) {
    const awaySpot = findSpotConfig(mainSpots, 'away');
    const v = input.activeVisit;
    return {
      ...makePresence(
        mainSpace,
        awaySpot,
        awaySpot.defaultPose || 'idle',
        `去${v.displayName}的「${v.roomName}」串门中`,
        'state',
        `去 ${v.displayName} 家（${v.roomName}）串门坐会儿，晚点回家找你～`,
      ),
      visiting: { ...v },
    };
  }

  // 专注只临时覆盖落位，保留原来选择的房间和姿势。
  if (ch.focus && !ch.outing && !ch.dining) {
    const study = /书桌|书房|学习|办公|工作/;
    const choices = spaces.flatMap(space => space.spots.filter(spot => !spot.isAway).map(spot => ({
      space, spot,
      score: (study.test([spot.label, ...spot.keywords].join(' ')) ? 4 : 0)
        + (study.test([space.name, ...space.keywords].join(' ')) ? 2 : 0) + (spot.id === 'desk' ? 1 : 0),
    })));
    const best = choices.sort((a, b) => b.score - a.score)[0];
    if (best) return makePresence(best.space, best.spot, best.spot.defaultPose, ch.focus.status, 'state');
  }

  // 1. 若存在主人或角色主动切换的房间位置，优先展示（支持跨房间手动停留）
  if (
    ch.manualSpot
    && ch.manualSetAt
    && (ch.outing || nowMs - ch.manualSetAt < MANUAL_SPOT_TTL_MS)
  ) {
    const targetSpace = getRoomSpace(input.state, ch.manualRoomId);
    const targetSpots = targetSpace.spots.length > 0 ? targetSpace.spots : mainSpots;
    const spotCfg = findSpotConfig(targetSpots, ch.manualSpot);
    const pose: StudioChibiPose = ch.manualPose || spotCfg.defaultPose || 'idle';
    const isAway = Boolean(spotCfg.isAway);
    const statusText = ch.manualStatus || (isAway ? '出门散心去啦' : `在${targetSpace.name} · ${spotCfg.label}`);
    return makePresence(
      targetSpace,
      spotCfg,
      pose,
      statusText,
      'manual',
      isAway ? (ch.manualStatus || '出门逛逛去啦，晚点回来找你～') : undefined,
    );
  }

  // 2. 根据日程 roomPose、分类与关键词跨房间自然推演
  const poseHint = `${seg?.roomPose || ''} ${seg?.category || ''} ${activity} ${location}`.toLowerCase();
  // 剔除「睡衣/睡裙/睡前/睡醒」等并非在睡觉的词，防止把「洗澡，换上睡衣」误判为睡觉
  const sleepCheckHint = poseHint.replace(/睡衣|睡裙|睡袍|睡裤|睡袋|睡帽|睡前|刚睡醒|睡醒/g, '');
  const matchedCustomPose = pickCustomPoseForHint(poseHint, input.customPoses, input.availablePoseIds);
  const src: 'schedule' | 'state' = seg ? 'schedule' : 'state';

  const bed = findSpotConfig(mainSpots, 'bed');
  if (
    input.sleeping
    || seg?.category === 'sleep'
    || sleepHint(sleepCheckHint)
    || (bed.id === 'bed' && matchKeywords(sleepCheckHint, bed.keywords))
  ) {
    return makePresence(
      mainSpace,
      bed,
      matchedCustomPose || (bed.id === 'bed' && bed.defaultPose) || 'sleep',
      activity ? `正在${activity}` : `在${bed.label}安稳休息`,
      src,
    );
  }

  // 3. 外出态统一归主房间展示空房 + 外出纸条
  const awayCustom = mainSpots.find((s) => !s.builtin && s.isAway && matchKeywords(poseHint, s.keywords));
  const awayBuiltin = findSpotConfig(mainSpots, 'away');
  if (
    awayCustom
    || seg?.category === 'outing'
    || seg?.category === 'commute'
    || matchKeywords(poseHint, awayBuiltin.keywords)
    || /away|外出|出门|散步|逛街|通勤|买菜|咖啡馆|公园|商场/.test(poseHint)
  ) {
    const targetAway = awayCustom ?? awayBuiltin;
    return makePresence(
      mainSpace,
      targetAway,
      matchedCustomPose || targetAway.defaultPose || 'wave',
      `出门中：${activity}`,
      src,
      `出门「${activity}」去啦（${location}），回来给你带好心情～`,
    );
  }

  // 4. 跨房间自定义点位关键词精准匹配（先扫描用户自建房间的点位，再扫描主房自定义点位）
  for (const space of spaces.slice(1)) {
    for (const s of space.spots) {
      if (s.isAway) continue;
      if (matchKeywords(poseHint, s.keywords) || (s.label.length >= 2 && poseHint.includes(s.label.toLowerCase()))) {
        return makePresence(
          space,
          s,
          matchedCustomPose || s.defaultPose || 'idle',
          `在${space.name} · ${s.label} · ${activity}`,
          src,
        );
      }
    }
  }
  for (const s of mainSpots) {
    if (s.isAway || (s.builtin && !['diorama_terrace', 'diorama_tatami'].includes(mainSpace.layoutPreset) && !['kitchen', 'dining', 'tea'].includes(s.id))) continue;
    if (matchKeywords(poseHint, s.keywords) || poseHint.includes(s.label.toLowerCase())) {
      return makePresence(
        mainSpace,
        s,
        matchedCustomPose || s.defaultPose || 'idle',
        `在${s.label} · ${activity}`,
        src,
      );
    }
  }

  // 5. 房间级名称与关键词跨房匹配（如日程写了“在客厅喝茶”或“去露台吹风”）
  for (const space of spaces.slice(1)) {
    const hitRoom = poseHint.includes(space.name.toLowerCase()) || matchKeywords(poseHint, space.keywords);
    if (!hitRoom) continue;
    const indoorSpots = space.spots.filter((s) => !s.isAway);
    const chosenSpot = indoorSpots.find((s) => matchKeywords(poseHint, s.keywords)) ?? indoorSpots[0] ?? mainSpots[0];
    return makePresence(
      space,
      chosenSpot,
      matchedCustomPose || chosenSpot.defaultPose || 'idle',
      `在${space.name} · ${chosenSpot.label} · ${activity}`,
      src,
    );
  }

  // 6. 主房内置默认点位（desk / window / sofa）兜底
  const desk = findSpotConfig(mainSpots, 'desk');
  if (
    seg?.category === 'work'
    || matchKeywords(poseHint, desk.keywords)
    || /desk|study|coding|writing|reading|work|画|写|手记|看书|学习|折腾|工作|整理|电脑/.test(poseHint)
  ) {
    return makePresence(
      mainSpace,
      desk,
      matchedCustomPose || desk.defaultPose || 'sit',
      `在${desk.label} · ${activity}`,
      src,
    );
  }

  const win = findSpotConfig(mainSpots, 'window');
  if (
    matchKeywords(poseHint, win.keywords)
    || /window|窗|发呆|看雨|看云|看雪|吹风|发愣|looking_outside/.test(poseHint)
  ) {
    return makePresence(
      mainSpace,
      win,
      matchedCustomPose || win.defaultPose || 'idle',
      `在${win.label} · ${activity}`,
      src,
    );
  }

  const sofa = findSpotConfig(mainSpots, 'sofa');
  const sofaPose: StudioChibiPose = matchedCustomPose
    || (/坐|喝|吃|看剧|听歌|游戏|追番|放松/.test(poseHint) ? 'sit' : (sofa.defaultPose || 'idle'));
  return makePresence(
    mainSpace,
    sofa,
    sofaPose,
    `在${sofa.label} · ${activity}`,
    src,
  );
}

export interface RoomContextInput {
  dataDir: string;
  outingEnabled?: boolean;
  diningEnabled?: boolean;
  lettersEnabled?: boolean;
  neighborhoodEnabled?: boolean;
  activeVisit?: {
    visitId: string;
    peerId: string;
    displayName: string;
    roomName: string;
    enteredAt: number;
  } | null;
  tz: string;
  now?: Date;
  sleeping: boolean;
  activity: string;
  location: string;
  weather: WeatherSnapshot | null;
  currentSegment?: LifePlanItem | null;
  journal: JournalEntry[];
  openTodosCount: number;
  openPromisesCount: number;
  /** 可选：前端当前正在参观/装修的房间 ID（缺省自动展示角色当前所在房间）。 */
  viewingRoomId?: string;
  /** 可选：当相框模式为 visit_shuffle 时的随机轮播种子。 */
  frameShuffleSeed?: string;
}

function resolveActiveLibraryContext(
  dataDir: string,
  state: RoomState,
  wardrobe: WardrobeState,
): {
  chars: StudioLibraryEntry[];
  outfitId: string;
  availableCharacters: RoomSnapshot['availableCharacters'];
  resolvedActiveCharacterId?: string;
  targetChar?: StudioLibraryEntry;
  activeCharacterPoses: RoomSnapshot['activeCharacterPoses'];
} {
  const lib = scanStudioLibrary(dataDir);
  const chars = lib.byCategory.characters;
  const { activeCharacterId, currentOutfitId, currentOutfit } = wardrobe;
  const outfitId = currentOutfitId || lib.byCategory.outfits.find(
    (o) => o.name.toLowerCase() === currentOutfit.toLowerCase(),
  )?.id || currentOutfit;
  const availableCharacters = chars.map((c) => ({
    id: c.id,
    name: c.name,
    poses: Object.keys({ ...c.chibiSprites, ...c.chibiOutfitSprites?.[outfitId] }),
    ...(c.customChibiPoses?.length ? { customPoses: c.customChibiPoses } : {}),
  }));

  const resolvedActiveCharacterId = (activeCharacterId && chars.some((c) => c.id === activeCharacterId))
    ? activeCharacterId
    : (chars.length === 1 ? chars[0].id : undefined);

  const preferredId = state.character.characterId || resolvedActiveCharacterId;
  const targetChar = state.character.mode === 'library'
    ? ((preferredId
        ? chars.find((c) => c.id === preferredId)
        : chars.find((_, i) => availableCharacters[i].poses.length > 0))
      ?? chars[0])
    : undefined;

  const spriteKeys = new Set(availableCharacters.find((c) => c.id === targetChar?.id)?.poses);
  const hasSprite = (pose: string) => spriteKeys.has(pose)
    || Boolean(matchLegacySticker(targetChar, outfitId, currentOutfit, pose));
  const activeCharacterPoses: RoomSnapshot['activeCharacterPoses'] = [
    ...STUDIO_CHIBI_POSES.map((id) => ({
      id,
      label: STUDIO_CHIBI_POSE_LABELS[id],
      hasSprite: state.character.mode === 'preset' ? id !== 'wave' : hasSprite(id),
      builtin: true,
    })),
    ...(targetChar?.customChibiPoses ?? []).map((p) => ({
      id: p.id,
      label: p.label,
      hasSprite: hasSprite(p.id),
      builtin: false,
      ...(p.keywords?.length ? { keywords: p.keywords } : {}),
    })),
  ];

  return { chars, outfitId, availableCharacters, resolvedActiveCharacterId, targetChar, activeCharacterPoses };
}

function matchLegacySticker(
  character: StudioLibraryEntry | undefined,
  outfitId: string,
  outfitName: string,
  pose: StudioChibiPose,
): StudioChibiPose | undefined {
  if (!character?.chibiOutfitBindings || !character.chibiSprites) return;
  const id = outfitId.toLowerCase();
  const name = outfitName.toLowerCase();
  const outfitPoses = Object.entries(character.chibiOutfitBindings)
    .filter(([key, value]) => {
      const outfit = value.toLowerCase();
      return character.chibiSprites?.[key] && (outfit === id || outfit === name);
    })
    .map(([key]) => key);
  if (outfitPoses.includes(pose)) return pose;
  return outfitPoses.find((key) => `_${key}_`.includes(`_${pose}_`));
}

function matchOutfitSticker(
  character: StudioLibraryEntry | undefined,
  outfitId: string,
  outfitName: string,
  pose: StudioChibiPose,
): { pose: string; outfitId?: string; marker: string } | undefined {
  if (!character) return;
  const sprites = character.chibiOutfitSprites?.[outfitId];
  if (sprites?.[pose]) return { pose, outfitId, marker: `${outfitId}:${pose}` };
  const legacy = matchLegacySticker(character, outfitId, outfitName, pose);
  if (legacy) return { pose: legacy, marker: legacy };
  if (character.chibiSprites?.[pose] || pose === 'sleep') return;
  if (sprites?.idle) return { pose: 'idle', outfitId, marker: `${outfitId}:idle` };
}

function resolveCharacterSprite(
  dataDir: string,
  state: RoomState,
  pose: StudioChibiPose,
  targetChar?: StudioLibraryEntry,
  outfitId?: string,
): RoomSnapshot['sprite'] {
  if (state.character.mode === 'library' && targetChar) {
    const read = readStudioChibiDataUrl(dataDir, targetChar.id, pose, !outfitId, outfitId);
    if (read.ok) {
      return {
        source: 'library',
        pose: read.pose,
        label: `${targetChar.name}（人设卡）`,
        dataUrl: read.dataUrl,
      };
    }
  }

  const preset = readBuiltinPresetSpriteDataUrl(state.character.presetId, pose);
  if (preset) {
    return {
      source: 'preset',
      pose: preset.pose,
      label: state.character.presetId === 'whale' ? '小鲸鱼（内置预设）' : '猫猫（内置预设）',
      dataUrl: preset.dataUrl,
    };
  }

  return { source: 'none', pose, label: '未配置贴纸', dataUrl: '' };
}

export function summarizeRooms(spaces: RoomSpace[], occupiedRoomId: string) {
  return spaces.map((sp) => ({
    id: sp.id,
    name: sp.name,
    ...(sp.builtin ? { builtin: true } : {}),
    layoutPreset: sp.layoutPreset,
    keywords: sp.keywords,
    theme: sp.theme,
    isOccupied: sp.id === occupiedRoomId,
    spotCount: sp.spots.length,
    objectCount: sp.objects.filter((o) => !o.builtinKey).length,
  }));
}

/** 漫游暂停或在小房间关闭期间回家时，不在快照里继续显示旧纸条。 */
function roomViewState(dataDir: string, outingEnabled?: boolean, diningEnabled?: boolean) {
  const state = readRoomState(dataDir);
  const ch = state.character;
  if (ch.focus) {
    const { active } = readFocusState(dataDir);
    if (active?.id !== ch.focus.sessionId || active.status === 'break') {
      delete ch.focus;
      writeRoomState(dataDir, state, false);
    } else if (active.status === 'paused') {
      delete ch.focus;
    }
  }
  if (ch.dining && (diningEnabled === false || readActiveDiningSession(dataDir)?.id !== ch.dining.sessionId)) {
    delete ch.manualRoomId;
    delete ch.manualSpot;
    delete ch.manualPose;
    delete ch.manualStatus;
    delete ch.manualSetAt;
    delete ch.dining;
  }
  if (ch.outing && outingEnabled !== undefined
    && (!outingEnabled || readOutingState(dataDir).session?.id !== ch.outing.sessionId)) {
    delete ch.manualSpot;
    delete ch.manualSetAt;
    delete ch.manualStatus;
    delete ch.outing;
  }
  return state;
}

/** 只读取联动所需的摘要，不触发已读、拆封或专注结算。 */
export function buildRoomLive(input: Pick<RoomContextInput, 'dataDir' | 'diningEnabled' | 'lettersEnabled' | 'outingEnabled' | 'neighborhoodEnabled'>,
  now: number, keepsakes = input.outingEnabled ? readOutingKeepsakes(input.dataDir) : []): RoomLiveSync {
  const { dataDir } = input;
  const includeNb = input.neighborhoodEnabled === true;
  const visibleKeepsakes = includeNb ? keepsakes : keepsakes.filter(k => !k.tripId?.startsWith('nb-trip-'));
  const meal = input.diningEnabled && readActiveDiningSession(dataDir);
  const leftovers = input.diningEnabled ? availableLeftovers(readPantry(dataDir), now, undefined, includeNb) : [];
  const latest = leftovers.reduce<typeof leftovers[number] | undefined>(
    (prev, item) => !prev || item.createdAt > prev.createdAt ? item : prev, undefined);
  const trip = input.outingEnabled && readOutingState(dataDir).session;
  const focus = focusNow(readFocusState(dataDir).active, now);
  return {
    dining: {
      active: !!meal, leftoverCount: leftovers.length,
      ...(meal && { stage: meal.stage === 'cooking' ? 'cooking' : 'eating', dishNames: meal.dishes.map(d => d.name) }),
      ...(latest && { latestLeftoverDish: latest.dishName }),
    },
    letters: input.lettersEnabled ? roomLetterSummary(dataDir, now) : { unreadCount: 0, dueCapsuleCount: 0 },
    focus: focus && focus.status !== 'paused' && focus.remainingMs > 0 ? {
      active: true, label: focus.taskTitle, mode: focus.status === 'break' ? 'break' : 'work',
      remainingSec: Math.ceil(focus.remainingMs / 1000),
    } : { active: false },
    outing: {
      active: !!trip, ...(trip && { placeName: trip.placeName }),
      unplacedKeepsakeCount: visibleKeepsakes.filter(k => !k.roomPlacement).length,
    },
  };
}

/** 构造完整的小房间实时快照（供前端「小房间」页签直接渲染）。 */
export function buildRoomSnapshot(input: RoomContextInput): RoomSnapshot {
  const now = input.now ?? new Date();
  const parts = localParts(now, input.tz);
  const hm = `${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`;
  const state = roomViewState(input.dataDir, input.outingEnabled, input.diningEnabled);
  const wardrobe = readWardrobeState(input.dataDir);
  const phase = resolveTimePhase(parts.hour);
  const w = resolveWeatherKind(input.weather);

  const { availableCharacters, resolvedActiveCharacterId, targetChar, activeCharacterPoses, outfitId } =
    resolveActiveLibraryContext(input.dataDir, state, wardrobe);

  const availablePoseIds = new Set<string>(
    activeCharacterPoses.filter((p) => p.hasSprite).map((p) => p.id),
  );
  const presence = inferRoomPresence({
    state,
    sleeping: input.sleeping,
    activity: input.activity,
    location: input.location,
    currentSegment: input.currentSegment,
    nowMs: now.getTime(),
    customPoses: targetChar?.customChibiPoses,
    availablePoseIds,
    activeVisit: input.neighborhoodEnabled !== true ? null : input.activeVisit ?? null,
  });

  const occupiedRoomId = presence.roomId || MAIN_ROOM_ID;
  const spaces = listRoomSpaces(state);
  const viewingRoom = input.viewingRoomId
    ? (spaces.find((s) => s.id === input.viewingRoomId) ?? getRoomSpace(state, occupiedRoomId))
    : getRoomSpace(state, occupiedRoomId);

  const segment = input.currentSegment;
  const sleeping = input.sleeping || presence.pose === 'sleep' || segment?.category === 'sleep'
    || sleepHint([segment?.roomPose, presence.activity, presence.location].join(' '));
  const ceilingLightOn = viewingRoom.ceilingLightMode === 'on'
    || (viewingRoom.ceilingLightMode !== 'off' && !sleeping && (phase === 'dusk' || phase === 'night'));
  const lampOn = viewingRoom.lampMode === 'on'
    ? true
    : viewingRoom.lampMode === 'off'
      ? false
      : !(presence.isAway && viewingRoom.id === occupiedRoomId) && (phase === 'night' || phase === 'dusk' || w.kind === 'rain');

  const sticker = matchOutfitSticker(targetChar, outfitId, wardrobe.currentOutfit, presence.pose);
  const sprite = resolveCharacterSprite(input.dataDir, state, sticker?.pose ?? presence.pose, targetChar, sticker?.outfitId);

  // 当前查看房间的自定义底图（夜间优先 nightAsset，其次 dayAsset）
  let backgroundDataUrl: string | undefined;
  if (viewingRoom.background.mode === 'custom') {
    const asset = (phase === 'night' && viewingRoom.background.nightAsset)
      ? viewingRoom.background.nightAsset
      : (viewingRoom.background.dayAsset || viewingRoom.background.nightAsset);
    if (asset) {
      backgroundDataUrl = readRoomAssetDataUrl(input.dataDir, asset) ?? undefined;
    }
  }

  const includeNb = input.neighborhoodEnabled === true;

  // 当前查看房间的墙上相框照片（支持固定 / 最新 / 每日一换 / 推门一换 4 种模式）
  const { mode: frameMode, record: frameRec } = resolveFrameRecordForSpace(
    input.dataDir,
    viewingRoom,
    parts.date,
    input.frameShuffleSeed,
    includeNb,
  );
  let frameDataUrl: string | undefined;
  if (frameRec) {
    const thumb = readGalleryThumbSyncIfCached(input.dataDir, frameRec, 420);
    if (thumb) {
      frameDataUrl = thumb;
    } else {
      const img = readGalleryImageDataUrl(input.dataDir, frameRec.id);
      if (img.ok) frameDataUrl = img.dataUrl;
    }
  }

  const rawKeepsakes = input.outingEnabled ? readOutingKeepsakes(input.dataDir) : [];
  const hiddenKeepsakeIds = new Set(
    includeNb ? [] : rawKeepsakes.filter(k => k.tripId?.startsWith('nb-trip-')).map(k => k.id),
  );
  const hiddenGalleryIds = new Set(
    includeNb
      ? []
      : neighborhoodGalleryIds(input.dataDir),
  );
  const keepsakes = includeNb ? rawKeepsakes : rawKeepsakes.filter(k => !k.tripId?.startsWith('nb-trip-'));
  const visibleSpace = <T extends Pick<RoomSpace, 'objects' | 'frameGalleryId'>>(space: T): T => includeNb ? space : {
    ...space,
    frameGalleryId: space.frameGalleryId && hiddenGalleryIds.has(space.frameGalleryId) ? undefined : space.frameGalleryId,
    objects: space.objects.filter(o =>
      !(o.action.type === 'souvenir' && hiddenKeepsakeIds.has(o.action.keepsakeId))
      && !(o.image?.kind === 'gallery' && hiddenGalleryIds.has(o.image.ref))),
  };
  const visibleViewingRoom = visibleSpace(viewingRoom);

  // 预加载当前查看房间的自定义物件贴纸 dataUrl（基于过滤后的可见物件，绝不加载隐藏邻里合影）
  const customAssetDataUrls: Record<string, string> = {};
  for (const obj of visibleViewingRoom.objects) {
    if (!obj.visible || !obj.image) continue;
    if (obj.image.kind === 'room_asset' && !customAssetDataUrls[obj.image.ref]) {
      const url = readRoomAssetDataUrl(input.dataDir, obj.image.ref);
      if (url) customAssetDataUrls[obj.image.ref] = url;
    } else if (obj.image.kind === 'gallery' && !customAssetDataUrls[`gal:${obj.image.ref}`]) {
      const gRec = findGalleryRecord(input.dataDir, obj.image.ref);
      if (!includeNb && gRec && isNeighborhoodPhoto(gRec)) continue;
      const thumb = gRec ? readGalleryThumbSyncIfCached(input.dataDir, gRec, 420) : null;
      if (thumb) {
        customAssetDataUrls[`gal:${obj.image.ref}`] = thumb;
      } else {
        const img = readGalleryImageDataUrl(input.dataDir, obj.image.ref);
        if (img.ok) customAssetDataUrls[`gal:${obj.image.ref}`] = img.dataUrl;
      }
    }
  }
  const souvenirIds = new Set(visibleViewingRoom.objects.flatMap((obj) =>
    obj.visible && obj.action.type === 'souvenir' ? [obj.action.keepsakeId] : []));
  const souvenirIcons = input.outingEnabled && souvenirIds.size
    ? Object.fromEntries(keepsakes.filter((k) => souvenirIds.has(k.id)).map((k) => [k.id, k.icon]))
    : undefined;
  const latestJournal = input.journal[input.journal.length - 1] ?? null;
  const roomsSummary = summarizeRooms(spaces.map(visibleSpace), occupiedRoomId);

  const visibleNotes = includeNb
    ? state.notes
    : state.notes.filter((note) => note.source !== 'neighborhood_visit');
  const visibleState = includeNb ? state : {
    ...visibleSpace(state), notes: visibleNotes, extraRooms: state.extraRooms?.map(visibleSpace),
  };

  return {
    live: buildRoomLive(input, now.getTime(), keepsakes),
    state: visibleState,
    character: {
      spritePose: sprite.pose,
      ...(sprite.source === 'library' && sprite.pose === sticker?.pose ? { matchedOutfitSticker: sticker.marker } : {}),
    },
    stats: { unreadCompanionNotesCount: countUnreadCompanionNotes(visibleState, includeNb) },
    viewingRoomId: visibleViewingRoom.id,
    viewingRoom: visibleViewingRoom,
    occupiedRoomId,
    roomsSummary,
    env: {
      date: parts.date,
      time: hm,
      phase,
      weatherKind: w.kind,
      weatherText: w.text,
      temp: w.temp,
      city: w.city,
      lampOn,
      ceilingLightOn,
    },
    presence,
    sprite,
    ...(backgroundDataUrl ? { backgroundDataUrl } : {}),
    frame: frameRec
      ? {
          mode: frameMode,
          galleryId: frameRec.id,
          filename: frameRec.filename,
          prompt: frameRec.prompt,
          dataUrl: frameDataUrl,
        }
      : { mode: frameMode },
    links: {
      currentOutfit: wardrobe.currentOutfit || '',
      latestJournalText: latestJournal?.text?.slice(0, 80) || '',
      latestJournalDate: latestJournal ? localDate(latestJournal.ts, input.tz) : '',
      openTodosCount: input.openTodosCount,
      openPromisesCount: input.openPromisesCount,
      unreadOwnerNotesCount: visibleState.notes.filter((n) => n.by === 'owner').length,
      customAssetDataUrls,
      ...(souvenirIcons && { souvenirIcons }),
    },
    availableCharacters,
    activeCharacterPoses,
    ...(resolvedActiveCharacterId ? { activeCharacterId: resolvedActiveCharacterId } : {}),
  };
}

/** 构造精简的「此刻」迷你房间橱窗摘要（自动追踪角色当前所在房间，随 dashboard 零额外请求返回）。 */
export function buildRoomNowPreview(input: RoomContextInput): RoomNowPreview {
  const snap = buildRoomSnapshot({ ...input, viewingRoomId: undefined });
  const latestNote = snap.state.notes[0];
  const props: NonNullable<RoomNowPreview['props']> = [];
  for (const obj of snap.viewingRoom.objects) {
    if (!obj.visible || obj.placement3d?.storedInCabinet) continue;
    const spatial = {
      ...(obj.model3d ? { model3d: obj.model3d } : {}),
      ...(obj.placement3d ? { placement3d: obj.placement3d } : {}),
    };
    if (obj.model3d && !obj.image) {
      props.push({
        id: obj.id,
        label: obj.label,
        x: obj.x,
        y: obj.y,
        scale: obj.scale,
        zIndex: obj.zIndex,
        ...spatial,
      });
      continue;
    }
    if (!obj.image) continue;
    if (obj.image.kind === 'builtin') {
      props.push({
        id: obj.id,
        label: obj.label,
        x: obj.x,
        y: obj.y,
        scale: obj.scale,
        zIndex: obj.zIndex,
        builtinRef: obj.image.ref,
        ...spatial,
      });
    } else if (obj.image.kind === 'room_asset') {
      const url = snap.links.customAssetDataUrls[obj.image.ref];
      if (url) {
        props.push({
          id: obj.id,
          label: obj.label,
          x: obj.x,
          y: obj.y,
          scale: obj.scale,
          zIndex: obj.zIndex,
          imageDataUrl: url,
          ...spatial,
        });
      }
    } else if (obj.image.kind === 'gallery') {
      const url = snap.links.customAssetDataUrls[`gal:${obj.image.ref}`];
      if (url) {
        props.push({
          id: obj.id,
          label: obj.label,
          x: obj.x,
          y: obj.y,
          scale: obj.scale,
          zIndex: obj.zIndex,
          imageDataUrl: url,
          ...spatial,
        });
      }
    }
  }
  return {
    live: snap.live,
    roomId: snap.viewingRoom.id,
    roomName: snap.viewingRoom.name,
    layoutPreset: snap.viewingRoom.layoutPreset,
    ...(snap.viewingRoom.isoConfig && { isoConfig: snap.viewingRoom.isoConfig }),
    theme: snap.viewingRoom.theme,
    phase: snap.env.phase,
    weatherKind: snap.env.weatherKind,
    weatherText: snap.env.weatherText,
    lampOn: snap.env.lampOn,
    ceilingLightOn: snap.env.ceilingLightOn,
    pos3d: snap.presence.pos3d,
    roomDate: snap.env.date,
    spot: snap.presence.spot,
    spotLabel: snap.presence.spotLabel,
    isAway: snap.presence.isAway,
    spotX: snap.presence.x,
    spotY: snap.presence.y,
    spotScale: snap.presence.scale,
    pose: snap.presence.pose,
    statusText: snap.presence.statusText,
    awayNote: snap.presence.awayNote,
    ...(snap.presence.visiting ? { visiting: snap.presence.visiting } : {}),
    latestNoteText: latestNote?.text,
    latestNoteBy: latestNote?.by,
    ...(latestNote?.source ? { latestNoteSource: latestNote.source } : {}),
    ...(latestNote?.guestName ? { latestNoteGuestName: latestNote.guestName } : {}),
    spriteDataUrl: snap.sprite.dataUrl || undefined,
    frameDataUrl: snap.frame.dataUrl || undefined,
    backgroundDataUrl: snap.backgroundDataUrl || undefined,
    ...(props.length > 0 ? { props } : {}),
  };
}

/** 给环境提示词注入的一行精简房间状态背景。 */
export function buildRoomEnvLine(dataDir: string, outingEnabled?: boolean, diningEnabled?: boolean): string {
  const state = roomViewState(dataDir, outingEnabled, diningEnabled);
  const spaces = listRoomSpaces(state);
  const mainSpots = resolveSpotsList(state);
  const ownerNote = state.notes.find((n) => n.by === 'owner');
  const notePart = ownerNote ? `；桌上主人留了纸条：「${ownerNote.text.slice(0, 48)}」` : '';
  const manualSpace = state.character.manualRoomId ? getRoomSpace(state, state.character.manualRoomId) : spaces[0];
  const manualSpotCfg = state.character.manualSpot
    ? manualSpace.spots.find((s) => s.id === state.character.manualSpot)
    : undefined;
  const spotPart = manualSpotCfg
    ? `，最近停在${spaces.length > 1 ? `${manualSpace.name}·` : ''}${manualSpotCfg.label}`
    : '';
  const roomsPart = spaces.length > 1 ? `；家里房间：${spaces.map((s) => s.name).join('、')}` : '';
  const customSpotNames = mainSpots.filter((s) => !s.builtin).map((s) => s.label);
  const customPart = customSpotNames.length > 0 ? `；主房自定义角落：${customSpotNames.join('、')}` : '';
  const detail = [spotPart.replace(/^，/, ''), roomsPart.replace(/^；/, ''), customPart.replace(/^；/, ''), notePart.replace(/^；/, '')]
    .filter(Boolean)
    .join('；');
  return `2D 小房间（companion_room）${detail ? `：${detail}` : ''}。`;
}

function findRoomSpaceByQuery(spaces: RoomSpace[], raw: string): RoomSpace | undefined {
  const q = raw.trim().toLowerCase();
  if (!q) return undefined;
  return spaces.find((s) => s.id.toLowerCase() === q || s.name.toLowerCase() === q)
    ?? spaces.find((s) => s.name.toLowerCase().includes(q));
}

/** 角色工具 companion_room 统一分发处理。 */
export function handleRoomTool(
  dataDir: string,
  args: Record<string, unknown>,
  ctx: {
    outingEnabled?: boolean;
    diningEnabled?: boolean;
    neighborhoodEnabled?: boolean;
    activeVisit?: RoomContextInput['activeVisit'];
    tz: string;
    sleeping: boolean;
    activity: string;
    location: string;
    weather: WeatherSnapshot | null;
    currentSegment?: LifePlanItem | null;
  },
): string {
  const action = String(args.action ?? 'look').trim().toLowerCase();

  if (action === 'look') {
    const snap = buildRoomSnapshot({
      dataDir,
      outingEnabled: ctx.outingEnabled, diningEnabled: ctx.diningEnabled,
      neighborhoodEnabled: ctx.neighborhoodEnabled,
      activeVisit: ctx.activeVisit,
      tz: ctx.tz,
      sleeping: ctx.sleeping,
      activity: ctx.activity,
      location: ctx.location,
      weather: ctx.weather,
      currentSegment: ctx.currentSegment,
      journal: [],
      openTodosCount: 0,
      openPromisesCount: 0,
    });
    const spaces = listRoomSpaces(snap.state);
    const notesText = snap.state.notes.length
      ? snap.state.notes.slice(0, 4).map((n) => {
          const author = n.source === 'neighborhood_visit'
            ? `访客(${n.guestName || '邻居'})`
            : (n.by === 'owner' ? '主人' : '你');
          return `${author}：「${n.text}」`;
        }).join('；')
      : '暂无纸条';
    const frameText = snap.frame.filename ? `${snap.frame.filename}（${snap.frame.prompt?.slice(0, 30) || ''}）` : '暂未挂画';
    const posesText = snap.activeCharacterPoses
      .filter((p) => p.hasSprite || p.builtin)
      .map((p) => `${p.label}(${p.id})`)
      .join('、');

    if (spaces.length === 1) {
      const spotsText = spaces[0].spots.map((s) => `${s.label}(${s.id})`).join('、');
      return [
        `【小房间状态】时间 ${snap.env.time}（${snap.env.phase}），窗外 ${snap.env.weatherText}${snap.env.temp !== undefined ? ` ${snap.env.temp}℃` : ''}，暖灯${snap.env.lampOn ? '开着' : '关着'}。`,
        `当前位置：${snap.presence.spotLabel}（${snap.presence.statusText}）。`,
        `可用角落：${spotsText}。`,
        `可用姿态：${posesText}。`,
        `墙上相框：${frameText}。`,
        `桌上便利贴：${notesText}。`,
      ].join('\n');
    }

    const roomLines = spaces.map((sp) => {
      const mark = sp.id === snap.occupiedRoomId ? '（此刻所在）' : '';
      const spList = sp.spots.map((s) => `${s.label}(${s.id})`).join('、');
      return `- ${sp.name}(${sp.id})${mark}：${spList}`;
    });
    return [
      `【小房间状态】时间 ${snap.env.time}（${snap.env.phase}），窗外 ${snap.env.weatherText}${snap.env.temp !== undefined ? ` ${snap.env.temp}℃` : ''}，当前房间暖灯${snap.env.lampOn ? '开着' : '关着'}。`,
      `当前位置：${snap.presence.roomName} · ${snap.presence.spotLabel}（${snap.presence.statusText}）。`,
      `家里房间与可用角落（move 时可传 room 与 spot，或只传唯一角落名自动跨房定位）：`,
      ...roomLines,
      `可用姿态：${posesText}。`,
      `当前房间相框：${frameText}。`,
      `家庭留言板：${notesText}。`,
    ].join('\n');
  }

  if (action === 'move') {
    const state = readRoomState(dataDir);
    const spaces = listRoomSpaces(state);
    const rawRoom = String(args.room ?? '').trim();
    const rawSpot = String(args.spot ?? '').trim();
    const rawSpotLower = rawSpot.toLowerCase();

    let targetSpace: RoomSpace | undefined;
    let matchedSpot: RoomSpotConfig | undefined;

    if (rawRoom) {
      targetSpace = findRoomSpaceByQuery(spaces, rawRoom);
      if (!targetSpace) {
        return `未找到房间「${rawRoom}」，家里现有房间：${spaces.map((s) => `${s.name}(${s.id})`).join(' / ')}。`;
      }
      if (rawSpot) {
        matchedSpot = targetSpace.spots.find(
          (s) => s.id.toLowerCase() === rawSpotLower || s.label.toLowerCase() === rawSpotLower,
        );
        if (!matchedSpot) {
          return `房间「${targetSpace.name}」里没有角落「${rawSpot}」，可选角落：${targetSpace.spots.map((s) => `${s.id}（${s.label}）`).join(' / ')}。`;
        }
      } else {
        matchedSpot = targetSpace.spots.find((s) => !s.isAway) ?? targetSpace.spots[0];
      }
    } else {
      if (!rawSpot) {
        return `请指定目标角落 spot 或目标房间 room（可先调 action="look" 查看清单）。`;
      }
      // 先在当前停留/主房间里找，找不到再跨所有房间自动寻路
      const curSpace = state.character.manualRoomId ? getRoomSpace(state, state.character.manualRoomId) : spaces[0];
      const ordered = [curSpace, ...spaces.filter((s) => s.id !== curSpace.id)];
      for (const sp of ordered) {
        const hit = sp.spots.find(
          (s) => s.id.toLowerCase() === rawSpotLower || s.label.toLowerCase() === rawSpotLower,
        );
        if (hit) {
          targetSpace = sp;
          matchedSpot = hit;
          break;
        }
      }
      // 若 spot 直接写成了房间名，也体贴地当作切到那个房间
      if (!matchedSpot) {
        const roomAsSpot = findRoomSpaceByQuery(spaces, rawSpot);
        if (roomAsSpot) {
          targetSpace = roomAsSpot;
          matchedSpot = roomAsSpot.spots.find((s) => !s.isAway) ?? roomAsSpot.spots[0];
        }
      }
      if (!targetSpace || !matchedSpot) {
        const allText = spaces
          .map((sp) => `${sp.name}：${sp.spots.map((s) => `${s.id}（${s.label}）`).join('/')}`)
          .join('；');
        return `请指定有效的房间角落 spot（或房间 room）：${allText}。`;
      }
    }

    const wardrobe = readWardrobeState(dataDir);
    const { activeCharacterPoses } = resolveActiveLibraryContext(dataDir, state, wardrobe);
    const rawPose = String(args.pose ?? '').trim();
    const rawPoseLower = rawPose.toLowerCase();
    const matchedPose = rawPose
      ? activeCharacterPoses.find(
          (p) => p.id.toLowerCase() === rawPoseLower || p.label.toLowerCase() === rawPoseLower,
        )?.id
      : undefined;
    const pose: StudioChibiPose = matchedPose || matchedSpot.defaultPose || 'idle';
    const note = typeof args.note === 'string' ? args.note.trim().slice(0, 80) : '';
    const finalRoomId = matchedSpot.isAway ? MAIN_ROOM_ID : targetSpace.id;

    updateRoomState(dataDir, (prev) => ({
      ...prev,
      character: {
        ...prev.character,
        manualRoomId: finalRoomId === MAIN_ROOM_ID ? undefined : finalRoomId,
        manualSpot: matchedSpot!.id,
        outing: undefined,
        dining: undefined,
        manualPose: pose,
        manualStatus: note || undefined,
        manualSetAt: Date.now(),
      },
    }));
    const roomPrefix = spaces.length > 1 && !matchedSpot.isAway ? `${targetSpace.name} · ` : '';
    return `已同步房间状态：移动到「${roomPrefix}${matchedSpot.label}」${note ? `（${note}）` : ''}。`;
  }

  if (action === 'note') {
    const text = typeof args.note === 'string' && args.note.trim()
      ? args.note.trim()
      : (typeof args.text === 'string' ? args.text.trim() : '');
    if (!text) return '请通过 note 参数写一句想留在家庭留言板上的小纸条内容。';
    const { note } = addRoomNote(dataDir, { by: 'companion', text });
    return `已在房间留言板上留下一张小纸条：「${note.text}」。`;
  }

  if (action === 'lamp') {
    const raw = String(args.lamp ?? args.mode ?? 'toggle').trim().toLowerCase();
    const rawRoom = String(args.room ?? '').trim();
    const prevState = readRoomState(dataDir);
    const spaces = listRoomSpaces(prevState);
    const targetSpace = (rawRoom ? findRoomSpaceByQuery(spaces, rawRoom) : undefined)
      ?? getRoomSpace(prevState, prevState.character.manualRoomId);
    const nextMode = raw === 'on' ? 'on' : raw === 'off' ? 'off' : raw === 'auto' ? 'auto' : (targetSpace.lampMode === 'on' ? 'off' : 'on');
    updateRoomState(dataDir, (prev) =>
      applySpacePatch(prev, targetSpace.id, (sp) => {
        return { ...sp, lampMode: nextMode };
      }),
    );
    const roomLabel = spaces.length > 1 ? `「${targetSpace.name}」` : '房间';
    return `已调整${roomLabel}暖灯模式为：${nextMode === 'on' ? '常亮' : nextMode === 'off' ? '关闭' : '随天色自动'}。`;
  }

  if (action === 'frame') {
    const file = typeof args.file === 'string' ? args.file.trim() : '';
    const rawRoom = String(args.room ?? '').trim();
    const prevState = readRoomState(dataDir);
    const spaces = listRoomSpaces(prevState);
    const targetSpace = (rawRoom ? findRoomSpaceByQuery(spaces, rawRoom) : undefined)
      ?? getRoomSpace(prevState, prevState.character.manualRoomId);
    const includeNb = ctx.neighborhoodEnabled === true;
    const allGallery = readGalleryRecords(dataDir).filter(
      (r) => includeNb || !isNeighborhoodPhoto(r),
    );
    const rawHit = file
      ? findGalleryRecord(dataDir, file)
      : (allGallery.find((r) => !r.category || r.category === 'photo') ?? allGallery[0]);
    const hit = rawHit && (includeNb || !isNeighborhoodPhoto(rawHit)) ? rawHit : null;
    if (!hit) return '相册里还没有找到可以挂进相框的照片。';
    updateRoomState(dataDir, (prev) =>
      applySpacePatch(prev, targetSpace.id, (sp) => ({
        ...sp,
        frameGalleryId: hit.id,
        frameMode: 'pinned',
      })),
    );
    const roomLabel = spaces.length > 1 ? `「${targetSpace.name}」` : '小房间';
    return `已把照片 ${hit.filename} 挂进${roomLabel}墙上的相框啦。`;
  }

  return '未知 action，支持 look / move / note / lamp / frame。';
}
