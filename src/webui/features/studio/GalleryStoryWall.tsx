import { useMemo, useState, type ReactNode } from 'react';
import { Camera, Heart, Image as ImageIcon, LayoutGrid, MessageCircle, PenLine, RefreshCw, Search, Star } from 'lucide-react';
import type { StudioGalleryRecord as Photo, StudioImggenOverviewPayload as Overview } from '../../api/types';
import { normalizeGalleryCategory } from '../../components/GalleryPickerModal';
import { PaginationBar } from '../../components/PaginationBar';
import './gallery.css';

const sources = {
  diorama: '📸 3D 盲盒拍立得',
  outing: '🗺️ 漫游旅拍',
  dining: '🍳 小灶美食',
  studio: '🎨 工坊生图',
  neighborhood: '🏠 邻里珍藏',
};
type Source = keyof typeof sources;
const purposes = {
  all: '全部用途', photo: '常规照片', neighborhood: '邻里珍藏', character: '角色参考', outfit: '服装', scene: '场景',
  chibi: 'Q 版贴纸', room_object: '物件贴纸', room_bg: '房间底图',
};
type Purpose = keyof typeof purposes;

function matchesPurpose(photo: Photo, purpose: Purpose) {
  if (purpose === 'all') return true;
  if (purpose === 'character') return Boolean(photo.characters?.length || photo.category === 'chibi');
  if (purpose === 'outfit') return Boolean(photo.outfits?.length);
  if (purpose === 'scene') return Boolean(photo.scene || photo.category === 'room_bg');
  return normalizeGalleryCategory(photo) === purpose;
}

function sourceOf(data: Overview, photo: Photo): Source {
  if (normalizeGalleryCategory(photo) === 'neighborhood' || photo.profileName === '邻里同框拍立得') return 'neighborhood';
  return data.gallerySources?.[photo.id] ?? (photo.profileId === 'room-capture' ? 'diorama' : 'studio');
}

export function SourceBadge({ data, photo }: { data: Overview; photo: Photo }) {
  const source = sourceOf(data, photo);
  return <span className={'cw-story-source is-' + source}>{sources[source]}</span>;
}

function profileId(photo: Photo) {
  return photo.profileId || photo.profileName || 'unknown';
}

export function useGalleryWall(data: Overview | null) {
  const [filters, setFilters] = useState({
    source: 'all' as Source | 'all', purpose: 'all' as Purpose,
    starred: false, notes: false, profile: 'all', query: '',
  });
  const [compact, setCompact] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(24);
  function filter(patch: Partial<typeof filters>) {
    setFilters(prev => ({ ...prev, ...patch }));
    setPage(1);
  }
  const { counts, profiles, filtered, profile, months } = useMemo(() => {
    const counts = new Map<Purpose, number>();
    const buckets = new Map<string, { id: string; label: string; count: number }>();
    const names = new Map(data?.settings.profiles.map(p => [p.id, p.name]));
    const query = filters.query.trim().toLowerCase();
    const candidates = (data?.gallery ?? []).filter(photo => {
      if (filters.starred && !photo.starred) return false;
      if (filters.notes && !photo.ownerNote && !photo.companionNote) return false;
      if (filters.source !== 'all' && data && sourceOf(data, photo) !== filters.source) return false;
      for (const key of Object.keys(purposes) as Purpose[]) {
        if (matchesPurpose(photo, key)) counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      if (!matchesPurpose(photo, filters.purpose)) return false;
      const id = profileId(photo);
      const item = buckets.get(id) ?? { id, label: names.get(id) || photo.profileName || '未知档案', count: 0 };
      item.count++;
      buckets.set(id, item);
      return true;
    });
    const profiles = [...buckets.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'zh-CN'));
    const profile = buckets.has(filters.profile) ? filters.profile : 'all';
    const filtered = candidates.filter(p => {
      if (profile !== 'all' && profileId(p) !== profile) return false;
      return !query || [p.filename, p.date, p.profileName, p.model, p.prompt, p.characters, p.outfits,
        p.scene, p.props, p.ownerNote, p.companionNote, p.companionMood].join(' ').toLowerCase().includes(query);
    }).sort((a, b) => b.createdAt - a.createdAt);
    const months = new Map<string, number>();
    for (const p of filtered) {
      const key = p.date.slice(0, 7);
      months.set(key, (months.get(key) ?? 0) + 1);
    }
    return { counts, profiles, filtered, profile, months };
  }, [data, filters]);
  const current = Math.min(page, Math.max(1, Math.ceil(filtered.length / pageSize)));
  const paged = useMemo(() => filtered.slice((current - 1) * pageSize, current * pageSize), [filtered, current, pageSize]);
  return { filters, filter, counts, profiles, profile, filtered, paged, months, current, setPage,
    compact, setCompact, pageSize, setPageSize };
}

interface WallProps {
  wall: ReturnType<typeof useGalleryWall>;
  data: Overview;
  images: Record<string, string>;
  scanning: boolean;
  scan: () => void;
  open: (photo: Photo) => void;
  star: (photo: Photo) => ReactNode;
  actions: (photo: Photo) => ReactNode;
  neighborhoodEnabled?: boolean;
}

export function GalleryStoryWall({ wall, data, images, scanning, scan, open, star, actions, neighborhoodEnabled = false }: WallProps) {
  const { filters, filter, counts, profiles, profile, compact, setCompact, paged, months } = wall;
  const visiblePurposes = (Object.keys(purposes) as Purpose[]).filter(
    key => key !== 'neighborhood' || neighborhoodEnabled || (counts.get('neighborhood') ?? 0) > 0,
  );
  const visibleSources = (Object.keys(sources) as Source[]).filter(
    key => key !== 'neighborhood' || neighborhoodEnabled || (counts.get('neighborhood') ?? 0) > 0,
  );
  const groups = new Map<string, Photo[]>();
  for (const p of paged) {
    const key = compact ? '' : p.date.slice(0, 7);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(p);
  }
  const chip = (active: boolean, label: ReactNode, click: () => void, key?: string) => (
    <button key={key} type="button" className={'cw-chip' + (active ? ' is-active' : '')}
      aria-pressed={active} onClick={click}>{label}</button>
  );
  return (
    <section className={'cw-story' + (compact ? ' is-compact' : '')} aria-label="时光相册">
      <div className="cw-card cw-story-tools">
        <div className="cw-story-row">
          <h2><Camera size={19} /> 时光相册 <small>{wall.filtered.length} 张</small></h2>
          <div className="cw-chips" role="group" aria-label="相册视图">
            {chip(!compact, <><ImageIcon size={14} /> 拍立得故事墙</>, () => setCompact(false))}
            {chip(compact, <><LayoutGrid size={14} /> 紧凑网格</>, () => setCompact(true))}
          </div>
        </div>
        <div className="cw-chips" role="group" aria-label="来源和批注">
          {chip(filters.source === 'all' && !filters.notes, '全部来源', () => filter({ source: 'all', notes: false }))}
          {visibleSources.map(key =>
            chip(filters.source === key, key === 'diorama' ? '📸 3D 拍立得' : sources[key], () =>
              filter({
                source: filters.source === key ? 'all' : key,
                ...(key === 'neighborhood' && filters.source !== 'neighborhood' ? { purpose: 'all' } : {}),
              }), key))}
          {chip(filters.notes, '💬 有双人批注', () => filter({ notes: !filters.notes }))}
          {chip(filters.starred, <><Star size={13} fill={filters.starred ? 'currentColor' : 'none'} /> 只看收藏</>,
            () => filter({ starred: !filters.starred }))}
        </div>
        <div className="cw-story-filters">
          <select className="cw-input" aria-label="按用途筛选" value={filters.purpose}
            onChange={e => filter({ purpose: e.target.value as Purpose, profile: 'all' })}>
            {visiblePurposes.map(key => (
              <option key={key} value={key}>{purposes[key]}（{counts.get(key) ?? 0}）</option>
            ))}
          </select>
          <select className="cw-input" aria-label="按生图档案筛选" value={profile}
            onChange={e => filter({ profile: e.target.value })}>
            <option value="all">全部档案（{counts.get(filters.purpose) ?? 0}）</option>
            {profiles.map(p => <option key={p.id} value={p.id}>{p.label}（{p.count}）</option>)}
          </select>
          <label><Search size={14} /><input className="cw-input has-icon" type="search" aria-label="搜索照片"
            placeholder="搜批注、提示词、日期、服饰…" value={filters.query} onChange={e => filter({ query: e.target.value })} /></label>
          <button type="button" className="cw-btn is-ghost is-sm" disabled={scanning} onClick={scan}
            title="扫描相册文件夹，补回遗漏的历史图片"><RefreshCw size={13} /> {scanning ? '扫描中…' : '补回旧图'}</button>
        </div>
      </div>
      {!paged.length && <div className="cw-card cw-story-empty">{data.gallery.length
        ? '没有符合条件的照片，试试切换用途或清除筛选。' : '相册还是空的，去试画工坊或小房间拍下第一张回忆吧。'}</div>}
      {[...groups].map(([month, photos]) => (
        <section key={month}>
          {!compact && <h3>{month.replace('-', ' 年 ')} 月 <small>· {months.get(month)} 张回忆</small></h3>}
          <div className="cw-story-grid">
            {photos.map(p => (
              <article className="cw-story-paper" key={p.id}>
                <button type="button" className="cw-story-open" onClick={() => open(p)} title={p.prompt || p.filename}>
                  <span className="cw-story-print">
                    {images[p.id] ? <img src={images[p.id]} alt={p.prompt || p.filename} loading="lazy" /> : <ImageIcon size={28} />}
                    {p.category && p.category !== 'photo' && <small>{purposes[p.category]}</small>}
                  </span>
                  {!compact && <>
                    <span className="cw-story-row"><time>{p.date.slice(5).replace('-', ' / ')}</time><SourceBadge data={data} photo={p} /></span>
                    {p.ownerNote && <span className="cw-story-line"><PenLine size={13} /> {p.ownerNote}</span>}
                    {p.companionNote && <span className="cw-story-line is-reply"><Heart size={13} /> {p.companionNote}</span>}
                  </>}
                  {compact && (p.ownerNote || p.companionNote) && <MessageCircle className="cw-story-mark" size={22} />}
                </button>
                {star(p)}
                {!compact && <details><summary>照片操作</summary>{actions(p)}</details>}
              </article>
            ))}
          </div>
        </section>
      ))}
      <PaginationBar page={wall.current} pageSize={wall.pageSize} totalItems={wall.filtered.length}
        unitLabel="张" pageSizeOptions={[12, 24, 48]} onPageChange={wall.setPage}
        onPageSizeChange={size => { wall.setPageSize(size); wall.setPage(1); }} />
    </section>
  );
}
