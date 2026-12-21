import { useRef, useState } from 'react';
import { MapPin, Zap } from 'lucide-react';
import { OUTING_THEME_LABELS } from '../../../outing/types.ts';
import { toErrorMessage } from '../../api/client.ts';
import type { OutingNearbySearchInput, OutingNearbySearchResult } from '../../api/types.ts';
import { mergeNearby, radarPosition } from './presentation.ts';
import { NearbyPhotos, PhotoLimit } from './NearbyPhotos.tsx';
import { StreetMap, type MapCenter } from './StreetMap.tsx';
import type { OutingProps } from './OutingView.tsx';

function distance(meters: number) {
  return meters < 1000 ? meters + ' m' : Number((meters / 1000).toFixed(2)) + ' km';
}

type NearbyProps = OutingProps & { open: (id: string) => void };

function NearbyResults(props: NearbyProps & { result: OutingNearbySearchResult; searchArea: (center: MapCenter) => void }) {
  const { result, ctx, data, busy, run, open, searchArea } = props;
  const [selectedId, setSelectedId] = useState('');
  const info = useRef<HTMLElement>(null);
  const { candidates, anchor } = result;
  const index = Math.max(0, candidates.findIndex((p) => p.id === selectedId));
  const selected = candidates[index];
  const geo = selected.geoMeta;
  const providerId = geo.providerId || geo.osmId;
  const saved = data.places.find((p) => providerId && (p.geoMeta?.providerId || p.geoMeta?.osmId) === providerId)
    ?? data.places.find((p) => p.name.toLowerCase() === selected.name.toLowerCase());
  const wished = saved?.wished || data.wishes.some((wish) => !wish.done && wish.placeName === selected.name);
  const farthest = Math.max(...candidates.map((p) => p.geoMeta.distanceM));
  const unit = farthest <= 500 ? 50 : farthest <= 1500 ? 100 : 500;
  const radius = Math.max(unit * 3, Math.ceil(farthest / unit) * unit);
  const rings = radius === 3000 ? [500, 1500, radius] : [Math.round(radius / 3), Math.round(radius * 2 / 3), radius];
  const points = anchor ? candidates.map((p, i) => ({ ...radarPosition(anchor, p.geoMeta, radius), i })) : [];
  const active = points[index];
  function focus(i: number) {
    setSelectedId(candidates[i].id);
    info.current?.focus({ preventScroll: true });
    info.current?.scrollIntoView({ block: 'nearest' });
  }
  const radar = anchor && (
    <svg className="cw-outing-radar" viewBox="-168 -168 336 336" role="group" aria-label={'周边方位图 · ' + anchor.label}>
      <path d="M-140 0H140 M0 -140V140" stroke="var(--cw-border-strong)" strokeDasharray="3 4" />
      {rings.map((m) => {
        const r = 132 * m / radius;
        return (
          <g key={m}>
            <circle r={r} fill="none" stroke="var(--cw-accent)" strokeOpacity=".35" />
            <text x={-r * .71} y={-r * .71}>{distance(m)}</text>
          </g>
        );
      })}
      <text y="-151">北</text><text y="153">南</text><text x="-153">西</text><text x="153">东</text>
      <path d="M0 -132V-140" stroke="var(--cw-rose)" strokeWidth="2" />
      <line x2={active.x} y2={active.y} stroke="var(--cw-sage)" strokeDasharray="4 3" />
      <circle r="9" fill="var(--cw-amber-soft)" stroke="var(--cw-amber)" />
      <path d="M0 -7L5 5L0 3L-5 5Z" fill="var(--cw-accent)"><title>{anchor.label}</title></path>
      {points.map(({ x, y, i }) => (
        <g key={candidates[i].id} className="cw-outing-pin" transform={`translate(${x} ${y})`}
          role="button" tabIndex={0} aria-pressed={i === index} aria-label={candidates[i].name}
          onClick={() => focus(i)} onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); focus(i); }
          }}>
          <title>{candidates[i].name} · {distance(candidates[i].geoMeta.distanceM)}</title>
          <circle r="12" fill="transparent" />
          <circle r="6" fill="var(--cw-sage)" stroke="var(--cw-surface)" strokeWidth="2" />
        </g>
      ))}
      <g pointerEvents="none" transform={`translate(${active.x} ${active.y})`}>
        <circle r="16" fill="var(--cw-rose)" opacity=".2" />
        <circle r="9" fill="var(--cw-rose)" stroke="var(--cw-surface)" strokeWidth="2" />
      </g>
    </svg>
  );
  return (
    <>
      <div className="cw-outing-atlas">
        {anchor && data.nearbyAmapConfigured
          ? <StreetMap ctx={ctx} result={result} index={index} focus={focus} searchArea={searchArea} busy={busy}>{radar}</StreetMap>
          : radar}
        <article className="cw-stack-sm cw-outing-location" ref={info} tabIndex={-1} aria-live="polite">
          <div className="cw-chips"><MapPin size={15} />{anchor?.label || '附近'} · {distance(geo.distanceM)}</div>
          <strong className="cw-outing-title">{selected.name}</strong>
          <div className="cw-chips"><span className="cw-pill">{selected.customThemeLabel || OUTING_THEME_LABELS[selected.theme]}</span>{selected.tags[0]}</div>
          <div>{geo.address || '街道地址未标注'}</div>
          {geo.businessHours && <div>营业时间 · {geo.businessHours}</div>}
          <NearbyPhotos {...props} key={selected.id} place={selected} />
          <div className="cw-chips">
            <button className="cw-btn is-sm" disabled={busy || wished} onClick={() =>
              run('outing_wish_add', { placeName: selected.name, note: geo.address }, '已把这处风景记进想去清单。')}>
              {wished ? '已加入想去清单' : '♡ 加入想去清单'}
            </button>
            <button className="cw-btn is-sm" disabled={busy || !!saved}
              onClick={() => run('outing_nearby_collect', { id: selected.id, goNow: false }, '已收录进地点册。')}>{saved ? '已收录' : '收录进地点册'}</button>
            <button className="cw-btn is-sm is-primary" disabled={busy || !!data.session} onClick={async () => {
              const place = saved ?? (await run('outing_nearby_collect', { id: selected.id, goNow: false }))?.place;
              if (place) open(place.id);
            }}>{saved ? '去出发' : '收录并去出发'}</button>
          </div>
        </article>
      </div>
      <div className="cw-outing-grid is-small">
        {candidates.map((p, i) => (
          <button className="cw-outing-result" key={p.id} aria-pressed={index === i} onClick={() => focus(i)}>
            <span>{p.name}</span><small>{distance(p.geoMeta.distanceM)}</small>
          </button>
        ))}
      </div>
    </>
  );
}

const categories = {
  all: '全部', cozy: '咖啡甜品', culture: '书店艺文', nature: '公园自然', street: '美食街巷', joy: '影院游乐',
};

type Sort = NonNullable<OutingNearbySearchInput['sort']>;
const sorts = { weight: '综合热门', distance: '距离最近' };
const suggestedSort = (km: number): Sort => km > 3 ? 'weight' : 'distance';

export function Nearby(props: NearbyProps) {
  const { ctx, data, busy, builtins } = props;
  const [expanded, setExpanded] = useState(false);
  const [area, setArea] = useState('');
  const [category, setCategory] = useState<keyof typeof categories>('all');
  const [query, setQuery] = useState('');
  const [radiusKm, setRadiusKm] = useState<number>();
  const [order, setOrder] = useState<Sort>();
  const configured = data.nearbyRadiusKm ?? 3;
  const sort = order ?? suggestedSort(radiusKm ?? configured);
  const [searching, setSearching] = useState(false);
  const [result, setResult] = useState<OutingNearbySearchResult>();
  const [region, setRegion] = useState<MapCenter>();
  const submitted = useRef<OutingNearbySearchInput>({});
  const [error, setError] = useState('');

  async function search(options: OutingNearbySearchInput, previous?: OutingNearbySearchResult) {
    if (searching || busy) return;
    setSearching(true);
    const regional = options.latitude !== undefined;
    if (!previous && !regional) setResult(undefined);
    setError('');
    try {
      const next = await ctx.invoke('outing_nearby_search', [{ ...options, page: previous ? previous.page + 1 : 1 }]);
      if (!previous) {
        if (regional && !next.ok) return setError(next.message);
        submitted.current = options;
        if (regional && next.anchor) {
          const { latitude, longitude } = next.anchor;
          setRegion({ latitude, longitude });
          setArea('');
        } else setRegion(undefined);
        setResult(next);
      } else if (!next.ok && !next.provider) setError(next.message);
      else setResult({
        ...next, ok: true, anchor: previous.anchor, message: previous.message,
        candidates: mergeNearby(previous.candidates, next.candidates),
      });
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSearching(false);
    }
  }

  function find(km: number | undefined, by: Sort) {
    void search({ area, ...region, category, query, radiusKm: km, sort: by });
  }

  return (
    <section className="cw-stack-sm">
      <div className="cw-chips">
        <button className={`cw-btn is-sm${expanded ? ' is-primary' : ''}`} aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}><MapPin size={15} />附近实景</button>
        {expanded && !builtins?.outingNearby && <span>想看看真实街区？请到「配置 → 内置漫游与外出」开启附近真实地点探索。</span>}
      </div>
      {expanded && builtins?.outingNearby && (
        <div className="cw-card cw-stack-sm cw-outing-paper">
          <form className="cw-stack-sm" onSubmit={(e) => { e.preventDefault(); find(radiusKm, sort); }}>
            <div className="cw-outing-grid is-small">
              <label>城市或商圈<input className="cw-input" maxLength={80} value={area} placeholder={region ? '地图中心' : data.nearbyAnchor || '如上海静安'}
                onChange={(e) => { setArea(e.target.value); setRegion(undefined); }} /></label>
              <label>关键词<input className="cw-input" maxLength={80} value={query} placeholder="可选，如咖啡馆、博物馆"
                onChange={(e) => setQuery(e.target.value)} /></label>
            </div>
            <div className="cw-outing-row">
              <div className="cw-chips">
                {Object.entries(categories).map(([key, label]) => (
                  <button type="button" key={key} className={`cw-chip${category === key ? ' is-active' : ''}`}
                    aria-pressed={category === key} onClick={() => setCategory(key as keyof typeof categories)}>{label}</button>
                ))}
              </div>
            </div>
            <div className="cw-chips" role="group" aria-label="临时搜索半径">
              <strong>临时半径</strong>
              {[undefined, 1, 3, 5, 10, 15].map((km) => (
                <button key={km ?? 'config'} type="button" className="cw-chip" aria-pressed={radiusKm === km}
                  disabled={busy || searching} onClick={() => {
                    setRadiusKm(km);
                    setOrder(undefined);
                    find(km, suggestedSort(km ?? configured));
                  }}>{km ? km + 'km' : '跟随配置 · ' + configured + 'km'}</button>
              ))}
            </div>
            <div className="cw-outing-row">
              <div className="cw-chips" role="group" aria-label="附近排序">
                <strong>排序</strong>
                {(Object.keys(sorts) as Sort[]).map((key) => (
                  <button key={key} type="button" className="cw-chip" aria-pressed={sort === key}
                    disabled={busy || searching} onClick={() => { setOrder(key); find(radiusKm, key); }}>{sorts[key]}</button>
                ))}
                {(radiusKm ?? configured) > 3 && <small>范围较大，推荐综合热门</small>}
              </div>
              <PhotoLimit {...props} />
              {region && <button type="button" className="cw-chip" onClick={() => setRegion(undefined)}>地图中心 ×</button>}
              <button className="cw-btn is-primary" disabled={searching || busy}>{searching ? '查找中…' : '查附近'}</button>
            </div>
          </form>
          {error && <div role="alert" className="cw-banner is-error">{error}</div>}
          {result && (
            <div role="status" className="cw-chips">
              {result.cached && <span className="cw-pill">来自缓存</span>}
              {result.message.replace(/可在配置中填入免费的高德地图.*$/, '').replace((result.attribution || '') + ' · ', '')}
            </div>
          )}
          {(error || result?.ok === false) && !data.nearbyAmapConfigured && (
            <span>可在配置 → 内置漫游中填入免费高德 Key 获得国内极速体验。</span>
          )}
          {!!result?.candidates.length && (
            <NearbyResults {...props} result={result} busy={busy || searching}
              searchArea={(center) => search({ ...center, category, query, radiusKm, sort })} />
          )}
          {result?.hasMore && <button className="cw-btn" disabled={searching || busy}
            onClick={() => search(submitted.current, result)}>{searching ? '加载中…' : '加载更多'} · 已有 {result.candidates.length} 处</button>}
          {result && (result.provider || result.candidates.length > 0) && (
            <small className="cw-chips">
              {result.provider === 'amap' ? (
                <>{result.attribution || '高德地图'}<span className="cw-pill tone-ok"><Zap size={12} />极速通道</span></>
              ) : <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">{result.attribution || 'OpenStreetMap'}</a>}
              · 营业情况以现场为准
            </small>
          )}
        </div>
      )}
    </section>
  );
}
