import { useEffect, useRef, useState } from 'react';
import { PaginationBar } from '../../components/PaginationBar';
import type { RoomObject, RoomSnapshot, RoomSpaceSummary } from '../../../room/types.ts';
import { useEscapeClose } from '../../utils/hooks';
import { props3d } from './Room3dPropCatalog';
import { RoomPropSvg } from './RoomPropCatalog';
import type { AimMode } from './diorama/placement';

export function objectImage(obj: RoomObject, links: RoomSnapshot['links']) {
  const image = obj.image;
  if (!image || image.kind === 'builtin') return;
  return links.customAssetDataUrls[image.kind === 'gallery' ? 'gal:' + image.ref : image.ref];
}

type Controls = {
  saving: boolean;
  aim: (obj: RoomObject, mode: AimMode) => void;
  store: (obj: RoomObject, shelf?: number) => void;
  move?: (obj: RoomObject, targetRoomId: string) => void;
  remove?: (obj: RoomObject) => void;
  otherRooms?: RoomSpaceSummary[];
};

function Destinations({ obj, saving, aim, store, move, remove, otherRooms, full }: Controls & { obj: RoomObject; full?: boolean }) {
  const [confirmRemove, setConfirmRemove] = useState(false);
  const p = obj.placement3d;
  const stored = p?.mode === 'cabinet' && p.storedInCabinet;
  const rooms = otherRooms ?? [];
  return <div className="cw-room-dest-wrap">
    <div className="cw-chips">
      {!obj.model3d && <button type="button" disabled={saving} className={full ? 'cw-btn is-sm is-primary' : 'cw-chip'}
        onClick={() => aim(obj, 'surface')}>{full ? '🎯 在 3D 房间任选表面贴放' : '自由贴面'}</button>}
      <button type="button" disabled={saving} className={obj.model3d && full ? 'cw-btn is-sm is-primary' : 'cw-chip'}
        onClick={() => aim(obj, 'standee')}>{obj.model3d ? '🎯 任选 3D 表面摆放' : '立体立牌'}</button>
      {[0, 1, 2].map(i => <button type="button" key={i} disabled={saving}
        className={'cw-chip' + (p?.mode === 'cabinet' && !stored && (p.shelfIndex ?? 0) === i ? ' is-active' : '')}
        onClick={() => store(obj, i)}>上柜第 {i + 1} 层</button>)}
      <button type="button" className={'cw-chip' + (stored ? ' is-active' : '')}
        disabled={saving || stored} onClick={() => store(obj)}>收进抽屉</button>
    </div>
    {move && rooms.length > 0 && <div className="cw-room-move-row">
      <span className="cw-room-dest-label">搬到其他房间</span>
      <div className="cw-chips">
        {rooms.map(rm => <button key={rm.id} type="button" disabled={saving} className="cw-chip"
          onClick={() => move(obj, rm.id)}>→ {rm.name}</button>)}
      </div>
    </div>}
    {remove && <div className="cw-room-remove-box">
      {!confirmRemove ? (
        <button type="button" disabled={saving} className="cw-chip is-danger"
          onClick={() => setConfirmRemove(true)}>移出本房间</button>
      ) : (
        <div className="cw-room-remove-confirm">
          <small>仅从本房移出，不删图鉴、菜谱或相册原记录</small>
          <div className="cw-chips">
            <button type="button" disabled={saving} className="cw-chip is-danger-solid"
              onClick={() => { setConfirmRemove(false); remove(obj); }}>确认移出</button>
            <button type="button" disabled={saving} className="cw-chip"
              onClick={() => setConfirmRemove(false)}>取消</button>
          </div>
        </div>
      )}
    </div>}
  </div>;
}

export function PlacementControls({ obj, change, ...controls }: Controls & { obj: RoomObject; change: (o: RoomObject) => void }) {
  const p = obj.placement3d;
  return <div className="cw-room-panel">
    <b>3D 摆放与收纳</b>
    <Destinations {...controls} obj={obj} full />
    {p && p.mode !== 'cabinet' && <div className="cw-room-sliders">
      <label>大小 {(p.scale ?? 1).toFixed(2)}×
        <input type="range" min=".15" max="3" step=".05" value={p.scale ?? 1}
          onChange={e => change({ ...obj, placement3d: { ...p, scale: e.target.valueAsNumber } })} />
      </label>
      <label>{p.mode === 'surface' ? '贴纸角度' : '朝向'} {p.rotY ?? (p.mode === 'surface' ? 0 : 35)}°
        <input type="range" min="-360" max="360" step="1" value={p.rotY ?? (p.mode === 'surface' ? 0 : 35)}
          onChange={e => change({ ...obj, placement3d: { ...p, rotY: e.target.valueAsNumber } })} />
      </label>
    </div>}
    <small>贴放与收纳会同时保存物件设置。柜架从下往上计数，每层按件数自动缩放。</small>
  </div>;
}

export function RoomCabinet({ snap, close, activate, error, notice, is25d, switching3d, onSwitchTo3d, visitShelf, ...controls }: Controls & {
  visitShelf?: () => void;
  notice?: string;
  is25d?: boolean;
  switching3d?: boolean;
  onSwitchTo3d?: () => void;
  snap: RoomSnapshot; close: () => void; activate: (o: RoomObject) => void; error: string;
}) {
  useEscapeClose(!controls.saving, close);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const [filter, setFilter] = useState(0);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState('');
  // 展示柜内出现新提示时滚回顶部，避免用户在底部操作时漏看提示条
  useEffect(() => {
    if (notice || error) dialogRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [notice, error]);
  const category = (obj: RoomObject) => obj.placement3d?.mode !== 'cabinet' ? 2 : obj.placement3d.storedInCabinet ? 3 : 1;
  const labels = ['全部', '摆在柜架上', '贴在房间各处', '收在柜内抽屉'];
  const needle = query.trim().toLowerCase();
  const items = snap.viewingRoom.objects.filter(obj => !obj.builtinKey && (!filter || filter === category(obj))
    && obj.label.toLowerCase().includes(needle));
  const current = Math.min(page, Math.max(1, Math.ceil(items.length / 9)));
  const go = (next: number) => {
    setPage(next);
    setExpanded('');
  };
  return <div className="cw-studio-lightbox cw-room-collection" onClick={() => !controls.saving && close()}>
    <div ref={dialogRef} role="dialog" aria-modal="true" aria-label="我的珍藏展示柜" className="cw-card cw-stack-sm" onClick={e => e.stopPropagation()}>
      <header>
        <div><b>我的珍藏展示柜</b><div className="cw-time">{snap.viewingRoom.name} · 点击藏品查看回忆或触发互动</div></div>
        <button type="button" autoFocus className="cw-btn is-sm" onClick={close}>关闭</button>
      </header>
      {!!snap.live?.outing?.unplacedKeepsakeCount && visitShelf &&
        <button type="button" className="cw-room-live" onClick={visitShelf}>
          有 {snap.live.outing.unplacedKeepsakeCount} 件漫游新拾物还没摆进房间 · 去拾物架 →
        </button>}
      {snap.viewingRoom.isoConfig?.hiddenFurniture?.includes('cabinet') && <small>展示柜已隐藏，可在「风格与角色」中重新勾选。</small>}
      {error && <div role="alert" className="cw-banner is-error">{error}</div>}
      {notice && (
        <div role="status" className="cw-banner" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <span>{notice}</span>
          {is25d && onSwitchTo3d && (
            <button type="button" className="cw-btn is-sm is-primary" disabled={switching3d || controls.saving} onClick={onSwitchTo3d}>
              {switching3d ? '切换中…' : '一键切回真 3D'}
            </button>
          )}
        </div>
      )}
      {is25d && !notice && (
        <div className="cw-banner" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', fontSize: 12 }}>
          <span>当前为 2.5D 同款轻画：上柜、收抽屉、跨房搬家、移出可直接操作；自由贴面与立体立牌需切回真 3D。</span>
          {onSwitchTo3d && (
            <button type="button" className="cw-btn is-sm" disabled={switching3d || controls.saving} onClick={onSwitchTo3d}>
              {switching3d ? '切换中…' : '切回真 3D'}
            </button>
          )}
        </div>
      )}
      <div className="cw-chips">
        {labels.map((name, i) => <button key={name} className={'cw-chip' + (i === filter ? ' is-active' : '')}
          type="button" aria-pressed={i === filter} onClick={() => { setFilter(i); go(1); }}>{name}</button>)}
      </div>
      <input type="search" className="cw-input" aria-label="搜索藏品" placeholder="搜索藏品名称…" value={query}
        onChange={e => { setQuery(e.target.value); go(1); }} />
      {!items.length && <small>{needle ? '没有找到匹配的藏品' : '这里还没有藏品'}</small>}
      <div className="cw-room-treasures">
        {items.slice((current - 1) * 9, current * 9).map(obj => {
          const open = expanded === obj.id;
          const location = category(obj) === 1 ? '展示柜第 ' + ((obj.placement3d?.shelfIndex ?? 0) + 1) + ' 层'
            : category(obj) === 3 ? '柜内抽屉' : obj.placement3d?.mode === 'standee' ? '立体立牌' : '房间贴面';
          const src = objectImage(obj, snap.links);
          const model = props3d.find(item => item.id === obj.model3d);
          return <div className="cw-room-treasure" key={obj.id}>
            <button type="button" disabled={controls.saving} onClick={() => activate(obj)}>
              {model ? <span>{model.icon}</span> : src ? <img src={src} alt="" /> : <RoomPropSvg propId={obj.image?.ref ?? 'wish_jar'} size={44} />}
              <b>{obj.label}</b>
              <small>{!obj.visible ? '已隐藏 · ' : ''}{location}</small>
            </button>
            <button type="button" aria-expanded={open} onClick={() => setExpanded(open ? '' : obj.id)}>
              调整摆放 {open ? '▴' : '▾'}
            </button>
            {open && <Destinations {...controls} obj={obj}
              store={(item, shelf) => {
                setExpanded('');
                controls.store(item, shelf);
              }}
              move={controls.move ? (item, targetRoomId) => {
                setExpanded('');
                controls.move?.(item, targetRoomId);
              } : undefined}
              remove={controls.remove ? (item) => {
                setExpanded('');
                controls.remove?.(item);
              } : undefined} />}
          </div>;
        })}
      </div>
      <PaginationBar page={current} pageSize={9} totalItems={items.length} unitLabel="件" onPageChange={go} />
    </div>
  </div>;
}
