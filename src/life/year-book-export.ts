import type { NeighborMemorySummary } from '../neighborhood/shared-types.ts';
import { readGalleryImageDataUrl } from '../studio/imggen-store.ts';
import type { YearBookExport, YearBookExportResult, YearBookMilestoneItem, YearBookOverview } from './bond-types.ts';
import { selectYearJournals, selectYearMilestones, selectYearPhotos } from './year-book.ts';
import { formatNeighborMemoryBrief } from './year-book-invite.ts';
import { yearBookLines } from './year-book-lines.ts';

const escapeHtml = (s: string) => String(s ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');

function renderMilestoneNotesHtml(item: YearBookMilestoneItem, companionLabel: string): string {
  const notes = item.notes?.filter(n => n.text.trim()) ?? [];
  if (!notes.length) {
    return item.text ? `<div class="note-bubble"><p>${escapeHtml(item.text)}</p></div>` : '<p class="muted">这一页留白。</p>';
  }
  return `<div class="note-thread">${notes.map(note => {
    const isCompanion = note.author === 'companion';
    const who = isCompanion ? `${escapeHtml(companionLabel)}的寄语` : '我的寄语';
    const mood = note.mood ? `<span class="mood-tag">${escapeHtml(note.mood)}</span>` : '';
    const dateStamp = note.at ? `<span>${escapeHtml(note.at.slice(0, 10))}</span>` : '';
    return `<div class="note-bubble ${isCompanion ? 'is-companion' : 'is-owner'}">
      <div class="note-meta"><strong>${who}</strong>${mood}${dateStamp}</div>
      <p>${escapeHtml(note.text)}</p>
    </div>`;
  }).join('')}</div>`;
}

export function exportYearBook(
  dir: string,
  book: YearBookOverview,
  options: YearBookExport,
  extra?: { neighborhoodSummaries?: NeighborMemorySummary[]; petName?: string },
): YearBookExportResult {
  const { format, theme = 'cream' } = options;
  if (!['html', 'markdown'].includes(format) || !['cream', 'starry'].includes(theme)) throw new Error('不支持的年鉴格式或主题');
  const { key, title, from, to, outing, dining } = book;
  const companionLabel = (extra?.petName ?? options.petName ?? '').trim() || '她';
  const { numbers, weather, outing: outingLines, dining: diningLines } = yearBookLines(book);
  const photoIndex = new Map(book.photos.map(p => [p.id, p]));
  const photos = selectYearPhotos(book, options.selectedPhotoIds ?? book.selectedPhotoIds).map(id => photoIndex.get(id)!);

  const milestoneIndex = new Map(book.allMilestones.map(m => [m.id, m]));
  const selectedMilestones = options.selectedMilestoneIds !== undefined
    ? selectYearMilestones(book, options.selectedMilestoneIds).map(id => milestoneIndex.get(id)!).filter(Boolean)
    : book.highlights.milestones;

  const journalIndex = new Map(book.allJournals.map(j => [j.ts, j]));
  const selectedJournals = options.selectedJournalTs !== undefined
    ? selectYearJournals(book, options.selectedJournalTs).map(ts => journalIndex.get(ts)!).filter(Boolean)
    : book.highlights.journals;

  const includeNeighborhood = options.includeNeighborhood === true;
  const neighborSummaries = includeNeighborhood ? (extra?.neighborhoodSummaries ?? []).filter(
    s => s.activeDays > 0 || s.sharedMeals > 0 || s.sharedTrips > 0 || s.sentLetters + s.receivedLetters > 0
      || s.verifiedGroupPhotos > 0 || s.fridgeTransfers > 0,
  ) : [];

  const dates = from + ' — ' + to;
  const letters = [
    { who: 'owner', title: '我的寄语', mood: '', text: book.ownerNote || '留白，等我落笔。' },
    { who: 'companion', title: `${companionLabel}的回信`, mood: book.companionMood || '', text: book.companionNote || '等一封亲笔回信。' },
  ];
  const filename = 'zhaomuwen-yearbook-' + key;

  if (format === 'markdown') {
    const md = (s: string) => escapeHtml(s).replace(/([\\*_\x60[\]#])/g, '\\$1').replace(/\r?\n/g, '  \n');
    const milestoneBlocks = selectedMilestones.map(m => {
      const detail = m.notes?.length
        ? m.notes.map(n => `> **${n.author === 'companion' ? md(companionLabel) : '我'}${n.mood ? `（${md(n.mood)}）` : ''}**：${md(n.text)}`).join('\n\n')
        : md(m.text);
      return `### ${m.date} · ${md(m.title)}\n\n${detail}`;
    });
    const journalBlocks = selectedJournals.map(j => `### ${j.date}${j.kind ? ' · ' + md(j.kind) : ''}\n\n${md(j.text)}`);
    const letterBlocks = letters.map(item => `### ${md(item.title + (item.mood ? ' · ' + item.mood : ''))}\n\n${md(item.text)}`);
    const neighborLines = formatNeighborMemoryBrief(neighborSummaries);
    const content = [
      '# ' + md(title),
      '> 朝暮温 · 夕拾温　' + dates,
      '## 时光总览',
      numbers.map(([label, count]) => '- ' + label + '　' + count).join('\n'),
      weather,
      '## 城中漫游',
      ...outingLines.map(md),
      '## 朝暮小灶',
      ...diningLines.map(md),
      '## 珍藏的纪念',
      ...(milestoneBlocks.length ? milestoneBlocks : ['这一页留白。']),
      '## 手记拾光',
      ...(journalBlocks.length ? journalBlocks : ['这一页留白。']),
      '## 精选相册',
      photos.length ? photos.map(p => '- ' + p.date + '　' + md(p.filename)).join('\n') : '这一页留白。',
      ...(neighborLines.length ? ['## 朝暮邻里 · 同期共同回忆', neighborLines.map(line => '- ' + md(line)).join('\n')] : []),
      '## 给明年的我们',
      ...letterBlocks,
      '',
    ].join('\n\n');
    return { key, format, filename: filename + '.md', mime: 'text/markdown;charset=utf-8', content };
  }

  const pendingImageIds: string[] = [];
  const wall = photos.map((p, idx) => {
    let src = '';
    if (options.includeImages !== false) {
      if (options.deferImages) {
        pendingImageIds.push(p.id);
        src = '__CW_BOOK_IMG_' + p.id + '__';
      } else {
        const image = readGalleryImageDataUrl(dir, p.id);
        if (image.ok) src = image.dataUrl;
      }
    }
    const label = escapeHtml(p.scene || p.filename);
    const star = p.starred ? '<span class="photo-star" title="收藏精选">★</span>' : '';
    return `<figure class="polaroid">${src
      ? `<button type="button" class="photo-btn" data-idx="${idx}" data-date="${escapeHtml(p.date)}" data-label="${label}">${star}<img src="${escapeHtml(src)}" alt="${label}"></button>`
      : ''}<figcaption><span class="photo-date">${escapeHtml(p.date)}</span><span class="photo-cap">${label}</span></figcaption></figure>`;
  }).join('');

  const topPlacesHtml = outing.topPlaces.length
    ? `<ol class="rank-list">${outing.topPlaces.map((r, i) => `<li><span class="rank-no">${i + 1}</span><span class="rank-name">${escapeHtml(r.name)}</span><b>${r.count} 次</b></li>`).join('')}</ol>`
    : '<p class="muted">这一段时光还未记录漫游足迹。</p>';
  const topDishesHtml = dining.topDishes.length
    ? `<ol class="rank-list">${dining.topDishes.map((r, i) => `<li><span class="rank-no">${i + 1}</span><span class="rank-name">${escapeHtml(r.name)}</span><b>${r.count} 次</b></li>`).join('')}</ol>`
    : '<p class="muted">这一段时光还未开灶记菜。</p>';
  const topRatedHtml = dining.topRated.length
    ? `<div class="chip-row">${dining.topRated.map(r => `<span class="badge-pill">${escapeHtml(r.name)} ★${r.rating.toFixed(1)}</span>`).join('')}</div>`
    : '';

  const milestonesHtml = selectedMilestones.length
    ? `<div class="card-stack">${selectedMilestones.map(m => `<article class="story-card">
        <header class="story-head"><span class="date-tag">${escapeHtml(m.date)}</span><h3>${escapeHtml(m.title)}</h3></header>
        ${renderMilestoneNotesHtml(m, companionLabel)}
      </article>`).join('')}</div>`
    : '<div class="empty-box">这一页留白，期待装进你们的下一段珍藏。</div>';

  const neighborNameCounts = new Map<string, number>();
  for (const s of neighborSummaries) neighborNameCounts.set(s.displayName, (neighborNameCounts.get(s.displayName) ?? 0) + 1);
  const neighborChapterHtml = neighborSummaries.length
    ? `<section class="chapter">
    <h2 class="chapter-title">朝暮邻里 · 同期共同回忆</h2>
    <div class="card-stack">${neighborSummaries.map(s => {
      const displayName = (neighborNameCounts.get(s.displayName) ?? 0) > 1
        ? `${s.displayName}#${s.peerId.slice(0, 6)}`
        : s.displayName;
      const pills = [
        s.activeDays > 0 ? `共同活跃 ${s.activeDays} 天` : '',
        s.sharedMeals > 0 ? `一起聚餐 ${s.sharedMeals} 顿` : '',
        s.sharedTrips > 0 ? `共同漫游 ${s.sharedTrips} 次${s.commonSpots > 0 ? `（${s.commonSpots} 处角落）` : ''}` : '',
        s.sentLetters + s.receivedLetters > 0 ? `红邮筒往来 ${s.sentLetters + s.receivedLetters} 封` : '',
        s.fridgeTransfers > 0 ? `共享格互赠 ${s.fridgeTransfers} 次` : '',
        s.verifiedGroupPhotos > 0 ? `留存合影 ${s.verifiedGroupPhotos} 张` : '',
      ].filter(Boolean);
      const hlHtml = s.highlights.length
        ? `<ol class="rank-list" style="margin-top:12px">${s.highlights.slice(0, 6).map((h, i) =>
          `<li><span class="rank-no">${i + 1}</span><span class="rank-name">${escapeHtml(h.title)}${h.subtitle ? ` · ${escapeHtml(h.subtitle)}` : ''}</span><b>${escapeHtml(h.date)}</b></li>`,
        ).join('')}</ol>`
        : '';
      return `<article class="story-card">
        <header class="story-head"><h3>${escapeHtml(displayName)}${s.unbound ? '（已解绑）' : ''}</h3><span class="date-tag">共同活跃 ${s.activeDays} 天</span></header>
        <div class="kpi-strip">${pills.map(p => `<span class="badge-pill">${escapeHtml(p)}</span>`).join('')}</div>
        ${hlHtml}
      </article>`;
    }).join('')}</div>
  </section>`
    : '';

  const journalsHtml = selectedJournals.length
    ? `<div class="journal-grid">${selectedJournals.map(j => `<article class="journal-card">
        <header class="story-head"><span class="date-tag">${escapeHtml(j.date)}</span>${j.kind ? `<span class="kind-tag">${escapeHtml(j.kind)}</span>` : ''}</header>
        <p class="story-body">${escapeHtml(j.text)}</p>
      </article>`).join('')}</div>`
    : '<div class="empty-box">这一页留白。</div>';

  const content = `<!doctype html>
<html lang="zh-CN" data-theme="${theme}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
:root{
  --bg:#F6EFE3;--bg-glow:#EFE1CA;--paper:#FFFDF8;--paper-soft:#F9F3E7;
  --ink:#3B2C24;--ink-2:#766154;--accent:#B45A3E;--accent-soft:#F7E5DA;
  --sage:#5C826E;--sage-soft:#EAF2EC;--rule:#E6D8C4;--shadow:0 14px 34px rgba(74,47,26,.08);
  --bubble-owner:#FAF3E8;--bubble-companion:#FDF3EE;
}
[data-theme=starry]{
  --bg:#0E1529;--bg-glow:#1E2A4A;--paper:#18233E;--paper-soft:#1F2D4E;
  --ink:#F4EFE8;--ink-2:#AAB4CE;--accent:#F0C987;--accent-soft:rgba(240,201,135,.15);
  --sage:#89C7B5;--sage-soft:rgba(137,199,181,.14);--rule:#324269;--shadow:0 18px 42px rgba(4,8,20,.42);
  --bubble-owner:#202F52;--bubble-companion:#262C4F;
}
*{box-sizing:border-box}
body{
  margin:0;color:var(--ink);
  font-family:"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Serif SC",serif;
  font-size:15px;line-height:1.82;overflow-wrap:anywhere;
  background:radial-gradient(ellipse at top,var(--bg-glow) 0%,transparent 60%),var(--bg);
}
[data-theme=starry] body{
  background:
    radial-gradient(ellipse 80% 50% at 50% -8%,rgba(104,134,212,.38),transparent 62%),
    radial-gradient(ellipse 55% 40% at 85% 22%,rgba(148,108,194,.18),transparent 60%),
    radial-gradient(ellipse 50% 45% at 15% 70%,rgba(74,126,188,.16),transparent 62%),
    radial-gradient(1.3px 1.3px at 11% 14%,rgba(255,235,190,.85),transparent 100%),
    radial-gradient(1.1px 1.1px at 27% 8%,rgba(255,244,214,.7),transparent 100%),
    radial-gradient(1.6px 1.6px at 44% 19%,rgba(255,232,184,.78),transparent 100%),
    radial-gradient(1px 1px at 63% 11%,rgba(205,222,255,.72),transparent 100%),
    radial-gradient(1.5px 1.5px at 78% 16%,rgba(255,236,196,.82),transparent 100%),
    radial-gradient(1.1px 1.1px at 91% 24%,rgba(210,224,255,.68),transparent 100%),
    radial-gradient(1.2px 1.2px at 18% 43%,rgba(255,240,204,.55),transparent 100%),
    radial-gradient(1.4px 1.4px at 84% 52%,rgba(255,234,192,.62),transparent 100%),
    radial-gradient(1px 1px at 34% 76%,rgba(208,224,255,.5),transparent 100%),
    radial-gradient(1.3px 1.3px at 71% 83%,rgba(255,238,200,.58),transparent 100%),
    var(--bg);
}
.book{max-width:980px;margin:0 auto;padding:42px 24px 72px}
.cover{
  position:relative;overflow:hidden;text-align:center;
  background:linear-gradient(155deg,var(--paper) 0%,var(--paper-soft) 100%);
  border:1px solid var(--rule);border-radius:24px;padding:52px 36px 42px;
  box-shadow:var(--shadow);margin-bottom:34px;
}
.cover::before{
  content:"";position:absolute;inset:12px;border:1px dashed var(--rule);
  border-radius:16px;pointer-events:none;
}
.cover-kicker{
  display:inline-flex;align-items:center;gap:10px;padding:4px 16px;border-radius:999px;
  background:var(--accent-soft);color:var(--accent);font-size:12px;letter-spacing:.22em;font-weight:600;
}
.cover h1{
  font-family:"Noto Serif SC","Songti SC","PingFang SC",serif;
  font-size:clamp(28px,4.4vw,46px);line-height:1.3;margin:18px 0 12px;letter-spacing:.06em;
}
.cover-dates{color:var(--ink-2);font-size:14px;letter-spacing:.12em}
.cover-weather{
  display:inline-block;margin-top:18px;padding:6px 16px;border-radius:999px;
  background:var(--paper);border:1px solid var(--rule);color:var(--ink-2);font-size:12.5px;
}
.chapter{margin-bottom:38px}
.chapter-title{
  display:flex;align-items:center;gap:12px;margin:0 0 18px;
  font-size:19px;font-weight:700;letter-spacing:.06em;color:var(--ink);
}
.chapter-title::before{content:"✦";color:var(--accent);font-size:15px}
.chapter-title::after{content:"";flex:1;height:1px;background:linear-gradient(90deg,var(--rule),transparent)}
.stats-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.stat-card{
  background:var(--paper);border:1px solid var(--rule);border-radius:16px;padding:16px 12px;
  text-align:center;font-size:12.5px;color:var(--ink-2);box-shadow:0 4px 14px rgba(0,0,0,.03);
  break-inside:avoid;
}
.stat-card b{display:block;font-size:28px;line-height:1.25;color:var(--accent);margin-bottom:4px;font-variant-numeric:tabular-nums}
.two-col{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(360px,100%),1fr));gap:18px}
.panel-card{
  background:var(--paper);border:1px solid var(--rule);border-radius:18px;padding:22px 24px;
  box-shadow:var(--shadow);break-inside:avoid;
}
.panel-card h3{margin:0 0 12px;font-size:16px;color:var(--accent);display:flex;align-items:center;justify-content:space-between;gap:8px}
.kpi-strip{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px}
.badge-pill{
  display:inline-flex;align-items:center;gap:4px;padding:3px 11px;border-radius:999px;
  background:var(--paper-soft);border:1px solid var(--rule);font-size:12.5px;color:var(--ink-2);
}
.badge-pill.is-accent{background:var(--accent-soft);border-color:transparent;color:var(--accent);font-weight:600}
.rank-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.rank-list li{
  display:flex;align-items:center;gap:10px;padding:8px 12px;border-radius:12px;
  background:var(--paper-soft);font-size:13.5px;
}
.rank-no{
  width:22px;height:22px;border-radius:50%;display:grid;place-items:center;flex-shrink:0;
  background:var(--accent-soft);color:var(--accent);font-size:12px;font-weight:700;
}
.rank-name{flex:1;min-width:0}
.rank-list b{color:var(--accent);font-variant-numeric:tabular-nums;white-space:nowrap}
.chip-row{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.card-stack{display:flex;flex-direction:column;gap:16px}
.story-card,.journal-card{
  background:var(--paper);border:1px solid var(--rule);border-radius:18px;padding:20px 22px;
  box-shadow:0 6px 20px rgba(0,0,0,.04);break-inside:avoid;
}
.journal-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(380px,100%),1fr));gap:16px}
.story-head{display:flex;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px}
.story-head h3{margin:0;font-size:16.5px;color:var(--ink)}
.date-tag{
  font-size:12px;font-weight:600;padding:2px 10px;border-radius:999px;
  background:var(--accent-soft);color:var(--accent);font-variant-numeric:tabular-nums;
}
.kind-tag{font-size:12px;padding:2px 9px;border-radius:999px;background:var(--sage-soft);color:var(--sage)}
.story-body{margin:0;white-space:pre-wrap;color:var(--ink)}
.note-thread{display:flex;flex-direction:column;gap:10px}
.note-bubble{
  padding:12px 15px;border-radius:14px;border:1px solid var(--rule);background:var(--bubble-owner);
}
.note-bubble.is-companion{background:var(--bubble-companion);border-color:color-mix(in srgb,var(--accent) 28%,var(--rule))}
.note-meta{display:flex;align-items:center;flex-wrap:wrap;gap:8px;font-size:12px;color:var(--ink-2);margin-bottom:5px}
.note-meta strong{color:var(--accent)}
.mood-tag{padding:1px 8px;border-radius:999px;background:var(--accent-soft);color:var(--accent)}
.note-bubble p{margin:0;white-space:pre-wrap}
.wall{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:18px}
.polaroid{
  margin:0;padding:10px 10px 14px;background:var(--paper);border:1px solid var(--rule);
  border-radius:8px;box-shadow:var(--shadow);transition:transform .2s ease;break-inside:avoid;
}
.polaroid:hover{transform:translateY(-3px)}
.photo-btn{
  position:relative;display:block;width:100%;padding:0;border:0;background:var(--paper-soft);
  border-radius:4px;overflow:hidden;cursor:zoom-in;
}
.photo-btn img{display:block;width:100%;aspect-ratio:4/5;object-fit:cover}
.photo-star{
  position:absolute;top:8px;right:8px;width:24px;height:24px;border-radius:50%;
  display:grid;place-items:center;background:rgba(20,16,12,.58);color:#FFD97D;font-size:13px;
}
.polaroid figcaption{display:flex;flex-direction:column;gap:2px;padding:9px 4px 0;font-size:12.5px}
.photo-date{color:var(--accent);font-weight:600;font-variant-numeric:tabular-nums}
.photo-cap{color:var(--ink-2)}
.letter-sheet{
  position:relative;background:var(--paper);border:1px solid var(--rule);border-radius:18px;
  padding:26px 28px;box-shadow:var(--shadow);border-top:4px solid var(--accent);break-inside:avoid;
}
.letter-sheet.is-companion{border-top-color:var(--sage)}
.letter-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px;padding-bottom:10px;border-bottom:1px dashed var(--rule)}
.letter-head h3{margin:0;font-size:17px;color:var(--accent)}
.letter-sheet.is-companion .letter-head h3{color:var(--sage)}
.letter-body{margin:0;white-space:pre-wrap;font-size:15.5px;line-height:1.95}
.empty-box,.muted{color:var(--ink-2);font-size:13.5px}
.empty-box{padding:24px;text-align:center;border:1px dashed var(--rule);border-radius:16px;background:var(--paper-soft)}
footer{text-align:center;margin-top:42px;color:var(--ink-2);font-size:12.5px;letter-spacing:.14em}
dialog{padding:0;border:0;background:transparent;max-width:100vw;max-height:100vh;width:100vw;height:100vh}
dialog::backdrop{background:rgba(8,10,20,.9)}
.lb-shell{display:flex;flex-direction:column;align-items:center;justify-content:center;width:100%;height:100%;padding:20px;gap:14px}
.lb-bar{display:flex;align-items:center;justify-content:space-between;width:min(960px,96vw);color:#fff;font-size:13px;gap:12px}
.lb-actions{display:flex;gap:8px}
.lb-btn{
  border:1px solid rgba(255,255,255,.28);background:rgba(255,255,255,.12);color:#fff;
  border-radius:999px;padding:6px 14px;font-size:13px;cursor:pointer;
}
.lb-btn:hover{background:rgba(255,255,255,.24)}
.lb-stage{flex:1;display:flex;align-items:center;justify-content:center;overflow:hidden;width:100%}
.lb-stage img{max-width:92vw;max-height:80vh;border-radius:8px;transition:transform .16s ease;cursor:zoom-out}
@media(max-width:600px){
  .book{padding:22px 14px 48px}.cover{padding:34px 18px 28px}
  .wall{grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
}
@page{margin:14mm}
@media print{
  :root,[data-theme=starry]{--bg:#fff;--bg-glow:#fff;--paper:#fff;--paper-soft:#faf7f2;--ink:#231b18;--ink-2:#5c4e46;--accent:#8a4326;--rule:#d8cdc0;--shadow:none;--bubble-owner:#faf6ef;--bubble-companion:#fbf3ee}
  body,[data-theme=starry] body{background:#fff;font-size:10.5pt}
  .book{padding:0}.cover,.panel-card,.story-card,.journal-card,.polaroid,.letter-sheet{box-shadow:none}
  .wall{grid-template-columns:repeat(3,minmax(0,1fr))}.polaroid img{object-fit:contain}
  dialog,footer{display:none!important}
}
</style>
</head>
<body>
<main class="book">
  <header class="cover">
    <div class="cover-kicker">✦ 朝暮温 · 夕拾温 · 时光年鉴 ✦</div>
    <h1>${escapeHtml(title)}</h1>
    <div class="cover-dates">${escapeHtml(dates)}</div>
    <div class="cover-weather">${escapeHtml(weather)}</div>
  </header>

  <section class="chapter">
    <h2 class="chapter-title">时光总览</h2>
    <div class="stats-grid">${numbers.map(([name, count]) => `<div class="stat-card"><b>${count}</b>${escapeHtml(name)}</div>`).join('')}</div>
  </section>

  <section class="chapter">
    <h2 class="chapter-title">脚步与烟火</h2>
    <div class="two-col">
      <article class="panel-card">
        <h3><span>城中漫游年度榜</span><span class="badge-pill is-accent">${outing.total} 趟</span></h3>
        <div class="kpi-strip">
          <span class="badge-pill">双人同游 ${outing.together} 趟</span>
          <span class="badge-pill">独自散步 ${outing.solo} 趟</span>
          <span class="badge-pill">收藏拾物 ${outing.keepsakeCount} 件</span>
          <span class="badge-pill">旅拍 ${outing.photoCount} 张</span>
        </div>
        ${topPlacesHtml}
      </article>
      <article class="panel-card">
        <h3><span>朝暮小灶年度榜</span><span class="badge-pill is-accent">${dining.total} 顿</span></h3>
        <div class="kpi-strip">
          <span class="badge-pill">双人共餐 ${dining.together} 顿</span>
          <span class="badge-pill">一起下厨 ${dining.cooked} 顿</span>
          <span class="badge-pill">解锁彩蛋 ${dining.secretCount} 个</span>
          <span class="badge-pill is-accent">风味契合 ${dining.tasteMatch === null ? '待探索' : dining.tasteMatch + '%'}</span>
        </div>
        <p style="margin:0 0 12px;font-size:13px;color:var(--ink-2)">灵魂风味：${escapeHtml(dining.soulFlavor)}</p>
        ${topDishesHtml}
        ${topRatedHtml}
      </article>
    </div>
  </section>

  <section class="chapter">
    <h2 class="chapter-title">珍藏的纪念</h2>
    ${milestonesHtml}
  </section>

  <section class="chapter">
    <h2 class="chapter-title">手记拾光</h2>
    ${journalsHtml}
  </section>

  <section class="chapter">
    <h2 class="chapter-title">精选相册</h2>
    ${wall ? `<div class="wall">${wall}</div>` : '<div class="empty-box">这一页留白。</div>'}
  </section>

  ${neighborChapterHtml}

  <section class="chapter">
    <h2 class="chapter-title">给明年的我们</h2>
    <div class="two-col">
      ${letters.map(item => `<article class="letter-sheet${item.who === 'companion' ? ' is-companion' : ''}">
        <header class="letter-head">
          <h3>${escapeHtml(item.title)}</h3>
          ${item.mood ? `<span class="mood-tag">${escapeHtml(item.mood)}</span>` : ''}
        </header>
        <p class="letter-body">${escapeHtml(item.text)}</p>
      </article>`).join('')}
    </div>
  </section>

  <footer>✦ 点击相片可放大、滚轮缩放与左右翻看 · 浏览器打印可另存精装 PDF ✦</footer>
</main>
<dialog aria-label="精选照片">
  <div class="lb-shell">
    <div class="lb-bar">
      <span id="lb-caption"></span>
      <div class="lb-actions">
        <button type="button" class="lb-btn" id="lb-prev">上一张</button>
        <button type="button" class="lb-btn" id="lb-next">下一张</button>
        <button type="button" class="lb-btn" id="lb-close">关闭 (Esc)</button>
      </div>
    </div>
    <div class="lb-stage"><img id="lb-img" alt=""></div>
  </div>
</dialog>
<script>
const box=document.querySelector('dialog'),large=document.getElementById('lb-img'),cap=document.getElementById('lb-caption');
const btns=[...document.querySelectorAll('.photo-btn')].filter(b=>{const img=b.querySelector('img');if(!img||!img.getAttribute('src')){b.hidden=true;return false}return true});
let cur=0,zoom=1;
function show(i){if(!btns.length)return;cur=(i+btns.length)%btns.length;zoom=1;const b=btns[cur],img=b.querySelector('img');large.src=img.src;large.alt=img.alt;large.style.transform='scale(1)';cap.textContent=(b.dataset.date||'')+' · '+(b.dataset.label||'')+'（'+(cur+1)+'/'+btns.length+'）'}
btns.forEach((b,i)=>{b.onclick=()=>{show(i);box.showModal()}});
document.getElementById('lb-prev').onclick=e=>{e.stopPropagation();show(cur-1)};
document.getElementById('lb-next').onclick=e=>{e.stopPropagation();show(cur+1)};
document.getElementById('lb-close').onclick=()=>box.close();
large.onclick=e=>{e.stopPropagation();box.close()};
large.addEventListener('wheel',e=>{e.preventDefault();zoom=Math.max(.7,Math.min(3.2,zoom+(e.deltaY<0?.16:-.16)));large.style.transform='scale('+zoom.toFixed(2)+')'},{passive:false});
box.addEventListener('click',e=>{if(e.target===box||e.target.classList.contains('lb-stage'))box.close()});
window.addEventListener('keydown',e=>{if(!box.open)return;if(e.key==='ArrowLeft')show(cur-1);if(e.key==='ArrowRight')show(cur+1)});
</script>
</body>
</html>`;
  return {
    key, format, filename: filename + '.html', mime: 'text/html;charset=utf-8', content,
    ...(options.deferImages && options.includeImages !== false ? { pendingImageIds } : {}),
  };
}
