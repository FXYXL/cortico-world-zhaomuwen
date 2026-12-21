import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Star } from 'lucide-react';
import { toErrorMessage } from '../../api/client.ts';
import { mergePoiPhotos } from './presentation.ts';
import type { OutingPlace, OutingPoiPhoto } from '../../api/types.ts';
import type { OutingProps } from './OutingView.tsx';
import { OutingDialog } from './Shared.tsx';

const limitKey = 'cw.outing.photoLimit';

export function readPhotoLimit() {
  try {
    const limit = Number(localStorage.getItem(limitKey));
    return limit === 5 || limit === 8 ? limit : 3;
  } catch {
    return 3;
  }
}

export function PhotoLimit({ photoLimit, setPhotoLimit }: Pick<OutingProps, 'photoLimit' | 'setPhotoLimit'>) {
  return (
    <label className="cw-chips">实景图数量
      <select title="上限受高德接口返回决定，多数普通商户高德仅提供 3 张" className="cw-input" style={{ width: 'auto' }} value={photoLimit} onChange={(e) => {
        setPhotoLimit(Number(e.target.value));
        try { localStorage.setItem(limitKey, e.target.value); } catch {
          // 存储受限时保留当前页面的选择。
        }
      }}>
        <option value={3}>最多 3 张</option>
        <option value={5}>最多 5 张</option>
        <option value={8}>全部（最多 8 张）</option>
      </select>
    </label>
  );
}

type PhotoProps = Pick<OutingProps, 'ctx' | 'builtins' | 'photoLimit'> & { place: OutingPlace };

export function NearbyPhotos({ ctx, builtins, photoLimit, place }: PhotoProps) {
  const geo = place.geoMeta;
  const providerId = geo?.providerId;
  const amap = providerId?.startsWith('amap/');
  const [detail, setDetail] = useState<{ providerId: string; photos: OutingPoiPhoto[] }>();
  const all = useMemo(() => mergePoiPhotos(geo?.photos, detail?.providerId === providerId ? detail?.photos : undefined),
    [geo?.photos, providerId, detail]);
  const photos = all.slice(0, photoLimit);
  const needsDetail = builtins?.outingNearby && amap && photoLimit > all.length && all.length <= 3
    && detail?.providerId !== providerId;
  useEffect(() => {
    if (!needsDetail || !providerId) return;
    let active = true;
    void ctx.invoke('outing_nearby_poi_photos', [{ providerId }]).then((res) => res.ok ? res.photos : [])
      .catch(() => []).then((photos) => {
        if (active) setDetail({ providerId, photos });
      });
    return () => { active = false; };
  }, [ctx, providerId, needsDetail]);
  const strip = useRef<HTMLDivElement>(null);
  const [images, setImages] = useState<Record<string, string>>({});
  const [index, setIndex] = useState<number>();
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const current = index === undefined ? undefined : photos[index];
  const showPhotos = !!builtins?.outingNearby && photos.length > 0;

  useEffect(() => {
    if (!showPhotos || !strip.current) return;
    let active = true;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        const url = entry.target.getAttribute('data-photo');
        if (!url) continue;
        void ctx.invoke('outing_nearby_photo', [{ url }]).then((res) => res.ok ? res.dataUrl : '').catch(() => '')
          .then((data) => {
            if (active) setImages((old) => ({ ...old, [url]: data }));
          });
      }
    });
    for (const button of strip.current.querySelectorAll('[data-photo]')) observer.observe(button);
    return () => { active = false; observer.disconnect(); };
  }, [ctx, showPhotos, all, photoLimit]);

  async function saveRef() {
    if (!current) return;
    setSaving(true);
    setNotice('');
    try {
      const res = await ctx.invoke('outing_nearby_save_ref', [{
        url: current.url, title: place.name, note: [geo?.address, current.title].filter(Boolean).join(' · '),
      }]);
      setNotice(res.message);
    } catch (err) {
      setNotice(toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  if (!geo) return null;
  const loaded = photos.filter((p) => images[p.url]);
  return (
    <>
      {(geo.rating || geo.cost || !!geo.poiTags?.length) && <div className="cw-chips">
        {geo.rating && <span className="cw-pill tone-warn"><Star size={13} />高德 {geo.rating} 分</span>}
        {geo.cost && <span>人均 ¥{geo.cost}</span>}
        {geo.poiTags?.map((tag) => <span className="cw-pill" key={tag}>{tag}</span>)}
      </div>}
      {builtins?.outingNearby && (showPhotos || amap) && <small className="cw-nearby-count">
        实景照 · {all.length > photos.length ? `显示 ${photos.length}/${all.length} 张` : `共 ${all.length} 张`}
        {needsDetail ? '（正在补查…）' : amap && `（高德提供 ${all.length} 张）`}
      </small>}
      {showPhotos && <div className="cw-nearby-photos" ref={strip} aria-label="附近实景照片">
        {photos.map(({ url, title }, i) => (
          <button type="button" key={url + i} data-photo={images[url] === undefined ? url : undefined} disabled={!images[url]}
            aria-label={'放大实景 · ' + (title || place.name) + ' ' + (i + 1)}
            onClick={() => { setIndex(i); setNotice(''); }}>
            {images[url] ? <img src={images[url]} alt={title || place.name} />
              : images[url] === '' ? '暂不可用' : <Camera size={17} />}
          </button>
        ))}
      </div>}
      {showPhotos && current && <OutingDialog variant="is-lightbox" title={current.title || place.name} close={() => setIndex(undefined)}
        turn={loaded.length > 1 && !saving ? (step) => {
          setIndex(photos.indexOf(loaded[(loaded.indexOf(current) + step + loaded.length) % loaded.length]));
          setNotice('');
        } : undefined}>
        <img className="cw-outing-original" src={images[current.url]} alt={current.title || place.name} onClick={() => setIndex(undefined)} />
        {builtins?.imggen === true && <div className="cw-nearby-save">
          {notice && <div aria-live="polite">{notice}</div>}
          <button type="button" disabled={saving} onClick={saveRef}>{saving ? '正在保存…' : '存为生图场景参考'}</button>
        </div>}
      </OutingDialog>}
    </>
  );
}
