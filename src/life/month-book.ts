/**
 * 时光月历「月度回忆册」汇总与导出引擎。
 * 纯只读聚合当月生活手记、纪念卡片（含双人时光留言册时间线）、相册常规照片与天气轨迹，
 * 支持输出自包含奶油手账风 HTML（浏览器直赏 / 打印 PDF）与清爽 Markdown 归档。
 */
import type { JournalEntry } from '../store.ts';
import { DINING_MODES, type DiningMealRecord } from '../dining/types.ts';
import type { OutingTrip } from '../outing/types.ts';
import type { StudioGalleryRecord } from '../studio/imggen-types.ts';
import { isNeighborhoodPhoto, readGalleryImageDataUrl } from '../studio/imggen-store.ts';
import { localParts } from '../time.ts';
import type { MilestoneCard } from './types.ts';
import { readWeatherHistory } from './weather-archive.ts';

export type MonthBookFormat = 'html' | 'markdown';

export interface MonthBookExportInput {
  dataDir: string;
  month: string;
  tz: string;
  format: MonthBookFormat;
  petName?: string;
  userName?: string;
  journal: JournalEntry[];
  milestones: MilestoneCard[];
  gallery: StudioGalleryRecord[];
  neighborhoodEnabled?: boolean;
  meals?: DiningMealRecord[];
  outings?: OutingTrip[];
  /** HTML 格式是否内嵌图片 Data URL（默认 true）。 */
  includeImages?: boolean;
  /** 单册最多内嵌照片张数（0 或不传表示不限，导出本月全部常规照片）。 */
  maxImages?: number;
  /** 是否延迟由前端分批拉取并轻压内嵌图片（为 true 时返回占位符与 pendingImageIds，避免超大单次 RPC 响应）。 */
  deferImages?: boolean;
}

export interface MonthBookExportResult {
  month: string;
  format: MonthBookFormat;
  filename: string;
  mime: string;
  content: string;
  /** 当 deferImages=true 时，返回需要由前端逐张拉取替换占位符的相册图片 ID 列表。 */
  pendingImageIds?: string[];
  stats: {
    activeDays: number;
    journalCount: number;
    milestoneCount: number;
    photoCount: number;
    embeddedImageCount: number;
    diningCount?: number;
    outingCount?: number;
    outingPlaces?: string[];
    outingCompanionCount?: number;
  };
}

interface TimelineNoteItem {
  author: 'user' | 'companion';
  text: string;
  mood?: string;
  at: string;
  sortMs: number;
}

function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseIsoMs(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const n = Date.parse(raw);
  return Number.isFinite(n) ? n : fallback;
}

function formatLocalHm(iso: string, tz: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const lp = localParts(new Date(ms), tz);
  return `${String(lp.hour).padStart(2, '0')}:${String(lp.minute).padStart(2, '0')}`;
}

function formatLocalDate(iso: string, tz: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  return localParts(new Date(ms), tz).date;
}

function formatShortStamp(iso: string, tz: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const lp = localParts(new Date(ms), tz);
  return `${lp.date} ${String(lp.hour).padStart(2, '0')}:${String(lp.minute).padStart(2, '0')}`;
}

/** 展平纪念卡片双人时光留言时间线（严格按落笔时间从旧到新，兼容首条字段与 entries）。 */
function flattenMilestoneTimeline(card: MilestoneCard): TimelineNoteItem[] {
  const out: TimelineNoteItem[] = [];
  const baseMs = parseIsoMs(card.createdAt, 0);
  if (card.userNote?.trim()) {
    const at = card.userUpdatedAt || card.createdAt || '';
    out.push({
      author: 'user',
      text: card.userNote.trim(),
      at,
      sortMs: parseIsoMs(at, baseMs),
    });
  }
  if (card.companionNote?.trim()) {
    const at = card.companionUpdatedAt || card.updatedAt || card.createdAt || '';
    out.push({
      author: 'companion',
      text: card.companionNote.trim(),
      mood: card.companionMood,
      at,
      sortMs: parseIsoMs(at, baseMs + 1),
    });
  }
  for (const e of card.entries ?? []) {
    if (!e?.text?.trim()) continue;
    out.push({
      author: e.author === 'user' ? 'user' : 'companion',
      text: e.text.trim(),
      mood: e.mood,
      at: e.createdAt || '',
      sortMs: parseIsoMs(e.createdAt, baseMs + 2),
    });
  }
  return out.sort((a, b) => a.sortMs - b.sortMs);
}

/** 校验并规范化 YYYY-MM 月份字符串。 */
function normalizeYearMonth(raw: string): { month: string; year: number; mm: string } {
  const m = String(raw ?? '').trim().match(/^(\d{4})-(\d{2})$/);
  if (m) {
    return { month: `${m[1]}-${m[2]}`, year: Number(m[1]), mm: m[2] };
  }
  const now = new Date();
  const y = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  return { month: `${y}-${mm}`, year: y, mm };
}

/** 过滤落在指定月份的纪念卡片（含当年当月卡片与按年重复落在当月的周年纪念日）。 */
function pickMonthMilestones(cards: MilestoneCard[], month: string, mm: string): MilestoneCard[] {
  return cards
    .filter((c) => {
      if (!c?.date) return false;
      if (c.date.startsWith(`${month}-`)) return true;
      if (c.repeatYearly && c.date.slice(5, 7) === mm) return true;
      return false;
    })
    .sort((a, b) => a.date.slice(5, 10).localeCompare(b.date.slice(5, 10)));
}

/** 生成指定月份的回忆册内容（HTML 手账或 Markdown 归档）。 */
export function buildMonthMemoryBook(input: MonthBookExportInput): MonthBookExportResult {
  const { month, year, mm } = normalizeYearMonth(input.month);
  const monthNum = Number(mm);
  const petLabel = (input.petName || '她').trim() || '她';
  const userLabel = (input.userName || '我').trim() || '我';
  const includeImages = input.includeImages !== false && input.format === 'html';
  const deferImages = includeImages && input.deferImages === true;
  const rawMax = input.maxImages ?? 0;
  const maxImages = rawMax > 0 ? Math.min(500, Math.round(rawMax)) : Number.MAX_SAFE_INTEGER;

  const weatherArchive = readWeatherHistory(input.dataDir);

  // 1. 筛选当月手记（按日期正序）
  const monthJournals = (input.journal ?? [])
    .map((j) => ({ entry: j, date: formatLocalDate(j.ts, input.tz), hm: formatLocalHm(j.ts, input.tz) }))
    .filter((x) => x.date.startsWith(`${month}-`) && x.entry.text?.trim())
    .sort((a, b) => Date.parse(a.entry.ts) - Date.parse(b.entry.ts));

  // 2. 筛选当月常规照片（不含 Q 版贴纸、摆件或房间底图），统一按部署时区归日
  const allPhotosById = new Map<string, StudioGalleryRecord>();
  const visibleGallery = (input.gallery ?? []).filter(r => input.neighborhoodEnabled === true || !isNeighborhoodPhoto(r));
  for (const r of visibleGallery) allPhotosById.set(r.id, r);
  const photoDateKey = (r: StudioGalleryRecord) => (
    Number.isFinite(r.createdAt) && r.createdAt > 0
      ? formatLocalDate(new Date(r.createdAt).toISOString(), input.tz)
      : String(r.date ?? '')
  );

  const meals = (input.meals ?? []).filter(m => m.date.startsWith(month + '-')).sort((a, b) => a.startedAt - b.startedAt);
  const mealPhotoIds = new Set(meals.flatMap(m => m.photos.map(p => p.id)));
  const diningCompanionCount = meals.filter(m => m.companion.trim()).length;
  const diningSummary = meals.length
    ? `朝暮小灶 ${meals.length} 顿${diningCompanionCount ? ` · 共餐 ${diningCompanionCount} 次` : ''}`
    : '';

  const monthPhotos = visibleGallery
    .filter((r) => (!r.category || r.category === 'photo') && photoDateKey(r).startsWith(`${month}-`))
    .sort((a, b) => a.createdAt - b.createdAt);

  // 3. 筛选当月纪念卡片
  const monthMilestones = pickMonthMilestones(input.milestones ?? [], month, mm);
  const outings = (input.outings ?? []).filter((t) => t.date.startsWith(`${month}-`))
    .sort((a, b) => a.startedAt - b.startedAt);
  const outingPlaces = [...new Set(outings.map((t) => t.placeName))];
  const outingCompanionCount = outings.filter((t) => t.companion.trim()).length;
  const outingSummary = outings.length
    ? `漫游 ${outings.length} 次 · 同游 ${outingCompanionCount} 次 · 去过${outingPlaces.join('、')}`
    : '';

  // 4. 聚合有内容的日期列表
  const dayMap = new Map<string, {
    date: string;
    weatherText: string;
    journals: Array<{ hm: string; kind: string; text: string }>;
    photos: StudioGalleryRecord[];
    meals: DiningMealRecord[];
    outings: string[];
  }>();

  const ensureDay = (date: string) => {
    let d = dayMap.get(date);
    if (!d) {
      const w = weatherArchive[date];
      const wBits: string[] = [];
      if (w?.dominantText) wBits.push(w.dominantText);
      if (typeof w?.minTemp === 'number' && typeof w?.maxTemp === 'number') {
        wBits.push(`${Math.round(w.minTemp)}~${Math.round(w.maxTemp)}℃`);
      } else if (typeof w?.latestTemp === 'number') {
        wBits.push(`${Math.round(w.latestTemp)}℃`);
      }
      d = { date, weatherText: wBits.join(' '), journals: [], photos: [], outings: [], meals: [] };
      dayMap.set(date, d);
    }
    return d;
  };

  for (const j of monthJournals) {
    ensureDay(j.date).journals.push({ hm: j.hm, kind: j.entry.kind || '日常', text: j.entry.text.trim() });
  }
  for (const p of monthPhotos) {
    // 已挂在当日食记里的餐桌照片不再在当日常规相册中重复贴出。
    if (mealPhotoIds.has(p.id)) continue;
    ensureDay(photoDateKey(p)).photos.push(p);
  }
  const mealLine = (m: DiningMealRecord) => [
    formatLocalHm(new Date(m.startedAt).toISOString(), input.tz), DINING_MODES[m.mode], m.placeName,
    m.companion && '和' + m.companion + '一起', m.dishes.map(d => d.name).join('、'),
  ].filter(Boolean).join(' · ');
  for (const meal of meals) ensureDay(meal.date).meals.push(meal);
  for (const trip of outings) {
    const who = trip.companion ? `和${trip.companion}一起` : '独自';
    ensureDay(trip.date).outings.push(`${who}漫游「${trip.placeName}」 · ${trip.note || trip.postcard}`);
  }

  const days = [...dayMap.values()].sort((a, b) => a.date.localeCompare(b.date));

  // 5. 收集并加载 HTML 内嵌图片（deferImages 模式仅收集 ID 与占位符，交由前端分批轻压装订，彻底不卡单次 RPC）
  const imageCache = new Map<string, string>();
  const pendingImageIds: string[] = [];
  let embeddedImageCount = 0;

  const tryEmbedImage = (galleryId: string | undefined): string | null => {
    if (!includeImages || !galleryId || !allPhotosById.has(galleryId)) return null;
    if (imageCache.has(galleryId)) return imageCache.get(galleryId) ?? null;
    if (embeddedImageCount >= maxImages) return null;
    if (deferImages) {
      const placeholder = `__CW_BOOK_IMG_${galleryId}__`;
      imageCache.set(galleryId, placeholder);
      pendingImageIds.push(galleryId);
      embeddedImageCount += 1;
      return placeholder;
    }
    const img = readGalleryImageDataUrl(input.dataDir, galleryId);
    if (!img.ok) return null;
    imageCache.set(galleryId, img.dataUrl);
    embeddedImageCount += 1;
    return img.dataUrl;
  };

  if (includeImages) {
    for (const c of monthMilestones) {
      if (c.coverGalleryId) tryEmbedImage(c.coverGalleryId);
    }
    for (const meal of meals) {
      for (const photo of meal.photos) tryEmbedImage(photo.id);
    }
    for (const p of monthPhotos) {
      if (embeddedImageCount >= maxImages) break;
      tryEmbedImage(p.id);
    }
  }

  const stats = {
    activeDays: days.length,
    journalCount: monthJournals.length,
    milestoneCount: monthMilestones.length,
    photoCount: monthPhotos.length,
    ...(meals.length ? { diningCount: meals.length } : {}),
    ...(outings.length ? { outingCount: outings.length, outingPlaces, outingCompanionCount } : {}),
    embeddedImageCount,
  };

  if (input.format === 'markdown') {
    const mdLines: string[] = [];
    mdLines.push(`# ${year} 年 ${monthNum} 月 · 朝暮温回忆册`);
    mdLines.push('');
    mdLines.push(`> ${petLabel} × ${userLabel} · 留下足迹 **${stats.activeDays}** 天 · 生活手记 **${stats.journalCount}** 篇 · 纪念卡片 **${stats.milestoneCount}** 张 · 相册照片 **${stats.photoCount}** 张`);
    mdLines.push('');

    if (outingSummary) mdLines.push(`> ${outingSummary}`, '');
    if (diningSummary) mdLines.push(`> ${diningSummary}`, '');
    if (monthMilestones.length > 0) {
      mdLines.push('## 一、本月纪念卡片');
      mdLines.push('');
      for (const card of monthMilestones) {
        const kindLabel = card.kind === 'anniversary' ? '纪念日' : card.kind === 'countdown' ? '约定倒数' : '珍藏瞬间';
        mdLines.push(`### ${card.title}（${card.date} · ${kindLabel}）`);
        if (card.coverGalleryId) {
          const cov = allPhotosById.get(card.coverGalleryId);
          if (cov) mdLines.push(`- 封面照片：\`${cov.filename}\``);
        }
        const notes = flattenMilestoneTimeline(card);
        if (notes.length === 0) {
          mdLines.push('- （尚无寄语）');
        } else {
          for (const n of notes) {
            const who = n.author === 'user' ? userLabel : petLabel;
            const moodTag = n.mood ? ` [${n.mood}]` : '';
            const stamp = n.at ? `（${formatShortStamp(n.at, input.tz)}）` : '';
            mdLines.push(`- **${who}**${moodTag}${stamp}：${n.text.replace(/\r?\n/g, ' ')}`);
          }
        }
        mdLines.push('');
      }
    }

    mdLines.push(`## ${monthMilestones.length > 0 ? '二' : '一'}、按日时光轴`);
    mdLines.push('');
    if (days.length === 0) {
      mdLines.push('这个月还没有留下手记或照片记录。');
    } else {
      for (const day of days) {
        mdLines.push(`### ${day.date}${day.weatherText ? ` · ${day.weatherText}` : ''}`);
        mdLines.push('');
        for (const j of day.journals) {
          mdLines.push(`#### ${j.hm || '手记'} · ${petLabel}的手记`);
          mdLines.push('');
          mdLines.push(j.text);
          mdLines.push('');
        }
        for (const text of day.outings) mdLines.push(`- ${text.replace(/\r?\n/g, ' ')}`, '');
        if (day.meals.length) mdLines.push('#### 当日食记', '');
        for (const meal of day.meals) {
          mdLines.push('- ' + mealLine(meal), '', '> ' + meal.postcard.replace(/\r?\n/g, ' '), '');
          for (const photo of meal.photos) {
            const visible = allPhotosById.get(photo.id);
            if (!visible) continue;
            mdLines.push('![餐桌配图](' + encodeURIComponent(visible.filename) + ')', '');
          }
        }
        if (day.photos.length > 0) {
          mdLines.push(`**当日相册（${day.photos.length} 张）**`);
          mdLines.push('');
          for (const p of day.photos) {
            const tags = [
              p.outfits?.length ? `穿搭：${p.outfits.join('/')}` : '',
              p.stylePreset ? `画风：${p.stylePreset}` : '',
              p.scene ? `场景：${p.scene}` : '',
            ].filter(Boolean).join(' · ');
            const brief = p.prompt.replace(/\r?\n/g, ' ').slice(0, 90);
            mdLines.push(`- \`${p.filename}\`${tags ? `（${tags}）` : ''}：${brief}${p.prompt.length > 90 ? '…' : ''}`);
          }
          mdLines.push('');
        }
      }
    }

    return {
      month,
      format: 'markdown',
      filename: `zhaomuwen-memories-${month}.md`,
      mime: 'text/markdown;charset=utf-8',
      content: mdLines.join('\n'),
      stats,
    };
  }

  // 生成自包含奶油手账 HTML（附带离线全屏缩放灯箱，点击任意图片可放大、拖拽、滚轮缩放与左右翻页）
  let lbSeq = 0;

  const milestoneHtml = monthMilestones.length > 0
    ? `
    <section class="section">
      <h2 class="sec-title">本月纪念墙</h2>
      <div class="milestone-grid">
        ${monthMilestones.map((card) => {
          const kindLabel = card.kind === 'anniversary' ? '纪念日' : card.kind === 'countdown' ? '约定倒数' : '珍藏瞬间';
          const covUrl = card.coverGalleryId ? imageCache.get(card.coverGalleryId) : undefined;
          const covIdx = covUrl ? lbSeq++ : -1;
          const notes = flattenMilestoneTimeline(card);
          return `
          <article class="milestone-card theme-${escapeHtml(card.theme || 'rose')}">
            ${covUrl ? `<div class="ms-cover"><img class="zoomable-img" src="${covUrl}" alt="${escapeHtml(card.title)}" data-lb-idx="${covIdx}" data-lb-title="${escapeHtml(card.title)}" data-lb-meta="${escapeHtml(`${card.date} · ${kindLabel}`)}" data-lb-cap="${escapeHtml(notes[0]?.text || '')}" /></div>` : ''}
            <div class="ms-body">
              <div class="ms-head">
                <span class="ms-badge">${escapeHtml(kindLabel)}</span>
                <span class="ms-date">${escapeHtml(card.date)}${card.repeatYearly ? ' · 每年今日' : ''}</span>
              </div>
              <h3 class="ms-title">${escapeHtml(card.title)}</h3>
              <div class="ms-notes">
                ${notes.length > 0
                  ? notes.map((n) => {
                      const who = n.author === 'user' ? userLabel : petLabel;
                      const stamp = n.at ? formatShortStamp(n.at, input.tz) : '';
                      return `
                      <div class="note-item is-${n.author}">
                        <div class="note-meta"><strong>${escapeHtml(who)}</strong>${n.mood ? `<span class="mood">${escapeHtml(n.mood)}</span>` : ''}${stamp ? `<span class="stamp">${escapeHtml(stamp)}</span>` : ''}</div>
                        <p>${escapeHtml(n.text).replace(/\r?\n/g, '<br/>')}</p>
                      </div>`;
                    }).join('')
                  : '<p class="empty-hint">留白的一页，等待日后续写。</p>'}
              </div>
            </div>
          </article>`;
        }).join('')}
      </div>
    </section>`
    : '';

  const daysHtml = days.length > 0
    ? days.map((day) => `
      <article class="day-card">
        <header class="day-head">
          <div class="day-date">${escapeHtml(day.date)}</div>
          ${day.weatherText ? `<div class="day-weather">${escapeHtml(day.weatherText)}</div>` : ''}
        </header>
        ${day.journals.map((j) => `
          <div class="journal-block">
            <div class="journal-meta">${escapeHtml(j.hm || '手记')} · ${escapeHtml(petLabel)}的生活手记</div>
            <div class="journal-text">${escapeHtml(j.text).replace(/\r?\n/g, '<br/>')}</div>
          </div>
        `).join('')}
        ${day.outings.map((text) => `
          <div class="journal-block">
            <div class="journal-meta">漫游手账</div>
            <div class="journal-text">${escapeHtml(text)}</div>
          </div>`).join('')}
        ${day.meals.map(meal => {
          const visiblePhotos = meal.photos.filter(photo => allPhotosById.has(photo.id));
          return `
          <div class="journal-block">
            <div class="journal-meta">当日食记 · ${escapeHtml(mealLine(meal))}</div>
            <div class="journal-text">${escapeHtml(meal.postcard)}</div>
            ${visiblePhotos.length > 0 ? `<div class="photo-grid">${visiblePhotos.map(photo => {
              const url = imageCache.get(photo.id);
              const caption = photo.caption || allPhotosById.get(photo.id)?.filename || photo.id;
              if (!url) return `<div class="photo-cap">配图 · ${escapeHtml(caption)}</div>`;
              const idx = lbSeq++;
              return `<figure class="photo-card"><div class="photo-thumb-wrap"><img class="zoomable-img" src="${escapeHtml(url)}" alt="${escapeHtml(caption)}" data-lb-idx="${idx}" data-lb-title="${escapeHtml(`${day.date} · 当日食记`)}" data-lb-meta="${escapeHtml(mealLine(meal))}" data-lb-cap="${escapeHtml(caption)}" /></div><figcaption><div class="photo-cap">${escapeHtml(caption.slice(0, 64))}${caption.length > 64 ? '…' : ''}</div></figcaption></figure>`;
            }).join('')}</div>` : ''}
          </div>`;
        }).join('')}
        ${day.photos.length > 0 ? `
          <div class="photo-grid">
            ${day.photos.map((p) => {
              const url = imageCache.get(p.id);
              const meta = [
                p.outfits?.length ? p.outfits.join('/') : '',
                p.stylePreset || '',
              ].filter(Boolean).join(' · ');
              if (!url) {
                return `
                <figure class="photo-card is-text-only">
                  <figcaption>
                    <div class="photo-name">${escapeHtml(p.filename)}</div>
                    ${meta ? `<div class="photo-meta">${escapeHtml(meta)}</div>` : ''}
                    <div class="photo-cap">${escapeHtml(p.prompt.slice(0, 72))}${p.prompt.length > 72 ? '…' : ''}</div>
                  </figcaption>
                </figure>`;
              }
              const idx = lbSeq++;
              return `
              <figure class="photo-card">
                <div class="photo-thumb-wrap">
                  <img class="zoomable-img" src="${url}" alt="${escapeHtml(p.filename)}" data-lb-idx="${idx}" data-lb-title="${escapeHtml(`${day.date} · ${p.filename}`)}" data-lb-meta="${escapeHtml(meta)}" data-lb-cap="${escapeHtml(p.prompt)}" />
                </div>
                <figcaption>
                  ${meta ? `<div class="photo-meta">${escapeHtml(meta)}</div>` : ''}
                  <div class="photo-cap">${escapeHtml(p.prompt.slice(0, 64))}${p.prompt.length > 64 ? '…' : ''}</div>
                </figcaption>
              </figure>`;
            }).join('')}
          </div>
        ` : ''}
      </article>
    `).join('')
    : '<div class="empty-book">这个月还没有留下手记或相册记录，下个月一起写满它吧。</div>';

  const totalEmbedCandidates = new Set<string>([
    ...monthMilestones.map((m) => m.coverGalleryId).filter((id): id is string => Boolean(id)),
    ...monthPhotos.map((p) => p.id),
    ...meals.flatMap((m) => m.photos.map((p) => p.id)),
  ]).size;
  const photoNotice = totalEmbedCandidates > stats.embeddedImageCount && includeImages
    ? `<p class="footer-note">本月共有 ${totalEmbedCandidates} 张待装订图片，本册已内嵌前 ${stats.embeddedImageCount} 张。</p>`
    : '';

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${year} 年 ${monthNum} 月 · 朝暮温回忆册</title>
  <style>
    :root {
      --bg: #FAF6EF;
      --paper: #FFFDF9;
      --ink: #3E2F26;
      --ink-2: #756254;
      --line: #E8DEC9;
      --accent: #B86B52;
      --accent-soft: #F7EAE2;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 32px 18px 56px;
      background: var(--bg);
      color: var(--ink);
      font-family: "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Serif SC", serif;
      line-height: 1.72;
    }
    .book {
      max-width: 920px;
      margin: 0 auto;
    }
    .cover {
      background: linear-gradient(135deg, #FFFDF8 0%, #F7EDE0 100%);
      border: 1px solid var(--line);
      border-radius: 20px;
      padding: 34px 36px 28px;
      box-shadow: 0 10px 30px rgba(84, 58, 36, 0.06);
      margin-bottom: 28px;
    }
    .cover-kicker {
      font-size: 12px;
      letter-spacing: 0.16em;
      color: var(--accent);
      text-transform: uppercase;
      margin-bottom: 8px;
    }
    .cover h1 {
      margin: 0 0 10px;
      font-size: 30px;
      font-weight: 700;
      letter-spacing: 0.04em;
    }
    .cover-sub {
      color: var(--ink-2);
      font-size: 14px;
      margin: 0 0 18px;
    }
    .stat-row {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }
    .stat-pill {
      background: rgba(255, 255, 255, 0.85);
      border: 1px solid var(--line);
      border-radius: 999px;
      padding: 5px 14px;
      font-size: 13px;
      color: var(--ink-2);
    }
    .stat-pill strong { color: var(--ink); margin: 0 2px; }
    .section { margin-bottom: 32px; }
    .sec-title {
      font-size: 18px;
      margin: 0 0 14px;
      padding-left: 12px;
      border-left: 4px solid var(--accent);
    }
    .milestone-grid {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .milestone-card {
      display: grid;
      grid-template-columns: minmax(0, 260px) minmax(0, 1fr);
      gap: 18px;
      background: var(--paper);
      border: 1px solid var(--line);
      border-radius: 16px;
      padding: 18px;
      break-inside: avoid;
    }
    .milestone-card:not(:has(.ms-cover)) {
      grid-template-columns: 1fr;
    }
    .ms-cover img {
      width: 100%;
      height: 100%;
      max-height: 280px;
      object-fit: cover;
      border-radius: 12px;
      display: block;
    }
    .ms-head {
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 12px;
      color: var(--ink-2);
      margin-bottom: 6px;
    }
    .ms-badge {
      background: var(--accent-soft);
      color: var(--accent);
      padding: 2px 9px;
      border-radius: 999px;
      font-weight: 600;
    }
    .ms-title { margin: 0 0 10px; font-size: 18px; }
    .ms-notes { display: flex; flex-direction: column; gap: 8px; }
    .note-item {
      padding: 9px 12px;
      border-radius: 10px;
      background: #FAF5EC;
      border: 1px solid #EFE4D2;
      font-size: 13.5px;
    }
    .note-item.is-companion {
      background: #FDF7F4;
      border-color: #F0DCD3;
    }
    .note-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      font-size: 12px;
      color: var(--ink-2);
      margin-bottom: 4px;
    }
    .note-item p { margin: 0; }
    .mood {
      background: rgba(184, 107, 82, 0.12);
      color: var(--accent);
      border-radius: 999px;
      padding: 0 7px;
    }
    .day-card {
      background: var(--paper);
      border: 1px solid var(--line);
      border-radius: 16px;
      padding: 20px 24px;
      margin-bottom: 18px;
      break-inside: avoid;
    }
    .day-head {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      border-bottom: 1px dashed var(--line);
      padding-bottom: 8px;
      margin-bottom: 14px;
    }
    .day-date { font-size: 17px; font-weight: 700; }
    .day-weather { font-size: 13px; color: var(--ink-2); }
    .journal-block {
      margin-bottom: 14px;
      padding: 12px 14px;
      background: #FBF8F1;
      border-radius: 12px;
      border-left: 3px solid #D4B596;
    }
    .journal-meta {
      font-size: 12px;
      color: var(--ink-2);
      margin-bottom: 6px;
    }
    .journal-text { font-size: 14.5px; white-space: normal; }
    .photo-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
      gap: 12px;
      margin-top: 10px;
    }
    .photo-card {
      margin: 0;
      background: #FAF6EE;
      border: 1px solid var(--line);
      border-radius: 12px;
      overflow: hidden;
      break-inside: avoid;
    }
    .photo-card img {
      width: 100%;
      aspect-ratio: 4 / 3;
      object-fit: cover;
      display: block;
    }
    .zoomable-img {
      cursor: zoom-in;
      transition: transform 0.2s ease, filter 0.2s ease;
    }
    .zoomable-img:hover {
      transform: scale(1.02);
      filter: brightness(1.03);
    }
    .photo-thumb-wrap, .ms-cover {
      overflow: hidden;
      border-radius: 12px;
    }
    .photo-thumb-wrap { border-radius: 0; }
    .lb-overlay {
      position: fixed;
      inset: 0;
      z-index: 9999;
      background: rgba(20, 16, 13, 0.92);
      display: none;
      flex-direction: column;
      align-items: center;
      justify-content: space-between;
      padding: 16px 20px;
      user-select: none;
    }
    .lb-overlay.is-open { display: flex; }
    .lb-bar {
      width: 100%;
      max-width: 1120px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      color: #F6EFE6;
      font-size: 13px;
    }
    .lb-controls {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }
    .lb-btn {
      background: rgba(255, 255, 255, 0.14);
      color: #FFFDF9;
      border: 1px solid rgba(255, 255, 255, 0.24);
      border-radius: 999px;
      padding: 5px 12px;
      font-size: 12.5px;
      cursor: pointer;
    }
    .lb-btn:hover { background: rgba(255, 255, 255, 0.24); }
    .lb-stage {
      position: relative;
      flex: 1;
      width: 100%;
      min-height: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      margin: 10px 0;
    }
    .lb-stage img {
      max-width: 92vw;
      max-height: 76vh;
      object-fit: contain;
      border-radius: 10px;
      box-shadow: 0 18px 48px rgba(0, 0, 0, 0.55);
      transform-origin: center center;
      transition: transform 0.08s linear;
      cursor: grab;
    }
    .lb-stage img.is-dragging { cursor: grabbing; transition: none; }
    .lb-nav {
      position: absolute;
      top: 50%;
      transform: translateY(-50%);
      width: 42px;
      height: 42px;
      border-radius: 50%;
      border: 1px solid rgba(255, 255, 255, 0.28);
      background: rgba(25, 20, 17, 0.65);
      color: #FFFDF9;
      font-size: 20px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .lb-nav:hover { background: rgba(255, 255, 255, 0.22); }
    .lb-nav.is-prev { left: 10px; }
    .lb-nav.is-next { right: 10px; }
    .lb-caption {
      width: 100%;
      max-width: 960px;
      background: rgba(255, 253, 249, 0.1);
      border: 1px solid rgba(255, 255, 255, 0.16);
      border-radius: 12px;
      padding: 10px 14px;
      color: #F7EFE5;
      font-size: 12.5px;
      max-height: 110px;
      overflow-y: auto;
    }
    .lb-cap-title { font-weight: 700; margin-bottom: 3px; }
    .lb-cap-meta { color: #E4C9B8; font-size: 12px; margin-bottom: 3px; }
    .lb-cap-text { color: #E8DFD5; white-space: pre-wrap; word-break: break-word; }
    .photo-card figcaption {
      padding: 8px 10px;
      font-size: 12px;
      color: var(--ink-2);
    }
    .photo-meta { font-weight: 600; color: var(--ink); margin-bottom: 3px; }
    .photo-name { font-family: monospace; font-size: 11.5px; color: var(--ink); margin-bottom: 3px; }
    .empty-book, .empty-hint { color: var(--ink-2); font-size: 13.5px; text-align: center; padding: 20px; }
    .footer {
      text-align: center;
      color: var(--ink-2);
      font-size: 12px;
      margin-top: 32px;
    }
    @media (max-width: 680px) {
      .milestone-card { grid-template-columns: 1fr; }
    }
    @media print {
      body { background: #fff; padding: 0; }
      .cover, .day-card, .milestone-card { box-shadow: none; }
      .lb-overlay { display: none !important; }
    }
  </style>
</head>
<body>
  <main class="book">
    <header class="cover">
      <div class="cover-kicker">朝暮温 · 夕拾温 · 月度回忆册</div>
      <h1>${year} 年 ${monthNum} 月的共同记忆</h1>
      <p class="cover-sub">${escapeHtml(petLabel)} × ${escapeHtml(userLabel)} · 珍藏这段一起走过的日常片段</p>
      <div class="stat-row">
        <span class="stat-pill">有迹可循 <strong>${stats.activeDays}</strong> 天</span>
        <span class="stat-pill">生活手记 <strong>${stats.journalCount}</strong> 篇</span>
        <span class="stat-pill">纪念卡片 <strong>${stats.milestoneCount}</strong> 张</span>
        <span class="stat-pill">相册照片 <strong>${stats.photoCount}</strong> 张</span>
        ${outingSummary ? `<span class="stat-pill">${escapeHtml(outingSummary)}</span>` : ''}
        ${diningSummary ? `<span class="stat-pill">${escapeHtml(diningSummary)}</span>` : ''}
      </div>
    </header>
    ${milestoneHtml}
    <section class="section">
      <h2 class="sec-title">按日时光轴</h2>
      ${daysHtml}
    </section>
    <footer class="footer">
      ${photoNotice}
      <p>由「朝暮温-夕拾温」本地回忆册生成 · 点击任意照片可全屏放大与滚轮缩放，按 Ctrl+P 可另存为 PDF 珍藏</p>
    </footer>
  </main>

  <div id="cw-lb" class="lb-overlay" role="dialog" aria-modal="true" aria-label="大图预览">
    <div class="lb-bar">
      <span id="cw-lb-count"></span>
      <div class="lb-controls">
        <button type="button" class="lb-btn" id="cw-lb-out">缩小 -</button>
        <span id="cw-lb-zoom">100%</span>
        <button type="button" class="lb-btn" id="cw-lb-in">放大 +</button>
        <button type="button" class="lb-btn" id="cw-lb-reset">1:1</button>
        <button type="button" class="lb-btn" id="cw-lb-close">关闭 (Esc)</button>
      </div>
    </div>
    <div class="lb-stage" id="cw-lb-stage">
      <button type="button" class="lb-nav is-prev" id="cw-lb-prev" aria-label="上一张">&#8249;</button>
      <img id="cw-lb-img" src="" alt="" draggable="false" />
      <button type="button" class="lb-nav is-next" id="cw-lb-next" aria-label="下一张">&#8250;</button>
    </div>
    <div class="lb-caption" id="cw-lb-caption">
      <div class="lb-cap-title" id="cw-lb-title"></div>
      <div class="lb-cap-meta" id="cw-lb-meta"></div>
      <div class="lb-cap-text" id="cw-lb-text"></div>
    </div>
  </div>

  <script>
    (function () {
      var imgs = Array.prototype.slice.call(document.querySelectorAll('img.zoomable-img'));
      if (!imgs.length) return;
      var lb = document.getElementById('cw-lb');
      var stage = document.getElementById('cw-lb-stage');
      var lbImg = document.getElementById('cw-lb-img');
      var countEl = document.getElementById('cw-lb-count');
      var zoomEl = document.getElementById('cw-lb-zoom');
      var titleEl = document.getElementById('cw-lb-title');
      var metaEl = document.getElementById('cw-lb-meta');
      var textEl = document.getElementById('cw-lb-text');
      var idx = 0, scale = 1, tx = 0, ty = 0, dragging = false, sx = 0, sy = 0;

      function applyTransform() {
        lbImg.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + scale + ')';
        zoomEl.textContent = Math.round(scale * 100) + '%';
      }
      function resetView() { scale = 1; tx = 0; ty = 0; applyTransform(); }
      function clampScale(s) { return Math.max(0.5, Math.min(4, Math.round(s * 100) / 100)); }

      function show(i) {
        idx = (i + imgs.length) % imgs.length;
        var el = imgs[idx];
        lbImg.src = el.src;
        lbImg.alt = el.alt || '';
        countEl.textContent = (idx + 1) + ' / ' + imgs.length;
        titleEl.textContent = el.getAttribute('data-lb-title') || el.alt || '';
        var m = el.getAttribute('data-lb-meta') || '';
        metaEl.textContent = m;
        metaEl.style.display = m ? 'block' : 'none';
        var c = el.getAttribute('data-lb-cap') || '';
        textEl.textContent = c;
        textEl.style.display = c ? 'block' : 'none';
        resetView();
        lb.classList.add('is-open');
        document.body.style.overflow = 'hidden';
      }
      function close() {
        lb.classList.remove('is-open');
        document.body.style.overflow = '';
      }

      imgs.forEach(function (el, i) {
        el.addEventListener('click', function () { show(i); });
      });
      document.getElementById('cw-lb-close').addEventListener('click', close);
      document.getElementById('cw-lb-prev').addEventListener('click', function (e) { e.stopPropagation(); show(idx - 1); });
      document.getElementById('cw-lb-next').addEventListener('click', function (e) { e.stopPropagation(); show(idx + 1); });
      document.getElementById('cw-lb-in').addEventListener('click', function () { scale = clampScale(scale + 0.35); applyTransform(); });
      document.getElementById('cw-lb-out').addEventListener('click', function () { scale = clampScale(scale - 0.35); if (scale <= 1) { tx = 0; ty = 0; } applyTransform(); });
      document.getElementById('cw-lb-reset').addEventListener('click', resetView);

      stage.addEventListener('click', function (e) { if (e.target === stage) close(); });
      lbImg.addEventListener('dblclick', function (e) {
        e.stopPropagation();
        if (scale > 1.05) { resetView(); } else { scale = 2; tx = 0; ty = 0; applyTransform(); }
      });
      stage.addEventListener('wheel', function (e) {
        if (!lb.classList.contains('is-open')) return;
        e.preventDefault();
        scale = clampScale(scale + (e.deltaY < 0 ? 0.2 : -0.2));
        if (scale <= 1) { tx = 0; ty = 0; }
        applyTransform();
      }, { passive: false });

      lbImg.addEventListener('mousedown', function (e) {
        if (scale <= 1) return;
        e.preventDefault();
        dragging = true;
        sx = e.clientX - tx;
        sy = e.clientY - ty;
        lbImg.classList.add('is-dragging');
      });
      window.addEventListener('mousemove', function (e) {
        if (!dragging) return;
        tx = e.clientX - sx;
        ty = e.clientY - sy;
        applyTransform();
      });
      window.addEventListener('mouseup', function () {
        if (!dragging) return;
        dragging = false;
        lbImg.classList.remove('is-dragging');
      });
      window.addEventListener('keydown', function (e) {
        if (!lb.classList.contains('is-open')) return;
        if (e.key === 'Escape') close();
        else if (e.key === 'ArrowLeft') show(idx - 1);
        else if (e.key === 'ArrowRight') show(idx + 1);
        else if (e.key === '+' || e.key === '=') { scale = clampScale(scale + 0.35); applyTransform(); }
        else if (e.key === '-') { scale = clampScale(scale - 0.35); if (scale <= 1) { tx = 0; ty = 0; } applyTransform(); }
        else if (e.key === '0') resetView();
      });
    })();
  </script>
</body>
</html>`;

  return {
    month,
    format: 'html',
    filename: `zhaomuwen-memories-${month}.html`,
    mime: 'text/html;charset=utf-8',
    content: html,
    ...(deferImages ? { pendingImageIds } : {}),
    stats,
  };
}
